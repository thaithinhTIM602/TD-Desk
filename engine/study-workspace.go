package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
)

// Small settings records are independent of chat autosaves and use optimistic concurrency.
type learningRecord struct {
	Version int             `json:"version"`
	Value   json.RawMessage `json:"value"`
}

func (s *studio) learningRecord(w http.ResponseWriter, r *http.Request) {
	k := r.URL.Query().Get("item")
	course := r.URL.Query().Get("course")
	if k != "coverage" && k != "release-tests" && k != "project-rules" && k != "missed" && k != "scan-confirmations" {
		http.NotFound(w, r)
		return
	}
	if k == "release-tests" {
		course = "device"
	} else if _, e := getCourse(courseDir(s.state), course); e != nil {
		http.Error(w, "Unknown project", 404)
		return
	}
	if r.Method != "GET" && r.Method != "PUT" {
		http.Error(w, "Expected GET or PUT", 405)
		return
	}
	dir := filepath.Join(s.state, "Learning", course)
	unlock, e := studioLock(dir, k, false)
	if e != nil {
		http.Error(w, "Could not lock learning record", 500)
		return
	}
	defer unlock()
	old := learningRecord{Value: json.RawMessage("null")}
	e = readJSON(filepath.Join(dir, k+".json"), &old)
	if e != nil && !errors.Is(e, os.ErrNotExist) {
		http.Error(w, "Could not read learning record", 500)
		return
	}
	if r.Method == "GET" {
		jsonOut(w, old)
		return
	}
	var next learningRecord
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 512<<10))
	if decoder.Decode(&next) != nil || decoder.Decode(new(any)) != io.EOF || len(next.Value) == 0 {
		http.Error(w, "Invalid learning record", 400)
		return
	}
	if next.Version != old.Version {
		http.Error(w, "This record changed in another tab", 409)
		return
	}
	next.Version++
	if e = atomicValue(dir, k+".json", next); e != nil {
		http.Error(w, "Could not save this record", 500)
		return
	}
	jsonOut(w, next)
}
