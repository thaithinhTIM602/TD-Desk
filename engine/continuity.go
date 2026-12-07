// Per-course drafts and originals live outside the installation folder.
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type alternateDraft struct {
	Draft          string          `json:"draft"`
	QueuedFollowup string          `json:"queuedFollowup"`
	Picture        json.RawMessage `json:"picture,omitempty"`
}

type conversation struct {
	Pending        bool              `json:"pending,omitempty"`
	FolderKey      *string           `json:"deskProject,omitempty"`
	Project        string            `json:"project,omitempty"`
	Named          bool              `json:"named,omitempty"`
	Writer         string            `json:"writer,omitempty"`
	Edit           int64             `json:"edit,omitempty"`
	ID             string            `json:"id"`
	Version        int               `json:"version"`
	Updated        string            `json:"updated"`
	Title          string            `json:"title"`
	Draft          string            `json:"draft"`
	QueuedFollowup string            `json:"queuedFollowup,omitempty"`
	Recovered      []json.RawMessage `json:"recovered,omitempty"`
	Turns          []json.RawMessage `json:"turns"`
	Picture        json.RawMessage   `json:"picture,omitempty"`
	Settings       json.RawMessage   `json:"settings,omitempty"`
}

func currentCourse(state string) (course, error) {
	release, e := studioLock(state, "course-selection", false)
	if e != nil {
		return course{}, e
	}
	defer release()
	var id string
	b, _ := os.ReadFile(filepath.Join(state, "selected-project.json"))
	json.Unmarshal(b, &id)
	if p, e := getCourse(courseDir(state), id); e == nil {
		return p, nil
	}
	entries, _ := os.ReadDir(courseDir(state))
	var p course
	for _, entry := range entries {
		candidate, e := getCourse(courseDir(state), strings.TrimSuffix(entry.Name(), ".json"))
		if e == nil && candidate.Updated > p.Updated {
			p = candidate
		}
	}
	if p.ID == "" {
		p = course{ID: newID(), Title: "My course notebook", Version: 1, Updated: time.Now().UTC().Format(time.RFC3339Nano)}
		if e = atomicValue(courseDir(state), p.ID+".json", p); e != nil {
			return p, e
		}
	}
	e = atomicValue(state, "selected-project.json", p.ID)
	return p, e
}
func readJSON(file string, v any) error {
	b, e := os.ReadFile(file)
	if e != nil {
		return e
	}
	return json.Unmarshal(b, v)
}
func threadsDir(state, id string) string { return filepath.Join(state, "Conversations", id) }
func migrateOldNotebook(state, project string) error {
	// Old editions stored one notebook at account level. Claim it once and
	// copy each index atomically before marking migration complete.
	unlock, e := studioLock(state, "notebook-migration", false)
	if e != nil {
		return e
	}
	defer unlock()
	marker := filepath.Join(state, "notebook-migration.json")
	if existsFile(marker) {
		return nil
	}
	old := filepath.Join(state, "Notes")
	entries, e := os.ReadDir(old)
	if e != nil && !errors.Is(e, os.ErrNotExist) {
		return e
	}
	dest := filepath.Join(state, "CourseNotes", project)
	if e = os.MkdirAll(dest, 0700); e != nil {
		return e
	}
	for _, entry := range entries {
		name := entry.Name()
		if !validID(strings.TrimSuffix(name, ".json")) || !entry.Type().IsRegular() {
			continue
		}
		target := filepath.Join(dest, name)
		if existsFile(target) {
			continue
		}
		var note indexedNote
		if e := readJSON(filepath.Join(old, name), &note); e != nil || !note.valid() {
			return errors.New("A previous notebook entry could not be migrated. Its original index is preserved.")
		}
		if _, e = saveNote(dest, note); e != nil {
			return e
		}
	}
	return atomicValue(state, "notebook-migration.json", project)
}
func (s *studio) workAPI(w http.ResponseWriter, r *http.Request, op string) {
	if op == "reply" {
		s.replyControl(w, r)
		return
	}
	if op == "home" || op == "folders" || op == "history" || op == "main-chat" {
		s.homeAPI(w, r, op)
		return
	}
	if op == "export" || op == "import" {
		http.NotFound(w, r)
		return
	}
	if op == "learning-active" && r.Method == "POST" {
		s.learnerWarm.Store(time.Now().Unix())
		jsonOut(w, map[string]bool{"ok": true})
		return
	}
	if op == "learning" {
		s.learningRecord(w, r)
		return
	}
	if op == "timings" {
		s.sessionTimings(w, r)
		return
	}
	if op == "source-revision" {
		s.sourceRevision(w, r)
		return
	}
	if op == "style" {
		s.studyStyle(w, r)
		return
	}
	if op == "speed" {
		s.speedAPI(w, r)
		return
	}
	if op == "compare" {
		s.modelCheck(w, r)
		return
	}
	if op == "settings" {
		s.workSettings(w, r)
		return
	}
	if op == "vintage" {
		s.vintageAPI(w, r)
		return
	}
	if op == "lesson" {
		s.lessonAPI(w, r)
		return
	}
	if op == "session" && r.Method == "GET" {
		p, e := currentCourse(s.state)
		if e != nil {
			http.Error(w, e.Error(), 500)
			return
		}
		if e = migrateOldNotebook(s.state, p.ID); e != nil {
			http.Error(w, e.Error(), 500)
			return
		}
		summaries, err := s.listProjectChats(p.ID, false, "")
		if err != nil {
			chatError(w, err)
			return
		}
		jsonOut(w, map[string]any{"course": p.ID, "title": p.Title, "threads": summaries, "edition": edition})
		return
	}
	id := r.URL.Query().Get("course")
	if !ident.MatchString(id) {
		http.Error(w, "Choose a course.", 400)
		return
	}
	_, e := getCourse(courseDir(s.state), id)
	if e != nil {
		http.Error(w, "Course unavailable.", 404)
		return
	}
	if op == "projects" {
		s.projectsAPI(w, r, id)
		return
	}
	if op == "threads" && r.Method == "GET" {
		q := r.URL.Query().Get("q")
		if len([]rune(q)) > 200 {
			http.Error(w, "Search is too long.", 400)
			return
		}
		items, err := s.listProjectChats(id, r.URL.Query().Get("view") == "trash", q)
		if err != nil {
			chatError(w, err)
			return
		}
		jsonOut(w, items)
		return
	}
	if op != "thread" {
		http.NotFound(w, r)
		return
	}
	tid := r.URL.Query().Get("id")
	if !ident.MatchString(tid) {
		http.Error(w, "Invalid chat.", 400)
		return
	}
	global := r.URL.Query().Get("scope") == "desk"
	var home learningHome
	if global {
		var fault error
		home, fault = s.learningState()
		if fault != nil {
			chatError(w, fault)
			return
		}
	}
	dir := threadsDir(s.state, id)
	files := chatFiles{dir, tid}
	file := files.active()
	unlock, err := studioLock(dir, tid, false)
	if err != nil {
		chatError(w, err)
		return
	}
	defer unlock()
	action := r.URL.Query().Get("action")
	pinned := global && home.Home == id && home.Main == tid
	if pinned && r.Method == "POST" && (action == "rename" || action == "move") {
		http.Error(w, "Main chat always opens from the sidebar.", 409)
		return
	}
	if r.Method == "DELETE" || (r.Method == "POST" && action == "restore") {
		if r.Method == "DELETE" && action == "" {
			action = "delete"
		}
		if r.Method == "DELETE" && action != "delete" && action != "purge" {
			http.Error(w, "Unknown chat operation.", 400)
			return
		}
		if err := files.moveLocked(action, time.Now()); err != nil {
			chatError(w, err)
			return
		}
		if action == "delete" || action == "purge" {
			s.clearChatReplies(id, tid)
			if pinned {
				if _, err := s.learningState(); err != nil {
					chatError(w, err)
					return
				}
			}
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	var old conversation
	err = readJSON(file, &old)
	if os.IsNotExist(err) {
		err = files.missing()
		if pinned && r.Method == "GET" && os.IsNotExist(err) {
			jsonOut(w, conversation{ID: id + ":" + tid, Title: "Main chat", Turns: []json.RawMessage{}})
			return
		}
		if !os.IsNotExist(err) || (r.Method != "PUT" && r.Method != "PATCH") {
			chatError(w, err)
			return
		}
	} else if err != nil {
		chatError(w, err)
		return
	}
	switch r.Method {
	case "GET":
		if global {
			old.Project = home.project(id, old.Project, old.FolderKey)
			old.ID = id + ":" + tid
			old.FolderKey = nil
		} else if old.Project != "" {
			items, err := projectIndex(projectDir(s.state, id))
			if err != nil {
				chatError(w, err)
				return
			}
			old.Project = liveProject(items, old.Project)
		}
		jsonOut(w, old)
	case "POST":
		if action == "move" {
			var request struct{ Project *string }
			if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&request) != nil || request.Project == nil {
				http.Error(w, "Choose a project.", 400)
				return
			}
			if global {
				if _, ok := home.folder(*request.Project); *request.Project != "" && !ok {
					http.Error(w, "Project no longer exists.", 404)
					return
				}
				old.FolderKey = request.Project
			} else {
				items, err := projectIndex(projectDir(s.state, id))
				if err != nil {
					chatError(w, err)
					return
				}
				if liveProject(items, *request.Project) != *request.Project {
					http.Error(w, "Project no longer exists.", 404)
					return
				}
				old.Project = *request.Project
			}
			if err := atomicValue(dir, tid+".json", old); err != nil {
				chatError(w, err)
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		var v struct{ Title string }
		if action != "rename" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&v) != nil {
			http.Error(w, "Invalid chat action.", 400)
			return
		}
		title := strings.TrimSpace(v.Title)
		if title == "" || len([]rune(title)) > 95 {
			http.Error(w, "Use a title between 1 and 95 characters.", 400)
			return
		}
		old.Title = title
		old.Named = true
		if err := atomicValue(dir, tid+".json", old); err != nil {
			chatError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "PATCH":
		var patch struct {
			Draft, Writer, Project string
			QueuedFollowup         *string `json:"queuedFollowup"`
			Edit                   int64
			Version                int
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&patch) != nil || !ident.MatchString(patch.Writer) {
			http.Error(w, "Invalid draft.", 400)
			return
		}
		if old.ID != "" && old.Writer != patch.Writer && (old.Version != patch.Version || old.Edit >= patch.Edit) {
			alt := alternateDraft{Draft: patch.Draft}
			if patch.QueuedFollowup != nil {
				alt.QueuedFollowup = *patch.QueuedFollowup
			}
			if (alt.Draft != "" || alt.QueuedFollowup != "") && (alt.Draft != old.Draft || alt.QueuedFollowup != old.QueuedFollowup) {
				found := false
				for _, raw := range old.Recovered {
					var item alternateDraft
					if json.Unmarshal(raw, &item) == nil && item.Draft == alt.Draft && item.QueuedFollowup == alt.QueuedFollowup {
						found = true
						break
					}
				}
				if !found {
					raw, _ := json.Marshal(alt)
					old.Recovered = append(old.Recovered, raw)
					old.Version++
					if err := atomicValue(dir, tid+".json", old); err != nil {
						chatError(w, err)
						return
					}
				}
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if old.Edit >= patch.Edit {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		// A different writer's pending PUT must observe this draft through a fresh version.
		if old.ID != "" && old.Writer != patch.Writer {
			old.Version++
		}
		if old.ID == "" && global {
			if pinned {
				patch.Project = ""
			}
			p := home.project(id, "", &patch.Project)
			old.FolderKey = &p
		} else if old.ID == "" && patch.Project != "" {
			items, err := projectIndex(projectDir(s.state, id))
			if err != nil {
				chatError(w, err)
				return
			}
			old.Project = liveProject(items, patch.Project)
		}
		old.ID = tid
		old.Draft = patch.Draft
		if patch.QueuedFollowup != nil {
			old.QueuedFollowup = *patch.QueuedFollowup
		}
		old.Edit = patch.Edit
		old.Writer = patch.Writer
		old.Updated = time.Now().UTC().Format(time.RFC3339Nano)
		if old.Title == "" {
			old.Title = clipText(patch.Draft, 95)
		}
		if e = atomicValue(dir, tid+".json", old); e != nil {
			http.Error(w, "Draft could not be saved.", 500)
			return
		}
		w.WriteHeader(204)
	case "PUT":
		var t conversation
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 96<<20))
		if dec.Decode(&t) != nil || dec.Decode(new(any)) != io.EOF || t.Version < 0 || len(t.Title) > 700 || len(t.Turns) > 25000 {
			http.Error(w, "Chat is too large or unreadable.", 400)
			return
		}
		if t.Version != old.Version {
			http.Error(w, "A newer copy exists in another tab.", 409)
			return
		}
		if t.Writer == old.Writer && t.Edit < old.Edit {
			t.Edit = old.Edit
			t.Draft = old.Draft
			t.QueuedFollowup = old.QueuedFollowup
		}
		requested := t.Project
		if pinned {
			requested = ""
		}
		t.FolderKey = old.FolderKey
		if global {
			if old.ID == "" {
				p := home.project(id, "", &requested)
				t.FolderKey = &p
			}
			t.Project = old.Project
		} else {
			if old.ID != "" {
				t.Project = old.Project
			}
			if t.Project != "" {
				items, err := projectIndex(projectDir(s.state, id))
				if err != nil {
					chatError(w, err)
					return
				}
				t.Project = liveProject(items, t.Project)
			}
		}
		t.Pending = false
		for _, data := range t.Turns {
			if !bytes.Contains(data, []byte(`"resume"`)) {
				continue
			}
			var job struct {
				Resume   json.RawMessage
				Stage    string
				Complete bool
			}
			if json.Unmarshal(data, &job) == nil && !job.Complete && len(job.Resume) > 2 && (job.Stage == "queued" || job.Stage == "writing") {
				t.Pending = true
				break
			}
		}
		t.Named = old.Named
		if old.Named {
			t.Title = old.Title
		}
		t.ID = tid
		t.Version++
		t.Updated = time.Now().UTC().Format(time.RFC3339Nano)
		if e = atomicValue(dir, tid+".json", t); e != nil {
			http.Error(w, "Save failed. Check free disk space.", 500)
			return
		}
		if global {
			t.Project = home.project(id, t.Project, t.FolderKey)
		}
		jsonOut(w, map[string]any{"version": t.Version, "updated": t.Updated, "title": t.Title, "project": t.Project})
	default:
		http.Error(w, "Unsupported operation.", 405)
	}
}
func (s *studio) workSettings(w http.ResponseWriter, r *http.Request) {
	if r.Method == "GET" {
		c := channelStatus(s.state)
		p := prefsAt(s.state)
		pub, _ := smallFile(filepath.Join(defaultChannel(), "publisher.pub"), 200)
		var fingerprint string
		if b, e := decodePublic(pub); e == nil {
			fingerprint = publicFingerprint(b)
		}
		jsonOut(w, map[string]any{"edition": edition, "version": deskVersion, "channel": c, "newsFeeds": worldSourceStatus(s.state), "wifi": activeWifi(), "auto": p.Auto, "ethernet": p.Ethernet, "defaultFolder": defaultChannel(), "folderFingerprint": fingerprint})
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Use POST.", 405)
		return
	}
	var v struct{ Auto, Ethernet bool }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2000)).Decode(&v) != nil {
		http.Error(w, "Invalid settings.", 400)
		return
	}
	u, e := studioLock(s.state, "preferences", false)
	if e != nil {
		http.Error(w, e.Error(), 500)
		return
	}
	defer u()
	p := prefsAt(s.state)
	p.Auto = v.Auto
	p.Ethernet = v.Ethernet
	if e = atomicValue(s.state, "studio-preferences.json", p); e != nil {
		http.Error(w, e.Error(), 500)
		return
	}
	jsonOut(w, p)
}
