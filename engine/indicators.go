package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

//go:embed economic-snapshot.json
var economicSnapshot []byte

type indicatorSource struct {
	name     string
	interval time.Duration
	read     func(context.Context) ([]reference, error)
}

var indicatorOrder = []string{"econ:bls", "econ:treasury", "econ:fedfunds", "econ:gdp", "econ:fx", "econ:uk-cpi", "econ:uk-cpih", "econ:euro-prices", "econ:bis-rates", "econ:bcb-selic", "econ:world-growth", "econ:world-prices", "econ:world-trade"}
var indicatorSources = map[string]indicatorSource{
	"econ:bcb-selic":    {"Banco Central do Brasil · Copom policy target", 6 * time.Hour, fetchSelicTarget},
	"econ:uk-cpi":       {"UK Office for National Statistics · CPI", 12 * time.Hour, readONS("D7G7")},
	"econ:uk-cpih":      {"UK Office for National Statistics · CPIH", 12 * time.Hour, readONS("L55O")},
	"econ:euro-prices":  {"Eurostat · consumer prices", 12 * time.Hour, fetchEuroPrices},
	"econ:bis-rates":    {"Bank for International Settlements · monthly policy rates", 24 * time.Hour, fetchBISRates},
	"econ:world-growth": {"World Bank · annual GDP growth", 24 * time.Hour, readWorld("growth")},
	"econ:world-prices": {"World Bank · annual consumer prices", 24 * time.Hour, readWorld("prices")},
	"econ:world-trade":  {"World Bank · annual trade share", 24 * time.Hour, readWorld("trade")},
	"econ:bls":          {"Bureau of Labor Statistics", 12 * time.Hour, fetchBLS},
	"econ:treasury":     {"U.S. Treasury yield curve", 6 * time.Hour, fetchTreasury},
	"econ:fedfunds":     {"Federal Reserve Bank of New York", 6 * time.Hour, fetchFedFunds},
	"econ:gdp":          {"Bureau of Economic Analysis", 12 * time.Hour, fetchGDP},
	"econ:fx":           {"European Central Bank reference rates", 6 * time.Hour, fetchFX},
}

func indicator(metric, group, title, body, publisher, link, period string, values map[string]float64) reference {
	return reference{Title: title, Text: body, Source: publisher, URL: link, Date: period, Group: group,
		Details: &referenceDetails{Kind: "official observation", Metric: metric, Period: period, Values: values}}
}

func validDay(s string) bool {
	d, err := time.Parse(time.DateOnly, s)
	return err == nil && !d.After(time.Now().UTC())
}

func finiteNumber(s string) (float64, bool) {
	v, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	return v, err == nil && !math.IsInf(v, 0) && !math.IsNaN(v)
}

type blsMonth struct {
	Year, Period, Value string
	Footnotes           []struct{ Text string }
}
type blsSeries struct {
	ID   string `json:"seriesID"`
	Data []blsMonth
}
type monthlyPoint struct {
	month     time.Time
	value     float64
	available bool
	note      string
}

func monthlyData(rows []blsMonth) (map[string]monthlyPoint, monthlyPoint, error) {
	points := map[string]monthlyPoint{}
	var latest monthlyPoint
	for _, r := range rows {
		if len(r.Period) != 3 || r.Period[0] != 'M' {
			continue
		}
		d, err := time.Parse("2006-01", r.Year+"-"+r.Period[1:])
		if err != nil || d.After(time.Now().UTC()) {
			continue
		}
		key := d.Format("2006-01")
		if _, exists := points[key]; exists {
			return nil, latest, errors.New("duplicate monthly observation")
		}
		v, ok := finiteNumber(r.Value)
		notes := []string{}
		for _, n := range r.Footnotes {
			if n.Text != "" {
				notes = append(notes, plainOfficial(n.Text))
			}
		}
		point := monthlyPoint{d, v, ok, clipText(strings.Join(notes, " "), 300)}
		points[key] = point
		if d.After(latest.month) {
			latest = point
		}
	}
	if latest.month.IsZero() {
		return nil, latest, errors.New("no dated monthly records")
	}
	return points, latest, nil
}

