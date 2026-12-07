package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"time"
)

const beaFeed = "https://apps.bea.gov/rss/rss.xml"

func fetchGDP(ctx context.Context) ([]reference, error) {
	b, err := publicData(ctx, beaFeed)
	if err != nil {
		return nil, err
	}
	return parseGDP(b)
}

var nationalGDP = regexp.MustCompile(`(?i)^real gross domestic product \(gdp\) (increased|decreased|grew|fell) at an annual rate of ([0-9]+(?:\.[0-9]+)?) percent in the (first|second|third|fourth) quarter of (20[0-9]{2})`)
var quarterName = map[string]string{"first": "Q1", "second": "Q2", "third": "Q3", "fourth": "Q4"}

func parseGDP(b []byte) ([]reference, error) {
	var feed struct {
		Items []struct {
			Name  string `xml:"name,attr"`
			Title string `xml:"title"`
			Body  string `xml:"description"`
			Date  string `xml:"pubDate"`
			Link  string `xml:"link"`
		} `xml:"channel>item"`
	}
	if err := feedDecoder(b).Decode(&feed); err != nil {
		return nil, err
	}
	var result reference
	for _, r := range feed.Items {
		if r.Name != "GDP" {
			continue
		}
		u, err := url.Parse(strings.TrimSpace(r.Link))
		if err != nil || u.Scheme != "https" || u.User != nil || u.Host != "www.bea.gov" && u.Host != "bea.gov" {
			continue
		}
		published, ok := publicationTime(r.Date)
		if !ok || published.After(time.Now().UTC()) {
			continue
		}
		text := plainOfficial(r.Body)
		m := nationalGDP.FindStringSubmatch(text)
		if len(m) == 0 {
			continue
		}
		rate, ok := finiteNumber(m[2])
		if !ok {
			continue
		}
		if m[1] == "decreased" || m[1] == "fell" {
			rate = -rate
		}
		stage := ""
		for _, s := range []string{"advance estimate", "second estimate", "third estimate"} {
			if strings.Contains(strings.ToLower(r.Title+" "+text), s) {
				stage = s
				break
			}
		}
		period := m[4] + " " + quarterName[strings.ToLower(m[3])]
		row := indicator("real-gdp", "econ:gdp", plainOfficial(r.Title), clipText(text, 720), "U.S. Bureau of Economic Analysis", u.String(), period, map[string]float64{"annualized": rate})
		row.Date = published.UTC().Format(time.DateOnly)
		row.Details.Published = published.UTC().Format(time.RFC3339)
		row.Details.Stage = stage
		if result.Details == nil || result.Details.Published < row.Details.Published {
			result = row
		}
	}
	if result.Details == nil {
		return nil, errors.New("no confirmed national real GDP release in the BEA feed")
	}
	return []reference{result}, nil
}

const registerGroup = "policy:register"
const registerName = "Federal Register · U.S. financial and trade rules"

func fetchRegister(ctx context.Context) ([]reference, error) {
	q := url.Values{"per_page": {"32"}, "order": {"newest"}, "conditions[type][]": {"RULE", "PRORULE"}, "conditions[agencies][]": {"securities-and-exchange-commission", "federal-reserve-system", "international-trade-administration", "industry-and-security-bureau", "treasury-department"}, "fields[]": {"title", "abstract", "action", "effective_on", "comments_close_on", "publication_date", "html_url", "pdf_url", "type", "document_number", "agencies"}}
	b, err := publicData(ctx, "https://www.federalregister.gov/api/v1/documents.json?"+q.Encode())
	if err != nil {
		return nil, err
	}
	return parseRegister(b)
}
func parseRegister(b []byte) ([]reference, error) {
	var docs struct {
		Results []struct {
			Title, Abstract, Action, Type string
			Effective                     string `json:"effective_on"`
			Close                         string `json:"comments_close_on"`
			Date                          string `json:"publication_date"`
			Number                        string `json:"document_number"`
			PDF                           string `json:"pdf_url"`
			Agencies                      []struct{ Name string }
		}
	}
	if err := json.Unmarshal(b, &docs); err != nil {
		return nil, err
	}
	rows := []reference{}
	for _, doc := range docs.Results {
		title := clipText(plainOfficial(doc.Title), 280)
		if title == "" || !validDay(doc.Date) || doc.Number == "" {
			continue
		}
		// The published PDF is the official edition. Pin the citation to this document.
		u, err := url.Parse(doc.PDF)
		if err != nil || u.User != nil || u.Scheme != "https" || u.Host != "www.govinfo.gov" || u.Path != "/content/pkg/FR-"+doc.Date+"/pdf/"+doc.Number+".pdf" {
			continue
		}
		d := &referenceDetails{Kind: "regulatory publication", Stage: doc.Type}
		switch doc.Type {
		case "Proposed Rule", "Rule":
		default:
			continue
		}
		body := "Published " + doc.Date + " as a " + strings.ToLower(doc.Type) + "."
		if action := plainOfficial(doc.Action); action != "" {
			body += " Agency action: " + clipText(action, 150) + "."
		}
		if doc.Type == "Proposed Rule" {
			body += " This document proposes action."
		}
		if _, err = time.Parse(time.DateOnly, doc.Effective); err == nil {
			d.Effective = doc.Effective
			body += " Listed effective date: " + doc.Effective + "."
		}
		if _, err = time.Parse(time.DateOnly, doc.Close); err == nil {
			d.CommentsClose = doc.Close
			body += " Listed comment deadline: " + doc.Close + "."
		}
		if doc.Effective == "" && doc.Type == "Rule" {
			body += " Consult the published text for effective dates and exceptions."
		}
		body += " " + clipText(plainOfficial(doc.Abstract), 560)
		publisher := "Federal Register"
		if len(doc.Agencies) > 0 {
			publisher += " · " + clipText(plainOfficial(doc.Agencies[len(doc.Agencies)-1].Name), 100)
		}
		rows = append(rows, reference{title, strings.TrimSpace(body), publisher, u.String(), doc.Date, registerGroup, d})
	}
	if len(rows) == 0 {
		return nil, errors.New("no matching dated official regulatory documents")
	}
	return rows, nil
}

