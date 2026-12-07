import {indexFile,searchNotes} from "./notes.js";
const key=new URLSearchParams(location.hash.slice(1)).get("key");
history.replaceState(null,"",location.pathname);
const progress=document.getElementById("progress"), run=document.getElementById("run");
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,"0")).join("");
run.onclick=async()=>{
  run.disabled=true;
  const rows=document.getElementById("rows"); rows.replaceChildren();
  let modelError,reranks=0;
  async function api(route,body,signal){
    try {
      const response=await fetch(route,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,signal});
      if(!response.ok)throw Error(route+" returned HTTP "+response.status);
      const result=await response.json();
      if(route==="/v1/rerank"){
        const ids=new Set(result.results?.map(x=>x.index));
        if(ids.size!==body.documents.length || !result.results.every(x=>Number.isInteger(x.index)&&x.index>=0&&x.index<body.documents.length&&Number.isFinite(x.relevance_score)))throw Error("Invalid passage scores");
        reranks++;
      }
      return result;
    } catch(err){modelError=err;throw err;}
  }
  try {
    const files=Array.from(document.getElementById("pdfs").files);
    if(files.length!==3)throw Error("Select the three course handouts together.");
    const labels=await (await fetch("./retrieval-questions.json")).json();
    const docs=[], hashes=new Map(),signal=new AbortController().signal;
    for(const file of files){
      const doc=await indexFile(file,api,signal,msg=>{progress.textContent=msg;});
      if(modelError || doc.keywordFallback)throw modelError || Error("The embedding model was unavailable.");
      docs.push(doc);
      for(const chunk of doc.chunks)hashes.set(chunk.text,await digest(chunk.text));
    }
    const contains=(r,q)=>r.page===q.page && hashes.get(r.text)===q.sha256;
    for(const q of labels){
      if(!docs.some(d=>d.chunks.some(c=>contains(c,q))))throw Error("The selected PDFs do not match all known passages in this benchmark.");
    }
    let hits=0;
    for(const [i,q] of labels.entries()){
      progress.textContent="Searching question "+(i+1)+" of "+labels.length;
      const refs=await searchNotes(q.question,docs,api,signal);
      if(modelError || reranks!==i+1)throw modelError || Error("The reranker was unavailable.");
      const rank=refs.findIndex(ref=>contains(ref,q))+1;
      if(rank)hits++;
      const li=document.createElement("li");
      li.textContent=q.question+"  "+q.chapter+" p. "+q.page+" · "+(rank?"rank "+rank:"miss");
      rows.append(li);
    }
    progress.textContent=hits+"/"+labels.length+" exact passages in the final five.";
  } catch(err){progress.textContent=err.message;}finally{run.disabled=false;}
};
