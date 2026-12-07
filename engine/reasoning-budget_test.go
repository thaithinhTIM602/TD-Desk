package main

import (
	"encoding/json"
	"io"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestReasoningModes(t *testing.T) {
	raw, err := os.ReadFile("models.ini")
	if err != nil {
		t.Fatal(err)
	}
	main := strings.SplitN(strings.SplitN(string(raw), "[td-desk]", 2)[1], "[td-notes]", 2)[0]
	b, clean, err := parseReasoningBudgets(strings.Split(main, "\n"))
	if err != nil || b.Quick != 224 || b.Deep != 1536 || strings.Contains(strings.Join(clean, "\n"), "td-deep") {
		t.Fatalf("%+v %v %v", b, clean, err)
	}
	for _, c := range []struct {
		model, thinking string
		budget, limit   int
	}{
		{"td-desk", "false", 224, 640}, {"td-desk", "true", 1536, 1920}, {"td-inkling", "true", 320, 640},
	} {
		body := `{"model":"` + c.model + `","chat_template_kwargs":{"enable_thinking":` + c.thinking + `},"reasoning_budget_tokens":320,"max_tokens":640}`
		r := httptest.NewRequest("POST", "/v1/chat/completions", strings.NewReader(body))
		if err := b.applyRequest(r); err != nil {
			t.Fatal(err)
		}
		got, _ := io.ReadAll(r.Body)
		var fields map[string]any
		if err := json.Unmarshal(got, &fields); err != nil {
			t.Fatal(err)
		}
		if fields["reasoning_budget_tokens"] != float64(c.budget) || fields["max_tokens"] != float64(c.limit) || int64(len(got)) != r.ContentLength {
			t.Fatal(string(got))
		}
	}
}
