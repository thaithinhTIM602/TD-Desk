import {businessPricing,inventoryAmount} from "./firm-pricing.js";
import {marketEventEvidence,futureStockOutcome,benchmarkComparison,returnBasisContext} from "./market-events.js";
import {numberedPresidency,presidentialFirsts} from "./us-presidential-history.js";
import {paymentEvidence} from "./payment-rails.js";
import {annualEvidence,annualQuery} from "./annual-evidence.js";
import {officeEvidence,officeQuery} from "./office-evidence.js";
import {accrualTiming} from "./accrual-timing.js";
import {depositEvidence,bankPaymentContinuity} from "./deposit-protection.js";
import {causalStudy} from "./causal-study.js";
import {crossRateEvidence} from "./cross-rate.js";
import {constitutionalEvidence,fairPlayEvidence,ceasefireEvidence} from "./government-reasoning.js";
import {passThroughEvidence,fedRateMeasure,suppliedBasket,hypotheticalBasketContext} from "./macro-reasoning.js";
import {dateIssue} from "./evidence-calendar.js";
import {bestSentence} from "./learning-core.js";
import {outsideStudyTopic} from "./study-search.js";
import {bankEquityEvidence} from "./balance-sheet.js";
import {limitOrderEvidence,overnightVenueEvidence} from "./order-evidence.js";
import { settlementEvidence } from "./settlement-study.js";
import { glossaryAnswer } from "./study-glossary.js";
import { marketClock } from "./market-clock.js";
import { internationalEvidence, regionsIn } from "./international-evidence.js";
import { economicEvidence, asOfDay, asOfStamp, withinCutoff } from "./economic-evidence.js";
import { timelyNews, singlePublisherHeadlines, newsEvidence, isLiveQuote, hoursEvidence, studyMatches, namedNewsRegion, newsPublisherFilter } from "./world-evidence.js";
export { timelyNews };

const stop=new Set(("a an the why how do does to and it this that is its in when of what tell explain latest recent current most news about me my for us u s as from at rate please did are be on with more top today last new update " +
  "says say which who who’s was were have has could would should can are much many also question").split(" "));
const agencyWords = new Set(["federal","reserve","board","bank","banks","banking","department","government","rules","rule","announces","announced"]);
const cache=new Map();
function tokens(value){
  return [...new Set(value.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[])].filter(word=>word.length>1&&!stop.has(word));
}
function indexed(item){
  const key=item.url||item.title, cached=cache.get(key);
  if(cached && cached.title===item.title && cached.text===item.text)return cached;
  const index={title:item.title,text:item.text,titleWords:new Set(tokens(item.title)),bodyWords:new Set(tokens(item.text))};
  if(cache.size>=512&&!cached)cache.delete(cache.keys().next().value);
  cache.set(key,index);
  return index;
}

