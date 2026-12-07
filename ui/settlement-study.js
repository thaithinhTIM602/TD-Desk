import {usStockCalendar} from "./us-stock-calendar.js";
import {withinCutoff} from "./economic-evidence.js";
// These are issuer/regulator snapshots. Preserve their check date and market scope.
const markets = [
  ["settlement", /\b(?:united states|american|u\.s\.(?:a\.)?|usa|us|nyse|nasdaq)(?!\w)/i, "United States"],
  ["settlement-canada", /\b(?:canada|canadian|tsx)\b/i, "Canada"],
  ["settlement-japan", /\b(?:japan(?:ese)?|jpx|tokyo)\b/i, "Japan"],
  ["settlement-hong-kong", /\b(?:hong kong|hkex)\b/i, "Hong Kong"],
  ["settlement-singapore", /\b(?:singapore(?:an)?|sgx)\b/i, "Singapore"],
  ["settlement-india", /\b(?:india[n]?|nse|bse)\b/i, "India"],
  ["settlement-vietnam", /\b(?:viet\s?nam(?:ese)?|vsdc|hose|hnx)\b/i, "Vietnam"],
  ["settlement-australia", /\b(?:australia[n]?|asx)\b/i, "Australia"],
  ["settlement-brazil", /\b(?:brazil(?:ian)?|b3)\b/i, "Brazil"],
  ["settlement-saudi", /\b(?:saudi(?: arabia[n]?)?|tadawul)\b/i, "Saudi Arabia"],
  ["settlement-korea", /\b(?:south korea(?:n)?|korea exchange|seoul|kospi|krx)\b/i, "South Korea"],
  ["settlement-taiwan", /\b(?:taiwan(?:ese)?|taipei|twse)\b/i, "Taiwan"],
  ["settlement-south-africa", /\b(?:south africa(?:n)?|johannesburg|jse)\b/i, "South Africa"],
  ["settlement-mexico", /\b(?:mexic(?:o|an)|bmv|bolsa mexicana de valores)\b/i, "Mexico"],
  ["settlement-indonesia", /\b(?:indonesia(?:n)?|jakarta|idx|ksei)\b/i, "Indonesia"],
  ["settlement-sri-lanka", /\b(?:sri lanka(?:n)?|colombo(?: stock exchange)?)\b/i, "Sri Lanka"],
  ["settlement-turkey", /\b(?:türkiye|turkiye|turkey|turkish|borsa [iıİ]stanbul|[iıİ]stanbul|bist)\b/i, "Türkiye"],
  ["settlement-dubai", /\b(?:dubai(?: financial market)?|dfm)\b/i, "Dubai"],
  ["settlement-eu", /\b(?:european union|eu)\b/i, "European Union"],
  ["settlement-uk", /\b(?:united kingdom|uk|u\.k\.(?!\w)|london|british)(?!\w)/i, "United Kingdom"]
];
const ordinaryWords = new Set(("a an the in on at and or for of after as to versus vs with compare comparison between " +
  "does do how what which is are long many take it regular usual typically typical standard ordinary " +
  "settle settles settled settling settlement settlements cycle cycles period periods time times take takes " +
  "share shares stock stocks equity equities cash market markets securities trade trades trading listed " +
  "business working days day countries their these please explain tell me from difference differences " +
  "briefly briefly give only cite sources source and for each exchange exchanges faster slower quicker shorter longer fastest slowest shortest longest equally same which these than compared quickest has board pasar tunai normal normally current currently today typical settlement").split(" "));
const newerSettlement = /\bsettlement\b/i, change = /\b(?:mov(?:e|es|ed|ing)|switch(?:es|ed)?|implement(?:s|ed|ation)?|chang(?:e|es|ed)|accelerat(?:e|es|ed|ion)|delay(?:s|ed)?|postpone[ds]?)\b/i;
const checked="2026-12-04";
function latestSettlementReport(items, market, now) {
  const stamp=now.toISOString(), today=stamp.slice(0,10);
  const matches=items.filter(row=>{
    if (!row.group?.startsWith("news:") || !row.source || !row.url ||
        !market.test(row.title+" "+row.source) || !newerSettlement.test(row.title) || !change.test(row.title)) return false;
    const exact=row.details?.published, day=exact ? exact.slice(0,10) : row.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day||"") || day<=checked || day>today || (exact && !withinCutoff(exact,stamp))) return false;
    const available=row.details?.firstSeen || row.details?.retrieved;
    return !available || withinCutoff(available,available.length===10?today:stamp);
  });
  return matches.sort((a,b)=>(b.details?.published||b.date).localeCompare(a.details?.published||a.date))[0];
}

const connectWords=new Set(("a an the this of in on to and or with for between versus vs versus after from through via " +
  "how what does do can could i we it is are buy buying bought sell selling sold shares stocks securities " +
  "settle settles settled settlement resale resell trade trades trading same next first day when days cash money stock " +
  "payment payment leg legs both market markets normal ordinary regular local listed exchange compare differ difference " +
  "cycle cycles takes long separate timing timings work works please explain give tell me mainland china chinese " +
  "hong kong hkex shanghai shenzhen connect northbound t how soon also different finance").split(" "));
