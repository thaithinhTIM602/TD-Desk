package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

type course struct {
	ID       string            `json:"id"`
	Title    string            `json:"title"`
	Version  int               `json:"version"`
	Sources  []json.RawMessage `json:"sources"`
	Cards    []json.RawMessage `json:"cards"`
	Reviews  []json.RawMessage `json:"reviews"`
	Lectures []json.RawMessage `json:"lectures"`
	Round    json.RawMessage   `json:"round,omitempty"`
	Study    json.RawMessage   `json:"study,omitempty"`
	Marks    []json.RawMessage `json:"marks,omitempty"`
	Lessons  []json.RawMessage `json:"lessons,omitempty"`
	Updated  string            `json:"updated"`
}

func newID() string {
	var b [16]byte
	_, e := rand.Read(b[:])
	if e != nil {
		panic(e)
	}
	return hex.EncodeToString(b[:])
}

var ident = regexp.MustCompile(`^[0-9a-f]{32}$`)

func courseDir(state string) string { return filepath.Join(state, "Courses") }
func getCourse(dir, id string) (course, error) {
	var p course
	if !ident.MatchString(id) {
		return p, errors.New("Invalid project")
	}
	b, e := os.ReadFile(filepath.Join(dir, id+".json"))
	if e == nil {
		e = json.Unmarshal(b, &p)
	}
	return p, e
}
func courseAPI(dir string, w http.ResponseWriter, r *http.Request, id string) {
	if r.Method == "GET" && id == "" {
		entries, _ := os.ReadDir(dir)
		type summary struct {
			ID      string `json:"id"`
			Title   string `json:"title"`
			Updated string `json:"updated"`
		}
		items := []summary{}
		for _, entry := range entries {
			if !strings.HasSuffix(entry.Name(), ".json") {
				continue
			}
			p, e := getCourse(dir, strings.TrimSuffix(entry.Name(), ".json"))
			if e == nil {
				items = append(items, summary{p.ID, p.Title, p.Updated})
			}
		}
		sort.Slice(items, func(i, j int) bool { return items[i].Updated > items[j].Updated })
		jsonOut(w, items)
		return
	}
	if r.Method == "GET" {
		p, e := getCourse(dir, id)
		if e != nil {
			http.Error(w, "Project could not be opened.", 404)
			return
		}
		jsonOut(w, p)
		return
	}
	if !((r.Method == "POST" && id == "") || (r.Method == "PUT" && ident.MatchString(id))) {
		http.Error(w, "Unknown project operation.", 405)
		return
	}
	var p course
	if e := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<20)).Decode(&p); e != nil || strings.TrimSpace(p.Title) == "" || len([]rune(p.Title)) > 100 || len(p.Sources) > 200 || len(p.Cards) > 6000 || len(p.Lectures) > 200 {
		http.Error(w, "This project exceeds the supported size or needs a title.", 400)
		return
	}
	if id == "" {
		id = newID()
		p.Version = 0
		p.Sources = nil
		p.Cards = nil
		p.Reviews = nil
		p.Lectures = nil
	}
	unlock, e := studioLock(dir, id, false)
	if e != nil {
		http.Error(w, "Project storage is unavailable.", 500)
		return
	}
	defer unlock()
	if r.Method == "PUT" {
		old, e := getCourse(dir, id)
		if e != nil {
			http.Error(w, "Project not found.", 404)
			return
		}
		if p.Version != old.Version {
			http.Error(w, "Project changed in another tab.", 409)
			return
		}
	}
	p.ID = id
	p.Version++
	p.Updated = time.Now().UTC().Format(time.RFC3339Nano)
	if e := atomicValue(dir, id+".json", p); e != nil {
		http.Error(w, "Could not save the project.", 500)
		return
	}
	jsonOut(w, p)
}
func blobPath(state, id string) string { return filepath.Join(state, "Originals", id) }
func storeBlob(state string, src io.Reader) (string, error) {
	dir := filepath.Join(state, "Originals")
	if e := os.MkdirAll(dir, 0700); e != nil {
		return "", e
	}
	f, e := os.CreateTemp(dir, ".incoming-")
	if e != nil {
		return "", e
	}
	defer os.Remove(f.Name())
	h := sha256.New()
	n, e := io.Copy(io.MultiWriter(f, h), io.LimitReader(src, (1<<30)+1))
	if e == nil {
		e = f.Sync()
	}
	ce := f.Close()
	if e != nil {
		return "", e
	}
	if ce != nil {
		return "", ce
	}
	if n == 0 || n > 1<<30 {
		return "", errors.New("Use a nonempty local file up to 1 GiB")
	}
	id := hex.EncodeToString(h.Sum(nil))
	dest := blobPath(state, id)
	if !existsFile(dest) {
		e = os.Rename(f.Name(), dest)
	}
	return id, e
}
func safeMedia(kind string) bool {
	switch kind {
	case "application/pdf", "video/mp4", "video/quicktime", "video/webm", "video/x-matroska", "audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg", "audio/flac", "audio/webm", "image/png", "image/jpeg", "image/webp":
		return true
	}
	return false
}
func (s *studio) ticket(id, kind string) string {
	h := hmac.New(sha256.New, []byte(s.key))
	fmt.Fprintf(h, "%s/%s", id, kind)
	return hex.EncodeToString(h.Sum(nil))
}
func (s *studio) play(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/desk/play/")
	kind := r.URL.Query().Get("type")
	if !validID(id) || !safeMedia(kind) || !hmac.Equal([]byte(s.ticket(id, kind)), []byte(r.URL.Query().Get("ticket"))) || r.Method != "GET" && r.Method != "HEAD" {
		http.Error(w, "Invalid media link.", 403)
		return
	}
	f, e := os.Open(blobPath(s.state, id))
	if e != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, e := f.Stat()
	if e != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", kind)
	w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'")
	http.ServeContent(w, r, "source", st.ModTime(), f)
}

