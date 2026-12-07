// Parse explicit values only. Rows with blanks remain part of the coverage.
const missing=/^(?:|unknown|unclear|unreported|not (?:known|reported|listed|available)|n\/?a|missing|null|[?—–-])$/i;
const positive=/^(?:yes|true|has (?:a |an )?(?:annual )?(?:cap|limit|ceiling)|with (?:a )?cap|capped|present|passed|pass)$/i;
const negative=/^(?:no|false|no (?:annual )?(?:cap|limit|ceiling)|without (?:a |an )?(?:annual )?(?:cap|limit|ceiling)|uncapped|absent|failed|fail)$/i;
const valPattern=/^([-+−]?)\s*([$€£¥]?)\s*([-+−]?)(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)\s*(%|USD|EUR|GBP|JPY|dollars?|euros?|pounds?|kg|g|km|m|cm|hours?|minutes?|people|students?|tickets?|units?)?$/i;
const units={USD:"$",dollar:"$",dollars:"$",EUR:"€",euro:"€",euros:"€",GBP:"£",pound:"£",pounds:"£",JPY:"¥",hours:"hours",hour:"hours",minutes:"minutes",minute:"minutes",unit:"units",ticket:"tickets",tickets:"tickets",students:"students",student:"students"};
const fmt=n=>Number(n.toPrecision(12)).toLocaleString("en-US",{maximumFractionDigits:10});
export function pretty(n,u){return ["$","€","£","¥"].includes(u)?(n<0?"-":"")+u+fmt(Math.abs(n)):fmt(n)+(u==="%"?"%":u?" "+u:"");}
export function readCell(raw){
  const s=String(raw).trim().replace(/^(?:at|is|costs?|costing|was|were|are)\s+/i,"").trim();
  if(missing.test(s))return {type:"missing"};
  if(positive.test(s)||negative.test(s))return {type:"status",value:positive.test(s)};
  const m=s.match(valPattern);if(!m||m[1]&&m[3])return null;
  const value=Number((m[1]||m[3]||"").replace("−","-")+m[4].replaceAll(",",""));
  const suffix=units[m[5]]||units[m[5]?.toUpperCase()]||units[m[5]?.toLowerCase()]||m[5]?.toLowerCase()||"";
  if(!Number.isFinite(value)||Math.abs(value)>1e12||m[2]&&suffix&&m[2]!==suffix)return null;
  return {type:"number",value,unit:m[2]||suffix};
}
const header=x=>/^(?:country|nation|state|region|category|item|product|name|place|city|student|group|store|shop|firm|class|label|month|year|day|date)s?$/i.test(x.trim());
const goodLabel=s=>typeof s==="string"&&s.trim()!==""&&s.length<=80&&!/[?=\n]/.test(s)&&s.trim().split(/\s+/).length<=10;
function splitRow(str,delimiter){
  let quoted=false,cell="",row=[];
  for(let i=0;i<str.length;i++){
    const ch=str[i];
    if(ch==='"'){if(quoted&&str[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
    else if(ch===delimiter&&!quoted){row.push(cell.trim());cell="";}else cell+=ch;
  }
  if(quoted)return null;
  row.push(cell.trim());return row;
}
function clean(input){return input.replace(/^[\s"'“]*(?:(?:please\s+)?(?:graph|plot|chart|compare|total|sum|average|draw (?:me )?(?:a |the )?(?:bar )?(?:graph|chart)(?: of)?|make a (?:bar )?chart(?: of)?)\s+(?:these\s+)?(?:prices?\s+of\s+)?|(?:data|prices|rows|sample)\s*:\s*)/i,"").replace(/[.!?]$/,"").trim();}
function tableLines(input){
  const lines=input.split(/\r?\n/).map(x=>x.replace(/^ +| +$/g,"")).filter(x=>x.trim());
  for(const sep of ["|","\t",",",";"]){
    if(lines.length===1&&(sep===","||sep===";")&&(/\b(?:draw|graph|chart|plot|what|how|show|compare|costs?|at)\b/i.test(lines[0])||/\d,\d{3}\b/.test(lines[0])))continue;
    const rows=[];let field="",key="",started=false,unit="",ambiguity=false;
    for(const s of lines){
      if(!s.includes(sep)){if(started&&/^[\w ]+[,;|\t]/.test(s))ambiguity=true;continue;}
      if(sep==="|"&&/^[| :\t-]+$/.test(s))continue;
      const line=sep==="|"?s.replace(/^\|/,"").replace(/\|$/,""):s;
      const row=splitRow(line,sep);
      if(!row||row.length!==2){if(started&&!/[?]$/.test(line))ambiguity=true;continue;}
      let [name,raw]=row;
      if(!started&&header(name)&&(!readCell(raw)||/\b(?:cap|ceiling|limit|absence|status|passed|failed)\b/i.test(raw))){field=raw;key=name;started=true;const headerUnit = raw.match(/[$€£¥%]|\b(?:USD|EUR|GBP|JPY|dollars?|euros?|kg|km|cm|g|m|hours?|minutes?|tickets?|students?|units?)\b/i)?.[0];unit=headerUnit ? readCell("0 "+headerUnit)?.unit || headerUnit : "";continue;}
      if(!started&&/[?]$/.test(line))continue;
      const v=readCell(raw);
      if(!goodLabel(name)||!v){if(started&&!/[?]$/.test(line))ambiguity=true;continue;}
      started=true;rows.push({name,...v,...(v.type==="number"&&!v.unit?{unit}:{})});
    }
    if(rows.length&&!ambiguity)return {rows,field,key};
    if(rows.length&&ambiguity)return {issue:"Some rows have extra columns or a value I couldn’t interpret. Use a label column and one value column so every row is counted."};
  }
  return null;
}
const divider=/\s*(?:;|,(?!\d{3}(?:[.,;|!?\s]|$))|\s+(?:and|versus|vs\.?)\s+|\r?\n)\s*/i;
function inlineData(input){
  const sentences=input.trim().split(/(?<=[.?!])\s+(?=[A-Za-z"“])|\?\s*|\n\s*\n/).filter(Boolean);
  for(const sentence of sentences){
    let q=clean(sentence).replace(/^(?:in|during|as of) (?:19|20)\d{2}[,:]?\s+/i,"");
    if(q.includes(":")&&/^.{0,160}\b(?:data|rows|sample|prices|figures|chart|graph|numbers)\s*:/i.test(q))q=q.slice(q.indexOf(":")+1);
    const parts=q.split(divider).map(s=>s.trim().replace(/^(?:and|plus)\s+/i,"")).filter(Boolean);
    const rows=[];
    for(let piece of parts){
      const cap=piece.match(/^(.{1,65}?)\s+(?:has|have|is|are|reports?|has reported)\s+(no (?:annual )?(?:cap|ceiling|limit)|(?:an? )?(?:annual )?(?:cap|ceiling|limit)|unknown|unclear|not reported|uncapped|capped)$/i);
      let name,cell;
      if(cap){name=cap[1];cell=readCell(cap[2])||{type:"status",value:true};}
      else{
        const pair=piece.match(/^(.{1,65}?)(?:\s+(?:at|is|are|costs?|was|were|costing)\s+|\s*[:=]\s*|\s+(?=[−+$€£¥\d-]))(.+)$/i);
        if(!pair)break;
        name=pair[1].trim();cell=readCell(pair[2]);
      }
      name=name.replace(/^(?:in|during|as of) (?:19|20)\d{2}\s+/i,"");
      if(!goodLabel(name)||!cell)break;rows.push({name,...cell});
    }
    if(rows.length&&rows.length===parts.length)return {rows,field:"",key:""};
  }
  return null;
}
export function readSmallData(input){
  if(typeof input!=="string"||input.length>32000)return null;
  const data=tableLines(input)||inlineData(input);if(!data||data.issue)return data;
  if(data.rows.length>200)return {issue:"This quick comparison accepts up to 200 rows. Import the table as a spreadsheet for a larger comparison."};
  const types=[...new Set(data.rows.filter(r=>r.type!=="missing").map(r=>r.type))];
  if(types.length>1)return {issue:"The value column mixes categories and numbers. Choose one measure for this comparison."};
  const known=data.rows.filter(r=>r.type==="number"),measure=[...new Set(known.map(r=>r.unit))];
  if(measure.length>1)return {issue:"The values use different or missing units. Give each value the same unit before comparing them."};
  return {...data,type:types[0]||"missing",unit:measure[0]||""};
}
const statuses=q=>/\b(?:how many|count|what (?:share|proportion|percentage|fraction)|how much of|which (?:countries|rows|groups))\b/i.test(q);
const numbers=q=>/\b(?:highest|largest|biggest|maximum|most expensive|lowest|smallest|minimum|cheapest|mean|median|average|total|sum|percentage[- ]points?|percent(?:age)? (?:change|increase|decrease|growth)|how many|how much|difference|range|summari[sz]e|compare|how much more)\b/i.test(q);
const onlySource=/\b(?:only (?:use|from|in)|(?:according to|from|using|in|use) (?:my |the |this |attached |uploaded )+(?:file|notes?|workbook|spreadsheet|table|report|reading)|in (?:this|the) (?:file|spreadsheet))\b/i;
function provenance(q,where){
  const years=[...new Set(q.match(/\b(?:19|20)\d{2}\b/g)||[])];
  return where+(years.length===1?" ("+years[0]+")":"");
}
function coverage(rows,where){const n=rows.filter(x=>x.type==="missing").length;return n?" "+n+" of "+rows.length+" rows in "+where+" "+(n===1?"has":"have")+" no reported value.":"";}
function numericComparison(question, data, scope, where) {
  if (data.type !== "number") return null;
  const known = data.rows.filter(row => row.type === "number");
  if (!known.length) return null;
  const extra = coverage(data.rows, where);
  if (/\b(?:weighted|moving|rolling|excluding|except|grouped by|for each|by group)\b/i.test(question)) return null;

  const filter = question.match(/\b(at least|at most|no more than|no less than|more than|greater than|higher than|fewer than|less than|lower than|above|below|exactly)\s+(.+)$/i);
  if (filter && /\b(?:how many|count)\b/i.test(question)) {
    if (/\b(?:not|and|or|except|excluding)\b/i.test(question.slice(0, filter.index))) return null;
    const limit = readCell(filter[2].trim().replace(/[.!?]$/, ""));
    if (limit?.type !== "number" || (limit.unit && limit.unit !== data.unit)) return null;
    const condition = filter[1].toLowerCase();
    const matches = known.filter(row => {
      if (condition === "at least" || condition === "no less than") return row.value >= limit.value;
      if (condition === "at most" || condition === "no more than") return row.value <= limit.value;
      if (condition === "exactly") return row.value === limit.value;
      if (["fewer than", "less than", "lower than", "below"].includes(condition)) return row.value < limit.value;
      return row.value > limit.value;
    });
    return matches.length + " of " + known.length + " reported values in " + scope + (matches.length === 1 ? " is " : " are ") +
      condition + " " + pretty(limit.value, data.unit) + "." + extra;
  }

  const percent = /\b(?:percent(?:age)? (?:change|increase|decrease|growth)|change (?:in|as a) percent(?:age)?|percentage[- ]points?(?: change)?|change in percentage[- ]points?)\b/i.test(question);
  const directed = /\bhow (?:much|many) (?:more|less|fewer|higher|lower)\b/i.test(question);
  const pair = percent ? question.match(/\bfrom\s+(.+?)\s+to\s+(.+)$/i)
    : directed ? question.match(/\bhow (?:much|many) (?:more|less|fewer|higher|lower)\b(.+?)\bthan\b(.+)$/i) : null;
  if (!pair || /\b(?:and|versus|vs\.?|compared to)\b/i.test(pair[1] + " " + pair[2])) return null;

  function identify(segment) {
    const found = data.rows.filter(row => mentionsRow(segment, row.name));
    return found.length === 1 ? found[0] : null;
  }
  const first = identify(pair[1]), second = identify(pair[2]);
  if (!first || !second || first === second) return null;
  if (first.type !== "number" || second.type !== "number") {
    return "A comparison of " + first.name + " and " + second.name + " needs a reported number for both.";
  }
  if (!percent) {
    const difference = first.value - second.value;
    if (!difference) return first.name + " and " + second.name + " have the same value in " + scope + ".";
    const unit = data.unit === "%" ? "percentage points" : data.unit;
    return first.name + " is " + pretty(Math.abs(difference), unit) + (difference > 0 ? " higher than " : " lower than ") + second.name + ".";
  }
  const difference = second.value - first.value;
  const path = "From " + first.name + " to " + second.name + ", ";
  if (/percentage[- ]points?/i.test(question)) {
    if (data.unit !== "%") return "A percentage-point change needs two percentages. The values in " + scope + " use " + (data.unit || "plain numbers") + ".";
    return path + "the change is " + (difference > 0 ? "+" : "") + pretty(difference, "percentage points") + ".";
  }
  if (first.value === 0) return path + "the percentage change is undefined because the starting value is zero.";
  if (first.value < 0) return path + "the value goes from " + pretty(first.value, data.unit) + " to " + pretty(second.value, data.unit) + ". Specify how to measure percentage change from a negative starting value.";
  return path + "the percentage change is " + (difference > 0 ? "+" : "") + pretty(difference / first.value * 100, "%") + ".";
}
function mentionsRow(text, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?:^|[^\\p{L}\\p{N}])" + escaped + "(?=$|[^\\p{L}\\p{N}])", "iu").test(text);
}

export function answerSmallData(question,data,where="your sample",datedText=question){
  // A target return sets a price to solve for. It is not one of the observed prices to rank.
  if(/\b(?:lowest|minimum|smallest|highest|maximum|target)\b[^.!?]{0,48}\b(?:price|charge)\b/i.test(question) &&
    /\b(?:for|to (?:earn|achieve|obtain|get|yield|make)|giving|gives?|yields?|would (?:give|earn))\b[^.!?]{0,65}\b(?:gross (?:profit )?margin|mark[- ]?up|break[- ]even)\b/i.test(question))return null;

  if(!data)return null;
  const asks=question.split(/(?<=[?.!])\s+|[\n;]/).map(s=>s.trim()).filter(s=>/\b(?:how many|how much|what (?:share|percentage|fraction|proportion|is|was)|which|highest|lowest|biggest|average|mean|median|range|percentage[- ]points?|percent(?:age)? (?:change|increase|decrease|growth)|total|sum|difference|compare|summari[sz]e)\b/i.test(s));
  question=(asks.find(s=>s.includes("?"))||asks.at(-1)||question).split("?")[0];
  if(!statuses(question)&&!numbers(question))return null;
  if(data.issue)return data.issue;
  const scope=provenance(datedText,where);
  const comparison = numericComparison(question, data, scope, where);
  if (comparison) return comparison;
  let rows=data.rows;
  if(/\b(?:more|less|fewer|greater|higher|lower) than\b|\b(?:at least|at most|exceeding|above|below|excluding|except for)\s+[-\d$€£¥]|\b(?:weighted|moving|rolling|excluding|except|grouped by|for each|by group)\b/i.test(question))return null;
  const requested = rows.filter(row => mentionsRow(question, row.name));
  if(requested.length&&requested.length<rows.length&&/\b(?:of|for|between|among|only)\b/i.test(question))
    rows=requested;
  if(data.type==="status"||data.type==="missing"){
    if(!statuses(question))return null;
    if(data.type==="missing")return "All "+rows.length+" rows in "+scope+" have an unknown value. A count for the requested category is still open.";
    const wantMissing=/\b(?:are|is|were|was|marked|status is)\s+(?:unknown|missing|unreported)\b|how many (?:missing|unknown|unreported)\b/i.test(question);
    const asksNo=/\b(?:no|not|without|lack(?:s|ing)?|don['’]?t|doesn['’]?t|uncapped|absent|failed)\b/i.test(question);
    const inverted=/\b(no|without|lack|uncapped)\b/i.test(data.field);
    const wantNo=inverted?!asksNo:asksNo;
    const grouped=new Map();
    for(const row of rows){
      const key=row.name.trim().toLowerCase(),prev=grouped.get(key);
      if(!prev)grouped.set(key,row);
      else if(prev.type!==row.type||prev.value!==row.value)grouped.set(key,{name:row.name,type:"missing"});
    }
    const entries=[...grouped.values()];
    if(/\bhow many (?:countries|rows|entries|groups|items) (?:are (?:listed|there)|in (?:all|the (?:table|sample))|in total)\b/i.test(question))
      return "There are "+entries.length+" distinct entries in "+scope+".";
    const match=entries.filter(r=>wantMissing?r.type==="missing":r.type==="status"&&r.value===!wantNo);
    const tag=wantMissing?"unknown":wantNo?"no":"yes";
    const missingCount=entries.filter(r=>r.type==="missing").length;
    const places=match.length?" ("+match.map(v=>v.name).slice(0,8).join(", ")+(match.length>8?", …":"")+")":"";
    const percent=/\b(?:share|proportion|percentage|fraction)\b/i.test(question)?" ("+fmt(100*match.length/entries.length)+"% of all listed entries)":"";
    const singular=match.length===1;
    const attribute=!wantMissing&&/\b(?:cap|capped|uncapped|ceiling|limit)s?\b/i.test(question+" "+data.field)?(singular?"has":"have")+(asksNo?" no cap":" a cap"):(singular?"is":"are")+" marked "+tag;
    return "In "+scope+", "+match.length+" of "+entries.length+" distinct entries "+attribute+percent+places+"."+(/\b(?:currently|as of|today|worldwide|globally)\b/i.test(question)&&!/\b(?:19|20)\d{2}\b/.test(datedText)?" No year was given for this sample.":"")+(missingCount&&!wantMissing?" "+missingCount+" "+(missingCount===1?"has":"have")+" an unknown or conflicting status.":"")+(/\b(?:world(?:wide)?|all countries|globally)\b/i.test(question)?" A worldwide total would require comparable data for the other countries.":"");
  }
  if(/\bhow many (?:rows|entries|items) (?:are (?:listed|there)|in (?:total|all|the (?:table|sample)))\b/i.test(question))
    return "There are "+rows.length+" rows in "+scope+"."+coverage(rows,where);
  const known=rows.filter(r=>r.type==="number");
  if(!known.length)return null;
  const values=known.map(r=>r.value),sum=values.reduce((a,b)=>a+b,0),lo=Math.min(...values),hi=Math.max(...values),unit=data.unit;
  let result="";
  if (/\bmedian\b/i.test(question)) {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[middle] : (sorted[middle-1] + sorted[middle]) / 2;
    result = "The median in " + scope + " is " + pretty(median, unit) + (/\b(?:mean|average)\b/i.test(question) ? ", and the mean is " + pretty(sum / known.length, unit) : "") + " across " + known.length +
      (known.length === 1 ? " reported value." : " reported values.");
  }
  else if(/\b(?:mean|average)\b/i.test(question))result="The average in "+scope+" is "+pretty(sum/known.length,unit)+" across "+known.length+(known.length===1?" reported value.":" reported values.");
  else if(/\b(?:total|sum)\b/i.test(question))result="The total of the "+known.length+(known.length===1?" reported value in ":" reported values in ")+scope+" is "+pretty(sum,unit)+".";
  else if(/\b(?:range|difference|how much more)\b/i.test(question)){if(/\b(?:difference|how much more)\b/i.test(question)&&known.length!==2)return null;result="The difference between "+pretty(hi,unit)+" and "+pretty(lo,unit)+" in "+scope+" is "+pretty(hi-lo,unit==="%"?"percentage points":unit)+".";}
  else if(/\b(?:highest|largest|biggest|maximum|most expensive|lowest|smallest|minimum|cheapest|compare|summari[sz]e)\b/i.test(question)){
    const high=known.filter(r=>r.value===hi).map(r=>r.name).join(", "),low=known.filter(r=>r.value===lo).map(r=>r.name).join(", ");
    result="In "+scope+", "+(/\b(?:lowest|smallest|cheapest|minimum)\b/i.test(question)?low+" is lowest at "+pretty(lo,unit):high+" is highest at "+pretty(hi,unit))+(/\b(?:compare|summari[sz]e)\b/i.test(question)&&hi!==lo?", and "+low+" is lowest at "+pretty(lo,unit):"")+".";
  }else if(/how many (?:rows|entries|values|items)/i.test(question))result=known.length+" of "+rows.length+" rows in "+scope+" have a number.";
  else return null;
  return result+coverage(rows,where);
}
export const useOnlySource=q=>onlySource.test(q);
export function dataContext(q,history){
  const own=readSmallData(q);if(own)return {data:own,context:q};
  if(!/\b(?:these|those|above|same|them|that (?:data|table|sample)|the (?:chart|data|median|mean|average|total|highest|lowest|prices|sample|table)|chart (?:it|that)|plot (?:it|that)|and (?:the |what)|which (?:is|was) (?:highest|lowest|cheapest))\b/i.test(q))return null;
  for(const t of history.slice(-32).reverse()){
    if(t.visual?.layout==="data-bars"&&Array.isArray(t.visual.rows)){
      const v=t.visual;return {data:{type:"number",field:v.title,unit:v.unit,rows:v.rows.map(r=>({name:r.name,type:r.value===null?"missing":"number",value:r.value,unit:v.unit}))},context:t.question};
    }
    const d=readSmallData(t.question);
    if(d&&!d.issue)return {data:d,context:t.question};
    if (t.visual && !["data-bars","portion"].includes(t.visual.layout)) break;
    if (t.engine !== "Data from your sample" && !/\b(?:sample|data|those|these|that table|this table|the table|highest|lowest|cost|median|mean|average|total|chart|graph|price|rows)\b/i.test(t.question)) break;
  }
  return null;
}
