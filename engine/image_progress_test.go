package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestImageProgressIsPerRequest(t *testing.T) {
	s := studio{}
	id := "325d63bd-e6e0-45f5-8f55-15dfaf085acc"
	for _, phase := range []string{"queued", "unloading", "rendering", ""} {
		if phase == "" {
			s.imageJobs.Delete(id)
		} else {
			s.imageJobs.Store(id, phase)
		}
		for _, key := range []string{id, "another-request"} {
			response := httptest.NewRecorder()
			s.route(response, httptest.NewRequest(http.MethodGet, "/desk/studio/image-progress?id="+key, nil))
			want := phase
			if key != id {
				want = ""
			}
			if strings.TrimSpace(response.Body.String()) != "{\"phase\":\""+want+"\"}" || response.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("unexpected image status for %s: %s", key, response.Body.String())
			}
		}
	}
}

func TestImagePackDiagnosis(t *testing.T) {
	s := studio{models: t.TempDir()}
	for _, item := range imageFiles {
		if !strings.Contains(s.imageUnavailable(), item.Name) {
			t.Fatalf("missing asset not named: %s", item.Name)
		}
	}
	s.imageCLI = filepath.Join(s.models, "renderer")
	if err := os.WriteFile(s.imageCLI, []byte("fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	if s.rendererPresent() {
		t.Fatal("non-executable renderer considered ready")
	}
	if err := os.Chmod(s.imageCLI, 0700); err != nil {
		t.Fatal(err)
	}
	if !s.rendererPresent() || s.imageReady() {
		t.Fatal("renderer and weights must be checked independently")
	}
}
