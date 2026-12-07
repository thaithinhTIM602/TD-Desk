// World Development Indicators are annual. Store the source editions separately
// from the ordinary chat state so that a small question does not load every economy.
package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"time"
)

type annualMeasure struct{ indicator, title, unit string }

var annualMeasures = map[string]annualMeasure{
	"per-person":     {"NY.GDP.PCAP.CD", "GDP per capita", "current US$ per person"},
	"per-person-ppp": {"NY.GDP.PCAP.PP.CD", "GDP per capita at purchasing power parity", "current international dollars per person"},
	"output":         {"NY.GDP.MKTP.CD", "GDP", "current US$"},
	"labour":         {"SL.UEM.TOTL.ZS", "modeled ILO unemployment rate", "percent of the total labor force"},
	"external":       {"BN.CAB.XOKA.GD.ZS", "current account balance", "percent of GDP"},
}

// WDI supplies these income aggregates without an ISO3. Internal codes keep
// the low-income table (location XM) distinct from our euro-area series.
var annualIncomeGroups = map[string]struct{ key, title string }{
	"XD": {"WDI-XD", "High income"}, "XM": {"WDI-XM", "Low income"}, "XN": {"WDI-XN", "Lower middle income"}, "XT": {"WDI-XT", "Upper middle income"},
}
var annualOrder = []string{"per-person", "per-person-ppp", "output", "labour", "external"}

type annualEconomy struct {
	Name     string             `json:"name"`
	Location string             `json:"location"`
	Values   map[string]float64 `json:"values"`
}
type annualEdition struct {
	Indicator string                   `json:"indicator"`
	Updated   string                   `json:"updated"`
	Captured  string                   `json:"captured"`
	Economies map[string]annualEconomy `json:"economies"`
}

//go:embed annual-checked.json
var annualSeedBytes []byte
var annualSeed = func() map[string]annualEdition {
	var rows map[string]annualEdition
	if json.Unmarshal(annualSeedBytes, &rows) != nil {
		panic("invalid bundled annual data")
	}
	return rows
}()

