package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
)

type reasoningBudgets struct {
	Quick                 int `json:"quick"`
	Deep                  int `json:"deep"`
	MinimumDeepCompletion int `json:"minimumDeepCompletion"`
}

// Keep the quick budget in the llama.cpp preset. The deep setting belongs to Desk.
func parseReasoningBudgets(lines []string) (reasoningBudgets, []string, error) {
	var budgets reasoningBudgets
	cleaned := make([]string, 0, len(lines))
	for _, line := range lines {
		key, value, _ := strings.Cut(line, "=")
		key = strings.TrimSpace(key)
		if key != "td-deep-reasoning-budget" {
			cleaned = append(cleaned, line)
		}
		if key != "reasoning-budget" && key != "td-deep-reasoning-budget" {
			continue
		}
		count, err := strconv.Atoi(strings.TrimSpace(value))
		if err != nil || count < 1 || count > 4096 {
			return budgets, nil, fmt.Errorf("invalid %s in models.ini", key)
		}
		if key == "reasoning-budget" {
			budgets.Quick = count
		} else {
			budgets.Deep = count
		}
	}
	if budgets.Quick == 0 || budgets.Deep < budgets.Quick {
		return budgets, nil, fmt.Errorf("models.ini needs positive quick and deep reasoning budgets with deep at least as large as quick")
	}
	// Hidden reasoning counts toward max_tokens. Leave room to end thinking and answer.
	budgets.MinimumDeepCompletion = budgets.Deep + 384
	return budgets, cleaned, nil
}

func (b reasoningBudgets) completionLimit(requested int) int {
	return max(requested, b.MinimumDeepCompletion)
}

func (b reasoningBudgets) applyRequest(r *http.Request) error {
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		return err
	}
	r.Body.Close()
	r.Body = io.NopCloser(bytes.NewReader(raw))
	var options struct {
		Model    string
		Template struct {
			Thinking *bool `json:"enable_thinking"`
		} `json:"chat_template_kwargs"`
		MaxTokens int `json:"max_tokens"`
	}
	if err = json.Unmarshal(raw, &options); err != nil {
		return err
	}
	if options.Model != "td-desk" || options.Template.Thinking == nil {
		return nil
	}
	var body map[string]json.RawMessage
	if err = json.Unmarshal(raw, &body); err != nil {
		return err
	}
	budget := b.Quick
	if *options.Template.Thinking {
		budget = b.Deep
		if options.MaxTokens > 0 {
			body["max_tokens"] = json.RawMessage(strconv.Itoa(b.completionLimit(options.MaxTokens)))
		}
	}
	body["reasoning_budget_tokens"] = json.RawMessage(strconv.Itoa(budget))
	raw, err = json.Marshal(body)
	if err != nil {
		return err
	}
	r.Body = io.NopCloser(bytes.NewReader(raw))
	r.ContentLength = int64(len(raw))
	r.Header.Set("Content-Length", strconv.Itoa(len(raw)))
	return nil
}
