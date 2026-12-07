package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestContextPreset(t *testing.T) {
	dir := t.TempDir()
	raw, err := os.ReadFile("models.ini")
	if err != nil {
		t.Fatal(err)
	}
	in := filepath.Join(dir, "models.ini")
	if err = os.WriteFile(in, raw, 0600); err != nil {
		t.Fatal(err)
	}
	first, err := configureStudy(in, "/usr/bin/true", "..", dir)
	if err != nil || first.Context != 8192 || first.CandidateContext != 16384 {
		t.Fatalf("%+v %v", first, err)
	}
	inspect := func(want map[string][]string) {
		t.Helper()
		raw, err := os.ReadFile(in)
		if err != nil {
			t.Fatal(err)
		}
		for group, options := range want {
			_, tail, ok := strings.Cut(string(raw), "["+group+"]\n")
			if !ok {
				t.Fatal(group)
			}
			body, _, _ := strings.Cut(tail, "\n[")
			for _, option := range options {
				if !strings.Contains(body, option) {
					t.Fatalf("%s missing %s", group, option)
				}
			}
		}
	}
	inspect(map[string][]string{
		"td-desk":      {"ctx-size = 8192", "n-gpu-layers = 999", "reasoning-budget = 224"},
		"td-batch-128": {"ctx-size = 16384", "cache-type-k = q8_0", "cache-type-v = q8_0", "flash-attn = on", "batch-size = 512", "ubatch-size = 128", "mmproj ="},
		"td-batch-512": {"ctx-size = 16384", "batch-size = 512", "ubatch-size = 512", "mmproj ="},
		"td-notes":     {"ctx-size = 512"},
	})
	path := comparisonPath(dir)
	result := contextComparison{ID: first.ID, Context: 16384, Winner: 512, LimitBytes: batchMemoryCeiling,
		Rows: []batchMeasurement{{Batch: 512, Eligible: true, PeakEngineBytes: 8_000_000_000, PromptTokensPerSecond: 160, VisionPassed: true, Passed: 6, Count: 6}}}
	if err = atomicValue(filepath.Dir(path), filepath.Base(path), result); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(in, raw, 0600); err != nil {
		t.Fatal(err)
	}
	second, err := configureStudy(in, "/usr/bin/true", "..", dir)
	if err != nil || second.Context != 16384 {
		t.Fatalf("%+v %v", second, err)
	}
	inspect(map[string][]string{"td-desk": {"ctx-size = 16384", "ubatch-size = 512", "cache-type-k = q8_0"}})
}

func TestBatchSelectionAndPeak(t *testing.T) {
	rows := []batchMeasurement{{Batch: 128, Eligible: true, PromptTokensPerSecond: 100}, {Batch: 512, Eligible: false, PromptTokensPerSecond: 150}}
	if fastestBatch(rows) != 128 {
		t.Fatal("failed candidate won")
	}
	rows[1].Eligible = true
	if fastestBatch(rows) != 512 {
		t.Fatal("fastest eligible candidate lost")
	}
	peak, err := benchmarkProcessTree("10 1\n11 10\n12 1", 10, func(pid int) (uint64, error) { return uint64(pid), nil })
	if err != nil || peak != 21 {
		t.Fatalf("%v %v", peak, err)
	}
	if _, err = benchmarkProcessTree("10 1\n11 10\n12 10", 10, func(pid int) (uint64, error) { return uint64(pid), nil }); err == nil {
		t.Fatal("ambiguous process tree")
	}
}

func TestBatchPromptTimings(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprintln(w, `data: {"choices":[{"delta":{"content":"416"}}]}`)
		fmt.Fprintln(w, `data: {"choices":[{"delta":{},"finish_reason":"stop"}],"timings":{"prompt_n":12945,"prompt_ms":2200.5}}`)
		fmt.Fprintln(w, "data: [DONE]")
	}))
	defer server.Close()
	s := studio{router: server.URL, kit: ".."}
	sample, err := s.timedAnswer(context.Background(), "td-batch-512", studyProbe{name: "Vision", prompt: "Read the number", chart: "vision-check.png", terms: []string{"416"}, exact: true})
	if err != nil || !sample.Pass || sample.PromptTokens != 12945 || sample.PromptMilliseconds != 2200.5 {
		t.Fatalf("%+v %v", sample, err)
	}
}
