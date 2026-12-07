// The foreground app and the login helper share an atomic, per-user reference cache.
package main

import (
	"bytes"
	"context"
	_ "embed"

	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"

	"strings"
	"syscall"
	"time"
	"unicode/utf8"
)

//go:embed wordiness.yml
var baseRules []byte

//go:embed reference-base.json
var baseReferences []byte

type preferences struct {
	Encoder  bool     `json:"encoder"`
	Auto     bool     `json:"auto"`
	Ethernet bool     `json:"ethernet"`
	Topics   []string `json:"topics"`
	Sample   string   `json:"sample"`
}

// Optional metadata augments old cached records without reinterpreting their dates.
type studyConcept struct {
	Term       string   `json:"term"`
	Aliases    []string `json:"aliases,omitempty"`
	Definition string   `json:"definition"`
	Example    string   `json:"example,omitempty"`
}

type referenceDetails struct {
	Office        *officeRecord      `json:"office,omitempty"`
	Concepts      []studyConcept     `json:"concepts,omitempty"`
	Region        string             `json:"region,omitempty"`
	RegionName    string             `json:"regionName,omitempty"`
	FirstSeen     string             `json:"firstSeen,omitempty"`
	Kind          string             `json:"kind,omitempty"`
	Published     string             `json:"published,omitempty"`
	Retrieved     string             `json:"retrieved,omitempty"`
	Period        string             `json:"period,omitempty"`
	Metric        string             `json:"metric,omitempty"`
	Stage         string             `json:"stage,omitempty"`
	Effective     string             `json:"effective,omitempty"`
	CommentsClose string             `json:"commentsClose,omitempty"`
	Tags          []string           `json:"tags,omitempty"`
	Values        map[string]float64 `json:"values,omitempty"`
}
type reference struct {
	Title   string            `json:"title"`
	Text    string            `json:"text"`
	Source  string            `json:"source"`
	URL     string            `json:"url"`
	Date    string            `json:"date"`
	Group   string            `json:"group"`
	Details *referenceDetails `json:"details,omitempty"`
}
type writingRule struct {
	From string `json:"from"`
	To   string `json:"to"`
}
type feedValidator struct {
	URL      string `json:"url"`
	ETag     string `json:"etag,omitempty"`
	Modified string `json:"modified,omitempty"`
}
type sourceCache struct {
	payloadAttempt time.Time
	Validators     map[string]feedValidator `json:"feedValidators,omitempty"`
	NetworkFailure map[string]bool          `json:"networkFailure,omitempty"`
	History        []reference              `json:"releaseHistory,omitempty"`
	Items          []reference              `json:"items"`
	Rules          []writingRule            `json:"rules"`
	Checked        map[string]time.Time     `json:"checked"`
	Attempt        time.Time                `json:"attempt"`
	Warnings       []string                 `json:"warnings"`
	Tried          map[string]time.Time     `json:"tried,omitempty"`
	Failed         map[string]bool          `json:"failed,omitempty"`
}

var simpleWords = regexp.MustCompile("^[a-zA-Z][a-zA-Z '’-]{0,75}$")

