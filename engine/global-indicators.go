package main

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

const onsRoot = "https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/"
const euroBase = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr"
const bisData = "https://stats.bis.org/api/v1/data/BIS,WS_CBPOL,1.0/M."

type globalMeasure struct{ code, group, title, unit string }

var globalMeasures = map[string]globalMeasure{
	"growth": {"NY.GDP.MKTP.KD.ZG", "econ:world-growth", "annual real GDP growth", "percent change from the previous year"},
	"prices": {"FP.CPI.TOTL.ZG", "econ:world-prices", "annual consumer price inflation", "percent change in the annual consumer price index"},
	"trade":  {"NE.TRD.GNFS.ZS", "econ:world-trade", "trade as a share of GDP", "exports plus imports of goods and services as a percent of GDP"},
}

func geographic(r reference, region, name string) reference {
	r.Details.Region = region
	r.Details.RegionName = name
	return r
}
func validMonth(s string) bool {
	d, e := time.Parse("2006-01", s)
	return e == nil && !d.After(time.Now().UTC())
}
func readWorld(m string) func(context.Context) ([]reference, error) {
	return func(ctx context.Context) ([]reference, error) {
		year := time.Now().UTC().Year()
		meas := globalMeasures[m]
		q := url.Values{"format": {"json"}, "source": {"2"}, "date": {fmt.Sprintf("%d:%d", year-3, year)}, "per_page": {"2000"}}
		b, e := publicData(ctx, "https://api.worldbank.org/v2/country/all/indicator/"+meas.code+"?"+q.Encode())
		if e != nil {
			return nil, e
		}
		return parseWorldIndicator(m, b)
	}
}
func parseWorldIndicator(measure string, b []byte) ([]reference, error) {
	m, ok := globalMeasures[measure]
	if !ok {
		return nil, errors.New("unknown World Bank measure")
	}
	var pair []json.RawMessage
	if e := json.Unmarshal(b, &pair); e != nil || len(pair) != 2 {
		return nil, errors.New("missing World Bank data page")
	}
	var meta struct {
		Page, Pages, Total int
		Source             string `json:"sourceid"`
		Updated            string `json:"lastupdated"`
	}
	if e := json.Unmarshal(pair[0], &meta); e != nil || meta.Page != 1 || meta.Pages != 1 || meta.Source != "2" || !validDay(meta.Updated) {
		return nil, errors.New("unexpected WDI edition or incomplete pagination")
	}
	var values []struct {
		Indicator, Country struct{ ID, Value string }
		ISO3               string `json:"countryiso3code"`
		Date               string
		Value              *float64
	}
	if e := json.Unmarshal(pair[1], &values); e != nil || len(values) != meta.Total {
		return nil, errors.New("incomplete WDI rows")
	}
	var rows []reference
	seen := map[string]bool{}
	for _, x := range values {
		if x.Indicator.ID != m.code {
			return nil, errors.New("unexpected World Bank indicator")
		}
		if x.Value == nil || x.Country.Value == "" || len(x.ISO3) != 3 || len(x.Country.ID) != 2 {
			continue
		}
		year, e := strconv.Atoi(x.Date)
		if e != nil || len(x.Date) != 4 || year < 1900 || year > time.Now().UTC().Year() {
			continue
		}
		region := x.Country.ID
		switch x.ISO3 {
		case "WLD":
			region = "WORLD"
		case "EMU":
			region = "XM"
		case "EUU":
			region = "EU"
		}
		metric := "wdi-" + measure + "." + region
		if seen[metric+x.Date] {
			return nil, errors.New("duplicate WDI economy and year")
		}
		seen[metric+x.Date] = true
		// WDI data pages use the provider's two-character location code, including for aggregates.
		link := "https://data.worldbank.org/indicator/" + m.code + "?locations=" + url.QueryEscape(x.Country.ID)
		body := fmt.Sprintf("The World Bank's World Development Indicators report %s's %s as %.3f%% for %s. Unit: %s. These are annual observations. The data table lists %s as its update date.", x.Country.Value, m.title, *x.Value, x.Date, m.unit, meta.Updated)
		r := indicator(metric, m.group, x.Country.Value+" · "+m.title, body, "World Bank · World Development Indicators", link, x.Date, map[string]float64{"rate": *x.Value})
		rows = append(rows, geographic(r, region, x.Country.Value))
	}
	if len(rows) == 0 {
		return nil, errors.New("no dated WDI observations")
	}
	return rows, nil
}

