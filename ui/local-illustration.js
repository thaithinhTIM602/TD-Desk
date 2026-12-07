const prefix="data:image/png;base64,";
const packHint="Open Download Image Model.command in the TD Desk folder, then reopen TD Desk. The optional image model is 5.21 GB and runs offline after setup.";
const imageEdits=/^(?:(?:please|now|then|also|and|can you|could you)[, ]+)*(?:add|remove|delete|replace|swap|change|recolou?r|move|put|place|rotate|keep|redraw|make (?:it|them|the)|turn (?:it|the)|zoom|crop)\b/i;
const exactWork=/\b(?:graphs?|charts?|diagrams?|timeline|equilibrium|family tree|food (?:chain|web)|data table|flowchart|supply and demand|concept map)\b|\by\s*=|\bf\(x\)\s*=/i;
const originalAppearance=/\b(?:shaped like|in the (?:shape|form) of|3[- ]?d (?:render(?:ing)?|illustration|image|picture)|photorealistic|photo[- ]?realistic|realistic|lifelike|watercolou?r|oil paint(?:ing)?|charcoal (?:sketch|drawing)|pencil (?:sketch|drawing)|(?:photograph|photo) (?:of|showing|depicting)|in the style of)\b/i;
export const imageEdit=(q,v)=>v?.layout==="illustration" && imageEdits.test(q.trim());
export const imageSetupHelp=()=>packHint;
// Bound the local readiness probe even when an older helper accepts a request and stalls.
export async function imageReadiness(request, signal, timeoutMs = 12000) {
  signal.throwIfAborted();
  const probe = new AbortController();
  const cancel = () => probe.abort(signal.reason);
  signal.addEventListener("abort", cancel, {once:true});
  const timer = setTimeout(() => probe.abort(Error("The image service did not respond. Reopen TD Desk and try again.")), timeoutMs);
  try {
    const response = await request("/desk/studio/image-ready", null, probe.signal);
    const state = await response.json();
    if (typeof state?.ready !== "boolean") throw Error("The local image service returned an unreadable status. Reopen TD Desk.");
    return state;
  } catch (error) {
    if (probe.signal.aborted) throw probe.signal.reason;
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

export function imageRoute(q,choice,drawing,prior,hasReference){
  if(exactWork.test(q) || !["auto","illustration"].includes(choice))return "";
  if(choice==="illustration"||imageEdit(q,prior))return "required";
  if(hasReference && /\b(?:draw|illustrate|paint|sketch|redraw)\b/i.test(q))return "required";
  if(originalAppearance.test(q) || drawing?.detailedScene)return "required";
  if(drawing?.instant)return "";
  if(prior && imageEdits.test(q.trim()) && drawing?.issue)return "try";
  const name=drawing?.format?.json_schema?.name;
  if(["freehand_sketch","animal_portrait","dish_illustration"].includes(name))return "try";
  return "";
}
export function validIllustration(v){
  if(v?.layout!=="illustration" || typeof v.title!=="string" || !v.title.trim() || v.title.length>180 || typeof v.summary!=="string" || v.summary.length>300 || typeof v.png!=="string" || v.png.length>2400000 || !v.png.startsWith(prefix+"iVBORw0KGgo") || !/^[A-Za-z0-9+/]+={0,2}$/.test(v.png.slice(prefix.length)))return false;
  try{
    // A truncated renderer response can still contain a valid PNG header and dimensions.
    if ((v.png.length-prefix.length)%4 !== 0 || !atob(v.png.slice(-24)).endsWith("\x00\x00\x00\x00IEND\xae\x42\x60\x82")) return false;
    const raw=atob(v.png.slice(prefix.length,prefix.length+36));
    const buf=Uint8Array.from(raw,c=>c.charCodeAt(0)), data=new DataView(buf.buffer);
    const sizes={square:[512,512],landscape:[640,448],portrait:[448,640]};
    if(!Object.hasOwn(sizes,v.shape||"square"))return false;
    const [w,h]=sizes[v.shape||"square"];
    return raw.slice(12,16)==="IHDR" && data.getUint32(16)===w && data.getUint32(20)===h;
  }catch{return false;}
}
export function showIllustration(parent,v){
  const fig=document.createElement("figure"),cap=document.createElement("figcaption"),heading=document.createElement("h3"),img=document.createElement("img"),button=document.createElement("button");
  fig.className="concept-visual local-picture";fig.dataset.layout="illustration";heading.textContent=v.title;cap.append(heading);
  img.addEventListener("error",()=>{
    const message=document.createElement("p");
    message.setAttribute("role","status");
    message.textContent="This saved image could not be decoded. Generate it again to save a new copy.";
    img.replaceWith(message);button.disabled=true;
  },{once:true});
  img.src=v.png;img.alt=v.title;button.type="button";button.textContent="Save drawing";
  button.onclick=()=>{const a=document.createElement("a");a.href=v.png;a.download="TD-"+(v.title.replace(/[^\p{L}\p{N} _-]/gu,"").slice(0,70)||"illustration")+".png";a.click();};
  fig.append(cap,img,button);parent.replaceChildren(fig);
}
const readData=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error("The generated image could not be read."));reader.readAsDataURL(blob);});
function describeShape(prompt){
  const subject=prompt.replace(/^(?:(?:please|could you|can you|would you)\s+)*(?:draw|illustrate|paint|sketch|depict)\s+(?:me\s+)?/i,"");
  const parts=subject.match(/^((?:a|an|the)\s+[^,.!?]{1,70}?)\s+(?:shaped like|in the (?:shape|form) of)\s+((?:a|an|the)\s+[^,.!?]{1,65}?)(?=\s*(?:[,;.!?]|$)|\s+(?:with|against|on|beside|under|whose)\b)/i);
  if(!parts || /\b(?:on|beside|under|holding|wearing|with|and)\b/i.test(parts[1]))return prompt;
  const form=parts[2], lead=form[0].toUpperCase()+form.slice(1);
  const description=`${lead}, sculpted as ${parts[1]}. The whole object has the silhouette and features of ${form}. ${subject}`;
  return Array.from(description).length<=2000?description:prompt;
}
async function refPNG(url){
  const image=new Image();image.src=url;await image.decode();
  const scale=Math.min(1,1024/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(scale*image.naturalWidth));canvas.height=Math.max(1,Math.round(scale*image.naturalHeight));
  const ctx=canvas.getContext("2d");ctx.fillStyle="#faf7ee";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL("image/png").slice(prefix.length);
}
const imagePhases = new Map([
  ["queued", "Waiting for the local image engine…"],
  ["unloading", "Freeing the chat model before drawing…"],
  ["rendering", "Rendering the image on this Mac…"]
]);