const blsBatchURL = "https://api.bls.gov/publicAPI/v2/timeseries/data/"

func fetchBLS(ctx context.Context) ([]reference, error) {
	// One anonymous request for all series. No search terms or chat text leave this Mac.
	payload := strings.NewReader(`{"seriesid":["CUUR0000SA0","CUSR0000SA0","LNS14000000"]}`)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, blsBatchURL, payload)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	b, err := publicRequest(req)
	if err != nil {
		return nil, err
	}
	return parseBLS(b)
}
func parseBLS(b []byte) ([]reference, error) {
	var reply struct {
		Status  string
		Results struct{ Series []blsSeries }
	}
	if err := json.Unmarshal(b, &reply); err != nil {
		return nil, err
	}
	if reply.Status != "REQUEST_SUCCEEDED" {
		return nil, errors.New("BLS did not confirm the request")
	}
	var out []reference
	seen := map[string]bool{}
	for _, series := range reply.Results.Series {
		if seen[series.ID] {
			return nil, errors.New("duplicate series ID")
		}
		seen[series.ID] = true
		if series.ID != "CUUR0000SA0" && series.ID != "CUSR0000SA0" && series.ID != "LNS14000000" {
			continue
		}
		points, _, err := monthlyData(series.Data)
		if err != nil {
			return nil, err
		}
		months := make([]string, 0, len(points))
		for period := range points {
			months = append(months, period)
		}
		sort.Sort(sort.Reverse(sort.StringSlice(months)))
		if len(months) > 18 {
			months = months[:18]
		}
		for _, period := range months {
			latest := points[period]
			link := "https://data.bls.gov/timeseries/" + series.ID
			numbers := map[string]float64{}
			if series.ID == "LNS14000000" {
				text := "BLS has no numeric U-3 unemployment rate for " + period + "."
				if latest.available && latest.value >= 0 && latest.value <= 100 {
					numbers["rate"] = latest.value
					text = fmt.Sprintf("The seasonally adjusted U.S. civilian unemployment rate (U-3) was %.1f%% in %s. The denominator is the civilian labor force.", latest.value, period)
				}
				out = append(out, indicator("unemployment", "econ:bls", "U.S. unemployment rate (U-3)", strings.TrimSpace(text+" "+latest.note), "U.S. Bureau of Labor Statistics", link, period, numbers))
				continue
			}
			metric, title, months, adjustment := "cpi-yoy", "U.S. headline CPI inflation over 12 months", 12, "not seasonally adjusted"
			if series.ID == "CUSR0000SA0" {
				metric, title, months, adjustment = "cpi-mom", "U.S. headline CPI inflation over one month", 1, "seasonally adjusted"
			}
			baseMonth := latest.month.AddDate(0, -months, 0).Format("2006-01")
			prev := points[baseMonth]
			text := fmt.Sprintf("U.S. all-items CPI-U, %s. Observation %s. Comparison month %s.", adjustment, period, baseMonth)
			if latest.available && latest.value > 0 {
				numbers["index"] = latest.value
			}
			if latest.available && prev.available && latest.value > 0 && prev.value > 0 {
				change := (latest.value/prev.value - 1) * 100
				numbers["change"] = change
				numbers["baseIndex"] = prev.value
				text += fmt.Sprintf(" The index moved from %.3f to %.3f, a %.1f%% change over %d month(s).", prev.value, latest.value, change, months)
			} else {
				text += " A comparable change cannot be calculated because one of those two monthly index values is unavailable."
				if !prev.available && prev.note != "" {
					text += " BLS note for " + baseMonth + ": " + prev.note
				}
			}
			out = append(out, indicator(metric, "econ:bls", title, strings.TrimSpace(text+" "+latest.note), "U.S. Bureau of Labor Statistics", link, period, numbers))
		}
	}
	if !seen["CUUR0000SA0"] || !seen["CUSR0000SA0"] || !seen["LNS14000000"] {
		return nil, errors.New("BLS returned an incomplete set of series")
	}
	return out, nil
}

const treasuryXML = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml"

