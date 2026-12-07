import {dateText,evidenceDay} from "./evidence-calendar.js";
import { findStudyReadings } from "./study-search.js";
import { asOfDay, asOfStamp, availableBy } from "./economic-evidence.js";

const beats = {
  nyse: ["us", "market"],
  arca: ["us", "market"],
  nasdaq: ["us", "market"],
  sec: ["us", "regulation"],
  fed: ["us", "central bank"],
  register: ["us", "regulation"],
  "us-politics": ["us", "politics"],
  "us-enrolled": ["us", "politics"],
  "us-laws": ["us", "politics"],
  "uk-bills": ["uk", "politics"],
  tokyo: ["japan", "market"],
  "hong-kong": ["hong kong", "market"],
  india: ["india", "regulation"],
  ecb: ["europe", "central bank"],
  australia: ["australia", "central bank"],
  world: ["world", "news"],
  business: ["world", "business"],
  bis: ["world", "central bank"],
  peace: ["world", "geopolitics"],
  energy: ["us", "energy"],
  wto: ["world", "trade"],
  europarl: ["europe", "politics"],
  "middle-east": ["middle east", "geopolitics"],
  asia: ["asia", "news"],
  hkma: ["hong kong", "central bank"],
  korea: ["south korea", "central bank"],
  afdb: ["africa", "business"],
  "un-americas": ["americas", "news"],
  africa: ["africa", "news"],
  americas: ["latin america", "news"],
};
const regions = [
  [
    "us",
    /\b(?:U\.S\.(?:A\.)?|USA|American|United States|Washington DC|New York(?=\s+(?:and\s+(?:the\s+)?Hong Kong|stock|securities|equity|financial|markets?|exchanges?))|Nasdaq|NYSE|U\.S\b)\b/i,
  ],
  ["singapore", /\b(?:singapore(?:an)?|sgx)\b/i],
  ["japan", /\b(?:japan(?:ese)?|tokyo|jpx|nikkei)\b/i],
  ["hong kong", /\b(?:hong kong|hkex|hang seng)\b/i],
  [
    "china",
    /\b(?:china|chinese|mainland|shanghai|shenzhen|beijing|sse|szse)\b/i,
  ],
  ["india", /\b(?:india|indian|sebi|mumbai|nifty)\b/i],
  ["australia", /\b(?:australia[n]?|rba|sydney|asx)\b/i],
  [
    "europe",
    /\b(?:europe|european|eurozone|euro area|ecb|european union|eu)\b/i,
  ],
  [
    "uk",
    /\b(?:u\.?k\.?|britain|british|united kingdom|london|westminster|lse|sets order book)\b/i,
  ],
  ["canada", /\b(?:canada|canadian|toronto|tsx)\b/i],
  [
    "vietnam",
    /\b(?:vietnam(?:ese)?|viet nam|hanoi|ho chi minh|hnx|upcom|hsx|hose stock exchange)\b/i,
  ],
  ["brazil", /\b(?:brazil(?:ian)?|ibovespa|sao paulo)\b/i],
  ["africa", /\b(?:africa|african)\b/i],
  ["latin america", /\b(?:latin america|south america|caribbean)\b/i],
  ["americas", /\b(?:the americas|americas region)\b/i],
  ["asia", /\b(?:asia|asian|asia pacific)\b/i],
  ["mexico", /\b(?:mexic(?:o|an)|mexico city|BMV|bolsa mexicana)\b/i],
  ["argentina", /\b(?:argentin(?:a|e|ian)|buenos aires)\b/i],
  ["chile", /\b(?:chile|chilean)\b/i],
  ["germany", /\b(?:german(?:y)?|bundestag|berlin|xetra|frankfurt)\b/i],
  ["france", /\b(?:france|french|paris)\b/i],
  ["russia", /\b(?:russia(?:n)?|moscow|kremlin)\b/i],
  ["iran", /\b(?:iran(?:ian)?|tehran)\b/i],
  ["israel", /\b(?:israel(?:i)?|knesset)\b/i],
  ["palestine", /\b(?:palestin(?:e|ian)|gaza|west bank)\b/i],
  ["indonesia", /\b(?:indonesia(?:n)?|jakarta|IDX)\b/i],
  ["south korea", /\b(?:south korea(?:n)?|seoul|kospi)\b/i],
  ["taiwan", /\b(?:taiwan(?:ese)?|taipei|TWSE)\b/i],
  ["nigeria", /\b(?:nigeria(?:n)?|abuja|lagos|NGX)\b/i],
  ["saudi arabia", /\b(?:saudi(?: arabia[n]?)?|riyadh|tadawul)\b/i],
  ["kenya", /\b(?:kenya(?:n)?|nairobi)\b/i],
  ["middle east", /\b(?:middle east|middle eastern)\b/i],
  ["ukraine", /\b(?:ukraine|ukrainian|kyiv)\b/i],
];
const learning =
  /\b(?:quiz me|practice question|flashcards?|rewrite|translate|proofread|my draft|grammar)\b/i;
export const timeWords =
  /\b(?:latest|newest|today|tonight|yesterday|recent(?:ly)?|currently|this week|last week|last night|right now|past 24 hours?|last 24 hours?|as of)\b/i;
