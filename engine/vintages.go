package main

import (
	"context"
	_ "embed"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

//go:embed vintage-base.json
var vintageBase []byte

type observation struct {
	Date  string  `json:"date"`
	Value float64 `json:"value"`
}
type vintage struct {
	Series string        `json:"series"`
	AsOf   string        `json:"asOf"`
	Points []observation `json:"points"`
	URL    string        `json:"url"`
}
type archiveCache struct {
	Items   []vintage `json:"items"`
	Checked string    `json:"checked"`
	Warning string    `json:"warning"`
}

func archives(dir string) archiveCache {
	var c archiveCache
	if readJSON(filepath.Join(dir, "economic-vintages.json"), &c) != nil {
		json.Unmarshal(vintageBase, &c.Items)
	}
	return c
}
func getVintage(ctx context.Context, series, date string) (vintage, error) {
	var out vintage
	if series != "UNRATE" && series != "PAYEMS" {
		return out, errors.New("Unsupported series")
	}
	d, e := time.Parse("2006-01-02", date)
	if e != nil || d.After(time.Now().UTC()) {
		return out, errors.New("Choose a past date or today")
	}
	q := url.Values{"id": {series}, "vintage_date": {date}}
	// Retain history suitable for comparing an old decision with later revisions.
	q.Set("cosd", "1990-01-01")
	address := "https://alfred.stlouisfed.org/graph/alfredgraph.csv?" + q.Encode()
	b, e := publicData(ctx, address)
	if e != nil {
		return out, e
	}
	rows, e := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(b), "\uFEFF"))).ReadAll()
	if e != nil || len(rows) < 2 || len(rows[0]) != 2 || rows[0][1] != series+"_"+strings.ReplaceAll(date, "-", "") {
		return out, errors.New("The archive did not confirm the requested release date")
	}
	out = vintage{Series: series, AsOf: date, URL: address}
	for _, row := range rows[1:] {
		if len(row) != 2 || row[0] > date {
			continue
		}
		if _, e := time.Parse("2006-01-02", row[0]); e != nil {
			continue
		}
		v, e := strconv.ParseFloat(row[1], 64)
		if e == nil && !math.IsNaN(v) && !math.IsInf(v, 0) {
			out.Points = append(out.Points, observation{row[0], v})
		}
	}
	if len(out.Points) == 0 {
		return out, errors.New("No observations were available as of that date")
	}
	return out, nil
}
func updateVintage(c *archiveCache, v vintage) {
	for i, o := range c.Items {
		if o.Series == v.Series && o.AsOf == v.AsOf {
			c.Items[i] = v
			return
		}
	}
	c.Items = append(c.Items, v)
}
func refreshVintages(ctx context.Context, dir string, manual bool) {
	p := prefsAt(dir)
	if !manual && (!p.Auto || (!p.Ethernet && !activeWifi())) {
		return
	}
	u, e := studioLock(dir, "vintage", true)
	if e != nil {
		return
	}
	defer u()
	c := archives(dir)
	now := time.Now().UTC()
	t, _ := time.Parse(time.RFC3339, c.Checked)
	if !manual && now.Sub(t) < 12*time.Hour {
		return
	}
	date := now.Format("2006-01-02")
	var msgs []string
	for _, series := range []string{"UNRATE", "PAYEMS"} {
		v, e := getVintage(ctx, series, date)
		if e != nil {
			msgs = append(msgs, series+" unavailable")
			continue
		}
		updateVintage(&c, v)
	}
	if ctx.Err() != nil {
		return
	}
	c.Checked = now.Format(time.RFC3339)
	c.Warning = strings.Join(msgs, ", ")
	_ = atomicValue(dir, "economic-vintages.json", c)
}
func (s *studio) vintageAPI(w http.ResponseWriter, r *http.Request) {
	if r.Method == "GET" {
		jsonOut(w, archives(s.state))
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Use POST.", 405)
		return
	}
	v, e := getVintage(r.Context(), r.URL.Query().Get("series"), r.URL.Query().Get("date"))
	if e != nil {
		http.Error(w, fmt.Sprintf("Kept saved copies. %v", e), 422)
		return
	}
	unlock, e := studioLock(s.state, "vintage", false)
	if e != nil {
		http.Error(w, e.Error(), 500)
		return
	}
	defer unlock()
	c := archives(s.state)
	updateVintage(&c, v)
	sort.Slice(c.Items, func(i, j int) bool { return c.Items[i].AsOf < c.Items[j].AsOf })
	if e = atomicValue(s.state, "economic-vintages.json", c); e != nil {
		http.Error(w, e.Error(), 500)
		return
	}
	jsonOut(w, c)
}
