package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httputil"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// The two trial presets use the exact same GGUF, vision projector, template and limits.
type studySession struct {
	Context          int              `json:"context"`
	CandidateContext int              `json:"candidateContext"`
	Reasoning        reasoningBudgets `json:"reasoning"`
	ID               string           `json:"id"`
	Supported        bool             `json:"supported"`
	Active           bool             `json:"active"`
	Separate         bool             `json:"separateNotes"`
}

func systemValue(name string, args ...string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	data, err := exec.CommandContext(ctx, name, args...).CombinedOutput()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(data))
}
func highMemoryPressure() bool {
	n, _ := strconv.Atoi(systemValue("/usr/sbin/sysctl", "-n", "kern.memorystatus_vm_pressure_level"))
	return n > 1
}
func studyHeadroom(vm string, total int64, pressure bool) bool {
	return roomForStudy(vm, total, pressure, 8<<30)
}
func roomForStudy(vm string, total int64, pressure bool, reserve int64) bool {
	if pressure || total < 14<<30 {
		return false
	}
	header := regexp.MustCompile(`page size of (\d+) bytes`).FindStringSubmatch(vm)
	if len(header) != 2 {
		return false
	}
	size, _ := strconv.ParseInt(header[1], 10, 64)
	if size != 4096 && size != 16384 {
		return false
	}
	var pages int64
	for _, line := range strings.Split(vm, "\n") {
		label, n, ok := strings.Cut(line, ":")
		if !ok || (label != "Pages free" && label != "Pages inactive") {
			continue
		}
		v, _ := strconv.ParseInt(strings.Trim(strings.TrimSpace(n), "."), 10, 64)
		pages += v
	}
	// Reserve room for the chat weights, context and other apps before reserving an index worker.
	return pages*size >= reserve
}
func separateStudyNotes() bool {
	if runtime.GOOS != "darwin" {
		return false
	}
	total, _ := strconv.ParseInt(systemValue("/usr/sbin/sysctl", "-n", "hw.memsize"), 10, 64)
	// Keep BGE, the reranker, and chat in a single router slot on 16 GB Macs.
	if total <= 16<<30 {
		return false
	}
	if !isBook() {
		return true
	}
	return studyHeadroom(systemValue("/usr/bin/vm_stat"), total, highMemoryPressure())
}
func studyTrialRecord(state string) string {
	return filepath.Join(state, "Model Checks", "study-speed.json")
}
func configureStudy(preset, engine, kit, state string) (studySession, error) {
	var cfg studySession
	data, err := os.ReadFile(preset)
	if err != nil {
		return cfg, err
	}
	lines := strings.Split(string(data), "\n")
	start, end := -1, len(lines)
	for i, line := range lines {
		name := strings.TrimSpace(line)
		if name == "[td-desk]" {
			start = i
		} else if start >= 0 && strings.HasPrefix(name, "[") {
			end = i
			break
		}
	}
	if start < 0 {
		return cfg, fmt.Errorf("the default model preset is missing")
	}
	settings, cleaned, err := parseReasoningBudgets(lines[start+1 : end])
	if err != nil {
		return cfg, err
	}
	cfg.Reasoning = settings
	body := strings.TrimSpace(strings.Join(cleaned, "\n"))
	help := systemValue(engine, "--help")
	cfg.Supported = strings.Contains(help, "--spec-type") && strings.Contains(help, "ngram-simple") && strings.Contains(help, "--spec-draft-n-max")
	cfg.Separate = separateStudyNotes()
	modelManifest, _ := os.ReadFile(filepath.Join(kit, "setup", "model-catalog.json"))
	// The feature is retested after a model, build, runtime or device change.
	version := ""
	for _, line := range strings.Split(systemValue(engine, "--version"), "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(strings.ToLower(trimmed), "version:") {
			version = trimmed
			break
		}
	}
	resolved, _ := filepath.EvalSymlinks(engine)
	digest := sha256.New()
	// Global options include shared context, compute and sampling settings.
	fmt.Fprintln(digest, strings.Join(lines[:start], "\n"))
	fmt.Fprintln(digest, deskVersion, edition, runtime.GOOS, runtime.GOARCH, body, resolved, version, systemValue("/usr/sbin/sysctl", "-n", "kern.osproductversion"), systemValue("/usr/sbin/sysctl", "-n", "machdep.cpu.brand_string"), systemValue("/usr/sbin/sysctl", "-n", "hw.memsize"))
	if f, e := os.Open(engine); e == nil {
		_, _ = io.Copy(digest, f)
		_ = f.Close()
	}
	digest.Write(modelManifest)
	if hashes, e := os.ReadFile(filepath.Join(kit, "setup", "model.sha256")); e == nil {
		digest.Write(hashes)
	}
	cfg.ID = fmt.Sprintf("%x", digest.Sum(nil))
	var previous speedTrial
	cfg.Active = cfg.Supported && readJSON(studyTrialRecord(state), &previous) == nil && previous.ID == cfg.ID && previous.Approved && previous.Count == 2*len(draftingProbes)
	// The server releases earlier on battery or under memory pressure through the running web service.
	body = strings.ReplaceAll(body, "sleep-idle-seconds = 300", "sleep-idle-seconds = 1200")
	if strings.Contains(help, "--slot-save-path") {
		dir := filepath.Join(state, "PromptCache6")
		if os.MkdirAll(dir, 0700) == nil {
			body += "\nslot-save-path = " + dir + "/"
		}
	}
	cfg.CandidateContext = 16384
	current, activeContext := verifiedContext(body, state, cfg.ID, cfg.CandidateContext)
	cfg.Context = activeContext
	activeBase := current
	const spec = "\nspec-type = ngram-simple\nspec-draft-n-max = 4"
	if cfg.Active {
		current += spec
	}
	output := strings.Join(lines[:start+1], "\n") + "\n" + current + "\n\n" + strings.Join(lines[end:], "\n")
	if cfg.Supported {
		output += "\n[td-study-baseline]\n" + activeBase + "\n\n[td-study-draft]\n" + activeBase + spec + "\n"
	}
	for _, n := range []int{128, 512} {
		output += "\n[td-batch-" + strconv.Itoa(n) + "]\n" + candidateContext(body, n) + "\n"
	}
	if err = os.WriteFile(preset, []byte(output), 0600); err != nil {
		return cfg, err
	}
	return cfg, atomicValue(filepath.Dir(preset), "study-session.json", cfg)
}
func enoughRoomToWarm() bool {
	total, _ := strconv.ParseInt(systemValue("/usr/sbin/sysctl", "-n", "hw.memsize"), 10, 64)
	reserve := int64(8 << 30)
	if !isBook() {
		reserve = 16 << 30
	}
	return roomForStudy(systemValue("/usr/bin/vm_stat"), total, highMemoryPressure(), reserve)
}

