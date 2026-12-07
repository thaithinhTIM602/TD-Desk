package main

import (
	"reflect"
	"sort"
	"strings"
)

func firstEvidence(r reference) string {
	if r.Details == nil {
		return ""
	}
	if r.Details.FirstSeen != "" {
		return r.Details.FirstSeen
	}
	return r.Details.Retrieved
}
func sameObservation(a, b reference) bool {
	if a.Details == nil || b.Details == nil || a.Details.Metric != b.Details.Metric || a.Details.Period != b.Details.Period {
		return false
	}
	// A WDI metadata update can cover the entire database with no change to this economy.
	return a.URL == b.URL && (a.Text == b.Text || strings.HasPrefix(a.Details.Metric, "wdi-")) && a.Details.Stage == b.Details.Stage && reflect.DeepEqual(a.Details.Values, b.Details.Values)
}
func laterObservation(a, b reference) bool {
	x, y := a.Details, b.Details
	if x.Period != y.Period {
		return x.Period > y.Period
	}
	if x.Published != "" && y.Published != "" && x.Published != y.Published {
		return x.Published > y.Published
	}
	if firstEvidence(a) != firstEvidence(b) {
		return firstEvidence(a) > firstEvidence(b)
	}
	return x.Retrieved > y.Retrieved
}

// Sort before coalescing. A value can be revised from A to B and then back to A.
// Only identical adjacent versions can share a first-captured timestamp.
func compactSeries(rows []reference) []reference {
	sort.SliceStable(rows, func(i, j int) bool { return laterObservation(rows[i], rows[j]) })
	kept := make([]reference, 0, len(rows))
	for _, row := range rows {
		if len(kept) > 0 && sameObservation(kept[len(kept)-1], row) {
			last := &kept[len(kept)-1]
			d := *last.Details
			when := firstEvidence(row)
			if when != "" && (d.FirstSeen == "" || when < d.FirstSeen) {
				d.FirstSeen = when
			}
			if row.Details.Retrieved > d.Retrieved {
				d.Retrieved = row.Details.Retrieved
			}
			last.Details = &d
			continue
		}
		kept = append(kept, row)
	}
	if len(kept) > 33 {
		kept = kept[:33]
	}
	return kept
}
func arrangeSeries(rows []reference) ([]reference, []reference) {
	groups := map[string][]reference{}
	for _, row := range rows {
		if row.Details != nil && row.Details.Metric != "" {
			id := row.Details.Metric
			groups[id] = append(groups[id], row)
		}
	}
	ids := make([]string, 0, len(groups))
	for id := range groups {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	current := make([]reference, 0, len(ids))
	var earlier []reference
	for _, id := range ids {
		versions := compactSeries(groups[id])
		current = append(current, versions[0])
		earlier = append(earlier, versions[1:]...)
	}
	return current, earlier
}
func recordIndicators(incoming, previous []reference, history *[]reference) []reference {
	affected := map[string]bool{}
	rows := make([]reference, 0, len(incoming)+len(previous))
	for _, r := range previous {
		if r.Details != nil {
			affected[r.Details.Metric] = true
			rows = append(rows, r)
		}
	}
	for _, r := range incoming {
		if r.Details == nil || r.Details.Metric == "" || r.Details.Period == "" {
			continue
		}
		d := *r.Details
		d.FirstSeen = d.Retrieved
		r.Details = &d
		affected[d.Metric] = true
		rows = append(rows, r)
	}
	var other []reference
	for _, r := range *history {
		if r.Details == nil {
			continue
		}
		if affected[r.Details.Metric] {
			rows = append(rows, r)
		} else {
			other = append(other, r)
		}
	}
	current, archive := arrangeSeries(rows)
	*history = append(other, archive...)
	return current
}
