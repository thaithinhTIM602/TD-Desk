package main

import (
	"encoding/json"
	"errors"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const nyseNotices = "https://www.nyse.com/api/notifications/public/system/1/summaries/filter?pageSize=24&pageNumber=0&sortKey=publishedDate&sortOrder=desc"

var arcaHoursTopic = regexp.MustCompile(`(?i)extended (?:trading )?hours|overnight (?:equities|trading)|23/5|extended equities trading`)

// Both lists are the public data used by the exchange's Trader Updates page.
// Its #number link opens a specific notice. The reporting facility and options
// venues also appear in this service and have distinct operating schedules.
func parseNYSE(f worldFeed, b []byte, now time.Time) ([]reference, error) {
	var doc struct {
		Data []struct {
			ID      int64    `json:"id"`
			Time    int64    `json:"publishedDate"`
			Title   string   `json:"subject"`
			Body    string   `json:"body"`
			Markets []string `json:"marketLinks"`
		} `json:"data"`
	}
	if err := json.Unmarshal(b, &doc); err != nil {
		return nil, err
	}
	var rows []reference
	seen := map[int64]bool{}
	for _, n := range doc.Data {
		stamp := time.UnixMilli(n.Time).UTC()
		if n.ID <= 0 || seen[n.ID] || stamp.Year() < 2000 || stamp.After(now) {
			continue
		}
		title := clipText(plainOfficial(n.Title), 300)
		if title == "" {
			continue
		}
		if f.ID == "news:arca" {
			equity := false
			for _, market := range n.Markets {
				if strings.EqualFold(market, "NYSE ARCA EQUITIES") {
					equity = true
				}
			}
			if !equity || !arcaHoursTopic.MatchString(title) {
				continue
			}
		}
		seen[n.ID] = true
		body := clipText(plainOfficial(n.Body), 350)
		if body == "" {
			body = "Exchange headline: " + title
		}
		if len(n.Markets) > 0 {
			body = "Venues: " + strings.Join(n.Markets, ", ") + ". " + body
		}
		meta := &referenceDetails{Kind: "exchange notice", Published: stamp.Format(time.RFC3339)}
		rows = append(rows, reference{title, body, f.Publisher, "https://www.nyse.com/trader-update/history#" + strconv.FormatInt(n.ID, 10), stamp.Format(time.DateOnly), f.ID, meta})
	}
	if len(rows) == 0 {
		return nil, errors.New("no dated matching NYSE notices")
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].Details.Published > rows[j].Details.Published })
	if len(rows) > 14 {
		rows = rows[:14]
	}
	return rows, nil
}
