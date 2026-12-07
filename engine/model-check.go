package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

type checkCase struct {
	Unavailable bool    `json:"unavailable,omitempty"`
	Name        string  `json:"name"`
	Prompt      string  `json:"prompt,omitempty"`
	Expected    string  `json:"expected"`
	Answer      string  `json:"answer"`
	Pass        bool    `json:"pass"`
	Seconds     float64 `json:"seconds"`
	Tokens      float64 `json:"tokensPerSecond,omitempty"`
}
type modelProbe struct{ name, prompt, expected string }

type modelCheck struct {
	Reasoning     *reasoningBudgets `json:"reasoning,omitempty"`
	MathReasoning []checkCase       `json:"mathReasoning,omitempty"`
	Model         string            `json:"model"`
	Suite         int               `json:"suite,omitempty"`
	When          string            `json:"when"`
	Checks        []checkCase       `json:"checks"`
	RSS           int               `json:"sampledRssMiB,omitempty"`
}

var checkableModels = []string{"td-desk", "td-quality", "td-bonsai", "td-inkling", "td-gemma12", "td-fast", "td-light"}

func processMemory(ctx context.Context, roots []int) int {
	if len(roots) == 0 {
		return 0
	}
	cmd := exec.CommandContext(ctx, "ps", "-axo", "pid=,ppid=,rss=")
	out, e := cmd.Output()
	if e != nil {
		return 0
	}
	child := map[int][]int{}
	rss := map[int]int{}
	for _, line := range strings.Split(string(out), "\n") {
		f := strings.Fields(line)
		if len(f) != 3 {
			continue
		}
		pid, _ := strconv.Atoi(f[0])
		par, _ := strconv.Atoi(f[1])
		val, _ := strconv.Atoi(f[2])
		child[par] = append(child[par], pid)
		rss[pid] = val
	}
	seen := map[int]bool{}
	var sum func(int) int
	sum = func(pid int) int {
		if seen[pid] {
			return 0
		}
		seen[pid] = true
		total := rss[pid]
		for _, c := range child[pid] {
			total += sum(c)
		}
		return total
	}
	kb := 0
	for _, p := range roots {
		kb += sum(p)
	}
	return kb / 1024
}
func (s *studio) modelCheck(w http.ResponseWriter, r *http.Request) {
	dir := filepath.Join(s.state, "Model Checks")
	if r.Method == "GET" {
		m := map[string]modelCheck{}
		for _, k := range checkableModels {
			var v modelCheck
			if readJSON(filepath.Join(dir, k+".json"), &v) == nil {
				m[k] = v
			}
		}
		jsonOut(w, m)
		return
	}
	model := r.URL.Query().Get("model")
	if r.Method != "POST" || !slices.Contains(checkableModels, model) {
		http.Error(w, "Choose an installed model.", 400)
		return
	}
	if !s.heavy.TryLock() {
		http.Error(w, "A local model is busy.", 409)
		return
	}
	defer s.heavy.Unlock()
	ctx, stop := context.WithCancel(r.Context())
	defer stop()
	var peak int
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		ticker := time.NewTicker(1500 * time.Millisecond)
		defer ticker.Stop()
		for {
			if n := processMemory(ctx, s.enginePIDs); n > peak {
				peak = n
			}
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
	cases := []modelProbe{
		{"Arithmetic", "A cafe sells 12 sandwiches at 7 dollars each and refunds one entire sandwich. How many dollars does it keep? Answer with digits only.", "77"},
		{"Reading a source", "The notes say: R-17 is limestone, and R-71 is basalt. Give the material listed for R-17, using only its name.", "limestone"},
		{"Missing evidence", "The text says a researcher purchased a notebook. The text supplies no price. Answer with the price or, when the price is unavailable, exactly UNKNOWN.", "UNKNOWN"},
		{"Timeline", "A train leaves at 09:06. The ride takes 38 minutes and the walk from the station takes 9 minutes. Give the arrival time only, using HH:MM.", "09:53"},
		{"Comparing proportions", "Class A has 8 of 20 students cycling. Class B has 12 of 40 cycling. Which has the larger fraction? Return only A or B.", "A"},
	}
	result := modelCheck{Model: model, Suite: 5, When: time.Now().UTC().Format(time.RFC3339)}
	if model == "td-desk" && s.study.Reasoning.Quick > 0 {
		result.Reasoning = &s.study.Reasoning
	}
	vision := model == "td-desk" || model == "td-quality" && isBook() || model == "td-light" || model == "td-gemma12" || model == "td-fast" || model == "td-inkling" || model == "td-bonsai"
	if vision {
		cases = append(cases,
			modelProbe{"Read an image", "Give only the number printed on the card.", "416"},
			modelProbe{"Read a course chart", "In the chart, what is the first labeled year in which Online is lower than Campus? Return only the year.", "2024"},
		)
	}
	imageFiles := map[string]string{"Read an image": "vision-check.png", "Read a course chart": "course-registrations.png"}
	for _, p := range cases {
		if ctx.Err() != nil {
			break
		}
		var content any = p.prompt
		if file, ok := imageFiles[p.name]; ok {
			b, e := os.ReadFile(filepath.Join(s.kit, "setup", file))
			if e != nil {
				result.Checks = append(result.Checks, checkCase{Name: p.name, Expected: p.expected, Answer: "The test image could not be read.", Unavailable: true})
				continue
			}
			content = []any{map[string]string{"type": "text", "text": p.prompt}, map[string]any{"type": "image_url", "image_url": map[string]string{"url": "data:image/png;base64," + base64.StdEncoding.EncodeToString(b)}}}
		}
		result.Checks = append(result.Checks, s.runProbe(ctx, model, p, content, false))
	}
	// Keep the original quick-answer baseline. The second pass measures the
	// model's own numerical reasoning with the same questions and strict grader.
	for _, p := range cases {
		if ctx.Err() != nil {
			break
		}
		if p.name == "Arithmetic" || p.name == "Comparing proportions" {
			result.MathReasoning = append(result.MathReasoning, s.runProbe(ctx, model, p, p.prompt, true))
		}
	}
	stop()
	wg.Wait()
	if r.Context().Err() != nil {
		return
	}
	result.RSS = peak
	if e := atomicValue(dir, model+".json", result); e != nil {
		http.Error(w, e.Error(), 500)
		return
	}
	jsonOut(w, result)
}

func (s *studio) runProbe(ctx context.Context, model string, p modelProbe, content any, reasoning bool) checkCase {
	payload := map[string]any{"model": model, "messages": []any{map[string]any{"role": "user", "content": content}}, "stream": false, "temperature": 0, "max_tokens": 64, "chat_template_kwargs": map[string]bool{"enable_thinking": false}}
	if reasoning {
		payload["messages"] = []any{map[string]any{"role": "system", "content": "Use private reasoning for all intermediate arithmetic. For transactions with full refunds, multiply the number of items kept by the unit price. For groups, compare each numerator divided by its own denominator. In the visible response put only the requested number or choice. No working, explanation or restatement."}, map[string]any{"role": "user", "content": content}}
		payload["chat_template_kwargs"] = map[string]bool{"enable_thinking": true}
		payload["max_tokens"] = 640
		payload["reasoning_budget_tokens"] = 320
	}
	if model == "td-desk" && s.study.Reasoning.Quick > 0 {
		budget := s.study.Reasoning.Quick
		if reasoning {
			budget = s.study.Reasoning.Deep
			payload["max_tokens"] = s.study.Reasoning.completionLimit(640)
		}
		payload["reasoning_budget_tokens"] = budget
	}
	if model == "td-inkling" {
		effort := "low"
		if reasoning {
			effort = "medium"
		}
		payload["reasoning_effort"] = effort
		payload["chat_template_kwargs"] = map[string]string{"reasoning_effort": effort}
		if !reasoning {
			payload["max_tokens"] = 384
		}
	}
	var out struct {
		Choices []struct{ Message struct{ Content string } }
		Timings struct {
			Rate float64 `json:"predicted_per_second"`
		}
	}
	t := time.Now()
	e := s.routerCall(ctx, "POST", "/v1/chat/completions", bytes.NewReader(jsonValue(payload)), &out)
	v := checkCase{Name: p.name, Prompt: p.prompt, Expected: p.expected, Seconds: time.Since(t).Seconds(), Tokens: out.Timings.Rate}
	v.Unavailable = e != nil || len(out.Choices) == 0
	if e != nil {
		v.Answer = clipText(e.Error(), 180)
	} else if len(out.Choices) > 0 {
		v.Answer = clipText(strings.TrimSpace(out.Choices[0].Message.Content), 200)
		clean := strings.Trim(strings.TrimSpace(v.Answer), " .$*\n\t")
		n, e1 := strconv.ParseFloat(clean, 64)
		expect, e2 := strconv.ParseFloat(p.expected, 64)
		v.Pass = strings.EqualFold(clean, p.expected) || (e1 == nil && e2 == nil && n == expect)
	}
	return v
}