func rulesFrom(raw []byte) []writingRule {
	var out []writingRule
	started := false
	for _, line := range strings.Split(string(raw), "\n") {
		if line == "swap:" {
			started = true
			continue
		}
		if !started || !strings.HasPrefix(line, "  ") {
			continue
		}
		a, b, ok := strings.Cut(strings.TrimSpace(line), ": ")
		a = strings.Trim(a, "\\\"")
		b = strings.Trim(b, "\\\"")
		if ok && simpleWords.MatchString(a) && simpleWords.MatchString(b) {
			out = append(out, writingRule{a, b})
		}
		if len(out) >= 400 {
			break
		}
	}
	return out
}
func prefsAt(dir string) preferences {
	p := preferences{Auto: true, Encoder: true, Topics: []string{"Opportunity cost", "Bond (finance)", "Exchange rate"}}
	raw, err := os.ReadFile(filepath.Join(dir, "studio-preferences.json"))
	if err == nil {
		saved := p
		if json.Unmarshal(raw, &saved) == nil {
			return saved
		}
	}
	return p
}
func cacheAt(dir string) sourceCache {
	var c sourceCache
	raw, err := os.ReadFile(filepath.Join(dir, "reference-cache.json"))
	if err != nil || json.Unmarshal(raw, &c) != nil {
		_ = json.Unmarshal(baseReferences, &c)
	}
	c.payloadAttempt = c.Attempt
	var meta struct {
		Base   time.Time
		Status sourceCache
	}
	if readJSON(filepath.Join(dir, "reference-check-status.json"), &meta) == nil && meta.Base.Equal(c.Attempt) {
		m := meta.Status
		c.Validators, c.NetworkFailure, c.Checked, c.Attempt, c.Warnings, c.Tried, c.Failed = m.Validators, m.NetworkFailure, m.Checked, m.Attempt, m.Warnings, m.Tried, m.Failed
	}
	if len(c.Rules) == 0 {
		c.Rules = rulesFrom(baseRules)
	}
	if c.Checked == nil {
		c.Checked = map[string]time.Time{}
	}
	if c.Tried == nil {
		c.Tried = map[string]time.Time{}
	}
	if c.Failed == nil {
		c.Failed = map[string]bool{}
		for _, warning := range c.Warnings {
			if id, ok := strings.CutSuffix(warning, " could not refresh"); ok {
				c.Failed[id] = true
				c.Tried[id] = c.Attempt
			}
		}
	}
	if c.Validators == nil {
		c.Validators = make(map[string]feedValidator)
	}
	if c.NetworkFailure == nil {
		c.NetworkFailure = make(map[string]bool)
	}
	if c.Items == nil {
		c.Items = []reference{}
	}
	for i := range c.Items {
		r := &c.Items[i]
		if r.Group == "news:wto" && r.Details != nil && strings.HasSuffix(r.Details.Published, "T00:00:00Z") {
			if stamp, e := time.Parse(time.RFC3339, r.Details.Published); e == nil {
				r.Date = stamp.Format(time.DateOnly)
				r.Details.Published = ""
			}
		}
	}
	return c
}
func atomicValue(dir, name string, v any) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".studio-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(v)
	if err == nil {
		err = f.Sync()
	}
	cerr := f.Close()
	if err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), filepath.Join(dir, name))
}
func studioLock(dir, name string, nonblock bool) (func(), error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(filepath.Join(dir, name+".lock"), os.O_RDWR|os.O_CREATE, 0600)
	if err != nil {
		return nil, err
	}
	op := syscall.LOCK_EX
	if nonblock {
		op |= syscall.LOCK_NB
	}
	if err = syscall.Flock(int(f.Fd()), op); err != nil {
		f.Close()
		return nil, err
	}
	return func() { _ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN); _ = f.Close() }, nil
}
func activeWifi() bool {
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	data, err := exec.CommandContext(ctx, "/usr/sbin/networksetup", "-listallhardwareports").Output()
	if err != nil {
		return false
	}
	for _, block := range strings.Split(string(data), "\n\n") {
		var name string
		wireless := false
		for _, line := range strings.Split(block, "\n") {
			line = strings.TrimSpace(line)
			if line == "Hardware Port: Wi-Fi" || line == "Hardware Port: AirPort" {
				wireless = true
			}
			if strings.HasPrefix(line, "Device: ") {
				name = strings.TrimSpace(line[8:])
			}
		}
		if wireless && name != "" {
			i, e := net.InterfaceByName(name)
			if e == nil && i.Flags&net.FlagUp != 0 {
				addresses, _ := i.Addrs()
				for _, a := range addresses {
					ip, _, e := net.ParseCIDR(a.String())
					if e == nil && ip.IsGlobalUnicast() {
						return true
					}
				}
			}
		}
	}
	return false
}