func publicationKey(r reference) string {
	if r.Details != nil && r.Details.Published != "" {
		return r.Details.Published
	}
	return r.Date
}
func mergeNewsArchive(fresh, saved []reference, now time.Time) []reference {
	// Keep the most recent publisher batch, and older reports up to thirty days.
	byLink := map[string]reference{}
	for _, old := range saved {
		byLink[sourceIdentity(old)] = old
	}
	rows := combineReadings(fresh)
	for i := range rows {
		row := &rows[i]
		if row.Details == nil {
			continue
		}
		d := *row.Details
		row.Details = &d
		d.FirstSeen = d.Retrieved
		if old, ok := byLink[sourceIdentity(*row)]; ok && old.Details != nil &&
			old.Title == row.Title && old.Text == row.Text && old.Date == row.Date &&
			old.Details.Published == d.Published && old.Details.Stage == d.Stage &&
			old.Details.Effective == d.Effective && old.Details.CommentsClose == d.CommentsClose && firstEvidence(old) != "" {
			d.FirstSeen = firstEvidence(old)
		}
	}
	seen := map[string]bool{}
	for _, r := range rows {
		seen[sourceIdentity(r)] = true
	}
	cutoff := now.AddDate(0, 0, -30).Format(time.DateOnly)
	for _, r := range saved {
		key := sourceIdentity(r)
		if r.Date >= cutoff && !seen[key] {
			rows = append(rows, r)
			seen[key] = true
		}
	}
	sort.SliceStable(rows, func(i, j int) bool { return publicationKey(rows[i]) > publicationKey(rows[j]) })
	if len(rows) > 64 {
		rows = rows[:64]
	}
	return rows
}

// Packaged observations carry the publisher data and real capture times from this release.
// Loading them does not count as a successful network refresh on this Mac.
type evidenceSeed struct {
	Items   []reference `json:"items"`
	History []reference `json:"history"`
}

var verifiedSeed = func() evidenceSeed {
	var seed evidenceSeed
	if err := json.Unmarshal(economicSnapshot, &seed); err != nil {
		panic("invalid economic evidence snapshot")
	}
	return seed
}()

func currentAndHistory(c sourceCache, p preferences) ([]reference, []reference) {
	all := make([]reference, 0, len(verifiedSeed.Items)+len(verifiedSeed.History)+len(c.Items)+len(c.History))
	all = append(all, verifiedSeed.Items...)
	all = append(all, verifiedSeed.History...)
	all = append(all, c.History...)
	var other []reference
	for _, row := range visibleItems(c, p) {
		if strings.HasPrefix(row.Group, "office:") {
			continue
		}
		if row.Details != nil && row.Details.Metric != "" {
			all = append(all, row)
		} else {
			other = append(other, row)
		}
	}
	current, prior := arrangeSeries(all)
	return append(other, current...), prior
}
func readingsWithSnapshot(c sourceCache, p preferences) []reference {
	rows, _ := currentAndHistory(c, p)
	return rows
}
