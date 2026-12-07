// The native service replays the same result after a disconnect. A per-turn
// browser lock gives just one view responsibility for committing that result.
export function ownReply(id,waitForOwner=false){
  if(!navigator.locks)return Promise.resolve(()=>{});
  return new Promise((resolve,reject)=>{
    navigator.locks.request("td-saved-turn-"+id,{ifAvailable:!waitForOwner},lock=>{
      if(!lock){resolve(null);return;}
      return new Promise(release=>resolve(release));
    }).catch(reject);
  });
}
export const replyURL=(thread,turn)=>"/desk/lab/work/reply?"+new URLSearchParams({thread,turn});
export const resumable=t=>!!t?.resume&&!t.complete&&(t.stage==="queued"||t.stage==="writing");
export function recoveryManager(journal,ready,work){
  let flight=null,requested=false;
  const run=async()=>{
    if(flight){requested=true;return flight;}
    if(!ready()||!journal.ready||journal.switching||journal.private)return;
    flight=work().finally(()=>{
      flight=null;
      if(requested){requested=false;setTimeout(()=>run().catch(()=>{}),0);}
    });
    return flight;
  };
  journal.events.addEventListener("active",()=>setTimeout(()=>run().catch(()=>{}),0));
  window.addEventListener("td-view-visible",()=>run().catch(()=>{}));
  return run;
}
