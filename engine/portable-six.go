package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"
)

type sixAsset struct {
	Name, URL, Group, SHA256, SourceSHA256 string
	Size                                   int64
}
type chunkPlan struct {
	Name, Digest string
	Size         int64
	Block        int
	Hashes       []string
}

const chunkSix = 4 << 20

func asset6(kit string) ([]sixAsset, error) {
	var assets []sixAsset
	if e := readJSON(filepath.Join(kit, "setup", "model-catalog.json"), &assets); e != nil {
		return nil, e
	}
	seen := map[string]bool{}
	for _, a := range assets {
		seen[a.Name] = true
	}
	for _, pack := range optionalModels() {
		var raw []catalogAsset
		if e := json.Unmarshal(pack.manifest, &raw); e != nil {
			return nil, e
		}
		for _, a := range raw {
			if !seen[a.Name] {
				assets = append(assets, sixAsset{Name: a.Name, URL: a.URL, Group: "model-pack", SHA256: a.SHA, Size: a.Size})
				seen[a.Name] = true
			}
		}
	}
	return assets, nil
}
func packSource6(a sixAsset, kit, state string) string {
	if a.Group == "model-pack" {
		return filepath.Join(state, "Model Packs", a.Name)
	}
	return filepath.Join(kit, "models", a.Name)
}
func packRel6(a sixAsset) string {
	if a.Group == "model-pack" {
		return filepath.Join("Optional Models", a.Name)
	}
	return filepath.Join("models", a.Name)
}
func adoptPack6(kit, state string) error {
	if !existsFile(filepath.Join(kit, "setup", "model-chunks.json")) {
		return nil
	}
	if _, e := os.Stat(filepath.Join(kit, "Optional Models")); os.IsNotExist(e) {
		return nil
	}
	assets, e := asset6(kit)
	if e != nil {
		return e
	}
	dir := filepath.Join(state, "Model Packs")
	unlock, e := studioLock(dir, "download", true)
	if e != nil {
		return e
	}
	defer unlock()
	for _, a := range assets {
		if a.Group != "model-pack" {
			continue
		}
		src := filepath.Join(kit, packRel6(a))
		if !existsFile(src) {
			continue
		}
		dst := packSource6(a, kit, state)
		if existsFile(dst) {
			if e := verifyModelAsset(state, dst, a.Size, a.SHA256); e != nil {
				return e
			}
			continue
		}
		tmp, e := os.MkdirTemp(dir, ".usb-")
		if e != nil {
			return e
		}
		file := filepath.Join(tmp, "verified")
		digest, e := copy6(src, file)
		if e == nil && digest != a.SHA256 {
			e = errors.New("The portable optional model failed verification")
		}
		if e == nil {
			e = os.Rename(file, dst)
		}
		os.RemoveAll(tmp)
		if e != nil {
			return e
		}
	}
	return nil
}
func patchChunk6(kit string, a sixAsset, buf []byte, offset int64) {
	if !isBook() || a.Name != "TD-Desk-9B-Q4_K_M.gguf" || a.SourceSHA256 == "" {
		return
	}
	for _, p := range []struct {
		at   int64
		file string
	}{{139, "name.patch"}, {10934942, "chat-template.patch"}} {
		data, e := os.ReadFile(filepath.Join(kit, "setup", p.file))
		if e != nil {
			continue
		}
		left := max(offset, p.at)
		right := min(offset+int64(len(buf)), p.at+int64(len(data)))
		if left < right {
			copy(buf[left-offset:right-offset], data[left-p.at:right-p.at])
		}
	}
}
func digest6(p string) (string, error) {
	f, e := os.Open(p)
	if e != nil {
		return "", e
	}
	defer f.Close()
	h := sha256.New()
	_, e = io.Copy(h, f)
	return hex.EncodeToString(h.Sum(nil)), e
}
func copy6(src, dst string) (string, error) {
	i, e := os.Open(src)
	if e != nil {
		return "", e
	}
	defer i.Close()
	s, e := i.Stat()
	if e != nil || !s.Mode().IsRegular() {
		return "", errors.New("Expected a regular file")
	}
	if e = os.MkdirAll(filepath.Dir(dst), 0700); e != nil {
		return "", e
	}
	o, e := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, s.Mode().Perm())
	if e != nil {
		return "", e
	}
	h := sha256.New()
	_, e = io.Copy(io.MultiWriter(o, h), i)
	ce := o.Close()
	if e == nil {
		e = ce
	}
	return hex.EncodeToString(h.Sum(nil)), e
}
func buildUSB(kit, dest, state string, extras bool) error {
	st, e := os.Stat(dest)
	if e != nil || !st.IsDir() {
		return errors.New("Choose an existing destination folder")
	}
	assets, e := asset6(kit)
	if e != nil {
		return e
	}
	var names []string
	if e = readJSON(filepath.Join(kit, "setup", "distribution-files.json"), &names); e != nil {
		return e
	}
	final := filepath.Join(dest, "TD-Desk-"+readVersion(kit)+"-"+edition+"-Offline")
	if _, e = os.Stat(final); e == nil {
		return errors.New("A pack with this name already exists in this destination")
	}
	tmp, e := os.MkdirTemp(dest, ".TD-pack-")
	if e != nil {
		return e
	}
	defer os.RemoveAll(tmp)
	for _, n := range names {
		if !filepath.IsLocal(n) {
			return errors.New("Invalid package manifest")
		}
		if _, e = copy6(filepath.Join(kit, n), filepath.Join(tmp, n)); e != nil {
			return e
		}
	}
	var plans []chunkPlan
	for _, a := range assets {
		if a.Group != "core" && !extras {
			continue
		}
		p := packSource6(a, kit, state)
		if !existsFile(p) {
			if a.Group == "core" {
				return fmt.Errorf("Open TD Desk once to install %s before making an offline pack", a.Name)
			}
			continue
		}
		fmt.Println("Verifying and copying", a.Name)
		dst := filepath.Join(tmp, packRel6(a))
		sum, e := copy6(p, dst)
		if e != nil || !strings.EqualFold(sum, a.SHA256) {
			return fmt.Errorf("The model %s failed verification", a.Name)
		}
		plan := chunkPlan{a.Name, sum, a.Size, chunkSix, nil}
		f, e := os.Open(dst)
		if e != nil {
			return e
		}
		buf := make([]byte, chunkSix)
		for {
			n, e := io.ReadFull(f, buf)
			if n > 0 {
				v := sha256.Sum256(buf[:n])
				plan.Hashes = append(plan.Hashes, hex.EncodeToString(v[:]))
			}
			if e == io.EOF || e == io.ErrUnexpectedEOF {
				break
			}
			if e != nil {
				f.Close()
				return e
			}
		}
		f.Close()
		plans = append(plans, plan)
	}
	if e = atomicValue(filepath.Join(tmp, "setup"), "model-chunks.json", plans); e != nil {
		return e
	}
	if e = os.Rename(tmp, final); e != nil {
		return e
	}
	fmt.Println("Offline setup pack:", final)
	return nil
}
func repair6(ctx context.Context, state, kit, name, manifest string) error {
	assets, e := asset6(kit)
	if e != nil {
		return e
	}
	var a sixAsset
	for _, v := range assets {
		if v.Name == name {
			a = v
		}
	}
	if a.Name == "" || filepath.Base(name) != name {
		return errors.New("Choose a model in this edition’s catalogue")
	}
	var plans []chunkPlan
	if e = readJSON(manifest, &plans); e != nil {
		return errors.New("Choose the model-chunks.json from a verified offline pack")
	}
	var p chunkPlan
	for _, v := range plans {
		if v.Name == a.Name {
			p = v
		}
	}
	if p.Block != chunkSix || p.Size != a.Size || p.Digest != a.SHA256 || int64(len(p.Hashes)) != (p.Size+chunkSix-1)/chunkSix {
		return errors.New("The chunk plan does not match this model")
	}
	for _, x := range p.Hashes {
		if !validID(x) {
			return errors.New("Invalid chunk digest")
		}
	}
	dest := packSource6(a, kit, state)
	if e = os.MkdirAll(filepath.Dir(dest), 0700); e != nil {
		return e
	}
	orig, e := os.Open(dest)
	if e != nil {
		orig, _ = os.Open(dest + ".partial")
	}
	if orig != nil {
		defer orig.Close()
	}
	usb, _ := os.Open(filepath.Join(filepath.Dir(filepath.Dir(manifest)), packRel6(a)))
	if usb != nil {
		defer usb.Close()
	}
	tmp, e := os.CreateTemp(filepath.Dir(dest), ".repair-")
	if e != nil {
		return e
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	whole := sha256.New()
	buf := make([]byte, chunkSix)
	for i, want := range p.Hashes {
		offset := int64(i) * chunkSix
		n := min(int64(chunkSix), a.Size-offset)
		block := buf[:n]
		good := func(f *os.File) bool {
			if f == nil {
				return false
			}
			k, e := f.ReadAt(block, offset)
			if int64(k) != n || (e != nil && e != io.EOF) {
				return false
			}
			h := sha256.Sum256(block)
			return hex.EncodeToString(h[:]) == want
		}
		if !good(orig) && !good(usb) {
			if e = sixReserve(state, n); e != nil {
				return e
			}
			req, e := http.NewRequestWithContext(ctx, "GET", a.URL, nil)
			if e != nil {
				return e
			}
			req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", offset, offset+n-1))
			res, e := http.DefaultClient.Do(req)
			if e != nil {
				return e
			}
			if res.StatusCode != 206 {
				res.Body.Close()
				return errors.New("Publisher did not supply this byte range")
			}
			_, e = io.ReadFull(res.Body, block)
			res.Body.Close()
			patchChunk6(kit, a, block, offset)
			h := sha256.Sum256(block)
			if e != nil || hex.EncodeToString(h[:]) != want {
				return errors.New("Publisher chunk differs from this verified variant. Use its offline pack as the repair source.")
			}
		}
		if _, e = io.MultiWriter(tmp, whole).Write(block); e != nil {
			return e
		}
	}
	if hex.EncodeToString(whole.Sum(nil)) != a.SHA256 {
		return errors.New("Repaired model failed verification")
	}
	if e = tmp.Sync(); e != nil {
		return e
	}
	if e = tmp.Close(); e != nil {
		return e
	}
	return os.Rename(tmp.Name(), dest)
}

var airUntil atomic.Int64

type airTransport struct{ inner http.RoundTripper }

func (t airTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	if time.Now().Unix() < airUntil.Load() {
		h := r.URL.Hostname()
		ip := net.ParseIP(h)
		if h != "localhost" && (ip == nil || !ip.IsLoopback()) {
			return nil, errors.New("External network blocked for the offline rehearsal")
		}
	}
	return t.inner.RoundTrip(r)
}