async function renderImage(request, body, signal, onPhase) {
  signal.throwIfAborted();
  if (!onPhase) return request("/desk/studio/image", body, signal);
  const job = crypto.randomUUID();
  const probe = new AbortController();
  const stop = () => probe.abort();
  signal.addEventListener("abort", stop, {once:true});
  let timer, last;
  async function poll() {
    try {
      const response = await request("/desk/studio/image-progress?id=" + job, null, probe.signal);
      const status = await response.json();
      const message = imagePhases.get(status.phase);
      if (!probe.signal.aborted && message && message !== last) {
        last = message;
        onPhase(message);
      }
    } catch { /* The render request carries authoritative errors. */ }
    if (!probe.signal.aborted) timer = setTimeout(poll, 1250);
  }
  timer = setTimeout(poll, 350);
  try {
    return await request("/desk/studio/image", {...body, job}, signal);
  } finally {
    clearTimeout(timer);
    stop();
    signal.removeEventListener("abort", stop);
  }
}

async function boundedImageBlob(response, maxBytes, signal) {
  const error = () => Error("The generated image exceeds the saved image size limit.");
  if (!response.body?.getReader) {
    const blob = await response.blob();
    signal.throwIfAborted();
    if (blob.size > maxBytes) throw error();
    return blob;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw error();
      chunks.push(value);
    }
    return new Blob(chunks, {type:"image/png"});
  } catch (e) {
    await reader.cancel().catch(()=>{});
    throw e;
  } finally {
    reader.releaseLock();
  }
}

export async function localPicture(request,question,prior,attached,render,signal,onPhase){
  const editing=!attached && prior && imageEdits.test(question.trim());
  let reference="";
  if(attached)reference=await refPNG(attached.url);
  else if(editing && validIllustration(prior))reference=prior.png.slice(prefix.length);
  else if(editing){
    const paper=document.createElement("div");render(paper,prior);
    const svg=paper.querySelector("svg");
    if(svg){
      const copy=svg.cloneNode(true);const box=svg.viewBox.baseVal;
      copy.setAttribute("width",box.width||684);copy.setAttribute("height",box.height||306);
      const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml"}));
      try{reference=await refPNG(url);}finally{URL.revokeObjectURL(url);}
    }
  }
  if(editing && !reference)throw Error("The earlier visual could not be opened as an image for this edit. Save the drawing and attach it in a new turn.");
  const prompt=question.trim();
  if([...prompt].length>2000)throw Error("Local image accepts up to 2,000 characters. Shorten the drawing instruction and send it again.");
  const shape=/\b(?:landscape format|wide image|wide composition)\b/i.test(prompt)?"landscape":/\b(?:portrait format|tall image)\b/i.test(prompt)?"portrait":(editing && validIllustration(prior)?prior.shape||"square":"square");
  const response=await renderImage(request,{prompt:reference?prompt:describeShape(prompt),reference,shape},signal,onPhase);
  const maxBytes=3*Math.floor((2400000-prefix.length)/4);
  const mime=(response.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
  const oversized=Number(response.headers.get("Content-Length"))>maxBytes;
  if(mime!=="image/png" || oversized){
    response.body?.cancel().catch(()=>{});
    throw Error(oversized?"The generated image exceeds the saved image size limit.":"The renderer did not return a PNG image.");
  }
  const blob=await boundedImageBlob(response,maxBytes,signal);
  signal.throwIfAborted();
  const png=await readData(blob);
  signal.throwIfAborted();
  const subject=prompt.replace(/^(?:(?:please|can you|could you)\s+)*(?:draw|sketch|paint|illustrate|depict)\s+(?:me\s+)?(?:an?\s+|the\s+)?/i,"").replace(/[.!?]+$/,"");
  const title=editing?"Edited illustration":(subject||"Illustration").slice(0,177).replace(/^./,c=>c.toUpperCase());
  const result={layout:"illustration",title,summary:editing?prompt.slice(0,300):"",shape,png};
  if(!validIllustration(result))throw Error("The local image engine returned an unreadable picture. Try again.");
  return result;
}
