// Hold unsent text until the local service acknowledges it. Each tab owns its own entry.
const prefix = home => "td-desk:unsaved:" + home + ":";
const key = (home, thread, writer) => prefix(home) + thread + "/" + writer;
export function rememberDraft(home, thread, writer, entry) {
  if (!home || !thread) return;
  const k=key(home,thread,writer);
  try {
    if(entry?.draft) localStorage.setItem(k, JSON.stringify(entry));
    else localStorage.removeItem(k);
  } catch { /* Normal autosave still runs when browser storage is full or disabled. */ }
}
const sentByThisTab = new Set();
const includesQuestion = (record, entry) =>
  (record?.turns || []).slice(entry.turnCount).some(turn => turn.question === entry.draft.trim());
export function rememberSubmission(home, thread, writer, entry) {
  if (!home || !thread || !entry.draft) return;
  const name = key(home, thread, writer) + "/sent-" + entry.edit;
  try {
    localStorage.setItem(name, JSON.stringify(entry));
    sentByThisTab.add(name);
  } catch {}
}
export function clearDraft(home, thread, writer, through, record) {
  try {
    const k=key(home,thread,writer), entry=JSON.parse(localStorage.getItem(k));
    if(entry && entry.edit<=through)localStorage.removeItem(k);
    if (record) for (const sent of sentByThisTab) {
      if (!sent.startsWith(k + "/")) continue;
      const original = JSON.parse(localStorage.getItem(sent));
      if (!original || original.edit <= through &&
          (original.draft === record.draft || includesQuestion(record, original))) {
        localStorage.removeItem(sent);
        sentByThisTab.delete(sent);
      }
    }
  } catch {}
}
export function clearChatDrafts(home, thread) {
  try {
    const start=prefix(home)+thread+"/";
    for(const k of Object.keys(localStorage))if(k.startsWith(start))localStorage.removeItem(k);
  } catch {}
}
export async function recoverDrafts(home, call, endpoint) {
  const start=prefix(home);
  let keys;
  try { keys=Object.keys(localStorage).filter(k=>k.startsWith(start)); } catch { return false; }
  // Put an actively edited draft in the main composer before recovering older submissions.
  keys.sort((a,b) => Number(a.includes("/sent-")) - Number(b.includes("/sent-")));
  const recoveryWriter = crypto.randomUUID().replaceAll("-", "");
  let restored=false;
  for(const k of keys){
    let raw;try {raw=localStorage.getItem(k);}catch{continue;}
    if(!raw)continue;
    const [thread,writer,submission]=k.slice(start.length).split("/");
    if(!/^[a-f0-9]{32}:[a-f0-9]{32}$/.test(thread)||!/^[a-f0-9]{32}$/.test(writer))continue;
    const done=()=>{if(localStorage.getItem(k)===raw)localStorage.removeItem(k);};
    try{
      const entry=JSON.parse(raw);
      if(typeof entry.draft!=="string" || !entry.draft || !Number.isSafeInteger(entry.edit)){done();continue;}
      const path=endpoint(thread);
      for(let attempt=0;attempt<3;attempt++){
        let saved;
        try{saved=await call(path);}catch(e){if(e.status===410){done();break;}if(e.status!==404)throw e;}
        if(saved?.draft===entry.draft || !submission&&saved?.writer===writer&&saved.edit>=entry.edit ||
            includesQuestion(saved, entry) ||
            (saved?.recovered||[]).some(d=>d.draft===entry.draft)){done();break;}
        const data=saved?{...saved}:{title:entry.draft.trim().slice(0,95)||"Untitled chat",project:entry.project,version:0,turns:[]};
        if(saved && ((saved.draft||"")!==(entry.before||"") || (saved.turns?.length||0)!==entry.turnCount)){
          data.recovered=[...(saved.recovered||[]),{draft:entry.draft,queuedFollowup:"",picture:null}];
        }else data.draft=entry.draft;
        try {
          await call(path,"PUT",JSON.stringify({...data,writer:recoveryWriter,edit:Math.max(entry.edit,(saved?.edit||0)+1)}));
          restored=true;done();break;
        }catch(e){if(e.status===410){done();break;}if(e.status!==409)throw e;}
      }
    }catch{ /* Keep the local entry if the service or disk is still unavailable. */ }
  }
  return restored;
}
