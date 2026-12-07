package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

type clipSelection struct {
	Blob     string      `json:"blob"`
	Start    float64     `json:"start"`
	End      float64     `json:"end"`
	Mute     bool        `json:"mute"`
	Captions []timedText `json:"captions"`
}

func clipTimes(start, end, duration float64) (float64, error) {
	if end == 0 {
		end = duration
	}
	if start < 0 || end <= start || end > duration+.12 {
		return 0, errors.New("The time range falls outside its source recording")
	}
	return math.Min(end, duration), nil
}
func subTime(n float64) string {
	v := int(math.Round(n * 1000))
	return fmt.Sprintf("%02d:%02d:%02d,%03d", v/3600000, (v/60000)%60, (v/1000)%60, v%1000)
}
func mediaInput() []string {
	return []string{"-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,avi,mpegts,mpeg,mp3,wav,flac,ogg,aac,aiff"}
}
func (s *studio) excerpt(w http.ResponseWriter, r *http.Request) {
	var sel clipSelection
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&sel) != nil || !validID(sel.Blob) {
		http.Error(w, "Choose a recording.", 400)
		return
	}
	src := blobPath(s.state, sel.Blob)
	enc := encoderPath(s.state, s.ffmpeg)
	duration, video, audio, e := inspectMedia(r.Context(), enc, src)
	if e != nil || (!video && !audio) {
		http.Error(w, "Unreadable recording.", 422)
		return
	}
	end, e := clipTimes(sel.Start, sel.End, duration)
	if e != nil {
		http.Error(w, e.Error(), 400)
		return
	}
	dir, e := os.MkdirTemp("", "td-excerpt-")
	if e != nil {
		http.Error(w, "Cannot create a temporary clip.", 500)
		return
	}
	defer os.RemoveAll(dir)
	args := append(mediaInput(), "-ss", numarg(sel.Start), "-i", src, "-t", numarg(end-sel.Start))
	name, kind := "lecture.m4a", "audio/mp4"
	if video {
		name, kind = "lecture.mp4", "video/mp4"
		args = append(args, "-map", "0:v:0", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2")
	} else {
		args = append(args, "-vn")
	}
	args = append(args, "-map", "0:a:0?", "-c:a", "aac", "-threads", "4", "-movflags", "+faststart", filepath.Join(dir, name))
	if e = runLocal(r.Context(), enc, args); e != nil {
		http.Error(w, e.Error(), 422)
		return
	}
	serveResult(w, r, filepath.Join(dir, name), kind, name)
}
func (s *studio) timeline(w http.ResponseWriter, r *http.Request) {
	var job struct {
		Clips    []clipSelection `json:"clips"`
		Language string          `json:"language"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&job) != nil || len(job.Clips) == 0 || len(job.Clips) > 32 || (job.Language != "en" && job.Language != "vi") {
		http.Error(w, "Choose 1 to 32 clips and a caption language.", 400)
		return
	}
	if !s.video.TryLock() {
		http.Error(w, "Another video is exporting.", 409)
		return
	}
	defer s.video.Unlock()
	dir, e := os.MkdirTemp("", "td-timeline-")
	if e != nil {
		http.Error(w, "Cannot create a temporary timeline.", 500)
		return
	}
	defer os.RemoveAll(dir)
	enc := encoderPath(s.state, s.ffmpeg)
	var list, subs strings.Builder
	var offset float64
	count := 0
	for i, clip := range job.Clips {
		if !validID(clip.Blob) || len(clip.Captions) > 15000 {
			http.Error(w, "Invalid clip.", 400)
			return
		}
		src := blobPath(s.state, clip.Blob)
		d, video, audio, e := inspectMedia(r.Context(), enc, src)
		if e != nil || !video {
			http.Error(w, fmt.Sprintf("Clip %d needs a readable video stream.", i+1), 422)
			return
		}
		end, e := clipTimes(clip.Start, clip.End, d)
		if e != nil {
			http.Error(w, fmt.Sprintf("Clip %d. %s", i+1, e), 400)
			return
		}
		if end-clip.Start < .042 {
			http.Error(w, "Each clip needs at least one video frame.", 400)
			return
		}
		name := fmt.Sprintf("clip%03d.mp4", i)
		args := append(mediaInput(), "-ss", numarg(clip.Start), "-i", src)
		aud := "0:a:0"
		if !audio || clip.Mute {
			args = append(args, "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000")
			aud = "1:a:0"
		}
		span := end - clip.Start
		args = append(args, "-t", numarg(span), "-map", "0:v:0", "-map", aud, "-vf", "scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24", "-af", "apad", "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-threads", "4", "-map_metadata", "-1", filepath.Join(dir, name))
		if e = runLocal(r.Context(), enc, args); e != nil {
			http.Error(w, "Clip could not be rendered. "+e.Error(), 422)
			return
		}
		fmt.Fprintf(&list, "file '%s'\n", name)
		for _, v := range clip.Captions {
			from, to := math.Max(clip.Start, v.Start), math.Min(end, v.End)
			txt := strings.TrimSpace(strings.Join(strings.Fields(v.Text), " "))
			if to <= from || txt == "" {
				continue
			}
			count++
			fmt.Fprintf(&subs, "%d\n%s --> %s\n%s\n\n", count, subTime(offset+from-clip.Start), subTime(offset+to-clip.Start), clipText(txt, 700))
		}
		// MP4 boundaries use the encoded frame clock rather than the requested trim rounded to seconds.
		actual, _, _, ae := inspectMedia(r.Context(), enc, filepath.Join(dir, name))
		if ae == nil {
			offset += actual
		} else {
			offset += span
		}
	}
	manifest := filepath.Join(dir, "clips.txt")
	if os.WriteFile(manifest, []byte(list.String()), 0600) != nil {
		http.Error(w, "Could not write the cut list.", 500)
		return
	}
	out := filepath.Join(dir, "sequence.mp4")
	args := []string{"-nostdin", "-v", "error", "-f", "concat", "-safe", "1", "-i", manifest}
	if count > 0 {
		captionFile := filepath.Join(dir, "captions.srt")
		if e = os.WriteFile(captionFile, []byte(subs.String()), 0600); e != nil {
			http.Error(w, "Could not write captions.", 500)
			return
		}
		lang := "eng"
		if job.Language == "vi" {
			lang = "vie"
		}
		args = append(args, "-i", captionFile, "-map", "0:v:0", "-map", "0:a:0", "-map", "1:0", "-c:s", "mov_text", "-metadata:s:s:0", "language="+lang, "-disposition:s:0", "default")
	}
	args = append(args, "-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart", out)
	if e = runLocal(r.Context(), enc, args); e != nil {
		http.Error(w, e.Error(), 422)
		return
	}
	serveResult(w, r, out, "video/mp4", "TD-sequence.mp4")
}
