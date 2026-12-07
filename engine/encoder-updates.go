// Update only the encoder supplied by the same pinned upstream project. The
// bundled copy stays available if the downloaded release cannot run on this Mac.
package main

import (
	"compress/gzip"
	"context"
	"crypto/sha256"
	"debug/macho"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const bundledVideo = "b6.1.1"
const releaseAPI = "https://api.github.com/repos/eugeneware/ffmpeg-static/releases/latest"

type encoderRecord struct {
	Tag     string    `json:"tag"`
	Digest  string    `json:"digest,omitempty"`
	Checked time.Time `json:"checked"`
	Message string    `json:"message"`
}
type encoderAsset struct {
	Name   string
	Size   int64
	Digest string
	URL    string `json:"browser_download_url"`
}
type encoderRelease struct {
	Tag        string `json:"tag_name"`
	Draft      bool
	Prerelease bool
	Assets     []encoderAsset
}

var versionTag = regexp.MustCompile(`^b([0-9]{1,3})\.([0-9]{1,3})(?:\.([0-9]{1,3}))?$`)
var hexDigest = regexp.MustCompile(`^[0-9a-f]{64}$`)

func versionNumber(tag string) int {
	m := versionTag.FindStringSubmatch(tag)
	if m == nil {
		return -1
	}
	a, _ := strconv.Atoi(m[1])
	b, _ := strconv.Atoi(m[2])
	c, _ := strconv.Atoi(m[3])
	return a*1000000 + b*1000 + c
}
func encoderInfo(dir string) encoderRecord {
	rec := encoderRecord{Tag: bundledVideo}
	b, e := os.ReadFile(filepath.Join(dir, "encoder-info.json"))
	if e != nil || json.Unmarshal(b, &rec) != nil || versionNumber(rec.Tag) < versionNumber(bundledVideo) {
		return encoderRecord{Tag: bundledVideo}
	}
	return rec
}
func digestOf(path string) (string, error) {
	f, e := os.Open(path)
	if e != nil {
		return "", e
	}
	defer f.Close()
	h := sha256.New()
	_, e = io.Copy(h, f)
	return hex.EncodeToString(h.Sum(nil)), e
}
func encoderPath(dir, fallback string) string {
	r := encoderInfo(dir)
	if !hexDigest.MatchString(r.Digest) {
		return fallback
	}
	p := filepath.Join(dir, "Encoders", r.Digest)
	if got, e := digestOf(p); e == nil && got == r.Digest {
		return p
	}
	return fallback
}
func chooseEncoderRelease(b []byte, current string) (string, encoderAsset, encoderAsset, error) {
	var rel encoderRelease
	var packed, binary encoderAsset
	if e := json.Unmarshal(b, &rel); e != nil {
		return "", packed, binary, e
	}
	if rel.Draft || rel.Prerelease || versionNumber(rel.Tag) < 0 {
		return "", packed, binary, errors.New("unexpected encoder release tag")
	}
	if versionNumber(rel.Tag) <= versionNumber(current) {
		return "", packed, binary, nil
	}
	for _, a := range rel.Assets {
		switch a.Name {
		case "ffmpeg-darwin-arm64.gz":
			packed = a
		case "ffmpeg-darwin-arm64":
			binary = a
		}
	}
	for _, a := range []encoderAsset{packed, binary} {
		want := "https://github.com/eugeneware/ffmpeg-static/releases/download/" + rel.Tag + "/" + a.Name
		if !strings.HasPrefix(a.Digest, "sha256:") || !hexDigest.MatchString(strings.TrimPrefix(a.Digest, "sha256:")) || a.URL != want || a.Size < 1 || a.Size > 120<<20 {
			return "", packed, binary, errors.New("upstream has no verified compatible Mac asset")
		}
	}
	if packed.Size > 60<<20 {
		return "", packed, binary, errors.New("encoder package exceeds the expected download size")
	}
	return rel.Tag, packed, binary, nil
}
func macEncoder(p string) bool {
	if thin, e := macho.Open(p); e == nil {
		defer thin.Close()
		return thin.Cpu == macho.CpuArm64 && thin.Type == macho.TypeExec
	}
	if fat, e := macho.OpenFat(p); e == nil {
		defer fat.Close()
		for _, a := range fat.Arches {
			if a.Cpu == macho.CpuArm64 && a.Type == macho.TypeExec {
				return true
			}
		}
	}
	return false
}
func stageEncoder(ctx context.Context, dir string, packed, binary encoderAsset) (string, error) {
	work, e := os.MkdirTemp(dir, ".encoder-")
	if e != nil {
		return "", e
	}
	defer os.RemoveAll(work)
	client := &http.Client{Timeout: 2 * time.Minute, CheckRedirect: func(r *http.Request, via []*http.Request) error {
		h := r.URL.Hostname()
		if len(via) > 4 || r.URL.Scheme != "https" || (h != "github.com" && h != "release-assets.githubusercontent.com" && h != "objects.githubusercontent.com") {
			return errors.New("unexpected release download host")
		}
		return nil
	}}
	req, e := http.NewRequestWithContext(ctx, "GET", packed.URL, nil)
	if e != nil {
		return "", e
	}
	resp, e := client.Do(req)
	if e != nil {
		return "", e
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("encoder download HTTP %d", resp.StatusCode)
	}
	archive := filepath.Join(work, "download.gz")
	f, e := os.Create(archive)
	if e != nil {
		return "", e
	}
	h := sha256.New()
	n, e := io.Copy(io.MultiWriter(h, f), io.LimitReader(resp.Body, packed.Size+1))
	ce := f.Close()
	if e != nil || ce != nil || n != packed.Size || hex.EncodeToString(h.Sum(nil)) != strings.TrimPrefix(packed.Digest, "sha256:") {
		return "", errors.New("compressed encoder verification failed")
	}
	src, e := os.Open(archive)
	if e != nil {
		return "", e
	}
	defer src.Close()
	gz, e := gzip.NewReader(src)
	if e != nil {
		return "", e
	}
	defer gz.Close()
	candidate := filepath.Join(work, "ffmpeg")
	out, e := os.OpenFile(candidate, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
	if e != nil {
		return "", e
	}
	h.Reset()
	n, e = io.Copy(io.MultiWriter(h, out), io.LimitReader(gz, binary.Size+1))
	ce = out.Close()
	digest := hex.EncodeToString(h.Sum(nil))
	if e != nil || ce != nil || n != binary.Size || digest != strings.TrimPrefix(binary.Digest, "sha256:") || !macEncoder(candidate) {
		return "", errors.New("Mac encoder verification failed")
	}
	if err := testEncoder(ctx, candidate, work); err != nil {
		return "", err
	}
	dest := filepath.Join(dir, "Encoders")
	if e = os.MkdirAll(dest, 0700); e != nil {
		return "", e
	}
	if e = os.Rename(candidate, filepath.Join(dest, digest)); e != nil {
		return "", e
	}
	return digest, nil
}
func testEncoder(ctx context.Context, candidate, work string) error {
	testCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	clip := filepath.Join(work, "smoke.mp4")
	if e := runLocal(testCtx, candidate, []string{"-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=size=64x48:rate=4:duration=1", "-f", "lavfi", "-i", "anullsrc", "-t", "1", "-vf", "transpose=clock", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-y", clip}); e != nil {
		return errors.New("the new encoder failed the local export test")
	}
	hash, e := exec.CommandContext(testCtx, candidate, "-v", "error", "-i", clip, "-map", "0:v:0", "-frames:v", "1", "-f", "framehash", "-").Output()
	if e != nil || !strings.Contains(string(hash), "\n0,") {
		return errors.New("the new export could not be decoded")
	}

	return nil
}
func checkEncoder(ctx context.Context, dir string, manual bool) {
	if runtime.GOOS != "darwin" || runtime.GOARCH != "arm64" {
		return
	}
	p := prefsAt(dir)
	if !p.Encoder || (!manual && !p.Auto) {
		return
	}
	unlock, e := studioLock(dir, "encoder-update", true)
	if e != nil {
		return
	}
	defer unlock()
	rec := encoderInfo(dir)
	if !manual && time.Since(rec.Checked) < 24*time.Hour {
		return
	}
	if !manual && !p.Ethernet && !activeWifi() {
		return
	}
	rec.Checked = time.Now().UTC()
	data, e := publicData(ctx, releaseAPI)
	if e != nil {
		rec.Message = "Update service unavailable. Using the installed encoder."
		_ = atomicValue(dir, "encoder-info.json", rec)
		return
	}
	// If a previously installed encoder was removed or damaged, re-fetch its latest version.
	current := rec.Tag
	if rec.Digest != "" && encoderPath(dir, "") == "" {
		current = bundledVideo
	}
	tag, packed, binary, e := chooseEncoderRelease(data, current)
	if e == nil && tag != "" {
		var d string
		d, e = stageEncoder(ctx, dir, packed, binary)
		if e == nil {
			rec.Tag = tag
			rec.Digest = d
			rec.Message = "Installed after a local MP4 test."
		}
	} else if e == nil {
		rec.Message = "Checked against the official release."
	}
	if e != nil {
		rec.Message = "Kept the installed encoder. " + clipText(e.Error(), 170)
	}
	_ = atomicValue(dir, "encoder-info.json", rec)
}
func refreshDesk(ctx context.Context, dir string, manual bool) (string, error) {
	unlock, note, err := startDailyCheck(ctx, dir, manual)
	if unlock == nil {
		return note, err
	}
	defer unlock()
	refreshPrivateFolder(dir)
	msg, e := refreshSources(ctx, dir, manual)
	if ctx.Err() == nil {
		if !isBook() {
			checkEncoder(ctx, dir, manual)
		}
		refreshVintages(ctx, dir, manual)
		channelCheck(ctx, dir, false)
	}
	return msg, e
}
