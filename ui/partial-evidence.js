import {asPassage} from "./reading-shelf.js";
import {readSmallData,answerSmallData,pretty} from "./small-data.js";

const patient=/\b(?:patients?|medical|hospital|health ?care|health insurance|co-?pay(?:ment)?s?|marketplace|out.of.pocket|health bills?)\b/i;
const limits=/\b(?:caps?|capped|uncapped|ceilings?|limits?|maximum|maximums?|maxima|out.of.pocket)\b/i;
const provider=/\b(?:provider|hospital)s?\s+(?:can|may|could|are allowed to)\s+(?:bill|charge)|\b(?:provider prices?|hospital prices?|uninsured|price controls?|price regulation|billed prices?|charge per (?:service|procedure))\b/i;
const costs=/\b(?:co-?pay(?:ment)?s?|out.of.pocket|what (?:a |the )?patient pays|annual spending|what (?:i|you) pay)\b/i;
const policyCount=/\b(?:how many|countries|nations|national|worldwide|us|u\.s\.|united states|marketplace|annual|per year|compare|which|limit|maximum)\b/i;
export const dataQuestion=q=>/\b(?:how many|what (?:share|proportion|percent(?:age)?|number|rate)|countries|data(?:set)?|statistic|research|survey|official sources|worldwide|out.of.pocket|medical bills?|hospital prices?|co-?payments?|inflation rate|unemployment rate|figures)\b/i.test(q);
export function medicalIntent(q,history=[]){
  const current=patient.test(q)&&limits.test(q)&&policyCount.test(q)&&!/\b(?:graph|draw|plot|fiction|translation|translate)\b/i.test(q);
  const last=history.at(-1);
  const continuation=/^(?:(?:i mean|what about|yes|the |patient|hospital|provider|annual|per |co-?pays?|out.of.pocket|what (?:a |the )?patient pays)|and (?:the )?(?:us|u\.s\.|united states|europe))/i.test(q.trim()) && q.length<140;
  return current&&( /\b(?:countries|nations|world(?:wide)?|global(?:ly)?|in europe|us|u\.s\.?|united states|marketplace|american)\b/i.test(q)||provider.test(q))?q:continuation&&last?.engine==="Public evidence"&&patient.test(last.question+" "+last.answer)?last.question+"\n"+q:null;
}
export function medicalAnswer(question,combined,records,year=new Date().getFullYear()){
  if(!combined)return null;
  const refs=[],cite=r=>{refs.push(asPassage(r));return " ["+refs.length+"]";};
  const otherRegion=/\b(?:asia|africa|south america|north america|central america|latin america|oceania|caribbean|middle east|east asia|southeast asia|european union|oecd|g7|g20)\b/i.test(combined);
  const countries=/\b(?:countr(?:y|ies)|nations?|worldwide|globally|europe)\b/i.test(combined);
  const usa=/\b(?:us|u\.s\.?|united states|american|marketplace|usa)\b/i.test(combined);
  const explicitProvider=provider.test(question)||!costs.test(question)&&provider.test(combined);
  const explicitPatient=costs.test(question)||costs.test(combined)&&!explicitProvider;
  const yearMatch=question.match(/\b(?:19|20)\d{2}\b/)||combined.match(/\b(?:19|20)\d{2}\b/);
  const planYear=yearMatch?Number(yearMatch[0]):year;
  const who=records.find(r=>r.group==="official:who-copay");
  const plan=records.find(r=>r.group==="official:marketplace:"+planYear);
  const parts=[];
  if(explicitProvider){
    parts.push("For a ceiling on what a hospital can charge, the comparison needs a rule for the same service, payer and year in each country. The patient co-payment figures measure a different cost. I don’t have a verified count of countries with provider price ceilings here.");
  }else{
    if(countries&&who&&!otherRegion)parts.push("For annual patient co-payments, WHO’s 2019 study of 24 European countries found 14 with no annual cap, eight with caps on some charges, and two that capped all charges."+cite(who));
    if(usa&&plan)parts.push(plan.text+cite(plan));
    if(usa&&!plan)parts.push("There’s no verified U.S. Marketplace limit for "+planYear+" in the available sources.");
    if(otherRegion&&countries)parts.push("I don’t have a verified count for the group of countries you named. It would need comparable rules for the same type of ceiling and year.");
    else if(countries)parts.push("A current worldwide count would need comparable country-by-country rules for the same type of ceiling and year.");
    else if(!usa)parts.push("Which country, coverage type and year should I use for the patient spending limit?");
    if(countries&&!explicitPatient)parts.push("Do you mean the price a hospital can charge for one service, or how much a patient pays in a year?");
    if(!parts.length)return null;
  }
  return {answer:parts.join("\n\n"),refs};
}
export const evidenceInstructions = "Answer any part the evidence supports first. For general questions, explain established concepts in your own words. The learner’s prompt is sufficient evidence for a calculation about its own numbers. Skip citation requests and source disclaimers for such calculations. For pasted data or a study, give the result for the actual sample, date and unit. Identify blanks as unknown, not zero or no. A sample cannot establish a worldwide total. Separate dated figures from current claims. When a term changes the answer, give the useful conditional result and ask one short clarifying question about the term. Respect requests to use only the learner’s sources; if a number is unverifiable, do not guess.";
function sampleShare(question,text,where){
  if(!/\b(?:what|calculate|give|find|show) (?:me )?(?:the )?(?:share|percent(?:age)?|proportion|fraction)\b/i.test(question))return null;
  if(/\b(?:not|didn['’]t|never|remaining|remainder|other|difference|increase|change|odds|relative|margin|confidence)\b/i.test(question))return null;
  const matches=[...text.matchAll(/\b(\d{1,8})\s+(?:out\s+)?of\s+(?:the\s+)?(\d{1,8})\b/gi)];
  if(matches.length!==1||/[\d.]+\s*%/.test(text))return null;
  const [phrase,top,bottom]=matches[0],count=Number(top),total=Number(bottom);
  if(total===0||count>total)return null;
  const predicate=text.slice(matches[0].index+phrase.length).split(/[.!?;\n]/,1)[0].trim();
  if(/\b(?:didn['’]t|doesn['’]t|not|never|only|over|rather|versus|vs|compared|except|instead|whereas|but)\b/i.test(predicate))return null;
  const stop=new Set("a the in and of at were was are did for who had what this to do how many from students student people persons participants sample surveyed say said report reported indicates indicated their share percent percentage proportion fraction population national worldwide all that".split(" "));
  const terms=t=>(t.toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!stop.has(w)).map(w=>w.replace(/s$/,""));
  if(!terms(question).some(word=>terms(predicate).includes(word))&&!/what (?:percent(?:age)?|share|fraction|proportion) is (?:this|that)/i.test(question))return null;
  const wide=/\b(?:all|every|entire|nationwide|worldwide|nationally|national|globally|population|university.wide)\b/i.test(question);
  const years=[...new Set(text.match(/\b(?:19|20)\d{2}\b/g)||[])];
  const scope=years.length===1?where+" ("+years[0]+")":where;
  return "In "+scope+", "+count+" out of "+total+" is "+pretty(Math.round(10000*count/total)/100,"%")+"."+(wide?" That figure applies to the sample. A wider estimate needs evidence that the sample represents that population.":"");
}
export function samplePassage(question,text,where){
  const ratio=sampleShare(question,text,where);if(ratio)return ratio;
  if(!/\b(?:worldwide|globally|nationally|nationwide|all (?:countries|universities|schools|students|people)|across (?:the|all)|entire (?:country|world|population))\b/i.test(question)||!/how many|how much|what (?:share|percentage|proportion|rate)/i.test(question))return null;
  const stop=new Set("which many have from them does what with that these this study found were country countries schools does how number have been are what their across universities people students sample".split(" "));
  const words=new Set((question.toLowerCase().match(/[a-z]{4,}/g)||[]).filter(s=>!stop.has(s)).map(s=>s.replace(/s$/,"")));
  const parts=text.split(/(?<=[.!?])\s+|\n+/).map(t=>t.trim()).filter(s=>s.length>8&&s.length<=520&&!/how many|what (?:percent|share|proportion)|\?$/.test(s.toLowerCase()));
  const hits=parts.filter(s=>/\b\d+(?:\.\d+)?\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(s)&&[...words].some(w=>s.toLowerCase().includes(w)));
  if(!hits.length)return null;
  const chosen=parts.filter(s=>hits.includes(s)||(/\b(?:survey|sample|study|surveyed|covered)\b/i.test(s)&&/\d/.test(s))).slice(0,3);
  return "The figures in "+where+" establish this much:\n\n"+chosen.join(" ")+"\n\nThey describe that sample. A total for the wider population needs data covering that population.";
}
// A subset with an explicit size can answer a question about its own scope
// without pulling in a public report on the same general topic.
export function sampleScopeAnswer(question) {
  if(!/\b(?:worldwide|global(?:ly)?|across the (?:whole )?(?:world|country)|national(?:ly|wide)|entire population|all (?:countries|schools|households|students|workers|residents))\b/i.test(question))return null;
  if(!/\b(?:can|could|do|does|are|is)\b[^.!?\n]{0,90}\b(?:establish|determine|give|prove|tell|know|sufficient|enough|represent)\b[^.!?\n]{0,60}\b(?:exact|total|all|entire|every)\b/i.test(question))return null;
  if(/\b(?:census|covered every|covers every|included every|all members|entire population was surveyed)\b/i.test(question))return null;
  const sample=/\b(?:(?:(?:my|our|this|the|a) (?:sample|survey|study) (?:covers?|covered|includes?|included|contains?|contained|has|had)|(?:we|i) (?:surveyed|interviewed|sampled)|(?:a|our|my|this|the) sample of)\s+)(\d{1,8})\s+(countries|schools|households|students|people|workers|participants|cities|residents|firms|families)\b/i.exec(question);
  if(!sample || Number(sample[1])<1)return null;
  return "No, the figures describe only the "+sample[1]+" "+sample[2].toLowerCase()+" in your sample.";
}

export function datedExcerpt(question){
  const q=question.match(/(?:^|(?<=[.!?])\s+|\n+)([^.!?\n]*(?:how many|how much|what (?:share|percent(?:age)?|proportion|fraction|rate)|(?:calculate|give|find) (?:me )?(?:the )?(?:share|percent(?:age)?|proportion|fraction))[^.!?\n]*[?]?)/i)?.[1];
  if(!q)return null;
  return samplePassage(q,question.replace(q,""),"your passage");
}
// For small, single-table sources use the complete file. Unreadable or partial passages
// continue through the existing source reader, which can report their boundaries.
export function sourceSample(q,docs){
  if(docs.length!==1)return null;
  const d=docs[0],chunks=d.chunks||[];if(!chunks.length)return null;
  let body="",data,ref;
  if(d.sheets?.length===1&&d.sheets[0].cells?.length<=402){
    const grid=new Map();
    for(const c of d.sheets[0].cells){
      const m=c.ref.match(/^([AB])(\d+)$/);if(!m||c.issue||c.hidden||c.formula&&!c.display)return null;
      const n=Number(m[2]);if(!grid.has(n))grid.set(n,["",""]);grid.get(n)[m[1]==="A"?0:1]=c.display;
    }
    if(!grid.size||d.sheets[0].hidden)return null;
    body=[...grid.keys()].sort((a,b)=>a-b).map(n=>grid.get(n).join("\t")).join("\n");
    ref={name:d.name,blob:d.blob,anchor:d.sheets[0].name+"!A"+Math.min(...grid.keys())+":B"+Math.max(...grid.keys()),text:body.slice(0,12000)};
  }else if(chunks.length===1&&!chunks[0].risks?.length&&!/OCR/i.test(chunks[0].anchor||"")){
    const c=chunks[0];body=c.text;ref={name:d.name,blob:d.blob,anchor:c.anchor||"Source note",page:c.page,text:body};
  }else return null;
  data=readSmallData(body);
  const answer=answerSmallData(q,data,d.name,body)||samplePassage(q,body,d.name);
  return !answer&&!data?null:{data,ref,answer:answer?answer+" [1]":null};
}
const omit=new Set("a an the on in of to and or is it i my me they that as countries country how many what why did are have do don t no like with for this can tell could about count data please which when these without does its from much compared who at those find globally worldwide show latest official sources there be very all your source statistics some me numbers any us have".split(" "));
export function publicTopic(q){
  if(patient.test(q)&&limits.test(q))return provider.test(q)?"hospital prices":"out-of-pocket health spending";
  return [...new Set((q.split(/[\n;]/,1)[0].split(/[?.!]/)[0].toLowerCase().match(/[a-z][a-z'-]{2,}/g)||[]).filter(w=>!omit.has(w)&&!w.includes("'")))].slice(0,8).join(" ");
}
export function bindOfficial(article,turn,{api,busy,temporary,use}){
  if(!article||!turn?.complete||turn.visual||article.querySelector(".official-source-tools")||(!dataQuestion(turn.question)&&!["Public evidence","Data from your sample"].includes(turn.engine)))return;
  const d=document.createElement("details");d.className="official-source-tools";
  const head=document.createElement("summary");head.textContent="Official sources";d.append(head);
  const label=document.createElement("label");label.textContent="Public search terms";
  const input=document.createElement("input");input.type="search";input.maxLength=140;input.value=publicTopic(turn.question);label.append(input);d.append(label);
  const note=document.createElement("small");note.textContent="Only these words go online. Sources "+(temporary()?"stay in this temporary chat.":"are saved on this Mac for offline use.");d.append(note);
  const check=document.createElement("button");check.type="button";check.textContent="Check official sources";d.append(check);
  const status=document.createElement("p");status.setAttribute("role","status");d.append(status);
  const box=document.createElement("div");d.append(box);article.append(d);
  check.onclick=async()=>{
    const topic=input.value.trim();if(topic.length<2){status.textContent="Enter the topic to search.";input.focus();return;}
    check.disabled=true;box.replaceChildren();status.textContent="Checking official sources…";
    try{
      const res=await api("/desk/studio/official",{topic,temporary:temporary()});
      if(!article.isConnected)return;
      const rows=res.items||[];
      status.textContent=(rows.length?rows.length+" dated sources "+(res.saved?"saved on this Mac.":"found for this chat."):res.checked?.length?"No matching dated excerpts found.":"No online source responded. Your saved sources are still available.")+(res.unavailable?.length&&res.checked?.length?" Unavailable: "+res.unavailable.join(", ")+".":"");
      for(const r of rows){
        const passage=document.createElement("details"),summary=document.createElement("summary");summary.textContent=r.title+" · "+r.date;
        const text=document.createElement("p");text.textContent=r.text;const link=document.createElement("a");link.href=r.url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open original · "+r.source;
        passage.append(summary,text,link);box.append(passage);
      }
      if(rows.length){const go=document.createElement("button");go.type="button";go.textContent="Answer with these sources";go.onclick=()=>{if(busy()){status.textContent="Finish the current reply to use these sources.";return;}const combined=[...rows.map(asPassage),...(turn.refs||[]).filter(r=>r.public)];
        use(combined.filter((r,i)=>combined.findIndex(t=>t.url===r.url&&t.anchor===r.anchor)===i).slice(0,10),turn.question);};box.prepend(go);}
    }catch(e){status.textContent="The lookup could not finish. Your saved sources are still available. "+e.message;}finally{check.disabled=false;}
  };
}