var lowPowerReading = regexp.MustCompile(`(?:^|[^0-9])(?:[0-9]|1[0-9]|20)%`)

func sleepAfter(power string, pressure bool) int64 {
	if pressure {
		return 45
	}
	if strings.Contains(power, "'AC Power'") {
		return 1200
	}
	if lowPowerReading.MatchString(power) {
		return 90
	}
	return 300
}
func (s *studio) beginWarm() bool {
	if !s.warming.CompareAndSwap(false, true) {
		return false
	}
	if !s.heavy.TryLock() {
		s.warming.Store(false)
		return false
	}
	if !s.inferenceLane.TryLock() {
		s.heavy.Unlock()
		s.warming.Store(false)
		return false
	}
	return true
}

// Waiters get the model in arrival order. A stopped browser request leaves the queue.
func (s *studio) lockForReply(ctx context.Context) bool {
	turn := make(chan struct{})
	s.replyMu.Lock()
	if len(s.replyQueue) == 0 {
		close(turn)
	}
	s.replyQueue = append(s.replyQueue, turn)
	s.replyMu.Unlock()
	defer func() {
		s.replyMu.Lock()
		defer s.replyMu.Unlock()
		for i, item := range s.replyQueue {
			if item != turn {
				continue
			}
			s.replyQueue = append(s.replyQueue[:i], s.replyQueue[i+1:]...)
			if i == 0 && len(s.replyQueue) > 0 {
				close(s.replyQueue[0])
			}
			break
		}
	}()
	select {
	case <-ctx.Done():
		return false
	case <-turn:
	}
	if ctx.Err() != nil {
		return false
	}
	if s.heavy.TryLock() {
		return true
	}
	tick := time.NewTicker(30 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return false
		case <-tick.C:
			if s.heavy.TryLock() {
				return true
			}
		}
	}
}
func (s *studio) manageStudyIdle(ctx context.Context) {
	if runtime.GOOS != "darwin" || s.study.ID == "" {
		return
	}
	s.lastStudy.Store(time.Now().Unix())
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	var handled int64
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		pressure := highMemoryPressure()
		s.indexPressure.Store(pressure)
		last := s.lastStudy.Load()
		if !pressure && time.Now().Unix()-s.learnerWarm.Load() < 65 && time.Now().Unix()-last > 75 && strings.Contains(systemValue("/usr/bin/pmset", "-g", "batt"), "'AC Power'") && s.beginWarm() {
			child, cancel := context.WithTimeout(ctx, 20*time.Second)
			var list struct {
				Data []struct {
					ID     string
					Status struct{ Value string }
				}
			}
			if s.routerCall(child, "GET", "/models", nil, &list) == nil {
				idle, found := true, false
				for _, m := range list.Data {
					if m.ID == "td-desk" {
						found = true
					}
					if m.Status.Value == "loaded" || m.Status.Value == "loading" || m.Status.Value == "unloading" {
						idle = false
					}
				}
				if idle && found && enoughRoomToWarm() {
					var reply struct{ Success bool }
					if s.routerCall(child, "POST", "/models/load", bytes.NewReader(jsonValue(map[string]string{"model": "td-desk"})), &reply) == nil && reply.Success {
						s.lastStudy.Store(time.Now().Unix())
					}
				}
			}
			cancel()
			s.inferenceLane.Unlock()
			s.heavy.Unlock()
			s.warming.Store(false)
		}
		if last == handled || time.Now().Unix()-last < 45 {
			continue
		}
		power := systemValue("/usr/bin/pmset", "-g", "batt")
		cutoff := sleepAfter(power, pressure)
		if time.Now().Unix()-last < cutoff {
			continue
		}
		if !s.heavy.TryLock() {
			continue
		}
		if s.lastStudy.Load() == last {
			child, stop := context.WithTimeout(ctx, 6*time.Second)
			var result struct {
				Data []struct {
					ID     string
					Status struct{ Value string }
				}
			}
			if e := s.routerCall(child, "GET", "/models", nil, &result); e == nil {
				done := true
				for _, m := range result.Data {
					if strings.HasPrefix(m.ID, "td-") && m.ID != "td-notes" && m.Status.Value == "loaded" {
						var reply struct{ Success bool }
						done = s.routerCall(child, "POST", "/models/unload", bytes.NewReader(jsonValue(map[string]string{"model": m.ID})), &reply) == nil && reply.Success
					}
				}
				if done {
					handled = last
				}
			}
			stop()
		}
		s.heavy.Unlock()
	}
}