func parseAnnualOfficial(key string, raw []byte, when time.Time) (annualEdition, error) {
	blank := annualEdition{}
	m, ok := annualMeasures[key]
	if !ok {
		return blank, errors.New("unknown annual indicator")
	}
	var parts []json.RawMessage
	if err := json.Unmarshal(raw, &parts); err != nil || len(parts) != 2 {
		return blank, errors.New("invalid WDI response")
	}
	var meta struct {
		Page, Pages, Total int
		Source             string `json:"sourceid"`
		Updated            string `json:"lastupdated"`
	}
	if json.Unmarshal(parts[0], &meta) != nil || meta.Page != 1 || meta.Pages != 1 || meta.Total < 1 || meta.Total > 10000 || meta.Source != "2" {
		return blank, errors.New("incomplete WDI edition")
	}
	issued, err := time.Parse(time.DateOnly, meta.Updated)
	if err != nil || issued.After(when) || issued.Year() < 2000 {
		return blank, errors.New("invalid WDI update date")
	}
	var source []struct {
		Indicator, Country struct{ ID, Value string }
		Region             string `json:"countryiso3code"`
		Year               string `json:"date"`
		Value              *float64
		Status             string `json:"obs_status"`
	}
	if json.Unmarshal(parts[1], &source) != nil || len(source) != meta.Total {
		return blank, errors.New("incomplete WDI annual observations")
	}
	total := annualEdition{m.indicator, meta.Updated, when.UTC().Format(time.RFC3339), map[string]annualEconomy{}}
	seen := map[string]bool{}
	for _, row := range source {
		if row.Indicator.ID != m.indicator {
			return blank, errors.New("WDI returned a different indicator")
		}
		if row.Value == nil || row.Status != "" {
			continue
		} // Do not turn unavailable or specially flagged cells into ordinary values.
		year, err := strconv.Atoi(row.Year)
		if err != nil || len(row.Year) != 4 || year < when.Year()-21 || year > when.Year() || year > issued.Year() {
			continue
		}
		region := row.Country.ID
		if len(region) != 2 || row.Country.Value == "" {
			continue
		}
		if len(row.Region) != 3 {
			known, ok := annualIncomeGroups[region]
			if row.Region != "" || !ok || row.Country.Value != known.title {
				continue
			}
			region = known.key
		}
		switch row.Region {
		case "WLD":
			region = "WORLD"
		case "EMU":
			region = "XM"
		case "EUU":
			region = "EU"
		}
		identity := region + "|" + row.Year
		if seen[identity] {
			return blank, errors.New("WDI returned a duplicate economy and year")
		}
		seen[identity] = true
		value := *row.Value
		if math.IsNaN(value) || math.IsInf(value, 0) || key == "labour" && (value < 0 || value > 100) || key != "external" && value < 0 {
			return blank, errors.New("invalid WDI value or unit")
		}
		obs, known := total.Economies[region]
		if !known {
			obs = annualEconomy{row.Country.Value, row.Country.ID, map[string]float64{}}
		} else if obs.Location != row.Country.ID || obs.Name != row.Country.Value {
			return blank, errors.New("inconsistent WDI economy")
		}
		obs.Values[row.Year] = value
		total.Economies[region] = obs
	}
	if len(total.Economies) < 100 || len(seen) < 500 {
		return blank, errors.New("WDI annual table is incomplete")
	}
	return total, nil
}
func annualFile(root, key string) string {
	return filepath.Join(root, "annual-indicators", key+".json")
}
func annualPrior(root, key string) []annualEdition {
	var saved []annualEdition
	if _, ok := annualMeasures[key]; !ok {
		return nil
	}
	if raw, err := os.ReadFile(annualFile(root, key)); err == nil {
		if json.Unmarshal(raw, &saved) != nil {
			saved = nil
		}
	}
	if seed, ok := annualSeed[key]; ok {
		saved = append(saved, seed)
	}
	return saved
}
func storeAnnual(root, key string, table annualEdition) error {
	m, ok := annualMeasures[key]
	if !ok || table.Indicator != m.indicator || len(table.Economies) < 100 {
		return errors.New("incomplete annual table")
	}
	old := annualPrior(root, key)
	var keep []annualEdition
	sort.SliceStable(old, func(i, j int) bool { return old[i].Captured > old[j].Captured })
	first := true
	for _, earlier := range old {
		if earlier.Indicator != m.indicator || len(earlier.Economies) < 100 {
			continue
		}
		if earlier.Updated > table.Updated {
			return errors.New("WDI returned an older annual data edition")
		}
		if first {
			if earlier.Updated == table.Updated && reflect.DeepEqual(earlier.Economies, table.Economies) {
				return nil
			}
			first = false
		}
		if earlier.Captured == annualSeed[key].Captured {
			continue
		}
		keep = append(keep, earlier)
	}
	sort.SliceStable(keep, func(i, j int) bool { return keep[i].Captured > keep[j].Captured })
	if len(keep) > 3 {
		keep = keep[:3]
	}
	file := annualFile(root, key)
	return atomicValue(filepath.Dir(file), filepath.Base(file), append([]annualEdition{table}, keep...))
}
func refreshAnnual(ctx context.Context, dir, key string, now time.Time) error {
	m, ok := annualMeasures[key]
	if !ok {
		return errors.New("unknown annual table")
	}
	year := now.UTC().Year()
	endpoint := fmt.Sprintf("https://api.worldbank.org/v2/country/all/indicator/%s?format=json&source=2&date=%d:%d&per_page=10000", m.indicator, year-21, year)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "TDDesk/6.7 personal offline study reader")
	client := *fetchClient
	client.Timeout = 45 * time.Second
	response, err := client.Do(req)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	raw, err := readPublicResponse(response)
	if err != nil {
		return err
	}
	table, err := parseAnnualOfficial(key, raw, now)
	if err != nil {
		return err
	}
	return storeAnnual(dir, key, table)
}

type annualSlice struct {
	Indicator string        `json:"indicator"`
	Measure   string        `json:"measure"`
	Title     string        `json:"title"`
	Unit      string        `json:"unit"`
	Country   string        `json:"country"`
	Updated   string        `json:"updated"`
	Captured  string        `json:"captured"`
	Economy   annualEconomy `json:"economy"`
}

func annualSlices(root string, keys, countries []string) ([]annualSlice, error) {
	if len(keys) < 1 || len(keys) > len(annualMeasures) || len(countries) < 1 || len(countries) > 8 {
		return nil, errors.New("choose up to eight economies and five annual indicators")
	}
	for _, c := range countries {
		if income, ok := annualIncomeGroups[strings.TrimPrefix(c, "WDI-")]; ok && c == income.key {
			continue
		}
		if (len(c) != 2 && c != "WORLD") || strings.IndexFunc(c, func(ch rune) bool { return (ch < 'A' || ch > 'Z') && (ch < '0' || ch > '9') }) >= 0 {
			return nil, errors.New("invalid economy code")
		}
	}
	out := []annualSlice{}
	seen := map[string]bool{}
	for _, key := range keys {
		m, ok := annualMeasures[key]
		if !ok {
			return nil, errors.New("unknown annual measure")
		}
		for _, v := range annualPrior(root, key) {
			if v.Indicator != m.indicator {
				continue
			}
			for _, c := range countries {
				econ, ok := v.Economies[c]
				if !ok {
					continue
				}
				id := key + "|" + c + "|" + v.Captured
				if seen[id] {
					continue
				}
				seen[id] = true
				out = append(out, annualSlice{m.indicator, key, m.title, m.unit, c, v.Updated, v.Captured, econ})
			}
		}
	}
	return out, nil
}
