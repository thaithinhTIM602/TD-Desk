import {sentenceGap} from "./evidence-time.js";
import {meaningConflict} from "./claim-meaning.js";
import {numericConflict} from "./claim-values.js";
import {arithmeticReply,rateChange} from "./math6.js";
// Stateless learning operations shared by both editions.
const tidy=s=>String(s??"").replace(/[\s\u00ad]+/gu," ").trim();
const fmt=x=>x!==0 && Math.abs(x)<0.000001 ? String(Number(x.toPrecision(9))) : Number(x.toPrecision(9)).toLocaleString("en-US",{maximumSignificantDigits:9});
const words=s=>tidy(s).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
const trends={up:"rose risen rises rise grow grew increased increase increases higher gained doubled expanded went up",down:"fell fallen falls fall shrank decreased decrease decreases lower declined decline declines dropped contracted went down",same:"unchanged flat stable constant"};
const dirPattern=/\b(rose|risen|rises?|grew|grow|increas(?:e[ds]?)|higher|gained|doubled|expanded|went up|fell|fallen|falls?|shrank|decreas(?:e[ds]?)|lower|declin(?:e[ds]?)|dropped|contracted|went down|unchanged|flat|stable|constant)\b/gi;
const skip=new Set("a an the its it this that by of in at for my our was were is are has had have about also only figure figures shows show study passage reports reported according to with actually percent percentage points point data from between as did do does not never source says reading results result over year was".split(" "));
const statementBreak=new RegExp(sentenceGap+"|"+String.raw`[;\n]|,?\s+(?:while|whereas|but|and (?=[a-z]+ (?:rose|fell|increased|declined|decreased)))\s*`,"i");
const clauses=s=>tidy(s).replace(/\[\d+\]/g,"").split(statementBreak).filter(Boolean);
function statements(s){
 const out=[];
 for(const clause of clauses(s)){
  const matches=[...clause.matchAll(dirPattern)];
  for(let i=0;i<matches.length;i++){
   const m=matches[i],before=clause.slice(0,m.index),after=clause.slice(m.index+m[0].length,matches[i+1]?.index??clause.length);
   const subject=words(before.replace(/\b(?:by|from|to)\s+[\d.,]+.*/i,"")).filter(x=>!skip.has(x)&&!/^\d/.test(x)).slice(-3);
   const quantity=after.match(/(?:^|\s)(?:by\s+|of\s+|to\s+)?([$€£]?)\s*([+−-]?\d+(?:[,.]\d+)*)(?:\s*(percentage points?|percent(?:age)?|basis points?|bps|pp|%|million|billion|units?|dollars?|euros?|years?))?/i);
   let unit=quantity?.[3]?.toLowerCase()||quantity?.[1]||"";unit=unit.replace(/percentage points?|^pp$/,"pp").replace(/basis points?|bps/,"bp").replace(/percent(?:age)?/,"%").replace(/dollars?/,"$");
   out.push({clause,subject,direction:Object.entries(trends).find(([,terms])=>(" "+terms+" ").includes(" "+m[0].toLowerCase()+" "))?.[0],negative:/\b(?:not|never|no)\b/i.test(before.slice(-28)),n:quantity?Number(quantity[2].replaceAll(",","").replace("−","-")):null,unit});
  }
 }
 return out;
}
export function claimConflict(claim,quote){
 const binding=numericConflict(claim,quote) || meaningConflict(claim,quote);
 if(binding)return binding;
 const evidence=statements(quote);
 for(const a of statements(claim)){
  if(!a.direction||!evidence.length)continue;
  const same=evidence.filter(b=>b.subject.some(x=>a.subject.includes(x)));
  if(!same.length){if(a.subject.length&&a.n!==null&&evidence.some(b=>b.subject.length&&b.n===a.n))return "The named subject differs from the passage.";continue;}
  if(!same.some(b=>a.direction===b.direction&&a.negative===b.negative&&(a.n===null||(a.n===b.n&&a.unit===b.unit))))return "The direction, amount, or unit differs from the passage.";
 }
 const amounts=text=>[...text.matchAll(/([$€£])\s*(\d+(?:[.,]\d+)*)|(\d+(?:[.,]\d+)*)\s*(percentage points?|percent|%|basis points?|bps|million|billion|dollars?|euros?|pounds?|kilograms?|grams?|kg|kilometers?|meters?|hours?|minutes?)/gi)].map(m=>[Number((m[2]||m[3]).replaceAll(",","")),(m[1]||m[4]).toLowerCase().replace(/dollars?/,"$").replace(/euros?/,"€").replace(/pounds?/,"£").replace(/percent$/,"%").replace(/percentage points?/,"pp").replace(/basis points?|bps/,"bp")]);
 const quoted=amounts(quote);for(const [n,u] of amounts(claim)){const equal=quoted.filter(x=>x[0]===n);if(equal.length&&!equal.some(x=>x[1]===u))return "The passage uses a different unit for this number.";}
 return "";
}
// Compare claims only when their wording identifies the same subject and context.
export function sourceDisagreement(refs, question) {
 const topics=new Set(words(question).filter(word=>!skip.has(word)));
 const seen=new Map();
 for(const [index,ref] of refs.entries()){
  if(!ref.name)continue;
  for(const row of statements(ref.text)){
   if(!row.direction||!row.subject.some(word=>topics.has(word))||row.n===null)continue;
   const matches=[...row.clause.matchAll(dirPattern)];
   if(matches.length!==1)continue;
   const movement=matches[0];
   const before=row.clause.slice(0,movement.index).toLowerCase().replace(/\b(?:did not|didn't|never)\s*$/,"");
   const after=row.clause.slice(movement.index+movement[0].length).toLowerCase();
   const detail=after.replace(/^\s*(?:by |of )?[$€£]?\s*[+−-]?\d+(?:[.,]\d+)*(?:\s*(?:percentage points?|basis points?|percent(?:age)?|bps|pp|%|million|billion|units?|dollars?|euros?))?/i," VALUE ");
   if(detail===after)continue;
   const key=words(before+" [change] "+detail).join(" ");
   const prior=seen.get(key);
   if(prior&&prior.name!==ref.name&&(prior.row.direction!==row.direction||prior.row.negative!==row.negative||prior.row.n!==row.n||prior.row.unit!==row.unit)){
    if(prior.ref.public||ref.public)return "These saved passages give different accounts. "+prior.name+" ["+(prior.index+1)+"] and "+ref.name+" ["+(index+1)+"] should be checked against their originals.";
    return "These sources describe the same point differently. "+prior.name+" says “"+prior.row.clause+"” ["+(prior.index+1)+"]. "+ref.name+" says “"+row.clause+"” ["+(index+1)+"].";
   }
   if(!prior)seen.set(key,{row,name:ref.name,index,ref});
  }
 }
 return "";
}
const citationBreak = new RegExp("(" + sentenceGap + "(?!\\[))", "i");
const excerptBreak = new RegExp(sentenceGap + "(?!\\d)|\\n+", "i");
function protectedMarkup(text) {
  const chunks=[];
  let prefix="\uE100td";
  while(text.includes(prefix))prefix+="x";
  const save=piece=>prefix+(chunks.push(piece)-1)+"\uE101";
  const lines=text.match(/[^\n]*\n|[^\n]+$/g)||[];
  let fence="",block="",out="";
  for(const line of lines){
    const marker=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/m);
    if(fence){
      block+=line;
      if(marker && marker[1][0]===fence[0] && marker[1].length>=fence.length && !marker[2].trim()){
        out+=save(block.replace(/\n$/,""))+(block.endsWith("\n")?"\n":"");fence="";block="";
      }
    }else if(marker){fence=marker[1];block=line;}
    else out+=line.replace(/(`+)(?!`)([^\n]*?)\1(?!`)/g,save);
  }
  if(block)out+=save(block);
  return {text:out,prefix,restore:s=>s.replace(new RegExp(prefix+"(\\d+)\\uE101","g"),(_,n)=>chunks[Number(n)])};
}

function excerptScore(sentence,query) {
  const terms=new Set(words(query).filter(w=>!skip.has(w)&&w.length>1));
  const overlap=new Set(words(sentence).filter(w=>terms.has(w)));
  return [...overlap].reduce((sum,w)=>sum+(w.length>=7?2:1),0);
}
function chosenExcerpt(ids,refs,line) {
  return ids.map(id=>{
    const ref=refs[id-1], excerpt=bestSentence(ref.text,line);
    // A named venue or source is more informative than a shared clock or quantity.
    const title=[ref.name,ref.anchor?.split(" · ")[0]].filter(Boolean).join(" ");
    return {id,ref,excerpt,score:excerptScore(excerpt,line)+2*excerptScore(title,line)};
  }).sort((a,b)=>b.score-a.score)[0];
}
function citedExcerpt(text,id) {
  const abbreviation=/(?:\b(?:[ap]\.m|e\.g|i\.e|U\.[SKN]|H\.R)\.|\b(?:Inc|Corp|Ltd)\.)$/iu.test(text);
  return (abbreviation?text:text.replace(/[.!?]+$/u,""))+" ["+id+"].";
}
export function screenCitations(answer,refs){
  if(!refs.length)return answer;
  const safe=protectedMarkup(String(answer)),seen=new Set();
  // Only statements before an explicit reference can share that reference within the paragraph.
  const screened=safe.text.split(/(\n+)/).map(p=>{
    const pieces=p.split(citationBreak),plans=new Map();let following=[];
    for(let i=pieces.length-1;i>=0;i-=2){
      let line=pieces[i];const here=[...line.matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1]));
      if(here.length)following=[...new Set(here.filter(id=>id>=1&&id<=refs.length))];
      if(here.length && !following.length){
        if(line.includes(safe.prefix))pieces[i]=line.replace(/\s*\[\d+\]/g,"");
        else plans.set(i,{text:"I couldn’t verify that statement against the cited source.",key:"unknown:"+tidy(line)});
        continue;
      }
      if(here.length && here.some(n=>!following.includes(n))){
        line=line.replace(/\s*\[(\d+)\]/g,(m,id)=>following.includes(Number(id))?m:"");
        pieces[i]=line;
      }
      if(!following.length || line.includes(safe.prefix))continue;
      const cited=following.map(id=>refs[id-1]);
      const quote=/\b(?:says?|states?|writes?|explains?|explanation|according to|supported by|reports?|wrote)\b/i.test(line) &&
        [...line.matchAll(/"([^"\n]{1,900})"|“([^”\n]{1,900})”/g)].some(m=>(m[1]||m[2]).trim().split(/\s+/).length>=4);
      const publicQuote=quote && cited.every(ref=>ref.public && /TD Desk study note/i.test(ref.anchor||""));
      if(!publicQuote && !claimConflict(line,cited.map(r=>r.text).join("\n")))continue;
      const {id,ref,excerpt}=chosenExcerpt(following,refs,line);
      if(!excerpt)continue;
      const text=publicQuote?"TD Desk summarizes the linked source this way. "+citedExcerpt(excerpt,id):
        ref.public?citedExcerpt(excerpt,id):
        "I couldn’t verify that statement against its citation. The source says “"+excerpt+"” ["+id+"].";
      plans.set(i,{text,key:id+" "+tidy(excerpt)});
    }
    for(let i=0;i<pieces.length;i+=2){
      const change=plans.get(i);if(!change)continue;
      if(seen.has(change.key)){pieces[i]="";if(i+1<pieces.length)pieces[i+1]="";else if(i)pieces[i-1]="";}
      else{pieces[i]=change.text;seen.add(change.key);}
    }
    return pieces.join("");
  }).join("");
  return safe.restore(screened.replace(/\n{4,}/g,"\n\n"));
}
export function bestSentence(body,query){
 const sentences=String(body||"").split(excerptBreak).map(tidy).filter(Boolean);
 return sentences.map(s=>({s,score:excerptScore(s,query)})).sort((a,b)=>b.score-a.score)[0]?.s||"";
}
export function compactEvidence(messages){
 const seen=new Map();
 const rewrite=text=>{
  if(typeof text!=="string")return text;
  const start=text.indexOf("\n\nExcerpts: "),end=text.indexOf("\n\nQuestion: ",start+1);if(start<0||end<0)return text;
  let rows;try{rows=JSON.parse(text.slice(start+12,end))}catch{return text}
  if(!Array.isArray(rows))return text;
  let changed=false;
  for(const r of rows){if(typeof r.passage!=="string")continue;
   const key=JSON.stringify([r.source,r.version||"",r.passage]);
   if(seen.has(key)){delete r.passage;r.repeated="Same original and wording as the later excerpt at "+r.source;changed=true;}else seen.set(key,true);
  }
  return changed?text.slice(0,start+12)+JSON.stringify(rows)+text.slice(end):text;
 };
 return [...messages].reverse().map(m=>m.role!=="user"?m:{...m,content:Array.isArray(m.content)?m.content.map(x=>x.type==="text"?{...x,text:rewrite(x.text)}:x):rewrite(m.content)}).reverse();
}
export function verifiedMath(q){
 const s=String(q).replace(/−/g,"-").trim().replace(/[?!]+$/,"");
 const m=s.match(/(?:\bfrom\s+|^|\bwas\s+)([+-]?\d+(?:\.\d+)?)\s*%\s*(?:to|→|and (?:is )?now|and then)\s*([+-]?\d+(?:\.\d+)?)\s*%/i);
 const rateIntent=/^(?:(?:what(?: is| was|’s|'s)|calculate|compute|compare|find|how (?:much|many)|by how much|explain (?:the )?(?:percentage|percent|rate|difference))\b|(?:(?:a|the) )?(?:rate|yield|fee|share|turnout|percentage|unemployment|inflation|(?:interest|pass|approval) rate)\b[^?!]*\b(?:from|was)\b|(?:from\s+)?[-+]?\d+(?:\.\d+)?\s*%)/i.test(s) || /\b(?:what (?:is|was) (?:the )?(?:relative |percentage |percent )?change|how many percentage points|by what percent(?:age)?)\b/i.test(s);
 if(m && rateIntent && !/\b(?:write|rewrite|headline|proofread|draft|translate|paraphrase|poem|summarize)\b/i.test(s) && (s.match(/\d+(?:\.\d+)?/g)||[]).length===2 && !/\b(?:why|inflation.adjust|compound|annualiz|tax|real rate|probability of|years?|months?)\b/i.test(s)){
  const bps=/\b(?:basis[- ]points?|bps?)\b/iu.test(s),points=/\bpercentage[- ]points?\b/iu.test(s);
  const relative=/\b(?:relative (?:percentage |percent )?change|percent(?:age)? change|by what percent(?:age)?)\b/iu.test(s);
  const numberOnly=/\b(?:the |a )?(?:number|figure|value) only|only (?:the |a )?(?:number|figure|value)|just (?:the |a )?(?:number|figure|value)\b/iu.test(s);
  const down=/\bhow (?:many|much)\b[^?\n]*\b(?:fall|drop|decline|decrease)\b/iu.test(s);
  const up=/\bhow (?:many|much)\b[^?\n]*\b(?:rise|grow|increase)\b/iu.test(s);
  const format=Number(bps)+Number(points)+Number(relative)===1 && (bps||numberOnly) ?
    {unit:bps?"bps":points?"points":"relative",numberOnly,magnitude:down||up,direction:down?-1:up?1:0}:null;
  try { return rateChange(m[1],m[2],format); } catch { return null; }
 }
 const measure=s.match(/^(?:please )?(?:convert|how many|what is)\s+(\d+(?:\.\d+)?)\s*(kg|kilograms?|g|grams?|km|kilometers?|m|meters?|hours?|minutes?|seconds?)\s+(?:in|into|to)\s+(kg|kilograms?|g|grams?|km|kilometers?|m|meters?|hours?|minutes?|seconds?)[.!? ]*$/i);
 if(measure){const units={kg:[1000,"mass"],kilogram:[1000,"mass"],g:[1,"mass"],gram:[1,"mass"],km:[1000,"length"],kilometer:[1000,"length"],m:[1,"length"],meter:[1,"length"],hour:[3600,"time"],minute:[60,"time"],second:[1,"time"]};const from=units[measure[2].toLowerCase().replace(/s$/,"")],to=units[measure[3].toLowerCase().replace(/s$/,"")];if(from&&to&&from[1]===to[1])return fmt(+measure[1]*from[0]/to[0])+" "+measure[3]+".\n\n1. Multiply "+measure[1]+" by "+from[0]+" to express the measurement in base units.\n2. Divide by "+to[0]+" to get "+fmt(+measure[1]*from[0]/to[0])+" "+measure[3]+".";}
 return arithmeticReply(q);
}
export function clarify(q){
 const s=q.toLowerCase(),currency="(?:usd|eur|jpy|gbp|vnd|cad|aud|dollars?|euros?|yen|pounds?|dong)";
 if(/\b(?:exchange rate|quote|convert|conversion)\b/.test(s)&&new RegExp(currency,"i").test(s)&&/\d/.test(s)&&!new RegExp(currency+"\\s*(?:/|per|for (?:one|1)|=)\\s*"+currency,"i").test(s)&&!/\b(?:per|equals|appreciat|depreciat|why|explain what)\b|[=]/i.test(s)&&/\b(?:rate (?:is |of )?|quote (?:is |of )?)\d+(?:\.\d+)?\b/.test(s))return "Which way is the rate quoted? For example, does 1 USD buy 150 JPY, or does 1 JPY buy 150 USD?";
 return "";
}
const unitNames={dollar:"USD",dollars:"USD",euro:"EUR",euros:"EUR",yen:"JPY",pound:"GBP",pounds:"GBP",dong:"VND"};
const currencyCode=s=>unitNames[s.toLowerCase()]||s.toUpperCase();
export function clarifiedConversion(q,last){
 if(last?.engine!=="Clarification")return "";
 const cur="(USD|EUR|JPY|GBP|VND|CAD|AUD|dollars?|euros?|yen|pounds?|dong)",n="(\\d+(?:[,.]\\d+)*)";
 const original=last.question.match(new RegExp("convert\\s+"+n+"\\s*"+cur+"\\s+(?:in)?to\\s+"+cur,"i"));
 if(!original)return "";
 let quote=q.trim().match(new RegExp("^1\\s*"+cur+"\\s*(?:=|equals|buys)\\s*"+n+"\\s*"+cur+"[.! ]*$","i"));
 let from,to,rate;
 if(quote){from=currencyCode(quote[1]);rate=Number(quote[2].replaceAll(",",""));to=currencyCode(quote[3]);}
 else{quote=q.trim().match(new RegExp("^"+n+"\\s*"+cur+"\\s*(?:per|/)\\s*(?:1\\s*)?"+cur+"[.! ]*$","i"));if(!quote)return "";rate=Number(quote[1].replaceAll(",",""));to=currencyCode(quote[2]);from=currencyCode(quote[3]);}
 const start=currencyCode(original[2]),end=currencyCode(original[3]),amount=Number(original[1].replaceAll(",",""));if(!(rate>0)||start===end||!((start===from&&end===to)||(start===to&&end===from)))return "";
 const multiply=start===from;return fmt(amount)+" "+start+" "+(multiply?"×":"÷")+" "+fmt(rate)+" = "+fmt(multiply?amount*rate:amount/rate)+" "+end+". I used your quote of "+fmt(rate)+" "+to+" per 1 "+from+".";
}
export function sectionMap(docs){
 const groups=[];for(const doc of docs){let previous="";
  for(const c of doc.chunks||[]){const loc=c.page?"p. "+c.page:c.anchor||"section "+(1+Math.floor((c.section-1)/3));
   const id=doc.blob+"|"+doc.name+"|"+loc;const ref={name:doc.name,blob:doc.blob,page:c.page,section:c.section,anchor:c.anchor,text:c.text,risks:c.risks||[]};
   if(id===previous){groups.at(-1).refs.push(ref);continue;}
   groups.push({id,label:doc.name+" · "+loc,refs:[ref]});previous=id;}
 }return groups;
}
export const coversAll=q=>/\b(?:whole|entire|every (?:page|section|slide)|all (?:sections|pages|slides|of (?:the|this) chapter)|section.by.section|chapter (?:map|coverage))\b/i.test(q);
export function chapterAnswer(docs,q){
 const groups=sectionMap(docs);if(!groups.length)return null;
 const refs=groups.map(g=>g.refs[0]), lines=groups.map((g,i)=>g.label+" ["+(i+1)+"]\n"+bestSentence(g.refs[0].text,q).slice(0,340));
 return {refs,answer:groups.length+" indexed sections in this overview. Each entry includes an excerpt from its original location.\n\n"+lines.join("\n\n")};
}
export function sourceOrder(q,rules,docs){
 const sections=rules?.priorities||{};const kind=/\b(?:grade|rubric|criteria|assignment|paper|essay)\b/i.test(q)?"writing":/\b(?:exam|test|quiz|midterm|final)\b/i.test(q)?"exam":"general";
 const name=sections[kind]||sections.general||"";return docs.find(d=>d.name===name)?.name||"";
}
export function referenceStep(query,turns){
 const m=query.match(/\b(?:step|part)\s*#?\s*(\d+)\b/i);if(!m)return "";
 for(const t of [...turns].reverse()){if(!t.complete)continue;const line=String(t.answer).split("\n").find(x=>new RegExp("^\\s*(?:step\\s+)?"+Number(m[1])+"[.)：:]?\\s+","i").test(x));if(line)return "Question: "+t.question.slice(0,320)+"\nExact step: "+line.slice(0,550);}
 return "";
}
export const rateAt=(m,p)=>{const d=Math.max(0,m.d[0]+m.d[1]*p),s=Math.max(0,m.s[0]+m.s[1]*p);return {d,s,gap:Math.abs(d-s),label:Math.abs(d-s)<1e-7?"Equilibrium":d>s?"Shortage":"Surplus"}};
export {fmt};

// This calculator accepts two complete single-night USD scenarios and a comparison request.
const hotelInteger = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)`;
const hotelPrice = hotelInteger + String.raw`(?:\.\d{1,2})?`;
const hotelPct = String.raw`\d{1,3}(?:\.\d{1,2})?`;
const roomField = new RegExp("^(" + hotelInteger + ")\\s+(?:available\\s+)?rooms?$", "i");
const adrField = new RegExp("^(?:an?\\s+)?(?:\\$(" + hotelPrice + ")\\s+ADR|ADR(?:\\s+of|\\s*[:=])?\\s*\\$(" + hotelPrice + "))$", "i");
const occupancyField = new RegExp("^(?:(" + hotelPct + ")\\s*(?:%|percent)\\s+occupancy|occupancy(?:\\s+of|\\s*[:=])?\\s*(" + hotelPct + ")\\s*(?:%|percent))$", "i");

function hotelRow(clause) {
  const match = clause.match(/^Hotel\s+([a-z]+)\s*(?:has\s+|offers\s+|:\s*)(.+)$/i);
  if (!match) return null;
  const fields = match[2].split(/,\s*(?!\d)|,\s+(?=\d)|\s+and\s+/i)
    .map(field => field.trim().replace(/^and\s+/i, ""));
  if (fields.length !== 3) return null;
  const first = pattern => fields.map(field => field.match(pattern)).find(Boolean);
  const rooms = first(roomField), adr = first(adrField), occupancy = first(occupancyField);
  if (!rooms || !adr || !occupancy) return null;
  const count = Number(rooms[1].replaceAll(",", ""));
  const pct = Number(occupancy[1] || occupancy[2]);
  const rate = Number((adr[1] || adr[2]).replaceAll(",", ""));
  const rateCents = Math.round(rate * 100), basisPoints = Math.round(pct * 100);
  const product = rateCents * basisPoints;
  // All intermediate integer products must be exact, including the half-cent for rounding.
  if (!Number.isSafeInteger(count) || count < 1 || pct > 100 ||
      !Number.isSafeInteger(rateCents) || !Number.isSafeInteger(product * count + 5000)) return null;
  const cents = numerator => Math.floor((numerator + 5000) / 10000);
  return {name:match[1], count, pct, rate, revpar:cents(product), revenue:cents(product * count)};
}

const hotelUSD = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", minimumFractionDigits:0, maximumFractionDigits:2});
export function hotelComparison(question) {
  const input = question.trim().replace(/^["“]|["”]$/g, "").replace(/\r?\n\s*(?=Hotel\s|Which\s|Compare\s|Calculate\s|Compute\s)/gi, (line, offset, whole) => /[.;?!]\s*$/.test(whole.slice(0,offset)) ? " " : ". ")
    .replace(/\baverage daily rate\b/gi, "ADR").replace(/\boccupancy rate\b/gi, "occupancy")
    .replace(/\brevenue per available room\b/gi, "RevPAR").replace(/\bUSD\s+(?=\d)/gi, "$")
    .replace(/\s+/g, " ");
  const match = input.match(/^(Hotel\s+.+?)\s*[.;]\s*(Hotel\s+.+?)\s*(?:[;?]|\.(?!\d))\s*(.+)$/i);
  if (!match) return null;
  const a = hotelRow(match[1]), b = hotelRow(match[2]);
  if (!a || !b || a.name.toLowerCase() === b.name.toLowerCase()) return null;
  const label = new RegExp("\\bhotel\\s+(" + a.name + "|" + b.name + ")\\b", "gi");
  const opened = new RegExp("^\\s*hotel\\s+(?:" + a.name + "|" + b.name + ")\\s+opened in \\d{4}\\.\\s*", "i");
  const request = match[3].replace(opened, "").replace(label, "hotel").toLowerCase();
  if (/\bper\s+(?!night\b)/.test(request)) return null;
  const other = request.replace(/\b(?:which|hotel|one|has|is|the|a|higher|highest|larger|greater|more|lower|lowest|smaller|less|earns?|makes|brings|in|per|night|nightly|total|revpar|and|but|or|room|revenue|compare|calculate|compute|for|each|both|show|your|all|calculations?|work|please|how|by|much|does|beats?|on|than|differences?|between|what)\b/g, "");
  if (!/^[\s.,?!]*$/.test(other)) return null;
  const metrics = [...request.matchAll(/\brevpar\b|\b(?:total )?room revenue\b/g)];
  if (!metrics.length) return null;
  const directions = new Map();
  let end = 0, lower = false;
  for (const metric of metrics) {
    const lead = request.slice(end, metric.index);
    const direction = lead.match(/\b(lower|lowest|smaller|less|higher|highest|larger|greater|more|beat|beats)\b/g)?.at(-1);
    if (direction) lower = /^(lower|lowest|smaller|less)$/.test(direction);
    const key = metric[0] === "revpar" ? "revpar" : "revenue";
    if (directions.has(key) && directions.get(key) !== lower) return null;
    directions.set(key, lower);
    end = metric.index + metric[0].length;
  }
  // Postposed or ambiguous directions need the general question handler.
  if (/\b(?:lower|lowest|smaller|less|higher|highest|larger|greater|more)\b/.test(request.slice(end))) return null;
  const usd = n => hotelUSD.format(n);
  const headings = [], differences = [];
  for (const [key, wantLower] of directions) {
    const metric = key === "revpar" ? "RevPAR" : "total room revenue";
    const diff = a[key] - b[key];
    const winner = diff === 0 ? "Tie" : "Hotel " + ((diff < 0) === wantLower ? a.name : b.name);
    headings.push((wantLower ? "Lower " : "Higher ") + metric + ": " + winner + ".");
    if (/\b(?:how much|differences?)\b/.test(request)) {
      differences.push(metric + " difference: " + usd(Math.abs(diff) / 100) +
        (key === "revpar" ? " per available room." : " per night."));
    }
  }
  return headings.join(" ") + (differences.length ? "\n" + differences.join(" ") : "") + "\n\n" + [a,b].map(v => {
    const lines = ["Hotel " + v.name];
    if (directions.has("revpar")) lines.push("RevPAR = " + usd(v.rate) + " × " + v.pct + "% = " + usd(v.revpar / 100));
    if (directions.has("revenue")) lines.push("Room revenue per night = " + v.count + " × " + v.pct + "% × " + usd(v.rate) + " = " + usd(v.revenue / 100));
    return lines.join("\n");
  }).join("\n\n");
}
