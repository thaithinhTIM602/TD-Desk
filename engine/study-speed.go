package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"
)

type speedSample struct {
	PromptTokens       int     `json:"-"`
	PromptMilliseconds float64 `json:"-"`
	Name               string  `json:"name"`
	First              float64 `json:"firstSeconds"`
	Total              float64 `json:"seconds"`
	Pass               bool    `json:"pass"`
	Answer             string  `json:"-"`
}
type speedTrial struct {
	ID         string    `json:"id"`
	Approved   bool      `json:"approved"`
	When       time.Time `json:"when"`
	Reason     string    `json:"reason"`
	Base       float64   `json:"baselineSeconds,omitempty"`
	Draft      float64   `json:"draftSeconds,omitempty"`
	FirstBase  float64   `json:"firstBaseline,omitempty"`
	FirstDraft float64   `json:"firstDraft,omitempty"`
	Matched    int       `json:"matched"`
	Count      int       `json:"count"`
}
type studyProbe struct {
	name, prompt, chart string
	terms               []string
	exact               bool
}

var studyProbes = []studyProbe{
	{"Calculate a change", "The rate rises from 3% to 5%. Give the difference in percentage points and no other words except its unit.", "", []string{"2 percentage points"}, true},
	{"Use a cited chapter", "Page 4: A binding price ceiling is below equilibrium. At the ceiling buyers want 80 units and sellers offer 50 units. Explain the shortage to a first-year student in 30 to 55 words. State the quantity missing, show the subtraction, and cite [p. 4].", "", []string{"30", "80", "50", "[p. 4]"}, false},
	{"Identify missing evidence", "Page 7 reports that a student bought a notebook. What price did the student pay? Output exactly UNKNOWN if that information is missing.", "", []string{"unknown"}, true},
	{"Read a chart", "In the chart, what is the first labeled year in which Online is lower than Campus? Return only the year.", "course-registrations.png", []string{"2024"}, true},
	{"Explain a graph", "Market equations: Qd = 100 - 2P and Qs = 20 + 2P. Explain in 35 to 65 words how to find the equilibrium price and quantity. Substitute the price into both equations. Use the words price, quantity, demand, and supply.", "", []string{"20", "60", "100", "price", "quantity", "demand", "supply"}, false},
}

var draftingProbes = append(append([]studyProbe(nil), studyProbes...), []studyProbe{
	{"Opportunity cost", "One worker can bake 8 loaves or 4 cakes per hour. How many loaves are forgone per cake? Give the number only.", "", []string{"2"}, true},
	{"Index", "An index rises from 100 to 108. Give its percentage increase as a number only.", "", []string{"8"}, true},
	{"Marginal cost", "Total cost rises from 50 to 62 when output rises from 5 to 6. Give marginal cost as a number only.", "", []string{"12"}, true},
	{"Net exports", "Exports are 70 and imports are 45. Give net exports as a number only.", "", []string{"25"}, true},
	{"Occupancy", "A hotel sells 75 out of 100 available rooms. Give occupancy as a percent number only.", "", []string{"75"}, true},
}...)

