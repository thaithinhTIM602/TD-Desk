package main

import (
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const chatRecoveryWindow = 10 * 24 * time.Hour

var errChatDeleted = errors.New("This chat is no longer in your history.")
var errChatActive = errors.New("This chat is still in your history.")

type chatSummary struct {
	Pending   bool    `json:"pending,omitempty"`
	FolderKey *string `json:"deskProject,omitempty"`
	Project   string  `json:"project,omitempty"`
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Version   int     `json:"version"`
	Updated   string  `json:"updated"`
	DeletedAt string  `json:"deletedAt,omitempty"`
	ExpiresAt string  `json:"expiresAt,omitempty"`
}

type chatFiles struct{ dir, id string }

func (c chatFiles) active() string { return filepath.Join(c.dir, c.id+".json") }
func (c chatFiles) bin() string    { return filepath.Join(c.dir, "Recently Deleted") }
func (c chatFiles) trash() string  { return filepath.Join(c.bin(), c.id+".json") }
func (c chatFiles) marker() string { return filepath.Join(c.bin(), c.id+".gone") }

// Called under the same per-chat lock as PUT, PATCH, restore and delete.
// Only the opaque ID survives a purge so a delayed first save cannot recreate it.
func (c chatFiles) purgeLocked() error {
	file, err := os.OpenFile(c.marker(), os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	if err = file.Close(); err != nil {
		return err
	}
	c.discardDerived6()
	return os.Remove(c.trash())
}

func (c chatFiles) missing() error {
	for _, p := range []string{c.trash(), c.marker()} {
		if _, err := os.Stat(p); err == nil {
			return errChatDeleted
		} else if !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	return fs.ErrNotExist
}

// A rename on the same volume moves the complete transcript, including drafts
// and attachments. Its mtime records when it was moved, independent of file reads.
func (c chatFiles) moveLocked(action string, now time.Time) error {
	if action == "delete" {
		if _, err := os.Stat(c.active()); err != nil {
			if !errors.Is(err, fs.ErrNotExist) {
				return err
			}
			if err = c.missing(); errors.Is(err, errChatDeleted) {
				return nil
			}
			return err
		}
		if err := os.MkdirAll(c.bin(), 0700); err != nil {
			return err
		}
		if err := os.Chtimes(c.active(), now, now); err != nil {
			return err
		}
		if err := os.Rename(c.active(), c.trash()); err != nil {
			return err
		}
		c.discardDerived6()
		return nil
	}
	info, err := os.Stat(c.trash())
	if errors.Is(err, fs.ErrNotExist) {
		if existsFile(c.active()) {
			if action == "restore" {
				return nil
			}
			return errChatActive
		}
		if existsFile(c.marker()) {
			if action == "purge" {
				return nil
			}
			return errChatDeleted
		}
	}
	if err != nil {
		return err
	}
	if action == "purge" || !now.Before(info.ModTime().Add(chatRecoveryWindow)) || existsFile(c.marker()) {
		if err := c.purgeLocked(); err != nil {
			return err
		}
		if action == "restore" {
			return errChatDeleted
		}
		return nil
	}
	if existsFile(c.active()) {
		return errChatActive
	}
	// A restored chat is a transcript. It must not restart a request that
	// the user cancelled by deleting the chat.
	var chat conversation
	if err := readJSON(c.trash(), &chat); err != nil {
		return err
	}
	if chat.Pending {
		for i, raw := range chat.Turns {
			var row map[string]json.RawMessage
			if err := json.Unmarshal(raw, &row); err != nil {
				return err
			}
			if _, ok := row["resume"]; !ok {
				continue
			}
			delete(row, "resume")
			if string(row["complete"]) != "true" {
				row["stage"] = json.RawMessage(`"stopped"`)
			}
			data, e := json.Marshal(row)
			if e != nil {
				return e
			}
			chat.Turns[i] = data
		}
		chat.Pending = false
		chat.Version++
		if err := atomicValue(c.bin(), c.id+".json", chat); err != nil {
			return err
		}
		if err := os.Chtimes(c.trash(), info.ModTime(), info.ModTime()); err != nil {
			return err
		}
	}
	return os.Rename(c.trash(), c.active())
}

func chatError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errChatDeleted):
		http.Error(w, errChatDeleted.Error(), http.StatusGone)
	case errors.Is(err, fs.ErrNotExist):
		http.Error(w, "Chat unavailable.", http.StatusNotFound)
	case errors.Is(err, errChatActive):
		http.Error(w, errChatActive.Error(), http.StatusConflict)
	default:
		http.Error(w, "Could not access the chat on this Mac.", http.StatusInternalServerError)
	}
}

