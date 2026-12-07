// Each active conversation keeps its own composer, selected files and running request.
function tabViews() {
  const entries=new Map([[window,{frame:null,thread:"",busy:false}]]);
  let visible=window, moving=false;
  function show(target) {
    visible=target;
    for(const [win,row] of entries)if(row.frame)row.frame.hidden=win!==target;
    document.body.classList.toggle("td-show-child",target!==window);
    target.focus();
    target.document.getElementById("prompt")?.focus({preventScroll:true});
    target.dispatchEvent(new Event("td-view-visible"));
  }
  function frameFor(id,project,recovery=false){
    const frame=document.createElement("iframe");frame.className="td-chat-view";frame.title="TD Desk conversation";
    frame.hidden=true;frame.src="/?workspace=chat";document.body.append(frame);
    const child=frame.contentWindow;
    entries.set(child,{frame,thread:id||"",busy:false,initial:{id,project,recovery}});
    return child;
  }
  let backlog=[],waiting=false;
  function advance(){
    if(waiting)return;
    while(backlog.length){
      const row=backlog.shift();
      if([...entries.values()].some(v=>v.thread===row.id))continue;
      waiting=true;frameFor(row.id,row.project,true);break;
    }
  }
  return {
    recover(rows){backlog=rows.filter(r=>r.pending).reverse();advance();},
    recovered(win){
      const entry=entries.get(win);if(!entry?.initial?.recovery)return;
      entry.initial.recovery=false;waiting=false;
      if(visible!==win&&!entry.busy){entries.delete(win);entry.frame.remove();}
      advance();
    },
    info:win=>entries.get(win),
    visible:win=>visible===win,
    openRows:()=>[...entries.values()].filter(v=>v.thread&&(v.busy||v.private)).map(v=>({id:v.thread,title:v.private?"Temporary chat":v.label||"Chat in progress",project:v.project||""})),
    register(win,open,canReuse){Object.assign(entries.get(win),{open,canReuse});},
    update(win,thread,busy,privateChat,label,project){const row=entries.get(win);if(!row)return;
      const changed=row.thread!==thread||row.busy!==busy||row.private!==privateChat||row.label!==label||row.project!==project;
      Object.assign(row,{thread,busy,private:privateChat,label,project});
      if(changed)for(const w of entries.keys())w.dispatchEvent(new Event("td-reply-states"));
    },
    async route(win,id,project) {
      if(visible!==win||moving)return true;
      if(id&&id===entries.get(win)?.thread)return false;
      const other=id&&[...entries].find(([w,v])=>w!==win&&v.thread===id);
      if(other){show(other[0]);return true;}
      if(!entries.get(win)?.busy)return false;
      moving=true;
      try {
        const spare=[...entries].find(([w,v])=>w!==win&&!v.busy&&v.canReuse?.());
        if(spare){await spare[1].open(id,project);show(spare[0]);return true;}
        const child=frameFor(id,project);
        show(child);
        return true;
      } finally {moving=false;}
    }
  };
}
const topLevel=window===window.top;
const manager=topLevel ? (window.tdConversationViews=tabViews()) : window.parent.tdConversationViews;
export const openViews=()=>manager?.openRows()||[];
export const visibleView=()=>manager?.visible(window);
export const initialView=manager?.info(window)?.initial;
export const registerView=(open,canReuse)=>manager?.register(window,open,canReuse);
export const routeView=(id,project)=>manager?.route(window,id,project);
const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("td-desk-reply-states"):null;
const sender=crypto.randomUUID(),states=new Map();
let ownThread="",ownStatus="";
function refresh(){window.dispatchEvent(new Event("td-reply-states"));}
function announce(){channel?.postMessage({sender,id:ownThread,status:ownStatus});}
if(channel){
  channel.onmessage=({data})=>{
    if(!data||data.sender===sender)return;
    if(data.query){if(ownStatus)announce();return;}
    if(data.status)states.set(data.sender,{id:data.id,status:data.status,at:Date.now()});
    else states.delete(data.sender);
    refresh();
  };
  channel.postMessage({sender,query:true});
  setInterval(()=>{if(ownStatus)announce();for(const [key,row] of states)if(Date.now()-row.at>150000){states.delete(key);refresh();}},30000);
}
export function setReplyState(thread,status,privateChat=false,label="",project=""){
  manager?.update(window,thread,Boolean(status),privateChat,label,project);
  const id=privateChat?"":thread;
  if(ownThread===id&&ownStatus===status)return;
  ownThread=id;ownStatus=status;
  if(id||!status)announce();refresh();
}
export function replyState(thread){
  if(thread===ownThread&&ownStatus)return ownStatus;
  return [...states.values()].find(r=>r.id===thread)?.status||"";
}
window.addEventListener("pagehide",()=>{ownStatus="";announce();});
export function reserveReply(signal) {
  if(!navigator.locks)return Promise.resolve(()=>{});
  return new Promise((resolve,reject)=>{
    navigator.locks.request("td-desk-model-reply",{signal},async()=>{
      signal.throwIfAborted();
      let release;
      const held=new Promise(done=>{release=done;});
      resolve(release);
      await held;
    }).catch(reject);
  });
}

export const recoverViews=rows=>{if(topLevel)manager.recover(rows);};
export const recoveredView=()=>manager?.recovered(window);