func compactResponse(s string) string { return strings.Join(strings.Fields(strings.ToLower(s)), " ") }
func passesProbe(p studyProbe, s string) bool {
	text := compactResponse(s)
	if p.exact {
		return strings.Trim(text, " .*\n") == p.terms[0]
	}
	if len(strings.Fields(text)) < 18 {
		return false
	}
	for _, term := range p.terms {
		if !strings.Contains(text, term) {
			return false
		}
		if term[0] >= '0' && term[0] <= '9' && !regexp.MustCompile(`(^|[^0-9.])`+term+`([^0-9.]|\.(?:\s|$)|$)`).MatchString(text) {
			return false
		}
	}
	if p.name == "Explain a graph" {
		price := regexp.MustCompile(`(?:price|\bp)\s*(?:is|of|=|:|equals|at)?\s*\$?20\b`)
		quantity := regexp.MustCompile(`(?:quantity|\bq)\s*(?:is|of|=|:|equals|at)?\s*60\b|\b60 units\b`)
		if !price.MatchString(text) || !quantity.MatchString(text) {
			return false
		}
	}
	if p.name == "Use a cited chapter" && !regexp.MustCompile(`\b30(?:[- ]unit)?\s+(?:units|shortage)|shortage\s*(?:is|of|=|:)\s*30\b|\b30\s+fewer\b`).MatchString(text) {
		return false
	}
	return true
}
func (s *studio) timedAnswer(ctx context.Context, model string, p studyProbe) (speedSample, error) {
	out := speedSample{Name: p.name}
	var content any = p.prompt
	if p.chart != "" {
		pic, e := os.ReadFile(filepath.Join(s.kit, "setup", p.chart))
		if e != nil {
			return out, e
		}
		content = []any{map[string]any{"type": "text", "text": p.prompt}, map[string]any{"type": "image_url", "image_url": map[string]string{"url": "data:image/png;base64," + base64.StdEncoding.EncodeToString(pic)}}}
	}
	payload := map[string]any{"model": model, "stream": true, "temperature": 0, "seed": 42, "cache_prompt": false, "max_tokens": 180, "chat_template_kwargs": map[string]bool{"enable_thinking": false}, "messages": []any{map[string]any{"role": "user", "content": content}}}
	req, e := http.NewRequestWithContext(ctx, "POST", s.router+"/v1/chat/completions", bytes.NewReader(jsonValue(payload)))
	if e != nil {
		return out, e
	}
	req.Header.Set("Authorization", "Bearer "+s.key)
	req.Header.Set("Content-Type", "application/json")
	start := time.Now()
	res, e := http.DefaultClient.Do(req)
	if e != nil {
		return out, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return out, errors.New("the engine could not run one of the two presets")
	}
	lines := bufio.NewScanner(res.Body)
	lines.Buffer(make([]byte, 8192), 2<<20)
	var answer strings.Builder
	complete := false
	clipped := false
	for lines.Scan() {
		line := strings.TrimSpace(lines.Text())
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		line = strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if line == "[DONE]" {
			complete = true
			break
		}
		var event struct {
			Timings struct {
				Count        int     `json:"prompt_n"`
				Milliseconds float64 `json:"prompt_ms"`
			}
			Error   json.RawMessage
			Choices []struct {
				Delta  struct{ Content string }
				Finish string `json:"finish_reason"`
			}
		}
		if json.Unmarshal([]byte(line), &event) != nil || len(event.Error) > 0 && string(event.Error) != "null" {
			return out, errors.New("invalid model response during timing")
		}
		if event.Timings.Count > 0 && event.Timings.Milliseconds > 0 {
			out.PromptTokens = event.Timings.Count
			out.PromptMilliseconds = event.Timings.Milliseconds
		}
		for _, c := range event.Choices {
			if out.First == 0 && strings.TrimFunc(c.Delta.Content, unicode.IsSpace) != "" {
				out.First = time.Since(start).Seconds()
			}
			answer.WriteString(c.Delta.Content)
			if c.Finish == "length" {
				clipped = true
			}
			if c.Finish == "stop" {
				complete = true
			}
		}
	}
	if e = lines.Err(); e != nil {
		return out, e
	}
	out.Total = time.Since(start).Seconds()
	out.Answer = compactResponse(answer.String())
	out.Pass = !clipped && passesProbe(p, out.Answer)
	if !complete || out.First == 0 {
		return out, errors.New("the engine did not finish a visible answer")
	}
	return out, nil
}
func middle(values []float64) float64 {
	sort.Float64s(values)
	n := len(values)
	if n == 0 {
		return 0
	}
	return (values[(n-1)/2] + values[n/2]) / 2
}
func decideSpeed(base, draft []speedSample) speedTrial {
	result := speedTrial{Count: len(base), When: time.Now()}
	var bt, dt, bf, df []float64
	wins := 0
	if len(base) == 0 || len(base) != len(draft) {
		result.Reason = "The comparison was incomplete."
		return result
	}
	for i, a := range base {
		b := draft[i]
		if a.Pass && b.Pass && a.Name == b.Name && a.Answer == b.Answer {
			result.Matched++
		}
		if b.Total < a.Total {
			wins++
		}
		bt = append(bt, a.Total)
		dt = append(dt, b.Total)
		bf = append(bf, a.First)
		df = append(df, b.First)
	}
	result.Base = middle(bt)
	result.Draft = middle(dt)
	result.FirstBase = middle(bf)
	result.FirstDraft = middle(df)
	if result.Matched != result.Count {
		result.Reason = "Standard generation selected. The accuracy or answer-match check differed."
		return result
	}
	if result.Draft > result.Base*.9 || wins <= len(base)/2 || result.FirstDraft > result.FirstBase*1.10+.025 {
		result.Reason = "Standard generation selected. The measured speed improvement was too small."
		return result
	}
	result.Approved = true
	result.Reason = "Verified drafting selected. Reopen TD Desk to apply it."
	return result
}
func (s *studio) speedAPI(w http.ResponseWriter, r *http.Request) {
	file := studyTrialRecord(s.state)
	var saved speedTrial
	if readJSON(file, &saved) != nil || saved.ID != s.study.ID {
		saved = speedTrial{}
	}
	reply := func() { jsonOut(w, map[string]any{"runtime": s.study, "result": saved}) }
	if r.Method == "GET" {
		reply()
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method unavailable", 405)
		return
	}
	// Consume the small control payload so net/http can observe a browser disconnect
	// while inference is in flight. Closing Settings must release the model promptly.
	if _, err := io.Copy(io.Discard, http.MaxBytesReader(w, r.Body, 4096)); err != nil {
		http.Error(w, "Invalid speed comparison request.", http.StatusBadRequest)
		return
	}
	if !s.heavy.TryLock() {
		http.Error(w, "Finish the current model task first.", 409)
		return
	}
	defer s.heavy.Unlock()
	if r.URL.Query().Get("action") == "reset" {
		saved = speedTrial{ID: s.study.ID, When: time.Now(), Reason: "Standard generation selected. Reopen TD Desk to apply it."}
	} else if r.URL.Query().Get("action") == "test" {
		if !s.study.Supported {
			http.Error(w, "This engine does not support the drafting comparison.", 409)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 36*time.Minute)
		defer cancel()
		samples := [2][]speedSample{}
		names := [2]string{"td-study-baseline", "td-study-draft"}
		// Reverse the order in round two. A separate warm-up excludes model loading from generation timing.
		for _, i := range []int{0, 1, 1, 0} {
			_, e := s.timedAnswer(ctx, names[i], studyProbe{name: "Warm up", prompt: "Reply only OK.", terms: []string{"ok"}, exact: true})
			if e != nil {
				if r.Context().Err() == nil {
					http.Error(w, e.Error(), 502)
				}
				return
			}
			for _, p := range draftingProbes {
				sample, err := s.timedAnswer(ctx, names[i], p)
				if err != nil {
					if r.Context().Err() == nil {
						http.Error(w, err.Error(), 502)
					}
					return
				}
				samples[i] = append(samples[i], sample)
			}
		}
		if ctx.Err() != nil {
			return
		}
		saved = decideSpeed(samples[0], samples[1])
		saved.ID = s.study.ID
	} else {
		http.Error(w, "Unknown speed control", 400)
		return
	}
	if e := atomicValue(filepath.Dir(file), filepath.Base(file), saved); e != nil {
		http.Error(w, "Could not save the speed selection.", 500)
		return
	}
	reply()
}
