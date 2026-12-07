// Parse the UN Protocol and Liaison Service roster. Each country has the same
// four labelled columns. Never infer one office from the name in another column.
package main

import (
	pdf "./rosterpdf"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"regexp"
	"runtime/debug"
	"sort"
	"strings"
	"time"
	"unicode"
)

const unRosterURL = "https://www.un.org/dgacm/sites/www.un.org.dgacm/files/Documents_Protocol/hspmfmlist.pdf"

type officeEntry struct {
	Name   string `json:"name,omitempty"`
	Title  string `json:"title,omitempty"`
	Notice string `json:"notice,omitempty"`
	SameAs string `json:"sameAs,omitempty"`
}
type officeRecord struct {
	Country string                 `json:"country"`
	Slots   map[string]officeEntry `json:"slots"`
}

var unReportDay = regexp.MustCompile(`(?i)^Date:\s*(\d{2}/\d{2}/\d{4})$`)
var salutation = regexp.MustCompile(`(?i)^(?:(?:his|her|their) (?:excellency|majesty|highness|royal highness)|son excellence|su excelencia|su alteza(?: real| serenisima)?|excelent[ií]sim[oa] (?:señor(?:a)?|senhor(?:a)?))\s+`)
var withinSalutation = regexp.MustCompile(`(?i)\b(?:his|her|their) (?:excellency|majesty|highness|royal highness)\b|\b(?:son excellence|su excelencia|excelent[ií]sim[oa] (?:señor(?:a)?|senhor(?:a)?))\b`)
var emptyOffice = regexp.MustCompile(`(?i)^(?:n/?a|tba|to be (?:advised|communicated|confirmed)|vacant|vacancy|not available|not applicable|\W*)$`)
var noPrime = regexp.MustCompile(`(?i)^no (?:separate )?prime minister(?:[\s.].*)?$`)
var rosterTrim = func(r rune) rune {
	if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
		return -1
	}
	return r
}

type officeLine struct {
	y    float64
	cols [4]string
}

