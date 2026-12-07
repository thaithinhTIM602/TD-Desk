package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"bufio"
	"strings"
	"syscall"
	"time"
)

//go:embed advanced-book.json
var bookPack []byte

//go:embed advanced-mini.json
var miniPack []byte

//go:embed fast-model.json
var fastPack []byte

//go:embed inkling-model.json
var inklingPack []byte

//go:embed inkling-mini-model.json
var miniInklingPack []byte

//go:embed bonsai-model.json
var bonsaiPack []byte

type optionalModel struct {
	id, name                     string
	manifest                     []byte
	imageTokens, batch, thinking int
}

func optionalModels() []optionalModel {
	gemma12 := optionalModel{"td-gemma12", "Gemma 4 12B", bookPack, 512, 512, 384}
	advanced := optionalModel{"td-quality", "Qwen3.8 27B", miniPack, 0, 256, 384}
	book := isBook()
	inkling := miniInklingPack
	if book {
		inkling = inklingPack
		advanced = gemma12
		advanced.id = "td-quality"
	}
	packs := []optionalModel{
		advanced,
		{"td-fast", "Gemma 4 E4B", fastPack, 560, 576, 160},
		{"td-bonsai", "Bonsai 2.5 27B", bonsaiPack, 560, 576, 384},
		{"td-inkling", "Inkling 2 Mini", inkling, 560, 576, 80},
	}
	if !book {
		packs = append(packs, gemma12)
	}
	return packs
}
func verifyPackFile(dir string, f catalogAsset) bool {
	file := filepath.Join(dir, f.Name)
	st, e := os.Stat(file)
	if e != nil || st.Size() != f.Size {
		return false
	}
	h, e := digestOf(file)
	return e == nil && h == f.SHA
}

type packProgress struct {
	done, total int64
	shown       time.Time
}

func (p *packProgress) Write(b []byte) (int, error) {
	p.done += int64(len(b))
	if time.Since(p.shown) >= 2*time.Second || p.done >= p.total {
		fmt.Printf("\r  %.1f%%  %.2f / %.2f GB", 100*float64(p.done)/float64(p.total), float64(p.done)/1e9, float64(p.total)/1e9)
		p.shown = time.Now()
	}
	return len(b), nil
}