func fetchTreasury(ctx context.Context) ([]reference, error) {
	now := time.Now().UTC()
	// Request the current year. A new year can begin before the first trading-day print.
	for _, year := range []int{now.Year(), now.Year() - 1} {
		query := url.Values{"data": {"daily_treasury_yield_curve"}, "field_tdr_date_value": {strconv.Itoa(year)}}
		b, err := publicData(ctx, treasuryXML+"?"+query.Encode())
		if err != nil {
			return nil, err
		}
		rows, err := parseTreasury(b)
		if err == nil {
			return rows, nil
		}
		if now.Month() != time.January || !errors.Is(err, errNoTreasury) {
			return nil, err
		}
	}
	return nil, errNoTreasury
}

var errNoTreasury = errors.New("no complete two-year and ten-year observation")

var treasuryMaturities = map[string]string{
	"BC_1MONTH": "1m", "BC_1_5MONTH": "1.5m", "BC_2MONTH": "2m", "BC_3MONTH": "3m", "BC_4MONTH": "4m", "BC_6MONTH": "6m",
	"BC_1YEAR": "1y", "BC_2YEAR": "2y", "BC_3YEAR": "3y", "BC_5YEAR": "5y", "BC_7YEAR": "7y", "BC_10YEAR": "10y", "BC_20YEAR": "20y", "BC_30YEAR": "30y",
}

func parseTreasury(b []byte) ([]reference, error) {
	type field struct {
		XMLName xml.Name
		Text    string `xml:",chardata"`
	}
	var doc struct {
		Entries []struct {
			Props struct {
				Fields []field `xml:",any"`
			} `xml:"content>properties"`
		} `xml:"entry"`
	}
	if e := feedDecoder(b).Decode(&doc); e != nil {
		return nil, e
	}
	var rows []reference
	seen := map[string]bool{}
	for _, entry := range doc.Entries {
		values := map[string]float64{}
		date := ""
		for _, f := range entry.Props.Fields {
			if f.XMLName.Local == "NEW_DATE" {
				date, _, _ = strings.Cut(f.Text, "T")
				continue
			}
			id, ok := treasuryMaturities[f.XMLName.Local]
			if !ok {
				continue
			}
			if _, duplicate := values[id]; duplicate {
				return nil, errors.New("duplicate Treasury maturity")
			}
			if v, ok := finiteNumber(f.Text); ok {
				values[id] = v
			}
		}
		if !validDay(date) {
			continue
		}
		if seen[date] {
			return nil, errors.New("duplicate Treasury date")
		}
		seen[date] = true
		y2, ok2 := values["2y"]
		y10, ok10 := values["10y"]
		if !ok2 || !ok10 {
			continue
		}
		values["two"], values["ten"] = y2, y10
		values["spreadBp"] = math.Round((y10-y2)*10000) / 100
		pairs := []string{}
		for _, m := range []string{"1m", "1.5m", "2m", "3m", "4m", "6m", "1y", "2y", "3y", "5y", "7y", "10y", "20y", "30y"} {
			if v, ok := values[m]; ok {
				pairs = append(pairs, fmt.Sprintf("%s %.2f%%", m, v))
			}
		}
		text := fmt.Sprintf("U.S. Treasury daily par yields for %s: %s. The 10-year minus 2-year spread was %g basis points. These are Treasury curve estimates for this date.", date, strings.Join(pairs, ", "), values["spreadBp"])
		link := treasuryXML + "?data=daily_treasury_yield_curve&field_tdr_date_value_month=" + strings.ReplaceAll(date[:7], "-", "")
		rows = append(rows, indicator("treasury-curve", "econ:treasury", "U.S. Treasury daily par yield curve", text, "U.S. Department of the Treasury", link, date, values))
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Date > rows[j].Date })
	if len(rows) == 0 {
		return nil, errNoTreasury
	}
	if len(rows) > 30 {
		rows = rows[:30]
	}
	return rows, nil
}

const nyFedAPI = "https://markets.newyorkfed.org/api/rates/unsecured/effr/last/5.json"