// Both routers also carry the index preset. Replay a failed connection there
// if the optional CPU index process stops after startup.
func (s *studio) notesProxy(dedicated, shared *httputil.ReverseProxy) http.HandlerFunc {
	// An index worker can report a temporary service error before its process
	// exits. Retrying an embeddings query is safe and leaves notes unchanged.
	dedicated.ModifyResponse = func(response *http.Response) error {
		switch response.StatusCode {
		case http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
			return errors.New("the private index is temporarily unavailable")
		}
		return nil
	}
	dedicated.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		if r.Context().Err() != nil {
			return
		}
		body, e := r.GetBody()
		if e != nil {
			http.Error(w, "Could not reopen the notes request", 500)
			return
		}
		copy := r.Clone(r.Context())
		copy.Body = body
		s.inferenceLane.Lock()
		defer s.inferenceLane.Unlock()
		if r.Context().Err() != nil {
			return
		}
		shared.ServeHTTP(w, copy)
	}
	return func(w http.ResponseWriter, r *http.Request) {
		if s.indexPressure.Load() {
			s.inferenceLane.Lock()
			defer s.inferenceLane.Unlock()
			if r.Context().Err() != nil {
				return
			}
			shared.ServeHTTP(w, r)
			return
		}
		data, e := io.ReadAll(r.Body)
		if e != nil {
			http.Error(w, "Invalid notes request", 400)
			return
		}
		r.GetBody = func() (io.ReadCloser, error) { return io.NopCloser(bytes.NewReader(data)), nil }
		r.Body, _ = r.GetBody()
		dedicated.ServeHTTP(w, r)
	}
}