var fetchClient = &http.Client{Timeout: 22 * time.Second, CheckRedirect: func(r *http.Request, via []*http.Request) error {
	if len(via) > 4 || r.URL.Scheme != "https" || r.URL.Host != via[0].URL.Host {
		return errors.New("unexpected source redirect")
	}
	return nil
}}

func publicData(ctx context.Context, addr string) ([]byte, error) {
	r, e := http.NewRequestWithContext(ctx, "GET", addr, nil)
	if e != nil {
		return nil, e
	}
	return publicRequest(r)
}

func publicRequest(r *http.Request) ([]byte, error) {
	res, err := openPublicRequest(r)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	return readPublicResponse(res)
}

func openPublicRequest(r *http.Request) (*http.Response, error) {
	r.Header.Set("User-Agent", "TDDesk/6.7 personal offline study reader")
	return fetchClient.Do(r)
}
func readPublicResponse(res *http.Response) ([]byte, error) {
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	data, e := io.ReadAll(io.LimitReader(res.Body, (3<<20)+1))
	if len(data) > 3<<20 {
		return nil, errors.New("source too large")
	}
	return data, e
}
func clipText(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) > n {
		return string(r[:n]) + "…"
	}
	return string(r)
}

const fedURL = "https://www.federalreserve.gov/feeds/press_all.xml"

const rulesURL = "https://raw.githubusercontent.com/errata-ai/Microsoft/master/Microsoft/Wordiness.yml"

func fetchGroup(ctx context.Context, id string) ([]reference, []writingRule, error) {
	if _, ok := officeSites[id]; ok {
		rows, err := fetchOffices(ctx, id)
		return rows, nil, err
	}
	if fetch, ok := indicatorSources[id]; ok {
		rows, err := fetch.read(ctx)
		return rows, nil, err
	}
	if id == registerGroup {
		rows, err := fetchRegister(ctx)
		return rows, nil, err
	}
	for _, feed := range worldFeeds {
		if feed.ID == id {
			return getWorldFeed(ctx, feed)
		}
	}
	addr := map[string]string{"fed": fedURL, "writing": rulesURL}[id]
	if addr == "" {
		v := url.Values{"action": {"query"}, "format": {"json"}, "formatversion": {"2"}, "prop": {"extracts|revisions"}, "exintro": {"1"}, "explaintext": {"1"}, "rvprop": {"ids|timestamp"}, "redirects": {"1"}, "titles": {strings.TrimPrefix(id, "wiki:")}}
		addr = "https://en.wikipedia.org/w/api.php?" + v.Encode()
	}
	b, e := publicData(ctx, addr)
	if e != nil {
		return nil, nil, e
	}
	var rows []reference
	switch id {
	case "writing":
		rules := rulesFrom(b)
		if len(rules) >= 10 {
			return nil, rules, nil
		}
	case "fed":
		var item struct {
			Entries []struct {
				Title string `xml:"title"`
				Link  string `xml:"link"`
				Body  string `xml:"description"`
				Date  string `xml:"pubDate"`
			} `xml:"channel>item"`
		}
		if e = xml.Unmarshal(bytes.TrimPrefix(b, []byte{0xef, 0xbb, 0xbf}), &item); e != nil {
			return nil, nil, e
		}
		for _, v := range item.Entries {
			u, e := url.Parse(v.Link)
			if e != nil || u.Scheme != "https" || u.Host != "www.federalreserve.gov" || v.Title == "" {
				continue
			}
			date, e := http.ParseTime(v.Date)
			if e != nil {
				date, e = time.Parse(time.RFC1123Z, v.Date)
			}
			ds := v.Date
			if e == nil {
				ds = date.UTC().Format("2006-01-02")
			}
			rows = append(rows, reference{clipText(v.Title, 330), clipText(v.Body, 700), "Federal Reserve Board", u.String(), ds, id, nil})
			if len(rows) == 8 {
				break
			}
		}
	default:
		var page struct {
			Query struct {
				Pages []struct {
					Title     string
					Extract   string
					Revisions []struct {
						Revid     int64
						Timestamp string
					}
				}
			}
		}
		if e = json.Unmarshal(b, &page); e != nil {
			return nil, nil, e
		}
		for _, p := range page.Query.Pages {
			if p.Extract != "" && len(p.Revisions) > 0 {
				rv := p.Revisions[0]
				rows = append(rows, reference{p.Title, clipText(p.Extract, 1500), "Wikipedia contributors · CC BY-SA 4.0", fmt.Sprintf("https://en.wikipedia.org/w/index.php?oldid=%d", rv.Revid), strings.Split(rv.Timestamp, "T")[0], id, nil})
			}
		}
	}
	if len(rows) == 0 {
		return nil, nil, errors.New("no usable records")
	}
	return rows, nil, nil
}
func topicGroups(p preferences) []string {
	a := []string{"fed", "writing"}
	a = append(a, officeOrder...)
	for _, key := range annualOrder {
		a = append(a, "annual:"+key)
	}
	for _, feed := range worldFeeds {
		a = append(a, feed.ID)
	}
	for _, id := range indicatorOrder {
		a = append(a, id)
	}
	a = append(a, registerGroup)
	for _, t := range p.Topics {
		a = append(a, "wiki:"+t)
	}
	return a
}
func visibleItems(c sourceCache, p preferences) []reference {
	allow := map[string]bool{"fred": true}
	for _, g := range topicGroups(p) {
		allow[g] = true
	}
	out := []reference{}
	for _, v := range c.Items {
		if allow[v.Group] {
			out = append(out, v)
		}
	}
	return out
}

