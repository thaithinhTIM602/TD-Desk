import {citedFiles} from "./cited-files.js";
import {claimConflict} from "./learning-core.js";
import {marketRules,tradeQuestion,openMarket} from "./graph-plans.js";
import {workedCheck} from "./worked-check.js";
import {equilibriumSteps} from "./follow-ups.js";
import {numericConflict} from "./claim-values.js";
import {locationOf} from "./notes.js";
import {flat} from "./original-reader.js";

export function checkRequest(q){
  return /^(?:(?:ok(?:ay)?|wait|so|but)[, ]+)*(?:(?:are |r )?(?:you|u) (?:sure|certain)(?: about (?:that|this))?|is (?:that|this) (?:right|correct|accurate)|(?:please )?(?:double[- ]?check|recheck|verify)(?: (?:it|this|that|your (?:last )?answer|the (?:answer|calculation)))?|check (?:it|this|that|your answer) again)(?:\s*(?:against|using|with)\s+(?:my|the)\s+(?:notes|files|sources|slides|textbook)(?: and (?:the |my )?(?:slides|textbook))?)?[?!. ]*$/iu.test(q.trim());
}
const stop=new Set("the a an that there their this what would with how why for from explain using should are was were and which may just answer sure please can have into about course where could text between".split(" "));
const words=s=>new Set((flat(s).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(x=>x.length>=2&&!stop.has(x)));
const overlap=(s,t)=>{let count=0;for(const x of words(s))if(t.has(x))count++;return count;};
const fmt=n=>String(Number(n.toPrecision(9)));
const calcLabel=(pair,p)=>fmt(pair[0])+(pair[1]<0?" − ":" + ")+fmt(Math.abs(pair[1]))+" × "+fmt(p);
const settingsEqual=(a,b)=>a.d.every((n,i)=>n===b.d[i])&&a.s.every((n,i)=>n===b.s[i]);
function bestParts(text,query,needle){
  const lines=String(text).split(/\r?\n|(?<=[.!?])\s+(?=[^\d])/u).map(flat).filter(Boolean);
  const terms=words(query+" "+needle);
  if(!lines.length)return "";
  let at=0,score=-1;
  lines.forEach((line,i)=>{const s=overlap(line,terms);if(s>score){score=s;at=i;}});
  if(lines[at].length>1200){const full=lines[at],sub=flat(needle);const ix=sub?full.indexOf(sub):-1;
    return ix>=0?full.slice(ix,ix+Math.min(1200,sub.length)):full.slice(0,1200);}
  let lo=at,hi=at,size=lines[at].length;
  while(lo>0&&size+lines[lo-1].length<850)size+=lines[--lo].length+1;
  while(hi+1<lines.length&&size+lines[hi+1].length<1100)size+=lines[++hi].length+1;
  return lines.slice(lo,hi+1).join(" ");
}
function candidates(docs,prior,query,selected){
  const terms=words(query), result=[], groups=[];
  const add=(doc,c)=>{if(!c||result.length>=8)return;const r={...c,name:doc.name,blob:doc.blob};
    if(!result.some(x=>x.blob===r.blob && (x.page&&x.page===r.page || (x.anchor||"")===(r.anchor||"") && (x.section||0)===(r.section||0))))result.push(r);};
  if(selected?.kind==="source"){const doc=docs.find(d=>d.name===selected.ref.name&&d.blob===selected.ref.blob);if(doc)add(doc,selected.ref);}
  for(const ref of prior||[]){
    if(ref.public||!ref.blob)continue;
    const doc=docs.find(d=>d.blob===ref.blob&&d.name===ref.name);
    if(doc){const c=doc.chunks.find(c=>(c.page||0)===(ref.page||0) && (c.anchor||"")===(ref.anchor||"") && (flat(c.text).includes(flat(ref.text))||ref.original&&flat(ref.text).includes(flat(c.text))));if(c)add(doc,c);}
  }
  for(const doc of docs){
    if(!doc.blob)continue;
    const scored=doc.chunks.map(c=>({c,n:overlap(c.text,terms)})).filter(v=>v.n>0).sort((a,b)=>b.n-a.n);
    if(scored.length)groups.push({doc,scored});
  }
  groups.sort((a,b)=>b.scored[0].n-a.scored[0].n);
  for(const g of groups)add(g.doc,g.scored[0].c);
  for(const g of groups)for(const p of g.scored.slice(1,3))add(g.doc,p.c);
  return result;
}
function changedAssumptions(a,b,first,second){
  const list=[];
  for(const [key,label] of [["d","Demand"],["s","Supply"]]){
    const [a0,a1]=a[key],[b0,b1]=b[key];
    if(a0!==b0 && a1===b1)list.push(label+" is "+fmt(Math.abs(b0-a0))+" units "+(b0>a0?"higher":"lower")+" at every given price in ["+second+"] than in ["+first+"].");
    else if(a0!==b0||a1!==b1)list.push(label+" changes from an intercept of "+fmt(a0)+" and a slope of "+fmt(a1)+" in ["+first+"] to "+fmt(b0)+" and "+fmt(b1)+" in ["+second+"].");
  }
  return list.join(" ");
}
function printedEquilibrium(text){
  const values={};
  for(const m of String(text).matchAll(/\bequilibrium (price|quantity)\s*(?:(?:is|of|was|equals)\s+|[=:]\s*)[$€£]?([+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?![\d,%])/giu)){
    const key=m[1].toLowerCase(),n=Number(m[2].replaceAll(",","").replace("−","-"));
    if(!(key in values))values[key]=n;else if(values[key]!==n)values[key]=null;
  }
  return values;
}
function sameNumber(a,b){return Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b));}
function marketResult(refs,turn,anchor){
  const q=anchor?.question||turn.question;
  if(tradeQuestion(q)||tradeQuestion(turn.question))return null;
  if(anchor?.visual?.title!=="Market equilibrium" && !/\bequilibrium\b/i.test(q) && !( /\bqd\s*=/i.test(q) && /\bqs\s*=/i.test(q)))return null;
  const rows=refs.map((r,i)=>({r,i,m:/\b(?:wrong|incorrect|ignore|rejected|do not use|price (?:ceiling|floor)|tariff|tax|subsidy|shortage|surplus)\b/i.test(r.text)?null:marketRules(r.text)})).filter(x=>x.m);
  // A single supply/demand pair verifies a plain equilibrium only.
  if(!rows.length||/\b(?:tariff|tax|subsidy|ceiling|floor|quota|surplus|shortage|welfare|elasticity|instead)\b/i.test(turn.question+" "+q))return null;
  const distinct=rows.filter((r,i)=>rows.findIndex(s=>s.r.blob===r.r.blob&&settingsEqual(r.m,s.m))===i);
  const out=distinct.map(({r,i,m})=>{
    const printed=printedEquilibrium(r.text),warnings=[];
    for(const [key,n] of [["price",m.p],["quantity",m.qty]])if(Number.isFinite(printed[key])&&!sameNumber(printed[key],n))warnings.push("This passage reports an equilibrium "+key+" of "+fmt(printed[key])+", while its equations give "+fmt(n)+".");
    const at=flat(r.text).search(/\bq\s*[_({]?\s*[ds]\s*[)}]?\s*=/i);
    return locationOf(r)+" ["+(i+1)+"]\n“"+flat(r.text).slice(Math.max(0,at),Math.max(0,at)+Math.min(420,flat(r.text).length))+"”\nSet Qd = Qs. P = ("+fmt(m.d[0])+" − "+fmt(m.s[0])+") ÷ ("+fmt(m.s[1])+" − ("+fmt(m.d[1])+")) = "+fmt(m.p)+". At that price, demand = "+calcLabel(m.d,m.p)+" = "+fmt(m.qty)+" and supply = "+calcLabel(m.s,m.p)+" = "+fmt(m.qty)+"."+(warnings.length?"\n"+warnings.join(" "):"");
  });
  const first=distinct[0],other=distinct.find(x=>!settingsEqual(x.m,first.m));
  const old=anchor?.visual?.marks?.find(x=>x.name==="E");
  if(other)out.push("The examples use different assumptions. "+changedAssumptions(first.m,other.m,first.i+1,other.i+1)+" Both results follow from their own equations.");
  if(old){const match=distinct.filter(x=>Math.abs(x.m.p-old.y)<1e-7&&Math.abs(x.m.qty-old.x)<1e-7);
    out.unshift(match.length?"Your plotted point ("+fmt(old.x)+", "+fmt(old.y)+") matches "+match.map(x=>"["+(x.i+1)+"]").join(", ")+".":"Your plotted point does not match the equations I could confirm in these sources.");}
  else{
    const old=printedEquilibrium(turn.answer),wrong=[];
    for(const [key,field] of [["price","p"],["quantity","qty"]]){
      if(Number.isFinite(old[key]) && distinct.every(row=>!sameNumber(row.m[field],old[key])))wrong.push("The previous answer’s equilibrium "+key+" of "+fmt(old[key])+" disagrees with the equations I found.");
    }
    out.unshift(wrong.length?wrong.join(" "):"I recalculated the equilibrium from the equations in the original files.");
  }
  return out.join("\n\n");
}
export function supportedReview(reply,refs){
  if(!reply || !["supported","different","inconclusive"].includes(reply.status) || typeof reply.reading!=="string" || !reply.reading.trim() || !Array.isArray(reply.quotes)||!reply.quotes.length)return null;
  const quotes=[];
  for(const item of reply.quotes){
    const r=refs[item.id-1], quote=flat(item.quote);
    if(!Number.isInteger(item.id)||!r||quote.length<8||quote.length>650||!flat(r.text).includes(quote))return null;
    quotes.push("“"+quote+"” ["+item.id+"]");
  }
  if(reply.status==="different"&&(new Set(reply.quotes.map(x=>refs[x.id-1].blob)).size<2||new Set(reply.quotes.map(x=>flat(x.quote).toLowerCase())).size<2))return null;
  if([...reply.reading.matchAll(/\[(\d+)\]/g)].some(x=>!reply.quotes.some(q=>q.id===Number(x[1]))))return null;
  const citedText=reply.quotes.map(q=>flat(q.quote)).join("\n");
  if(numericConflict(reply.reading,citedText))return null;
  for(const part of reply.reading.split(/(?<=[.!?])\s+|\n+/)){
    const ids=[...part.matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1]));
    if(ids.length){
      const excerpts=reply.quotes.filter(x=>ids.includes(x.id)).map(x=>x.quote).join("\n");
      const originals=ids.map(id=>flat(refs[id-1]?.text)).join("\n");
      if(claimConflict(part,excerpts)||claimConflict(part,originals))return null;
    }
  }
  if(reply.status==="supported" && (claimConflict(reply.reading,citedText) || claimConflict(reply.reading,reply.quotes.map(q=>flat(refs[q.id-1].text)).join("\n"))))return null;
  const label=reply.status==="inconclusive"?"The passages don’t settle the claim. ":"";
  return "From the originals:\n"+quotes.join("\n")+"\n\nModel’s reading: "+label+reply.reading.trim();
}
export async function checkAnswer({turn,anchor,docs,selection,reader,review,signal,clock}){
  if(!turn && selection?.kind!=="source")return {answer:"Which answer would you like me to check? Select an earlier answer or ask a question first.",refs:[]};
  turn=turn||{question:selection.text,answer:"",refs:[]};
  const query=[selection?.text,anchor?.question,turn.question,turn.answer.slice(0,650)].filter(Boolean).join(" ");
  const refs=[], missing=[], prev=turn.refs||[];
  const historical=citedFiles([turn]).filter(file=>!docs.some(d=>d.name===file.name&&d.blob===file.blob));
  docs=[...docs,...historical];
  for(const r of prev)if(!r.public&&r.blob&&!docs.some(d=>d.name===r.name&&d.blob===r.blob))missing.push(r.name+" is no longer available in this selection.");
  await clock.measure(async()=>{
    for(const c of candidates(docs,prev,query,selection)){
      try{
        const whole=await reader.read(c,signal);
        const excerpt=bestParts(whole.text,query,c.text);
        if(excerpt){refs.push({...whole,text:excerpt,section:c.section||1});clock.used("original");}
      }catch(e){signal.throwIfAborted();missing.push(c.name+" could not be reopened.");}
    }
  });
  const calc=workedCheck(turn), market=marketResult(refs,turn,anchor);
  const trade=turn.tradeScenario?openMarket(turn.tradeScenario):turn.visual?.title==="Trade at the world price" && openMarket(turn.question);
  const tradeSteps=anchor?.visual?.title==="Trade at the world price"?equilibriumSteps(turn.question,{anchor}):null;
  const tradeAnswer=trade?.visual?.takeaway||tradeSteps?.answer;
  let answer=tradeAnswer ? "Recalculated using the price and equations in your scenario. "+tradeAnswer : [market,calc].filter(Boolean).join("\n\n");
  if(!answer && refs.length){
    let checked;
    try{checked=supportedReview(await review(turn,refs,selection,signal),refs);}catch(e){signal.throwIfAborted();}
    answer=checked||"I couldn’t verify the earlier claim against a matching quotation. These are the passages I reopened.\n\n"+refs.slice(0,3).map((r,i)=>"“"+r.text.slice(0,260)+"” ["+(i+1)+"]").join("\n\n");
  }
  if(!answer){
    const staticCheck=anchor?.visual?.title==="Market equilibrium"&&!tradeQuestion(anchor.question)&&marketRules(anchor.question);
    if(staticCheck){const m=staticCheck;answer="Using the equations in your own prompt, setting Qd equal to Qs gives P = "+fmt(m.p)+". Demand and supply both equal "+fmt(m.qty)+" units. I couldn’t verify this against an original source.";}
    else answer="I don’t have an original passage here that can verify the earlier answer. Add the relevant file in Source notes or select the passage you want me to check.";
  }
  if(missing.length)answer+="\n\n"+[...new Set(missing)].join(" ");
  if(refs.some(x=>x.ocr))answer+="\n\nOne or more passages are OCR transcriptions. Open the page to check its printed wording.";
  return {answer,refs};
}
