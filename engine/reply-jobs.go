// A saved conversation owns its inference request. A browser connection is a
// subscriber and can leave or replay the stream without stopping the engine.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type replySpool struct {
	Status int
	Type   string
	Data   []byte
}
type replyRun struct {
	sync.Mutex
	spool   replySpool
	done    bool
	changed chan struct{}
	cancel  context.CancelFunc
}
type replyManager struct {
	sync.Mutex
	runs map[string]*replyRun
}

func (j *replyRun) notify() { close(j.changed); j.changed = make(chan struct{}) }

func (s *studio) replyPath(thread, turn string) string {
	course, id, ok := strings.Cut(thread, ":")
	turn = strings.ReplaceAll(turn, "-", "")
	if !ok || !ident.MatchString(course) || !ident.MatchString(id) || !ident.MatchString(turn) {
		return ""
	}
	return filepath.Join(s.state, "Pending Replies", course, id, turn+".json")
}
func (s *studio) trackedReply(w http.ResponseWriter, r *http.Request) {
	thread, turn := r.Header.Get("X-TD-Conversation"), r.Header.Get("X-TD-Reply")
	path := s.replyPath(thread, turn)
	if path == "" {
		http.Error(w, "Invalid conversation or reply.", 400)
		return
	}
	body, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "Incomplete reply request.", 400)
		return
	}
	// Keep deletion and request creation in the same lock order. A stale tab
	// cannot restart an acknowledged reply or resurrect work in a deleted chat.
	course, id, _ := strings.Cut(thread, ":")
	dir := threadsDir(s.state, course)
	unlockChat, lockErr := studioLock(dir, id, false)
	if lockErr != nil {
		chatError(w, lockErr)
		return
	}
	var chat conversation
	if e := readJSON(filepath.Join(dir, id+".json"), &chat); e != nil {
		unlockChat()
		if os.IsNotExist(e) {
			http.Error(w, "This saved chat is no longer active.", 410)
		} else {
			chatError(w, e)
		}
		return
	}
	eligible := false
	if chat.Pending {
		for _, row := range chat.Turns {
			var t struct {
				TurnID   string
				Stage    string
				Complete bool
				Resume   *json.RawMessage
			}
			if json.Unmarshal(row, &t) == nil && strings.ReplaceAll(t.TurnID, "-", "") == strings.ReplaceAll(turn, "-", "") && !t.Complete && t.Resume != nil && (t.Stage == "writing" || t.Stage == "queued") {
				eligible = true
				break
			}
		}
	}
	if !eligible {
		unlockChat()
		http.Error(w, "This reply is no longer pending.", 409)
		return
	}
	s.jobs.Lock()
	unlockChat()
	if s.jobs.runs == nil {
		s.jobs.runs = make(map[string]*replyRun)
	}
	j := s.jobs.runs[path]
	if j == nil {
		var old replySpool
		switch err := readJSON(path, &old); {
		case err == nil:
			j = &replyRun{changed: make(chan struct{}), done: true, spool: old}
		case !os.IsNotExist(err):
			s.jobs.Unlock()
			http.Error(w, "The saved reply could not be read.", 500)
			return
		default:
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
			j = &replyRun{changed: make(chan struct{}), cancel: cancel}
			s.jobs.runs[path] = j
			headers := make(http.Header)
			for _, k := range []string{"X-TD-Thread", "X-TD-Visit", "X-TD-Prefix", "X-TD-Model"} {
				if v := r.Header.Get(k); v != "" {
					headers.Set(k, v)
				}
			}
			go s.runTracked(ctx, path, j, body, headers)
		}
	}
	s.jobs.Unlock()
	j.follow(w, r)
}
func (s *studio) runTracked(ctx context.Context, path string, j *replyRun, body []byte, headers http.Header) {
	defer j.cancel()
	// Bound silent cold starts and stalled transfers while keeping a saved job
	// independent from the browser that launched it.
	upstream, cancelUpstream := context.WithCancelCause(ctx)
	stalled := errors.New("The local model stopped making progress. Send the prompt again to retry.")
	watch := time.AfterFunc(6*time.Minute, func() { cancelUpstream(stalled) })
	defer watch.Stop()
	defer cancelUpstream(nil)
	req, err := http.NewRequestWithContext(upstream, "POST", s.webOrigin+"/v1/chat/completions", bytes.NewReader(body))
	if err == nil {
		req.Header = headers
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+s.key)
		var response *http.Response
		response, err = http.DefaultClient.Do(req)
		if err == nil {
			defer response.Body.Close()
			j.Lock()
			j.spool.Status = response.StatusCode
			j.spool.Type = response.Header.Get("Content-Type")
			j.notify()
			j.Unlock()
			buf := make([]byte, 16*1024)
			for {
				n, e := response.Body.Read(buf)
				if n > 0 {
					watch.Reset(3 * time.Minute)
					j.Lock()
					if len(j.spool.Data)+n > 8<<20 {
						j.Unlock()
						err = errors.New("The local reply exceeded its stream limit.")
						break
					}
					j.spool.Data = append(j.spool.Data, buf[:n]...)
					j.notify()
					j.Unlock()
				}
				if e != nil {
					if e != io.EOF {
						err = e
					}
					break
				}
			}
		}
	}
	s.jobs.Lock()
	defer s.jobs.Unlock()
	j.Lock()
	defer j.Unlock()
	if err != nil {
		message := "The local engine interrupted this reply."
		if errors.Is(context.Cause(upstream), stalled) {
			message = stalled.Error()
		}
		if j.spool.Status == 200 {
			// A broken stream must never look like a completed answer to a reconnecting browser.
			event, _ := json.Marshal(map[string]any{"error": map[string]string{"message": message}})
			j.spool.Data = append(j.spool.Data, []byte("\ndata: "+string(event)+"\n\n")...)
		} else {
			j.spool = replySpool{Status: 503, Type: "text/plain", Data: []byte(message)}
		}
	}
	j.done = true
	if s.jobs.runs[path] == j {
		// Keep a completed run in memory if disk is temporarily unavailable.
		if atomicValue(filepath.Dir(path), filepath.Base(path), j.spool) == nil {
			delete(s.jobs.runs, path)
		}
	}
	j.notify()
}
func (j *replyRun) follow(w http.ResponseWriter, r *http.Request) {
	pos := 0
	sent := false
	for {
		j.Lock()
		status, ctype, done, changed := j.spool.Status, j.spool.Type, j.done, j.changed
		data := j.spool.Data[pos:]
		pos += len(data)
		j.Unlock()
		if !sent && status != 0 {
			w.Header().Set("Content-Type", ctype)
			w.WriteHeader(status)
			sent = true
		}
		if len(data) > 0 {
			if _, err := w.Write(data); err != nil {
				return
			}
			if f, ok := w.(http.Flusher); ok {
				f.Flush()
			}
		}
		if done {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-changed:
		}
	}
}
func (s *studio) replyControl(w http.ResponseWriter, r *http.Request) {
	path := s.replyPath(r.URL.Query().Get("thread"), r.URL.Query().Get("turn"))
	if path == "" {
		http.Error(w, "Invalid saved reply.", 400)
		return
	}
	s.jobs.Lock()
	j := s.jobs.runs[path]
	if r.Method == "DELETE" {
		if j != nil {
			if j.cancel != nil {
				j.cancel()
			}
			delete(s.jobs.runs, path)
		}
		e := os.Remove(path)
		s.jobs.Unlock()
		if e != nil && !os.IsNotExist(e) {
			http.Error(w, "Could not clear the saved result.", 500)
			return
		}
		w.WriteHeader(204)
		return
	}
	s.jobs.Unlock()
	if r.Method != "GET" {
		w.WriteHeader(405)
		return
	}
	if j == nil {
		var old replySpool
		if e := readJSON(path, &old); e != nil {
			if os.IsNotExist(e) {
				http.NotFound(w, r)
			} else {
				http.Error(w, "Could not read the saved result.", 500)
			}
			return
		}
		j = &replyRun{spool: old, done: true, changed: make(chan struct{})}
	}
	j.follow(w, r)
}
func (s *studio) clearChatReplies(course, id string) {
	dir := filepath.Join(s.state, "Pending Replies", course, id)
	s.jobs.Lock()
	defer s.jobs.Unlock()
	for path, j := range s.jobs.runs {
		if filepath.Dir(path) == dir {
			if j.cancel != nil {
				j.cancel()
			}
			delete(s.jobs.runs, path)
		}
	}
	os.RemoveAll(dir)
}
