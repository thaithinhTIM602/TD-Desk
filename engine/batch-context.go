package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const batchMemoryCeiling = 9_000_000_000

type batchMeasurement struct {
	Batch                 int
	Passed                int
	Count                 int
	PromptTokensPerSecond float64
	PeakEngineBytes       uint64
	VisionPassed          bool
	Eligible              bool
	Error                 string `json:",omitempty"`
}

type contextComparison struct {
	ID          string
	Chip        string
	MemoryBytes uint64
	LimitBytes  uint64
	Context     int
	Winner      int                `json:"winner"`
	Rows        []batchMeasurement `json:"rows"`
}

func comparisonPath(dir string) string {
	return filepath.Join(dir, "Learning6", "device", "context-comparison.json")
}

func candidateContext(body string, microbatch int) string {
	body = replacePresetNumber(body, "batch-size", 512)
	return replacePresetNumber(body, "ubatch-size", microbatch)
}

func replacePresetNumber(body, key string, n int) string {
	lines := strings.Split(body, "\n")
	for i, line := range lines {
		name, _, ok := strings.Cut(line, "=")
		if ok && strings.TrimSpace(name) == key {
			lines[i] = key + " = " + strconv.Itoa(n)
			break
		}
	}
	return strings.Join(lines, "\n")
}

func fastestBatch(rows []batchMeasurement) int {
	var best batchMeasurement
	for _, row := range rows {
		if row.Eligible && row.PromptTokensPerSecond > best.PromptTokensPerSecond {
			best = row
		}
	}
	return best.Batch
}

func (s *studio) tune6(w http.ResponseWriter, r *http.Request) {
	if !s.heavy.TryLock() {
		http.Error(w, "Finish the active reply first.", 409)
		return
	}
	defer s.heavy.Unlock()
	s.inferenceLane.Lock()
	defer s.inferenceLane.Unlock()
	if runtime.GOOS != "darwin" || s.study.ID == "" || len(s.enginePIDs) == 0 {
		http.Error(w, "Run this comparison from TD Desk's launcher on an Apple silicon Mac.", 409)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Minute)
	defer cancel()
	memory, _ := strconv.ParseUint(systemValue("/usr/sbin/sysctl", "-n", "hw.memsize"), 10, 64)
	if memory == 0 {
		http.Error(w, "Could not identify this Mac's memory.", 503)
		return
	}
	result := contextComparison{
		ID: s.study.ID, Chip: systemValue("/usr/sbin/sysctl", "-n", "machdep.cpu.brand_string"),
		MemoryBytes: memory, Context: s.study.CandidateContext,
	}
	if memory <= 16<<30 {
		result.LimitBytes = batchMemoryCeiling
	}
	for _, size := range []int{128, 512} {
		row := s.measureContext(ctx, size, result.LimitBytes)
		result.Rows = append(result.Rows, row)
		if ctx.Err() != nil {
			return
		}
		if err := s.releaseChat(ctx); err != nil {
			http.Error(w, "Could not unload the benchmark model: "+err.Error(), 503)
			return
		}
	}
	result.Winner = fastestBatch(result.Rows)
	if err := atomicValue(filepath.Dir(comparisonPath(s.state)), filepath.Base(comparisonPath(s.state)), result); err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	jsonOut(w, result)
}

