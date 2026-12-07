package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"
)

const marketplaceURL = "https://www.healthcare.gov/glossary/out-of-pocket-maximum-limit/"
const officialCacheFile = "official-readings.json"

var officialStarter = []reference{
	{"Patient co-payments in 24 European countries", "A 2019 WHO Europe report compared patient charges in 24 European countries during the years studied. Fourteen had no annual cap on co-payments, eight had a cap for some charges and two capped all user charges. These observations concern charges paid by patients and do not count national ceilings on hospital prices.", "WHO Regional Office for Europe, p. 84", "https://iris.who.int/bitstream/handle/10665/311654/9789289054058-eng.pdf#page=106", "2019-04-02", "official:who-copay", nil},
	{"U.S. Marketplace out-of-pocket limit, 2026", "For the 2026 plan year, the maximum for covered in-network care under a U.S. Marketplace plan is $10,600 per individual and $21,200 per family. Premiums, noncovered services and out-of-network care are excluded.", "HealthCare.gov", marketplaceURL, "2026 plan year", "official:marketplace:2026", nil},
	{"U.S. Marketplace out-of-pocket limit, 2027", "For the 2027 plan year, the maximum for covered in-network care under a U.S. Marketplace plan is $12,000 per individual and $24,000 per family. Premiums, noncovered services and out-of-network care are excluded.", "HealthCare.gov", marketplaceURL, "2027 plan year", "official:marketplace:2027", nil},
}

func sourceIdentity(r reference) string { return r.Group + "|" + r.URL }
func combineReadings(groups ...[]reference) []reference {
	all := []reference{}
	seen := map[string]bool{}
	for _, group := range groups {
		for _, r := range group {
			key := sourceIdentity(r)
			if !seen[key] {
				seen[key] = true
				all = append(all, r)
			}
		}
	}
	return all
}
func savedOfficial(dir string) []reference {
	var rows []reference
	raw, e := os.ReadFile(filepath.Join(dir, officialCacheFile))
	if e == nil {
		_ = json.Unmarshal(raw, &rows)
	}
	return combineReadings(rows, officialStarter)
}

var sourceTags = regexp.MustCompile("<[^>]+>")
var sourceGap = regexp.MustCompile("(?i)</?(?:p|li|h[1-6]|br|jats:p|jats:title)(?: [^>]*)?/?>")

func plainOfficial(s string) string {
	return strings.Join(strings.Fields(html.UnescapeString(sourceTags.ReplaceAllString(sourceGap.ReplaceAllString(s, " "), ""))), " ")
}

type bankRecord struct {
	Title    string `json:"display_title"`
	Date     string `json:"docdt"`
	URL      string `json:"url"`
	Abstract struct {
		Text string `json:"cdata!"`
	} `json:"abstracts"`
}