// These short passages are quotations from the linked publications. A narrow
// subject match keeps them out of personal writing, translations and newer news.
const readings = [
  {title:"How Congress authorized Treasury to finance TARP",source:"U.S. Code, 12 U.S.C. § 5228",date:"2008-10-03",
   text:"the Secretary may use the proceeds of the sale of any securities issued under chapter 31 of title 31",
   url:"https://uscode.house.gov/us/usc/119-118/t12/s5228/",
   matches:q=>/\b(?:tarp|citigroup|bank (?:bailouts?|rescues?))\b/iu.test(q) && /\b(?:fund(?:ing|ed)?|financ(?:e|ed|ing)|borrow(?:ed|ing)?|print(?:ing|ed)? money|paid for|pay for|where.{1,18}money)\b/iu.test(q)},
  {title:"Federal Reserve securities purchases and bank reserves",source:"Federal Reserve Board, Chairman Ben Bernanke",date:"2012-10-01",
   text:"Increased bank reserves held at the Fed don't necessarily translate into more money or cash in circulation",
   url:"https://www.federalreserve.gov/newsevents/speech/bernanke20121001a.htm",
   matches:q=>/\b(?:the fed|federal reserve|quantitative easing|bank reserves|asset purchases|tarp)\b/iu.test(q) && /\b(?:print(?:ing|ed)? money|create[sd]? reserves|inflation|money (?:creation|supply)|moneti[sz](?:e|ing))\b/iu.test(q)},
  {title:"What a basis point measures",source:"U.S. Securities and Exchange Commission",date:"Investor.gov glossary",
   text:"One one-hundredth (.01) of a percentage point.",
   url:"https://www.investor.gov/introduction-investing/investing-basics/glossary/basis-point",
   matches:q=>/\bbasis[- ]points?\b/iu.test(q) || /\bbps?\b/iu.test(q) && /\b(?:rate|yield|fee|percent|conversion)\b/iu.test(q)},
  {title:"Klosko on presumptive public goods",source:"George Klosko, Political Studies",date:"1990",
   text:"public goods that are indispensable to the typical member of society",
   url:"https://onlinelibrary.wiley.com/doi/abs/10.1111/j.1467-9248.1990.tb01488.x",
   matches:q=>/\b(?:klosko|presumptive (?:public )?goods?)\b/iu.test(q) && /\b(?:presumptive|public goods?|indispensable|benefits?|discretionary)\b/iu.test(q)},
  {title:"Mortgage securitization in the subprime crisis",source:"Federal Reserve History",date:"2013-11-22",
   text:"In the early and mid-2000s, high-risk mortgages became available from lenders who funded mortgages by repackaging them into pools that were sold to investors.",
   url:"https://www.federalreservehistory.org/essays/subprime-mortgage-crisis",
   matches:q=>/\b(?:subprime|mortgage.backed|securiti[sz]ation|mortgage securit(?:y|ies)|housing (?:crash|crisis|bubble))\b/i.test(q) || /\b(?:mortgages?|home loans?)\b/i.test(q)&&/\b(?:bundled?|pools?|packaged|bonds?)\b/i.test(q)},
  {title:"Citigroup and the two TARP investments",source:"U.S. Treasury",date:"2013-02-05",
   text:"Treasury invested $45 billion in Citigroup through the Capital Purchase Program ($25 billion) and Targeted Investment Program ($20 billion).",
   url:"https://home.treasury.gov/news/press-releases/tg1841",
   matches:q=>/\b(?:citi|citibank|citigroup)\b/i.test(q)&&/\b(?:rescue|bailout|bail out|bailed|tarp|treasury|taxpayer|invested|investment|2008)\b/i.test(q)},
  {title:"Why the initial TARP outlay differs from its ultimate cost",source:"U.S. Treasury",date:"TARP cost methodology",
   text:"the ultimate cost of that loan to the government will depend on future repayments.",
   url:"https://home.treasury.gov/system/files/136/Methodology%20to%20Calculate%20Estimated%20TARP%20Cost_FINAL.pdf",
   matches:q=>/\b(?:tarp|bank bailout|bank rescue|citigroup)\b/i.test(q)&&/\b(?:costs?|outlay|cash|repayments?|taxpayers?|taxpayers’ money)\b/i.test(q)},
  {title:"What Python input() returns",source:"Python 3.14 documentation",date:"Built-in functions",
   text:"The function then reads a line from input, converts it to a string (stripping a trailing newline), and returns that.",
   url:"https://docs.python.org/3.14/library/functions.html#input",
   matches:q=>/\binput\s*\(\s*\)/i.test(q)||/\bpython\b/i.test(q)&&/\b(?:inputs?|user input)\b/i.test(q)},
  {title:"Why a Python expression can display a value",source:"Python 3.14 language reference",date:"Expression statements",
   text:"In interactive mode, if the value is not None, it is converted to a string using the built-in repr() function",
   url:"https://docs.python.org/3.14/reference/simple_stmts.html#expression-statements",
   matches:q=>/\b(?:python|colab|jupyter|notebook|interactive interpreter)\b/i.test(q)&&/\b(?:displays?|prints?|twice|repeats?|again|outputs?|repr)\b/i.test(q)}
];
export function asPassage(item) {
  const details = item.details || {};
  const labels = [item.source];
  if (details.kind === "study note") labels.push("TD Desk study note");
  if (details.period) labels.push("period " + details.period);
  if (details.stage) labels.push(details.stage);
  if (details.published) labels.push("published " + details.published);
  else if (item.date) labels.push(item.date);
  if (details.retrieved && details.metric)
    labels.push("checked " + details.retrieved.slice(0, 10));
  return {
    name: item.title,
    anchor: labels.join(" · "),
    text: item.text,
    url: item.url,
    public: true,
  };
}
function legacyReadings(q, items) {
  const lower = q.toLowerCase(),
    parts = tokens(lower);
  const anchored = readings.filter((r) => r.matches(q));
  const news = timelyNews(q);
  const subject = parts.filter((word) => !agencyWords.has(word));
  const ranked = [];
  for (const item of items) {
    if (
      !item.title ||
      !item.text ||
      item.details?.metric ||
      /^(?:news|study|policy):/.test(item.group) ||
      item.group === "fed"
    )
      continue;
    const idx = indexed(item);
    const hit = subject.filter((word) => idx.titleWords.has(word)),
      body = subject.filter((w) => w.length >= 4 && idx.bodyWords.has(w));
    let score =
      hit.length >= 2 || hit.some((w) => w.length >= 6) ? 3 * hit.length : 0;
    if (item.title.length > 4 && lower.includes(item.title.toLowerCase()))
      score += 12;
    if (
      !score &&
      item.group?.startsWith("official:") &&
      body.length >= 2 &&
      body.length >= Math.min(subject.length, 3)
    )
      score = 3;
    if (
      item.group === "fred" &&
      /unemployment|jobless|unrate/i.test(q) &&
      !news
    )
      score += 6;
    if (score) ranked.push({ item, score: score + Math.min(2, body.length) });
  }
  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      String(b.item.date).localeCompare(String(a.item.date)),
  );
  return { anchored, others: ranked.slice(0, 2).map((x) => x.item) };
}
function uniqueRows(rows) {
  const seen = new Set();
  return rows.filter((r) => r?.url && !seen.has(r.url) && seen.add(r.url));
}
const personal =
  /\b(?:rewrite|rephrase|translate|proofread|my (?:notes?|files?|paragraph|essay|draft|sample|spreadsheet|table)|use only (?:the|my) (?:file|passage)|based (?:solely |only )?on the (?:following|uploaded)|without (?:using )?(?:the )?(?:sources|saved readings))\b/i;
