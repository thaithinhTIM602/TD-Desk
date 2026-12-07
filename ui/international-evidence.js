import {
  availableBy,
  asOfDay,
  asOfStamp,
  dataAgeNote,
  periodRequested,
  selectMetric,
} from "./economic-evidence.js";

const aliases = {
  US: ["United States of America", "United States", "U.S.", "USA", "American"],
  GB: ["United Kingdom", "U.K.", "UK", "Britain", "British"],
  XM: ["euro area", "eurozone", "euro zone", "ECB"],
  EU: ["European Union", "EU27", "EU"],
  VN: ["Viet Nam", "Vietnam", "Vietnamese"],
  JP: ["Japan", "Japanese", "Bank of Japan", "BOJ"],
  CN: ["China", "Chinese", "mainland China"],
  HK: ["Hong Kong", "HKEX"],
  TW: ["Taiwan", "Taiwanese"],
  KR: ["South Korea", "Republic of Korea", "Korean"],
  SG: ["Singapore", "Singaporean"],
  IN: ["India", "Indian", "Reserve Bank of India"],
  BR: ["Brazil", "Brazilian", "Selic", "Copom", "Banco Central do Brasil"],
  MX: ["Mexico", "Mexican"],
  CA: ["Canada", "Canadian"],
  AU: ["Australia", "Australian", "RBA"],
  DE: ["Germany", "German"],
  FR: ["France", "French"],
  ES: ["Spain", "Spanish"],
  IT: ["Italy", "Italian"],
  CH: ["Switzerland", "Swiss"],
  ID: ["Indonesia", "Indonesian"],
  ZA: ["South Africa", "South African"],
  AR: ["Argentina", "Argentine"],
  TR: ["Türkiye", "Turkey", "Turkish"],
  PH: ["Philippines", "Philippine"],
  TH: ["Thailand", "Thai"],
  SA: ["Saudi Arabia", "Saudi"],
  RU: ["Russia", "Russian"],
  NZ: ["New Zealand"],
  WORLD: [
    "worldwide",
    "world economy",
    "global economy",
    "global aggregate",
    "world aggregate",
    "world GDP",
    "world trade",
    "global GDP",
  ],
  CD: ["Democratic Republic of the Congo", "DR Congo"],
  CG: ["Republic of the Congo"],
  AE: ["United Arab Emirates", "UAE"],
  EG: ["Egypt", "Egyptian"],
  IR: ["Iran", "Iranian"],
  VE: ["Venezuela", "Venezuelan"],
  LA: ["Laos", "Lao PDR"],
};
const canonical = (s) =>
  String(s || "")
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bu\.s\.(?:a\.)?/g, "usa")
    .replace(/\bu\.k\./g, "uk")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const display = (id, items) =>
  ({
    US: "United States",
    GB: "United Kingdom",
    XM: "euro area",
    EU: "European Union",
    VN: "Vietnam",
    KR: "South Korea",
    WORLD: "World",
  })[id] ||
  items.find((r) => r.details?.region === id)?.details?.regionName ||
  aliases[id]?.[0] ||
  id;
export function regionsIn(q, items) {
  // A publisher name can itself contain a country or regional series label.
  const geography = String(q || "").replace(
    /\b(?:World Bank(?: Group)?|World Development Indicators|International Monetary Fund|Bank for International Settlements)\b/gi,
    " ",
  );
  const text = " " + canonical(geography) + " ",
    matched = new Map();
  const add = (id, name) => {
    const x = canonical(name);
    if (x.length < 2 || x === "us" || !text.includes(" " + x + " ")) return;
    if (!matched.has(id)) matched.set(id, text.indexOf(" " + x + " "));
  };
  for (const [id, names] of Object.entries(aliases))
    for (const name of names) add(id, name);
  if (/\bUS\b/.test(q) && !matched.has("US"))
    matched.set("US", q.search(/\bUS\b/));
  const names = new Set();
  for (const r of items) {
    const d = r.details;
    if (
      !d?.region ||
      names.has(d.region + "|" + d.regionName) ||
      !d.regionName ||
      d.regionName.length < 4
    )
      continue;
    names.add(d.region + "|" + d.regionName);
    add(d.region, d.regionName);
  }
  // A full qualified name is more specific than a country word inside its name.
  if (
    /democratic republic of (?:the )?congo/i.test(geography) &&
    !/(?:and|versus|vs) (?:the )?republic of (?:the )?congo/i.test(geography)
  )
    matched.delete("CG");
  if (/north korea/i.test(q)) {
    matched.delete("KR");
    add("KP", "North Korea");
  }
  if (
    /(?:hong kong|taiwan),? china/i.test(q) &&
    !/(?:and|versus|vs\.?) china/i.test(q)
  )
    matched.delete("CN");
  return [...matched.keys()].sort((a, b) => matched.get(a) - matched.get(b));
}
const namedTable = /\b(?:world bank|world development indicators?|wdi)\b/i;
const duringYear =
  /\b(?:annual average|calendar year|full.year|annual data|annual gdp|annual real gdp|annual economic growth|annual trade|annual series)\b/i;