func fetchPackFile(ctx context.Context, dir string, asset catalogAsset) error {
	if verifyPackFile(dir, asset) {
		return nil
	}
	dest := filepath.Join(dir, asset.Name)
	part := dest + ".partial"
	var have int64
	if st, e := os.Stat(part); e == nil {
		have = st.Size()
		if have > asset.Size {
			return errors.New("Partial file exceeds expected size. Move it aside and retry.")
		}
	}
	if have < asset.Size {
		var disk syscall.Statfs_t
		if err := syscall.Statfs(dir, &disk); err == nil {
			free := int64(disk.Bavail) * int64(disk.Bsize)
			if needed := asset.Size - have - free; needed > 0 {
				return fmt.Errorf("Free up at least %.2f GB more on this disk, then reopen the downloader. Your partial download is kept.", float64(needed)/1e9)
			}
		}
		req, e := http.NewRequestWithContext(ctx, "GET", asset.URL, nil)
		if e != nil {
			return e
		}
		if have > 0 {
			req.Header.Set("Range", fmt.Sprintf("bytes=%d-", have))
		}
		client := http.Client{Timeout: 8 * time.Hour, CheckRedirect: func(r *http.Request, via []*http.Request) error {
			if r.URL.Scheme != "https" || len(via) > 8 {
				return errors.New("Unexpected model redirect")
			}
			return nil
		}}
		res, e := client.Do(req)
		if e != nil {
			return e
		}
		defer res.Body.Close()
		flags := os.O_WRONLY | os.O_CREATE
		expected := asset.Size
		switch res.StatusCode {
		case http.StatusOK:
			flags |= os.O_TRUNC
			have = 0
		case http.StatusPartialContent:
			var start, end, total int64
			header := res.Header.Get("Content-Range")
			n, err := fmt.Sscanf(header, "bytes %d-%d/%d", &start, &end, &total)
			if err != nil || n != 3 || header != fmt.Sprintf("bytes %d-%d/%d", start, end, total) ||
				start != have || total != asset.Size || end < start || end >= total {
				return errors.New("The model server sent an unexpected byte range. Your partial download is kept.")
			}
			expected = end - start + 1
			flags |= os.O_APPEND
		default:
			return fmt.Errorf("Model server returned %d. Reopen the downloader to resume.", res.StatusCode)
		}
		if res.ContentLength >= 0 && res.ContentLength != expected {
			return errors.New("The model server sent an unexpected file size. Your partial download is kept.")
		}
		media := strings.ToLower(strings.TrimSpace(strings.SplitN(res.Header.Get("Content-Type"), ";", 2)[0]))
		reader := bufio.NewReaderSize(res.Body, 512)
		prefix, err := reader.Peek(int(min(int64(512), expected)))
		if err != nil {
			return fmt.Errorf("Model download interrupted before transfer: %w", err)
		}
		if media == "text/html" || media == "application/json" || strings.HasPrefix(http.DetectContentType(prefix), "text/html") {
			return errors.New("The model server returned a web page or an error message. Your partial download is kept.")
		}
		if err := sixReserve(filepath.Dir(dir), expected); err != nil {
			return err
		}
		out, e := os.OpenFile(part, flags, 0600)
		if e != nil {
			return e
		}
		progress := &packProgress{done: have, total: asset.Size}
		n, e := io.Copy(io.MultiWriter(out, progress), io.LimitReader(reader, expected))
		fmt.Println()
		ce := out.Close()
		if e != nil {
			return e
		}
		if ce != nil {
			return ce
		}
		if n == expected {
			if _, tailErr := reader.ReadByte(); tailErr != io.EOF {
				if err := os.Truncate(part, have); err != nil {
					return err
				}
				return errors.New("The model server exceeded its stated range or closed incorrectly. Reopen the downloader.")
			}
		}
		if n != asset.Size-have {
			return errors.New("Download incomplete. Reopen the downloader to resume.")
		}
	}
	fmt.Println("Checking the completed file…")
	h, e := digestOf(part)
	if e != nil {
		return e
	}
	if h != asset.SHA {
		_ = os.Rename(part, part+".invalid-"+time.Now().Format("20060102T150405"))
		return errors.New("The model did not match the release checksum. Reopen the downloader to fetch it again.")
	}
	return os.Rename(part, dest)
}
func advancedModel(ctx context.Context, state, action string) error {
	dir := filepath.Join(state, "Model Packs")
	target := map[string]string{"download": "td-quality", "download-gemma12": "td-gemma12", "download-fast": "td-fast", "download-inkling": "td-inkling", "download-bonsai": "td-bonsai"}[action]
	if target == "td-gemma12" && isBook() {
		target = "td-quality"
	}
	if action != "preset" && target == "" {
		return errors.New("Unknown model pack command")
	}
	for _, pack := range optionalModels() {
		if action != "preset" && pack.id != target {
			continue
		}
		var files []catalogAsset
		if e := json.Unmarshal(pack.manifest, &files); e != nil || len(files) == 0 || (pack.imageTokens > 0 && len(files) != 2) {
			return errors.New("Invalid bundled model manifest")
		}
		if action == "preset" {
			installed := registerOptionalModel(dir, pack, files)
			if !installed && pack.id == "td-inkling" && !isBook() {
				// A mini which already downloaded the compact pack can keep using it offline.
				if err := json.Unmarshal(inklingPack, &files); err != nil {
					return err
				}
				registerOptionalModel(dir, pack, files)
			}
		} else {
			return downloadOptionalModel(ctx, dir, pack.name, files)
		}
	}
	return nil
}

func registerOptionalModel(dir string, pack optionalModel, files []catalogAsset) bool {
	for _, a := range files {
		if !verifyPackFile(dir, a) {
			return false
		}
	}
	fmt.Printf("\n[%s]\nmodel = %s\n", pack.id, filepath.Join(dir, files[0].Name))
	if pack.imageTokens > 0 {
		fmt.Printf("mmproj = %s\nimage-max-tokens = %d\n", filepath.Join(dir, files[1].Name), pack.imageTokens)
	}
	fmt.Printf("ctx-size = 4096\nbatch-size = %d\nubatch-size = %d\njinja = true\nreasoning = auto\nreasoning-budget = %d\nsleep-idle-seconds = 180\n", pack.batch, pack.batch, pack.thinking)
	if pack.id == "td-inkling" {
		fmt.Println("cache-ram = 0")
	}
	return true
}

func downloadOptionalModel(ctx context.Context, dir, label string, files []catalogAsset) error {
	unlock, e := studioLock(dir, "download", true)
	if e != nil {
		return errors.New("Another model download is already running.")
	}
	defer unlock()
	var total int64
	for _, v := range files {
		total += v.Size
	}
	fmt.Printf("Preparing %s (%.2f GB on a fresh install). Reopen this downloader to resume.\n", label, float64(total)/1e9)
	for _, a := range files {
		fmt.Printf("Verifying or downloading %s…\n", a.Name)
		if e := fetchPackFile(ctx, dir, a); e != nil {
			return e
		}
	}
	fmt.Println("Verified. Quit TD Desk, reopen its launcher, and choose " + label + " in the answer menu.")
	return nil
}
