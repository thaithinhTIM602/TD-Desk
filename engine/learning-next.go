package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"
)

var sixKey = regexp.MustCompile("^[a-zA-Z0-9_-]{1,110}$")

func sixScope(s *studio, scope string) bool {
	if scope == "device" {
		return true
	}
	if !ident.MatchString(scope) {
		return false
	}
	_, e := getCourse(courseDir(s.state), scope)
	return e == nil
}
func (s *studio) nextAPI(w http.ResponseWriter, r *http.Request, id string) {
	switch id {
	case "record", "cache":
		q := r.URL.Query()
		scope, key := q.Get("scope"), q.Get("key")
		if !sixScope(s, scope) || !sixKey.MatchString(key) {
			http.Error(w, "Invalid scope or record.", 400)
			return
		}
		dir := filepath.Join(s.state, "Learning6", scope)
		if id == "cache" {
			dir = filepath.Join(s.state, "DeskCache6", scope)
		}
		unlock, e := studioLock(dir, key, false)
		if e != nil {
			http.Error(w, "The local record is busy.", 503)
			return
		}
		defer unlock()
		old := learningRecord{Value: json.RawMessage("null")}
		path := filepath.Join(dir, key+".json")
		e = readJSON(path, &old)
		if e != nil && !os.IsNotExist(e) {
			http.Error(w, "This record could not be opened.", 500)
			return
		}
		switch r.Method {
		case "GET":
			jsonOut(w, old)
		case "PUT":
			var next learningRecord
			d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 20<<20))
			if d.Decode(&next) != nil || d.Decode(new(any)) != io.EOF || len(next.Value) == 0 {
				http.Error(w, "Invalid local record.", 400)
				return
			}
			if old.Version != next.Version {
				http.Error(w, "This record changed in another tab", 409)
				return
			}
			next.Version++
			if e = atomicValue(dir, key+".json", next); e != nil {
				http.Error(w, "Could not save. Check free disk space.", 507)
				return
			}
			jsonOut(w, next)
		default:
			http.Error(w, "Expected GET or PUT", 405)
		}
	case "air":
		if r.Method != "POST" {
			http.Error(w, "Use POST", 405)
			return
		}
		var p struct{ On bool }
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 512)).Decode(&p) != nil {
			http.Error(w, "Expected a rehearsal setting", 400)
			return
		}
		until := int64(0)
		if p.On {
			until = time.Now().Add(15 * time.Minute).Unix()
		}
		airUntil.Store(until)
		jsonOut(w, map[string]int64{"until": until})
	case "tune":
		if r.Method != "POST" {
			http.Error(w, "Use POST", 405)
			return
		}
		s.tune6(w, r)
	case "lookup":
		if r.Method != "GET" {
			http.Error(w, "Expected GET", 405)
			return
		}
		s.nextLookup(w, r)
	case "storage":
		if r.Method != "GET" {
			http.Error(w, "Expected GET", 405)
			return
		}
		jsonOut(w, s.spaceReport())
	case "clean":
		var p struct {
			Group   string
			Confirm bool
		}
		if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&p) != nil || !p.Confirm || !(p.Group == "Page and search cache" || p.Group == "Conversation cache") {
			http.Error(w, "Choose and confirm a disposable cache.", 400)
			return
		}
		if !s.heavy.TryLock() {
			http.Error(w, "Finish the current reply first.", 409)
			return
		}
		defer s.heavy.Unlock()
		name := "DeskCache6"
		if p.Group == "Conversation cache" {
			name = "PromptCache6"
		}
		if e := os.RemoveAll(filepath.Join(s.state, name)); e != nil {
			http.Error(w, "The cache could not be cleared.", 500)
			return
		}
		jsonOut(w, s.spaceReport())
	default:
		http.NotFound(w, r)
	}
}

type spaceRow struct {
	Name           string
	Bytes, Reclaim int64
}

func (s *studio) spaceReport() []spaceRow {
	rows := []spaceRow{}
	for _, item := range [][2]string{{"Models", filepath.Join(s.kit, "models")}, {"Optional model packs", filepath.Join(s.state, "Model Packs")}, {"Original files", filepath.Dir(blobPath(s.state, strings.Repeat("0", 64)))}, {"Saved chats", filepath.Join(s.state, "Conversations")}, {"Page and search cache", filepath.Join(s.state, "DeskCache6")}, {"Conversation cache", filepath.Join(s.state, "PromptCache6")}, {"Import checkpoints", filepath.Join(s.state, "Learning6")}} {
		row := spaceRow{Name: item[0]}
		type inode struct{ dev, ino uint64 }
		type physical struct {
			size         int64
			links, count uint64
		}
		all := map[inode]physical{}
		_ = filepath.WalkDir(item[1], func(p string, d os.DirEntry, e error) error {
			if e != nil || !d.Type().IsRegular() {
				return nil
			}
			i, e := d.Info()
			if e != nil {
				return nil
			}
			if st, ok := i.Sys().(*syscall.Stat_t); ok {
				k := inode{uint64(st.Dev), uint64(st.Ino)}
				v := all[k]
				v.size = st.Blocks * 512
				v.links = uint64(st.Nlink)
				v.count++
				all[k] = v
			}
			return nil
		})
		for _, v := range all {
			row.Bytes += v.size
			if v.count >= v.links {
				row.Reclaim += v.size
			}
		}
		rows = append(rows, row)
	}
	return rows
}

