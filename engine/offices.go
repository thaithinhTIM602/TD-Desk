package main

import (
	"bytes"
	"compress/gzip"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"
)

//go:embed office-checked.json
var officeSeedData []byte
var officeSeed = func() []reference {
	var rows []reference
	if json.Unmarshal(officeSeedData, &rows) != nil {
		panic("invalid bundled government register")
	}
	return rows
}()

type officeSite struct{ country, publisher, page, endpoint string }

var officeSites = map[string]officeSite{
	"office:world": {"", "United Nations Protocol and Liaison Service", unRosterURL, unRosterURL},
	"office:us":    {"UNITED STATES OF AMERICA", "USAGov", "https://www.usa.gov/presidents", ""},
	"office:uk":    {"UNITED KINGDOM", "UK Cabinet Office", "https://www.gov.uk/government/ministers/prime-minister", "https://www.gov.uk/api/content/government/ministers/prime-minister"},
	"office:ca":    {"CANADA", "Office of the Prime Minister of Canada", "https://www.pm.gc.ca/en/about", ""},
	"office:eu":    {"EUROPEAN UNION", "European Union", "https://european-union.europa.eu/institutions-law-budget/leadership/presidents_en", ""},
	"office:vn":    {"VIET NAM", "Government Office of Viet Nam", "https://thutuong.chinhphu.vn/tieu-su.htm", ""},
	"office:jp":    {"JAPAN", "Government of Japan", "https://www.japan.go.jp/directory/index.html", ""},
}
var officeOrder = []string{"office:world", "office:us", "office:uk", "office:ca", "office:eu", "office:vn", "office:jp"}
var officeHeadings = regexp.MustCompile(`(?is)<h[1-4]\b[^>]*>(.*?)</h[1-4]>`)
var usHeadingPara = regexp.MustCompile(`(?is)<h3\b[^>]*>\s*Current (president|vice president)\s*</h3>\s*<p\b[^>]*>(.*?)</p>`)
var usAfterName = regexp.MustCompile(`(?i)\.\s+(?:he|she|they|the|on|learn|read|you)\b`)
var canadianRole = regexp.MustCompile(`(?i)^(?:the right honourable |the honourable )?(.+?),\s*Prime Minister of Canada$`)
var euRole = regexp.MustCompile(`^(European Council|European Commission|European Parliament) President\s*[–—-]\s*(.+)$`)
var jpRole = regexp.MustCompile(`(?is)<a\b[^>]*href\s*=\s*["']https://japan\.kantei\.go\.jp/[^"']+["'][^>]*>\s*<span[^>]*>\s*Profile of Prime Minister\s+([^<]+)<`)
var vnRole = regexp.MustCompile(`(?is)<div\b[^>]*class=["']label["'][^>]*>\s*Họ và tên\s*</div>\s*<div\b[^>]*class=["']value["'][^>]*>([^<>]+)</div>`)
var vnPage = regexp.MustCompile(`(?is)<title[^>]*>\s*Thủ tướng Chính phủ[^<>]*Việt Nam\s*</title>`)
var ukPrefix = regexp.MustCompile(`(?i)^(?:the )?(?:right honourable|rt hon|honourable)\s+`)

