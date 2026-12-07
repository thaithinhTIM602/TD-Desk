import {uncertainWords,improvedScan,smallVietnameseText,bookColumns} from "./learning-sources.js";
import {renderPDFPage} from "./pdf.js";

async function imageForScan(source) {
  if(!(source instanceof Blob))return {image:source,close(){}};
  if(typeof createImageBitmap==="function"){
    try{const bitmap=await createImageBitmap(source);return {image:bitmap,close:()=>bitmap.close()};}catch{}
  }
  if(typeof Image!=="function")return null;
  const url=URL.createObjectURL(source),image=new Image();
  try{
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
    return {image,close:()=>URL.revokeObjectURL(url)};
  }catch{URL.revokeObjectURL(url);return null;}
}

// Worker code, WebAssembly and both language packs are served by the app on this Mac.
export const scanRevision="ocr2";
export function localOCR(signal, language, layout="block") {
  let starting, rejectFailure,risks=[],pageMode="6";
  const failure = new Promise((_,reject) => { rejectFailure = reject; });
  failure.catch(() => {});
  const cancel = () => rejectFailure(signal.reason || new DOMException("Stopped","AbortError"));
  signal.addEventListener("abort", cancel, {once:true});
  async function recognize(source) {
    signal.throwIfAborted();
    if (!starting) {
      starting = window.Tesseract.createWorker(language==="eng" || language==="vie" ? language : ["vie","eng"], 1, {
        workerPath:"/vendor/ocr/worker.min.js", corePath:"/vendor/ocr/tesseract-core-lstm.js",
        langPath:"/vendor/ocr", workerBlobURL:false, cacheMethod:"none",
        errorHandler:error => rejectFailure(Error("Local text recognition failed. " + String(error)))
      });
    }
    const worker = await Promise.race([starting,failure]);
    signal.throwIfAborted();
    const wide=layout==="page" && source.width>=source.height*1.12;
    const desired=layout==="page" && !wide?"3":"6";
    if(desired!==pageMode){await Promise.race([worker.setParameters({tessedit_pageseg_mode:desired}),failure]);pageMode=desired;}
    const run=image=>Promise.race([worker.recognize(image,{}, {text:true,blocks:true}),failure]);
    let data=(await run(source)).data;
    const drawable=await imageForScan(source);
    let larger;
    try{
      const image=drawable?.image,width=image?.width || 0,height=image?.height || 0;
      risks=uncertainWords(data,width,height);
      const smallType=risks.some(r=>r.box.length===4 && (r.box[3]-r.box[1])*height<24);
      const vietnamese=language!=="eng" && smallVietnameseText(data);
      if((smallType || vietnamese) && width>0 && height>0 && width*height<=1200000 && Math.max(width,height)<=2000){
        larger=document.createElement("canvas");
        larger.width=Math.round(width*1.5);larger.height=Math.round(height*1.5);
        const ctx=larger.getContext("2d");
        if(ctx){
          ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="medium";ctx.drawImage(image,0,0,larger.width,larger.height);
          signal.throwIfAborted();
          const second=(await run(larger)).data;
          const secondRisks=uncertainWords(second,larger.width,larger.height);
          if((secondRisks.length<risks.length || vietnamese && secondRisks.length<=risks.length) && improvedScan(data,second,vietnamese)){data=second;risks=secondRisks;}
        }
      }
    }catch(error){if(signal.aborted)throw error;}finally{drawable?.close();if(larger)larger.width=larger.height=1;}
    signal.throwIfAborted();
    return (wide && bookColumns(data,source.width,source.height) || data.text).trim();
  }
  function close() {
    signal.removeEventListener("abort",cancel);
    if (starting) starting.then(worker => worker.terminate()).catch(()=>{});
  }
  return {recognize,close,get risks(){return risks;}};
}

export async function readScan(page, ocr, signal) {
  const canvas=document.createElement("canvas");
  try {
    await renderPDFPage(page,canvas,2500,signal);
    return await ocr.recognize(canvas);
  } finally { canvas.width=canvas.height=1; }
}
