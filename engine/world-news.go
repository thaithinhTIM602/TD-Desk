package main

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

//go:embed world-study.json
var worldStudyJSON []byte

var worldStudy = func() []reference {
	var rows []reference
	if err := json.Unmarshal(worldStudyJSON, &rows); err != nil {
		panic(err)
	}
	return rows
}()

type worldFeed struct {
	ID, Publisher, URL, Domain string
}

// Each feed is fetched independently so an unavailable publisher cannot erase another's archive.
var worldFeeds = []worldFeed{
	{"news:nyse", "NYSE · Trader Updates", nyseNotices, "nyse.com"},
	{"news:arca", "NYSE Arca · extended-hours notices", nyseNotices + "&searchKey=Extended", "nyse.com"},
	{"news:nasdaq", "Nasdaq Trader", "https://www.nasdaqtrader.com/rss.aspx?feed=currentheadlines&categorylist=2,6,7", "nasdaqtrader.com"},
	{"news:sec", "U.S. Securities and Exchange Commission", "https://www.sec.gov/news/pressreleases.rss", "sec.gov"},
	{"news:us-enrolled", "U.S. Government Publishing Office · enrolled bills", "https://www.govinfo.gov/rss/bills-enr.xml", "govinfo.gov"},
	{"news:us-laws", "U.S. Government Publishing Office · slip laws", "https://www.govinfo.gov/rss/plaw.xml", "govinfo.gov"},
	{"news:uk-bills", "UK Parliament · public bills", "https://bills.parliament.uk/rss/publicbills.rss", "parliament.uk"},
	{"news:us-politics", "NPR Politics", "https://feeds.npr.org/1014/rss.xml", "npr.org"},
	{"news:world", "BBC World", "https://feeds.bbci.co.uk/news/world/rss.xml", "bbc.co.uk"},
	{"news:business", "BBC Business", "https://feeds.bbci.co.uk/news/business/rss.xml", "bbc.co.uk"},
	{"news:ecb", "European Central Bank", "https://www.ecb.europa.eu/rss/press.html", "ecb.europa.eu"},
	{"news:tokyo", "Japan Exchange Group", "https://www.jpx.co.jp/english/rss/markets_news.xml", "jpx.co.jp"},
	{"news:hong-kong", "Hong Kong Exchanges and Clearing", "https://www.hkex.com.hk/Services/RSS-Feeds/News-Releases?sc_lang=en", "hkex.com.hk"},
	{"news:peace", "UN News · Peace and Security", "https://news.un.org/feed/subscribe/en/news/topic/peace-and-security/feed/rss.xml", "un.org"},
	{"news:energy", "U.S. Energy Information Administration", "https://www.eia.gov/rss/todayinenergy.xml", "eia.gov"},
	{"news:australia", "Reserve Bank of Australia", "https://www.rba.gov.au/rss/rss-cb-media-releases.xml", "rba.gov.au"},
	{"news:india", "Securities and Exchange Board of India", "https://www.sebi.gov.in/sebirss.xml", "sebi.gov.in"},
	{"news:bis", "Bank for International Settlements", "https://www.bis.org/doclist/all_pressrels.rss", "bis.org"},
	{"news:wto", "World Trade Organization · WTO news", "https://www.wto.org/library/rss/latest_news_e.xml", "wto.org"},
	{"news:europarl", "European Parliament · Press Service", "https://www.europarl.europa.eu/rss/doc/press-releases/en.xml", "europarl.europa.eu"},
	{"news:middle-east", "UN News · Middle East", "https://news.un.org/feed/subscribe/en/news/region/middle-east/feed/rss.xml", "un.org"},
	{"news:asia", "BBC Asia", "https://feeds.bbci.co.uk/news/world/asia/rss.xml", "bbc.co.uk"},
	{"news:hkma", "Hong Kong Monetary Authority", "https://www.hkma.gov.hk/eng/other-information/rss/rss_press-release.xml", "hkma.gov.hk"},
	{"news:korea", "Bank of Korea · monetary policy decisions", "https://www.bok.or.kr/eng/bbs/E0000627/news.rss?menuNo=400022", "bok.or.kr"},
	{"news:afdb", "African Development Bank · press releases", "https://www.afdb.org/en/rss/press-releases", "afdb.org"},
	{"news:un-americas", "UN News · Americas", "https://news.un.org/feed/subscribe/en/news/region/americas/feed/rss.xml", "un.org"},
	{"news:africa", "BBC Africa", "https://feeds.bbci.co.uk/news/world/africa/rss.xml", "bbc.co.uk"},
	{"news:americas", "BBC Latin America & Caribbean", "https://feeds.bbci.co.uk/news/world/latin_america/rss.xml", "bbc.co.uk"},
}

type newsItem struct {
	Title     string `xml:"title"`
	Link      string `xml:"link"`
	Summary   string `xml:"description"`
	Published string `xml:"pubDate"`
	Date      string `xml:"date"`
	Updated   string `xml:"http://www.w3.org/2005/Atom updated"`
}

