export async function openPDF(file, signal) {
  const pdfjs=await import("/vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc="/vendor/pdf.worker.min.mjs";
  signal.throwIfAborted();
  const task=pdfjs.getDocument({
    data:new Uint8Array(await file.arrayBuffer()),cMapUrl:"/vendor/cmaps/",cMapPacked:true,
    standardFontDataUrl:"/vendor/standard_fonts/",wasmUrl:"/vendor/pdf-wasm/",
    disableFontFace:true,isEvalSupported:false,useSystemFonts:false,useWasm:true
  });
  let rejectIssue;
  const issue=new Promise((_,reject)=>{rejectIssue=reject;});
  task.onPassword=()=>rejectIssue(Error("This PDF is password-protected. Add an unlocked copy."));
  const abort=()=>rejectIssue(signal.reason || new DOMException("Stopped","AbortError"));
  signal.addEventListener("abort",abort,{once:true});
  try {
    if(signal.aborted) abort();
    const pdf=await Promise.race([task.promise,issue]);
    return {pdf,ops:pdfjs.OPS,close:()=>task.destroy()};
  } catch(error) { await task.destroy();throw error; }
  finally {signal.removeEventListener("abort",abort);}
}
export async function renderPDFPage(page, canvas, longest, signal) {
  signal.throwIfAborted();
  const original=page.getViewport({scale:1});
  const scale=Math.min(3,longest/Math.max(original.width,original.height));
  const view=page.getViewport({scale});
  canvas.width=Math.max(1,Math.ceil(view.width));canvas.height=Math.max(1,Math.ceil(view.height));
  const render=page.render({canvasContext:canvas.getContext("2d"),canvas,viewport:view,background:"#ffffff"});
  const stop=()=>render.cancel();
  signal.addEventListener("abort",stop,{once:true});
  try {await render.promise;signal.throwIfAborted();}
  finally {signal.removeEventListener("abort",stop);}
}
function choosePage(name, count, signal) {
  if(count===1)return Promise.resolve(1);
  const dialog=document.getElementById("page-picker"),input=document.getElementById("page-number");
  document.getElementById("page-caption").textContent=name+" · "+count+" pages";
  input.value="1";input.max=String(count);dialog.returnValue="";
  return new Promise((resolve,reject)=>{
    const close=()=>{
      signal.removeEventListener("abort",abort);
      if(dialog.returnValue==="attach")resolve(input.valueAsNumber);
      else reject(new DOMException("Page selection canceled.","AbortError"));
    };
    const abort=()=>dialog.close("cancel");
    dialog.addEventListener("close",close,{once:true});
    signal.addEventListener("abort",abort,{once:true});
    dialog.showModal();input.focus();input.select();
    if(signal.aborted)abort();
  });
}
export async function pdfPicture(file, signal) {
  const {pdf,close}=await openPDF(file,signal);
  try {
    const n=await choosePage(file.name,pdf.numPages,signal);
    const page=await pdf.getPage(n),canvas=document.createElement("canvas");
    try {
      await renderPDFPage(page,canvas,1750,signal);
      return {name:file.name+" · PDF p. "+n,url:canvas.toDataURL("image/jpeg",.94)};
    } finally {canvas.width=canvas.height=1;page.cleanup();}
  } finally {await close();}
}