const historyQuestion =
  /\b(?:crisis of (?:19|20)\d{2}|(?:19|20)\d{2} (?:financial crisis|bank rescue)|great recession|great depression|dot.com bubble)\b/i;
const timeSubject =
  /\b(?:news|headlines?|settlement|market|markets|econom\w*|compan\w*|corporat\w*|earnings|business|stocks?|securit\w*|equities|treasur\w*|industr\w*|policy|politic\w*|geopolitic\w*|election\w*|govern\w*|cpi|inflation|tariffs?|gdp|trade|trading|bonds?|exchanges?|regulat\w*|parliament\w*|bills?|laws?|GovInfo|briefing|ceasefire|diploma\w*|federal|fed|fomc|energy|crude|oil|central bank|unemployment|international affairs|conflict|sanctions?)\b/i;
function legislationByNumber(q, items, now) {
  const requests = [];
  for (const m of q.matchAll(
    /\b(?:public\s+law|P\.?\s*L\.?)\s*(\d{2,3})\s*[-–—]\s*(\d{1,5})\b/gi,
  )) {
    requests.push({
      label: "Public Law " + m[1] + "-" + m[2],
      group: "news:us-laws",
      key: "PLAW-" + m[1] + "publ" + Number(m[2]),
    });
  }
  const congress = q.match(
    /\b(\d{2,3})(?:st|nd|rd|th)\s+Congress\b|\bCongress\s+(\d{2,3})\b/i,
  );
  const session = congress ? congress[1] || congress[2] : "";
  for (const m of q.matchAll(
    /\b(H\s*\.\s*R\s*\.|HR\b|S\.\s*|Senate Bill\s+|House Bill\s+)\s*(\d{1,5})\b/gi,
  )) {
    if (
      /[a-z]\.$/i.test(q.slice(0, m.index)) ||
      /(?:state|assembly|provincial)\s*$/i.test(q.slice(0, m.index)) ||
      /\b(?:state legislature|state bill|state senate|state assembly)\b/i.test(
        q,
      )
    )
      continue;
    // An unqualified long-form "House Bill 12" can also be a state measure.
    if (
      /Bill/i.test(m[1]) &&
      !/\b(?:federal|Congress|U\.S\.|United States)\b/i.test(q)
    )
      continue;
    const house = m[1][0].toLowerCase() === "h";
    requests.push({
      label:
        (house ? "H.R. " : "S. ") +
        m[2] +
        (session ? " (Congress " + session + ")" : ""),
      group: "news:us-enrolled",
      number: Number(m[2]),
      chamber: house ? "hr" : "s",
    });
  }
  if (!requests.length || requests.length > 5) return null;
  const day = asOfDay(q),
    stamp = asOfStamp(q),
    refs = [],
    lines = [];
  const relevant = items.filter((row) => {
    if (!row.group?.startsWith("news:us-") || !row.details?.published)
      return false;
    const published = Date.parse(row.details.published);
    if (!Number.isFinite(published) || published > now.getTime()) return false;
    if (!day) return true;
    const first = row.details.firstSeen || row.details.retrieved;
    return (
      withinCutoff(row.details.published, stamp || day) &&
      withinCutoff(first, stamp || day)
    );
  });
  for (const request of requests) {
    const hits = relevant.filter((row) => {
      if (row.group !== request.group) return false;
      try {
        const u = new URL(row.url);
        if (u.hostname !== "www.govinfo.gov" && u.hostname !== "govinfo.gov")
          return false;
        const match = u.pathname.match(
          /^\/app\/details\/(BILLS-(\d+)(hr|s)(\d+)enr|PLAW-\d+publ\d+)\/?$/i,
        );
        return (
          match &&
          (request.key
            ? match[1].toLowerCase() === request.key.toLowerCase()
            : match[3] === request.chamber &&
              +match[4] === request.number &&
              (!session || match[2] === session))
        );
      } catch {
        return false;
      }
    });
    if (!hits.length) {
      lines.push(
        "I don’t have a matching saved GovInfo record for " +
          request.label +
          (day ? " at the " + day + " cutoff" : "") +
          ". The local collection covers recent postings.",
      );
      continue;
    }
    for (const hit of hits.slice(0, 3)) {
      let index = refs.findIndex((row) => row.url === hit.url);
      if (index === -1) {
        index = refs.length;
        refs.push(hit);
      }
      const term = hit.url.match(/BILLS-(\d+)/i)?.[1];
      const status = request.key
        ? "GovInfo identifies this as an enacted public law. Check the text for the approval date and the effective dates of individual provisions."
        : "This is an enrolled bill" +
          (term ? " from Congress " + term : "") +
          ". Enrollment establishes that both chambers agreed on the text. This entry alone does not verify enactment.";
      lines.push(
        hit.title +
          ". " +
          status +
          " GovInfo posted or updated this copy on " +
          hit.details.published.slice(0, 10) +
          " (UTC). [" +
          (index + 1) +
          "]",
      );
    }
  }
  const guidance =
    "Match bill numbers within a Congress and keep enrollment, enactment, effective dates and repository publication distinct. Titles and feed descriptions alone cannot establish substantive provisions.";
  if (
    refs.length &&
    /\b(?:how (?:does|would|will)|what (?:does|would|will)|requirements?|require[sd]?|provisions?|cost|budget|tax effects?|spending|appropriat\w+|eligibility)\b/i.test(
      q,
    )
  ) {
    lines.push(
      "The saved record identifies the document and its stage. Read the linked text to verify what a particular provision requires or costs.",
    );
  }
  return { rows: refs, answer: lines.join("\n\n"), guidance };
}

