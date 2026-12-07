// Personal release channel. Only the publishing Mac holds the signing key.
// The recipient pins its fingerprint before accepting any software or model catalog.
package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const deskVersion = "6.8.5"

type releaseConfig struct {
	Folder      string    `json:"folder"`
	Fingerprint string    `json:"fingerprint"`
	Models      bool      `json:"models"`
	Enabled     bool      `json:"enabled"`
	Root        string    `json:"root"`
	Active      string    `json:"active"`
	Previous    string    `json:"previous"`
	Pending     string    `json:"pending"`
	Message     string    `json:"message"`
	Sequence    int64     `json:"sequence"`
	Checked     time.Time `json:"checked"`
	Version     string    `json:"version"`
}
type releaseManifest struct {
	Edition  string `json:"edition,omitempty"`
	Version  string `json:"version"`
	Sequence int64  `json:"sequence"`
	Size     int64  `json:"size"`
	Digest   string `json:"sha256"`
}
type signatureEnvelope struct {
	Data      string `json:"data"`
	Signature string `json:"signature"`
}
type catalogAsset struct {
	SourceSHA string `json:"sourceSha256,omitempty"`
	Name      string `json:"name"`
	Size      int64  `json:"size"`
	SHA       string `json:"sha256"`
	URL       string `json:"url"`
	Group     string `json:"group"`
}