function connectEvidence(question,items,now){
  const q=question.toLowerCase();
  if(!/\b(?:northbound|(?:shanghai|shenzhen) stock connect)\b/.test(q) || !/\b(?:settl\w+|resell|resale|buy|sell)\b/.test(q))return null;
  const cleaned=q.replace(/[-'’,.?!():&/]/g," ").trim().split(/\s+/);
  if(cleaned.some(w=>w&&!connectWords.has(w)))return null;
  const record=items.find(r=>r.group==="study:connect-clearing");
  if(!record)return null;
  const resale=/\b(?:resell|resale|sell|sold|selling)\b/.test(q),settle=/\bsettl\w*\b/.test(q);
  const compare=/\b(?:local|hong kong[- ]listed)\b/.test(q)&&/\b(?:compare|versus|vs|differ\w*|between|both|with|and)\b/.test(q);
  if(!settle&&!resale)return null;
  const evidence=[record],lines=[];
  if(settle)lines.push("For northbound Stock Connect, the shares settle on the trade date (T). The money settles on T or T+1 depending on the arrangement [1].");
  if(resale)lines.push("An investor who buys northbound shares on T can first resell those shares on T+1 [1].");
  if(compare){
    const local=items.find(r=>r.group==="study:settlement-hong-kong");
    if(!local)return null;
    evidence.push(local);lines.push("A normal local Hong Kong exchange trade settles on T+2 [2].");
  }
  const later=latestSettlementReport(items,/\b(?:China Connect|Stock Connect)\b/i,now);
  if(later){evidence.push(later);lines.push("A later published report may affect this timetable: "+later.title+" ["+evidence.length+"].");}
  return {rows:evidence,answer:lines.join("\n\n")+"\n\nSource checked December 4, 2026."};
}

export function settlementEvidence(question, items, now=new Date()) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()) || now.toISOString().slice(0,10)<checked || typeof question !== "string" || question.length > 260 || question.includes("\n")) return null;
  const dated=usStockCalendar(question,items);
  if(dated)return dated;
  const connect=connectEvidence(question,items,now);
  if(connect)return connect;
  if(!/\bsettl(?:e|es|ed|ing|ements?)\b/i.test(question))return null;
  let rest = question.replace(/\b(?:tell|show|give) us\b/gi, "tell me");
  const asked=[];
  for (const [key, pattern, label] of markets) {
    const m=rest.match(pattern);
    if (!m) continue;
    asked.push({key, label, pattern, at:question.search(pattern)});
    rest=rest.replace(new RegExp("(?:"+pattern.source+")(?:[’\x27]s\\b)?","gi"), " ");
  }
  if (!asked.length) return null;
  // A leftover date, instrument, region, personal order, calendar or other qualifier changes the task.
  if (rest.toLowerCase().replace(/[.,'’?!():&/]/g," ").split(/\s+/).some(word=>word && !ordinaryWords.has(word))) return null;
  const indonesiaCash = /\b(?:cash board|cash[- ]market|pasar tunai)\b/i.test(question) && asked.some(x=>x.key==="settlement-indonesia");
  asked.sort((a,b)=>a.at-b.at);
  const evidence=[], lines=[], timings=[];
  let pendingRule=false;
  const relative=/\b(fast(?:er|est)|quick(?:er|est)|slow(?:er|est)|short(?:er|est)|long(?:er|est)|same|equally)\b/i.exec(question);
  for (const {key,label,pattern} of asked) {
    const guide=items.find(row=>row.group==="study:"+key);
    if (!guide) { lines.push(label + " has no matching saved ordinary-equity settlement rule."); continue; }
    const text=guide.text.split(/(?<=[.!?])\s+(?=[A-Z])/u);
    const detail=key==="settlement-indonesia" && indonesiaCash ? text.slice(0,2).join(" ") : key==="settlement" ? "Most covered U.S. securities trades settle one business day after the trade date (T+1)." :
      text.slice(0,["settlement-india","settlement-eu","settlement-uk","settlement-indonesia","settlement-sri-lanka"].includes(key)?2:1).join(" ");
    const reference=evidence.push(guide);
    lines.push(detail+" ["+reference+"]");
    const applicable=key==="settlement-indonesia" && indonesiaCash ? /cash market settles on T\+(\d+)/i.exec(guide.text) : /T\+(\d+)/.exec(detail);
    if(applicable)timings.push({label:label+(key==="settlement-indonesia"&&indonesiaCash?" Cash Market":""),days:Number(applicable[1]),reference});
    const latest=latestSettlementReport(items,pattern,now);
    if (latest) pendingRule=true;
    if (latest) lines.push(label+" has a later dated settlement report, “"+latest.title+"”. Check it for the rule in effect. ["+evidence.push(latest)+"]");
  }
  if (!evidence.length) return null;
  if (now.toISOString().slice(0,10)>="2027-10-11" && asked.some(x=>["settlement-eu","settlement-uk"].includes(x.key)))
    lines.push("The published transition date has passed. The December 2026 source alone cannot confirm how trades are settling today.");
  let lead="The December 4, 2026 sources give these settlement cycles.";
  const pastSwitch=now.toISOString().slice(0,10)>="2027-10-11"&&asked.some(x=>["settlement-eu","settlement-uk"].includes(x.key));
  if(relative && timings.length===asked.length && timings.length>=2 && !pendingRule && !pastSwitch){
    const days=timings.map(t=>t.days),lo=Math.min(...days),hi=Math.max(...days);
    if(lo===hi)lead="They have the same standard cycle, T+"+lo+".";
    else{
      const slow=/slow|long/i.test(relative[0]),best=slow?hi:lo;
      const labels=timings.filter(t=>t.days===best).map(t=>t.label).join(" and ");
      lead=labels+(labels.includes(" and ")?" have":" has")+" the "+(slow?"longer":"shorter")+" settlement cycle, T+"+best+".";
    }
  }
  return {rows:evidence,answer:lead+"\n"+lines.join("\n")+"\n\nT means the assigned trade date. Count business days on the local settlement calendar."};
}
