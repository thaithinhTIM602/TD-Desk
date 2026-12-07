package main

import (
	"strings"
	"testing"
)

func TestGPUReport(t *testing.T) {
	for raw, want := range map[string]string{"": "unconfirmed", "offloaded 0/33 layers to GPU": "warning", "offloaded 7/33 layers to GPU": "7/33", "offloaded 0/33 layers to GPU\noffloaded 33/33 layers to GPU": "33/33", "offloaded 4/0 layers to GPU": "unconfirmed"} {
		if !strings.Contains(gpuReport([]byte(raw)), want) {
			t.Fatal(raw)
		}
	}
}