type sourceResult struct {
	validator *feedValidator
	unchanged bool
	id        string
	items     []reference
	rules     []writingRule
	err       error
}

func fetchDueGroups(ctx context.Context, pending []string, fetch func(context.Context, string) ([]reference, []writingRule, error), headlines ...func(context.Context, string) (sourceResult, bool)) <-chan sourceResult {
	// Give due headlines the first available workers on a slow connection.
	// A bounded batch leaves the local engine room while public sources refresh.
	jobs := make(chan string, len(pending))
	for _, headlines := range []bool{true, false} {
		for _, id := range pending {
			if strings.HasPrefix(id, "news:") == headlines {
				jobs <- id
			}
		}
	}
	close(jobs)
	ch := make(chan sourceResult, len(pending))
	for i := 0; i < len(pending) && i < 6; i++ {
		go func() {
			for id := range jobs {
				if ctx.Err() != nil {
					ch <- sourceResult{id: id, err: ctx.Err()}
					continue
				}
				if len(headlines) > 0 {
					if result, ok := headlines[0](ctx, id); ok {
						ch <- result
						continue
					}
				}
				rows, rules, err := fetch(ctx, id)
				ch <- sourceResult{id: id, items: rows, rules: rules, err: err}
			}
		}()
	}
	return ch
}

func retryWhenConnected(err error) bool {
	var lookup *net.DNSError
	if errors.As(err, &lookup) {
		return true
	}
	var network *net.OpError
	return errors.As(err, &network) || errors.Is(err, context.DeadlineExceeded) ||
		errors.Is(err, syscall.ENETUNREACH) || errors.Is(err, syscall.EHOSTUNREACH) || errors.Is(err, syscall.ECONNRESET)
}

