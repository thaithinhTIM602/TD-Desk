// Offsets refer to the original string so a targeted edit keeps all other text verbatim.
const ordinalWords={first:1,opening:1,second:2,third:3,fourth:4,fifth:5,last:-1,final:-1,closing:-1,penultimate:-2,"next-to-last":-2};
const ordinal="(?:first|opening|second|third|fourth|fifth|last|final|closing|penultimate|next-to-last|\\d+(?:st|nd|rd|th)?)";
const scopePattern=new RegExp("^(?:please |now |can you |could you |would you |help me )*(?:rewrite|revise|rephrase|reword|edit|tighten|shorten|simplify|polish|make)\\s+(?:just |only )?(?:(?:the|my|this|that) )?(?:(?<order>"+ordinal+") (?<unit>paragraph|sentence|bullet)(?: point)?|(?<numbered>paragraph|sentence|bullet)(?: point)?\\s*#?\\s*(?<index>\\d+)|(?<subject>subject line))\\b","i");
const sentenceSegmenter=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"sentence"}):null;
const graphemes=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
const spacedWords=/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:(?:['’‐‑-]|(?<=\d)[.,](?=\d))[\p{L}\p{M}\p{N}]+)*/gu;
export function countWords(text){
  if(/[\p{Script=Han}\p{Script=Thai}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) && typeof Intl.Segmenter==="function")
    return [...new Intl.Segmenter(undefined,{granularity:"word"}).segment(text)].filter(part=>part.isWordLike).length;
  return (text.match(spacedWords)||[]).length;
}
function offsets(text,re,group=0){
  return Array.from(text.matchAll(re),match=>{
    const content=match[group],at=match.index+match[0].lastIndexOf(content);
    const start=at+content.length-content.trimStart().length;
    return {start,end:at+content.trimEnd().length};
  }).filter(item=>item.start<item.end);
}
function paragraphs(text){
  return offsets(text,/(?:[^\n\r][^\r\n]*)(?:\r?\n(?![ \t]*\r?\n)[^\r\n]+)*/g);
}
function prose(text){
  const ranges=[];
  const header=/^(?:#{1,6} [^\r\n]+|(?:Subject|To|From|Date|Re):[^\r\n]*|(?:Dear|Hi|Hello|To the)[^,\r\n]{0,90}[,:])[ \t]*(?:\r?\n|$)/i;
  for(const para of paragraphs(text)){
    let start=para.start,m;
    while(start<para.end && (m=header.exec(text.slice(start,para.end))))start+=m[0].length;
    if(start<para.end)ranges.push({start,end:para.end});
  }
  return ranges;
}
export function sentenceRanges(text){
  const out=[];
  for(const para of prose(text)){
    const body=text.slice(para.start,para.end);
    const parts=sentenceSegmenter?[...sentenceSegmenter.segment(body)].map(s=>({start:s.index,end:s.index+s.segment.trimEnd().length})):offsets(body,/[^.!?]+(?:[.!?]+(?=\s|$)|$)/gu);
    let previous=null;
    for(const part of parts){
      const start=para.start+part.start,end=para.start+part.end;
      if(previous && /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|e\.g|i\.e)\.$/iu.test(text.slice(previous.start,previous.end))){previous.end=end;continue;}
      previous={start,end};out.push(previous);
    }
  }
  return out;
}
export function scopedInstruction(question){
  const firstBreak=/[:：\n]/u.exec(question),instruction=(firstBreak?question.slice(0,firstBreak.index):question).trim();
  const match=scopePattern.exec(instruction);
  if(!match || /\b(?:and (?:the |my |then )?(?:(?:first|last|second|third|fourth) (?:sentence|paragraph|bullet)|add|explain|translate)|notes|readings|sources|citations|verify|fact.check)\b/i.test(instruction.slice(match[0].length)))return null;
  const {order,unit,numbered,index,subject}=match.groups;
  const key=(order||"").toLowerCase();
  const position=subject?1:ordinalWords[key]??parseInt(index||order,10);
  return {unit:subject?"subject":(unit||numbered).toLowerCase(),position,instruction,text:firstBreak?question.slice(firstBreak.index+1).trim():""};
}
export function draftRange(text,spec){
  const parts=spec.unit==="subject"?offsets(text,/^Subject:[ \t]*([^\r\n]+)/gim,1):spec.unit==="bullet"?offsets(text,/^[ \t]*(?:[-*•]|\d+[.)])\s+([^\r\n]+)/gm,1):spec.unit==="sentence"?sentenceRanges(text):prose(text);
  const n=spec.position,at=n<0?parts.length+n:n-1;
  if(!Number.isSafeInteger(at)||at<0||at>=parts.length)throw Error(spec.unit==="subject"?"I couldn’t find a Subject line in this draft.":"This draft contains "+parts.length+" "+spec.unit+(parts.length===1?"":"s")+". Choose one of those to edit.");
  return parts[at];
}
const bulletLine=/^[ \t]*(?:[-*•]|\d+[.)])[ \t]+(.+)$/u;
export function draftTool(question,prior="",selected=""){
  const sep=/[:：\n]/u.exec(question);
  const command=(sep?question.slice(0,sep.index):question).trim().toLowerCase().replace(/^(?:(?:could|can|would) you |please )+/,"").replace(/[?!.]+$/,"");
  const normalized=command.replace(/^(how many (?:words|characters|sentences|paragraphs)) (?:is|was|are|were) (?:this|that|these|those)$/,"$1");
  const what=/^(?:what(?:’s|'s| is) (?:the )?|give me (?:the )?)?(word count|character count|sentence count|paragraph count)$|^(?:count (?:the )?|how many )(words|characters|sentences|paragraphs)(?: (excluding spaces|without spaces|including spaces))?(?: (?:are (?:in |there in )?|in |of )(?:(?:this|that|my|the|last|previous|above) )*(?:draft|passage|text|reply|answer|paragraph|essay|message))?$/.exec(normalized);
  const budget=/^(?:check (?:my |the )?(\d{1,6})[- ]word limit|how many words (?:over|under|left|remaining|over or under)(?: (?:am i|are there))? (?:for|with|on|from|under|in) (?:a |my |the )?(\d{1,6})[- ]word (?:limit|cap))$/.exec(command);
  const list=/^(?:turn (?:these|the|my) (?:bullets|points|notes) into (?:a |an )?(numbered list|checklist)|number (?:these|the) (bullets)|remove (?:exact )?duplicate (paragraphs))$/.exec(command);
  if(!what&&!budget&&!list)return null;
  const text=(sep?question.slice(sep.index+1).trim():selected||prior).trim();
  if(!text)return "Paste the text you want me to work on.";
  if(budget){
    const n=countWords(text),limit=Number(budget[1]||budget[2]),gap=limit-n;
    return n+(n===1?" word. ":" words. ")+(gap===0?"Exactly at the limit.":gap>0?gap+" word"+(gap===1?"":"s")+" remaining.":(-gap)+" word"+(gap===-1?"":"s")+" over the limit.");
  }
  if(what){
    const unit=(what[1]||what[2]).split(" ")[0].replace(/s$/,"");
    const chars=what[3]&&what[3]!=="including spaces"?text.replace(/\s/gu,""):text;
    const n=unit==="word"?countWords(text):unit==="paragraph"?paragraphs(text).length:unit==="sentence"?sentenceRanges(text).length:graphemes?[...graphemes.segment(chars)].length:Array.from(chars).length;
    return n+" "+unit+(n===1?"":"s")+(what[3]?" "+what[3]:"")+".";
  }
  if(list[3]){
    const seen=new Set();
    return paragraphs(text).map(r=>text.slice(r.start,r.end)).filter(p=>{if(seen.has(p))return false;seen.add(p);return true;}).join("\n\n");
  }
  const rows=text.split(/\r?\n/).filter(l=>l.trim()).map(l=>bulletLine.exec(l)?.[1]);
  if(rows.some(item=>!item))return null;
  return rows.map((row,i)=>(list[1]==="checklist"?"- [ ] ":(i+1)+". ")+row).join("\n");
}