type finderFile struct {
	Name string `json:"name"`
	Blob string `json:"blob"`
	Kind string `json:"kind"`
}
type finderJob struct {
	Mode  string       `json:"mode"`
	Files []finderFile `json:"files"`
}

func importFinder(state, mode string, paths []string) (string, error) {
	if (mode != "ask" && mode != "compare") || len(paths) < 1 || len(paths) > 12 || (mode == "compare" && len(paths) != 2) {
		return "", errors.New("Select two files for Compare, or one to twelve for Ask TD")
	}
	j := finderJob{Mode: mode}
	for _, p := range paths {
		f, e := os.Open(p)
		if e != nil {
			return "", e
		}
		st, e := f.Stat()
		if e != nil || !st.Mode().IsRegular() {
			f.Close()
			return "", errors.New("Select regular files in Finder")
		}
		id, e := storeBlob(state, f)
		f.Close()
		if e != nil {
			return "", e
		}
		j.Files = append(j.Files, finderFile{filepath.Base(p), id, mime.TypeByExtension(strings.ToLower(filepath.Ext(p)))})
	}
	id := newID()
	return id, atomicValue(filepath.Join(state, "Finder Inbox"), id+".json", j)
}

type timedText struct {
	Start float64 `json:"start"`
	End   float64 `json:"end"`
	Text  string  `json:"text"`
}