func verifiedPerson(s string) bool {
	chars := []rune(s)
	if len(chars) < 3 || len(chars) > 105 || !strings.Contains(s, " ") {
		return false
	}
	for _, c := range chars {
		if !unicode.IsLetter(c) && !unicode.IsMark(c) && !strings.ContainsRune(" -’'.,()", c) {
			return false
		}
	}
	return true
}
func parseNationalOffice(id string, raw []byte, now time.Time) ([]reference, error) {
	site, ok := officeSites[id]
	if !ok || id == "office:world" {
		return nil, errors.New("unrecognized authority")
	}
	slots := map[string]officeEntry{}
	ambiguous := false
	add := func(key, value, title string) {
		name := strings.Join(strings.Fields(value), " ")
		if prior, ok := slots[key]; ok && prior.Name != name {
			ambiguous = true
			return
		}
		if verifiedPerson(name) {
			slots[key] = officeEntry{Name: name, Title: title}
		}
	}
	expected := 1
	text := string(raw)
	switch id {
	case "office:us":
		expected = 2
		for _, m := range usHeadingPara.FindAllStringSubmatch(text, -1) {
			role := strings.ToLower(m[1])
			para := plainOfficial(m[2])
			subject := "current " + role + " of the united states is "
			i := strings.Index(strings.ToLower(para), subject)
			if i < 0 {
				continue
			}
			name := para[i+len(subject):]
			if tail := usAfterName.FindStringIndex(name); tail != nil {
				name = name[:tail[0]]
			}
			name = strings.TrimSuffix(strings.TrimSpace(name), ".")
			if role == "president" {
				add("state", name, "President of the United States")
			} else {
				add("vice", name, "Vice President of the United States")
			}
		}
	case "office:uk":
		var page struct {
			Title string
			Links struct {
				Appointments []struct {
					Details struct {
						Current bool
						End     *string `json:"ended_on"`
						Start   string  `json:"started_on"`
					}
					Links struct{ Person []struct{ Title string } }
				} `json:"role_appointments"`
			}
		}
		if json.Unmarshal(raw, &page) != nil || page.Title != "Prime Minister" {
			return nil, errors.New("unexpected UK role")
		}
		for _, a := range page.Links.Appointments {
			if !a.Details.Current || a.Details.End != nil || len(a.Links.Person) != 1 {
				continue
			}
			d, e := time.Parse(time.RFC3339, a.Details.Start)
			if e != nil || d.After(now) {
				continue
			}
			n := ukPrefix.ReplaceAllString(a.Links.Person[0].Title, "")
			add("government", strings.TrimSuffix(n, " MP"), "Prime Minister of the United Kingdom")
		}
	case "office:ca":
		for _, h := range officeHeadings.FindAllStringSubmatch(text, -1) {
			if m := canadianRole.FindStringSubmatch(plainOfficial(h[1])); m != nil {
				add("government", m[1], "Prime Minister of Canada")
			}
		}
	case "office:eu":
		expected = 3
		for _, h := range officeHeadings.FindAllStringSubmatch(text, -1) {
			if m := euRole.FindStringSubmatch(plainOfficial(h[1])); m != nil {
				key := strings.ToLower(strings.TrimPrefix(m[1], "European "))
				add(key, m[2], "President of the "+m[1])
			}
		}
	case "office:jp":
		for _, m := range jpRole.FindAllStringSubmatch(text, -1) {
			add("government", plainOfficial(m[1]), "Prime Minister of Japan")
		}
	case "office:vn":
		if vnPage.MatchString(text) {
			for _, m := range vnRole.FindAllStringSubmatch(text, -1) {
				add("government", plainOfficial(m[1]), "Prime Minister of Viet Nam")
			}
		}
	}
	if len(slots) != expected || ambiguous {
		return nil, errors.New("current office listing could not be verified")
	}
	stamp := now.UTC().Format(time.RFC3339)
	row := reference{Title: site.country + " · current office listing", Text: "The responsible public authority explicitly names the current holder of each listed office.", Source: site.publisher, URL: site.page, Date: stamp[:10], Group: id, Details: &referenceDetails{Kind: "office register", Retrieved: stamp, Office: &officeRecord{Country: site.country, Slots: slots}}}
	return []reference{row}, nil
}
func fetchOffices(ctx context.Context, id string) ([]reference, error) {
	site, ok := officeSites[id]
	if !ok {
		return nil, errors.New("unrecognized office register")
	}
	endpoint := site.endpoint
	if endpoint == "" {
		endpoint = site.page
	}
	raw, err := publicData(ctx, endpoint)
	if err != nil && id == "office:vn" && (err.Error() == "HTTP 503" || err.Error() == "HTTP 502") {
		timer := time.NewTimer(1200 * time.Millisecond)
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-timer.C:
		}
		raw, err = publicData(ctx, endpoint)
	}
	if err != nil {
		return nil, err
	}
	if id == "office:world" {
		return parseUNInWorker(ctx, raw)
	}
	// Some government servers deliver a compressed response without declaring its encoding.
	if bytes.HasPrefix(raw, []byte{0x1f, 0x8b}) {
		archive, e := gzip.NewReader(bytes.NewReader(raw))
		if e != nil {
			return nil, e
		}
		raw, e = io.ReadAll(io.LimitReader(archive, (3<<20)+1))
		archive.Close()
		if e != nil || len(raw) > 3<<20 {
			return nil, errors.New("invalid compressed office listing")
		}
	}
	return parseNationalOffice(id, raw, time.Now())
}
func officeRows(cache sourceCache, country string) []reference {
	out := []reference{}
	used := map[string]bool{}
	for _, set := range [][]reference{cache.Items, officeSeed} {
		for _, r := range set {
			if !strings.HasPrefix(r.Group, "office:") || r.Details == nil || r.Details.Office == nil {
				continue
			}
			if !strings.EqualFold(country, r.Details.Office.Country) {
				continue
			}
			key := r.Group + "|" + r.Date + "|" + r.Details.Retrieved
			if used[key] {
				continue
			}
			used[key] = true
			out = append(out, r)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Date > out[j].Date })
	return out
}