func readONS(series string) func(context.Context) ([]reference, error) {
	return func(ctx context.Context) ([]reference, error) {
		b, e := publicData(ctx, onsRoot+strings.ToLower(series)+"/mm23/data")
		if e != nil {
			return nil, e
		}
		return parseONS(series, b)
	}
}
func parseONS(series string, b []byte) ([]reference, error) {
	var table struct {
		URI         string
		Description struct{ CDID, Unit, DatasetID, Title, KeyNote string }
		Months      []struct{ Year, Month, Value, SourceDataset string }
	}
	if e := json.Unmarshal(b, &table); e != nil {
		return nil, e
	}
	d := table.Description
	id := strings.ToLower(series)
	if (series != "D7G7" && series != "L55O") || d.CDID != series || d.Unit != "%" || !strings.EqualFold(d.DatasetID, "MM23") || table.URI != "/economy/inflationandpriceindices/timeseries/"+id+"/mm23" {
		return nil, errors.New("wrong ONS series or unit")
	}
	measure, group, label := "cpi", "econ:uk-cpi", "Consumer Prices Index (CPI)"
	if series == "L55O" {
		measure, group, label = "cpih", "econ:uk-cpih", "CPI including owner occupiers’ housing costs (CPIH)"
	}
	if !strings.HasPrefix(d.Title, strings.ToUpper(measure)+" ANNUAL RATE") || !strings.Contains(d.KeyNote, "12 months") {
		return nil, errors.New("unexpected ONS measure")
	}
	var rows []reference
	seen := map[string]bool{}
	for _, x := range table.Months {
		date, e := time.Parse("2006 January", x.Year+" "+x.Month)
		if e != nil || date.After(time.Now().UTC()) || !strings.EqualFold(x.SourceDataset, "MM23") {
			continue
		}
		rate, ok := finiteNumber(x.Value)
		if !ok {
			continue
		}
		month := date.Format("2006-01")
		if seen[month] {
			return nil, errors.New("duplicate ONS month")
		}
		seen[month] = true
		body := fmt.Sprintf("The United Kingdom's %s changed by %.1f%% over the twelve months to %s, according to the Office for National Statistics.", label, rate, month)
		r := indicator("ons-"+measure+".GB", group, "UK "+label+" · twelve-month change", body, "UK Office for National Statistics", onsRoot+id+"/mm23", month, map[string]float64{"rate": rate})
		rows = append(rows, geographic(r, "GB", "United Kingdom"))
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Date > rows[j].Date })
	if len(rows) == 0 {
		return nil, errors.New("no ONS monthly rates")
	}
	if len(rows) > 24 {
		rows = rows[:24]
	}
	return rows, nil
}

var euroAreas = map[string]string{"EA": "euro area", "EU27_2020": "European Union", "DE": "Germany", "ES": "Spain", "FR": "France", "IT": "Italy"}