func officeLines(page pdf.Page) []officeLine {
	box := page.V.Key("MediaBox")
	if box.IsNull() {
		box = page.V.Key("Parent").Key("MediaBox")
	}
	width := box.Index(2).Float64() - box.Index(0).Float64()
	if width < 650 || width > 750 {
		return nil
	}
	byY := make(map[int][]pdf.Text)
	for _, v := range page.Content().Text {
		v.S = strings.Map(rosterTrim, v.S)
		if v.S == "" {
			continue
		}
		h := int(math.Round(v.Y * 2))
		byY[h] = append(byY[h], v)
	}
	keys := make([]int, 0, len(byY))
	for k := range byY {
		keys = append(keys, k)
	}
	sort.Sort(sort.Reverse(sort.IntSlice(keys)))
	lines := make([]officeLine, 0, len(keys))
	for _, k := range keys {
		glyphs := byY[k] // PDF drawing order preserves accented characters from separate font runs.
		var words [4]strings.Builder
		for _, g := range glyphs {
			x := g.X / width
			c := 0
			switch {
			case x >= .712:
				c = 3
			case x >= .499:
				c = 2
			case x >= .284:
				c = 1
			}
			words[c].WriteString(g.S)
		}
		line := officeLine{y: float64(k) / 2}
		for i := range words {
			line.cols[i] = strings.Join(strings.Fields(words[i].String()), " ")
		}
		lines = append(lines, line)
	}
	return lines
}
func collectOffice(lines []officeLine, c int) string {
	parts := []string{}
	for _, l := range lines {
		if s := l.cols[c]; s != "" {
			parts = append(parts, s)
		}
	}
	return strings.Join(parts, " ")
}
func parseRosterBlock(lines []officeLine) (*officeRecord, error) {
	full, appointment := -1, -1
	for i, line := range lines {
		switch line.cols[0] {
		case "Full Title":
			full = i
		case "Date of Appointment":
			appointment = i
		}
	}
	if full < 1 || appointment <= full {
		return nil, errors.New("incomplete protocol table")
	}
	c := collectOffice(lines[:full], 0)
	if c == "" || !strings.ContainsFunc(c, unicode.IsLetter) || strings.ContainsRune(c, unicode.ReplacementChar) || len([]rune(c)) > 110 || strings.ToUpper(c) != c {
		return nil, fmt.Errorf("unrecognized country cell %q", c)
	}
	profile := &officeRecord{Country: c, Slots: map[string]officeEntry{}}
	for i, role := range []string{"state", "government", "foreign"} {
		name := collectOffice(lines[:full], i+1)
		title := collectOffice(lines[full:appointment], i+1)
		switch strings.ToLower(strings.TrimSpace(name)) {
		case "same as head of state":
			profile.Slots[role] = officeEntry{SameAs: "state", Title: title}
			continue
		case "same as pm", "same as prime minister", "same as head of government":
			profile.Slots[role] = officeEntry{SameAs: "government", Title: title}
			continue
		}
		if noPrime.MatchString(name) {
			profile.Slots[role] = officeEntry{Notice: "No Prime Minister"}
			continue
		}
		if len(withinSalutation.FindAllStringIndex(name, -1)) > 1 {
			profile.Slots[role] = officeEntry{Notice: "This field lists multiple officials."}
			continue
		}
		name = strings.TrimSpace(salutation.ReplaceAllString(name, ""))
		if strings.ContainsRune(name, unicode.ReplacementChar) {
			return nil, errors.New("unreadable name in protocol register")
		}
		if emptyOffice.MatchString(name) || !strings.ContainsFunc(name, unicode.IsLetter) || len([]rune(name)) > 200 {
			continue
		}
		if len([]rune(title)) > 380 {
			return nil, errors.New("unrecognized office title")
		}
		profile.Slots[role] = officeEntry{Name: name, Title: title}
	}
	return profile, nil
}
func decodeUNRoster(raw []byte, now time.Time) (rows []reference, err error) {
	defer func() {
		if v := recover(); v != nil {
			rows = nil
			err = errors.New("unreadable UN protocol PDF")
		}
	}()
	if len(raw) < 4096 || len(raw) > 3<<20 || !bytes.HasPrefix(raw, []byte("%PDF-")) {
		return nil, errors.New("invalid UN protocol document")
	}
	doc, e := pdf.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if e != nil {
		return nil, e
	}
	pages := doc.NumPage()
	if pages < 10 || pages > 110 {
		return nil, errors.New("unexpected protocol page count")
	}
	date := ""
	seen := map[string]bool{}
	startPage := 0
	var block []officeLine
	finish := func() error {
		if startPage == 0 {
			return nil
		}
		profile, e := parseRosterBlock(block)
		if e != nil {
			return fmt.Errorf("protocol page %d: %w", startPage, e)
		}
		if seen[profile.Country] {
			return fmt.Errorf("duplicate protocol country %s", profile.Country)
		}
		seen[profile.Country] = true
		rows = append(rows, reference{Title: profile.Country + " · leadership register", Text: "United Nations Protocol and Liaison Service country entry published " + date + ".", Source: "United Nations Protocol and Liaison Service", URL: fmt.Sprintf("%s#page=%d", unRosterURL, startPage), Date: date, Group: "office:world", Details: &referenceDetails{Kind: "office register", Published: date, Office: profile}})
		return nil
	}
	for p := 1; p <= pages; p++ {
		lines := officeLines(doc.Page(p))
		if len(lines) == 0 {
			return nil, errors.New("unexpected protocol page layout")
		}
		for _, l := range lines {
			if p == 1 && date == "" {
				if m := unReportDay.FindStringSubmatch(l.cols[0]); m != nil {
					d, e := time.Parse("02/01/2006", m[1])
					if e != nil || d.After(now.UTC()) || d.Year() < 2000 {
						return nil, errors.New("invalid protocol publication date")
					}
					date = d.Format(time.DateOnly)
				}
			}
			if l.cols[0] == "COUNTRY" {
				if date == "" || l.cols[1] != "HEAD OF STATE" || l.cols[2] != "HEAD OF GOVERNMENT" || l.cols[3] != "MINISTER FOR FOREIGN AFFAIRS" {
					return nil, errors.New("protocol date or office columns changed")
				}
				if e := finish(); e != nil {
					return nil, e
				}
				startPage = p
				block = nil
			} else if startPage > 0 {
				block = append(block, l)
			}
		}
	}
	if e := finish(); e != nil {
		return nil, e
	}
	if len(rows) < 185 || len(rows) > 220 || !seen["VIET NAM"] || !seen["JAPAN"] || !seen["BRAZIL"] {
		return nil, fmt.Errorf("incomplete world register (%d countries)", len(rows))
	}
	return rows, nil
}

// A bounded child process isolates the optional PDF reader from chat and refreshes.
func init() {
	if len(os.Args) != 2 || os.Args[1] != "-read-un-roster" {
		return
	}
	debug.SetMemoryLimit(160 << 20)
	raw, e := io.ReadAll(io.LimitReader(os.Stdin, (3<<20)+1))
	var rows []reference
	if e == nil {
		rows, e = decodeUNRoster(raw, time.Now())
	}
	if e == nil {
		e = json.NewEncoder(os.Stdout).Encode(rows)
	}
	if e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
	os.Exit(0)
}
func parseUNInWorker(ctx context.Context, raw []byte) ([]reference, error) {
	path, e := os.Executable()
	if e != nil {
		return nil, e
	}
	work, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	cmd := exec.CommandContext(work, path, "-read-un-roster")
	cmd.Stdin = bytes.NewReader(raw)
	out, e := cmd.Output()
	if e != nil {
		return nil, fmt.Errorf("could not read current UN register: %w", e)
	}
	var rows []reference
	if len(out) > 3<<20 || json.Unmarshal(out, &rows) != nil || len(rows) < 185 {
		return nil, errors.New("incomplete UN register output")
	}
	return rows, nil
}
