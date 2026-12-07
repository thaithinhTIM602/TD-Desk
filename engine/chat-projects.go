package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type chatProject struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func projectDir(state, course string) string { return filepath.Join(state, "ChatProjects", course) }

func projectIndex(dir string) ([]chatProject, error) {
	items := []chatProject{}
	err := readJSON(filepath.Join(dir, "index.json"), &items)
	if os.IsNotExist(err) {
		return []chatProject{}, nil
	}
	return items, err
}

func validProjects(items []chatProject) bool {
	if items == nil || len(items) > 500 {
		return false
	}
	ids, names := map[string]bool{}, map[string]bool{}
	for _, item := range items {
		name := strings.ToLower(strings.TrimSpace(item.Name))
		if !ident.MatchString(item.ID) || name == "" || strings.TrimSpace(item.Name) != item.Name || len([]rune(item.Name)) > 80 || ids[item.ID] || names[name] {
			return false
		}
		ids[item.ID], names[name] = true, true
	}
	return true
}

// A removed folder never regains its old ID. Its chats resolve to Ungrouped,
// including chats in the recovery bin and saves from an older browser tab.
func liveProject(items []chatProject, id string) string {
	if id != "" {
		for _, p := range items {
			if p.ID == id {
				return id
			}
		}
	}
	return ""
}

func (s *studio) projectsAPI(w http.ResponseWriter, r *http.Request, course string) {
	dir := projectDir(s.state, course)
	unlock, err := studioLock(dir, "project-index", false)
	if err != nil {
		chatError(w, err)
		return
	}
	defer unlock()
	items, err := projectIndex(dir)
	if err != nil {
		chatError(w, err)
		return
	}
	if r.Method == "GET" {
		jsonOut(w, items)
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Use GET or POST.", 405)
		return
	}
	var change struct{ Action, ID, Name string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&change) != nil {
		http.Error(w, "Unreadable project.", 400)
		return
	}
	name := strings.TrimSpace(change.Name)
	if change.Action != "delete" {
		if name == "" || len([]rune(name)) > 80 {
			http.Error(w, "Use a project name between 1 and 80 characters.", 400)
			return
		}
		for _, item := range items {
			if strings.EqualFold(item.Name, name) && (change.Action == "create" || item.ID != change.ID) {
				http.Error(w, "A project with that name already exists.", 409)
				return
			}
		}
	}
	var result chatProject
	switch change.Action {
	case "create":
		if len(items) >= 500 {
			http.Error(w, "This course already has 500 projects.", 400)
			return
		}
		result = chatProject{newID(), name}
		items = append(items, result)
	case "rename", "delete":
		index := -1
		for i, item := range items {
			if item.ID == change.ID {
				index = i
				break
			}
		}
		if index < 0 {
			http.Error(w, "Project no longer exists.", 404)
			return
		}
		result = items[index]
		if change.Action == "delete" {
			items = append(items[:index], items[index+1:]...)
		} else {
			result.Name = name
			items[index] = result
		}
	default:
		http.Error(w, "Unknown project action.", 400)
		return
	}
	if err := atomicValue(dir, "index.json", items); err != nil {
		chatError(w, err)
		return
	}
	jsonOut(w, result)
}

func archiveProjects(data []byte) error {
	var items []chatProject
	if json.Unmarshal(data, &items) != nil || !validProjects(items) {
		return errors.New("Invalid chat project list")
	}
	return nil
}

func (s *studio) listProjectChats(course string, deleted bool, query string) ([]chatSummary, error) {
	rows, err := chatList(threadsDir(s.state, course), deleted, query, time.Now())
	if err != nil {
		return nil, err
	}
	items, err := projectIndex(projectDir(s.state, course))
	if err != nil {
		return nil, err
	}
	active := map[string]bool{}
	for _, item := range items {
		active[item.ID] = true
	}
	for i := range rows {
		if !active[rows[i].Project] {
			rows[i].Project = ""
		}
	}
	return rows, nil
}