func searchBank(ctx context.Context, topic string) ([]reference, error) {
	q := url.Values{"format": {"json"}, "rows": {"10"}, "qterm": {topic}, "fl": {"id,display_title,docdt,abstracts,url"}}
	b, e := publicData(ctx, "https://search.worldbank.org/api/v3/wds?"+q.Encode())
	if e != nil {
		return nil, e
	}
	var result struct {
		Documents map[string]json.RawMessage `json:"documents"`
	}
	if e = json.Unmarshal(b, &result); e != nil {
		return nil, e
	}
	keys := make([]string, 0, len(result.Documents))
	for k := range result.Documents {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var out []reference
	for _, k := range keys {
		var v bankRecord
		if !strings.HasPrefix(k, "D") || json.Unmarshal(result.Documents[k], &v) != nil {
			continue
		}
		u, e := url.Parse(v.URL)
		if e != nil || u.User != nil || u.Host != "documents.worldbank.org" && u.Host != "documents1.worldbank.org" || u.Scheme != "http" && u.Scheme != "https" {
			continue
		}
		u.Scheme = "https"
		txt := plainOfficial(v.Abstract.Text)
		if v.Title == "" || len(txt) < 45 || len(v.Date) < 10 {
			continue
		}
		if _, err := time.Parse("2006-01-02", v.Date[:10]); err != nil {
			continue
		}
		out = append(out, reference{clipText(plainOfficial(v.Title), 220), clipText(txt, 1300), "World Bank Documents & Reports", u.String(), v.Date[:10], "official:bank", nil})
	}
	sort.SliceStable(out, func(i, j int) bool { return relevance(topic, out[i]) > relevance(topic, out[j]) })
	if len(out) > 4 {
		out = out[:4]
	}
	return out, nil
}
func relevance(topic string, r reference) int {
	title := strings.ToLower(r.Title)
	body := strings.ToLower(r.Text)
	score := 0
	for _, t := range strings.Fields(strings.ToLower(topic)) {
		if len(t) > 2 {
			if strings.Contains(title, t) {
				score += 3
			}
			if strings.Contains(body, t) {
				score++
			}
		}
	}
	return score
}

var oecdDOI = regexp.MustCompile("(?i)^10\\.1787/[a-z0-9._-]+$")

func searchOECD(ctx context.Context, topic string) ([]reference, error) {
	q := url.Values{"rows": {"4"}, "query.bibliographic": {topic}, "filter": {"has-abstract:true"}, "select": {"title,DOI,published,abstract"}}
	b, e := publicData(ctx, "https://api.crossref.org/prefixes/10.1787/works?"+q.Encode())
	if e != nil {
		return nil, e
	}
	var doc struct {
		Message struct {
			Items []struct {
				Title         []string
				DOI, Abstract string
				Published     struct {
					Parts [][]int `json:"date-parts"`
				}
			}
		}
	}
	if e = json.Unmarshal(b, &doc); e != nil {
		return nil, e
	}
	var rows []reference
	for _, v := range doc.Message.Items {
		if !oecdDOI.MatchString(v.DOI) || len(v.Title) == 0 || len(v.Published.Parts) == 0 || len(v.Published.Parts[0]) == 0 {
			continue
		}
		year := v.Published.Parts[0][0]
		txt := plainOfficial(v.Abstract)
		if len(txt) < 45 || year < 1800 || year > 2200 {
			continue
		}
		r := reference{clipText(plainOfficial(v.Title[0]), 220), clipText(txt, 1300), "OECD, publisher abstract via Crossref", "https://doi.org/" + v.DOI, fmt.Sprint(year), "official:oecd", nil}
		if relevance(topic, r) > 0 {
			rows = append(rows, r)
		}
	}
	return rows, nil
}

var planFigures = regexp.MustCompile("(?i)\\b(20[0-9]{2}):\\s*(?:No more than|Up to)\\s*\\$\\s*([\\d,]+)\\s*for an individual or\\s*\\$\\s*([\\d,]+)\\s*for a family")

func searchMarketplace(ctx context.Context) ([]reference, error) {
	b, e := publicData(ctx, strings.TrimSuffix(marketplaceURL, "/")+".json")
	if e != nil {
		return nil, e
	}
	var item struct{ Content string }
	if e = json.Unmarshal(b, &item); e != nil {
		return nil, e
	}
	article := plainOfficial(item.Content)
	if !strings.Contains(strings.ToLower(article), "in-network") || !strings.Contains(strings.ToLower(article), "premiums") {
		return nil, errors.New("definition changed")
	}
	var rows []reference
	for _, m := range planFigures.FindAllStringSubmatch(article, 8) {
		yr := m[1]
		rows = append(rows, reference{"U.S. Marketplace out-of-pocket limit, " + yr, "For the " + yr + " plan year, the individual limit is $" + m[2] + " and the family limit is $" + m[3] + " for covered in-network care. Premiums, noncovered services and out-of-network care are excluded.", "HealthCare.gov", marketplaceURL, yr + " plan year", "official:marketplace:" + yr, nil})
	}
	if len(rows) == 0 {
		return nil, errors.New("could not verify plan-year figures")
	}
	return rows, nil
}

type liveReadings struct {
	Items       []reference `json:"items"`
	Checked     []string    `json:"checked"`
	Unavailable []string    `json:"unavailable"`
	Saved       bool        `json:"saved"`
}

func runOfficial(ctx context.Context, topic string) liveReadings {
	type result struct {
		source string
		rows   []reference
		err    error
	}
	sources := map[string]func(context.Context, string) ([]reference, error){"World Bank": searchBank, "OECD": searchOECD}
	if regexp.MustCompile("(?i)out.of.pocket|marketplace|medical bill|patient (co.?payment|cost)|health insurance").MatchString(topic) {
		sources["HealthCare.gov"] = func(ctx context.Context, _ string) ([]reference, error) { return searchMarketplace(ctx) }
	}
	ch := make(chan result, len(sources))
	for name, read := range sources {
		go func(n string, f func(context.Context, string) ([]reference, error)) {
			rows, e := f(ctx, topic)
			ch <- result{n, rows, e}
		}(name, read)
	}
	out := liveReadings{Items: []reference{}, Checked: []string{}, Unavailable: []string{}}
	for range sources {
		v := <-ch
		if v.err != nil {
			out.Unavailable = append(out.Unavailable, v.source)
			continue
		}
		out.Checked = append(out.Checked, v.source)
		out.Items = append(out.Items, v.rows...)
	}
	sort.Strings(out.Checked)
	sort.Strings(out.Unavailable)
	sort.SliceStable(out.Items, func(i, j int) bool {
		a, b := out.Items[i], out.Items[j]
		aa, bb := relevance(topic, a), relevance(topic, b)
		if strings.HasPrefix(a.Group, "official:marketplace:") {
			aa += 100
		}
		if strings.HasPrefix(b.Group, "official:marketplace:") {
			bb += 100
		}
		if aa != bb {
			return aa > bb
		}
		return a.Title < b.Title
	})
	return out
}
func (s *studio) officialSearch(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Topic     string
		Temporary bool
	}
	if e := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); e != nil {
		http.Error(w, "Invalid search terms.", 400)
		return
	}
	req.Topic = strings.TrimSpace(req.Topic)
	if len([]rune(req.Topic)) < 2 || len([]rune(req.Topic)) > 140 || strings.IndexFunc(req.Topic, unicode.IsControl) >= 0 {
		http.Error(w, "Enter a short public topic (2 to 140 characters).", 400)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 13*time.Second)
	defer cancel()
	out := runOfficial(ctx, req.Topic)
	if r.Context().Err() != nil {
		return
	}
	if !req.Temporary && len(out.Items) > 0 {
		unlock, e := studioLock(s.state, "official-readings", false)
		if e != nil {
			http.Error(w, "Couldn’t save these sources on this Mac.", 500)
			return
		}
		defer unlock()
		rows := combineReadings(out.Items, savedOfficial(s.state))
		if len(rows) > 160 {
			rows = rows[:160]
		}
		if e = atomicValue(s.state, officialCacheFile, rows); e != nil {
			http.Error(w, "Couldn’t save these sources on this Mac.", 500)
			return
		}
		out.Saved = true
	}
	jsonOut(w, out)
}