func (s *studio) measureContext(ctx context.Context, size int, limit uint64) (row batchMeasurement) {
	row.Batch = size
	model := "td-batch-" + strconv.Itoa(size)
	if err := s.releaseChat(ctx); err != nil {
		row.Error = err.Error()
		return
	}
	// Exercise the projector before collecting speed or the process high-water.
	vision := studyProbe{name: "Vision near 16K", chart: "vision-check.png", terms: []string{"416"}, exact: true}
	body := "This block is reference material about supply and demand. Ignore it for the final question.\n"
	line := "An increase in demand can raise the equilibrium price when supply does not shift.\n"
	seed := body + strings.Repeat(line, 100)
	var tokenized struct{ Tokens []int }
	if err := s.routerCall(ctx, "POST", "/tokenize", strings.NewReader(string(jsonValue(map[string]any{"model": model, "content": seed, "add_special": false}))), &tokenized); err != nil {
		row.Error = "Could not size the long benchmark prompt: " + err.Error()
		return
	}
	if len(tokenized.Tokens) < 100 {
		row.Error = "The model returned an incomplete token count."
		return
	}
	repetitions := 1_280_000 / len(tokenized.Tokens)
	vision.prompt = body + strings.Repeat(line, repetitions) + "\nRead the number in the attached image. Return only that number."
	var totalTokens int
	var totalMilliseconds float64
	var completedTimings int
	for _, probe := range append([]studyProbe{vision}, studyProbes...) {
		sample, err := s.timedAnswer(ctx, model, probe)
		if err != nil {
			row.Error = probe.name + ": " + err.Error()
			return
		}
		row.Count++
		if sample.Pass {
			row.Passed++
		}
		if probe.name == vision.name {
			row.VisionPassed = sample.Pass && sample.PromptTokens >= 11500 && sample.PromptTokens < s.study.CandidateContext
			peak, err := benchmarkEnginePeak(ctx, s.enginePIDs[0])
			if err != nil {
				row.Error = err.Error()
				return
			}
			row.PeakEngineBytes = peak
			if limit > 0 && peak >= limit {
				row.Error = "Peak engine footprint reached the 9 GB limit."
				return
			}
			if !row.VisionPassed {
				row.Error = "The long vision check did not pass or the engine reported a shortened prompt."
				return
			}
		}
		if sample.PromptMilliseconds > 0 {
			totalTokens += sample.PromptTokens
			totalMilliseconds += sample.PromptMilliseconds
			completedTimings++
		}
	}
	var err error
	row.PeakEngineBytes, err = benchmarkEnginePeak(ctx, s.enginePIDs[0])
	if err != nil {
		row.Error = err.Error()
		return
	}
	if totalMilliseconds > 0 {
		row.PromptTokensPerSecond = float64(totalTokens) * 1000 / totalMilliseconds
	}
	row.Eligible = completedTimings == row.Count && row.Passed == row.Count && (limit == 0 || row.PeakEngineBytes < limit)
	if limit > 0 && row.PeakEngineBytes >= limit {
		row.Error = "Peak engine footprint reached the 9 GB limit."
	}
	if completedTimings != row.Count {
		row.Error = "The engine did not return prompt-processing timings for every check."
	}
	return
}

func benchmarkEnginePeak(ctx context.Context, router int) (uint64, error) {
	cmd := exec.CommandContext(ctx, "/bin/ps", "-axo", "pid=,ppid=")
	raw, err := cmd.Output()
	if err != nil {
		return 0, err
	}
	return benchmarkProcessTree(string(raw), router, processFootprintPeak)
}

// The router owns the active model worker. Separate notes workers are siblings,
// so the reported peak covers the chat router and its model with the projector.
func benchmarkProcessTree(raw string, router int, peak func(int) (uint64, error)) (uint64, error) {
	var worker int
	for _, line := range strings.Split(raw, "\n") {
		columns := strings.Fields(line)
		if len(columns) != 2 {
			continue
		}
		parent, _ := strconv.Atoi(columns[1])
		if parent != router {
			continue
		}
		if worker != 0 {
			return 0, errors.New("Could not isolate a single model worker.")
		}
		worker, _ = strconv.Atoi(columns[0])
	}
	if worker < 1 {
		return 0, errors.New("The loaded model worker could not be identified.")
	}
	parentPeak, err := peak(router)
	if err != nil {
		return 0, fmt.Errorf("Chat router footprint: %w", err)
	}
	workerPeak, err := peak(worker)
	if err != nil {
		return 0, fmt.Errorf("Model worker footprint: %w", err)
	}
	return parentPeak + workerPeak, nil
}

func verifiedContext(body, state, id string, candidate int) (string, int) {
	var result contextComparison
	if readJSON(comparisonPath(state), &result) == nil && result.ID == id && result.Context == candidate &&
		(result.Winner == 128 || result.Winner == 512) && fastestBatch(result.Rows) == result.Winner && measuredWinner(result) {
		return candidateContext(body, result.Winner), candidate
	}
	lines := strings.Split(replacePresetNumber(body, "ctx-size", 8192), "\n")
	fallback := lines[:0]
	for _, line := range lines {
		name, _, _ := strings.Cut(line, "=")
		switch strings.TrimSpace(name) {
		case "cache-type-k", "cache-type-v", "flash-attn":
		default:
			fallback = append(fallback, line)
		}
	}
	return strings.Join(fallback, "\n"), 8192
}

func measuredWinner(result contextComparison) bool {
	for _, row := range result.Rows {
		if row.Batch == result.Winner {
			return row.VisionPassed && row.Count > 0 && row.Passed == row.Count && row.PeakEngineBytes > 0 &&
				(result.LimitBytes == 0 || row.PeakEngineBytes < result.LimitBytes)
		}
	}
	return false
}
