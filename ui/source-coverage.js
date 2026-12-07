// A comparison reserves one passage per reading before using any spare room.
export const coverageLimit = 5;
export function comparesFiles(q) {
  return /\b(?:compar(?:e|ing|ison)|contrast|versus|across|each (?:of|file|source|reading|article|seminar)|(?:all|both|every|these|the) (?:\w+ )?(?:files?|sources?|readings?|documents?|articles?|papers?|seminars?|chapters?)|(?:list|give|show|identify|summari[sz]e)\b[^?!]{0,60}\b(?:deadlines|differences|similarities))\b/i.test(q);
}
export function previousReadings(context,question) {
  const previous=context?.last;
  if(!previous?.comparedFiles?.length||/\b(?:source|file|passage|step|reading)\s*#?\s*\d+|\b(?:new topic|instead use)\b/i.test(question))return null;
  return previous.comparedFiles;
}
// File exclusions apply to the current request, including a list after "except".
// Match only an instruction next to the filename so "I am not sure" is neutral.
const omitFile=/\b(?:(?:ignore|skip|omit|disregard|exclude|excluding|except(?: for)?|other than|apart from|leave out|without(?: using| consulting| citing)?|instead of|rather than|(?:but )?not)|(?:do not|don['’]?t|never|avoid)\s+(?:use|using|consult|consulting|cite|citing|include|including|consider|refer to|rely on))\s+(?:(?:my|the|our|this|file|reading|document|named|called)\s+)*[“"'‘]?$/iu;
const allowFile=/\b(?:(?:do not|don['’]?t|never)\s+(?:ignore|skip|exclude|omit|disregard)|(?:do not|don['’]?t|never)\s+(?:use|cite|consult|include)\s+(?:anything|(?:(?:any|all)(?: of)?\s+)?(?:(?:my|the|these|other|course)\s+)*(?:files?|notes?|readings?))\s+(?:except(?: for)?|other than)|no (?:other )?(?:files?|notes?)\s+(?:except(?: for)?|other than)|not only)\s+(?:(?:the|my|file|called|named)\s+)*[“"'‘]?$/iu;
const listSeparator=/^\s*["”'’]?\s*(?:,\s*(?:(?:and|or)\s+)?|(?:and|or)\s+)["“'‘]?\s*$/iu;

// A longer exact name wins when two readings share a suffix, such as
// Housing.txt and Campus Housing.txt. Unknown, excluded files need no upload.
export function namedSourceFiles(question,docs) {
  const found=[], missing=[], excluded=[];
  const prose=question.normalize("NFKC").replace(/https?:\/\/\S+/gi," ");
  const files=/\.(?:pdf|docx?|pptx|xls[xm]?|csv|tsv|ods|txt|md|png|jpe?g|webp)(?![\p{L}\p{N}_])/giu;
  const requestsFile=/\b(?:according to|based on|use|using|consult|read|summari[sz]e|quote|cite|compare|extract|search|inside|from (?:my|the)|in (?:my|the) (?:notes?|files?|readings?|documents?))\b/i.test(prose);
  let previousEnd=0,previousExcluded=false;
  for(const mark of prose.matchAll(files)){
    const end=mark.index+mark[0].length, prefix=prose.slice(0,end),lower=prefix.toLocaleLowerCase();
    const choices=docs.filter(doc=>{
      const name=doc.name.normalize("NFKC").toLocaleLowerCase();
      return name && lower.endsWith(name) && !/[\p{L}\p{N}_]/u.test(lower[lower.length-name.length-1]||"");
    }).sort((a,b)=>b.name.length-a.name.length);
    let file=choices[0],name=file?.name.normalize("NFKC")||"";
    if(!name){
      const span=prose.slice(previousEnd,end);
      const segments=span.split(/(?:\b(?:according to|using(?: only)?|use(?: only)?|compare|versus|from|inside|consult|summari[sz]e|quote|cite|read|ignore|skip|omit|exclude|excluding|except(?: for)?|without using|instead of|rather than|not|in (?:my|the|our)(?: (?:file|notes?|reading|document))?|(?:my|the) (?:file|notes?|reading|document)|and|or|with|against)\s+|[,“"])/iu);
      name=segments.at(-1).trim().replace(/^[“"'‘]+/u,"");
      const explicit=segments.length>1 || previousEnd && listSeparator.test(span.slice(0,span.length-name.length)) || /^[”"'’]?\s+(?:say|mention|list|show|contain|report)s?\b/iu.test(prose.slice(end));
      if(!explicit || !name || name.length>100 || /[?!;\n]/u.test(name)) continue;
    }
    const lead=prose.slice(previousEnd,end-name.length);
    const omit=!allowFile.test(lead) && (omitFile.test(lead) || previousExcluded && listSeparator.test(lead));
    if(file){
      const target=omit ? excluded : found;
      if(!target.includes(file))target.push(file);
    }else if(!omit && requestsFile && !missing.includes(name))missing.push(name);
    previousEnd=end;previousExcluded=omit;
  }
  // A learner may call "Sponsor Memo.txt" simply "the Sponsor Memo".
  // Apply omission only to an unambiguous title immediately after an instruction.
  const byStem=new Map();
  for(const doc of docs){
    const stem=doc.name.normalize("NFKC").replace(/\.[^.]+$/u,"").toLocaleLowerCase();
    if(stem.length>=3)byStem.set(stem,byStem.has(stem)?null:doc);
  }
  const lower=prose.toLocaleLowerCase();
  for(const [stem,doc] of byStem){
    if(!doc || excluded.includes(doc))continue;
    for(let i=lower.indexOf(stem);i>=0;i=lower.indexOf(stem,i+stem.length)){
      if(/[\p{L}\p{N}_]/u.test(lower[i-1]||"") || /[\p{L}\p{N}_]/u.test(lower[i+stem.length]||"") || /^\.(?:pdf|docx?|txt|md|csv|ods|pptx|xls[xm]?)\b/iu.test(lower.slice(i+stem.length)))continue;
      const lead=prose.slice(0,i);
      if(!allowFile.test(lead) && omitFile.test(lead)){excluded.push(doc);break;}
    }
  }
  return {found:found.filter(doc=>!excluded.includes(doc)),missing,excluded};
}

export function requestedDocs(q, docs) {
  const scoped=namedSourceFiles(q,docs);
  if(scoped.excluded.length)docs=docs.filter(d=>!scoped.excluded.includes(d));
  const text=q.normalize("NFKC").toLowerCase();
  if(/\b(?:all|every|each(?: of)?|(?:the )?other)\s+(?:(?:my|our|the|these|those|remaining|available|saved|course|uploaded)\s+){0,3}(?:files?|sources?|notes?|documents?|readings?|articles?|papers?|chapters?)\b/i.test(text))return docs;
  const boundary = token => new RegExp("(?<![\\p{L}\\p{N}_])"+token.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\p{L}\\p{N}_])","u").test(text);
  const exact=scoped.found;
  const namedRequest=comparesFiles(q) || /\b(?:according to|summari[sz]e|quote|cite|extract from|in my|from my|in the file|in the reading)\b/i.test(q);
  if(!namedRequest)return exact.length?exact:docs;
  const named=docs.filter(d=>{
    if(exact.includes(d))return true;
    if(exact.length && exact.some(longer=>longer.name.toLowerCase().endsWith(d.name.toLowerCase())))return false;
    const stem=d.name.normalize("NFKC").toLowerCase().replace(/\.[a-z0-9]{1,8}$/,"");
    return stem.length>=3 && !/^(?:notes?|case study|lecture|chapter|document|reading|report|data|article|source|file|study)$/i.test(stem) && boundary(stem);
  });
  return named.length?named:docs;
}
export function coverageReport(docs,refs,answer) {
  const used=new Set(refs.filter(r=>!r.public).map(r=>r.name));
  const cited=new Set([...answer.matchAll(/\[(\d+)\]/g)].map(m=>refs[Number(m[1])-1]).filter(r=>r&&!r.public).map(r=>r.name));
  const empty=docs.filter(d=>!d.chunks?.length).map(d=>d.name);
  const omitted=docs.filter(d=>d.chunks?.length&&!used.has(d.name)).map(d=>d.name);
  const uncited=docs.filter(d=>used.has(d.name)&&!cited.has(d.name)).map(d=>d.name);
  const rows=["Source coverage: "+docs.length+" files considered, "+used.size+" supplied as excerpts, "+cited.size+" cited in the reply."];
  if(uncited.length)rows.push("Supplied without a citation: "+uncited.join(", ")+".");
  if(omitted.length)rows.push("Outside this reply’s excerpt budget: "+omitted.join(", ")+".");
  if(empty.length)rows.push("No readable passage: "+empty.join(", ")+".");
  return rows.join("\n");
}
export async function fitSourceBudget(prepare,refs,broad){
  let limit=280;
  for(;;){
    try{return await prepare();}
    catch(error){
      if(!broad||error.code!=="context"||!refs.length)throw error;
      if(limit>=140 && refs.some(r=>r.text.length>limit)){
        for(const [i,r] of refs.entries())if(r.text.length>limit)refs[i]={...r,rawText:r.rawText||r.text,text:r.text.slice(0,limit).replace(/\s+\S*$/u,"")+"…"};
        limit-=140;
      }else if(refs.length>1)refs.pop();
      else throw error;
    }
  }
}
