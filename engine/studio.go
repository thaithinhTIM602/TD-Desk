package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type studio struct {
	jobs                                         replyManager
	replyMu                                      sync.Mutex
	replyQueue                                   []chan struct{}
	sixSlot                                      string
	warming                                      atomic.Bool
	imageJobs                                    sync.Map
	inferenceLane                                sync.Mutex
	learnerWarm                                  atomic.Int64
	indexPressure                                atomic.Bool
	study                                        studySession
	lastStudy                                    atomic.Int64
	enginePIDs                                   []int
	webOrigin                                    string
	speech, kit                                  string
	state, models, imageCLI, ffmpeg, router, key string
	heavy, video                                 sync.Mutex
}

var imageFiles = []struct {
	Name string
	Size int64
}{
	{"flux-2-klein-4b-Q4_0.gguf", 2460378560}, {"Qwen3-4B-Q4_K_M.gguf", 2497281312}, {"full_encoder_small_decoder.safetensors", 249519092},
}

func existsFile(name string) bool { f, e := os.Stat(name); return e == nil && f.Mode().IsRegular() }
func (s *studio) missingImageFiles() []string {
	var missing []string
	for _, f := range imageFiles {
		st, e := os.Stat(filepath.Join(s.models, f.Name))
		if e != nil || !st.Mode().IsRegular() || st.Size() != f.Size {
			missing = append(missing, f.Name)
		}
	}
	return missing
}
func (s *studio) rendererPresent() bool {
	info, err := os.Stat(s.imageCLI)
	return err == nil && info.Mode().IsRegular() && info.Mode().Perm()&0111 != 0
}
func (s *studio) imageReady() bool {
	return s.rendererPresent() && len(s.missingImageFiles()) == 0
}
func (s *studio) imageUnavailable() string {
	missing := s.missingImageFiles()
	if len(missing) == 0 {
		return "The image weights are present, but the local renderer is unavailable. Reopen the normal TD Desk launcher on macOS 26 or later and check its startup message."
	}
	return "Open Download Image Model.command in the TD Desk folder, then reopen TD Desk. The full pack is 5.21 GB. Missing or incomplete: " + strings.Join(missing, ", ") + "."
}

var gpuLayers = regexp.MustCompile(`(?i)offloaded ([0-9]+)/([0-9]+) layers to GPU`)

