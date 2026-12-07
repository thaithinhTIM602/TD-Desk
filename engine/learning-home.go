// The sidebar has a single namespace on this Mac. Legacy chat files stay at their
// original paths, even when two imported courses used the same internal chat ID.
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type learningFolder struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Scope     string `json:"scope"`
	Owner     string `json:"owner,omitempty"`
	Legacy    string `json:"legacy,omitempty"`
	Archived  bool   `json:"archived,omitempty"`
	RestoreID string `json:"restoreID,omitempty"`
}
type learningHome struct {
	Home    string           `json:"home"`
	Main    string           `json:"mainChat,omitempty"`
	Folders []learningFolder `json:"folders"`
}

func (h learningHome) folder(key string) (learningFolder, bool) {
	for _, f := range h.Folders {
		if key == f.ID {
			return f, true
		}
	}
	return learningFolder{}, false
}
func (h learningHome) project(owner, legacy string, assigned *string) string {
	if assigned != nil {
		if _, ok := h.folder(*assigned); ok {
			return *assigned
		}
		return ""
	}
	if legacy != "" {
		for _, f := range h.Folders {
			if f.Owner == owner && f.Legacy == legacy {
				return f.ID
			}
		}
	}
	for _, f := range h.Folders {
		if f.Owner == owner && f.Legacy == "" {
			return f.ID
		}
	}
	return ""
}
func courseIDs(state string) ([]string, error) {
	entries, e := os.ReadDir(courseDir(state))
	if e != nil {
		return nil, e
	}
	var ids []string
	for _, entry := range entries {
		id, ok := strings.CutSuffix(entry.Name(), ".json")
		if ok && ident.MatchString(id) && entry.Type().IsRegular() {
			ids = append(ids, id)
		}
	}
	return ids, nil
}
func stableScope(course, project string) string {
	digest := sha256.Sum256([]byte("TD Desk project:" + course + ":" + project))
	return hex.EncodeToString(digest[:16])
}
func inheritShelf(state, owner, scope, name string, sources []json.RawMessage) error {
	dest := filepath.Join(state, "CourseNotes", scope)
	if e := os.MkdirAll(dest, 0700); e != nil {
		return e
	}
	origin := filepath.Join(state, "CourseNotes", owner)
	entries, e := os.ReadDir(origin)
	if e != nil && !os.IsNotExist(e) {
		return e
	}
	for _, entry := range entries {
		filename := entry.Name()
		if !entry.Type().IsRegular() || !validID(strings.TrimSuffix(filename, ".json")) || !strings.HasSuffix(filename, ".json") {
			continue
		}
		// All subsequent edits commit by rename. Independent copies also allow direct file repairs.
		var n indexedNote
		if e := readJSON(filepath.Join(origin, filename), &n); e != nil {
			return e
		}
		if e := atomicValue(dest, filename, n); e != nil {
			return e
		}
	}
	return atomicValue(courseDir(state), scope+".json", course{ID: scope, Title: name, Sources: sources, Version: 1, Updated: time.Now().UTC().Format(time.RFC3339Nano)})
}
func sourceSpace(state, id, name string) error {
	return atomicValue(courseDir(state), id+".json", course{ID: id, Title: name, Version: 1, Updated: time.Now().UTC().Format(time.RFC3339Nano)})
}
func loadLearningHome(state string) (learningHome, error) {
	var h learningHome
	e := readJSON(filepath.Join(state, "learning-home.json"), &h)
	if e == nil {
		// A deleted main conversation stays in the bin under its original ID.
		// Rotate the pin once so restoring it yields an ordinary side chat.
		if h.Main != "" {
			files := chatFiles{threadsDir(state, h.Home), h.Main}
			if err := files.missing(); os.IsNotExist(err) {
				return h, nil
			} else if err != errChatDeleted {
				return h, err
			}
		}
		h.Main = newID()
		return h, atomicValue(state, "learning-home.json", h)
	}
	if !os.IsNotExist(e) {
		return h, e
	}
	current, e := currentCourse(state)
	if e != nil {
		return h, e
	}
	if e = migrateOldNotebook(state, current.ID); e != nil {
		return h, e
	}
	ids, e := courseIDs(state)
	if e != nil {
		return h, e
	}
	// Retain the default notebook as the ungrouped file shelf. A named legacy
	// notebook becomes a visible project with its original notes and chats.
	h.Folders = []learningFolder{}
	inherited := map[string]bool{}
	for _, id := range ids {
		groups, e := projectIndex(projectDir(state, id))
		if e != nil {
			return h, e
		}
		for _, g := range groups {
			inherited[stableScope(id, g.ID)] = true
		}
	}

	for _, id := range ids {
		if inherited[id] || id == stableScope("root", "ungrouped") {
			continue
		}
		p, e := getCourse(courseDir(state), id)
		if e != nil {
			return h, e
		}
		if h.Home == "" && p.Title == "My course notebook" {
			h.Home = id
		} else {
			h.Folders = append(h.Folders, learningFolder{ID: newID(), Name: p.Title, Scope: id, Owner: id})
		}
		groups, e := projectIndex(projectDir(state, id))
		if e != nil {
			return h, e
		}
		for _, g := range groups {
			scope := stableScope(id, g.ID)
			if err := inheritShelf(state, id, scope, g.Name, p.Sources); err != nil {
				return h, err
			}
			h.Folders = append(h.Folders, learningFolder{ID: scope, Name: g.Name, Scope: scope, Owner: id, Legacy: g.ID})
		}
	}
	if h.Home == "" {
		h.Home = stableScope("root", "ungrouped")
		if e = sourceSpace(state, h.Home, "My files"); e != nil {
			return h, e
		}
	}
	h.Main = newID()
	e = atomicValue(state, "learning-home.json", h)
	return h, e
}
func (s *studio) learningState() (learningHome, error) {
	unlock, e := studioLock(s.state, "learning-home", false)
	if e != nil {
		return learningHome{}, e
	}
	defer unlock()
	return loadLearningHome(s.state)
}
func (s *studio) homeAPI(w http.ResponseWriter, r *http.Request, op string) {
	if op == "folders" && r.Method == "POST" {
		s.changeFolder(w, r)
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Use GET.", 405)
		return
	}
	h, e := s.learningState()
	if e != nil {
		chatError(w, e)
		return
	}
	if op == "main-chat" {
		jsonOut(w, h.Home+":"+h.Main)
		return
	}
	if op == "folders" {
		jsonOut(w, h.Folders)
		return
	}
	query := r.URL.Query().Get("q")
	if len([]rune(query)) > 200 {
		http.Error(w, "Search is too long.", 400)
		return
	}
	ids, e := courseIDs(s.state)
	if e != nil {
		chatError(w, e)
		return
	}
	trash := r.URL.Query().Get("view") == "trash"
	rows := []chatSummary{}
	now := time.Now()
	for _, id := range ids {
		batch, e := chatList(threadsDir(s.state, id), trash, query, now)
		if e != nil {
			chatError(w, e)
			return
		}
		for _, item := range batch {
			item.ID = id + ":" + item.ID
			item.Project = h.project(id, item.Project, item.FolderKey)
			item.FolderKey = nil
			rows = append(rows, item)
		}
	}
	sort.SliceStable(rows, func(i, j int) bool {
		if trash {
			return rows[i].DeletedAt > rows[j].DeletedAt
		}
		return rows[i].Updated > rows[j].Updated
	})
	if op == "home" {
		jsonOut(w, map[string]any{"course": h.Home, "mainChat": h.Home + ":" + h.Main, "title": "My files", "folders": h.Folders, "threads": rows, "version": deskVersion})
		return
	}
	jsonOut(w, rows)
}
func (s *studio) changeFolder(w http.ResponseWriter, r *http.Request) {
	var req struct{ Action, ID, Name string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&req) != nil {
		http.Error(w, "Unreadable project.", 400)
		return
	}
	unlock, e := studioLock(s.state, "learning-home", false)
	if e != nil {
		chatError(w, e)
		return
	}
	defer unlock()
	h, e := loadLearningHome(s.state)
	if e != nil {
		chatError(w, e)
		return
	}
	name := strings.TrimSpace(req.Name)
	if req.Action == "restore" {
		if len(req.ID) != 36 || !ident.MatchString(strings.ReplaceAll(req.ID, "-", "")) {
			http.Error(w, "Invalid backup identity.", 400)
			return
		}
		for _, folder := range h.Folders {
			if folder.RestoreID == req.ID {
				jsonOut(w, folder)
				return
			}
		}
	}
	if req.Action == "create" || req.Action == "rename" || req.Action == "restore" {
		if name == "" || len([]rune(name)) > 80 {
			http.Error(w, "Use a name between 1 and 80 characters.", 400)
			return
		}
		used := func(candidate string) bool {
			for _, f := range h.Folders {
				if (req.Action != "rename" || f.ID != req.ID) && strings.EqualFold(f.Name, candidate) {
					return true
				}
			}
			return false
		}
		if used(name) {
			if req.Action != "restore" {
				http.Error(w, "This project name is already in use.", 409)
				return
			}
			base := []rune(name)
			for n := 2; used(name); n++ {
				suffix := fmt.Sprintf(" (%d)", n)
				name = string(base[:min(len(base), 80-len(suffix))]) + suffix
			}
		}
	}
	var f learningFolder
	switch req.Action {
	case "create", "restore":
		if len(h.Folders) >= 500 {
			http.Error(w, "The project list is full.", 400)
			return
		}
		id := newID()
		f = learningFolder{ID: id, Name: name, Scope: id}
		if req.Action == "restore" {
			f.RestoreID = req.ID
		}
		if e = sourceSpace(s.state, id, name); e != nil {
			chatError(w, e)
			return
		}
		h.Folders = append(h.Folders, f)
	case "rename", "delete", "archive", "unarchive":
		var ok bool
		for i, p := range h.Folders {
			if p.ID == req.ID {
				f = p
				ok = true
				switch req.Action {
				case "delete":
					source, err := getCourse(courseDir(s.state), f.Scope)
					if err != nil {
						chatError(w, err)
						return
					}
					notes, err := os.ReadDir(filepath.Join(s.state, "CourseNotes", f.Scope))
					if err != nil && !os.IsNotExist(err) {
						chatError(w, err)
						return
					}
					hasNotes := len(source.Sources) > 0
					for _, n := range notes {
						if strings.HasSuffix(n.Name(), ".json") {
							hasNotes = true
							break
						}
					}
					if hasNotes {
						http.Error(w, "This project has source files. Archive it to keep them, or remove its files before removing the project.", 409)
						return
					}
					h.Folders = append(h.Folders[:i], h.Folders[i+1:]...)
				case "rename":
					f.Name = name
					h.Folders[i] = f
				default:
					f.Archived = req.Action == "archive"
					h.Folders[i] = f
				}
				break
			}
		}
		if !ok {
			http.Error(w, "Project no longer exists.", 404)
			return
		}
	default:
		http.Error(w, "Unknown project action.", 400)
		return
	}
	if e = atomicValue(s.state, "learning-home.json", h); e != nil {
		if req.Action == "create" || req.Action == "restore" {
			_ = os.Remove(filepath.Join(courseDir(s.state), f.Scope+".json"))
		}
		chatError(w, e)
		return
	}
	jsonOut(w, f)
}
