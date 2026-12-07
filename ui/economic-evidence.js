import {cutoffDate,dateText,evidenceDay} from "./evidence-calendar.js";
import { curveEvidence } from "./curve-evidence.js";
// All numeric answers below use values in the publisher record selected for this turn.
const num = (x, d = 2) =>
  Number(x).toLocaleString("en-US", { maximumFractionDigits: d });
const pct = (x) => num(x, 2) + "%";
const dateName = (v) =>
  new Date(v + "T12:00:00Z").toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
const monthName = (v) =>
  new Date(v + "-01T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const months = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
export function asOfStamp(q) {
  return cutoffDate(q)?.stamp || "";
}
export function asOfDay(q) {
  const cutoff=cutoffDate(q);
  return !cutoff || cutoff.issue ? "" : cutoff.stamp?.slice(0,10) || cutoff.day || "";
}
export function periodRequested(q, now = new Date()) {
  const cutoff=cutoffDate(q);
  const clean=cutoff ? q.slice(0,cutoff.at)+" "+q.slice(cutoff.end) : q;
  const quarter = clean.match(
    /\b(?:q([1-4])|(first|second|third|fourth) quarter)\s*(?:of\s*)?(20\d{2}|19\d{2})\b/i,
  );
  if (quarter)
    return (
      quarter[3] +
      " Q" +
      (quarter[1] ||
        ["first", "second", "third", "fourth"].indexOf(
          quarter[2].toLowerCase(),
        ) + 1)
    );
  const literal=clean.match(new RegExp("\\b("+dateText+")\\b","i"));
  if(literal)return evidenceDay(literal[1]).day;
  const relative = clean.match(
    /\b(this|last|previous) (month|quarter|year)\b/i,
  );
  if (relative) {
    const shift = relative[1].toLowerCase() === "this" ? 0 : -1;
    const kind = relative[2].toLowerCase();
    const y = now.getFullYear(),
      m = now.getMonth();
    if (kind === "year") return String(y + shift);
    const calendar = new Date(
      y,
      kind === "quarter" ? 3 * (Math.floor(m / 3) + shift) : m + shift,
      1,
    );
    return kind === "quarter"
      ? calendar.getFullYear() +
          " Q" +
          (Math.floor(calendar.getMonth() / 3) + 1)
      : calendar.getFullYear() +
          "-" +
          String(calendar.getMonth() + 1).padStart(2, "0");
  }
  const iso = clean.match(/\b(?:19|20)\d{2}-\d{2}(?:-\d{2})?\b/);
  if (iso) return iso[0];
  const month = clean
    .toLowerCase()
    .match(
      new RegExp(
        "\\b(" + months.join("|") + ")\\s+(?:of\\s+)?((?:19|20)\\d{2})\\b",
      ),
    );
  if (month)
    return (
      month[2] + "-" + String(months.indexOf(month[1]) + 1).padStart(2, "0")
    );
  const year = clean.match(/\b(?:in|for|during|from)\s+((?:19|20)\d{2})\b/);
  return year?.[1] || "";
}
const current =
  /\b(?:latest|today|now|recent|current(?! account| ratio| liabilities| yield)|currently|saved|this (?:month|quarter|week)|last (?:month|quarter|week)|actual|released|posted|as of|published|observation|print)\b/i;
const subjectPatterns = [
  ["unemployment", /\b(?:unemployment(?: rate)?|jobless rate|unrate|u-3)\b/i],
  [
    "fedfunds",
    /\b(?:effr|federal funds|fed funds|fomc.{0,15}target|fed(?:'s|’s)? (?:target|policy|interest) rate)\b/i,
  ],
  [
    "treasury-curve",
    /\b(?:2s10s|10s2s|treasury (?:par )?(?:yield|curve|spread)|(?:\d+|one|two|three|five|six|seven|ten|twenty|thirty)[ -](?:year|month).{0,45}(?:treasur|yield|spread)|yield curve)\b/i,
  ],
  ["real-gdp", /\b(?:gdp|gross domestic product)\b/i],
];
const currencyAliases = {
  USD: [
    "us dollars",
    "us dollar",
    "u.s. dollars",
    "u.s. dollar",
    "american dollars",
    "american dollar",
  ],
  EUR: ["euros", "euro"],
  JPY: ["japanese yen", "yen"],
  GBP: ["pounds sterling", "british pounds", "british pound", "sterling"],
  CAD: ["canadian dollars", "canadian dollar"],
  AUD: ["australian dollars", "australian dollar"],
  CNY: ["chinese yuan", "yuan", "renminbi"],
  HKD: ["hong kong dollars", "hong kong dollar"],
  SGD: ["singapore dollars", "singapore dollar"],
  VND: ["vietnamese dong", "dong"],
  INR: ["indian rupees", "indian rupee"],
  BRL: ["brazilian reais", "brazilian real"],
  CHF: ["swiss francs", "swiss franc"],
  MXN: ["mexican pesos", "mexican peso"],
  KRW: ["korean won"],
  NZD: ["new zealand dollars", "new zealand dollar"],
};
const foreign =
  /\b(?:u\.?k\.?|britain|british|canad\w*|china|chinese|japan\w*|tokyo|hong kong|vietnam\w*|viet nam|india\w*|brazil\w*|euro ?(?:area|zone)|eu|europe\w*|ukraine|russia\w*|korea\w*|mexic\w*|german\w*|french|france|australia\w*|turk\w*|singapore|argentin\w*|indones\w*|spain|spanish|italy|italian|south africa|worldwide|global)\b/i;
const unitedStates =
  /\b(?:u\.?s\.?a?\b|united states|american|treasury|federal funds|fomc|bls|bea)\b/i;
const complexity =
  /\b(?:why|affect\w*|impact\w*|impli\w*|cause\w*|predict\w*|forecast\w*|analy[sz]\w*|essay|argue|investment advice|portfolio|tradeoff|trend|historical series|backtest|regress\w*|explain (?:why|how|the theory)|what (?:would|could|if)|what does .+ mean|should i|breakdown)\b/i;
const historicalGeneral =
  /\b(?:in the (?:19|20)\d0s|historical series|historical average|past decade|last decade|since (?:19|20)\d{2}|between (?:19|20)\d{2})\b/i;
function fxQuestion(q) {
  const capital = q.toUpperCase();
  if (
    !/\b(?:convert|reference rate|exchange rate|cross.rate|currency conversion|how many|how much|worth|to|in)\b/i.test(
      q,
    ) &&
    !/[A-Z]{3}\s*\/\s*[A-Z]{3}/.test(capital)
  )
    return null;
  if (
    /\b(?:portfolio|stock rose|local return|forward rate|interest parity|real exchange rate|appreciat|depreciat|strengthen|weaken|was .* and now|from \d+(?:\.\d+)? to \d+)\b/i.test(
      q,
    )
  )
    return null;
  let clean = q.replace(/U\.S\./gi, "US");
  for (const [cc, aliases] of Object.entries(currencyAliases)) {
    for (const alias of aliases)
      clean = clean.replace(
        new RegExp("\\b" + alias.replaceAll(".", "\\.") + "\\b", "gi"),
        cc,
      );
  }
  clean = clean
    .replace(/\bUS\$\s*(?=\d)|(?<![A-Za-z])\$\s*(?=\d)/g, "USD ")
    .replace(/\b(dollars?)\b/gi, "USD");
  const code =
    "(?:EUR|USD|JPY|GBP|CAD|AUD|CNY|HKD|SGD|VND|INR|BRL|CHF|MXN|KRW|NZD|SEK|NOK|DKK|PLN|CZK|THB|IDR|MYR|PHP|ZAR|TRY|HUF|RON|ISK|ILS|RUB|ARS|TWD|AED|SAR|CLP|COP|PKR|BDT|EGP|NGN|KES|KWD|QAR|VND)";
  const ids = [
    ...new Set(
      [...clean.matchAll(new RegExp("\\b" + code + "\\b", "gi"))].map((x) =>
        x[0].toUpperCase(),
      ),
    ),
  ];
  if (ids.length !== 2) return null;
  const pair = clean.match(
    new RegExp("\\b(" + code + ")\\s*[/]\\s*(" + code + ")\\b", "i"),
  );
  const amount = "(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)";
  const amounts = [
    ...clean.matchAll(
      new RegExp(
        "(?:\\b(" +
          code +
          ")\\s*" +
          amount +
          "\\b|(?<![\\d.])" +
          amount +
          "\\s*(" +
          code +
          ")\\b)",
        "gi",
      ),
    ),
  ];
  if (
    amounts.length !== 1 &&
    !pair &&
    !/\b(?:exchange rate|reference rate|cross.rate)\b/i.test(clean)
  )
    return null;
  if (amounts.length > 1) return null;
  const m = amounts[0],
    source = (m ? m[1] || m[4] : pair?.[1] || ids[0]).toUpperCase();
  const value = m ? Number((m[2] || m[3]).replaceAll(",", "")) : 1;
  if (
    !Number.isFinite(value) ||
    value <= 0 ||
    /\b(?:million|billion|thousand|fees?|commission)\b/i.test(clean) ||
    /[-−]\s*\d/.test(clean.replace(/\d{4}-\d{2}(?:-\d{2})?/g, ""))
  )
    return null;
  return { source, target: ids.find((x) => x !== source), value };
}
export function withinCutoff(stamp, cutoff) {
  if (!cutoff) return true;
  if (!stamp) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(stamp))
    return cutoff.length === 10 && stamp <= cutoff;
  const time = Date.parse(stamp);
  if (!Number.isFinite(time)) return false;
  if (cutoff.length > 10) return time <= Date.parse(cutoff);
  const d = new Date(time);
  const day = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
  return day <= cutoff;
}
export function availableBy(r, day) {
  return withinCutoff(r.details?.firstSeen || r.details?.retrieved, day);
}
export function selectMetric(metric, items, day, period, q) {
  const rows = items.filter(
    (r) =>
      r.details?.metric === metric &&
      availableBy(r, day) &&
      (!period || r.details.period.startsWith(period)),
  );
  if (metric === "real-gdp") {
    const stage = q
      .match(/\b(advance|second|third) estimate\b/i)?.[1]
      .toLowerCase();
    if (stage)
      return rows
        .filter((r) => r.details.stage === stage + " estimate")
        .sort(byPeriod)[0];
  }
  return rows.sort(byPeriod)[0];
}
function byPeriod(a, b) {
  const x = a.details,
    y = b.details;
  return (
    y.period.localeCompare(x.period) ||
    (x.published && y.published ? y.published.localeCompare(x.published) : 0) ||
    String(y.firstSeen || y.retrieved || "").localeCompare(
      String(x.firstSeen || x.retrieved || ""),
    )
  );
}
function rateLine(row, q, fx) {
  const v = row.details.values || {},
    period = row.details.period;
  switch (row.details.metric) {
    case "unemployment":
      return Number.isFinite(v.rate)
        ? "The U.S. U-3 unemployment rate was " +
            v.rate.toFixed(1) +
            "% in " +
            monthName(period) +
            " (seasonally adjusted)."
        : row.text;
    case "cpi-yoy":
    case "cpi-mom": {
      const months = row.details.metric === "cpi-yoy" ? 12 : 1;
      const parts = period.split("-").map(Number),
        base = new Date(Date.UTC(parts[0], parts[1] - 1 - months, 1))
          .toISOString()
          .slice(0, 7);
      if (!Number.isFinite(v.change)) return row.text;
      return (
        "U.S. headline CPI " +
        (v.change === 0
          ? "was unchanged (0.0%) "
          : (v.change < 0 ? "fell " : "rose ") +
            Math.abs(v.change).toFixed(1) +
            "% ") +
        (months === 12
          ? "over the twelve months to "
          : "from the previous month to ") +
        monthName(period) +
        ". The " +
        (months === 12 ? "unadjusted" : "seasonally adjusted") +
        " index was " +
        v.baseIndex.toFixed(3) +
        " in " +
        monthName(base) +
        " and " +
        v.index.toFixed(3) +
        " in " +
        monthName(period) +
        "."
      );
    }
    case "fedfunds":
      return (
        "For " +
        dateName(period) +
        ", the New York Fed reported an effective federal funds rate of " +
        v.effective.toFixed(2) +
        "%. That is the volume-weighted median of overnight transactions. The FOMC’s target range for the same date was " +
        v.lower.toFixed(2) +
        "% to " +
        v.upper.toFixed(2) +
        "%."
      );
    case "treasury-curve":
      return curveEvidence(row, q);
    case "real-gdp":
      return (
        "U.S. real GDP " +
        (v.annualized === 0
          ? "was flat at a 0.0% annualized rate in "
          : (v.annualized < 0 ? "fell" : "grew") +
            " at a " +
            Math.abs(v.annualized).toFixed(1) +
            "% annualized rate in ") +
        period +
        " (" +
        (row.details.stage || "national BEA release") +
        ", published " +
        dateName(row.date) +
        "). The equivalent one-quarter change is about " +
        pct(100 * (Math.pow(1 + v.annualized / 100, 0.25) - 1)) +
        ", calculated from the rounded annualized rate."
      );
    case "ecb-fx": {
      if (!fx) return row.text;
      const { source, target, value } = fx;
      if (!(v[source] > 0 && v[target] > 0))
        return (
          "The ECB reference table for " +
          dateName(period) +
          " has no usable " +
          (v[source] > 0 ? target : source) +
          " observation. I can’t verify that conversion from this table."
        );
      const cross = v[target] / v[source],
        amount = value * cross;
      return (
        "Using the ECB reference rates for " +
        dateName(period) +
        ", " +
        num(value, 6) +
        " " +
        source +
        " ≈ " +
        num(amount, amount < 1 ? 6 : 2) +
        " " +
        target +
        ". The table quotes " +
        num(v[target], 6) +
        " " +
        target +
        " and " +
        num(v[source], 6) +
        " " +
        source +
        " per euro. Calculation: " +
        num(value, 6) +
        " × " +
        num(v[target], 6) +
        " / " +
        num(v[source], 6) +
        " = " +
        num(amount, amount < 1 ? 6 : 2) +
        " " +
        target +
        ". A broker or card issuer can quote a different rate."
      );
    }
  }
  return row.text;
}
function calendarDay(from, shift = 0) {
  const d = new Date(from.getTime());
  d.setDate(d.getDate() + shift);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function dataAgeNote(q, rows, now) {
  if (
    !rows.length ||
    asOfDay(q) ||
    !/\b(?:current(?:ly)?|latest|now|today|recent|up.to.date)\b/i.test(q)
  )
    return "";
  const notes = new Set();
  const requestedPeriod=periodRequested(q,now);
  for (const r of rows) {
    const d = r.details;
    if (!d?.retrieved || !d.period) continue;
    const daily = /^\d{4}-\d{2}-\d{2}$/.test(d.period);
    const threshold = daily
      ? 4
      : d.period.length === 4
        ? 120
        : d.period.includes(" Q")
          ? 50
          : 28;
    if ((now - Date.parse(d.retrieved)) / 86400000 > threshold)
      notes.add(
        "The last saved source check for " +
          r.source +
          " was " +
          d.retrieved.slice(0, 10) +
          " UTC. A newer release may be available.",
      );
    const zone = d.metric==="selic-target.BR" ? "America/Sao_Paulo" :
      /^(?:fedfunds|treasury-curve)$/.test(d.metric||"") ? "America/New_York" : "";
    let today=calendarDay(now);
    if(zone){
      const parts=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
      const get=kind=>parts.find(p=>p.type===kind).value;
      today=[get("year"),get("month"),get("day")].join("-");
    }
    if(daily && /\btoday(?:’s|'s)?\b/i.test(q) && d.period!==today)
      notes.add("The latest saved daily observation is dated "+d.period+". I have no observation for "+today+(zone?" on the publisher’s local calendar":"")+".");
    if(!requestedPeriod && /^\d{4}-\d{2}$/.test(d.period) && /\b(?:current(?:ly)?|now|today|latest|most recent)\b/i.test(q)){
      const [year,month]=d.period.split("-").map(Number);
      const gap=(now.getUTCFullYear()-year)*12+now.getUTCMonth()+1-month;
      if(gap>2)notes.add("The latest saved monthly observation for "+(d.regionName||r.title)+" is "+d.period+". A recent source check does not make that an observation for the current month.");
    }
  }
  return [...notes].join(" ");
}
// A requested observation, a news report and a timeless explanation require different evidence.
export function economicEvidence(q, state, now = new Date(), regions = []) {
  const fx = fxQuestion(q),
    day = asOfStamp(q) || asOfDay(q),
    period = periodRequested(q, now);
  const release =
    current.test(q) ||
    day ||
    period ||
    /\b(?:2s10s|effr|fed funds target|what(?:’s|'s| is| was) (?:the )?(?:u\.?s\.? )?(?:unemployment rate|inflation rate|10.year (?:u\.?s\.? )?treasury yield))\b/i.test(
      q,
    );
  const wantsStudy =
    /\b(?:define|definition|practice question|quiz|formula for|how (?:do you|to) calculate|hypothetical|suppose|assume)\b/i.test(
      q,
    );
  if (wantsStudy && !/latest saved|latest published|use the latest/i.test(q))
    return null;
  if (!fx && !release && !/\byesterday\b/i.test(q)) return null;
  if (!fx && /\d(?:\.\d+)?\s*%/.test(q) && !current.test(q) && !period)
    return null;
  const metrics = subjectPatterns
    .filter(([, re]) => re.test(q))
    .map(([m]) => m);
  if (/\b(?:cpi|inflation)\b/i.test(q)) {
    const annual =
      /\b(?:annual|annualized|12[ -]months?|year[ -](?:over[ -]|on[ -])year|y\/y|yoy)\b/i.test(
        q,
      );
    const monthly =
      /\b(?:monthly|month[ -](?:over[ -]|on[ -])month|m\/m|mom|one[ -]month)\b/i.test(
        q,
      );
    if (!monthly || annual) metrics.push("cpi-yoy");
    if (!annual || monthly) metrics.push("cpi-mom");
  }
  if (fx) metrics.push("ecb-fx");
  if (!metrics.length) return null;
  const otherCountry =
    (foreign.test(q) || regions.some((id) => id !== "US")) &&
    metrics.some((m) => m !== "ecb-fx");
  const usAllowed =
    !otherCountry ||
    (regions.length ? regions.includes("US") : unitedStates.test(q));
  const notes = [],
    rows = [],
    answers = [];
  const stored = [...(state.items || []), ...(state.releaseHistory || [])];
  if (otherCountry)
    notes.push(
      "The saved macroeconomic figures here cover the United States. They cannot establish another country’s figure.",
    );
  const unsupportedCPI =
    /\b(?:core|pce|producer prices?|ppi|harmoni[sz]ed|hcip|hicp)\b/i.test(q);
  const unhandledJobs =
    /\b(?:u-?6|claims|insured unemployment|youth unemployment|state unemployment)\b/i.test(
      q,
    );
  for (const metric of metrics) {
    if (!usAllowed && metric !== "ecb-fx") continue;
    if (metric.startsWith("cpi-") && unsupportedCPI) {
      notes.push("Only all-items CPI-U is available in this saved CPI table.");
      continue;
    }
    if (metric === "unemployment" && unhandledJobs) {
      notes.push(
        "The saved U-3 series does not measure the labor indicator requested.",
      );
      continue;
    }
    if (
      metric === "real-gdp" &&
      /\b(?:nominal|per capita|state gdp|potential gdp|forecast|nowcast)\b/i.test(
        q,
      )
    ) {
      notes.push(
        "The saved BEA release covers reported national real GDP growth.",
      );
      continue;
    }
    const daily = ["treasury-curve", "fedfunds", "ecb-fx"].includes(metric);
    const targetPeriod =
      period ||
      (!day && daily && /\byesterday(?:’s|'s)?\b/i.test(q)
        ? calendarDay(now, -1)
        : "");
    const row = selectMetric(metric, stored, day, targetPeriod, q);
    if (!row) {
      notes.push(
        "There is no verified saved " +
          metric.replaceAll("-", " ") +
          " observation" +
          (targetPeriod ? " for " + targetPeriod : "") +
          (day ? " captured by " + day : "") +
          ".",
      );
      continue;
    }
    rows.push(row);
    answers.push(rateLine(row, q, fx) + " [" + rows.length + "]");
  }
  const age = dataAgeNote(q, rows, now);
  if (age) notes.push(age);
  const limit = [...new Set(notes)].join(" ");
  const direct =
    !complexity.test(q) &&
    !historicalGeneral.test(q) &&
    !(/\b(?:compare|versus| vs\.?)\b/i.test(q) && otherCountry && usAllowed);
  const answer = direct ? [...answers, limit].filter(Boolean).join("\n\n") : "";
  return {
    rows,
    answer,
    guidance: [
      limit,
      "Use the observation period, original unit and publication or check date from each record. Never use a newer revision as evidence for an earlier as-of claim. Separate a measurement from a forecast.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}