func gpuReport(raw []byte) string {
	matches := gpuLayers.FindAllSubmatch(raw, -1)
	if len(matches) > 0 {
		last := matches[len(matches)-1]
		n, e := strconv.Atoi(string(last[1]))
		total, f := strconv.Atoi(string(last[2]))
		if e == nil && f == nil && total > 0 && n <= total {
			if n == 0 {
				return "GPU warning: llama-server reported 0/" + string(last[2]) + " layers on the GPU. Chat may be slow."
			}
			return "GPU offload: " + string(last[1]) + "/" + string(last[2]) + " layers."
		}
	}
	return "GPU offload unconfirmed. Send a model-generated reply, then check again."
}
func (s *studio) routerCall(ctx context.Context, method, ep string, body io.Reader, v any) error {
	r, e := http.NewRequestWithContext(ctx, method, s.router+ep, body)
	if e != nil {
		return e
	}
	r.Header.Set("Authorization", "Bearer "+s.key)
	r.Header.Set("Content-Type", "application/json")
	resp, e := http.DefaultClient.Do(r)
	if e != nil {
		return e
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("local model router returned %d", resp.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(v)
}
func (s *studio) releaseChat(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 50*time.Second)
	defer cancel()
	requested := map[string]bool{}
	for {
		var m struct {
			Data []struct {
				ID     string
				Status struct{ Value string }
			}
		}
		if e := s.routerCall(ctx, "GET", "/models", nil, &m); e != nil {
			return e
		}
		if len(m.Data) == 0 {
			return errors.New("local chat router did not list its models")
		}
		busy := false
		for _, v := range m.Data {
			switch v.Status.Value {
			case "unloaded", "incomplete":
				continue
			case "loaded", "sleeping":
				if !requested[v.ID] {
					b, _ := json.Marshal(map[string]string{"model": v.ID})
					var result struct{ Success bool }
					if e := s.routerCall(ctx, "POST", "/models/unload", bytes.NewReader(b), &result); e != nil {
						return e
					}
					if !result.Success {
						return errors.New("could not release chat memory")
					}
					requested[v.ID] = true
				}
			case "loading", "unloading":
			default:
				return fmt.Errorf("unexpected model state %q", v.Status.Value)
			}
			busy = true
		}
		if !busy {
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(250 * time.Millisecond):
		}
	}
}
func jsonOut(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}
func boundedLog(buf []byte) string {
	lines := strings.FieldsFunc(strings.TrimSpace(string(buf)), func(r rune) bool { return r == '\n' || r == '\r' })
	if len(lines) == 0 {
		return ""
	}
	return clipText(lines[len(lines)-1], 260)
}

type tailLog struct{ data []byte }

func (l *tailLog) Write(b []byte) (int, error) {
	n := len(b)
	if n >= 4096 {
		l.data = append(l.data[:0], b[n-4096:]...)
	} else {
		l.data = append(l.data, b...)
		if len(l.data) > 4096 {
			l.data = append([]byte{}, l.data[len(l.data)-4096:]...)
		}
	}
	return n, nil
}
func runLocal(ctx context.Context, exe string, args []string) error {
	var l tailLog
	c := exec.CommandContext(ctx, exe, args...)
	c.Stderr = &l
	c.Stdout = &l
	if e := c.Run(); e != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return fmt.Errorf("%v. %s", e, boundedLog(l.data))
	}
	return nil
}
var imageJobID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func (s *studio) picture(w http.ResponseWriter, r *http.Request) {
	if !s.imageReady() {
		http.Error(w, s.imageUnavailable(), 409)
		return
	}
	var input struct {
		Job       string
		Prompt    string
		Reference string
		Shape     string
	}
	if e := json.NewDecoder(http.MaxBytesReader(w, r.Body, 9<<20)).Decode(&input); e != nil || strings.TrimSpace(input.Prompt) == "" || len([]rune(input.Prompt)) > 2000 {
		http.Error(w, "Enter an image instruction of 1 to 2,000 characters.", 400)
		return
	}
	sizes := map[string][2]int{"square": {512, 512}, "landscape": {640, 448}, "portrait": {448, 640}}
	size, ok := sizes[input.Shape]
	if !ok {
		http.Error(w, "Choose a supported shape.", 400)
		return
	}
	if input.Job != "" {
		if !imageJobID.MatchString(input.Job) {
			http.Error(w, "Invalid image request ID.", http.StatusBadRequest)
			return
		}
		if _, active := s.imageJobs.LoadOrStore(input.Job, "queued"); active {
			http.Error(w, "This image request is already active.", http.StatusConflict)
			return
		}
		defer s.imageJobs.Delete(input.Job)
	}
	work, e := os.MkdirTemp("", "td-picture-")
	if e != nil {
		http.Error(w, "Cannot create a temporary image folder.", 500)
		return
	}
	defer os.RemoveAll(work)
	args := []string{"--diffusion-model", filepath.Join(s.models, imageFiles[0].Name), "--llm", filepath.Join(s.models, imageFiles[1].Name), "--vae", filepath.Join(s.models, imageFiles[2].Name), "-p", input.Prompt, "--cfg-scale", "1.0", "--steps", "4", "--sampling-method", "euler", "--offload-to-cpu", "--mmap", "--disable-image-metadata", "-W", strconv.Itoa(size[0]), "-H", strconv.Itoa(size[1]), "-o", filepath.Join(work, "result.png")}
	if input.Reference != "" {
		ref, e := base64.StdEncoding.DecodeString(input.Reference)
		if e != nil || len(ref) > 6<<20 {
			http.Error(w, "Use a smaller reference image.", 400)
			return
		}
		cfg, e := png.DecodeConfig(bytes.NewReader(ref))
		if e != nil || cfg.Width > 1280 || cfg.Height > 1280 {
			http.Error(w, "Use a PNG reference up to 1,280 pixels per side.", 400)
			return
		}
		f := filepath.Join(work, "reference.png")
		if e = os.WriteFile(f, ref, 0600); e != nil {
			http.Error(w, "Could not store the temporary reference.", 500)
			return
		}
		args = append(args, "-r", f)
	}
	if !s.lockForReply(r.Context()) {
		return
	}
	defer s.heavy.Unlock()
	s.inferenceLane.Lock()
	defer s.inferenceLane.Unlock()
	if r.Context().Err() != nil {
		return
	}
	if input.Job != "" {
		s.imageJobs.Store(input.Job, "unloading")
	}
	if e = s.releaseChat(r.Context()); e != nil {
		http.Error(w, "Could not free the chat model before drawing. "+e.Error(), 503)
		return
	}
	w.Header().Set("X-TD-Chat-State", "unloaded-before-render")
	if input.Job != "" {
		s.imageJobs.Store(input.Job, "rendering")
	}
	renderCtx, cancel := context.WithTimeout(r.Context(), 15*time.Minute)
	defer cancel()
	if e = runLocal(renderCtx, s.imageCLI, args); e != nil {
		if errors.Is(renderCtx.Err(), context.DeadlineExceeded) {
			http.Error(w, "The local image renderer exceeded 15 minutes and was stopped. Try a square image or reopen TD Desk.", http.StatusGatewayTimeout)
			return
		}
		http.Error(w, "Image generation stopped. "+e.Error(), 500)
		return
	}
	serveResult(w, r, filepath.Join(work, "result.png"), "image/png", "TD-illustration.png")
}
func serveResult(w http.ResponseWriter, r *http.Request, p, mime, name string) {
	f, e := os.Open(p)
	if e != nil {
		http.Error(w, "The engine produced no output file.", 500)
		return
	}
	defer f.Close()
	info, e := f.Stat()
	if e != nil || info.Size() == 0 {
		http.Error(w, "The engine returned an empty file.", 500)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Disposition", "attachment; filename="+name)
	http.ServeContent(w, r, name, info.ModTime(), f)
}
func number(q url.Values, k string, fallback float64) (float64, error) {
	v := q.Get(k)
	if v == "" {
		return fallback, nil
	}
	n, e := strconv.ParseFloat(v, 64)
	if e != nil || !(n >= 0 && n <= 172800) {
		return 0, errors.New("invalid time")
	}
	return n, nil
}
func (s *studio) encode(w http.ResponseWriter, r *http.Request) {
	encoder := encoderPath(s.state, s.ffmpeg)
	if !existsFile(encoder) {
		http.Error(w, "The local video encoder is missing.", 503)
		return
	}
	if !s.video.TryLock() {
		http.Error(w, "Another video is being exported.", 409)
		return
	}
	defer s.video.Unlock()
	q := r.URL.Query()
	start, a := number(q, "start", 0)
	end, b := number(q, "end", 0)
	if a != nil || b != nil || (end != 0 && end <= start) {
		http.Error(w, "End time must be after start time.", 400)
		return
	}
	edge, ok := map[string]string{"480": "480", "720": "720", "1080": "1080", "original": "original"}[q.Get("size")]
	if !ok {
		http.Error(w, "Choose an export size.", 400)
		return
	}
	rotate, ok := map[string]string{"0": "", "90": "transpose=clock,", "180": "hflip,vflip,", "270": "transpose=cclock,"}[q.Get("rotate")]
	if !ok {
		http.Error(w, "Choose a rotation.", 400)
		return
	}
	work, e := os.MkdirTemp("", "td-clip-")
	if e != nil {
		http.Error(w, "Cannot create a temporary video folder.", 500)
		return
	}
	defer os.RemoveAll(work)
	input := filepath.Join(work, "source")
	out := filepath.Join(work, "clip.mp4")
	f, e := os.Create(input)
	if e != nil {
		http.Error(w, "Cannot open the temporary video.", 500)
		return
	}
	n, e := io.Copy(f, http.MaxBytesReader(w, r.Body, 1<<30))
	closeErr := f.Close()
	if e != nil || n == 0 || closeErr != nil {
		http.Error(w, "Choose a readable local clip under 1 GiB.", 400)
		return
	}
	// Allow only self-contained video containers. No playlists, URLs or auxiliary files are opened.
	args := []string{"-hide_banner", "-loglevel", "error", "-nostdin", "-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,avi,mpegts,mpeg,flv,ogg", "-ss", strconv.FormatFloat(start, 'f', 3, 64), "-i", input}
	if end > 0 {
		args = append(args, "-t", strconv.FormatFloat(end-start, 'f', 3, 64))
	}
	filter := rotate + "scale=trunc(iw/2)*2:trunc(ih/2)*2"
	if edge != "original" {
		filter = rotate + "scale='min(iw," + edge + ")':'min(ih," + edge + ")':force_original_aspect_ratio=decrease:force_divisible_by=2"
	}
	args = append(args, "-map", "0:v:0", "-vf", filter, "-c:v", "libx264", "-threads", "4", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p")
	if q.Get("mute") == "1" {
		args = append(args, "-an")
	} else {
		args = append(args, "-map", "0:a:0?", "-c:a", "aac", "-b:a", "160k")
	}
	args = append(args, "-map_metadata", "-1", "-movflags", "+faststart", "-y", out)
	if e = runLocal(r.Context(), encoder, args); e != nil {
		http.Error(w, "Could not export this clip. "+e.Error(), 422)
		return
	}
	// FFmpeg can return success for a clip with no video frames, for example beyond its final timestamp.
	check := exec.CommandContext(r.Context(), encoder, "-loglevel", "error", "-i", out, "-map", "0:v:0", "-frames:v", "1", "-f", "framehash", "-")
	hash, e := check.Output()
	if e != nil || !bytes.Contains(hash, []byte("\n0,")) {
		http.Error(w, "No video frame in this interval. Check the start and end times.", 422)
		return
	}
	serveResult(w, r, out, "video/mp4", "TD-clip.mp4")
}
func (s *studio) route(w http.ResponseWriter, r *http.Request) {
	route := strings.TrimPrefix(r.URL.Path, "/desk/studio/")
	if route == "reasoning-budgets" && r.Method == "GET" {
		jsonOut(w, struct {
			reasoningBudgets
			Context int `json:"context"`
		}{s.study.Reasoning, s.study.Context})
		return
	}
	if route == "gpu-offload" && r.Method == "GET" {
		var data []byte
		if f, e := os.Open(os.Getenv("TD_CHAT_LOG")); e == nil {
			defer f.Close()
			if info, e := f.Stat(); e == nil {
				start := info.Size() - 262144
				if start < 0 {
					start = 0
				}
				data, _ = io.ReadAll(io.NewSectionReader(f, start, 262144))
			}
		}
		w.Header().Set("Cache-Control", "no-store")
		jsonOut(w, map[string]string{"report": gpuReport(data)})
		return
	}
	if route == "image-progress" && r.Method == "GET" {
		w.Header().Set("Cache-Control", "no-store")
		phase, ok := s.imageJobs.Load(r.URL.Query().Get("id"))
		if !ok {
			phase = ""
		}
		jsonOut(w, map[string]any{"phase": phase})
		return
	}
	if route == "image-ready" && r.Method == "GET" {
		w.Header().Set("Cache-Control", "no-store")
		ready := s.imageReady()
		message := ""
		if !ready {
			message = s.imageUnavailable()
		}
		jsonOut(w, map[string]any{"ready": ready, "message": message})
		return
	}
	if route == "annual" && r.Method == "GET" {
		query := r.URL.Query()
		rows, err := annualSlices(s.state, strings.Split(query.Get("measures"), ","), strings.Split(query.Get("countries"), ","))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		jsonOut(w, rows)
		return
	}
	if route == "leadership" && r.Method == "GET" {
		c := r.URL.Query().Get("country")
		if c == "" || len(c) > 150 {
			http.Error(w, "Choose a country or institution", 400)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		jsonOut(w, officeRows(cacheAt(s.state), c))
		return
	}
	if route == "study-terms" && r.Method == "GET" {
		var concepts []studyConcept
		for _, row := range worldStudy {
			if row.Details != nil {
				concepts = append(concepts, row.Details.Concepts...)
			}
		}
		jsonOut(w, concepts)
		return
	}
	if route == "writing-profile" && r.Method == "GET" {
		w.Header().Set("Cache-Control", "no-store")
		jsonOut(w, map[string]string{"sample": prefsAt(s.state).Sample})
		return
	}
	if route == "state" && r.Method == "GET" {
		p := prefsAt(s.state)
		c := cacheAt(s.state)
		items, history := currentAndHistory(c, p)
		jsonOut(w, map[string]any{"preferences": p, "items": combineReadings(items, worldStudy, savedOfficial(s.state)), "rules": c.Rules, "checked": c.Checked, "attempt": c.Attempt, "releaseHistory": history, "warnings": c.Warnings, "imageReady": s.imageReady(), "encoder": encoderInfo(s.state), "videoReady": existsFile(s.ffmpeg)})
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Wrong method", 405)
		return
	}
	switch route {
	case "source-reconnect":
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		msg, err := refreshDesk(ctx, s.state, false)
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		jsonOut(w, map[string]string{"message": msg})
	case "official":
		s.officialSearch(w, r)
	case "settings":
		if e := updatePreferences(s.state, http.MaxBytesReader(w, r.Body, 32<<10)); e != nil {
			http.Error(w, e.Error(), 400)
			return
		}
		jsonOut(w, prefsAt(s.state))
	case "refresh":
		msg, e := refreshDesk(r.Context(), s.state, true)
		if e != nil {
			http.Error(w, e.Error(), 500)
			return
		}
		jsonOut(w, map[string]string{"message": msg})
	case "image":
		s.picture(w, r)
	case "video":
		s.encode(w, r)
	default:
		http.NotFound(w, r)
	}
}
