package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

const defaultStudyStyle = "Give me a short answer to a short question. When I’m learning, start with the idea in everyday words, define unfamiliar terms, and work through one concrete example. For math, show the formula, substitute numbers, and keep the units. Use school, work, money or daily life when relevant. For quizzes, ask five questions one at a time and give feedback after each answer. Keep my wording and voice when revising. Ask one focused question if a missing detail changes the answer."

type learningStyle struct {
	Text string `json:"text"`
}

func (s *studio) studyStyle(w http.ResponseWriter, r *http.Request) {
	file := filepath.Join(s.state, "learning-style.json")
	unlock, e := studioLock(s.state, "learning-style", false)
	if e != nil {
		http.Error(w, e.Error(), 500)
		return
	}
	defer unlock()
	current := learningStyle{defaultStudyStyle}
	if e = readJSON(file, &current); e != nil && !errors.Is(e, os.ErrNotExist) {
		http.Error(w, "Could not read the saved learning preferences.", 500)
		return
	}
	if r.Method == "POST" {
		var change struct {
			Action, Text string
			Previous     *string
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 12<<10)).Decode(&change) != nil {
			http.Error(w, "Invalid learning preferences.", 400)
			return
		}
		switch change.Action {
		case "set", "reset":
			if change.Previous != nil && *change.Previous != current.Text {
				http.Error(w, "Preferences changed in another tab. Reopen Settings to see them.", 409)
				return
			}
			if change.Action == "reset" {
				current.Text = defaultStudyStyle
			} else {
				current.Text = strings.TrimSpace(change.Text)
			}
		case "append":
			line := strings.TrimSpace(change.Text)
			if line == "" {
				http.Error(w, "Enter a preference.", 400)
				return
			}
			found := false
			for _, old := range strings.Split(current.Text, "\n") {
				if strings.EqualFold(strings.TrimSpace(old), line) {
					found = true
					break
				}
			}
			if !found {
				current.Text = strings.TrimSpace(current.Text + "\n" + line)
			}
		default:
			http.Error(w, "Unknown preference action.", 400)
			return
		}
		if utf8.RuneCountInString(current.Text) > 1200 {
			http.Error(w, "Keep learning preferences within 1,200 characters.", 400)
			return
		}
		if e = atomicValue(s.state, "learning-style.json", current); e != nil {
			http.Error(w, "Could not save learning preferences.", 500)
			return
		}
	} else if r.Method != "GET" {
		http.Error(w, "Method unavailable", 405)
		return
	}
	jsonOut(w, struct {
		Text    string `json:"text"`
		Default bool   `json:"default"`
	}{current.Text, current.Text == defaultStudyStyle})
}