func (s *studio) transcribe(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Blob     string
		Language string
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2000)).Decode(&in) != nil || !validID(in.Blob) || (in.Language != "auto" && in.Language != "en" && in.Language != "vi") {
		http.Error(w, "Choose a recording and a supported language.", 400)
		return
	}
	model := filepath.Join(s.models, "ggml-small.bin")
	if !existsFile(s.speech) || !existsFile(model) {
		http.Error(w, "Run Download Lecture Model.command once on Wi-Fi and reopen Desk.", 409)
		return
	}
	if !s.heavy.TryLock() {
		http.Error(w, "Another model is working. Try again when it finishes.", 409)
		return
	}
	defer s.heavy.Unlock()
	if e := s.releaseChat(r.Context()); e != nil {
		http.Error(w, "Could not free the text model for transcription.", 503)
		return
	}
	dir, e := os.MkdirTemp("", "td-lecture-")
	if e != nil {
		http.Error(w, "Cannot create temporary audio.", 500)
		return
	}
	defer os.RemoveAll(dir)
	wav := filepath.Join(dir, "lecture.wav")
	src := blobPath(s.state, in.Blob)
	enc := encoderPath(s.state, s.ffmpeg)
	if e := runLocal(r.Context(), enc, []string{"-nostdin", "-v", "error", "-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,avi,mpegts,mpeg,mp3,wav,flac,ogg,aac,aiff", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav}); e != nil {
		http.Error(w, "Could not read this recording. "+e.Error(), 422)
		return
	}
	base := filepath.Join(dir, "transcript")
	if e := runLocal(r.Context(), s.speech, []string{"-m", model, "-f", wav, "-l", in.Language, "-t", "4", "-oj", "-of", base, "-np"}); e != nil {
		http.Error(w, "Transcription stopped. "+e.Error(), 422)
		return
	}
	b, e := os.ReadFile(base + ".json")
	var data struct {
		Transcription []struct {
			Offsets struct {
				From int
				To   int
			}
			Text string
		}
		Result struct{ Language string }
	}
	if e != nil || json.Unmarshal(b, &data) != nil {
		http.Error(w, "The transcription could not be read.", 422)
		return
	}
	segments := []timedText{}
	for _, v := range data.Transcription {
		if strings.TrimSpace(v.Text) != "" && v.Offsets.To > v.Offsets.From {
			segments = append(segments, timedText{float64(v.Offsets.From) / 1000, float64(v.Offsets.To) / 1000, strings.TrimSpace(v.Text)})
		}
	}
	if len(segments) == 0 {
		http.Error(w, "No speech segments were recognized.", 422)
		return
	}
	jsonOut(w, map[string]any{"language": data.Result.Language, "segments": segments})
}
func (s *studio) labAPI(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/desk/lab/")
	parts := strings.SplitN(path, "/", 2)
	id := ""
	if len(parts) == 2 {
		id = parts[1]
	}
	switch parts[0] {
	case "next":
		s.nextAPI(w, r, id)
		return
	case "work":
		s.workAPI(w, r, id)
		return
	case "current":
		if r.Method != "POST" || !ident.MatchString(id) {
			http.Error(w, "Select a course project.", 400)
			return
		}
		if _, err := getCourse(courseDir(s.state), id); err != nil {
			http.Error(w, "Project unavailable.", 404)
			return
		}
		if err := atomicValue(s.state, "selected-project.json", id); err != nil {
			http.Error(w, "Could not save the selected project.", 500)
			return
		}
		jsonOut(w, map[string]string{"id": id})
	case "projects":
		courseAPI(courseDir(s.state), w, r, id)
	case "blob":
		if r.Method == "POST" && id == "" {
			v, e := storeBlob(s.state, http.MaxBytesReader(w, r.Body, (1<<30)+1))
			if e != nil {
				http.Error(w, e.Error(), 400)
				return
			}
			jsonOut(w, map[string]string{"id": v})
			return
		}
		if r.Method == "GET" && validID(id) {
			f, e := os.Open(blobPath(s.state, id))
			if e != nil {
				http.NotFound(w, r)
				return
			}
			defer f.Close()
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set("Content-Disposition", "attachment")
			_, _ = io.Copy(w, f)
			return
		}
		http.NotFound(w, r)
	case "ticket":
		kind := r.URL.Query().Get("type")
		if !validID(id) || !existsFile(blobPath(s.state, id)) || !safeMedia(kind) {
			http.Error(w, "Unknown source or media type.", 400)
			return
		}
		jsonOut(w, map[string]string{"ticket": s.ticket(id, kind)})
	case "finder":
		if !ident.MatchString(id) || r.Method != "GET" {
			http.NotFound(w, r)
			return
		}
		b, e := os.ReadFile(filepath.Join(s.state, "Finder Inbox", id+".json"))
		if e != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(b)
	case "status":
		var current string
		if raw, err := os.ReadFile(filepath.Join(s.state, "selected-project.json")); err == nil {
			_ = json.Unmarshal(raw, &current)
		}
		jsonOut(w, map[string]any{"project": current, "speech": existsFile(s.speech) && existsFile(filepath.Join(s.models, "ggml-small.bin")), "channel": channelStatus(s.state)})
	case "writing":
		s.writingMemory(w, r)
	case "channel":
		s.channel(w, r)
	case "trial":
		s.trial(w, r)
	case "transcribe", "timeline", "excerpt":
		if r.Method != "POST" {
			http.Error(w, "Use POST.", 405)
			return
		}
		switch parts[0] {
		case "transcribe":
			s.transcribe(w, r)
		case "timeline":
			s.timeline(w, r)
		case "excerpt":
			s.excerpt(w, r)
		}
	default:
		http.NotFound(w, r)
	}
}
func numarg(n float64) string { return strconv.FormatFloat(n, 'f', 3, 64) }
func inspectMedia(ctx context.Context, enc, file string) (float64, bool, bool, error) {
	c := exec.CommandContext(ctx, enc, "-nostdin", "-hide_banner", "-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,avi,mpegts,mpeg,mp3,wav,flac,ogg,aac,aiff", "-i", file)
	b, _ := c.CombinedOutput()
	s := string(b)
	m := mediaDuration.FindStringSubmatch(s)
	if len(m) != 4 {
		return 0, false, false, errors.New("The clip duration could not be read")
	}
	h, _ := strconv.ParseFloat(m[1], 64)
	min, _ := strconv.ParseFloat(m[2], 64)
	sec, _ := strconv.ParseFloat(m[3], 64)
	return h*3600 + min*60 + sec, strings.Contains(s, "Video:"), strings.Contains(s, "Audio:"), nil
}

var mediaDuration = regexp.MustCompile(`Duration: (\d+):(\d+):([\d.]+)`)
