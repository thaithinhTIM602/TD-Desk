package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const noteRoute = "/desk/notes"
const noteLimit = 96 << 20

type scanRisk struct {
	Token      string    `json:"token"`
	Confidence int       `json:"confidence"`
	Box        []float64 `json:"box"`
}
type passage struct {
	Risks   []scanRisk `json:"risks,omitempty"`
	Anchor  string     `json:"anchor,omitempty"`
	Page    *int       `json:"page"`
	Section int        `json:"section"`
	Text    string     `json:"text"`
	Vector  []byte     `json:"vector"`
}

type sheetCell struct {
	Hidden  bool     `json:"hidden,omitempty"`
	Ref     string   `json:"ref"`
	Display string   `json:"display"`
	Number  *float64 `json:"n,omitempty"`
	Formula string   `json:"formula,omitempty"`
	Issue   string   `json:"issue,omitempty"`
}
type worksheet struct {
	Name   string      `json:"name"`
	Hidden bool        `json:"hidden,omitempty"`
	Cells  []sheetCell `json:"cells"`
}

type scanPage struct {
	Text  string     `json:"text"`
	Risks []scanRisk `json:"risks,omitempty"`
}
type indexedNote struct {
	Labels          []string            `json:"labels,omitempty"`
	Toc             json.RawMessage     `json:"toc,omitempty"`
	ScanCache       map[string]scanPage `json:"scanCache,omitempty"`
	VectorScheme    int                 `json:"vectorScheme,omitempty"`
	KeywordFallback bool                `json:"keywordFallback,omitempty"`
	Blob            string              `json:"blob,omitempty"`
	Type            string              `json:"type,omitempty"`
	Kind            string              `json:"kind,omitempty"`
	Count           int                 `json:"count,omitempty"`
	OCRCount        int                 `json:"ocrCount,omitempty"`
	Notice          string              `json:"notice,omitempty"`
	Sheets          []worksheet         `json:"sheets,omitempty"`
	Name            string              `json:"name"`
	Pages           int                 `json:"pages"`
	Empty           int                 `json:"empty"`
	Chunks          []passage           `json:"chunks"`
}

func (n indexedNote) valid() bool {
	if n.Blob != "" && !validID(n.Blob) {
		return false
	}
	if strings.TrimSpace(n.Name) == "" || len(n.Name) > 1024 || n.Pages < 0 || n.Empty < 0 || n.Empty > n.Pages || len(n.Chunks) == 0 {
		return false
	}
	for _, sheet := range n.Sheets {
		if strings.TrimSpace(sheet.Name) == "" {
			return false
		}
		for _, cell := range sheet.Cells {
			if len(cell.Ref) < 2 || len(cell.Ref) > 10 || (cell.Issue != "" && cell.Issue != "error" && cell.Issue != "uncached") {
				return false
			}
		}
	}
	for _, c := range n.Chunks {
		if c.Section < 1 || strings.TrimSpace(c.Text) == "" || (len(c.Vector) != 384*4 && len(c.Vector) != 1024*4 && !(n.KeywordFallback && len(c.Vector) == 0)) {
			return false
		}
		if (n.Pages == 0 && c.Page != nil) || (n.Pages > 0 && (c.Page == nil || *c.Page < 1 || *c.Page > n.Pages)) {
			return false
		}
	}
	return true
}

func noteID(name string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(name))) }

func validID(id string) bool {
	if len(id) != sha256.Size*2 || id != strings.ToLower(id) {
		return false
	}
	_, err := hex.DecodeString(id)
	return err == nil
}

// Rename in the same directory commits a complete note, including replacements.
var errNoteConflict = errors.New("The source changed in another tab. Reopen Source notes and retry.")

func saveNote(dir string, note indexedNote, expected ...string) (string, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	f, err := os.CreateTemp(dir, ".saving-")
	if err != nil {
		return "", err
	}
	defer os.Remove(f.Name())
	id := noteID(note.Name)
	if err := json.NewEncoder(f).Encode(note); err != nil {
		f.Close()
		return "", err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return "", err
	}
	if err := f.Close(); err != nil {
		return "", err
	}
	unlock, err := studioLock(dir, "note-writes", false)
	if err != nil {
		return "", err
	}
	defer unlock()
	if len(expected) > 0 {
		var prior indexedNote
		e := readJSON(filepath.Join(dir, id+".json"), &prior)
		if e != nil && !errors.Is(e, os.ErrNotExist) {
			return "", e
		}
		if prior.Blob != expected[0] && prior.Blob != note.Blob {
			return "", errNoteConflict
		}
	}
	return id, os.Rename(f.Name(), filepath.Join(dir, id+".json"))
}

func handleNotes(dir string, w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	fail := func(status int, message string) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(map[string]string{"message": message})
	}
	if r.URL.Path == noteRoute {
		switch r.Method {
		case http.MethodGet:
			entries, err := os.ReadDir(dir)
			if err != nil && !errors.Is(err, os.ErrNotExist) {
				fail(500, "Could not read the notebook folder on this Mac.")
				return
			}
			ids := []string{}
			for _, e := range entries {
				id, ok := strings.CutSuffix(e.Name(), ".json")
				if ok && validID(id) && e.Type().IsRegular() {
					ids = append(ids, id)
				}
			}
			_ = json.NewEncoder(w).Encode(map[string][]string{"ids": ids})
		case http.MethodPost:
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, noteLimit))
			var note indexedNote
			err := decoder.Decode(&note)
			var tooLarge *http.MaxBytesError
			if errors.As(err, &tooLarge) {
				fail(413, "This file's index is too large. Split the document into smaller parts.")
				return
			}
			if err != nil || decoder.Decode(new(any)) != io.EOF || !note.valid() {
				fail(400, "The note could not be saved. Try adding its source file again.")
				return
			}
			id, err := saveNote(dir, note, r.URL.Query()["expectedBlob"]...)
			if errors.Is(err, errNoteConflict) {
				fail(409, err.Error())
				return
			}
			if err != nil {
				fail(500, "Could not save this note. Check the space and permissions on your Mac.")
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]string{"id": id})
		default:
			fail(405, "This action is unavailable.")
		}
		return
	}
	id := strings.TrimPrefix(r.URL.Path, noteRoute+"/")
	if !validID(id) {
		fail(404, "Unknown note.")
		return
	}
	file := filepath.Join(dir, id+".json")
	switch r.Method {
	case http.MethodGet:
		f, err := os.Open(file)
		if errors.Is(err, os.ErrNotExist) {
			fail(404, "This note was removed.")
			return
		}
		if err != nil {
			fail(500, "Could not open this note.")
			return
		}
		defer f.Close()
		_, _ = io.Copy(w, f)
	case http.MethodDelete:
		unlock, err := studioLock(dir, "note-writes", false)
		if err != nil {
			fail(500, "Could not open the notebook.")
			return
		}
		defer unlock()
		if wanted, ok := r.URL.Query()["expectedBlob"]; ok {
			var saved struct {
				Blob string `json:"blob"`
			}
			if e := readJSON(file, &saved); e != nil && !errors.Is(e, os.ErrNotExist) {
				fail(500, "Could not check the saved file.")
				return
			} else if e == nil && (len(wanted) != 1 || saved.Blob != wanted[0]) {
				fail(409, "This file was replaced in another tab. Open Source notes again.")
				return
			}
		}
		if err := os.Remove(file); err != nil && !errors.Is(err, os.ErrNotExist) {
			fail(500, "Could not remove this note.")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		fail(405, "This action is unavailable.")
	}
}