export function timelyNews(q) {
  const generalHeadline=/\b(?:a|any|the same|a hypothetical) (?:news )?headlines?\b/iu.test(q) &&
    /\b(?:if|whether|does|can|could|what would|why (?:do|would|might|can)|establish|imply|prove|necessarily|automatically|sufficient)\b/iu.test(q);
  if(generalHeadline && !timeWords.test(q) && !/\b(?:show|find|pull|get|search for|read|cite|quote) (?:me )?(?:a|the|that|any|actual|recent) (?:news )?headline|according to|this specific|last (?:month|year)|on (?:Monday|Tuesday|Wednesday|Thursday|Friday)|(?:19|20)\d\d\b/iu.test(q))return false;
  const mechanism=/\b(?:do (?:I|we) need to know|calculat(?:e|ion|ed)|formula|based on (?:its|the) assigned|what determines|why (?:does|can|would)|does .{0,55}mean)\b/i.test(q);
  const studyMeasure=/\b(?:current[- ]yield|income yield|coupon rate|settlement (?:calculation|cycle)|assigned trad(?:e|ing) date|overnight (?:session|trade))\b/i.test(q);
  if(mechanism && studyMeasure && !/\b(?:latest|recent|newest|news|headlines?|as of|last week|ticker|my broker|check today|use today['’]s price|live quote)\b/i.test(q))return false;
  // "Companies that survive today" can identify look-ahead in a historical study.
  const historicalMethod=/\b(?:backtests?|backtesting|historical (?:strategy|simulation|portfolio|test)|portfolios? from (?:19|20)\d{2})\b/i.test(q)
    && /\b(?:bias|sample|universe|wrong|unfair|valid|approach|method|look.ahead|surviv\w*)\b/i.test(q);
  if(historicalMethod && !/\b(?:latest (?:news|figures|constituents)|current (?:constituents|holdings)|news today|list (?:the|today['’]s))\b/i.test(q))return false;
  const x = q.replace(
    /\bcurrent (?:account|assets|liabilities|ratio|yield|dollars)\b/gi,
    "",
  );
  return (
    !learning.test(x) &&
    (timeWords.test(x) ||
      /\b(?:news|headlines?|briefing|what(?:'s|’s| is) happening|what happened|recent developments|current events)\b/i.test(
        x,
      ) ||
      (/\b(?:updates?|overnight|current)\b/i.test(x) &&
        /market|trad(e|ing)|politic|policy|econom|president|parliament|business|news/i.test(
          x,
        )))
  );
}
const finance =
  /\b(?:markets?|stocks?|securities|equities|exchanges?|trading|nasdaq|nyse|yields?|bonds?|listings?|jpx|hkex|sebi|etfs?|banks?|central bank|fed|rate decision)\b/i;
const pol =
  /\b(?:politics|political|elections?|legislat\w*|lawmakers?|presiden\w*|parliament\w*|coalition|congress\w*|ballot|voters?|prime minister|government|senate|laws?|bills?|vote[ds]?)\b/i;
const geo =
  /\b(?:geopolitic\w*|diploma\w*|ceasefire|sanctions?|peace|conflict|negotiations?|treaty|international relations)\b/i;
const policy =
  /\b(?:regulat\w*|rulemaking|proposed rules?|final rules?|federal register|comment deadline|effective date)\b/i;
const energy = /\b(?:energy|oil|gas|crude|shipping|power grid|electricity)\b/i;
const international =
  /\b(?:global|worldwide|around the world|world|international)\b/i;
const ignored = new Set(
  "a an the to as for by in of at us s u is are were was be been being or and from into across both only with on this that these those it me my i you their they them what whats which who when where why how much many now new most top latest current currently recent recently update updates updated today yesterday this week last month recent tonight days day morning evening past hours news headline headlines give show tell summarize summary brief briefing developments development happening happened important major around world global worldwide international please securities market markets stock stocks exchanges exchange trading financial finance politics political geopolitical geopolitics domestic business economy economic announcement announcements reported report reports latest anything cite sources source public saved short using context currently over overnight right according did has have does do can could would say says look see from actually source backed asking plus verify verified information only uk any between compare comparison rule rules regulatory regulation".split(
    " ",
  ),
);
for (const common of [
  "about",
  "you",
  "concerning",
  "week",
  "month",
  "during",
  "since",
  "period",
  "find",
  "tell",
  "firm",
  "firms",
  "newest",
  "summarise",
  "list",
  "read",
  "matching",
  "mentioned",
  "mentions",
  "mention",
  "contains",
  "only",
  "specific",
  "source",
  "sources",
])
  ignored.add(common);
const stem = (w) =>
  w.length > 5 && w.endsWith("ies")
    ? w.slice(0, -3) + "y"
    : w.length > 4 && w.endsWith("s") && !w.endsWith("ss")
      ? w.slice(0, -1)
      : w;
const canonical = (s) =>
  String(s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/u\.s\.(?:a\.)?/g, "us")
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
function words(s) {
  return [
    ...new Set(
      canonical(s)
        .split(/\s+/)
        .filter((t) => t.length > 1 && !ignored.has(t))
        .map(stem)
        .filter((w) => !ignored.has(w)),
    ),
  ];
}
function localDay(date) {
  return (
    String(date.getFullYear()) +
    "-" +
    String(date.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(date.getDate()).padStart(2, "0")
  );
}
function shiftDay(date, days) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}
function rangeFor(q, now) {
  const end = localDay(now),
    asof = asOfDay(q);
  if (asof) {
    const stamp = asOfStamp(q);
    return {
      from: "",
      to: stamp ? localDay(new Date(stamp)) : asof,
      until: stamp ? Date.parse(stamp) : undefined,
      capture: true,
      strict: true,
      label: stamp ? "through " + stamp : "through " + asof,
    };
  }
  const explicit=q.match(new RegExp("\\b(?:on|for|dated)\\s+("+dateText+")\\b","i"));
  if(explicit){
    const d=evidenceDay(explicit[1]).day;
    if(d)return {from:d,to:d,strict:true,label:"on "+d};
  }
  const hours = q.match(/\b(?:past|last) (\d{1,3}) hours?\b/i);
  if (hours && +hours[1] > 0) {
    const start = now.getTime() - 3600000 * Number(hours[1]);
    return {
      from: localDay(new Date(start)),
      to: end,
      since: start,
      strict: true,
      label: "in the last " + hours[1] + " hours",
    };
  }
  const days = q.match(/\b(?:past|last) (\d{1,3}) (?:calendar )?days?\b/i);
  if (days && +days[1] > 0)
    return {
      from: localDay(shiftDay(now, 1 - Number(days[1]))),
      to: end,
      strict: true,
      label: "in the past " + days[1] + " calendar days",
    };
  if (/\b(?:this|last) month\b/i.test(q)) {
    const last = /\blast month\b/i.test(q) ? 1 : 0;
    const start = new Date(now.getFullYear(), now.getMonth() - last, 1),
      lastDay = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      from: localDay(start),
      to: last ? localDay(lastDay) : end,
      strict: true,
      label: last ? "last calendar month" : "this calendar month",
    };
  }
  if (/\blast night|overnight developments\b/i.test(q)) {
    const start = shiftDay(now, -1);
    start.setHours(18, 0, 0, 0);
    const finish = new Date(now);
    finish.setHours(8, 0, 0, 0);
    return {
      from: localDay(start),
      to: end,
      since: start.getTime(),
      until: Math.min(+finish, +now),
      strict: true,
      label: "from 6 p.m. yesterday to 8 a.m. today, local time",
    };
  }
  if (/\byesterday\b/i.test(q)) {
    const d = localDay(shiftDay(now, -1));
    return { from: d, to: d, strict: true, label: "on " + d };
  }
  if (/\b(?:today|tonight|this morning|this evening)\b/i.test(q))
    return { from: end, to: end, strict: true, label: "on " + end };
  if (/\b(?:this|last) week\b/i.test(q)) {
    const monday = shiftDay(now, -((now.getDay() + 6) % 7)),
      last = /\blast week\b/i.test(q);
    return {
      from: localDay(shiftDay(monday, last ? -7 : 0)),
      to: last ? localDay(shiftDay(monday, -1)) : end,
      strict: true,
      label: last ? "last calendar week" : "this calendar week",
    };
  }
  return {
    from: localDay(shiftDay(now, -7)),
    to: end,
    strict: false,
    label: "in the past week",
  };
}
function published(r) {
  // The WTO catalogue gives these items a day. Previous caches retained the RSS
  // placeholder at 00:00 UTC, which displayed as the previous day in the Americas.
  const stamp=r.details?.published || "";
  const dayOnly=r.group==="news:wto" && /^\d{4}-\d\d-\d\dT00:00:00(?:\.0+)?Z$/.test(stamp);
  const exact=dayOnly?"":stamp, raw=exact || (dayOnly?stamp.slice(0,10):r.date);
  const ts = exact ? Date.parse(exact) : NaN;
  return {
    date: Number.isFinite(ts)
      ? localDay(new Date(ts))
      : String(raw).slice(0, 10),
    ts,
    sort: raw,
  };
}
function beatID(r) {
  return r.group === "policy:register"
    ? "register"
    : r.group === "fed"
      ? "fed"
      : r.group?.replace(/^news:/, "");
}
function inRegion(id, text) {
  const rx = regions.find(([name]) => name === id)?.[1];
  if (!rx) return false;
  if (id === "us")
    text = text
      .replace(/\b(?:latin|south|central|north) america(?:n)?\b/gi, " ")
      .replace(/\bUS\b/g, "United States")
      .replace(
        /\bus (?=politics|markets?|stocks?|equities|treasur|securities|government|economy)/gi,
        "United States ",
      );
  return rx.test(text);
}
export function namedNewsRegion(q) {
  return regions.some(([id]) => inRegion(id, q));
}
function matchesRegion(region, record, feed, financial) {
  const where = beats[feed]?.[0],
    body = record.title + " " + record.text;
  if (
    region === "asia" &&
    financial &&
    ["japan", "hong kong", "india", "south korea"].includes(where)
  )
    return true;
  if (region === "americas" && ["us", "canada", "latin america", "brazil", "mexico", "argentina", "chile"].includes(where)) return true;
  if (region === where) return true;
  return inRegion(region, body);
}
function desiredDomains(q) {
  if (/\b(?:WTO|World Trade Organization|tariffs?|international trade|trade (?:policy|agreement|dispute|negotiation)s?)\b/i.test(q))
    return new Set(["trade", "regulation", "business", "geopolitics", "politics", "news"]);
  if (policy.test(q)) return new Set(["regulation"]);
  if (pol.test(q) && !finance.test(q))
    return new Set(["politics", "news", "geopolitics"]);
  if (geo.test(q) && !finance.test(q))
    return new Set(["geopolitics", "news", "politics", "energy"]);
  if (energy.test(q)) return new Set(["energy", "business", "news"]);
  if (finance.test(q)) return new Set(["market", "regulation", "central bank"]);
  if (/\b(?:business|companies|corporate|earnings)\b/i.test(q))
    return new Set(["business"]);
  return new Set(["news", "geopolitics", "business", "politics"]);
}
function subjectTerms(q, requested) {
  let clean = q
    .replace(/\b(?:published|posted|released|updated)\s+(?=on\b|by\b)/gi, " ")
    .replace(
      /\b(?:GovInfo|U\.?S\.? Government Publishing Office|enrolled bills?|slip laws?|public (?:and private )?laws?|newly enacted|signed into law|public bills?|bill records?|UK Parliament)\b/gi,
      " ",
    )
    .replace(/\b(?:the )?federal register\b/gi, " ")
    .replace(
      /\b(?:as of|as known by|known by|available by|on|dated|for)\s+(?:[A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}(?:T[^ ]+)?)/gi,
      " ",
    );
  clean=clean.replace(new RegExp("\\b(?:as[ -]of|available by|known by|on|for|dated)\\s+(?:"+dateText+")","gi")," ");
  clean=clean.replace(/\b(?:at|by)\s+\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\s*(?:UTC|GMT|ET|EST|EDT|PT|PST|PDT|CT|JST|eastern time|pacific time)\b/gi," ");
  for (const [, rx] of regions) {
    clean = clean.replace(new RegExp(rx.source, "gi"), " ");
  }
  if (requested.length || international.test(q))
    clean = clean.replace(
      /\b(?:united states|south america|latin america|hong kong)\b/gi,
      " ",
    );
  return words(clean).filter(
    (t) =>
      !/^\d{1,4}$/.test(t) &&
      ![
        "legislation",
        "regulator",
        "development",
        "bulletin",
        "publication",
        "bullet",
        "security",
      ].includes(t),
  );
}
function requestedNames(q) {
  const names = [];
  for (const m of q.matchAll(/[“"]([^”"\n]{2,90})[”"]/g))
    names.push(canonical(m[1]));
  const suffix =
    "Motors|Holdings|Industries|Technologies|Bancorp|Bancshares|Airlines|Pharmaceuticals|Corporation|Corp|Inc|Exchange|Group";
  const rs = new RegExp(
    "\\b((?:[A-Z][A-Za-z0-9&.-]*\\s+){1,3}(?:" + suffix + "))\\b",
    "g",
  );
  for (const m of q.matchAll(rs)) {
    let phrase = m[1].replace(
      /^(?:(?:Give|Show|Latest|Today|About|What|Did|Can|The) )+/,
      "",
    );
    if (
      !/^(?:Stock Exchange|National Stock Exchange|New York Stock Exchange|Hong Kong (?:Stock )?Exchanges?|Securities and Exchange)$/i.test(
        phrase,
      )
    )
      names.push(canonical(phrase));
  }
  return [...new Set(names.filter((v) => v.length >= 3))];
}
const generalAnchors = new Set(
  "policy vote election tariff rule rate effect change after final proposed press release trader alert bill year rulemaking agency notice reported newly share headlin politic saved event report earning revenue stock sale quarter finance motor holding group industry corporation filing exchange business announcement regulation requirement regulation story inforce coming recent".split(
    " ",
  ),
);
function chooseRows(rows, desiredRegions, max) {
  const chosen = [],
    used = new Set(),
    sources = new Set();
  const take = (x) => {
    if (!x || chosen.length >= max || used.has(x.r.url)) return;
    chosen.push(x.r);
    used.add(x.r.url);
    sources.add(x.feed);
  };
  for (const id of desiredRegions)
    take(rows.find((x) => !used.has(x.r.url) && x.regions.includes(id)));
  for (const x of rows) if (!sources.has(x.feed)) take(x);
  for (const x of rows) take(x);
  return chosen;
}
const unSecurityCouncil = /\b(?:UNSC|(?:UN|U\.N\.|United Nations)(?:['’]s)?\s+Security Council)\b/i;
const namedExchanges = [
  { name: /\b(?:NYSE Arca|New York Stock Exchange Arca)\b/i, feeds: ["arca"] },
  { name: /\b(?:NYSE|New York Stock Exchange)\b(?!\s+Arca)/i, feeds: ["nyse", "arca"] },
  { name: /\bNasdaq\b/i, feeds: ["nasdaq"] },
  { name: /\b(?:HKEX|Hong Kong (?:Stock )?Exchanges?)\b/i, feeds: ["hong-kong"] },
];
// A publisher is a source restriction only when the request asks for its coverage.
// "News about the WTO" and "news from the WTO" have different evidence.
const newsPublishers = [
  [/\bBBC Asia\b/gi, ["asia"]],
  [/\bBBC (?:Latin America(?: and (?:the )?Caribbean)?|Americas)\b/gi, ["americas"]],
  [/\bBBC Africa\b/gi, ["africa"]],
  [/\bBBC Business\b/gi, ["business"]],
  [/\bBBC World\b/gi, ["world"]],
  [/\bBBC(?: News)?\b/gi, ["world","asia","africa","americas","business"]],
  [/\bUN News\s*(?:[·:–-]\s*)?Americas\b/gi, ["un-americas"]],
  [/\bUN News\b/gi, ["peace","middle-east","un-americas"]],
  [/\b(?:Hong Kong Monetary Authority|HKMA)\b/gi, ["hkma"]],
  [/\b(?:Bank of Korea|BOK)\b/gi, ["korea"]],
  [/\b(?:African Development Bank|AfDB)\b/gi, ["afdb"]],
  [/\b(?:WTO|World Trade Organization)\b/gi, ["wto"]],
  [/\bEuropean Parliament\b/gi, ["europarl"]],
  [/\bUN News\s*(?:[·:–-]\s*)?Peace and Security\b/gi, ["peace"]],
  [/\bUN News\s*(?:[·:–-]\s*)?Middle East\b/gi, ["middle-east"]],
  [/\b(?:(?:U\.?S\.?\s+)?Energy Information Administration|EIA)\b/gi, ["energy"]],
  [/\b(?:(?:U\.?S\.?\s+)?Securities and Exchange Commission|SEC)\b/gi, ["sec"]],
  [/\b(?:Japan Exchange Group|JPX)\b/gi, ["tokyo"]],
  [/\b(?:Securities and Exchange Board of India|SEBI)\b/gi, ["india"]],
  [/\b(?:Reserve Bank of Australia|RBA)\b/gi, ["australia"]],
  [/\b(?:European Central Bank|ECB)\b/gi, ["ecb"]],
  [/\b(?:Bank for International Settlements|BIS)\b/gi, ["bis"]]
];
export function newsPublisherFilter(q) {
  const candidates=newsPublishers.flatMap(([pattern,feeds])=>
    [...q.matchAll(pattern)].map(match=>({at:match.index,end:match.index+match[0].length,feeds})))
    .sort((a,b)=>a.at-b.at||b.end-a.end);
  let end=-1, lastSelection="", clean="", pos=0;
  const include=new Set(), exclude=new Set();
  for(const entry of candidates){
    if(entry.at<end)continue;
    end=entry.end;
    const before=q.slice(0,entry.at), after=q.slice(entry.end);
    const negative=/\b(?:(?:do not|don['’]t|never|not) (?:use|cite|include|from)|excluding|exclude|except for|without|omit)\s+(?:the\s+)?$/i.test(before);
    const positive=/\b(?:from|via|use|using|cite|by|according to|sources? from)\s+(?:only\s+)?(?:the\s+)?$/i.test(before) ||
      /^(?:['’]s)?\s+(?:(?:most recent|latest|newest|recent|trade|political|world)\s+)*(?:headlines?|news|press releases?|coverage|reports?|briefings?|bulletins?)\b/i.test(after) ||
      /\b(?:headlines?|news|press releases?)\s+(?:at|on)\s*$/i.test(before);
    const joined=lastSelection&&/^\s*(?:,\s*)?(?:and|or|&)\s+(?:the\s+)?$/i.test(q.slice(pos,entry.at));
    const mode=negative?"exclude":positive?"include":joined?lastSelection:"";
    if(!mode)continue;
    const selection=mode==="include"?include:exclude;
    for(const id of entry.feeds)selection.add(id);
    const lead=q.slice(pos,entry.at).replace(/\b(?:(?:do not|don['’]t|never|not) (?:use|cite|include|from)|according to|reported by|published by|use|using|cite|exclude|excluding|except for|without|omit|from|via)\s+(?:only\s+)?(?:the\s+)?$/i," ");
    clean+=lead+" ";pos=entry.end;lastSelection=mode;
  }
  return {include,exclude,subject:clean+q.slice(pos)};
}

// Match the entire headline request. A company, comparison or other topic must
// remain available to the evidence search instead of being treated as a publisher.
const headlineSources = [
  ["us-enrolled", /\b(?:govinfo|(?:us )?government publishing office)\b/, /\benrolled bills?\b/],
  ["us-laws", /\b(?:govinfo|(?:us )?government publishing office)\b/, /\b(?:slip|public) laws?\b/],
  ["uk-bills", /\b(?:uk|united kingdom|british) parliament\b/, /\b(?:public )?bills?\b/],
  ["arca", /\b(?:nyse|new york stock exchange) arca\b/, /\bextended hours?\b/],
  ["nyse", /\b(?:nyse|new york stock exchange)\b/, /\btrader updates?\b/],
  ["nasdaq", /\bnasdaq(?: trader)?\b/],
  ["tokyo", /\b(?:japan exchange group|jpx)\b/],
  ["hong-kong", /\b(?:hong kong exchanges and clearing|hkex)\b/],
  ["india", /\b(?:securities and exchange board of india|sebi)\b/],
  ["sec", /\b(?:(?:us )?securities and exchange commission|sec)\b/],
  ["energy", /\b(?:(?:us )?energy information administration|eia)\b/],
  ["australia", /\b(?:reserve bank of australia|rba)\b/],
  ["ecb", /\b(?:european central bank|ecb)\b/],
  ["hkma", /\b(?:hong kong monetary authority|hkma)\b/],
  ["korea", /\b(?:bank of korea|bok)\b/, /\bmonetary policy\b/],
  ["bis", /\b(?:bank for international settlements|bis)\b/],
  ["afdb", /\b(?:african development bank|afdb)\b/],
  ["wto", /\b(?:world trade organi[sz]ation|wto)\b/],
  ["europarl", /\beuropean parliament\b/],
  ["world", /\bbbc world\b/],
  ["asia", /\bbbc asia\b/],
  ["business", /\bbbc business\b/],
  ["africa", /\bbbc africa\b/],
  ["americas", /\bbbc (?:latin america(?: and (?:the )?caribbean)?|americas)\b/],
  ["us-politics", /\bnpr politics\b/],
  ["peace", /\bun news peace and security\b/],
  ["middle-east", /\bun news middle east\b/],
  ["un-americas", /\bun news americas\b/],
];
const headlineGrammar = /\b(?:what|is|are|whats|an?|show|give|me|list|get|please|the|most|recent|latest|newest|headlines?|notices?|news|updates?|(?:press )?releases?|reports?|bulletins?|announcements?|from|by|only|just|in|via)\b/g;
export function singlePublisherHeadlines(question, items, now) {
  if (!/\b(?:recent|latest|newest|headlines?|press releases?|notices?|trader updates?)\b/i.test(question)) return null;
  const normalized = canonical(question.replace(/['’]s\b/gi, "").replace(/&/g, " and "));
  const period = normalized.match(/\b(?:today|yesterday|(?:this|last) (?:week|month)|(?:past|last) \d{1,3} (?:hours?|days?))\b/);
  let request = period ? normalized.replace(period[0], " ") : normalized;
  const amount = request.match(/\b(single|one|two|three|four|[1-4])\b/);
  const number = {single:1, one:1, two:2, three:3, four:4};
  const singular = /\b(?:headline|notice|release|report|bulletin|announcement)\b/.test(request);
  const limit = amount ? number[amount[1]] || Number(amount[1]) : singular ? 1 : undefined;
  if (amount) request = request.replace(amount[0], " ");
  for (const [id, publisher, collection] of headlineSources) {
    if (!publisher.test(request)) continue;
    let remainder = request.replace(publisher, " ");
    if (id === "us-enrolled" || id === "us-laws") {
      if (!collection.test(remainder)) continue;
      remainder = remainder.replace(/\bus\b/g, " ");
    }
    if (collection) remainder = remainder.replace(collection, " ");
    if (remainder.replace(headlineGrammar, " ").trim()) continue;
    const generic = "latest headlines" + (period ? " " + period[0] : "");
    return newsEvidence(generic, items, now, id, limit);
  }
  return null;
}

export function newsEvidence(q, items, now = new Date(), singleFeed = "", limit) {
  const requested = regions.filter(([id]) => inRegion(id, q)).map(([id]) => id);
  const market = finance.test(q),
    domains = desiredDomains(q);
  const publishers = newsPublisherFilter(q);
  const noticeSubject=/\b(?:notices?|alerts?|bulletins?|trader updates?|headlines?|press releases?)\b/i.test(q)
    ? namedExchanges.reduce((text,venue)=>text.replace(new RegExp(venue.name.source,"gi")," "),publishers.subject)
    : publishers.subject;
  const terms = subjectTerms(noticeSubject, requested),
    win = rangeFor(q, now),
    names = requestedNames(noticeSubject);
  const council = unSecurityCouncil.test(q);
  const exchangeQuery = q.replace(/\bNew York and (?:the )?Hong Kong (?:stock )?exchanges?\b/gi, "NYSE and HKEX");
  const exchanges = namedExchanges.filter(venue => venue.name.test(exchangeQuery));
  const venueNotices = exchanges.length > 0 && !names.length && !council &&
    terms.every(word => /^(?:notice|bulletin|press|release|headline|stock|exchange|market)$/.test(word));
  const publisherList = publishers.include.size && terms.every(
    w => /^(?:press|release|news|headlin|headline|notice|bulletin|report|publication)$/.test(w));
  const keyTerms = venueNotices || publisherList ? [] : terms;
  const requireRegister =
    /federal register|\b(?:final|proposed) rules?\b/i.test(q);
  const enrolled = /\benrolled bills?\b/i.test(q);
  const enacted = /\b(?:slip laws?|public (?:and private )?laws?)\b/i.test(q);
  const britishBills =
    /\b(?:UK|British|United Kingdom) Parliament\b|\bWestminster\b/i.test(q) &&
    /\bbills?\b/i.test(q);
  const onlyGovInfo = /\bGovInfo\b|\bGovernment Publishing Office\b/i.test(q);
  const requestedCollections = new Set([
    ...(enrolled ? ["us-enrolled"] : []),
    ...(enacted ? ["us-laws"] : []),
    ...(britishBills ? ["uk-bills"] : []),
    ...(onlyGovInfo && !enacted && !enrolled ? ["us-enrolled", "us-laws"] : []),
  ]);
  const within = [],
    older = [];
  const normalized = q.toLowerCase();
  for (const r of items) {
    const feed = beatID(r),
      beat = beats[feed];
    if (!beat || (singleFeed && feed !== singleFeed) || !r.title || !r.text || publishers.exclude.has(feed) ||
        (publishers.include.size && !publishers.include.has(feed))) continue;
    const report = r.title + " " + r.text;
    if (council && (!/\b(?:Security Council|UNSC)\b/i.test(report) ||
      (/\bNational Security Council\b/i.test(report) && !unSecurityCouncil.test(report)))) continue;
    if (venueNotices && !exchanges.some(venue => venue.feeds.includes(feed))) continue;
    if (exchanges.length && !exchanges.some(venue =>
      venue.feeds.includes(feed) || venue.name.test(report))) continue;
    if (requireRegister && feed !== "register") continue;
    if (requestedCollections.size && !requestedCollections.has(feed)) continue;
    const actual = published(r);
    if (
      !/^\d{4}-\d\d-\d\d$/.test(actual.date) ||
      actual.date > win.to ||
      actual.ts > now.getTime()
    )
      continue;
    if (win.until && (!Number.isFinite(actual.ts) || actual.ts > win.until))
      continue;
    if (win.capture) {
      const first = r.details?.firstSeen || r.details?.retrieved;
      const captured = Date.parse(first || "");
      if (
        !Number.isFinite(captured) ||
        localDay(new Date(captured)) > win.to ||
        (win.until && captured > win.until)
      )
        continue;
    }
    const matching = requested.filter((id) =>
      matchesRegion(id, r, feed, market),
    );
    if (requested.length && !matching.length) continue;
    const corpus = " " + canonical(r.title + " " + r.text) + " ";
    if (
      names.length &&
      !names.every((name) => corpus.includes(" " + name + " "))
    )
      continue;
    const t = new Set(words(r.title)),
      body = new Set(words(r.text)),
      hits = keyTerms.filter((w) => t.has(w) || body.has(w));
    if (keyTerms.length && !hits.length && !(feed==="wto" && keyTerms.every(w=>w==="trade"))) continue;
    // Niche regulatory or company topics need their subject, not merely "vote" or "rate".
    const anchors = keyTerms.filter((w) => !generalAnchors.has(w) && !(feed==="wto" && w==="trade"));
    const matches = anchors.filter((w) => t.has(w) || body.has(w));
    if (
      (anchors.length && !matches.length) ||
      (anchors.length >= 3 && matches.length < 2 && !names.length)
    )
      continue;
    const inDomain = feed === singleFeed || domains.has(beat[1]) || publishers.include.has(feed);
    if (!inDomain && (!hits.length || !hits.some((w) => t.has(w)))) continue;
    if (
      pol.test(q) &&
      !market &&
      !geo.test(q) &&
      !pol.test(r.title + " " + r.text) &&
      beat[1] !== "politics"
    )
      continue;
    if (
      geo.test(q) &&
      beat[1] !== "geopolitics" &&
      !geo.test(r.title + " " + r.text) &&
      !hits.length
    )
      continue;
    if (
      /\bproposed rule/i.test(normalized) &&
      feed === "register" &&
      r.details?.stage !== "Proposed Rule"
    )
      continue;
    if (
      /\bfinal rule/i.test(normalized) &&
      feed === "register" &&
      r.details?.stage !== "Rule"
    )
      continue;
    const score =
      hits.reduce((sum, w) => sum + (t.has(w) ? 4 : 1), 0) +
      (inDomain ? 2 : 0) +
      (policy.test(q) && feed === "register" ? 4 : 0);
    const x = { r, feed, score, regions: matching, sort: actual.sort };
    if (
      actual.date < win.from ||
      (win.since && (!Number.isFinite(actual.ts) || actual.ts < win.since))
    ) {
      if (!win.strict) older.push(x);
      continue;
    }
    within.push(x);
  }
  const recencyFirst=/\b(?:latest|most recent|newest|chronological)\b/i.test(q) && !/\btop\b/i.test(q);
  const ordered = (rows) =>
    rows.sort(
      (a, b) =>
        (recencyFirst ? b.sort.localeCompare(a.sort) : 0) ||
        b.score - a.score ||
        b.sort.localeCompare(a.sort) ||
        a.r.title.localeCompare(b.r.title),
    );
  const rows = chooseRows(
    ordered(within.length ? within : older),
    requested,
    limit ?? (/\b(?:latest|newest|most recent) (?:monetary policy |interest rate |rate )?decision\b/i.test(q) ? 1 : 4),
  );
  if (recencyFirst) rows.sort((a,b)=>published(b).sort.localeCompare(published(a).sort));
  const missing = requested.filter(
    (id) => !rows.some((r) => matchesRegion(id, r, beatID(r), market)),
  );
  const archived = !within.length && rows.length > 0;
  const lawPublications = rows.some((r) =>
    ["us-laws", "us-enrolled", "uk-bills"].includes(beatID(r)),
  );
  const postingNote = lawPublications
    ? "For legislative records the timestamp is when the publisher posted or updated its copy. Check the act or official stages for enactment, commencement or Royal Assent."
    : "";
  const guidance =
    (/\b(?:in force|in effect|current law|legally|has it taken effect|enforceable)\b/i.test(
      q,
    )
      ? "A saved filing proves its published stage and stated dates. Verify any later amendment, stay or withdrawal before asserting present legal effect. "
      : "") +
    "Date each report and attribute it to its publisher. A headline supports only what it says. Label possible causation or market effects as analysis. " +
    postingNote +
    " " +
    (archived
      ? "Only archived reports matched; clearly state their publication dates and avoid presenting them as current. "
      : "") +
    (missing.length
      ? "No matching report for " + missing.join(", ") + ". "
      : "");
  let answer = rows.length
    ? ""
    : "I don’t have a matching saved report " +
      win.label +
      " for that question. Check each publisher’s last successful refresh in Settings → News and economic sources.";
  const bare =
    /\b(?:headlines?|briefing|news|published|reports?|press releases?|notices?|monetary policy decisions?|interest rate decisions?)\b/i.test(q) &&
    !/\b(?:why|how |implications?|impact|effect on|affect|mean for|explain|analy[sz]|summari[sz]e|can (?:i|we) treat|is it in force|when does)/i.test(
      q,
    );
  if (rows.length && bare) {
    const lines = rows.map((r, i) => {
      const stage = r.details?.stage;
      const timestamp=published(r);
      const date = Number.isFinite(timestamp.ts)
        ? new Date(timestamp.ts).toLocaleString(undefined, {
            year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
          })
        : timestamp.date;
      return (
        date +
        " · " +
        r.source +
        (stage ? " (" + stage + ")" : "") +
        ". " +
        r.title +
        " [" +
        (i + 1) +
        "]"
      );
    });
    const caveat = missing.length
      ? "I have no matching report for " +
        missing.join(", ") +
        " in that window."
      : "";
    answer = [
      archived
        ? "The newest matching reports I have are archived. Their publication dates are below."
        : "",
      ...lines,
      postingNote,
      caveat,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  return { rows, answer, guidance, archived, window: win };
}

export function isLiveQuote(q) {
  const topic =
    /\b(?:bid|ask|quote|share price|stock price|spot price|futures price|trading at|last traded|closing price|index level|index return|market cap)\b|\bprice of\b|\bprice (?:right )?now\b|\bclose(?:d)? at\b/i;
  const particular =
    /\b(?:right now|live|real[ -]time|current|latest|today|yesterday|executable|last close|present|currently|as of)\b/i;
  const named =
    /\b(?:what (?:is|was|are|were)|what['’]s|how much (?:is|was|are|were)|give me|show me)\b/i;
  const historic =
    /\b(?:on |in )?(?:19|20)\d{2}\b|\blast (?:monday|tuesday|wednesday|thursday|friday)\b/i;
  const index =
    /\b(?:VIX|S&P\s*500|Dow Jones Industrial Average|Dow Jones|Nasdaq (?:Composite|100)|Nikkei\s*225|Hang Seng|FTSE\s*100|VN.Index|DAX|Euro Stoxx\s*50)\b/i;
  const level =
    /\b(?:level|how (?:high|low|much)|at now|at today|at the close|close[d]?|up|down|gain(?:ed)?|fell|rose|return|value|points)\b/i;
  if (
    index.test(q) &&
    particular.test(q) &&
    !/(?:why|how did .{0,40}affect|explain|headlines?|news|weight|methodology|definition|formula|what does)/i.test(
      q,
    ) &&
    (level.test(q) ||
      /^\s*(?:what(?: is| was|['’]s) (?:the )?(?:current |latest |today['’]s )?(?:VIX|S&P\s*500|Dow Jones|Nasdaq (?:Composite|100))|where is .{0,40}trading)/i.test(
        q,
      ))
  )
    return true;
  if (
    !topic.test(q) ||
    (!particular.test(q) && !historic.test(q) && !named.test(q))
  )
    return false;
  if (
    /\b(?:ECB|reference rate|hypothetical|example|suppose|assume|liquidity risk|how (?:can|do) (?:I|we) find|what (?:is|are) (?:an? |the )?(?:bid.ask spread|bid price|ask price|limit order|spot price|market cap(?:italization)?)[?!.]?$)\b/i.test(
      q,
    )
  )
    return false;
  if (
    /\b(?:what is (?:a|an)|explain|define|difference between|calculate|formula|discount|premium|duration|what does)\b/i.test(
      q,
    ) &&
    !particular.test(q) &&
    !historic.test(q)
  )
    return false;
  return true;
}
function overnightEvent(row) {
  if (!/^news:(?:nasdaq|arca)$/.test(row.group)) return "";
  const sections = [
    row.title,
    ...String(row.text || "").split(/(?<=[.!?;])\s+|\n+/),
  ];
  for (const section of sections) {
    const claim = section.replace(
      /^(?:after|following) (?:the |an? )?(?:earlier |successful |final |weekend |industry )*(?:test|rehearsal)(?:ing)?\s*,\s*/i,
      "",
    );
    const differentVenue =
      row.group === "news:nasdaq"
        ? /\b(?:NYSE|Arca|24X|Blue Ocean|BOATS|Cboe)\b/i
        : /\b(?:Nasdaq|24X|Blue Ocean|BOATS|Cboe)\b/i;
    if (differentVenue.test(claim)) continue;
    if (
      /\b(?:if|when|once|whether|will|would|should|may|might|could|expect(?:s|ed)?|intend(?:s|ed)?|scheduled to|plan(?:s|ned)? to|not|never|simulation|simulated|rehearsal|testing|test|certification|pre.production)\b/i.test(
        claim,
      )
    )
      continue;
    if (
      /\b(?:postponed|delayed|suspended|deferred|rescheduled) (?:the |its |our )?(?:(?:overnight|extended) |launch)|(?:launch|start of extended.hours trading|overnight (?:session|trading)) (?:has been|is|was) (?:postponed|delayed|rescheduled|suspended)\b/i.test(
        claim,
      )
    )
      return "changed";
    if (
      /\b(?:(?:has\s+)?(?:begun|began|started) (?:live |production |overnight )+(?:equities )?trading|successfully launched (?:the |its |our )?(?:live |production )?(?:overnight|extended.hours) (?:trading|session)|first (?:live|production) (?:trade|execution) (?:was|has been) (?:completed|executed|reported))\b/i.test(
        claim,
      )
    )
      return "confirmed";
  }
  return "";
}

// Cite the two issuer calendars separately from any later operational report.
function overnightComparison(q, ordered, settings) {
  if (!settings.usOnly || !settings.nasdaq || !settings.arca || settings.derivatives || settings.day) return null;
  if (!/\bovernight\b|23\s*\/\s*5|extended.hours/i.test(q)) return null;
  if (!/\b(?:hours|time|schedule|cutoff|end|compare|difference|longer|later)\w*\b/i.test(q)) return null;
  // Holidays, other products, broker access and earlier as-of dates have their own evidence.
  if (/\b(?:brokers?|risks?|fees?|tax(?:es|ation)?|spreads?|liquidity|settlement|rulemaking|how to|pros and cons|advantages?|disadvantages?|example|implications?|headlines?|holidays?|early close|half.day|today|tomorrow|yesterday|halts?|opening cross|outstanding orders|order types?|maintenance|premarket|regular session|core session|late session|after.hours|why|recommend|impact|eligible symbols|dates?|convert|UTC|GMT|Pacific|central time)\b|\b(?:19|20)\d{2}\b/i.test(q)) return null;
  const schedules = ["Nasdaq", "NYSE Arca"].map(venue =>
    ordered.find(row => row.group === "study:hours" && row.source === venue));
  if (schedules.some(row => !row)) return null;
  const [nasdaq, arca] = schedules;
  // Use this succinct answer only when both cited schedule records actually contain these times.
  if (!/9 p\.m\. to 3:55 a\.m\./i.test(nasdaq.text) || !/9 p\.m\. to 4 a\.m\./i.test(arca.text)) return null;
  const evidence = [...schedules];
  const cite = row => {
    const existing = evidence.findIndex(source => source.url === row.url);
    return "[" + (existing < 0 ? evidence.push(row) : existing + 1) + "]";
  };
  const lines = [
    "Nasdaq scheduled eligible equities to trade overnight from 9 p.m. to 3:55 a.m. Eastern. [1]",
    "NYSE Arca scheduled its overnight session from 9 p.m. to 4 a.m. Eastern, five minutes later. [2]"
  ];
  const verification = /\b(?:launch|live|proof|evidence|confirm|began|actually|started)\w*\b/i.test(q);
  const updates = [];
  for (const [i, venue] of ["nasdaq", "arca"].entries()) {
    const label = schedules[i].source;
    const reports = ordered.filter(row => row.group === "news:" + venue);
    const notice = reports.find(row => overnightEvent(row));
    const scheduleUpdate = reports.find(row => {
      const date = (row.details?.published || row.date || "").slice(0, 10);
      return date > (schedules[i].date || "").slice(0, 10) &&
        /\b(?:revised|amended|changed|adjusted|revises|updates? to|postpones?|replaces?)\b/i.test(row.title) &&
        /\b(?:hours|session|launch|schedule)\b/i.test(row.title);
    });
    if (notice) {
      const event = overnightEvent(notice);
      updates.push(label + (event === "confirmed" ? " reported that live overnight trading began" :
        " reported a change to the announced launch or session") + " in a notice dated " +
          (notice.details?.published || notice.date).slice(0, 10) + ". " + cite(notice));
    } else if (verification) {
      const announcement = reports[0] || (venue === "arca" ? ordered.find(row => row.group === "study:arca-launch") : null) || schedules[i];
      updates.push("The saved " + label + " notice documents preparations. I have no saved exchange report confirming a live execution on this venue. " + cite(announcement));
    }
    if (scheduleUpdate && scheduleUpdate !== notice)
      updates.push(label + " later published “" + scheduleUpdate.title + "”. Check that notice for revised terms. " + cite(scheduleUpdate));
  }
  return {rows: evidence, answer: [...lines, ...updates].join("\n\n"), guidance: settings.guidance};
}

export function hoursEvidence(q, items, now = new Date()) {
  const asked =
    (/\b23\s*\/\s*5\b/.test(q) &&
      /nasdaq|nyse|market|trad|hours|stock|securit|venue|etfs?|exchang|arca/i.test(
        q,
      )) ||
    /\b(?:trading hours|market hours|regular hours|regular session|overnight (?:session|trading|hours)|opening cross|closing cross|pre.open (?:begins|starts|opens)|lunch break|trade all night|market open (?:right )?now|pre.open session)\b/i.test(
      q,
    ) ||
    (/\b(?:when|what time|is|are|does|can)\b.{0,85}\b(?:open|close|opens|closes|trade)\b/i.test(
      q,
    ) &&
      /market|exchange|nasdaq|nyse|tokyo|japan|hkex|nse|tsx|sgx|hsx|hnx|hose|lse|shanghai|shenzhen|asx|xetra|szse|taipei|twse|tadawul|riyadh|lagos|ngx|jakarta|\bIDX\b|\bBMV\b|Blue Ocean|\bBOATS\b|\b24X\b|E.mini/i.test(
        q,
      ));
  if (!asked || learning.test(q)) return null;
  const testInference=/\b(?:test(?:ed|ing)?|rehearsal|simulation)\b/i.test(q) &&
    /\b(?:enough|evidence|prove|establish|can (?:I|we) (?:write|say|infer|conclude)|accurate wording)\b/i.test(q) &&
    /\b(?:live|go.live|launch|started|begun)\b/i.test(q) &&
    !/\b(?:when|fees?|holidays?|risks?|symbols?|list|my order|as of|now check|find out whether)\b/i.test(q);
  if (testInference && !/\b(?:CME|Cboe|Hong Kong|Tokyo|London|derivatives|futures|options)\b/i.test(q)){
    const namedArca=/NYSE|Arca/i.test(q), namedNasdaq=/Nasdaq/i.test(q);
    if(!(namedArca&&namedNasdaq)){
      const example=items.find(r=>r.group==="study:hours" && r.source===(namedArca?"NYSE Arca":"Nasdaq"));
      if(example)return {rows:[example],answer:"The headline you described confirms a test. Establishing that live trading began requires operational evidence, such as an exchange launch confirmation or a verified production trade [1].",
        guidance:"The user supplied the headline. The linked exchange schedule illustrates the difference between preparation and actual trading."};
    }
  }
  const day = asOfDay(q),
    end = localDay(now),
    guides = items.filter((r) => r.group?.startsWith("study:"));
  const ordered = [];
  function add(group, test = () => true) {
    for (const r of guides) {
      if (r.group !== "study:" + group || !test(r) || ordered.includes(r))
        continue;
      const published = r.date?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
      if (day && (!published || published > day)) continue;
      ordered.push(r);
    }
  }
  const venueGroups = {
    japan: "tokyo-hours",
    "hong kong": "hongkong-hours",
    india: "india-hours",
    uk: "london-hours",
    canada: "toronto-hours",
    singapore: "singapore-hours",
    australia: "asx-hours",
    germany: "xetra-hours",
    taiwan: "taipei-hours",
    indonesia: "jakarta-hours",
    nigeria: "lagos-hours",
    mexico: "mexico-hours",
    "saudi arabia": "riyadh-hours",
  };
  const locations = regions.filter(([id]) => inRegion(id, q)).map(([id]) => id);
  const mainland = locations.includes("china");
  if (mainland) {
    const shenzhen = /\b(?:shenzhen|szse)\b/i.test(q),
      shanghai = /\b(?:shanghai|sse|star market)\b/i.test(q);
    if (shanghai || !shenzhen) add("shanghai-hours");
    if (shenzhen || !shanghai) add("shenzhen-hours");
  }
  const vn =
    locations.includes("vietnam") || /\b(?:HOSE|HSX|HNX|UPCoM)\b/i.test(q);
  for (const id of locations) {
    if (venueGroups[id]) add(venueGroups[id]);
  }
  if (vn) {
    const hanoi = /\bhnx|hanoi|upcom\b/i.test(q),
      hcm = /\bhsx|hose|ho chi minh\b/i.test(q);
    if (hcm || !hanoi) add("hochiminh-hours");
    if (hanoi || !hcm) add("hanoi-hours");
  }
  const arca = /NYSE|Arca/i.test(q),
    nasdaq = /Nasdaq/i.test(q),
    framework = /23\s*\/\s*5/.test(q);
  const us =
    locations.includes("us") ||
    arca ||
    nasdaq ||
    (framework && !locations.length);
  if (us) {
    if (
      /NYSE floor|new york stock exchange floor|NYSE core|holidays?|early closes?/i.test(
        q,
      ) ||
      (!framework && !/overnight|night session/i.test(q) && !nasdaq)
    )
      add("nyse-core");
    if (!arca || nasdaq) add("hours", (r) => /Nasdaq/i.test(r.source));
    if (arca || !nasdaq) add("hours", (r) => /Arca/i.test(r.source));
    if (
      (arca || !nasdaq) &&
      /23\s*\/\s*5|overnight|extend|launch|test|go live/i.test(q)
    )
      add("arca-launch");
    if (
      (!arca || nasdaq) &&
      /3:55|3.55|4:00|open orders|cancel|re.enter|night session/i.test(q)
    )
      add("nasdaq-transition");
    if (/\bbroker|liquidity|spread|limit order/i.test(q)) add("liquidity");
  }
  const namedProducts = [
    ["blueocean", /\b(?:Blue Ocean(?: ATS)?|BOATS)\b/i],
    ["24x", /\b24X\b/i],
    ["cme-es", /\b(?:E[ -]mini S\s*&\s*P\s*500|ES futures)\b/i],
  ].filter(([, pattern]) => pattern.test(q));
  if (namedProducts.length) {
    const productRows = [];
    for (const [group] of namedProducts) {
      add(group);
      const match = ordered.find((row) => row.group === "study:" + group);
      if (match) productRows.push(match);
    }
    const comparing =
      /\b(?:compare|difference|same as|versus|vs\.?|both)\b/i.test(q);
    const relevant = [...productRows];
    if (comparing) {
      for (const row of ordered) {
        if (
          row.group.endsWith("-hours") ||
          (row.group === "study:hours" && (nasdaq || arca))
        )
          relevant.push(row);
      }
    }
    const guidance =
      "Identify each named execution venue or futures contract. A listing's home exchange, the venue handling a broker's order and a futures contract have separate schedules. The planned 24X opening needs new operational evidence before it can be described as live.";
    if (!productRows.length)
      return {
        rows: [],
        answer:
          "I don’t have a matching dated schedule for that particular venue or contract at the requested cutoff.",
        guidance,
      };
    const liveStatus =
      /\b(?:right now|open now|currently open|halted|launched|actually|gone live|already|operating now)\b/i.test(
        q,
      );
    const simple =
      !/\b(?:why|risk|recommend|my account|my broker|my order|return|invest|what if|holiday|tomorrow|yesterday|today)\b/i.test(
        q,
      ) &&
      (!comparing || relevant.length > 1);
    const references = [...new Set(relevant)].slice(0, 6);
    const description = references
      .map((row, index) => row.text + " [" + (index + 1) + "]")
      .join("\n\n");
    const answer =
      simple && !day
        ? (liveStatus
            ? "I don’t have a live operational-status feed for this request. "
            : "") + description
        : "";
    return { rows: references, answer, guidance };
  }
  const derivatives = /\b(?:options?|futures?|crypto(?:currency)?)\b/i.test(q);
  const otherAssets =
    derivatives &&
    !/\bequit(?:y|ies)|stocks?|etfs?|compare|as well|also|mean that/i.test(q);
  if (otherAssets) {
    const equityNotice = framework
      ? ordered.find((r) => r.group === "study:hours")
      : null;
    return {
      rows: equityNotice ? [equityNotice] : [],
      answer: equityNotice
        ? "The " +
          equityNotice.source +
          " 23/5 notice covers eligible cash equities. It does not establish trading hours for that derivative or digital asset. Verify the instrument and its venue’s product-specific session schedule. [1]"
        : "The saved schedules here cover cash equities. To verify derivatives hours, I need a schedule for the particular contract and exchange.",
      guidance: "Trading hours are product-specific.",
    };
  }
  const statusRequest =
    timelyNews(q) ||
    /launch|go live|start(?:ed)?|beg[iau]n|effective|postpone|status|test|scheduled|3:55|open orders/i.test(
      q,
    );
  if (us && (statusRequest || (nasdaq && arca && /overnight|23\s*\/\s*5|extended.hours/i.test(q)))) {
    const venues = [
      ...(!arca || nasdaq ? ["nasdaq"] : []),
      ...(arca || !nasdaq ? ["arca"] : []),
    ];
    for (const place of venues) {
      const cutoff = asOfStamp(q) || day;
      const updates = items
        .filter((r) => {
          if (
            r.group !== "news:" + place ||
            !/23\s*\/\s*5|global trading hours|extended (?:trading )?hours|overnight (?:session|trading)/i.test(
              r.title,
            ) ||
            /\b(?:TRF|options|trade reporting facility)\b/i.test(r.title)
          )
            return false;
          const event = published(r);
          if (
            event.ts > now.getTime() ||
            event.date > end ||
            ((r.details?.firstSeen || r.details?.retrieved) &&
              !availableBy(r,(r.details.firstSeen || r.details.retrieved).length===10?end:now.toISOString())) ||
            !availableBy(r, cutoff)
          )
            return false;
          if (
            cutoff &&
            (cutoff.length > 10
              ? !Number.isFinite(event.ts) || event.ts > Date.parse(cutoff)
              : event.date > cutoff)
          )
            return false;
          return (
            !/test(?:ing)?|pre.production|pre.launch/i.test(r.title) ||
            Boolean(overnightEvent(r))
          );
        })
        .sort((a, b) => publicationKey(b).localeCompare(publicationKey(a)));
      // A routine bulletin after the go-live does not erase the earlier operational record.
      const newest = updates[0],
        status = updates.find((r) => overnightEvent(r));
      if (newest) ordered.unshift(newest);
      if (status && status !== newest) ordered.splice(1, 0, status);
    }
  }
  const live = /\b(?:right now|currently|live now|open now|halted)\b/i.test(q);
  const unknown = locations.filter(
    (id) =>
      id !== "us" && id !== "vietnam" && id !== "china" && !venueGroups[id],
  );
  const coverage = unknown.length
    ? "The saved schedules do not cover " + unknown.join(", ") + ". "
    : "";
  const guidance =
    coverage +
    "Identify the specific exchange, instrument, full business day and local time zone. State scheduled hours as a schedule. Use newer dated operational evidence for a start, postponement or change. A test notice or the passage of a launch date cannot establish actual trading." +
    (live ? " There is no live halt or exchange-open feed." : "") +
    (derivatives
      ? " The cash-equity schedule does not establish derivatives hours."
      : "");
  if (!ordered.length) {
    return {
      rows: [],
      answer:
        locations.length || us || vn
          ? "I don’t have a verified cash-equity session schedule for that venue" +
            (day ? " as of " + day : "") +
            " in the saved readings."
          : "Which exchange’s trading hours do you mean? A listing’s venue determines its local schedule.",
      guidance,
    };
  }
  const homeMarkets = ordered.filter(
    (r) => r.group.endsWith("-hours") && r.group !== "study:hours",
  );
  const crossVenue =
    /\b(?:mean|apply|extend|also trade|all night|automatically|affect the hours|change the hours)\b/i.test(
      q,
    );
  if (
    us &&
    (framework || /\b(?:overnight|extended.hours|after.hours)\b/i.test(q)) &&
    !live &&
    homeMarkets.length &&
    crossVenue &&
    !derivatives &&
    !unknown.length &&
    !day
  ) {
    const usSchedules = ordered.filter((r) => r.group === "study:hours");
    const evidence = [...usSchedules, ...homeMarkets];
    const descriptions = evidence.map(
      (r, i) => r.title + "\n" + r.text + " [" + (i + 1) + "]",
    );
    return {
      rows: evidence,
      answer: [
        "A U.S. venue’s extended schedule applies to eligible securities trading on that venue. The home exchange sets its own trading day.",
        ...(/\b(?:ADRs?|depositary receipts?)\b/i.test(q)
          ? ["An American depositary receipt trades on the venue handling that order. Its underlying shares follow their home exchange’s calendar and local time."]
          : []),
        ...descriptions,
      ].join("\n\n"),
      guidance,
    };
  }
  const usOnly = us && locations.every((area) => area === "us");
  const comparison = overnightComparison(q, ordered, {usOnly, nasdaq, arca, derivatives, day, guidance});
  if (comparison) return comparison;
  const whenActually =
    /\b(?:actually (?:start|open|launch|trad|begin|begun|began)|already (?:start|open|launch|trad)|has .{0,40}(?:launched|begun|started|gone live)|did .{0,40}(?:launch|go live|start|begin)|in operation|proof|confirm(?:ation)?|is .{0,38}(?:already live|live yet)|began trading)\b/i.test(
      q,
    );
  const brokerAccess =
    /\bbroker|every (?:U\.S\. |US )?(?:stock|security)|every listed/i.test(q);
  if (
    usOnly &&
    !derivatives &&
    whenActually &&
    (framework || /overnight|extended.hours/i.test(q))
  ) {
    const wanted =
      nasdaq && !arca
        ? ["nasdaq"]
        : arca && !nasdaq
          ? ["arca"]
          : ["nasdaq", "arca"];
    const output = [],
      sources = [];
    for (const venue of wanted) {
      const label = venue === "arca" ? "NYSE Arca" : "Nasdaq";
      const forVenue = ordered.filter((row) =>
        venue === "arca"
          ? /arca/i.test(row.source)
          : /nasdaq/i.test(row.source),
      );
      if (!forVenue.length) {
        output.push(
          "I have no matching exchange notice for " +
            label +
            " at that cutoff.",
        );
        continue;
      }
      const primary = forVenue.find((r) => overnightEvent(r));
      const fresher =
        primary ||
        forVenue.find((row) => row.group === "news:" + venue) ||
        forVenue.find((row) => row.group === "study:arca-launch") ||
        forVenue[0];
      const event = overnightEvent(fresher);
      const index = sources.push(fresher),
        when = (fresher.details?.published || fresher.date || "").slice(0, 10);
      if (event)
        output.push(
          label +
            (event === "confirmed"
              ? " reported that live overnight trading began"
              : " reported a change to the overnight launch or session") +
            (when ? " in a notice dated " + when : "") +
            ". " +
            fresher.title +
            " [" +
            index +
            "]",
        );
      else
        output.push(
          label +
            " announced an overnight schedule. The newest matching source saved here establishes the announcement. I have no exchange report here confirming that live executions began. [" +
            index +
            "]",
        );
    }
    if (brokerAccess)
      output.push(
        "A venue test cannot establish whether your broker accepts that security overnight. Check the broker’s eligible symbols, sessions and order types.",
      );
    return { rows: sources, answer: output.join("\n\n"), guidance };
  }
  const transition = ordered.find((r) => r.group === "study:nasdaq-transition");
  const issuerHours = ordered.find(
    (r) => r.group === "study:hours" && r.source === "Nasdaq",
  );
  if (
    usOnly &&
    nasdaq &&
    !arca &&
    !derivatives &&
    !live &&
    transition &&
    issuerHours &&
    /3:55|open orders|outstanding orders/i.test(q) &&
    !/why|impact|recommend|liquidity|my broker/i.test(q)
  ) {
    const change = ordered.find(
      (r) =>
        r.group === "news:nasdaq" &&
        (r.details?.published || r.date || "").slice(0, 10) > "2026-11-20" &&
        (overnightEvent(r) === "changed" ||
          /\b(?:3:55|03:55|order (?:re.entry|purge|cancellation)|open orders|outstanding orders|session (?:end|boundary)|trading hours schedule|session times|overnight (?:trading )?cutoff)\b/i.test(
            r.title + " " + r.text,
          )),
    );
    const text =
      "Under Nasdaq’s November 20, 2026 schedule, the overnight session ends at 3:55 a.m. Eastern and outstanding orders are canceled. To participate in a later session, the firm must enter the order again. [1] Premarket opens at 4:00 a.m. and the regular opening cross stays at 9:30 a.m. Eastern. [2]";
    return {
      rows: change
        ? [transition, issuerHours, change]
        : [transition, issuerHours],
      answer: change
        ? text +
          "\n\nNasdaq subsequently published “" +
          change.title +
          "” on " +
          change.date +
          ". Check that notice for the latest terms before relying on the earlier schedule. [3]"
        : text,
      guidance,
    };
  }
  const dated =
    /\b(?:today|tomorrow|yesterday|this (?:week|month)|holiday|early close|half.day|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|(?:19|20)\d{2})\b/i.test(
      q,
    );
  const complex =
    /\b(?:why|impact|imply|implies|mean that|does that mean|settlement|recommend|risk|broker|every|all night|can I|could I|liquid|after.hours|convert|actually|launched|live|right now|is it open|investment|halt|compare returns)\b/i.test(
      q,
    );
  const explicitSchedule =
    /regular|normal|full.day|trading hours|market hours|local time|lunch|continuous trading|opening auction|closing auction|pre.open/i.test(
      q,
    );
  const asksNotice=/\b(?:scheduled|announced|published)\b.{0,65}\b(?:hours|session)\b|\b(?:hours|session)\b.{0,35}\b(?:scheduled|announced|published)\b/i.test(q);
  if(usOnly && nasdaq!==arca && asksNotice && !complex && !dated && !day && !live && !derivatives &&
     !/\b(?:and (?:why|how|what|does|are|which)|changes?|compared?|impact|fee|duration|broker|orders?|holiday)\b/i.test(q)){
    const guide=nasdaq?issuerHours:ordered.find(r=>r.group==="study:hours" && /Arca/.test(r.source));
    if(guide){
      const notice=ordered.find(r=>r.group==="news:"+(nasdaq?"nasdaq":"arca") &&
        publicationKey(r).slice(0,10)>=(guide.date||"").slice(0,10));
      const rows=notice?[guide,notice]:[guide];
      const update=notice?"\n\nA later exchange notice dated "+(notice.details?.published||notice.date||"").slice(0,10)+" is saved here: "+notice.title+" [2]":"";
      return {rows,answer:guide.text+" [1]"+update,guidance};
    }
  }
  const regional = ordered.filter(
    (r) => r.group?.endsWith("-hours") && r.group !== "study:hours",
  );
  const monitoredVenues = {
    "study:tokyo-hours": "news:tokyo",
    "study:hongkong-hours": "news:hong-kong",
    "study:india-hours": "news:india",
  };
  const recentNotices = regional.flatMap((guide) => {
    const feed = monitoredVenues[guide.group];
    const checked = guide.date?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if (!feed || !checked) return [];
    const change = items
      .filter((row) => {
        if (
          row.group !== feed ||
          !row.title ||
          !row.date ||
          row.date <= checked ||
          row.date > (day || end)
        )
          return false;
        if (
          (row.details?.published &&
            Date.parse(row.details.published) > now.getTime()) ||
          (day &&
            (!row.details?.firstSeen ||
              row.details.firstSeen.slice(0, 10) > day))
        )
          return false;
        if (
          /derivative|options?|futures?|holiday|test(?:ing)?|exercise|typhoon|temporary|half.day|early close/i.test(
            row.title,
          )
        )
          return false;
        if (
          feed === "news:india" &&
          !/\b(?:NSE|cash equit|equity cash|stock exchange)/i.test(row.title)
        )
          return false;
        return /(?:trad(?:e|ing)|market|session) (?:hours|timetable)|(?:opening|closing) (?:auction )?time/i.test(
          row.title,
        );
      })
      .sort((a, b) => publicationKey(b).localeCompare(publicationKey(a)))[0];
    return change ? [change] : [];
  });
  if (
    !day &&
    !dated &&
    !live &&
    !complex &&
    !derivatives &&
    !unknown.length &&
    !us &&
    explicitSchedule &&
    regional.length
  ) {
    const evidence = [...regional, ...new Set(recentNotices)];
    const schedule = regional.map((r, i) => {
      const checked = r.date?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
      return (
        r.title +
        "\n" +
        (checked
          ? "Regular schedule in the reference checked " + checked + ". "
          : "") +
        r.text +
        " [" +
        (i + 1) +
        "]"
      );
    });
    for (const notice of evidence.slice(regional.length)) {
      schedule.push(
        "The publisher subsequently posted “" +
          notice.title +
          "” on " +
          notice.date +
          ". Check the linked notice for its effective date before using the earlier schedule. [" +
          (evidence.indexOf(notice) + 1) +
          "]",
      );
    }
    return {
      rows: evidence,
      answer: schedule.join("\n\n"),
      guidance,
    };
  }
  return {
    rows: [...new Set([...recentNotices, ...ordered])].slice(0, 6),
    answer: "",
    guidance,
  };
}
function publicationKey(r) {
  return r.details?.published || r.date || "";
}

export function studyMatches(q, items) {
  return findStudyReadings(q,items);
}