func channelStatus(dir string) releaseConfig {
	c := releaseConfig{Version: deskVersion}
	b, e := os.ReadFile(filepath.Join(dir, "release-channel.json"))
	if e == nil {
		_ = json.Unmarshal(b, &c)
	}
	c.Version = deskVersion
	return c
}
func saveChannel(dir string, c releaseConfig) error {
	return atomicValue(dir, "release-channel.json", c)
}
func defaultChannel() string {
	h, _ := os.UserHomeDir()
	return filepath.Join(h, "Library", "Mobile Documents", "com~apple~CloudDocs", "TD Desk Releases", edition)
}
func publicFingerprint(pub []byte) string { return fmt.Sprintf("%x", sha256.Sum256(pub)) }
func channelKey(dir string) (ed25519.PrivateKey, error) {
	p := filepath.Join(dir, "publisher-signing.key")
	if b, e := os.ReadFile(p); e == nil {
		if len(b) != ed25519.PrivateKeySize {
			return nil, errors.New("Damaged publisher key")
		}
		return ed25519.PrivateKey(b), nil
	}
	if e := os.MkdirAll(dir, 0700); e != nil {
		return nil, e
	}
	_, priv, e := ed25519.GenerateKey(rand.Reader)
	if e != nil {
		return nil, e
	}
	f, e := os.OpenFile(p, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if e != nil {
		return nil, e
	}
	_, e = f.Write(priv)
	ce := f.Close()
	if e == nil {
		e = ce
	}
	return priv, e
}
func declaredKit(kit string) ([]string, error) {
	b, e := os.ReadFile(filepath.Join(kit, "setup", "distribution-files.json"))
	if e != nil {
		return nil, e
	}
	var names []string
	if e = json.Unmarshal(b, &names); e != nil {
		return nil, e
	}
	if len(names) < 5 || len(names) > 2000 {
		return nil, errors.New("Invalid distribution file list")
	}
	for _, n := range names {
		if !safeEntry(n) {
			return nil, errors.New("Unsafe distribution path: " + n)
		}
	}
	return names, nil
}
func safeEntry(n string) bool {
	if !fs.ValidPath(n) || n == "." || strings.ContainsAny(n, "\\:\x00") || strings.HasPrefix(n, "models/") {
		return false
	}
	for _, p := range strings.Split(n, "/") {
		if strings.HasPrefix(p, ".") {
			return false
		}
	}
	return true
}
func readVersion(path string) string {
	b, _ := os.ReadFile(filepath.Join(path, "setup", "release-version.txt"))
	return strings.TrimSpace(string(b))
}

var verRx = regexp.MustCompile(`^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$`)

func releaseNum(v string) int {
	m := verRx.FindStringSubmatch(v)
	if m == nil {
		return -1
	}
	n := 0
	for _, s := range m[1:] {
		a, _ := strconv.Atoi(s)
		n = n*1000 + a
	}
	return n
}
func publishKit(state, kit, folder string) (string, error) {
	names, e := declaredKit(kit)
	if e != nil {
		return "", e
	}
	version := readVersion(kit)
	if releaseNum(version) < 0 {
		return "", errors.New("Missing release version")
	}
	priv, e := channelKey(state)
	if e != nil {
		return "", e
	}
	pub := priv.Public().(ed25519.PublicKey)
	if e = os.MkdirAll(folder, 0700); e != nil {
		return "", e
	}
	pubPath := filepath.Join(folder, "publisher.pub")
	keyFile, keyErr := os.OpenFile(pubPath, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if keyErr == nil {
		_, keyErr = keyFile.WriteString(hex.EncodeToString(pub) + "\n")
		if keyErr == nil {
			keyErr = keyFile.Sync()
		}
		closeErr := keyFile.Close()
		if keyErr != nil {
			return "", keyErr
		}
		if closeErr != nil {
			return "", closeErr
		}
	} else if os.IsExist(keyErr) {
		prev, err := os.ReadFile(pubPath)
		if err != nil || strings.TrimSpace(string(prev)) != hex.EncodeToString(pub) {
			return "", errors.New("This folder belongs to a different publisher")
		}
	} else {
		return "", keyErr
	}
	f, e := os.CreateTemp(folder, ".publishing-")
	if e != nil {
		return "", e
	}
	defer os.Remove(f.Name())
	hash := sha256.New()
	z := zip.NewWriter(io.MultiWriter(f, hash))
	sort.Strings(names)
	for _, n := range names {
		path := filepath.Join(kit, filepath.FromSlash(n))
		st, e := os.Lstat(path)
		if e != nil || !st.Mode().IsRegular() {
			f.Close()
			return "", errors.New("Missing app file " + n)
		}
		h, _ := zip.FileInfoHeader(st)
		h.Name = n
		h.Method = zip.Deflate
		wr, e := z.CreateHeader(h)
		if e != nil {
			f.Close()
			return "", e
		}
		src, e := os.Open(path)
		if e != nil {
			f.Close()
			return "", e
		}
		_, e = io.Copy(wr, src)
		src.Close()
		if e != nil {
			f.Close()
			return "", e
		}
	}
	if e = z.Close(); e != nil {
		f.Close()
		return "", e
	}
	st, e := f.Stat()
	ce := f.Close()
	if e != nil {
		return "", e
	}
	if ce != nil {
		return "", ce
	}
	sha := hex.EncodeToString(hash.Sum(nil))
	if e = os.Rename(f.Name(), filepath.Join(folder, sha+".zip")); e != nil {
		return "", e
	}
	m := releaseManifest{Edition: edition, Version: version, Sequence: time.Now().UnixMilli(), Size: st.Size(), Digest: sha}
	data, _ := json.Marshal(m)
	env := signatureEnvelope{base64.StdEncoding.EncodeToString(data), base64.StdEncoding.EncodeToString(ed25519.Sign(priv, data))}
	if e = atomicValue(folder, "current.json", env); e != nil {
		return "", e
	}
	return publicFingerprint(pub), nil
}
func smallFile(path string, n int64) ([]byte, error) {
	f, e := os.Open(path)
	if e != nil {
		return nil, e
	}
	defer f.Close()
	b, e := io.ReadAll(io.LimitReader(f, n+1))
	if int64(len(b)) > n {
		return nil, errors.New("Unexpected metadata size")
	}
	return b, e
}
func signedRelease(folder, fp string) (releaseManifest, error) {
	var m releaseManifest
	b, e := smallFile(filepath.Join(folder, "publisher.pub"), 200)
	if e != nil {
		return m, e
	}
	pub, e := hex.DecodeString(strings.TrimSpace(string(b)))
	if e != nil || len(pub) != 32 || publicFingerprint(pub) != fp {
		return m, errors.New("Publisher fingerprint mismatch")
	}
	raw, e := smallFile(filepath.Join(folder, "current.json"), 8192)
	if e != nil {
		return m, e
	}
	var env signatureEnvelope
	if json.Unmarshal(raw, &env) != nil {
		return m, errors.New("Invalid signed envelope")
	}
	data, e := base64.StdEncoding.DecodeString(env.Data)
	if e != nil {
		return m, e
	}
	sig, e := base64.StdEncoding.DecodeString(env.Signature)
	if e != nil || !ed25519.Verify(pub, data, sig) {
		return m, errors.New("Invalid release signature")
	}
	if json.Unmarshal(data, &m) != nil || !validID(m.Digest) || releaseNum(m.Version) < 0 || m.Sequence <= 0 || m.Size <= 0 || m.Size > 1<<30 {
		return m, errors.New("Invalid signed release metadata")
	}
	if (m.Edition != "" && m.Edition != edition) || (m.Edition == "" && isBook()) {
		return m, errors.New("This signed release belongs to a different Mac edition.")
	}
	return m, nil
}
func unpackRelease(archive, dest string) error {
	z, e := zip.OpenReader(archive)
	if e != nil {
		return e
	}
	defer z.Close()
	if len(z.File) > 2000 {
		return errors.New("Too many app files")
	}
	seen := map[string]bool{}
	var total uint64
	for _, entry := range z.File {
		n := entry.Name
		total += entry.UncompressedSize64
		if !safeEntry(n) || seen[n] || total > 2<<30 || !entry.Mode().IsRegular() {
			return errors.New("Unexpected app archive member")
		}
		seen[n] = true
		path := filepath.Join(dest, filepath.FromSlash(n))
		if e = os.MkdirAll(filepath.Dir(path), 0700); e != nil {
			return e
		}
		r, e := entry.Open()
		if e != nil {
			return e
		}
		perm := os.FileMode(0600)
		if entry.Mode()&0111 != 0 {
			perm = 0700
		}
		w, e := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, perm)
		if e != nil {
			r.Close()
			return e
		}
		nbytes, e := io.Copy(w, io.LimitReader(r, int64(entry.UncompressedSize64)+1))
		r.Close()
		ce := w.Close()
		if e != nil || ce != nil || uint64(nbytes) != entry.UncompressedSize64 {
			return errors.New("Incomplete app member")
		}
	}
	for _, n := range []string{launcherName(), "engine/desk-web-mac-arm64", "setup/model-catalog.json", "ui/index.html"} {
		if !seen[n] {
			return errors.New("Missing app entry " + n)
		}
	}
	return nil
}
func releasePath(dir, id string) string {
	if !validID(id) {
		return ""
	}
	return filepath.Join(dir, "Releases", id)
}
func linkOrCopy(src, dest string) error {
	if e := os.Link(src, dest); e == nil {
		return nil
	}
	in, e := os.Open(src)
	if e != nil {
		return e
	}
	defer in.Close()
	out, e := os.OpenFile(dest, os.O_EXCL|os.O_CREATE|os.O_WRONLY, 0600)
	if e != nil {
		return e
	}
	_, e = io.Copy(out, in)
	ce := out.Close()
	if e != nil {
		return e
	}
	return ce
}
func personalizeModel(kit, path string) error {
	f, e := os.OpenFile(path, os.O_WRONLY, 0600)
	if e != nil {
		return e
	}
	defer f.Close()
	for _, patch := range []struct {
		name   string
		offset int64
	}{{"name.patch", 0}, {"chat-template.patch", 10934942}} {
		off := patch.offset
		if patch.name == "name.patch" {
			off = 139
		}
		b, e := smallFile(filepath.Join(kit, "setup", patch.name), 65536)
		if e != nil {
			return e
		}
		if _, e = f.WriteAt(b, off); e != nil {
			return e
		}
	}
	return f.Sync()
}
func prepReleaseModels(ctx context.Context, kit string, old []string, allow bool) error {
	raw, e := smallFile(filepath.Join(kit, "setup", "model-catalog.json"), 1<<20)
	if e != nil {
		return e
	}
	var assets []catalogAsset
	if e = json.Unmarshal(raw, &assets); e != nil || len(assets) < 3 || len(assets) > 32 {
		return errors.New("Invalid release model catalog")
	}
	dest := filepath.Join(kit, "models")
	if e = os.MkdirAll(dest, 0700); e != nil {
		return e
	}
	groups := map[string]bool{"core": true}
	for _, base := range old {
		if base == "" {
			continue
		}
		prior, err := smallFile(filepath.Join(base, "setup", "model-catalog.json"), 1<<20)
		var previousAssets []catalogAsset
		if err != nil || json.Unmarshal(prior, &previousAssets) != nil {
			continue
		}
		for _, previous := range previousAssets {
			if filepath.Base(previous.Name) == previous.Name && existsFile(filepath.Join(base, "models", previous.Name)) {
				groups[previous.Group] = true
			}
		}
	}
	for _, a := range assets {
		for _, base := range old {
			if base != "" && existsFile(filepath.Join(base, "models", a.Name)) {
				groups[a.Group] = true
			}
		}
	}
	for _, a := range assets {
		if filepath.Base(a.Name) != a.Name || !validID(a.SHA) || a.Size < 1 || a.Size > 40e9 {
			return errors.New("Invalid model catalog entry")
		}
		if !groups[a.Group] {
			continue
		}
		out := filepath.Join(dest, a.Name)
		found := false
		for _, base := range old {
			if base == "" {
				continue
			}
			src := filepath.Join(base, "models", a.Name)
			if fi, e := os.Stat(src); e == nil && fi.Size() == a.Size {
				if h, e := digestOf(src); e == nil && h == a.SHA {
					if e = linkOrCopy(src, out); e != nil {
						return e
					}
					found = true
					break
				}
			}
		}
		if found {
			continue
		}
		if !allow {
			return errors.New("A changed model requires enabling model downloads for this channel")
		}
		u, e := url.Parse(a.URL)
		if e != nil || u.Scheme != "https" || u.Host != "huggingface.co" {
			return errors.New("Unsupported model download origin")
		}
		client := http.Client{Timeout: 4 * time.Hour, CheckRedirect: func(r *http.Request, via []*http.Request) error {
			if len(via) > 8 || r.URL.Scheme != "https" {
				return errors.New("Unexpected model redirect")
			}
			return nil
		}}
		r, e := http.NewRequestWithContext(ctx, "GET", a.URL, nil)
		if e != nil {
			return e
		}
		res, e := client.Do(r)
		if e != nil {
			return e
		}
		if res.StatusCode != 200 {
			res.Body.Close()
			return errors.New("Model download unavailable")
		}
		f, e := os.OpenFile(out, os.O_EXCL|os.O_CREATE|os.O_WRONLY, 0600)
		if e != nil {
			res.Body.Close()
			return e
		}
		h := sha256.New()
		n, e := io.Copy(io.MultiWriter(f, h), io.LimitReader(res.Body, a.Size+1))
		res.Body.Close()
		ce := f.Close()
		actual := hex.EncodeToString(h.Sum(nil))
		if e == nil && ce == nil && n == a.Size && isBook() && a.SourceSHA != "" && a.Name == "TD-Desk-9B-Q4_K_M.gguf" && actual == a.SourceSHA {
			if e = personalizeModel(kit, out); e == nil {
				actual, e = digestOf(out)
			}
		}
		if e != nil || ce != nil || n != a.Size || actual != a.SHA {
			return errors.New("Model verification failed")
		}
	}
	return nil
}
func stageRelease(ctx context.Context, dir string, c *releaseConfig) error {
	m, e := signedRelease(c.Folder, c.Fingerprint)
	if e != nil {
		return e
	}
	if m.Sequence <= c.Sequence {
		if c.Pending == "" {
			c.Message = "No newer signed release."
		}
		return nil
	}
	if m.Version == readVersion(c.Root) && c.Active == "" {
		c.Sequence = m.Sequence
		c.Message = "This Mac has the current signed release."
		return nil
	}
	if c.Active == m.Digest {
		c.Sequence = m.Sequence
		c.Pending = ""
		c.Message = "The active release matches the signed archive."
		return nil
	}
	current := readVersion(c.Root)
	if c.Active != "" {
		current = readVersion(releasePath(dir, c.Active))
	}
	if releaseNum(m.Version) < releaseNum(current) {
		return errors.New("Ignored an older app version")
	}
	if c.Pending == m.Digest {
		return nil
	}
	if e = sixReserve(dir, m.Size); e != nil {
		return e
	}
	dest := filepath.Join(dir, "Releases")
	if e = os.MkdirAll(dest, 0700); e != nil {
		return e
	}
	work, e := os.MkdirTemp(dest, ".stage-")
	if e != nil {
		return e
	}
	defer os.RemoveAll(work)
	// Copy once before verifying so sync changes cannot replace the bytes between verification and extraction.
	src, e := os.Open(filepath.Join(c.Folder, m.Digest+".zip"))
	if e != nil {
		return e
	}
	defer src.Close()
	archive := filepath.Join(work, "archive")
	f, e := os.Create(archive)
	if e != nil {
		return e
	}
	h := sha256.New()
	n, e := io.Copy(io.MultiWriter(f, h), io.LimitReader(src, m.Size+1))
	ce := f.Close()
	if e != nil || ce != nil || n != m.Size || hex.EncodeToString(h.Sum(nil)) != m.Digest {
		return errors.New("Release archive did not match its signed digest")
	}
	kit := filepath.Join(work, "kit")
	if e = unpackRelease(archive, kit); e != nil {
		return e
	}
	if readVersion(kit) != m.Version {
		return errors.New("Signed version does not match the candidate")
	}
	if e = prepReleaseModels(ctx, kit, []string{releasePath(dir, c.Active), c.Root}, c.Models); e != nil {
		return e
	}
	candidate := releasePath(dir, m.Digest)
	if !existsFile(filepath.Join(candidate, launcherName())) {
		if e = os.Rename(kit, candidate); e != nil {
			return e
		}
	}
	c.Sequence = m.Sequence
	c.Pending = m.Digest
	c.Message = "Verified and staged " + m.Version + ". Quit and reopen Desk to test it before activation."
	return nil
}
func channelCheck(ctx context.Context, state string, force bool) {
	// Model downloads can take hours. Keep the configuration lock free so the
	// current release can open and the user can pause the channel meanwhile.
	unlock, err := studioLock(state, "release-fetch", true)
	if err != nil {
		return
	}
	defer unlock()
	start := channelStatus(state)
	if !start.Enabled {
		return
	}
	if !force {
		prefs := prefsAt(state)
		if time.Since(start.Checked) < time.Minute || !prefs.Auto || (!prefs.Ethernet && !activeWifi()) {
			return
		}
	}
	c := start
	c.Checked = time.Now().UTC()
	if err := stageRelease(ctx, state, &c); err != nil {
		if ctx.Err() != nil {
			return
		}
		c.Message = "Kept current release. " + clipText(err.Error(), 220)
	}
	done, err := studioLock(state, "release-channel", false)
	if err != nil {
		return
	}
	defer done()
	if channelStatus(state) == start {
		_ = saveChannel(state, c)
	}
}
func (s *studio) channel(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "Use POST.", 405)
		return
	}
	var in struct {
		Action, Folder, Fingerprint string
		Models                      bool
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in) != nil {
		http.Error(w, "Invalid channel settings.", 400)
		return
	}
	if in.Action == "check" {
		channelCheck(r.Context(), s.state, true)
		jsonOut(w, channelStatus(s.state))
		return
	}
	unlock, e := studioLock(s.state, "release-channel", true)
	if e != nil {
		http.Error(w, "A release check is running.", 409)
		return
	}
	defer unlock()
	c := channelStatus(s.state)
	switch in.Action {
	case "connect":
		if e := configurePrivateChannel(s.state, s.kit, in.Folder, in.Fingerprint, &c); e != nil {
			http.Error(w, e.Error(), 400)
			return
		}
		c.Models = in.Models
	case "pair":
		if !filepath.IsAbs(in.Folder) || !validID(in.Fingerprint) {
			http.Error(w, "Use the full channel folder path and the publisher’s fingerprint.", 400)
			return
		}
		if _, e := signedRelease(in.Folder, in.Fingerprint); e != nil {
			http.Error(w, e.Error(), 400)
			return
		}
		if c.Fingerprint != in.Fingerprint {
			c.Sequence = 0
			c.Pending = ""
		}
		c.Enabled = true
		c.Folder = filepath.Clean(in.Folder)
		c.Fingerprint = in.Fingerprint
		c.Models = in.Models
		c.Checked = time.Time{}
		c.Message = "Publisher paired. The next check stages a signed release."
	case "pause":
		c.Enabled = false
		c.Pending = ""
		c.Message = "Channel paused."
	case "rollback":
		if c.Active == "" && c.Previous == "" {
			http.Error(w, "No previously activated release is available.", 409)
			return
		}
		c.Active, c.Previous = c.Previous, c.Active
		c.Pending = ""
		c.Enabled = false
		c.Message = "Selected the previous release for next launch. Channel paused."
	default:
		http.Error(w, "Unknown operation.", 400)
		return
	}
	if e = saveChannel(s.state, c); e != nil {
		http.Error(w, e.Error(), 500)
		return
	}
	jsonOut(w, c)
}
func releaseCommand(state, kit, action string, args []string) error {
	if action == "publish" {
		if kit == "" {
			return errors.New("Missing app folder")
		}
		folder := defaultChannel()
		if len(args) > 0 {
			folder = args[0]
		}
		fp, e := publishKit(state, kit, folder)
		if e != nil {
			return e
		}
		fmt.Println("Published to", folder)
		fmt.Println("Publisher fingerprint:", fp)
		return nil
	}
	unlock, e := studioLock(state, "release-channel", false)
	if e != nil {
		return e
	}
	defer unlock()
	c := channelStatus(state)
	if action == "launch" {
		abs, e := filepath.Abs(kit)
		if e != nil {
			return e
		}
		if c.Root != abs {
			c.Root = abs
			// Opening a newer, separately unzipped kit is an explicit manual upgrade.
			// Keep the previous signed installation available for rollback.
			manual := releaseNum(readVersion(abs))
			if c.Active != "" && releaseNum(readVersion(releasePath(state, c.Active))) < manual {
				c.Previous, c.Active = c.Active, ""
				c.Message = "Opened the newer downloaded kit."
			}
			if c.Pending != "" && releaseNum(readVersion(releasePath(state, c.Pending))) < manual {
				c.Pending = ""
			}
			if e = saveChannel(state, c); e != nil {
				return e
			}
		}
		if c.Pending != "" && c.Enabled {
			candidate := releasePath(state, c.Pending)
			ctx, cancel := context.WithTimeout(context.Background(), 16*time.Minute)
			defer cancel()
			cmd := exec.CommandContext(ctx, "/bin/zsh", "-f", filepath.Join(candidate, launcherName()), "--self-test")
			cmd.Env = append(os.Environ(), "TD_BOOTSTRAP_DONE=1", "TD_TRIAL=1")
			var tail tailLog
			cmd.Stderr = &tail
			cmd.Stdout = &tail
			if e = cmd.Run(); e == nil {
				c.Previous, c.Active = c.Active, c.Pending
				c.Message = "Candidate passed local inference, image reading and source checks."
			} else {
				c.Message = "Candidate test failed. The working release was kept. " + boundedLog(tail.data)
			}
			c.Pending = ""
			if e = saveChannel(state, c); e != nil {
				return e
			}
		}
		if path := releasePath(state, c.Active); path != "" && releaseNum(readVersion(path)) >= releaseNum(readVersion(kit)) && existsFile(filepath.Join(path, launcherName())) {
			fmt.Print(path)
		}
		return nil
	}
	return errors.New("Unknown release action")
}
func (s *studio) trial(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "Use POST.", 405)
		return
	}
	if !s.heavy.TryLock() {
		http.Error(w, "Another local model is working. Try again when it finishes.", 409)
		return
	}
	defer s.heavy.Unlock()
	ctx := r.Context()
	do := func(content any, expected int) error {
		schema := map[string]any{"type": "object", "properties": map[string]any{"answer": map[string]string{"type": "integer"}}, "required": []string{"answer"}, "additionalProperties": false}
		p := map[string]any{"model": "td-desk", "messages": []any{map[string]any{"role": "user", "content": content}}, "max_tokens": 96, "temperature": 0, "stream": false, "chat_template_kwargs": map[string]bool{"enable_thinking": false}, "response_format": map[string]any{"type": "json_schema", "json_schema": map[string]any{"name": "local_check", "strict": true, "schema": schema}}}
		b, _ := json.Marshal(p)
		var j struct {
			Choices []struct{ Message struct{ Content string } }
		}
		if err := s.routerCall(ctx, "POST", "/v1/chat/completions", bytes.NewReader(b), &j); err != nil {
			return err
		}
		var reply struct{ Answer *int }
		if len(j.Choices) == 0 || json.Unmarshal([]byte(j.Choices[0].Message.Content), &reply) != nil || reply.Answer == nil {
			return errors.New("No readable numeric answer")
		}
		if *reply.Answer != expected {
			return fmt.Errorf("Received %d", *reply.Answer)
		}
		return nil
	}
	if err := do("Receipt, line 1: 125 dollars. Line 2: 125 dollars. Add the two line amounts. Return the total in the JSON answer field.", 250); err != nil {
		http.Error(w, "Receipt calculation failed. "+err.Error(), 422)
		return
	}
	b, e := os.ReadFile(filepath.Join(s.kit, "setup", "vision-check.png"))
	if e != nil {
		http.Error(w, "Visual test image unavailable.", 422)
		return
	}
	if err := do([]any{map[string]string{"type": "text", "text": "Transcribe the single whole number printed in this picture into the JSON answer field."}, map[string]any{"type": "image_url", "image_url": map[string]string{"url": "data:image/png;base64," + base64.StdEncoding.EncodeToString(b)}}}, 416); err != nil {
		http.Error(w, "Visual reading test failed. "+err.Error(), 422)
		return
	}
	p := strings.NewReader(`{"model":"td-notes","input":["source receipt"]}`)
	request, _ := http.NewRequestWithContext(ctx, "POST", s.webOrigin+"/v1/embeddings", p)
	request.Header.Set("Authorization", "Bearer "+s.key)
	request.Header.Set("Content-Type", "application/json")
	res, e := http.DefaultClient.Do(request)
	if e != nil {
		http.Error(w, "Source search failed.", 422)
		return
	}
	defer res.Body.Close()
	var reply struct {
		Data []struct{ Embedding []float64 }
	}
	if json.NewDecoder(res.Body).Decode(&reply) != nil || len(reply.Data) != 1 || len(reply.Data[0].Embedding) != 1024 {
		http.Error(w, "Source search test failed.", 422)
		return
	}
	var ranking struct{ Results []struct{ Index int } }
	payload := strings.NewReader(`{"model":"td-rerank","query":"Which fruit grows in bunches on a banana plant?","documents":["A ledger lists account balances.","Bananas grow in bunches on banana plants."],"top_n":1}`)
	if err := s.routerCall(ctx, "POST", "/v1/rerank", payload, &ranking); err != nil || len(ranking.Results) != 1 || ranking.Results[0].Index != 1 {
		http.Error(w, "Source reranking test failed.", 422)
		return
	}
	if err := sixTestRelease(s, ctx); err != nil {
		http.Error(w, err.Error(), 422)
		return
	}
	jsonOut(w, map[string]bool{"passed": true})
}
