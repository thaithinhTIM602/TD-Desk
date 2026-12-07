package main

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestModelTransferPreservesPartial(t *testing.T) {
	const asset = "GGUF-fixture!"
	for _, tc := range []struct {
		name   string
		status int
		kind   string
		crange string
		body   string
	}{
		{"wrong range", 206, "application/octet-stream", "bytes 4-9/13", "fixture!"},
		{"wrong total", 206, "application/octet-stream", "bytes 5-12/20", "fixture!"},
		{"trailing garbage", 206, "application/octet-stream", "bytes 5-12/13 extra", "fixture!"},
		{"ignored range, short", 200, "application/octet-stream", "", "bad"},
		{"HTML, correct length", 200, "text/html", "", "<html>failure"},
		{"HTML in binary type", 200, "application/octet-stream", "", "<html>failure"},
		{"valid resume", 206, "application/octet-stream", "bytes 5-12/13", "fixture!"},
		{"valid full restart", 200, "application/octet-stream", "", asset},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			part := filepath.Join(dir, "test.gguf.partial")
			if err := os.WriteFile(part, []byte(asset[:5]), 0600); err != nil {
				t.Fatal(err)
			}
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Range") != "bytes=5-" {
					t.Errorf("unexpected request range %q", r.Header.Get("Range"))
				}
				w.Header().Set("Content-Type", tc.kind)
				if tc.crange != "" {
					w.Header().Set("Content-Range", tc.crange)
				}
				w.WriteHeader(tc.status)
				io.WriteString(w, tc.body)
			}))
			defer srv.Close()
			f := catalogAsset{Name: "test.gguf", Size: int64(len(asset)), SHA: fmt.Sprintf("%x", sha256.Sum256([]byte(asset))), URL: srv.URL}
			err := fetchPackFile(context.Background(), dir, f)
			if tc.name == "valid resume" || tc.name == "valid full restart" {
				if err != nil || !verifyPackFile(dir, f) {
					t.Fatalf("verified download missing: %v", err)
				}
				return
			}
			got, readErr := os.ReadFile(part)
			if err == nil || readErr != nil || string(got) != asset[:5] || existsFile(filepath.Join(dir, f.Name)) {
				t.Fatalf("partial changed or invalid response accepted: %q, %v", got, err)
			}
		})
	}
}