func fetchEuroPrices(ctx context.Context) ([]reference, error) {
	q := url.Values{"coicop18": {"TOTAL"}, "unit": {"RCH_A"}, "lastTimePeriod": {"12"}}
	var keys []string
	for k := range euroAreas {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		q.Add("geo", k)
	}
	b, e := publicData(ctx, euroBase+"?"+q.Encode())
	if e != nil {
		return nil, e
	}
	return parseEuroPrices(b)
}
func parseEuroPrices(b []byte) ([]reference, error) {
	type dimension struct {
		Category struct{ Index map[string]int }
	}
	var table struct {
		Class, Source string
		ID            []string
		Size          []int
		Dimension     map[string]dimension
		Value         map[string]*float64
		Status        map[string]string
		Extension     struct{ ID string }
	}
	if e := json.Unmarshal(b, &table); e != nil {
		return nil, e
	}
	if table.Class != "dataset" || table.Source != "ESTAT" || !strings.EqualFold(table.Extension.ID, "prc_hicp_minr") || strings.Join(table.ID, ",") != "freq,unit,coicop18,geo,time" || len(table.Size) != 5 {
		return nil, errors.New("unexpected Eurostat dataset dimensions")
	}
	for col, val := range map[string]string{"freq": "M", "unit": "RCH_A", "coicop18": "TOTAL"} {
		vals := table.Dimension[col].Category.Index
		idx, ok := vals[val]
		if !ok || len(vals) != 1 || idx != 0 {
			return nil, errors.New("wrong Eurostat frequency, measure or index")
		}
	}
	if table.Size[0] != 1 || table.Size[1] != 1 || table.Size[2] != 1 {
		return nil, errors.New("unexpected Eurostat selection")
	}
	countries, months := table.Dimension["geo"].Category.Index, table.Dimension["time"].Category.Index
	if len(countries) != table.Size[3] || len(months) != table.Size[4] {
		return nil, errors.New("incomplete Eurostat dimensions")
	}
	seenGeo := map[int]bool{}
	for code, i := range countries {
		if _, ok := euroAreas[code]; !ok || i < 0 || i >= len(countries) || seenGeo[i] {
			return nil, errors.New("unexpected Eurostat geography")
		}
		seenGeo[i] = true
	}
	seenMonth := map[int]bool{}
	for _, i := range months {
		if i < 0 || i >= len(months) || seenMonth[i] {
			return nil, errors.New("unexpected Eurostat time index")
		}
		seenMonth[i] = true
	}
	var rows []reference
	for code, ci := range countries {
		region := code
		if code == "EA" {
			region = "XM"
		} else if code == "EU27_2020" {
			region = "EU"
		}
		for period, ti := range months {
			key := strconv.Itoa(ci*len(months) + ti)
			number := table.Value[key]
			if !validMonth(period) || number == nil {
				continue
			}
			flag := strings.Fields(table.Status[key])
			stage := "published observation"
			if len(flag) > 0 {
				stage = "Eurostat status " + strings.Join(flag, ", ")
				for _, v := range flag {
					if v == "e" {
						stage = "estimate"
					} else if v == "p" {
						stage = "provisional"
					}
				}
			}
			body := fmt.Sprintf("Eurostat's all-items Harmonised Index of Consumer Prices for %s changed by %.1f%% over twelve months to %s. Publication status: %s.", euroAreas[code], *number, period, stage)
			link := euroBase + "?" + url.Values{"coicop18": {"TOTAL"}, "unit": {"RCH_A"}, "geo": {code}}.Encode()
			r := indicator("hicp."+region, "econ:euro-prices", euroAreas[code]+" · HICP annual inflation", body, "Eurostat", link, period, map[string]float64{"rate": *number})
			r.Details.Stage = stage
			rows = append(rows, geographic(r, region, euroAreas[code]))
		}
	}
	if len(rows) == 0 {
		return nil, errors.New("no dated Eurostat rates")
	}
	return rows, nil
}

