package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestRefreshBatteryThreshold(t *testing.T) {
	for report, want := range map[string]bool{
		"Now drawing from 'AC Power'": true,
		"Now drawing from 'Battery Power'\n -InternalBattery-0\t49%; discharging": false,
		"Now drawing from 'Battery Power'\n -InternalBattery-0\t50%; discharging": true,
		"Now drawing from 'Battery Power'\n -InternalBattery-0\t100%; discharging": true,
		"Now drawing from 'Battery Power'\n -InternalBattery-0\t101%; discharging": false,
		"": false,
	} {
		if refreshPowerOK(report) != want { t.Errorf("incorrect power decision for %q", report) }
	}
}

func TestFeedTimeout(t *testing.T) {
	for _, afterHeaders := range []bool{false, true} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if afterHeaders { w.WriteHeader(200); w.(http.Flusher).Flush() }
			<-r.Context().Done()
		}))
		client := *fetchClient
		client.Timeout = 100*time.Millisecond
		saved := fetchClient
		fetchClient = &client
		result := checkPublicSource(context.Background(), "test", server.URL, feedValidator{}, nil)
		fetchClient = saved
		server.Close()
		if !errors.Is(result.err, context.DeadlineExceeded) { t.Fatalf("afterHeaders=%v: %v", afterHeaders, result.err) }
	}
}

func TestReleaseChatBeforeRender(t *testing.T) {
	for _, mode := range []string{"success", "rejected", "unknown"} {
		var states []string
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/models":
				state := "loaded"
				if mode=="unknown" { state="invalid" }
				if len(states)>1 { state="unloaded" }
				states=append(states,state)
				w.Write([]byte(`{"data":[{"id":"td-desk","status":{"value":"`+state+`"}}]}`))
			case "/models/unload":
				states=append(states,"requested")
				if mode=="rejected" { w.Write([]byte(`{"success":false}`)); return }
				w.Write([]byte(`{"success":true}`))
			default: t.Errorf("unexpected path %s",r.URL.Path)
			}
		}))
		s:=studio{router:server.URL}
		err:=s.releaseChat(context.Background())
		server.Close()
		if (err==nil)!=(mode=="success") { t.Fatalf("%s: %v",mode,err) }
		if mode=="success" && strings.Join(states,",")!="loaded,requested,unloaded" { t.Fatalf("states: %v",states) }
	}
}

func TestDraftPromptSet(t *testing.T) {
	seen := map[string]bool{}
	for _, probe := range draftingProbes {
		if seen[probe.prompt] { t.Fatal("duplicate drafting prompt") }
		seen[probe.prompt]=true
	}
	if len(seen)!=10 || len(studyProbes)!=5 { t.Fatal("unexpected prompt count") }
}

func TestDailyRefreshAfterLowBattery(t *testing.T) {
	dir := t.TempDir()
	ctx := context.Background()
	now := time.Date(2026, 12, 4, 12, 0, 0, 0, time.Local)
	eligible := false
	power := func(context.Context) bool { return eligible }
	wifi := func() bool { return true }
	unlock, _, err := claimDailyCheck(ctx, dir, false, now, power, wifi)
	if unlock != nil || err != nil { t.Fatal("low-battery check consumed the day",err) }
	eligible = true
	unlock, _, err = claimDailyCheck(ctx, dir, false, now, power, wifi)
	if unlock == nil || err != nil { t.Fatal("eligible retry blocked",err) }
	unlock()
	unlock, _, err = claimDailyCheck(ctx, dir, false, now, power, wifi)
	if unlock != nil || err != nil { t.Fatal("duplicate automatic check",err) }
	eligible = false
	unlock, _, err = claimDailyCheck(ctx, dir, true, now, power, wifi)
	if unlock == nil || err != nil { t.Fatal("manual refresh blocked",err) }
	unlock()
}

func TestImageRendererDeadline(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 75*time.Millisecond)
	defer cancel()
	err := runLocal(ctx, "/bin/sleep", []string{"30"})
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("expected renderer deadline, got %v", err)
	}
}

func TestImageSetupWhenWeightsAreMissing(t *testing.T) {
	s := studio{models: t.TempDir()}
	req := httptest.NewRequest(http.MethodPost, "/desk/studio/image", strings.NewReader(`{"prompt":"fixture","shape":"square"}`))
	response := httptest.NewRecorder()
	s.picture(response, req)
	if response.Code != http.StatusConflict || !strings.Contains(response.Body.String(), "Download Image Model.command") {
		t.Fatalf("unexpected missing-pack response %d %q", response.Code, response.Body.String())
	}
}