// RSS dates sometimes lack seconds, or use U.S. time-zone abbreviations.
func publicationTime(s string) (time.Time, bool) {
	s = strings.Join(strings.Fields(s), " ")
	for label, offset := range map[string]string{" EST": " -0500", " EDT": " -0400", " CST": " -0600", " CDT": " -0500", " PST": " -0800", " PDT": " -0700", " UTC": " GMT"} {
		if strings.HasSuffix(s, label) {
			s = strings.TrimSuffix(s, label) + offset
			break
		}
	}
	if t, err := http.ParseTime(s); err == nil {
		return t, true
	}
	for _, layout := range []string{time.RFC1123Z, "Mon, 2 Jan 2006 15:04:05 -0700", time.RFC3339, "2006-01-02T15:04Z07:00", time.DateOnly} {
		if t, err := time.Parse(layout, s); err == nil {
			return t, true
		}
	}
	return time.Time{}, false
}
func newsDay(s string) string {
	s = strings.TrimSpace(s)
	if t, err := time.Parse("02 Jan, 2006 -0700", s); err == nil {
		return t.Format(time.DateOnly)
	}
	if t, ok := publicationTime(s); ok {
		return t.UTC().Format(time.DateOnly)
	}
	return ""
}

// A few public RSS publishers explicitly use Latin-1.
func feedDecoder(data []byte) *xml.Decoder {
	d := xml.NewDecoder(bytes.NewReader(bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf})))
	d.CharsetReader = func(label string, input io.Reader) (io.Reader, error) {
		switch strings.ToLower(label) {
		case "utf-8", "us-ascii":
			return input, nil
		case "iso-8859-1":
			raw, err := io.ReadAll(input)
			if err != nil {
				return nil, err
			}
			var out []byte
			for _, c := range raw {
				out = utf8.AppendRune(out, rune(c))
			}
			return bytes.NewReader(out), nil
		default:
			return nil, errors.New("unsupported publisher encoding")
		}
	}
	return d
}
func parseWorldFeed(f worldFeed, data []byte) ([]reference, error) {
	var feed struct {
		Items []newsItem `xml:"channel>item"`
		RDF   []newsItem `xml:"item"`
	}
	if err := feedDecoder(data).Decode(&feed); err != nil {
		return nil, err
	}
	rows := []reference{}
	seen := map[string]bool{}
	for _, v := range append(feed.Items, feed.RDF...) {
		link := strings.TrimSpace(v.Link)
		if f.ID == "news:india" {
			link = strings.Replace(link, "https://www.sebi.gov.in/https://www.sebi.gov.in/", "https://www.sebi.gov.in/", 1)
		}
		u, err := url.Parse(link)
		if err != nil || u.User != nil || u.Port() != "" || (u.Scheme != "https" && u.Scheme != "http") {
			continue
		}
		host := strings.ToLower(u.Hostname())
		domain := f.Domain
		if domain == "bbc.co.uk" && (host == "bbc.com" || strings.HasSuffix(host, ".bbc.com")) {
			domain = "bbc.com"
		}
		if host != domain && !strings.HasSuffix(host, "."+domain) {
			continue
		}
		u.Scheme = "https"
		q := u.Query()
		q.Del("at_medium")
		q.Del("at_campaign")
		u.RawQuery = q.Encode()
		title := clipText(plainOfficial(v.Title), 300)
		rawDate := v.Published
		if newsDay(rawDate) == "" {
			rawDate = v.Date
		}
		if f.ID == "news:uk-bills" && v.Updated != "" {
			rawDate = v.Updated
		}
		date := newsDay(rawDate)
		if title == "" || date == "" || seen[u.String()] {
			continue
		}
		seen[u.String()] = true
		summary := plainOfficial(v.Summary)
		if summary == "" || summary == title || f.ID == "news:nasdaq" {
			summary = "Publisher headline: " + title
		}
		details := &referenceDetails{Kind: "publisher report"}
		switch f.ID {
		case "news:nasdaq":
			details.Kind = "exchange headline"
		case "news:us-enrolled":
			details.Kind = "legislative publication"
			details.Stage = "Enrolled bill"
			summary = title + ". GovInfo posted the enrolled text. Check the law record for enactment. This timestamp records publication of this copy."
		case "news:us-laws":
			details.Kind = "legislative publication"
			details.Stage = "Slip law"
			summary = title + ". GovInfo posted a copy of the enacted law. The feed timestamp records publication of this copy. Check the law for its approval and effective dates."
		case "news:uk-bills":
			details.Kind = "parliamentary bill update"
			details.Stage = "Bill record updated"
			summary = "UK Parliament updated the bill record. Check the official stages for passage or Royal Assent. " + summary
		}
		if published, ok := publicationTime(rawDate); ok && len(strings.TrimSpace(rawDate)) > 10 {
			// These publisher catalogues give a calendar date. Their RSS exports
			// use midnight in Hong Kong or UTC as a placeholder for the day.
			_, offset := published.Zone()
			if (f.ID == "news:hkma" || f.ID == "news:wto" && offset == 0) && published.Hour() == 0 && published.Minute() == 0 && published.Second() == 0 {
				date = published.Format(time.DateOnly)
			} else {
				details.Published = published.UTC().Format(time.RFC3339)
			}
		}
		rows = append(rows, reference{title, clipText(summary, 650), f.Publisher, u.String(), date, f.ID, details})
	}
	if len(rows) == 0 {
		return nil, errors.New("no dated publisher items")
	}
	sort.SliceStable(rows, func(i, j int) bool {
		if rows[i].Date != rows[j].Date {
			return rows[i].Date > rows[j].Date
		}
		return rows[i].Details.Published > rows[j].Details.Published
	})
	if len(rows) > 14 {
		rows = rows[:14]
	}
	return rows, nil
}

