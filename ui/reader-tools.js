import {highlightText,cropOn,riskKey,riskIsWord} from "./learning-sources.js";
export function readerTools({container,canvas,text,confirm,confirmed}){
 let source=null,original=null,region=null,selecting=false,start=null;
 const panel=document.createElement("section");panel.className="scan-tools";container.insertBefore(panel,text);
 const action=(s,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=s;b.onclick=fn;return b;};
 const coords=e=>{const r=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];};
 function refresh(){
  panel.replaceChildren();if(!source)return;
  if(original){
   canvas.getContext("2d").drawImage(original,0,0);
   panel.append(action(selecting?"Cancel selection":"Select chart region",()=>{selecting=!selecting;start=null;canvas.style.touchAction=selecting?"none":"";refresh();}));
   if(selecting)panel.append(" Drag a rectangle on the original.");
   if(region){const ctx=canvas.getContext("2d"),[x,y,X,Y]=region;ctx.save();ctx.strokeStyle="#d75914";ctx.lineWidth=3;ctx.strokeRect(x*canvas.width,y*canvas.height,(X-x)*canvas.width,(Y-y)*canvas.height);ctx.restore();
    const crop=document.createElement("canvas");crop.className="region-preview";crop.setAttribute("aria-label","Selected chart region");cropOn(original,region,crop);panel.append(crop);}
  }
  for(const w of source.risks||[]){const k=riskKey(source,w),v=confirmed(k),word=riskIsWord(w);const box=document.createElement("div");const p=document.createElement("p");p.textContent="Check scan "+(word?"word":"figure")+" “"+w.token+"”"+(v!==undefined?" · confirmed as "+v:" before using it in an answer.");box.append(p);
   if(original&&w.box?.length===4){const crop=document.createElement("canvas");cropOn(original,w.box,crop);crop.setAttribute("aria-label","Original crop of "+w.token);box.append(crop);}
   const input=document.createElement("input");input.setAttribute("aria-label","Verified "+(word?"word":"number")+" for "+w.token);input.value=v??"";input.maxLength=40;const b=action(word?"Confirm word":"Confirm figure",async()=>{const valid=word ? /^[\p{L}\p{M}][\p{L}\p{M}\p{N}’'-]{0,39}$/u : /^[€£$¥−+-]?\d+(?:[.,:/–-]\d+)*(?:%|\s?[a-z]{1,8})?$/iu;if(!valid.test(input.value.trim())){p.textContent="Enter the "+(word?"word":"figure")+" as printed in the original.";return;}b.disabled=true;try{await confirm(k,input.value.trim());refresh();}catch(e){p.textContent=e.message;b.disabled=false;}});box.append(input,b);panel.append(box);
  }
 }
 canvas.addEventListener("pointerdown",e=>{if(!selecting)return;e.preventDefault();start=coords(e);canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener("pointerup",e=>{if(!selecting||!start)return;const end=coords(e);const [x,y]=start;start=null;selecting=false;canvas.style.touchAction="";
  if(Math.abs(end[0]-x)>.01&&Math.abs(end[1]-y)>.01)region=[Math.min(x,end[0]),Math.min(y,end[1]),Math.max(x,end[0]),Math.max(y,end[1])];refresh();
 });
 return {show(ref,rendered,body,needle){source=ref;region=ref.region||null;original=rendered;selecting=false;canvas.style.touchAction="";highlightText(text,body,needle);refresh();},clear(){source=null;original=null;region=null;panel.replaceChildren();},get region(){return region;},get image(){if(!region||!original)return null;const crop=document.createElement("canvas");cropOn(original,region,crop);return crop.toDataURL("image/png");}};
}