function buildPlan(question, state = {}, now = new Date()) {
  const q = String(question || "").trim(),
    items = Array.isArray(state.items) ? state.items : [];
  const plan = (
    rows,
    answer = "",
    guidance = "",
    strict = false,
    kind = "Saved public sources",
  ) => ({
    refs: uniqueRows(rows).map(asPassage),
    answer,
    guidance,
    strict,
    kind,
  });
  if (!q || personal.test(q) || outsideStudyTopic(q)) return plan([]);
  const headlines = singlePublisherHeadlines(q, items, now);
  if (headlines) return plan(headlines.rows, headlines.answer, headlines.guidance, true, "Dated public reports");
  const numbered = numberedPresidency(q) || presidentialFirsts(q,items);
  if (numbered) return plan(numbered.rows, numbered.answer, "", true, "U.S. presidential history");
  const venue = overnightVenueEvidence(q,items);
  if(venue)return plan(venue.rows,venue.answer,"",true,"Order execution venues");
  const supplied = benchmarkComparison(q,items) || suppliedBasket(q,items) || returnBasisContext(q,items);
  if(supplied)return plan(supplied.rows,supplied.answer,"",true,"Calculation from your figures");
  const example = hypotheticalBasketContext(q,items);
  if(example)return plan(example.rows,"",example.guidance,false,"Calculation from your figures");
  const truce = ceasefireEvidence(q,items);
  if(truce)return plan(truce.rows,truce.answer,"",true,"Ceasefire evidence");
  const forecast = futureStockOutcome(q,items);
  if(forecast)return plan(forecast.rows,forecast.answer,"",true,"Investment risk");
  const office = officeQuery(q);
  if (office) {
    const record = officeEvidence(office, state.officeRows || items, now);
    return plan(record.rows, record.answer, "", true, "Government office registers");
  }
  const annual = annualQuery(q, now);
  if (annual) {
    const record = annualEvidence(annual, state.annualTables || [], now);
    return plan(record.rows, record.answer, "", true, "World Development Indicators");
  }
  const asof = asOfDay(q),
    today = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
  const instant = asOfStamp(q);
  const timely=timelyNews(q);
  const requestedPublisher=timely && newsPublisherFilter(q).include.size>0;
  const timedSubject =
    requestedPublisher || timeSubject.test(q) || /\b(?:H\.R\.|S\.\s*\d|HR\s+\d|P\.L\.\s*\d)/i.test(q);
  const invalidDate=timedSubject ? dateIssue(q) : "";
  if(invalidDate)return plan([],invalidDate,"",true,"Evidence date");
  if (
    asof &&
    !instant &&
    /\b(?:at|by|before)\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m|p\.?m|ET|UTC|GMT|EST|EDT)\b|\d{1,2}:\d{2}\s*(?:ET|UTC|GMT|EDT|EST)\b/i.test(
      q,
    ) &&
    timedSubject
  )
    return plan(
      [],
      "For an intraday evidence check, provide the cutoff in ISO date and time with an offset, for example 2026-12-03T09:30:00-05:00.",
      "",
      true,
    );
  if (
    (instant ? Date.parse(instant) > now.getTime() : asof && asof > today) &&
    timedSubject
  )
    return plan(
      [],
      "That as-of date (" +
        asof +
        ") is in the future. The latest date I can check on this Mac is " +
        today +
        ".",
      "",
      true,
    );
  if (!asof) {
    const payment=paymentEvidence(q,items);
    if(payment)return plan(payment.rows,payment.answer,"",true,"Trading and payment systems");
    const fairPlay=fairPlayEvidence(q,items);
    if(fairPlay)return plan(fairPlay.rows,fairPlay.answer,"",true,"Political theory sources");
    const constitution=constitutionalEvidence(q,items);
    if(constitution)return plan(constitution.rows,constitution.answer,"",true,"Constitutional source");
    const fx=crossRateEvidence(q,items);
    if(fx)return plan(fx.rows,fx.answer,"",true,"Currency quote convention");
    const fed=fedRateMeasure(q,items);
    if(fed)return plan(fed.rows,fed.answer,"",true,"Federal funds source");
    const inventory=inventoryAmount(q,items);
    if(inventory)return plan(inventory.rows,inventory.answer,"",true,"IAS 2 inventory source");
    const business=businessPricing(q,items);
    if(business)return plan(business.rows,business.answer,"",true,"Business pricing sources");
    const accrued=accrualTiming(q,items);
    if(accrued)return plan(accrued.rows,accrued.answer,"",true,"Financial reporting source");
    const continuity=bankPaymentContinuity(q,items);
    if(continuity)return plan(continuity.rows,continuity.answer,"",true,"FDIC resolution sources");
    const coverage=depositEvidence(q,items);
    if(coverage)return plan(coverage.rows,coverage.answer,"",true,"Deposit and investor protection");
    const eventStudy=marketEventEvidence(q,items);
    if(eventStudy)return plan(eventStudy.rows,eventStudy.answer,"",true,"Market event study");
    const causal=causalStudy(q,items);
    if(causal)return plan(causal.rows,causal.answer,"",true,"Policy evaluation");
    const prices=passThroughEvidence(q,items);
    if(prices)return plan(prices.rows,prices.answer,"",true,"Exchange-rate source");
    const ledger=bankEquityEvidence(q,items);
    if (ledger) return plan(ledger.rows,ledger.answer,"",true,"Balance-sheet source");
    const order=limitOrderEvidence(q,items);
    if (order) return plan(order.rows,order.answer,"",true,"SEC limit order source");
    const settlement = settlementEvidence(q, items, now);
    if (settlement) return plan(settlement.rows, settlement.answer, "", true, "Settlement sources");
    const entry = glossaryAnswer(q, items);
    if (entry) return plan(entry.rows, entry.answer, "", true, "Study sources");
  }
  if (isLiveQuote(q)) {
    const past =
      /\b(?:yesterday|last close|last (?:monday|tuesday|wednesday|thursday|friday)|(?:19|20)\d{2})\b/i.test(
        q,
      ) && !/(?:right now|executable ask)/i.test(q);
    return plan(
      [],
      past
        ? "I don’t have a verified historical securities price for that date. Check the official closing print or a dated price record for the symbol, listing venue and requested session."
        : "TD Desk has no live securities quote for that request. To verify an executable price, check a timestamped bid or ask for the security and trading venue in your broker’s quote screen.",
      "",
      true,
    );
  }
  // This conceptual comparison needs both the definition of the earnings metric
  // and the classification of cash movements. A firm-specific figure needs its filing.
  if (
    !asof && !timelyNews(q) &&
    /\badjusted EBITDA\b/i.test(q) &&
    /\b(?:operating cash flows?|cash flows? from operat(?:ions|ing activities)|CFO|OCF)\b/i.test(q) &&
    /\b(?:necessarily|prove|guarantee|imply|mean|difference|possible|coexist|always|versus|vs|compare)\b|\bcan\b.+\b(?:positive|negative)\b/i.test(q) &&
    !/\d|[$€£¥%]|\b(?:calculate|compute|how much|quarter|year|filing|ticker|fiscal|annual report|quiz|forecast|predict|free cash flow|IFRS)\b/i.test(q)
  ) {
    const earnings = items.find(item => item.group === "study:adjusted-earnings");
    const activities = items.find(item => item.group === "study:business");
    if (earnings && activities) {
      return plan(
        [earnings, activities],
        "Adjusted EBITDA is a company-defined measure of earnings, so it can be positive even when operating cash flow is negative [1]. "
          + "Inventory or unpaid customer bills can absorb operating cash, while a cash purchase of long-lived equipment for the company's own use belongs under investing activities [2].",
        "",
        true,
        "SEC financial reporting sources",
      );
    }
  }

  // The identity of the legal payer does not determine whose purchasing power
  // changes. A separate historical question still uses its named USITC study.
  if (!asof && /\b(?:tariffs?|import dut(?:y|ies))\b/iu.test(q) && !timelyNews(q)) {
    const words=q.toLowerCase().replace(/u\.\s*s\.?/gu,"us").replace(/[-.!?,:’']/gu," ").replace(/\s+/gu," ").trim();
    const allowed=/^(?:us|united|states|american|a|an|the|i|in|for|on|to|at|as|who|which|what|why|how|is|do|does|of|and|or|actually|ultimately|really|generally|legally|always|up|ends|end|pay|pays|paying|paid|sends?|sending|remits?|writes?|writes|check|payment|money|customs|treasury|duty|duties|tariffs?|import|imports|importer|importers|of|record|exporters?|retailers?|shoppers?|consumers?|firms?|buyers?|sellers?|government|foreign|domestic|economic|legal|costs?|incidence|burden|absorb|absorbs|bears?|bear|one|two|1|2|sentence|sentences|short|briefly|explain|tell|me|please|difference|versus|between|whether|really|pass|passes|along|part|carries|collects|charged|are|person|businesses|it|is|that|same|under|both|has|over|answer|respond|give|provide)$/u;
    if(/\b(?:us|united states|american)\b/u.test(words)&&/\b(?:tariffs?|import dut(?:y|ies))\b/u.test(words)&&
       /\b(?:customs|remits?|sends? the payment|legal payer|treasury|writes? the check)\b/u.test(words)&&
       /\b(?:economic (?:cost|burden|incidence)|ultimately|actually (?:pays?|bears?)|incidence|ends? up paying)\b/u.test(words)&&
       words.split(" ").every(w=>allowed.test(w))) {
      const law=items.find(m=>m.group==="study:importer-duty"),burden=items.find(m=>m.group==="study:tariff-burden");
      if(law&&burden){
        const compact=/\b(?:one|1) (?:short )?sentence\b/u.test(words);
        const answer=compact?"The U.S. importer of record normally pays the duty to Customs [1], while buyers and sellers can share its economic cost through changes in prices and margins [2].":
          "The U.S. importer of record normally pays the duty to Customs [1]. Buyers can pay higher prices and sellers can earn less, with the split depending on how strongly each side responds to price changes [2].";
        return plan([law,burden],answer,"",true,"U.S. tariff payments and economic incidence");
      }
    }
  }
  if (
    !asof && !timelyNews(q) &&
    /\b(?:tariffs?|import dut(?:y|ies))\b/i.test(q) &&
    /\b(?:U\.?S\.?\b|United States|American|USITC|section(?:s)? 232|section(?:s)? 301)\b/i.test(q) &&
    /\b(?:who (?:really |ultimately )?(?:pays?|paid|bears?|bore|absorbs?|remits?)|who makes the payment|pass.through|tariff incidence)\b/i.test(q) &&
    !/\b(?:calculate|how much (?:do I|will I)|my shipment|quiz|exam me|tariff rate|Canada|Mexico|EU|European Union|what if)\b|[$€£%]/i.test(q)
  ) {
    const payer = items.find(row => row.group === "study:importer-duty");
    const incidence = items.find(row => row.group === "study:trade-incidence");
    if (payer && incidence) return plan(
      [payer, incidence],
      "The U.S. importer of record generally pays estimated duties to Customs [1]. "
        + "In the U.S. International Trade Commission's 2018 to 2021 study of Section 232 and 301 tariffs, importers bore nearly the full cost through higher prices at the border on average [2]. "
        + "Retail pass-through is a separate question. How much shoppers paid depended on what businesses did with their margins, suppliers and selling prices [2].",
      "",
      true,
      "U.S. tariff law and evidence",
    );
  }
  const legislativeRecord = legislationByNumber(q, items, now);
  if (legislativeRecord)
    return plan(
      legislativeRecord.rows,
      legislativeRecord.answer,
      legislativeRecord.guidance,
      true,
      "Legislative records",
    );
  const converted = marketClock(q);
  if (converted) return plan([], converted, "", true, "Time-zone conversion");
  const hours = hoursEvidence(q, items, now);
  if (hours)
    return plan(
      hours.rows,
      hours.answer,
      hours.guidance,
      true,
      "Exchange sources",
    );
  const econ =
    internationalEvidence(q, state, now) ||
    economicEvidence(q, state, now, regionsIn(q, items));
  if (econ) {
    let related = [];
    if (!econ.answer) {
      related = studyMatches(q, items);
      if (/\b(?:headlines?|news|what happened|announcement)\b/i.test(q))
        related = [...newsEvidence(q, items, now).rows, ...related];
    }
    return plan(
      [...econ.rows, ...related].slice(0, 6),
      econ.answer,
      econ.guidance,
      true,
      "Official economic data",
    );
  }
  if (
    timely &&
    (requestedPublisher || timeSubject.test(q) ||
      (namedNewsRegion(q) &&
        /what happened|headlines|notices?|bulletins?|press releases?|developments|what.{1,3}going on|briefing|latest events/i.test(
          q,
        ))) &&
    !historyQuestion.test(q)
  ) {
    const news = newsEvidence(q, items, now);
    return plan(
      news.rows,
      news.answer,
      news.guidance,
      true,
      "Dated public reports",
    );
  }
  const savedByCutoff = (row) => {
    if (!asof) return true;
    const captured = row.details?.firstSeen || row.details?.retrieved;
    const checked = captured || row.date?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    return withinCutoff(checked, instant || asof);
  };
  const eligible = asof ? items.filter(savedByCutoff) : items;
  const { anchored, others } = legacyReadings(q, eligible),
    studies = studyMatches(q, eligible);
  const rows = uniqueRows([
    ...studies.slice(0, 2),
    ...anchored.filter(savedByCutoff),
    ...studies.slice(2),
    ...others,
  ]).slice(0, 4);
  if (asof && !rows.length)
    return plan(
      [],
      "I have no matching saved source captured by " +
        (instant || asof) +
        " for that claim.",
      "",
      true,
    );
  return plan(
    rows,
    "",
    studies.length
      ? "TD Desk study notes paraphrase the linked publishers. Attribute findings to the correct jurisdiction, period and population. Label worked examples and reasoning as such."
      : "",
    false,
  );
}
const publisherNames = [
  ["HKMA", /^(?:Hong Kong Monetary Authority|HKMA)\b/i, ["hkma.gov.hk"]],
  ["Bank of Korea", /^(?:Bank of Korea|BOK)\b/i, ["bok.or.kr"]],
  ["African Development Bank", /^(?:African Development Bank|AfDB)\b/i, ["afdb.org"]],
  ["Banco Central do Brasil", /^(?:Banco Central do Brasil|Central Bank of Brazil|BCB)\b/i, ["bcb.gov.br"]],
  [
    "GovInfo",
    /^(?:GovInfo|(?:U\.?S\.? )?Government Publishing Office)\b/i,
    ["govinfo.gov"],
  ],
  [
    "UK Parliament",
    /^(?:UK|British|United Kingdom) Parliament\b/i,
    ["parliament.uk"],
  ],
  ["IFRS Foundation", /^(?:IFRS Foundation|IFRS)\b/i, ["ifrs.org"]],
  ["CME", /^(?:CME Group|CME)\b/i, ["cmegroup.com"]],
  ["IMF", /^(?:International Monetary Fund|IMF)\b/i, ["imf.org"]],
  ["Reuters", /^Reuters\b/i, ["reuters.com"]],
  ["Bloomberg", /^Bloomberg\b/i, ["bloomberg.com"]],
  ["World Bank", /^World Bank\b/i, ["worldbank.org"]],
  ["Eurostat", /^Eurostat\b/i, ["ec.europa.eu/eurostat"]],
  ["BLS", /^(?:BLS|(?:U\.?S\.? )?Bureau of Labor Statistics)\b/i, ["bls.gov"]],
  ["BEA", /^(?:BEA|(?:U\.?S\.? )?Bureau of Economic Analysis)\b/i, ["bea.gov"]],
  [
    "ONS",
    /^(?:(?:UK|U\.K\.) )?(?:ONS|Office for National Statistics)\b/i,
    ["ons.gov.uk"],
  ],
  ["ECB", /^(?:ECB|European Central Bank)\b/i, ["ecb.europa.eu"]],
  ["BIS", /^(?:BIS|Bank for International Settlements)\b/i, ["bis.org"]],
  ["GAO", /^(?:GAO|Government Accountability Office)\b/i, ["gao.gov"]],
  [
    "New York Fed",
    /^(?:New York Fed(?:eral Reserve)?|Federal Reserve Bank of New York)\b/i,
    ["newyorkfed.org", "newyorkfed.org/markets"],
  ],
  [
    "Federal Reserve",
    /^(?:Federal Reserve(?: Board)?|Fed)\b/i,
    ["federalreserve.gov", "newyorkfed.org"],
  ],
  [
    "U.S. Treasury",
    /^(?:(?:U\.?S\.?|United States) )?(?:Department of the Treasury|Treasury)\b/i,
    ["treasury.gov"],
  ],
  [
    "SEC",
    /^(?:SEC|(?:U\.?S\.? )?Securities and Exchange Commission)\b/i,
    ["sec.gov", "investor.gov"],
  ],
  ["FINRA", /^FINRA\b/i, ["finra.org"]],
  ["NASAA", /^NASAA\b/i, ["nasaa.org"]],
  ["Nasdaq", /^Nasdaq(?: Trader)?\b/i, ["nasdaq.com", "nasdaqtrader.com"]],
  ["NYSE", /^(?:NYSE(?: Arca)?|New York Stock Exchange)\b/i, ["nyse.com"]],
  [
    "JPX",
    /^(?:JPX|Japan Exchange Group|Tokyo Stock Exchange)\b/i,
    ["jpx.co.jp"],
  ],
  ["HKEX", /^(?:HKEX|Hong Kong Exchanges and Clearing)\b/i, ["hkex.com.hk"]],
  ["WTO", /^(?:WTO|World Trade Organization)\b/i, ["wto.org"]],
  ["European Parliament", /^European Parliament\b/i, ["europarl.europa.eu"]],
  ["UN News", /^(?:UN News|United Nations News)\b/i, ["news.un.org"]],
  ["BBC", /^BBC(?: News| World| Business| Asia)?\b/i, ["bbc.co.uk","bbc.com"]],
  ["SGX", /^(?:SGX|Singapore Exchange)\b/i, ["sgx.com"]],
  ["SEBI", /^(?:SEBI|Securities and Exchange Board of India)\b/i, ["sebi.gov.in"]],
  ["ASX", /^(?:ASX|Australian Securities Exchange)\b/i, ["asx.com.au"]],
  ["VSDC", /^(?:VSDC|Viet Nam Securities Depository and Clearing Corporation)\b/i, ["vsdc.vn","vsd.vn"]],
  ["FCA", /^(?:FCA|Financial Conduct Authority)\b/i, ["fca.org.uk"]],
  ["OECD", /^OECD\b/i, ["oecd.org"]],
];
function matchesPublisher(ref, publisher) {
  try {
    const { hostname, pathname } = new URL(ref.url);
    return publisher[2].some((site) => {
      const [domain, ...parts] = site.split("/");
      return (
        (hostname === domain || hostname.endsWith("." + domain)) &&
        (!parts.length || pathname.startsWith("/" + parts.join("/")))
      );
    });
  } catch {
    return false;
  }
}
function sourceLimit(question, plan) {
  const cues =
    /\b(?:according to|according only to|use(?: only)?|using(?: only)?|cite(?: only)?|only (?:use|cite)|reported by|published by|data from|sources? from|exclude|excluding|except(?: for)?|omit|without|from)\s+/gi;
  const requested = new Set(),
    excluded = new Set();
  for (const cue of question.matchAll(cues)) {
    let rest = question.slice(cue.index + cue[0].length);
    const prior = question.slice(0, cue.index);
    const target =
      /^(?:exclud|except|omit|without)/i.test(cue[0]) ||
      /(?:do not|don['’]t|without|never|cannot)\s*$/i.test(prior)
        ? excluded
        : requested;
    for (let i = 0; i < 4; i++) {
      rest = rest.replace(
        /^(?:(?:the|latest|saved|published|official|only)\s+)+/i,
        "",
      );
      const p = publisherNames.find(([, name]) => name.test(rest));
      if (!p) break;
      target.add(p);
      rest = rest.slice(rest.match(p[1])[0].length);
      const more = rest.match(/^\s*(?:,\s*(?:and\s+)?|\band\s+|&\s*)/i);
      if (!more) break;
      rest = rest.slice(more[0].length);
    }
  }
  if ((!requested.size && !excluded.size) || !plan.refs.length) return plan;
  const all = [...requested],
    avoid = [...excluded];
  const allowed = plan.refs.filter(
    (ref) =>
      (!all.length || all.some((p) => matchesPublisher(ref, p))) &&
      !avoid.some((p) => matchesPublisher(ref, p)),
  );
  const missing = all
    .filter((p) => !allowed.some((ref) => matchesPublisher(ref, p)))
    .map((p) => p[0]);
  if (!allowed.length)
    return {
      refs: [],
      answer: all.length
        ? "I don’t have a matching saved " +
          all.map((x) => x[0]).join(" or ") +
          " source for that claim."
        : "I don’t have a matching saved source after applying your publisher exclusion.",
      guidance: "Respect the requested publishers.",
      strict: true,
      kind: "Saved public sources",
    };
  const limit = missing.length
    ? "I don’t have a matching saved " +
      missing.join(" or ") +
      " source for its part of the question."
    : "";
  if (allowed.length === plan.refs.length)
    return limit
      ? {
          ...plan,
          answer: plan.answer ? plan.answer + "\n\n" + limit : "",
          guidance: plan.guidance + " " + limit,
          strict: true,
        }
      : plan;
  return {
    ...plan,
    refs: allowed,
    answer: "",
    guidance: [plan.guidance, "Use only the remaining source IDs.", limit]
      .filter(Boolean)
      .join(" "),
    strict: true,
  };
}
export function publicPlan(question, state = {}, now = new Date()) {
  return sourceLimit(question, buildPlan(question, state, now));
}
export function findPublic(question, items) {
  return publicPlan(question, { items }).refs;
}

export function savedSourceReply(refs, explanation = "The local model couldn’t finish this reply. These are the matching saved readings.", question="") {
  if (!refs?.length || refs.some((ref) => !ref.public || !ref.url)) return "";
  const concise=/\b(?:under|at most|no more than|one sentence|two sentences|1 sentence|2 sentences|brief|briefly|short|one reason)\b/i.test(question);
  if(concise && !/\b(?:compare|both|each|all|full (?:text|quote)|verbatim)\b/i.test(question)){
    const excerpt=bestSentence(refs[0].text,question);
    if(excerpt)return (explanation.includes("couldn’t finish")?"The local model stopped. Closest saved passage [1]":"Closest saved passage [1]")+"\n"+excerpt;
  }
  const excerpts = refs
    .slice(0, 3)
    .map((ref, i) => ref.name + " [" + (i + 1) + "]\n" + ref.text);
  return (
    explanation + "\n\n" +
    excerpts.join("\n\n")
  );
}

// When the user asks for evidence, show the actual saved passages if the generated
// response supplies none. Private files and ungrounded chats retain their own handling.
export function missingPublicSupport(question, answer, refs) {
  if (!/\b(?:sources?|cite|cited|citations?|evidence|according to|voting rule)\b|\b(?:GAO|SEC|USITC)['’]s figures\b/i.test(question)) return "";
  const prose = answer.replace(/`{3}[\s\S]*?`{3}|`[^`\n]*`/g, "");
  if (/\[\d+\]/.test(prose)) return "";
  return savedSourceReply(refs, "The draft did not identify a supporting passage. Here is what the saved sources say.",question);
}
