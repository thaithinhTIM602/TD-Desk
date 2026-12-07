package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// Keep measurements on this Mac. The on-disk schema has no fields for prompts, filenames or excerpts.
type sessionTiming struct {
	Kind     string    `json:"kind"`
	Source   string    `json:"source,omitempty"`
	First    *float64  `json:"firstMs,omitempty"`
	Lookup   float64   `json:"lookupMs,omitempty"`
	Total    float64   `json:"totalMs"`
	Recorded time.Time `json:"recorded"`
}

func (v sessionTiming) valid() bool {
	switch v.Kind {
	case "reply", "drawing", "calculation", "check", "file", "page":
	default:
		return false
	}
	switch v.Source {
	case "", "searched", "reused", "original", "mixed":
	default:
		return false
	}
	if v.Total < 0 || v.Total > 24*60*60*1000 || v.Lookup < 0 || v.Lookup > v.Total {
		return false
	}
	return v.First == nil || (*v.First >= 0 && *v.First <= v.Total)
}
func (s *studio) sessionTimings(w http.ResponseWriter, r *http.Request) {
	const name = "session-timings.json"
	dir := filepath.Join(s.state, "Model Checks")
	unlock, e := studioLock(dir, "session-times", false)
	if e != nil {
		http.Error(w, "Could not open session timings.", 500)
		return
	}
	defer unlock()
	rows := []sessionTiming{}
	path := filepath.Join(dir, name)
	if e = readJSON(path, &rows); e != nil && !errors.Is(e, os.ErrNotExist) {
		http.Error(w, "Could not read session timings.", 500)
		return
	}
	switch r.Method {
	case "GET":
		jsonOut(w, rows)
		return
	case "DELETE":
		rows = []sessionTiming{}
	case "POST":
		var value sessionTiming
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&value) != nil || decoder.Decode(new(any)) != io.EOF || !value.valid() {
			http.Error(w, "Invalid timing.", 400)
			return
		}
		value.Recorded = time.Now().UTC()
		if len(rows) >= 30 {
			rows = rows[len(rows)-29:]
		}
		rows = append(rows, value)
	default:
		http.Error(w, "Method unavailable.", 405)
		return
	}
	if e = atomicValue(dir, name, rows); e != nil {
		http.Error(w, "Could not save session timings.", 500)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// Both project and note edits are committed by atomic rename. The revision is small
// enough to check before reusing a passage or opening an original in another tab.
func (s *studio) sourceRevision(w http.ResponseWriter, r *http.Request) {
	scope := r.URL.Query().Get("course")
	if r.Method != "GET" || !ident.MatchString(scope) {
		http.Error(w, "Invalid source revision request.", 400)
		return
	}
	digest := sha256.New()
	for i, path := range []string{filepath.Join(courseDir(s.state), scope+".json"), filepath.Join(s.state, "CourseNotes", scope)} {
		info, e := os.Stat(path)
		if i == 1 && errors.Is(e, os.ErrNotExist) {
			continue
		}
		if e != nil {
			http.Error(w, "Project sources are unavailable.", 404)
			return
		}
		id, _ := identifyAsset(info)
		fmt.Fprintln(digest, id)
	}
	jsonOut(w, map[string]string{"revision": fmt.Sprintf("%x", digest.Sum(nil))})
}