func responseValidator(url string, h http.Header, prior feedValidator) feedValidator {
	v := prior
	v.URL = url
	if tag := h.Get("ETag"); tag != "" {
		v.ETag = ""
		opaque := strings.TrimPrefix(tag, "W/")
		if len(tag) <= 512 && len(opaque) >= 2 && opaque[0] == '"' && opaque[len(opaque)-1] == '"' &&
			strings.IndexFunc(opaque[1:len(opaque)-1], func(r rune) bool { return r < 0x21 || r == 0x7f || r == '"' }) < 0 {
			v.ETag = tag
		}
	}
	if date := h.Get("Last-Modified"); date != "" {
		v.Modified = ""
		if t, err := http.ParseTime(date); err == nil {
			v.Modified = t.UTC().Format(http.TimeFormat)
		}
	}
	return v
}

// A 304 proves only that this feed is unchanged. Preserve the original publication and capture times.
func checkWorldFeed(ctx context.Context, f worldFeed, prior feedValidator) sourceResult {
	return checkPublicSource(ctx, f.ID, f.URL, prior, func(data []byte) ([]reference, error) {
		if f.ID == "news:nyse" || f.ID == "news:arca" {
			return parseNYSE(f, data, time.Now().UTC())
		}
		return parseWorldFeed(f, data)
	})
}

func checkPublicSource(ctx context.Context, id, addr string, prior feedValidator, parse func([]byte) ([]reference, error)) sourceResult {
	ctx, cancel := context.WithTimeout(ctx, 22*time.Second)
	defer cancel()
	result := sourceResult{id: id}
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, addr, nil)
	if err != nil {
		result.err = err
		return result
	}
	if prior.URL == addr {
		validated := responseValidator(addr, http.Header{"Etag": {prior.ETag}, "Last-Modified": {prior.Modified}}, feedValidator{})
		if validated.ETag != "" {
			r.Header.Set("If-None-Match", validated.ETag)
		}
		if validated.Modified != "" {
			r.Header.Set("If-Modified-Since", validated.Modified)
		}
	}
	res, err := openPublicRequest(r)
	if err != nil {
		result.err = err
		return result
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusNotModified {
		if r.Header.Get("If-None-Match") == "" && r.Header.Get("If-Modified-Since") == "" {
			result.err = errors.New("publisher returned no content for a new source")
			return result
		}
		current := responseValidator(addr, res.Header, prior)
		result.validator = &current
		result.unchanged = true
		return result
	}
	data, err := readPublicResponse(res)
	if err != nil {
		result.err = err
		return result
	}
	result.items, result.err = parse(data)
	if result.err == nil {
		current := responseValidator(addr, res.Header, feedValidator{})
		result.validator = &current
	}
	return result
}

func getWorldFeed(ctx context.Context, f worldFeed) ([]reference, []writingRule, error) {
	x := checkWorldFeed(ctx, f, feedValidator{})
	return x.items, nil, x.err
}

type worldStatus struct {
	Publisher   string    `json:"publisher"`
	Checked     time.Time `json:"checked"`
	Unavailable bool      `json:"unavailable"`
}

func worldSourceStatus(dir string) []worldStatus {
	c := cacheAt(dir)
	unavailable := map[string]bool{}
	for _, warning := range c.Warnings {
		unavailable[strings.TrimSuffix(warning, " could not refresh")] = true
	}
	rows := make([]worldStatus, 0, len(worldFeeds))
	for _, f := range worldFeeds {
		rows = append(rows, worldStatus{f.Publisher, c.Checked[f.ID], unavailable[f.ID]})
	}
	rows = append(rows, worldStatus{"Federal Reserve Board · press releases", c.Checked["fed"], unavailable["fed"]})
	for _, id := range indicatorOrder {
		source := indicatorSources[id]
		rows = append(rows, worldStatus{source.name, c.Checked[id], unavailable[id]})
	}
	rows = append(rows, worldStatus{registerName, c.Checked[registerGroup], unavailable[registerGroup]})
	return rows
}
