import {previewPage} from "./store6.js";
import {readingOrder} from "./files6.js";
import {pdfHighlights,remap} from "./learning-sources.js";
import {readerTools} from "./reader-tools.js";
import {openPDF,renderPDFPage} from "./pdf.js";
import {fileBlocks} from "./notes.js";
import {localOCR,readScan} from "./ocr.js";

const $=id=>document.getElementById(id);
export const flat=s=>String(s||"").replace(/[\s\u00ad]+/gu," ").trim();
export function originalReader({load,active,cited=()=>[],refresh,timer,target,language,confirm,confirmed}){
  // Cache immutable bytes only. Source membership is checked again on each read.
  const files=new Map(), budget=24*1024*1024;
  let bytes=0, controller=null, current=null, opened=null, epoch=0, idle=0;
  let office=new WeakMap();
  function retire(entry){
    if(!entry)return;
    entry.retired=true;
    if(!entry.users)entry.handle.close().catch(()=>{});
  }
  function releaseIdle(){
    clearTimeout(idle);
    idle=setTimeout(()=>{const old=opened;opened=null;retire(old);},90000);
  }
  function reset(){
    epoch++;clearTimeout(idle);const old=opened;opened=null;retire(old);
    files.clear();bytes=0;office=new WeakMap();
  }
  window.addEventListener("pagehide",reset);
  async function acquire(file,signal){
    const started=epoch;
    let entry=opened?.file===file?opened:null;
    if(!entry){
      const handle=await openPDF(file,signal);
      entry={file,handle,users:0,retired:false};
      if(file.size<=budget && started===epoch){const old=opened;opened=entry;retire(old);}
      else entry.retired=true;
    }
    entry.users++;if(!entry.retired)releaseIdle();
    return {pdf:entry.handle.pdf,close:async()=>{
      entry.users--;if(!entry.users&&entry.retired)await entry.handle.close();else if(opened===entry)releaseIdle();
    }};
  }
  const dialog=$("original-dialog"), text=$("original-text"), image=$("original-page");
  const tools=readerTools({container:dialog,canvas:image,text,confirm,confirmed});
  function live(ref){
    const matches=d=>d.blob && d.blob===ref.blob && d.name===ref.name;
    const doc=active().find(matches) || cited().find(matches);
    if(!doc)throw Error("This original is no longer in the current project.");
    return doc;
  }
  async function fileFor(doc,signal){
    const cacheKey=doc.blob+"|"+doc.name;
    let item=files.get(cacheKey);
    if(item){files.delete(cacheKey);files.set(cacheKey,item);return item;}
    const blob=await load(doc.blob,signal);
    signal.throwIfAborted();
    const file=new File([blob],doc.name,{type:doc.type||blob.type});
    if(file.size<=budget){
      while(files.size>=5||bytes+file.size>budget){const key=files.keys().next().value;bytes-=files.get(key).size;files.delete(key);}
      files.set(cacheKey,file);bytes+=file.size;
    }
    return file;
  }
  async function read(ref,signal,canvas=null){
    const doc=live(ref), file=await fileFor(doc,signal);
    let result;
    if(/\.pdf$/i.test(file.name)){
      const h=await acquire(file,signal);
      try{
        const pageNo=ref.page||1;
        if(pageNo<1||pageNo>h.pdf.numPages)throw Error("This page is outside the original PDF.");
        const page=await h.pdf.getPage(pageNo);
        try{
          const words=await page.getTextContent();
          let body=readingOrder(words.items,page.getViewport({scale:1}).width);
          let recognized=false;
          if(!body||ref.anchor==="OCR"){
            const ocr=localOCR(signal,language?.()||"both","page");
            try{const value=await readScan(page,ocr,signal);if(value){body=value;recognized=true;if(ocr.risks.length)ref={...ref,risks:ocr.risks};}}finally{ocr.close();}
          }
          if(canvas){await previewPage(doc,pageNo,page,canvas,signal,renderPDFPage);pdfHighlights(page,canvas,words.items,ref.quote||"");}
          result={name:doc.name,blob:doc.blob,page:pageNo,total:h.pdf.numPages,anchor:recognized?"OCR":"",section:ref.section||1,text:body,original:true,ocr:recognized};
        }finally{page.cleanup();}
      }finally{await h.close();}
    }else{
      const lang=language?.()||"both";
      let data=office.get(file);
      if(!data||data.lang!==lang){
        const parsed=await fileBlocks(file,signal,()=>{},false,lang);
        data={blocks:parsed.blocks,lang};
        if(data.blocks.reduce((n,b)=>n+b.text.length,0)<=800000)office.set(file,data);
      }
      const needle=flat(ref.text);
      let block=needle&&data.blocks.find(b=>(!ref.anchor||b.anchor===ref.anchor)&&flat(b.text).includes(needle));
      block=block||data.blocks.find(b=>ref.anchor && b.anchor===ref.anchor)||data.blocks.find(b=>needle&&flat(b.text).includes(needle));
      if(!block&&(!ref.anchor||data.blocks.length===1))block=data.blocks[0];
      if(!block)throw Error("This location could not be found in the original file.");
      result={name:doc.name,blob:doc.blob,page:null,anchor:block.anchor||"",section:ref.section||1,text:block.text,original:true,ocr:doc.kind==="image"};
    }
    result.scanKnown=doc.vectorScheme===2;result.risks=[...(ref.risks||[]),...doc.chunks.filter(c=>c.page===result.page && (!result.anchor||c.anchor===result.anchor)).flatMap(c=>c.risks||[])].filter((w,i,all)=>all.findIndex(v=>v.token===w.token&&String(v.box)===String(w.box))===i);
    if(!result.scanKnown&&result.ocr&&!result.risks.length){result.risks=Array.from(new Set(result.text.match(/[+-]?\d+(?:[,.]\d+)*(?:%)?/g)||[]),token=>({token,confidence:0,box:[]}));}
    if(canvas&&doc.kind==="image"){const pic=await createImageBitmap(file);try{const scale=Math.min(1,1400/Math.max(pic.width,pic.height));canvas.width=Math.max(1,Math.round(pic.width*scale));canvas.height=Math.max(1,Math.round(pic.height*scale));canvas.getContext("2d").drawImage(pic,0,0,canvas.width,canvas.height);}finally{pic.close();}}
    signal.throwIfAborted();live(ref);
    return result;
  }
  function dismiss(){controller?.abort();current=null;if(dialog.open)dialog.close();}
  dialog.addEventListener("close",()=>{controller?.abort();current=null;tools.clear();image.width=image.height=1;text.textContent="";});
  $("original-close").onclick=dismiss;
  async function open(ref){
    controller?.abort();const run=new AbortController();controller=run;
    const clock=timer.start("page");
    current=null;text.textContent="";image.hidden=true;
    $("original-title").textContent=ref.name;$("original-location").textContent="Opening on this Mac…";
    for(const id of ["original-ask","original-prev","original-next"])$(id).disabled=true;
    if(!dialog.open)dialog.showModal();
    try{
      await refresh(run.signal);
      if(!cited().some(d=>d.name===ref.name&&d.blob===ref.blob))ref=remap(ref,active())||ref;const isPDF=/\.pdf$/i.test(ref.name), canvas=(isPDF||live(ref).kind==="image")?document.createElement("canvas"):null;
      const result=await read(ref,run.signal,canvas);
      await refresh(run.signal);live(ref);run.signal.throwIfAborted();current=result;
      if(canvas){image.width=canvas.width;image.height=canvas.height;image.getContext("2d").drawImage(canvas,0,0);image.hidden=false;}
      let body=result.text;
      // A very large plain document gets a readable window around the requested passage.
      if(!isPDF && body.length>18000){body=flat(body);const at=Math.max(0,body.indexOf(flat(ref.text)));body=body.slice(Math.max(0,at-1500),at+15000);}
      tools.show({...result,region:ref.region},canvas,body,ref.quote||ref.text);
      $("original-location").textContent=(ref.remapped?"Matching passage in the revised file · ":"")+(isPDF?"Page "+result.page+" of "+result.total:(result.anchor||"Original text"))+(result.ocr?" · OCR transcription":"");
      $("original-prev").disabled=!isPDF||result.page<=1;$("original-next").disabled=!isPDF||result.page>=result.total;
      $("original-ask").disabled=!body.trim()&&!canvas;clock.used("original");clock.visible();clock.done();
    }catch(e){if(!run.signal.aborted)$("original-location").textContent=e.message;}
  }
  $("original-prev").onclick=()=>current&&open({...current,page:current.page-1,anchor:"",text:""});
  $("original-next").onclick=()=>current&&open({...current,page:current.page+1,anchor:"",text:""});
  let highlight="";
  document.addEventListener("selectionchange",()=>{
    if(!dialog.open)return;
    const s=window.getSelection();
    if(s?.rangeCount&&!s.isCollapsed&&text.contains(s.anchorNode)&&text.contains(s.focusNode)){
      highlight=flat(s.toString()).slice(0,800);
      $("original-ask").textContent="Ask about highlighted text";
    }else if(!s?.rangeCount||!text.contains(s.anchorNode)||!text.contains(s.focusNode)||s.isCollapsed){
      if(document.activeElement!==$("original-ask")){highlight="";$("original-ask").textContent="Ask about this passage";}
    }
  });
  $("original-ask").onmousedown=e=>e.preventDefault();
  $("original-ask").onclick=()=>{
    if(!current)return;
    const ref=current;const selected=highlight&&flat(text.textContent).includes(highlight)?highlight:flat(text.textContent).slice(0,800);
    const region=tools.region,regionImage=tools.image;
    if(!selected&&!region)return;
    dismiss();target({kind:"source",label:ref.name+(ref.page?" · p. "+ref.page:ref.anchor?" · "+ref.anchor:""),text:selected,ref:{...ref,text:selected,total:undefined,...(region?{region,regionImage}:{})}});
  };
  return {read,open,dismiss,reset};
}
