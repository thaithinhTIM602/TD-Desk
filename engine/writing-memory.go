package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

type editMemory struct {
	ID     string `json:"id"`
	Rule   string `json:"rule"`
	Before string `json:"before"`
	After  string `json:"after"`
}

func (s *studio) writingMemory(w http.ResponseWriter, r *http.Request) {
	unlock, e := studioLock(s.state, "writing-memory", false)
	if e != nil {
		http.Error(w, "Cannot open writing preferences.", 500)
		return
	}
	defer unlock()
	items := []editMemory{}
	if b, e := os.ReadFile(filepath.Join(s.state, "writing-memory.json")); e == nil {
		if json.Unmarshal(b, &items) != nil {
			http.Error(w, "Could not read saved writing preferences.", 500)
			return
		}
	}
	if r.Method == "GET" {
		jsonOut(w, items)
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Unsupported method.", 405)
		return
	}
	var cmd struct {
		Remove string
		Items  []editMemory
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 30<<10)).Decode(&cmd) != nil {
		http.Error(w, "Invalid preferences.", 400)
		return
	}
	if cmd.Remove != "" {
		var keep []editMemory
		for _, v := range items {
			if v.ID != cmd.Remove {
				keep = append(keep, v)
			}
		}
		items = keep
	}
	for _, v := range cmd.Items {
		v.Rule = clipText(strings.TrimSpace(v.Rule), 260)
		v.Before = clipText(v.Before, 200)
		v.After = clipText(v.After, 200)
		if v.Rule == "" && v.Before == v.After {
			continue
		}
		dup := false
		for _, j := range items {
			if j.Rule == v.Rule && j.Before == v.Before && j.After == v.After {
				dup = true
			}
		}
		if !dup {
			v.ID = newID()
			items = append(items, v)
		}
	}
	if len(items) > 32 {
		items = items[len(items)-32:]
	}
	if items == nil {
		items = []editMemory{}
	}
	if e := atomicValue(s.state, "writing-memory.json", items); e != nil {
		http.Error(w, "Could not save preferences.", 500)
		return
	}
	jsonOut(w, items)
}