func refreshSources(ctx context.Context, dir string, manual bool) (string, error) {
	return refreshSourcesOnNetwork(ctx, dir, manual, false)
}
func refreshSourcesOnNetwork(ctx context.Context, dir string, manual, reconnected bool) (string, error) {
	unlock, err := studioLock(dir, "refresh", true)
	if errors.Is(err, syscall.EWOULDBLOCK) {
		return "A refresh is already running.", nil
	}
	if err != nil {
		return "", err
	}
	defer unlock()
	p := prefsAt(dir)
	c := cacheAt(dir)
	now := time.Now().UTC()
	if !manual && !p.Auto {
		return "Automatic updates are paused.", nil
	}
	groups := topicGroups(p)
	pending := []string{}
	for _, g := range groups {
		interval := 6 * time.Hour
		if strings.HasPrefix(g, "news:") {
			interval = 15 * time.Minute
		}
		if source, ok := indicatorSources[g]; ok {
			interval = source.interval
		}
		if strings.HasPrefix(g, "annual:") {
			interval = 24 * time.Hour
		}
		if g == "office:world" {
			interval = 12 * time.Hour
		}
		if g == registerGroup {
			interval = 6 * time.Hour
		}
		retryAfter := 12 * time.Minute
		if reconnected && c.NetworkFailure[g] {
			retryAfter = time.Minute
		}
		if !manual && c.Failed[g] && now.Sub(c.Tried[g]) < retryAfter {
			continue
		}
		if manual || now.Sub(c.Checked[g]) >= interval {
			pending = append(pending, g)
		}
	}
	if len(pending) == 0 {
		return "Your sources are up to date.", nil
	}
	if !manual && !p.Ethernet && !activeWifi() {
		return "Waiting for Wi-Fi.", nil
	}
	before := contentBytes(c)
	// Workers read an immutable snapshot. An old or empty group must receive a full reply.
	feeds := make(map[string]worldFeed, len(worldFeeds))
	saved := make(map[string]feedValidator, len(worldFeeds))
	for _, f := range worldFeeds {
		feeds[f.ID] = f
	}
	countriesInRoster := map[string]bool{}
	for _, row := range c.Items {
		v, ok := c.Validators[row.Group]
		if ok && row.URL != "" && row.Title != "" && feeds[row.Group].URL == v.URL {
			saved[row.Group] = v
		} else if ok && row.Group == "office:world" && v.URL == unRosterURL && row.Details != nil && row.Details.Office != nil {
			countriesInRoster[row.Details.Office.Country] = true
			if len(countriesInRoster) >= 185 {
				saved[row.Group] = v
			}
		}
	}
	ch := fetchDueGroups(ctx, pending, fetchGroup, func(ctx context.Context, id string) (sourceResult, bool) {
		if key, ok := strings.CutPrefix(id, "annual:"); ok {
			err := refreshAnnual(ctx, dir, key, now)
			return sourceResult{id: id, err: err, unchanged: err == nil}, true
		}
		if id == "office:world" {
			return checkPublicSource(ctx, id, unRosterURL, saved[id], func(raw []byte) ([]reference, error) { return parseUNInWorker(ctx, raw) }), true
		}
		f, ok := feeds[id]
		if !ok {
			return sourceResult{}, false
		}
		return checkWorldFeed(ctx, f, saved[id]), true
	})
	c.Warnings = []string{}
	success := 0
	for range pending {
		x := <-ch
		// An interrupted refresh should retry unfinished publishers on reconnect.
		if ctx.Err() != nil && x.err != nil {
			continue
		}
		c.Tried[x.id] = now
		if x.err != nil {
			c.Failed[x.id] = true
			if retryWhenConnected(x.err) {
				c.NetworkFailure[x.id] = true
			} else {
				delete(c.NetworkFailure, x.id)
			}
			continue
		}
		delete(c.Failed, x.id)
		delete(c.NetworkFailure, x.id)
		success++
		c.Checked[x.id] = now
		if x.validator != nil {
			if x.validator.ETag != "" || x.validator.Modified != "" {
				c.Validators[x.id] = *x.validator
			} else {
				delete(c.Validators, x.id)
			}
		}
		if x.unchanged {
			continue
		}
		if x.id == "writing" {
			c.Rules = x.rules
			continue
		}
		prior := []reference{}
		keep := []reference{}
		for _, r := range c.Items {
			if r.Group == x.id {
				prior = append(prior, r)
			} else {
				keep = append(keep, r)
			}
		}
		for i := range x.items {
			if x.items[i].Details != nil {
				x.items[i].Details.Retrieved = now.Format(time.RFC3339)
			}
		}
		if x.id == "office:world" && len(x.items) > 0 && len(prior) > 0 && prior[0].Date > x.items[0].Date {
			x.items = prior
		}
		if _, ok := indicatorSources[x.id]; ok {
			x.items = recordIndicators(x.items, prior, &c.History)
		}
		if strings.HasPrefix(x.id, "news:") || x.id == registerGroup {
			x.items = mergeNewsArchive(x.items, prior, now)
		}
		c.Items = append(keep, x.items...)
	}
	for _, g := range topicGroups(prefsAt(dir)) {
		if c.Failed[g] {
			c.Warnings = append(c.Warnings, g+" could not refresh")
		}
	}
	c.Items = visibleItems(c, prefsAt(dir))
	c.Attempt = now
	if e := saveReferenceCheck(dir, c, before); e != nil {
		return "", e
	}
	return fmt.Sprintf("Refreshed %d of %d sources. Earlier copies are kept for unavailable sources.", success, len(pending)), nil
}
func updatePreferences(dir string, body io.Reader) error {
	var patch struct {
		Encoder        *bool     `json:"encoder"`
		Auto           *bool     `json:"auto"`
		Ethernet       *bool     `json:"ethernet"`
		Topics         *[]string `json:"topics"`
		Sample         *string   `json:"sample"`
		PreviousSample *string   `json:"previousSample"`
	}
	if e := json.NewDecoder(body).Decode(&patch); e != nil {
		return errors.New("Invalid settings")
	}
	unlock, e := studioLock(dir, "preferences", false)
	if e != nil {
		return e
	}
	defer unlock()
	p := prefsAt(dir)
	if patch.Encoder != nil {
		p.Encoder = *patch.Encoder
	}
	if patch.Auto != nil {
		p.Auto = *patch.Auto
	}
	if patch.Ethernet != nil {
		p.Ethernet = *patch.Ethernet
	}
	if patch.Sample != nil {
		if patch.PreviousSample != nil && *patch.PreviousSample != p.Sample {
			return errors.New("The writing sample changed in another window. Copy your edits, then reopen Settings to load the saved sample.")
		}
		if utf8.RuneCountInString(*patch.Sample) > 3000 {
			return errors.New("Use a writing sample under 3,001 characters")
		}
		p.Sample = *patch.Sample
	}
	if patch.Topics != nil {
		if len(*patch.Topics) > 8 {
			return errors.New("Choose up to eight public Wikipedia article titles")
		}
		seen := map[string]bool{}
		p.Topics = []string{}
		for _, t := range *patch.Topics {
			t = strings.TrimSpace(t)
			if t == "" || seen[t] {
				continue
			}
			if utf8.RuneCountInString(t) > 80 || strings.ContainsAny(t, "\r\n\t|#") {
				return errors.New("Use regular article titles up to 80 characters")
			}
			p.Topics = append(p.Topics, t)
			seen[t] = true
		}
	}
	return atomicValue(dir, "studio-preferences.json", p)
}

func contentBytes(c sourceCache) []byte {
	// Fetch completion order and transport timestamps do not change a reading.
	stable := func(rows []reference) []string {
		result := make([]string, 0, len(rows))
		for _, row := range rows {
			if row.Details != nil {
				details := *row.Details
				details.Retrieved = ""
				row.Details = &details
				if details.Office != nil && row.Group != "office:world" {
					row.Date = ""
				}
			}
			data, _ := json.Marshal(row)
			result = append(result, string(data))
		}
		sort.Strings(result)
		return result
	}
	data, _ := json.Marshal(struct {
		Items, History []string
		Rules          []writingRule
	}{stable(c.Items), stable(c.History), c.Rules})
	return data
}
func saveReferenceCheck(dir string, c sourceCache, before []byte) error {
	if existsFile(filepath.Join(dir, "reference-cache.json")) && bytes.Equal(before, contentBytes(c)) {
		c.Items, c.History, c.Rules = nil, nil, nil
		return atomicValue(dir, "reference-check-status.json", struct {
			Base   time.Time
			Status sourceCache
		}{c.payloadAttempt, c})
	}
	return atomicValue(dir, "reference-cache.json", c)
}