func fetchFedFunds(ctx context.Context) ([]reference, error) {
	b, err := publicData(ctx, nyFedAPI)
	if err != nil {
		return nil, err
	}
	return parseFedFunds(b)
}
func parseFedFunds(b []byte) ([]reference, error) {
	var d struct {
		RefRates []struct {
			EffectiveDate, Type                       string
			PercentRate, TargetRateFrom, TargetRateTo *float64
		}
	}
	if err := json.Unmarshal(b, &d); err != nil {
		return nil, err
	}
	sort.SliceStable(d.RefRates, func(i, j int) bool { return d.RefRates[i].EffectiveDate > d.RefRates[j].EffectiveDate })
	var rows []reference
	seen := map[string]bool{}
	for _, v := range d.RefRates {
		if v.Type != "EFFR" || !validDay(v.EffectiveDate) || v.PercentRate == nil || v.TargetRateFrom == nil || v.TargetRateTo == nil || *v.TargetRateFrom > *v.TargetRateTo {
			continue
		}
		rate, low, high := *v.PercentRate, *v.TargetRateFrom, *v.TargetRateTo
		text := fmt.Sprintf("For %s the effective federal funds rate (EFFR) was %.2f%% and the reported target range was %.2f%% to %.2f%%. The EFFR is the volume-weighted median of reported overnight federal funds transactions. The FOMC sets the policy target range.", v.EffectiveDate, rate, low, high)
		if seen[v.EffectiveDate] {
			return nil, errors.New("duplicate effective date")
		}
		seen[v.EffectiveDate] = true
		rows = append(rows, indicator("fedfunds", "econ:fedfunds", "Effective federal funds rate and FOMC target range", text, "Federal Reserve Bank of New York", nyFedAPI, v.EffectiveDate, map[string]float64{"effective": rate, "lower": low, "upper": high}))
	}
	if len(rows) > 0 {
		return rows, nil
	}
	return nil, errors.New("no dated EFFR with a matching target range")
}

const ecbFX = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml"

func fetchFX(ctx context.Context) ([]reference, error) {
	b, err := publicData(ctx, ecbFX)
	if err != nil {
		return nil, err
	}
	return parseFX(b)
}
func parseFX(b []byte) ([]reference, error) {
	var d struct {
		Days []struct {
			Day  string `xml:"time,attr"`
			Rows []struct {
				Code string `xml:"currency,attr"`
				Rate string `xml:"rate,attr"`
			} `xml:"Cube"`
		} `xml:"Cube>Cube"`
	}
	if err := feedDecoder(b).Decode(&d); err != nil {
		return nil, err
	}
	sort.SliceStable(d.Days, func(i, j int) bool { return d.Days[i].Day > d.Days[j].Day })
	var rows []reference
	seen := map[string]bool{}
	for _, day := range d.Days {
		if !validDay(day.Day) {
			continue
		}
		vals := map[string]float64{"EUR": 1}
		for _, r := range day.Rows {
			if len(r.Code) != 3 || strings.Trim(r.Code, "ABCDEFGHIJKLMNOPQRSTUVWXYZ") != "" {
				continue
			}
			value, ok := finiteNumber(r.Rate)
			if !ok || value <= 0 {
				continue
			}
			if _, already := vals[r.Code]; already {
				return nil, errors.New("duplicate ECB currency")
			}
			vals[r.Code] = value
		}
		if vals["USD"] <= 0 || len(vals) < 3 {
			continue
		}
		text := fmt.Sprintf("The ECB's %s reference table quotes currency units per euro, including %.4f U.S. dollars per euro. To convert from currency A to B, multiply the amount by (B per euro) / (A per euro), using both rates from the same date. These are indicative reference rates.", day.Day, vals["USD"])
		if seen[day.Day] {
			return nil, errors.New("duplicate ECB observation date")
		}
		seen[day.Day] = true
		rows = append(rows, indicator("ecb-fx", "econ:fx", "ECB daily foreign exchange reference rates", text, "European Central Bank", ecbFX, day.Day, vals))
		if len(rows) >= 30 {
			break
		}
	}
	if len(rows) > 0 {
		return rows, nil
	}
	return nil, errors.New("no usable daily ECB table")
}