type lookupRow struct {
	Kind, Title, Text, Thread, Scope, Blob, Anchor string
	Page, Turn                                     int
}
type lookupCache struct {
	Size, Modified int64
	Rows           []lookupRow
}

func (s *studio) nextLookup(w http.ResponseWriter, r *http.Request) {
	needle := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	if len([]rune(needle)) < 2 || len(needle) > 400 {
		http.Error(w, "Enter at least two characters.", 400)
		return
	}
	h, e := s.learningState()
	if e != nil {
		http.Error(w, "Could not open projects.", 500)
		return
	}
	scope := r.URL.Query().Get("scope")
	kind := r.URL.Query().Get("kind")
	out := []lookupRow{}
	cache := filepath.Join(s.state, "DeskCache6", "lookup")
	visit := func(path, owner, docID string, notes bool) {
		if len(out) >= 180 || r.Context().Err() != nil {
			return
		}
		st, e := os.Stat(path)
		if e != nil || !st.Mode().IsRegular() {
			return
		}
		key := sha256.Sum256([]byte(path))
		name := hex.EncodeToString(key[:]) + ".json"
		var ix lookupCache
		if readJSON(filepath.Join(cache, name), &ix) != nil || ix.Size != st.Size() || ix.Modified != st.ModTime().UnixNano() {
			ix = lookupCache{Size: st.Size(), Modified: st.ModTime().UnixNano()}
			if notes {
				var n indexedNote
				if readJSON(path, &n) != nil {
					return
				}
				for _, p := range n.Chunks {
					page := 0
					if p.Page != nil {
						page = *p.Page
					}
					ix.Rows = append(ix.Rows, lookupRow{Kind: "source", Title: n.Name, Text: p.Text, Scope: owner, Blob: n.Blob, Anchor: p.Anchor, Page: page})
				}
			} else {
				var c struct {
					Title       string
					Project     string
					DeskProject *string
					Turns       []struct {
						Question, Answer string
						Visual           map[string]any
					}
				}
				if readJSON(path, &c) != nil {
					return
				}
				project := h.project(owner, c.Project, c.DeskProject)
				sc := h.Home
				if f, ok := h.folder(project); ok {
					sc = f.Scope
				}
				for i, t := range c.Turns {
					ix.Rows = append(ix.Rows, lookupRow{Kind: "chat", Title: c.Title, Text: t.Question + "\n" + t.Answer, Thread: owner + ":" + docID, Scope: sc, Turn: i})
					if len(t.Visual) > 0 {
						var labels []string
						var collect func(any)
						collect = func(v any) {
							switch x := v.(type) {
							case string:
								labels = append(labels, x)
							case []any:
								for _, a := range x {
									collect(a)
								}
							case map[string]any:
								for _, a := range x {
									collect(a)
								}
							}
						}
						collect(t.Visual)
						ix.Rows = append(ix.Rows, lookupRow{Kind: "diagram", Title: c.Title, Text: strings.Join(labels, " "), Thread: owner + ":" + docID, Scope: sc, Turn: i})
					}
				}
			}
			if len(ix.Rows) > 0 {
				_ = atomicValue(cache, name, ix)
				if !existsFile(path) {
					_ = os.Remove(filepath.Join(cache, name))
					return
				}
			}
		}
		for _, v := range ix.Rows {
			if (kind != "" && kind != v.Kind) || (scope != "" && v.Scope != scope) {
				continue
			}
			at := strings.Index(strings.ToLower(v.Text), needle)
			if at < 0 && !strings.Contains(strings.ToLower(v.Title), needle) {
				continue
			}
			if at < 0 {
				at = 0
			}
			raw := []rune(v.Text)
			offset := len([]rune(v.Text[:min(at, len(v.Text))]))
			from := max(0, offset-64)
			to := min(len(raw), offset+180)
			v.Text = string(raw[from:to])
			out = append(out, v)
			if len(out) >= 180 {
				break
			}
		}
	}
	ids, _ := courseIDs(s.state)
	for _, o := range ids {
		for _, v := range []struct {
			path string
			note bool
		}{{threadsDir(s.state, o), false}, {filepath.Join(s.state, "CourseNotes", o), true}} {
			entries, _ := os.ReadDir(v.path)
			for _, f := range entries {
				id := strings.TrimSuffix(f.Name(), ".json")
				if !f.Type().IsRegular() || !(v.note && validID(id) || !v.note && ident.MatchString(id)) {
					continue
				}
				visit(filepath.Join(v.path, f.Name()), o, id, v.note)
			}
		}
	}
	jsonOut(w, out)
}
func sixThreadPrefix(id string) string {
	h := sha256.Sum256([]byte(id))
	return hex.EncodeToString(h[:]) + "-"
}
func (c chatFiles) discardDerived6() {
	state := filepath.Dir(filepath.Dir(c.dir))
	thread := filepath.Base(c.dir) + ":" + c.id
	files, _ := filepath.Glob(filepath.Join(state, "PromptCache6", sixThreadPrefix(thread)+"*.kv"))
	for _, p := range files {
		_ = os.Remove(p)
	}
	k := sha256.Sum256([]byte(c.active()))
	_ = os.Remove(filepath.Join(state, "DeskCache6", "lookup", hex.EncodeToString(k[:])+".json"))
}
func (s *studio) withCheckpoint(w http.ResponseWriter, r *http.Request, proxy http.Handler) {
	thread := r.Header.Get("X-TD-Thread")
	r.Header.Del("X-TD-Thread")
	ids := strings.Split(thread, ":")
	active := ""
	if len(ids) == 2 && ident.MatchString(ids[0]) && ident.MatchString(ids[1]) {
		active = filepath.Join(threadsDir(s.state, ids[0]), ids[1]+".json")
	}
	key := r.Header.Get("X-TD-Prefix")
	model := r.Header.Get("X-TD-Model")
	visit := r.Header.Get("X-TD-Visit")
	r.Header.Del("X-TD-Visit")
	if !sixKey.MatchString(visit) {
		visit = ""
	}
	r.Header.Del("X-TD-Prefix")
	r.Header.Del("X-TD-Model")
	if active == "" || !existsFile(active) {
		key = ""
	}
	if !validID(key) || model == "" || !sixKey.MatchString(model) {
		s.sixSlot = ""
		proxy.ServeHTTP(w, r)
		return
	}
	dir := filepath.Join(s.state, "PromptCache6")
	_ = os.MkdirAll(dir, 0700)
	salt := readVersion(s.kit) + "|" + model + "|" + key
	entries, _ := os.ReadDir(filepath.Join(s.kit, "models"))
	for _, f := range entries {
		if f.Type().IsRegular() {
			i, e := f.Info()
			if e == nil {
				salt += fmt.Sprintf("|%s:%d:%d", i.Name(), i.Size(), i.ModTime().UnixNano())
			}
		}
	}
	h := sha256.Sum256([]byte(salt))
	name := sixThreadPrefix(thread) + hex.EncodeToString(h[:]) + ".kv"
	action := func(a, file string) bool {
		ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
		defer cancel()
		raw, _ := json.Marshal(map[string]string{"filename": file, "model": model})
		var info map[string]any
		return s.routerCall(ctx, "POST", "/slots/0?action="+a+"&model="+model, bytes.NewReader(raw), &info) == nil
	}
	target := filepath.Join(dir, name)
	live := name + "|" + visit
	if existsFile(target) && s.sixSlot != live {
		if action("restore", name) {
			s.sixSlot = live
		}
	}
	proxy.ServeHTTP(w, r)
	if r.Context().Err() != nil {
		s.sixSlot = ""
		return
	}
	tmp := name + "-new"
	if action("save", tmp) && existsFile(filepath.Join(dir, tmp)) {
		if os.Rename(filepath.Join(dir, tmp), target) == nil {
			s.sixSlot = live
		} else {
			s.sixSlot = ""
			_ = os.Remove(filepath.Join(dir, tmp))
		}
	} else {
		_ = os.Remove(filepath.Join(dir, tmp))
		s.sixSlot = ""
	}
	if !existsFile(active) {
		_ = os.Remove(target)
		s.sixSlot = ""
	}
	files, _ := filepath.Glob(filepath.Join(dir, "*.kv"))
	sort.Slice(files, func(i, j int) bool {
		a, _ := os.Stat(files[i])
		b, _ := os.Stat(files[j])
		return a != nil && (b == nil || a.ModTime().After(b.ModTime()))
	})
	var total int64
	for i, f := range files {
		st, e := os.Stat(f)
		if e != nil {
			continue
		}
		total += st.Size()
		if i >= 3 || total > 2<<30 {
			_ = os.Remove(f)
		}
	}
}
func sixBudget(state string) int64 {
	var v learningRecord
	var b struct{ MB int64 }
	if readJSON(filepath.Join(state, "Learning6", "device", "download-budget.json"), &v) == nil && json.Unmarshal(v.Value, &b) == nil && b.MB > 0 {
		return b.MB * 1000000
	}
	return 0
}
func sixReserve(state string, n int64) error {
	limit := sixBudget(state)
	if limit == 0 || n <= 0 {
		return nil
	}
	unlock, e := studioLock(state, "meter6", false)
	if e != nil {
		return e
	}
	defer unlock()
	var v struct {
		Day   string
		Bytes int64
	}
	_ = readJSON(filepath.Join(state, "meter6.json"), &v)
	today := time.Now().Format("2006-01-02")
	if today != v.Day {
		v.Day = today
		v.Bytes = 0
	}
	if n > limit-v.Bytes {
		return errors.New("This optional transfer exceeds today's local download budget. Change it in Settings or try tomorrow.")
	}
	v.Bytes += n
	return atomicValue(state, "meter6.json", v)
}
func sixTestRelease(s *studio, ctx context.Context) error {
	var rec learningRecord
	var suite struct {
		Cases []struct{ Prompt, Expected string }
		Runs  []struct {
			Model string
			Rows  []struct {
				Prompt       string
				First, Total float64
			}
		}
	}
	if readJSON(filepath.Join(s.state, "Learning", "device", "release-tests.json"), &rec) != nil {
		return nil
	}
	if json.Unmarshal(rec.Value, &suite) != nil {
		return errors.New("Cannot read saved release checks")
	}
	for i, x := range suite.Cases {
		if i == 12 {
			break
		}
		started := time.Now()
		body, _ := json.Marshal(map[string]any{"model": "td-desk", "messages": []map[string]string{{"role": "user", "content": x.Prompt}}, "stream": true, "seed": 42, "temperature": 0, "max_tokens": 240, "chat_template_kwargs": map[string]bool{"enable_thinking": false}})
		req, _ := http.NewRequestWithContext(ctx, "POST", s.router+"/v1/chat/completions", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+s.key)
		req.Header.Set("Content-Type", "application/json")
		res, e := http.DefaultClient.Do(req)
		if e != nil {
			return e
		}
		answer, first, e := sixReadStream(res.Body, started)
		res.Body.Close()
		if e != nil || res.StatusCode != 200 || !strings.EqualFold(strings.TrimRight(strings.TrimSpace(answer), ".!"), strings.TrimRight(strings.TrimSpace(x.Expected), ".!")) {
			return fmt.Errorf("Saved prompt %d did not match its expected answer or citation", i+1)
		}
		if len(suite.Runs) > 0 {
			last := suite.Runs[len(suite.Runs)-1].Rows
			if i < len(last) && last[i].Prompt == x.Prompt && last[i].First > 0 && (first > max(3000.0, last[i].First*1.5) || (last[i].Total > 0 && float64(time.Since(started).Milliseconds()) > max(6000.0, last[i].Total*1.5))) {
				return fmt.Errorf("Saved prompt %d took longer to start than the acceptance window", i+1)
			}
		}
	}
	return nil
}
func sixReadStream(r io.Reader, start time.Time) (string, float64, error) {
	b := make([]byte, 0, 65536)
	var first float64
	var answer strings.Builder
	buf := make([]byte, 4096)
	for {
		n, e := r.Read(buf)
		b = append(b, buf[:n]...)
		for {
			at := bytes.IndexByte(b, '\n')
			if at < 0 {
				break
			}
			line := strings.TrimSpace(string(b[:at]))
			b = b[at+1:]
			if !strings.HasPrefix(line, "data:") {
				continue
			}
			v := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
			if v == "[DONE]" {
				return answer.String(), first, nil
			}
			var packet struct {
				Choices []struct{ Delta struct{ Content string } }
			}
			if json.Unmarshal([]byte(v), &packet) == nil && len(packet.Choices) > 0 {
				part := packet.Choices[0].Delta.Content
				answer.WriteString(part)
				if first == 0 && strings.TrimSpace(answer.String()) != "" {
					first = float64(time.Since(start).Microseconds()) / 1000
				}
			}
		}
		if e != nil {
			return answer.String(), first, e
		}
		if len(b) > 8<<20 {
			return "", 0, errors.New("Unexpected stream")
		}
	}
}

var _ = strconv.Itoa