const concept =
  /\b(?:define|quiz me|practice question|difference between|how (?:do I|do you|to|is .+?) (?:calculate|measure)|hypothetical|assume|suppose)\b/i;
const fresh =
  /\b(?:latest|current|now|today|as of|most recent|recent|last available|saved|available|what (?:is|was|are|were)|how (?:high|low|much|fast)|compare|report(?:ed)?|give|show)\b/i;
const analytic =
  /\b(?:why|affect\w*|impact\w*|caus\w*|predict\w*|forecast\w*|investment advice|portfolio|should i|policy implication|argue|analy[sz]\w*)\b/i;
const format = (v) =>
  Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
export function internationalEvidence(q, state, now = new Date()) {
  const items = state.items || [],
    saved = [...items, ...(state.releaseHistory || [])];
  const countries = regionsIn(q, items),
    annual = namedTable.test(q) || duringYear.test(q);
  const day = asOfStamp(q) || asOfDay(q),
    period = periodRequested(q, now);
  const inflation = /\b(?:inflation|cpi|cpih|hicp|consumer prices?)\b/i.test(q),
    gdp = /\b(?:gdp|gross domestic product|economic growth)\b/i.test(q);
  const policy =
    /\b(?:(?:central.bank|monetary|bank|overnight|policy|benchmark|repo) (?:policy )?(?:interest )?rates?|selic|cash rate|federal funds|fed funds|effr)\b/i.test(
      q,
    );
  const trade =
    /\btrade\b/i.test(q) &&
    /share of gdp|as (?:a |an )?(?:%|percent(?:age)?|share|proportion|fraction) of|trade.to.gdp|openness/i.test(
      q,
    );
  if (!inflation && !gdp && !policy && !trade) return null;
  const explicitGDPGrowth =
    /growth|grow|grew|change|expand|shrank|contract|annualiz|second estimate|advance estimate|third estimate|rate/i.test(
      q,
    );
  if (
    gdp &&
    !trade &&
    !explicitGDPGrowth &&
    !/per capita|nominal|market size|level/i.test(q) &&
    /\bwhat(?: is| was|’s|\x27s)\b/i.test(q) &&
    !inflation &&
    !policy
  ) {
    return {
      rows: [],
      answer:
        "Do you mean the size of GDP in currency units, or the percentage change in real GDP? The saved GDP series measures growth.",
      guidance: "Clarify the measure and unit before reporting a number.",
    };
  }
  if (
    !countries.length ||
    (countries.every((c) => c === "US") && !annual && !trade)
  )
    return null;
  if (
    (concept.test(q) && !fresh.test(q) && !period) ||
    (!fresh.test(q) && !period && !day && !annual)
  )
    return null;
  if (
    /\b(?:outlook|scenario|what if|assume|hypothetical|suppose|what would happen)\b/i.test(
      q,
    ) &&
    !namedTable.test(q) &&
    !period &&
    !/latest saved/i.test(q)
  )
    return null;
  const requested = [];
  if (inflation) requested.push("inflation");
  if ((gdp && !trade) || (gdp && trade && /GDP growth|growth rate/i.test(q)))
    requested.push("gdp");
  if (policy) requested.push("policy");
  if (trade) requested.push("trade");
  const crossPolicy=policy && countries.length>1;
  const directUS=/\b(?:EFFR|effective federal funds|effective fed funds|fed funds effective|federal funds target range)\b/i.test(q);
  const directBrazil=/\b(?:Copom|SGS 432|daily (?:Selic |policy )?target|Selic target)\b/i.test(q);
  const align=crossPolicy && /\b(?:common (?:reference )?(?:month|period)|same (?:calendar |reference )?(?:month|period)|like.for.like|apples.to.apples)\b/i.test(q);
  if(align && (directUS||directBrazil) && !/\bBIS\b/i.test(q))return {
    rows:[], answer:"For a same-month comparison I have BIS month-end policy rates. An effective overnight rate, daily target range or daily Copom target is a different measure. Which series should I compare?",guidance:"Respect the requested policy instrument."
  };
  let commonMonth="";
  if(align && !period){
    const allowed=new Map(countries.map(id=>[id,new Set()]));
    const ceiling=now.toISOString().slice(0,7);
    for(const row of saved){
      const d=row.details;
      if(d?.metric!=="bis-policy."+d?.region||!allowed.has(d.region)||!/^\d{4}-\d{2}$/.test(d.period)||d.period>ceiling||!availableBy(row,day))continue;
      allowed.get(d.region).add(d.period);
    }
    commonMonth=[...allowed.get(countries[0])].filter(m=>[...allowed.values()].every(months=>months.has(m))).sort().at(-1)||"";
    if(!commonMonth)return {rows:[],answer:"I don’t have a shared month of BIS policy-rate observations for all the named economies.",guidance:"A like-for-like comparison needs a common observation period."};
  }
  const output = [],
    rows = [],
    limits = [];
  const say = (row, text) => {
    const n = rows.push(row);
    output.push(text + " [" + n + "]");
  };
  for (const id of countries.slice(0, 8)) {
    const name = display(id, items);
    for (const type of requested) {
      let metric,
        label,
        annualSeries = false;
      if (type === "inflation") {
        const asksCPIH = /\bcpih\b/i.test(q),
          asksCPI = /\bcpi\b/i.test(q);
        if (
          id === "GB" &&
          asksCPIH &&
          asksCPI &&
          !annual &&
          !/\bcore\b/i.test(q)
        ) {
          for (const key of ["ons-cpi.GB", "ons-cpih.GB"]) {
            const row = selectMetric(key, saved, day, period, q);
            if (row) say(row, row.text);
            else
              limits.push(
                "There is no verified UK " +
                  (key.includes("cpih") ? "CPIH" : "CPI") +
                  " reading for the requested period.",
              );
          }
          continue;
        }
        if (/\b(?:core|producer|pce|ppi|retail prices index|rpi)\b/i.test(q)) {
          limits.push(
            "I don’t have the requested price index for " +
              name +
              " in these tables.",
          );
          continue;
        }
        const monthly =
          /\b(?:monthly change|month.over.month|month.on.month|one.month|m\/m)\b/i.test(
            q,
          );
        if (asksCPIH && !asksCPI && id !== "GB") {
          limits.push("The saved CPIH series covers the United Kingdom.");
          continue;
        }
        if (!annual && id === "US") {
          metric = monthly ? "cpi-mom" : "cpi-yoy";
        } else if (monthly) {
          limits.push(
            "I don’t have a month-to-month " +
              name +
              " inflation observation in these saved tables.",
          );
          continue;
        } else if (id === "GB" && !annual) {
          metric = /\bcpih\b/i.test(q) ? "ons-cpih.GB" : "ons-cpi.GB";
        } else if (
          ["XM", "EU", "DE", "ES", "FR", "IT"].includes(id) &&
          !annual
        ) {
          if (/\b(?:national cpi|domestic cpi)\b/i.test(q)) {
            limits.push(
              "For " +
                name +
                " I have Eurostat’s HICP. The national CPI is a different series.",
            );
            continue;
          }
          metric = "hicp." + id;
        } else {
          metric = "wdi-prices." + id;
          annualSeries = true;
          label = "annual consumer price inflation";
        }
      }
      if (type === "gdp") {
        if (
          /\b(?:per capita|nominal|level of gdp|size of|how large|forecast|projection)\b/i.test(
            q,
          )
        ) {
          limits.push(
            "The saved " +
              name +
              " GDP table measures real growth. I have no matching " +
              (/forecast|projection/i.test(q)
                ? "forecast"
                : "level or per-capita figure") +
              " here.",
          );
          continue;
        }
        if (id === "US" && !annual && (!period || !/^\d{4}$/.test(period))) {
          metric = "real-gdp";
        } else {
          annualSeries = true;
          metric = "wdi-growth." + id;
          label = "annual real GDP growth";
        }
      }
      if (type === "trade") {
        annualSeries = true;
        metric = "wdi-trade." + id;
        label = "exports plus imports of goods and services as a share of GDP";
      }
      if (type === "policy") {
        if (id === "BR" && /\b(?:effective|realized|realised|transaction[- ]weighted|actual overnight|overnight transactions?)\b/i.test(q)) {
          limits.push("Brazilian overnight transactions determine the effective Selic rate. The saved SGS 432 series is the Copom target. I don’t have the effective-rate series here.");
          continue;
        }
        if (id === "BR" && (countries.length === 1 || directBrazil && directUS) && !annual &&
            !/\b(?:BIS|month.end|end.of.month|monthly|annual average|year.end|yearly average)\b/i.test(q) &&
            (!period || /^\d{4}-\d{2}-\d{2}$/.test(period))) {
          const cutoff = new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
          }).formatToParts(now).reduce((parts, part) => ({...parts, [part.type]: part.value}), {});
          const last = [cutoff.year, cutoff.month, cutoff.day].join("-");
          const eligible = saved.filter(r => r.details?.metric === "selic-target.BR" &&
            r.details.period <= last && (!day || r.details.period <= day.slice(0, 10)) &&
            Number.isFinite(r.details.values?.rate));
          const target = selectMetric("selic-target.BR", eligible, day, period, q);
          if (target) {
            say(target, target.text);
            continue;
          }
          limits.push("I don’t have a saved Banco Central do Brasil daily target for " + (period || "that request") + ".");
          if (period || /\b(?:Copom|SGS|Selic target|target Selic|Banco Central do Brasil|Central Bank of Brazil|target only|daily target only)\b/i.test(q)) continue;
        }
        if (id === "US" && (!crossPolicy || directUS) && !/\b(?:BIS|month.end|end.of.month)\b/i.test(q))
          metric = "fedfunds";
        else metric = "bis-policy." + id;
      }
      if (
        annualSeries &&
        ((period && period.length !== 4) ||
          (/\b(?:last month|this month|monthly|q[1-4]|quarter(?:ly)?|monthly release)\b/i.test(
            q,
          ) &&
            !annual))
      ) {
        limits.push(
          "I only have an annual " +
            name +
            " series for that measure. It cannot supply the requested monthly or quarterly reading.",
        );
        continue;
      }
      const row = selectMetric(metric, saved, day, type==="policy" && commonMonth ? commonMonth : period, q);
      if (!row) {
        limits.push(
          "No saved " +
            name +
            " " +
            type +
            " observation matches " +
            (period || "that request") +
            (day ? " using data captured by " + day + (day.length===10?" (local calendar date)":"") : "") +
            ".",
        );
        continue;
      }
      const d = row.details,
        v = d.values || {};
      if (annualSeries) {
        say(
          row,
          name +
            "’s " +
            label +
            " was " +
            format(v.rate) +
            "% in " +
            d.period +
            " (World Bank annual series).",
        );
      } else if (metric.startsWith("bis-policy.")) {
        say(
          row,
          "At the end of " +
            d.period +
            ", the BIS policy-rate series for " +
            name +
            " was " +
            format(v.rate) +
            "%. The observation is for the last business day of that month.",
        );
      } else say(row, row.text);
    }
  }
  const monthlyPolicy=rows.filter(r=>r.details?.metric?.startsWith("bis-policy."));
  if(new Set(monthlyPolicy.map(r=>r.details.period)).size>1)limits.push("These observations come from different months. Ask for the latest common month to compare the same period.");
  if(crossPolicy && monthlyPolicy.length && rows.some(r=>["fedfunds","selic-target.BR"].includes(r.details?.metric)))limits.push("The daily observation and the BIS month-end series use different frequencies.");
  if (annualSeriesMismatch(rows))
    limits.push(
      "The latest observations cover different years. A like-for-like comparison needs a shared year.",
    );
  if (countries.length > 8)
    limits.push("This response covers the first eight named economies.");
  if (
    rows.some((r) => r.details.metric.startsWith("wdi-")) &&
    !annual &&
    !/^\d{4}$/.test(period)
  )
    limits.push(
      "The latest saved World Bank reading is annual. It does not establish a current monthly rate.",
    );
  const age = dataAgeNote(q, rows, now);
  if (age) limits.push(age);
  const note = [...new Set(limits)].join(" ");
  const explanatory = analytic.test(q) && rows.length > 0;
  return {
    rows,
    answer: explanatory ? "" : [...output, note].filter(Boolean).join("\n\n"),
    guidance: [
      note,
      "Keep the jurisdiction, measure, unit and date. The Brazilian daily policy target and effective overnight rate are different series. Distinguish an annual World Bank series, twelve-month inflation in a specific month, and a flash estimate. A BIS end-of-month rate is dated.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}
function annualSeriesMismatch(rows) {
  return (
    new Set(
      rows
        .filter((r) => r.details.metric.startsWith("wdi-"))
        .map((r) => r.details.period),
    ).size > 1
  );
}
