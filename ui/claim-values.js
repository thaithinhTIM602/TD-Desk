import {sentenceGap,timeFacts,timesSupported} from "./evidence-time.js";
// Verify the excerpt that owns a value. An excerpt containing both numbers is insufficient.
const values = /(\b(?:USD|EUR|GBP|CAD|AUD|JPY|VND)\b|[$£€¥])?\s*([+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(percentage points?|basis points?|percent(?:age)?|(?:usd|eur|gbp|cad|aud|jpy|vnd)\b|bps\b|pp\b|%|trillion\b|billion\b|million\b|thousand\b|dollars?\b|euros?\b|pounds?\b|kilograms?\b|grams?\b|kg\b|g\b|kilometers?\b|meters?\b|hours?\b|minutes?\b|seconds?\b|years?\b|students?\b|units?\b)?/gi;
const filler = new Set("a an of the in at to by is are was were be been had has have for on and that this those their with from per as about it says said shows according reported reports total only equals pass rate percentage percent points year years group class section cohort team city school table source text passage recorded reached rose fell grew increased decreased stood measured earned scored".split(" "));
const unitNames = new Map(Object.entries({usd:"$",eur:"€",gbp:"£",jpy:"¥",percent:"%",percentage:"%","percentage point":"pp","percentage points":"pp","basis point":"bp","basis points":"bp",bps:"bp",dollar:"$",dollars:"$",euro:"€",euros:"€",pound:"£",pounds:"£",kilograms:"kg",kilogram:"kg",grams:"g",gram:"g"}));
function units(prefix, word) {
  const s = (word || "").toLowerCase();
  const unit = unitNames.get(s) || s.replace(/s$/u,"");
  const before=unitNames.get((prefix||"").toLowerCase())||(prefix||"").toLowerCase();
  return before && before!==unit ? before+unit : unit;
}
function identifiers(s) {
  return [...s.matchAll(/\b(section|group|cohort|class|team|semester|quarter|phase|site|region|country|sample|series)\s+([a-z0-9][\w-]*)\b/gi)].map(m=>m[1].toLowerCase()+" "+m[2].toLowerCase());
}
const genericNames=new Set("a an in on from to for by of at the this that these those according source section group team class cohort country school region sample phase site rate pass revenue sales profit costs cost prices price tuition enrollment attendance population students year between whereas while but figure table reading answer results scores percentage percent under over above below at least most gdp usd eur gbp kg".split(" "));
function subjectNames(s) {
  return [...s.matchAll(/\b([A-Z][a-z]+(?:[-’'][A-Za-z]+)?)\b/g)].map(m=>m[1].toLowerCase().replace(/[’']s$/,"")).filter(w=>!genericNames.has(w));
}
const metrics=[["revenue","revenues"],["sales"],["profit","profits"],["cost","costs","expense","expenses"],["enrollment","enrolment"],["attendance"],["price","prices"],["population"],["passed","passing","pass"],["failed","fail","failure"]];
const claimBreak=new RegExp(sentenceGap+"|"+String.raw`[;\n]|\s+(?:whereas|while|but)\s+|,?\s+and\s+(?=(?:(?:in|for)\s+)?(?:section|group|class|cohort|team|(?:19|20)\d\d|[\p{L}-]+\s+(?:had|has|earned|recorded|scored|costs?|was|were|reached|sold))\b)`,"iu");
function fields(text) {
  return String(text).replace(/\[\d+\]/g,"").split(claimBreak)
    .filter(s=>s.trim()).map(s=>{
      const ids=identifiers(s), years=s.match(/\b(?:19|20)\d\d\b/g)||[];
      // A period label identifies a measurement; the month is not a second amount.
      const periodLabel=/\b(?:19|20)\d{2}-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?\b/g;
      const periods=s.match(periodLabel)||[];
      const {clocks,rest}=timeFacts(s);
      const amountsOnly=rest.replace(periodLabel," ");
      const figures=[...amountsOnly.matchAll(values)].map(m=>({n:Number(m[2].replaceAll(",","").replace("−","-")),unit:units(m[1],m[3])}));
      const tokens=new Set((s.toLowerCase().match(/\p{L}+/gu)||[]).filter(w=>w.length>1&&!filler.has(w)));
      const neg=/\b(?:not|never|neither)\b/i.test(s.replace(/not (?:less|more) than/gi,""));
      const relation=/\b(?:at least|(?:not|no) less than)\b/i.test(s)?"min":/\b(?:at most|(?:not|no) more than)\b/i.test(s)?"max":/\b(?:less than|under|below|fewer than)\s+(?:(?:about|approximately)\s+)?(?=[$€£¥+−-]?\d)/i.test(s)?"lt":/\b(?:greater than|more than|above|over)\s+(?:(?:about|approximately)\s+)?(?=[$€£¥+−-]?\d)/i.test(s)?"gt":"";
      const rateUnit=s.toLowerCase().match(/\bper\s+(?:one\s+|an?\s+)?(hours?|days?|weeks?|months?|years?|students?|units?|kilograms?|kg|miles?|kilometers?)\b|\b(hourly|daily|weekly|monthly|yearly|annually)\b/);
      const denom=rateUnit?(rateUnit[1]?.replace(/s$/,"").replace("kilogram","kg")||({hourly:"hour",daily:"day",weekly:"week",monthly:"month",yearly:"year",annually:"year"})[rateUnit[2]]):"";
      const lower=(s.toLowerCase().match(/\p{L}+/gu)||[]);
      return {s,ids,years,periods,figures,clocks,tokens,neg,relation,denom,names:subjectNames(s),metrics:metrics.filter(group=>group.some(w=>lower.includes(w)))};
    });
}
const same = (a,b)=>a.n===b.n && a.unit===b.unit;
export function numericConflict(claim, quote) {
  const evidence=fields(quote);
  for(const row of fields(claim)) {
    if(!row.figures.length && !row.clocks.length) continue;
    const scoped=evidence.filter(e=>row.names.every(n=>e.s.toLowerCase().includes(n)) && row.metrics.every(m=>e.metrics.includes(m)) && row.ids.every(id=>e.ids.includes(id)) && row.years.every(y=>e.years.includes(y)) && row.periods.every(period=>e.periods.some(p=>p===period||p.startsWith(period+"-"))));
    if(!scoped.length) return "The cited passage does not match the group or date.";
    const overlap=e=>[...row.tokens].filter(w=>e.tokens.has(w)).length;
    const best=Math.max(...scoped.map(overlap));
    const candidates=scoped.filter(e=>{
      if(overlap(e)!==best||!timesSupported(row.clocks,e.clocks)||e.neg!==row.neg||e.relation!==row.relation||e.denom!==row.denom)return false;
      const amounts=e.figures.filter(f=>f.unit||!e.years.includes(String(f.n)));
      if(new Set(amounts.map(f=>f.n+" "+f.unit)).size>1){
        if(e.ids.length>1&&row.ids.length<e.ids.length)return false;
        if(e.years.length>1&&row.years.length<e.years.length)return false;
        if(e.names.length>1&&row.names.length<e.names.length)return false;
      }
      return true;
    });
    if(!candidates.some(e=>row.figures.every(f=>e.figures.some(v=>same(f,v))))) return "The cited passage does not give those values and units for this subject.";
    if(!row.ids.length && !row.years.length && !best && candidates.length>1 && candidates.some(e=>!row.figures.every(f=>e.figures.some(v=>same(f,v))))) return "The subject of this value is unclear.";
    const measured=row.figures.filter(f=>f.unit||!row.years.includes(String(f.n)));
    if(measured.length>1) {
      const target=candidates.filter(e=>row.figures.every(f=>e.figures.some(v=>same(f,v))));
      // Several values in one clause need matching roles or the same order.
      if(!target.some(e=>{let i=0;for(const f of e.figures)if(i<measured.length&&same(measured[i],f))i++;return i===measured.length;}))return "The numbers appear in a different order or role.";
    }
  }
  return "";
}
