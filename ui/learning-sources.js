import {bestSentence} from "./learning-core.js";
const flat=s=>String(s||"").replace(/\u00ad/gu,"").replace(/\s+/gu," ").trim();
export function highlightText(node,body,needle){
  body=String(body??"");
  node.replaceChildren();
  const text=flat(needle);
  if(!text){node.textContent=body;return false;}
  // Search a normalized copy while mapping accepted characters back to the original passage.
  const pieces=[],starts=[],ends=[];let wasSpace=false;
  for(const token of body.matchAll(/\s+|\u00ad|[\s\S]/gu)){
    const value=token[0];if(value==="\u00ad")continue;
    const chunk=/^\s/u.test(value)?" ":value;
    if(chunk===" "&&wasSpace){ends[ends.length-1]=token.index+value.length;continue;}
    pieces.push(chunk);wasSpace=chunk===" ";
    for(let j=0;j<chunk.length;j++){starts.push(token.index);ends.push(token.index+value.length);}
  }
  const at=pieces.join("").indexOf(text);
  if(at<0){node.textContent=body;return false;}
  const start=starts[at],end=ends[at+text.length-1],mark=document.createElement("mark");
  mark.textContent=body.slice(start,end);
  node.append(document.createTextNode(body.slice(0,start)),mark,document.createTextNode(body.slice(end)));return true;
}
export function pdfHighlights(page,canvas,items,needle){
 const t=flat(needle);if(!t)return;
 const v0=page.getViewport({scale:1}),vp=page.getViewport({scale:canvas.width/v0.width});
 const segments=[];let body="";
 for(const item of items){const s=flat(item.str);if(!s)continue;if(body)body+=" ";const start=body.length;body+=s;segments.push({item,start,end:body.length});}
 const at=body.indexOf(t);if(at<0)return;
 const ctx=canvas.getContext("2d");ctx.save();ctx.fillStyle="rgba(245,181,34,.34)";
 for(const {item,start,end} of segments){if(end<=at||start>=at+t.length)continue;
  const x=item.transform[4],y=item.transform[5],h=item.height||Math.hypot(item.transform[2],item.transform[3]),w=item.width;
  const r=vp.convertToViewportRectangle([x,y-h*.16,x+w,y+h*.9]);ctx.fillRect(Math.min(r[0],r[2]),Math.min(r[1],r[3]),Math.abs(r[2]-r[0]),Math.abs(r[3]-r[1]));
 }ctx.restore();
}
export function scanWords(data) {
  if(data.words?.length)return data.words;
  return (data.blocks || []).flatMap(b=>(b.paragraphs || []).flatMap(p=>(p.lines || []).flatMap(line=>line.words || [])));
}
export function uncertainWords(data,width,height){
 const words=scanWords(data),results=[];
 for(const [index,w] of words.entries()){
  const raw=String(w.text || "").trim();
  const token=raw.replace(/^[([{“‘"']+|[)\]}.,;:!?“”‘’"']+$/gu,"");
  if(!token)continue;
  const number=/\d/u.test(token), confidence=Number(w.confidence);
  const neighbor=[words[index-1]?.text||"",raw,words[index+1]?.text||""].join(" ");
  const split=/\d[.,]\s+\d|\d\s+[.,]\s*\d|\d\s+[.,]\d/u.test(neighbor);
  const code=/^\p{Lu}{2,5}(?:\d{1,4})?$/u.test(token);
  const author=/^\([\p{L}’'-]{2,}$/u.test(raw) && /^\d{1,4}[)\],.]/u.test(words[index+1]?.text || "");
  if(number ? !(confidence<82 || split || /\d[.,]{2,}\d|\d[OoIl]\d|^[OoIl][.,]\d/u.test(token)) : !((code||author) && confidence<85))continue;
  const b=w.bbox;
  const box=b && width>0 && height>0 ? [b.x0/width,b.y0/height,b.x1/width,b.y1/height].map(v=>Math.max(0,Math.min(1,v))) : [];
  results.push({token:token.slice(0,64),kind:code||author?"word":"figure",confidence:Number.isFinite(confidence)?Math.round(confidence):0,box});
  if(results.length===50)break;
 }
 return results;
}
const accentedVowel=/[ăâêôơưđạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/iu;
const accents=s=>String(s).toLowerCase().replace(/đ/gu,"d").normalize("NFD").replace(/\p{M}/gu,"");
const bareWord=s=>s.replace(/^[([{“‘"']+|[)\]}.,;:!?“”‘"']+$/gu,"");
export function smallVietnameseText(data){
 const words=scanWords(data);
 const accented=words.filter(w=>accentedVowel.test(w.text||""));
 const heights=words.filter(w=>/\p{L}/u.test(w.text||"") && w.bbox).map(w=>w.bbox.y1-w.bbox.y0).sort((a,b)=>a-b);
 return accented.length>=2 && accented.length*6>=words.length && heights.length>0 && heights[Math.floor(heights.length/2)]<21;
}
// Compare the recognitions word by word. High-confidence figures and existing
// accents stay fixed. A clearly Vietnamese line may gain a missing accent when
// the larger rendering independently recognizes the same base word.
export function improvedScan(first,second,vietnamese=false){
 const a=scanWords(first),b=scanWords(second);
 if(!a.length || a.length!==b.length)return false;
 let gain=false;
 for(let i=0;i<a.length;i++){
  const c1=Number(a[i].confidence),c2=Number(b[i].confidence);
  if(!Number.isFinite(c1)||!Number.isFinite(c2))return false;
  const u=String(a[i].text||""),v=String(b[i].text||"");
  if(u===v){if(c1<82 && c2>=88)gain=true;continue;}
  const x=bareWord(u),y=bareWord(v);
  if(x===y && /^[\p{L}\p{M}]+$/u.test(x))continue;
  if(vietnamese && c2>=90 && /^[A-Za-z]+$/u.test(x) && /[^\x00-\x7F]/u.test(y) && accents(y)===x.toLowerCase()){
   gain=true;continue;
  }
  if(c1>=85 || c2<88 || c2-c1<8)return false;
  gain=true;
 }
 return gain;
}
// A scanned book can put two printed pages in one landscape PDF page.
// Look for a persistent empty gutter in paired prose lines. Keep tables
// and sparse slides in their original row order.
export function bookColumns(data,width,height){
 if(width<height*1.12 || !height)return null;
 const lines=(data.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>p.lines||[]));
 const usable=lines.map(l=>(l.words||[]).filter(w=>w.bbox&&/[\p{L}\p{N}]/u.test(w.text)));
 let best=null;
 for(let pct=43;pct<=57;pct++){
  const cut=width*pct/100;let paired=0,clear=0,completeLeft=0,completeRight=0,numbers=0,count=0;
  for(const row of usable){
   const left=[],right=[];
   for(const w of row)((w.bbox.x0+w.bbox.x1)/2<cut?left:right).push(w);
   if(left.filter(w=>/\p{L}{2}/u.test(w.text)).length<3 || right.filter(w=>/\p{L}{2}/u.test(w.text)).length<3)continue;
   paired++;count+=row.length;numbers+=row.filter(w=>/\d/u.test(w.text)).length;
   const end=Math.max(...left.map(w=>w.bbox.x1)),start=Math.min(...right.map(w=>w.bbox.x0));
   if(end>=cut || start<=cut || start-end<width*.025)continue;
   clear++;
   const sentenceEnd=w=>/[.!?][”"’')]*$/u.test(w.text);
   if(left.some(sentenceEnd))completeLeft++;
   if(right.some(sentenceEnd))completeRight++;
  }
  if(clear<8 || clear<paired*.84 || !completeLeft || !completeRight || numbers>count*.12)continue;
  if(!best || clear>best.clear || clear===best.clear && Math.abs(pct-50)<Math.abs(best.pct-50))best={clear,cut,pct};
 }
 if(!best)return null;
 const sides=[[],[]];
 for(const l of lines){
  const parts=[[],[]];
  for(const w of l.words||[]){
   if(!w.bbox || !w.text)continue;
   parts[(w.bbox.x0+w.bbox.x1)/2<best.cut?0:1].push(w);
  }
  parts.forEach((part,i)=>{
   if(part.length){
    part.sort((a,b)=>a.bbox.x0-b.bbox.x0);
    const ys=part.map(w=>(w.bbox.y0+w.bbox.y1)/2).sort((a,b)=>a-b);
    sides[i].push({y:ys[Math.floor(ys.length/2)],words:part});
   }
  });
 }
 for(const side of sides)side.sort((a,b)=>a.y-b.y);
 return sides.map(side=>side.map(line=>line.words.map(w=>w.text).join(" ")).join("\n")).join("\n\n");
}

export function remap(ref,docs){
 const d=docs.find(x=>x.name===ref.name);if(!d||!d.blob||ref.public)return null;
 if(d.blob===ref.blob)return ref;
 if(ref.region||ref.regionImage)return null;
 const needle=flat(ref.quote||ref.text);if(!needle)return null;
 const matches=d.chunks.filter(c=>flat(c.text).includes(needle));
 if(matches.length!==1)return null;
 const c=matches[0];return {...ref,blob:d.blob,page:c.page,section:c.section,anchor:c.anchor,risks:c.risks||[],text:ref.text,remapped:true};
}
export function quoteFor(ref,query){
 if(ref.anchor?.includes("!")){
  const cell=String(query).match(/\b([A-Z]{1,3}\d{1,6})\b/i)?.[1]?.toUpperCase();
  if(cell){const m=ref.text.match(new RegExp("(?:^|\\s)("+cell+"(?: \\([^)]*\\))? = .*?)(?=\\s+[A-Z]{1,3}\\d+(?: \\(| =)|$)"));if(m)return m[1];}
 }
 return bestSentence(ref.text,query).slice(0,580);
}
export function riskIsWord(w){
 // The existing native notebook saves token, confidence and box. Infer the
 // type again after a restart, including an alphanumeric flight identifier.
 return w.kind==="word" || w.kind!=="figure" && /^[\p{L}\p{M}][\p{L}\p{M}\p{N}’'-]*$/u.test(w.token);
}
export function riskKey(r,w){return [r.blob,r.page||r.anchor||"",w.token,w.box?.join(",")||""].join("|");}
export function guardScans(refs,confirmed){
 return refs.map(r=>{let risks=r.risks||[];let text=r.rawText||r.text;
  if(!r.scanKnown&&/OCR/i.test(r.anchor||"")&&!risks.length){
    risks=[...new Set(text.match(/[+-]?\d+(?:[,.]\d+)*(?:%)?/g)||[])].map(token=>({token,confidence:0,box:[]}));
  }
  const tokens=[...new Set(risks.map(w=>w.token))];
  for(const token of tokens){const entries=risks.filter(w=>w.token===token).map(w=>confirmed?.[riskKey(r,w)]);const value=entries.length&&entries.every(v=>v!==undefined&&v===entries[0])?entries[0]:undefined;const pattern=token.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
   text=text.replace(new RegExp("(?<![\\p{L}\\p{N}])"+pattern+"(?![\\p{L}\\p{N}])","gu"),()=>value??(risks.some(w=>w.token===token && riskIsWord(w))?"[uncertain scan word withheld]":"[uncertain scan figure withheld]"));}
  return {...r,text,...(risks.length?{rawText:r.rawText||r.text}:{}),risks};});
}
export function cropOn(canvas,box,target){
 const [x,y,X,Y]=box;const pad=.035, sx=Math.max(0,(x-pad)*canvas.width), sy=Math.max(0,(y-pad)*canvas.height);
 const w=Math.min(canvas.width-sx,Math.max(1,(X-x+2*pad)*canvas.width)),h=Math.min(canvas.height-sy,Math.max(1,(Y-y+2*pad)*canvas.height));
 target.width=Math.min(780,Math.ceil(w*2));target.height=Math.max(1,Math.round(target.width*h/w));target.getContext("2d").drawImage(canvas,sx,sy,w,h,0,0,target.width,target.height);
}