func chatMatches(data []byte, title, query string) bool {
	if query == "" || strings.Contains(strings.ToLower(title), query) {
		return true
	}
	var text struct {
		Draft, QueuedFollowup string
		Turns                 []struct {
			Question, Answer string
			Refs             []struct{ Name, Anchor string }
			Selection        *struct{ Label, Text string }
			Review           *struct{ Answer string }
		}
	}
	if json.Unmarshal(data, &text) != nil {
		return false
	}
	matches := func(s string) bool { return strings.Contains(strings.ToLower(s), query) }
	if matches(text.Draft) || matches(text.QueuedFollowup) {
		return true
	}
	for _, turn := range text.Turns {
		for _, ref := range turn.Refs {
			if matches(ref.Name) || matches(ref.Anchor) {
				return true
			}
		}
		if turn.Selection != nil && (matches(turn.Selection.Label) || matches(turn.Selection.Text)) {
			return true
		}
		if turn.Review != nil && matches(turn.Review.Answer) {
			return true
		}
		if matches(turn.Question) || matches(turn.Answer) {
			return true
		}
	}
	return false
}

func chatList(dir string, deleted bool, query string, now time.Time) ([]chatSummary, error) {
	items := []chatSummary{}
	if deleted {
		dir = filepath.Join(dir, "Recently Deleted")
	}
	files, err := os.ReadDir(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return items, nil
	}
	if err != nil {
		return nil, err
	}
	query = strings.ToLower(strings.TrimSpace(query))
	for _, file := range files {
		id, ok := strings.CutSuffix(file.Name(), ".json")
		if !ok || !ident.MatchString(id) || !file.Type().IsRegular() {
			continue
		}
		var info fs.FileInfo
		if deleted {
			info, err = file.Info()
			if errors.Is(err, fs.ErrNotExist) {
				continue
			}
			if err != nil {
				return nil, err
			}
			if !now.Before(info.ModTime().Add(chatRecoveryWindow)) || existsFile(filepath.Join(dir, id+".gone")) {
				continue
			}
		}
		b, err := os.ReadFile(filepath.Join(dir, file.Name()))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		var item chatSummary
		if json.Unmarshal(b, &item) != nil || item.ID != id || !chatMatches(b, item.Title, query) {
			continue
		}
		if deleted {
			item.DeletedAt = info.ModTime().UTC().Format(time.RFC3339Nano)
			item.ExpiresAt = info.ModTime().UTC().Add(chatRecoveryWindow).Format(time.RFC3339Nano)
		}
		items = append(items, item)
	}
	sort.SliceStable(items, func(i, j int) bool {
		if deleted {
			return items[i].DeletedAt > items[j].DeletedAt
		}
		return items[i].Updated > items[j].Updated
	})
	return items, nil
}

func purgeCourseTrash(dir string, now time.Time) error {
	files, err := os.ReadDir(filepath.Join(dir, "Recently Deleted"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var failures error
	for _, file := range files {
		id, ok := strings.CutSuffix(file.Name(), ".json")
		if !ok || !ident.MatchString(id) || !file.Type().IsRegular() {
			continue
		}
		info, err := file.Info()
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			failures = errors.Join(failures, err)
			continue
		}
		if now.Before(info.ModTime().Add(chatRecoveryWindow)) && !existsFile(filepath.Join(dir, "Recently Deleted", id+".gone")) {
			continue
		}
		unlock, err := studioLock(dir, id, false)
		if err != nil {
			failures = errors.Join(failures, err)
			continue
		}
		c := chatFiles{dir, id}
		info, err = os.Stat(c.trash())
		if err == nil && (!now.Before(info.ModTime().Add(chatRecoveryWindow)) || existsFile(c.marker())) {
			err = c.purgeLocked()
		}
		unlock()
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			failures = errors.Join(failures, err)
		}
	}
	return failures
}

func purgeExpiredChats(state string, now time.Time) error {
	root := filepath.Join(state, "Conversations")
	courses, err := os.ReadDir(root)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var failures error
	for _, course := range courses {
		if course.IsDir() && ident.MatchString(course.Name()) {
			failures = errors.Join(failures, purgeCourseTrash(filepath.Join(root, course.Name()), now))
		}
	}
	return failures
}