func fetchBISRates(ctx context.Context) ([]reference, error) {
	q := url.Values{"startPeriod": {fmt.Sprintf("%04d-01", time.Now().UTC().Year()-1)}, "format": {"csv"}}
	b, e := publicData(ctx, bisData+"?"+q.Encode())
	if e != nil {
		return nil, e
	}
	return parseBIS(b)
}
func parseBIS(b []byte) ([]reference, error) {
	records, e := csv.NewReader(bytes.NewReader(b)).ReadAll()
	if e != nil || len(records) < 2 {
		return nil, errors.New("invalid BIS CSV")
	}
	index := map[string]int{}
	for i, k := range records[0] {
		if _, found := index[k]; found {
			return nil, errors.New("duplicate BIS header")
		}
		index[k] = i
	}
	for _, k := range []string{"FREQ", "REF_AREA", "UNIT_MEASURE", "UNIT_MULT", "TIME_PERIOD", "OBS_VALUE", "OBS_STATUS", "TITLE", "SOURCE_REF"} {
		if _, ok := index[k]; !ok {
			return nil, errors.New("missing BIS field")
		}
	}
	var rows []reference
	seen := map[string]bool{}
	for _, rec := range records[1:] {
		field := func(k string) string { return strings.TrimSpace(rec[index[k]]) }
		if field("FREQ") != "M" || field("UNIT_MEASURE") != "368" || field("UNIT_MULT") != "0" {
			return nil, errors.New("unexpected BIS frequency or unit")
		}
		code, period := field("REF_AREA"), field("TIME_PERIOD")
		if len(code) != 2 || !validMonth(period) || period >= time.Now().UTC().Format("2006-01") {
			continue
		}
		rate, ok := finiteNumber(field("OBS_VALUE"))
		if !ok {
			continue
		}
		status := field("OBS_STATUS")
		if status != "A" && status != "P" && status != "E" {
			continue
		}
		if seen[code+period] {
			return nil, errors.New("duplicate BIS rate")
		}
		seen[code+period] = true
		title := field("TITLE")
		name := strings.TrimSuffix(strings.TrimPrefix(title, "Central bank policy rates - "), " - Monthly - End of period")
		if name == "" || name == title {
			continue
		}
		stage := "monthly observation"
		if status == "P" {
			stage = "provisional"
		} else if status == "E" {
			stage = "estimate"
		}
		publisher := "Bank for International Settlements"
		if src := field("SOURCE_REF"); src != "" {
			publisher += " · " + clipText(src, 90)
		}
		body := fmt.Sprintf("For %s, BIS records a central bank policy rate of %.4g percent at the end of %s. Monthly observations refer to the last business day. The instrument and use of a target or range depend on the central bank. Publication status: %s.", name, rate, period, stage)
		link := "https://data.bis.org/topics/CBPOL/BIS%2CWS_CBPOL%2C1.0/M." + code
		r := indicator("bis-policy."+code, "econ:bis-rates", name+" · end-of-month policy rate", body, publisher, link, period, map[string]float64{"rate": rate})
		r.Details.Stage = stage
		rows = append(rows, geographic(r, code, name))
	}
	if len(rows) == 0 {
		return nil, errors.New("no usable monthly BIS observations")
	}
	return rows, nil
}

// SGS 432 is the annualized target set by Copom. The series may contain
// prospective entries, so limit observations to the date already reached in Brazil.
const selicBase = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados"

func fetchSelicTarget(ctx context.Context) ([]reference, error) {
	b, err := publicData(ctx, selicBase+"/ultimos/14?formato=json")
	if err != nil {
		return nil, err
	}
	return parseSelicTarget(b, time.Now())
}

func parseSelicTarget(b []byte, now time.Time) ([]reference, error) {
	var data []struct{ Data, Valor string }
	if err := json.Unmarshal(b, &data); err != nil {
		return nil, err
	}
	zone, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		return nil, errors.New("São Paulo time zone is unavailable")
	}
	last := now.In(zone).Format(time.DateOnly)
	seen := make(map[string]float64)
	var rows []reference
	for _, v := range data {
		effective, err := time.Parse("02/01/2006", v.Data)
		value, ok := finiteNumber(v.Valor)
		if err != nil || !ok {
			return nil, errors.New("invalid SGS 432 date or rate")
		}
		period := effective.Format(time.DateOnly)
		if period > last {
			continue
		}
		if previous, exists := seen[period]; exists {
			if previous != value {
				return nil, errors.New("conflicting SGS 432 rates for one date")
			}
			continue
		}
		seen[period] = value
		link := selicBase + "?" + url.Values{"dataInicial": {v.Data}, "dataFinal": {v.Data}, "formato": {"json"}}.Encode()
		body := fmt.Sprintf("Brazil’s Copom Selic target was %s%% per year on %s, according to Banco Central do Brasil.", strconv.FormatFloat(value, 'f', -1, 64), period)
		r := indicator("selic-target.BR", "econ:bcb-selic", "Brazil · Copom Selic policy target", body, "Banco Central do Brasil · SGS 432", link, period, map[string]float64{"rate": value})
		r.Details.Stage = "daily policy target"
		rows = append(rows, geographic(r, "BR", "Brazil"))
	}
	if len(rows) == 0 {
		return nil, errors.New("no effective SGS 432 target observations")
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Date > rows[j].Date })
	return rows, nil
}
