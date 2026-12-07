// The two chat views and saved replies consume the same local completion protocol.
function visible(content) {
  if(typeof content==="string")return content;
  if(!Array.isArray(content))return "";
  return content.filter(p=>p && ["text","output_text"].includes(p.type) && typeof p.text==="string").map(p=>p.text).join("");
}
// Loading a model or waiting for another local reply can take longer than
// producing the next token after processing has begun.
export const replyStartupMs=6*60*1000, replyIdleMs=3*60*1000;
export async function streamAnswer(response,onChunk,onActivity,options={}) {
  const {idleMs=replyIdleMs,startupMs=options.idleMs==null?replyStartupMs:idleMs,frameLimit=1024*1024}=options;
  if(!response.body)throw Error("The local engine sent no response body.");
  const reader=response.body.getReader(), decoder=new TextDecoder();
  const jsonMode=/\bapplication\/(?:[\w.+-]+\+)?json\b/i.test(response.headers?.get?.("content-type")||"");
  let pending="",data=[],size=0,reason="",end=false,timer,expired=false,swallowLF=false,closed=false;
  function reset(duration=idleMs){
    clearTimeout(timer);
    if(duration>0)timer=setTimeout(()=>{expired=true;reader.cancel().catch(()=>{});},duration);
  }
  let promptTotal=0, promptProcessed=-1;
  function payload(value){
    if(value?.error)throw Error(typeof value.error==="string"?value.error:value.error.message||"The local engine reported an error.");
    const progress=value?.prompt_progress;
    if(progress && Number.isSafeInteger(progress.total) && progress.total>0 &&
       Number.isSafeInteger(progress.processed) && progress.processed>=0 && progress.processed<=progress.total &&
       (!promptTotal || promptTotal===progress.total) && progress.processed>promptProcessed){
      promptTotal=progress.total;
      promptProcessed=progress.processed;
      reset();
      onActivity?.({phase:"prompt",processed:promptProcessed,total:promptTotal});
    }
    if(value?.choices!=null && !Array.isArray(value.choices))throw Error("The local engine sent unreadable choices.");
    const choice=value?.choices?.find(c=>c && (c.index==null||c.index===0));
    if(!choice){
      if(jsonMode)throw Error("The local engine returned no matching reply choice.");
      return;
    }
    const delta=choice.delta||choice.message||{};
    const display=visible(delta.content);
    if(display)onChunk(display);
    if(choice.finish_reason){
      reason=choice.finish_reason;
      end=true; // Choice 0 is complete even if the connection stays open for usage or [DONE].
    }
    // Genuine hidden model tokens show liveness without displaying private reasoning.
    if(display||choice.finish_reason||delta.reasoning_content||delta.reasoning){
      reset();onActivity?.({phase:display||choice.finish_reason?"answer":"reasoning"});
    }
  }
  function dispatch(){
    if(!data.length)return;
    const fields=data;const raw=fields.join("\n").trim();data=[];size=0;
    if(!raw)return;
    if(raw==="[DONE]"){end=true;return;}
    let event;
    try{event=JSON.parse(raw);}catch{
      // Older emitters may separate complete events with only one newline.
      // Validate the legacy sequence before emitting any of its text.
      const pieces=[];let sawDone=false;
      try{
        if(fields.length<2)throw Error();
        for(const field of fields){
          if(field.trim()==="[DONE]"){sawDone=true;break;}
          if(field.trim())pieces.push(JSON.parse(field));
        }
      }catch{throw Error("The local engine sent an unreadable reply. Try the prompt again.");}
      for(const piece of pieces){payload(piece);if(end)break;}
      if(sawDone)end=true;
      return;
    }
    payload(event);
  }
  function line(value){
    if(!value){dispatch();return;}
    if(value==="data"||value.startsWith("data:")){
      const field=value==="data"?"":value.slice(5).replace(/^ /,"");
      size+=field.length+1;if(size>frameLimit)throw Error("A local reply segment exceeded its size limit.");
      data.push(field);
    }
  }
  function feed(text){
    if(jsonMode){pending+=text;if(pending.length>frameLimit)throw Error("The local reply exceeded its size limit.");return;}
    if(swallowLF&&text){if(text[0]==="\n")text=text.slice(1);swallowLF=false;}
    let begin=0;
    for(let i=0;i<text.length&&!end;i++){
      if(text[i]!=="\r"&&text[i]!=="\n")continue;
      const value=pending+text.slice(begin,i);pending="";
      if(value.length>frameLimit)throw Error("A local reply segment exceeded its size limit.");
      line(value);
      if(text[i]==="\r"){if(text[i+1]==="\n")i++;else if(i===text.length-1)swallowLF=true;}
      begin=i+1;
    }
    if(!end){pending+=text.slice(begin);if(size+pending.length>frameLimit)throw Error("A local reply segment exceeded its size limit.");}
  }
  reset(startupMs);
  try{
    while(!end){
      const part=await reader.read();
      if(expired)throw Error("The local model stopped making progress. Send the prompt again to retry.");
      if(part.done){closed=true;feed(decoder.decode());if(jsonMode){payload(JSON.parse(pending));if(!reason)reason="stop";}else if(!end){line(pending);dispatch();}break;}
      feed(decoder.decode(part.value,{stream:true}));
    }
    if(!end&&!reason)throw Error("The local engine stopped before finishing.");
    return reason;
  }finally{
    clearTimeout(timer);
    if(!closed)reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

// Announce large progress changes only. Full completion of reading the input still
// precedes generating the answer, so the displayed percentage describes input alone.
export function showPromptProgress(report,answerLabel){
  let step=-1,reading=false;
  return event=>{
    if(event.phase==="prompt"){
      const next=Math.floor(10*event.processed/event.total);
      if(next===step)return;
      step=next;reading=true;
      report("Reading your prompt on this Mac · "+next*10+"%");
    }else if(reading){
      reading=false;
      report(answerLabel);
    }
  };
}
