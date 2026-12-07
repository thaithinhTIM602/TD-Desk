import {rememberDraft,rememberSubmission,clearDraft,clearChatDrafts,recoverDrafts} from "./pending-drafts.js";
import {initialView,registerView,routeView,visibleView} from "./conversation-views.js";
import {fromRecord,mergeChat} from "./merge-chat.js";
// Public chat IDs include the original local storage folder so older chats keep their identity.
const $ = id => document.getElementById(id);
const newID = () => crypto.randomUUID().replaceAll("-", "");

export function autosave(key, snapshot, restoreView, busy, abortTask, restoreComposer) {
  const events = new EventTarget();
  const writer = newID();
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("td-chat-history") : null;
  let mainThread = "", home = "", folders = [], thread = "", version = 0, title = "", customTitle = "", last = "";
  let ready = false, switching = false, dirty = false, writing = null, timer, resetting = "";
  let temporary=false,base=null,server=null,recovered=[],refreshNeeded=false;
  const recovery=document.createElement("details");
  recovery.className="draft-recovery";recovery.hidden=true;
  $("save-state").parentElement.after(recovery);
  function recoveryView(){
    recovery.replaceChildren();
    recovery.hidden=!recovered.length;
    if(!recovered.length)return;
    const title=document.createElement("summary");title.textContent="Other drafts from this chat ("+recovered.length+")";recovery.append(title);
    for(const alt of recovered){
      const text=document.createElement("pre");text.textContent=[alt.draft,alt.queuedFollowup].filter(Boolean).join("\n");recovery.append(text);
      if(alt.picture?.url&&/^data:image\/(?:png|jpeg|webp);base64,/i.test(alt.picture.url)){const img=document.createElement("img");img.src=alt.picture.url;img.alt=alt.picture.name||"Saved attachment";img.width=90;recovery.append(img);}
      const use=document.createElement("button");use.type="button";use.textContent="Use this draft";recovery.append(use);
      use.onclick=async()=>{
        if(busy()||switching)return;
        const view=structuredClone(collect());
        recovered=recovered.filter(r=>r!==alt);
        if(view.draft||view.queuedFollowup||view.picture)recovered.push({draft:view.draft,queuedFollowup:view.queuedFollowup,picture:view.picture});
        ready=false;try{await restoreView({...view,draft:alt.draft||"",queuedFollowup:alt.queuedFollowup||"",picture:alt.picture||null,project});}finally{ready=true;emit("active",{id:thread,title});}
        recoveryView();change();
      };
    }
  }
  let persisted = false, edited = 0, project = "", defaultProject = "";
  const emit = (type, detail) => events.dispatchEvent(new CustomEvent(type, {detail}));
  function rememberView(){
    if(temporary || !home || !thread || !visibleView())return;
    try{sessionStorage.setItem("td-last-chat:"+home,thread);}catch{}
  }
  async function updateMain(){
    mainThread=await call("main-chat");
    emit("pin",mainThread);
    return mainThread;
  }
  function publish(type, data) {
    emit(type, data);
    channel?.postMessage({type, data});
  }
  function status(text, retry = false) {
    $("save-state").textContent = text;
    $("retry-save").hidden = !retry;
  }
  async function call(path, method = "GET", body, keepalive = false) {
    const response = await fetch("/desk/lab/work/" + path, {
      method, body, keepalive, cache:"no-store", credentials:"omit",
      headers:{Authorization:"Bearer " + key, "Content-Type":"application/json"}
    });
    if (!response.ok) {
      const error = new Error((await response.text()).trim() || "Could not reach TD Desk.");
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }
  function endpoint(id, action) {
    const [owner, localID] = id.split(":");
    const params = new URLSearchParams({course:owner, id:localID,scope:"desk"});
    if (action) params.set("action", action);
    return "thread?" + params;
  }
  function list(view = "", q = "") {
    return call("history?" + new URLSearchParams({view, q}));
  }
  async function projects() { folders=await call("folders"); return folders; }
  const scope=()=>folders.find(f=>f.id===project)?.scope||home;
  function makeThread(){return scope()+":"+newID();}
  async function projectAction(action,id,name) {
    const result=await call("folders","POST",JSON.stringify({action,id,name}));
    await projects();
    publish("projects",{action,id:result.id}); return result;
  }
  function collect() {
    const data = snapshot();
    for(const t of data.turns)t.turnID ||= crypto.randomUUID();
    data.recovered=recovered;
    data.title = customTitle || String(data.turns[0]?.question || data.draft || "Untitled chat").trim().slice(0,95) || "Untitled chat";
    return data;
  }
  async function activate(chat) {
    clearTimeout(timer);
    ready = false;
    emit("switching", true);
    dirty = false;
    project = chat ? chat.project || "" : defaultProject;
    thread = chat?.id || makeThread();
    version = chat?.version || 0;
    persisted = !!chat && (chat.id!==mainThread || !!chat.updated || chat.version>0);
    title = chat?.title || "New side chat";
    customTitle = chat?.named ? title : "";
    recovered=chat?.recovered||[];refreshNeeded=false;
    try {await restoreView(chat?{...chat,turns:fromRecord(chat).turns}:null);}
    finally {emit("switching",switching);}
    recoveryView();
    last = JSON.stringify(collect());
    base=JSON.parse(last);server=base;
    ready = true;
    status(persisted ? "Restored from this Mac" : "Autosave on");
    emit("active", {id:thread, title});
  }
  // A second tab may be streaming or saving the chat that was just removed.
  // Stop the old turn before clearing its view. A late save also gets HTTP 410.
  function invalidate(id) {
    clearChatDrafts(home,id);
    if (id !== thread || resetting === id) return;
    resetting = id;
    ready = false;
    dirty = false;
    clearTimeout(timer);
    abortTask();
    const finish = async () => {
      if (thread !== id) { if (resetting === id) resetting = ""; return; }
      if (busy() || switching || writing) { setTimeout(finish, 40); return; }
      try{
        if(id===mainThread)await activate(await call(endpoint(await updateMain())));
        else await activate(null);
      }catch(error){status(error.message,true);}
      resetting = "";
      status("Chat removed in another window.");
    };
    setTimeout(finish, 0);
  }
  async function drain() {
    if (!ready || temporary) return;
    if (writing) return writing;
    clearTimeout(timer);
    const job = async () => {
      while (dirty && ready) {
        dirty = false;
        const local=JSON.parse(JSON.stringify(collect()));
        const data=mergeChat(base,local,server);
        const encoded = JSON.stringify(data);
        if (!persisted && !data.turns.length && !data.draft.trim() && !data.queuedFollowup && !data.picture) {
          status("Autosave on"); continue;
        }
        if (encoded === last) {clearDraft(home,thread,writer,edited,data);base=local;status("Saved on this Mac");continue;}
        const id = thread, dispatched = edited, body = JSON.stringify({...data, project, version, writer, edit:dispatched});
        try {
          const saved = await call(endpoint(id), "PUT", body, new Blob([body]).size < 60000);
          if (!ready || id !== thread) return;
          clearDraft(home,id,writer,dispatched,data);
          const renamed = title !== (saved.title || data.title);
          const first = !persisted;
          version = saved.version;
          last = encoded;base=local;server=data;
          recovered=data.recovered;recoveryView();
          if(JSON.stringify({...local,recovered})!==encoded)refreshNeeded=true;
          title = saved.title || data.title;
          if (title !== data.title) customTitle = title;
          persisted = true;
          status("Saved on this Mac");
          project = saved.project || "";
          const row = {id, title, project, updated:saved.updated, version};
          if (first || renamed) publish("saved", row);
          else emit("saved", row);
          channel?.postMessage({type:"revision",data:{id,version}});
        } catch (error) {
          if (error.status === 410) { invalidate(id); emit("removed", {id}); return; }
          if (!ready || id !== thread) return;
          if (error.status === 409) {
            let latest;
            try{latest=await call(endpoint(id));}catch(nextError){
              if(nextError.status===410||nextError.status===404){invalidate(id);emit("removed",{id});return;}
              dirty=true;status("Unsaved · "+nextError.message,true);throw nextError;
            }
            if(!ready||id!==thread)return;
            server=fromRecord(latest);version=latest.version;last=JSON.stringify(server);dirty=true;refreshNeeded=true;
            continue;
          }
          dirty = true;
          status("Unsaved · " + error.message, true);
          throw error;
        }
      }
    };
    writing = job();
    try { await writing; } finally { writing = null; }
    if(refreshNeeded&&!busy()&&!switching&&ready&&!dirty&&JSON.stringify(collect())===JSON.stringify({...base,recovered})){
      refreshNeeded=false;
      await activate({...server,id:thread,project,version,named:!!customTitle,title});
    }
  }
  function change(delay = 0, typed = false) {
    if (!ready || temporary) return;
    edited = Math.max(edited + 1, Date.now() * 1000);
    if(typed){
      const draft=$("prompt").value;
      rememberDraft(home,thread,writer,{draft,before:base?.draft||"",turnCount:base?.turns.length||0,project,edit:edited});
    }else if(!$("prompt").value){clearDraft(home,thread,writer,edited);}
    dirty = true; status("Saving…");
    clearTimeout(timer);
    if (delay) timer = setTimeout(() => drain().catch(() => {}), delay);
    else drain().catch(() => {});
  }
  async function navigate(work) {
    if (switching || !ready) throw Error("The chat is still opening.");
    if (busy()) throw Error("Finish or stop the current task first.");
    switching = true; emit("switching", true);
    try {
      dirty = true; await drain();
      await work();
    } finally { switching = false; emit("switching", false); }
  }
  async function open(which) {
    if(await routeView(which,defaultProject))return;
    return openHere(which,defaultProject);
  }
  function openHere(which,projectForNew) {
    defaultProject=projectForNew||"";
    return navigate(async () => {
      if (which === thread) return;
      temporary=false;await activate(which ? await call(endpoint(which)) : null);
    });
  }
  async function manage(action, id, name) {
    async function update() {
      const method = action === "delete" || action === "purge" ? "DELETE" : "POST";
      await call(endpoint(id, action), method, action === "rename" ? JSON.stringify({title:name}) : action === "move" ? JSON.stringify({project:name}) : undefined);
      if (action === "delete" || action === "purge") clearChatDrafts(home,id);
      const wasMain = id===mainThread && action==="delete";
      if (wasMain)await updateMain();
      if (action === "delete" && id === thread) await activate(wasMain?await call(endpoint(mainThread)):null);
      if (action === "move" && id === thread) {project=name; emit("scope",scope());}
      if (action === "rename" && id === thread) { title = name; customTitle = name; }
      publish(action === "delete" || action === "purge" ? "removed" : "changed", {id, action, title:name});
    }
    if (id === thread) await navigate(update);
    else await update();
  }
  if (channel) channel.onmessage = ({data}) => {
    if (!data) return;
    const item = data.data;
    if(data.type==="revision"){
      if(item.id===thread&&item.version>version)refreshOpenChat();
      return;
    }
    if (data.type === "removed"){
      if(item.id===mainThread && item.id!==thread)updateMain().catch(()=>{});
      invalidate(item.id);
    }
    if (data.type === "changed" && item.action === "move" && item.id === thread) {project=item.title||"";emit("scope",scope());}
    if (data.type === "changed" && item.action === "rename" && item.id === thread) {
      title = item.title; customTitle = title;
    }
    emit(data.type, item);
  };
  async function init() {
    let session = await call("home");
    home=session.course;folders=session.folders;
    if(await recoverDrafts(home,call,endpoint))session=await call("home");
    let initial = null;
    mainThread=session.mainChat;
    let recalled="";
    try{recalled=sessionStorage.getItem("td-last-chat:"+home)||"";}catch{}
    const recent=session.threads.find(row=>row.id===recalled && !folders.find(f=>f.id===row.project)?.archived);
    if(initialView)defaultProject=initialView.project||"";
    const first=initialView?initialView.id:recent?.id||mainThread;
    if (first) {
      try { initial = await call(endpoint(first)); }
      catch(error) {
        if (![404,410].includes(error.status)) throw error;
        if(!initialView)initial=await call(endpoint(await updateMain()));
      }
    }
    await activate(initial);
    emit("loaded", session.threads);
    return session;
  }
  async function refreshOpenChat(){
    if(!persisted||temporary||!ready||busy()||dirty||switching||writing)return;
    const id=thread,edit=edited,v=version;
    try{
      const latest=await call(endpoint(id));
      if(id!==thread||edit!==edited||v!==version||busy()||dirty||!ready||switching||writing||latest.version<=version)return;
      const record = fromRecord(latest);
      if (latest.project === project || (!latest.project && !project)) {
        if (JSON.stringify(record.turns) === JSON.stringify(base?.turns) &&
            JSON.stringify(record.settings) === JSON.stringify(base?.settings)) {
          restoreComposer(latest);
          title = latest.title || title;
          customTitle = latest.named ? title : "";
          recovered = record.recovered;
          recoveryView();
          version = latest.version;
          last = JSON.stringify(collect());
          base = JSON.parse(last); server = base;
          status("Saved on this Mac");
          emit("active", {id:thread, title});
          return;
        }
      }
      await activate(latest);
    }catch(error){if(error.status===410)invalidate(id);}
  }
  events.addEventListener("active",rememberView);
  window.addEventListener("td-view-visible",()=>{rememberView();refreshOpenChat();});
  window.addEventListener("focus",refreshOpenChat);
  registerView(openHere,()=>ready&&!switching&&!busy()&&!temporary&&!writing);
  $("retry-save").onclick = () => change();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && ready) { dirty = true; drain().catch(() => {}); }
  });
  window.addEventListener("pagehide", () => {
    if (temporary || !ready || (!dirty && !writing)) return;
    const data = collect();
    if (!persisted && !data.draft && !data.queuedFollowup && !data.turns.length && !data.picture) return;
    const body = JSON.stringify({draft:data.draft, queuedFollowup:data.queuedFollowup||"", project, version, writer, edit:edited});
    if (new Blob([body]).size < 60000) call(endpoint(thread), "PATCH", body, true).catch(() => {});
    dirty = true; drain().catch(() => {});
  });
  window.addEventListener("focus", () => { if (dirty) drain().catch(() => {}); });
  return {protectSubmission(draft) {
      if (!ready || temporary || !draft) return;
      edited = Math.max(edited + 1, Date.now() * 1000);
      rememberSubmission(home, thread, writer, {draft, before:base?.draft||"", turnCount:base?.turns.length||0, project, edit:edited});
    },refresh:refreshOpenChat,get private(){return temporary},get folders(){return folders},
    async setPrivate(){return navigate(async()=>{temporary=true;await activate(null);status("Temporary chat · discarded when closed");});},
    async copyFrom(data){return navigate(async()=>{if(temporary)throw Error("Open a saved chat before copying a conversation.");const current=project;await activate(null);project=current;thread=makeThread();await restoreView({...data,project});customTitle=data.title||"Branch";last="";change();await drain();emit("active",{id:thread,title:customTitle});});},
    events, init, change, open, list, manage, projects, projectAction, flush:drain,
    get mainThread(){return mainThread},
    async openMain(){const id=await updateMain();return open(id);},
    get persisted(){return persisted}, get project(){return project}, set defaultProject(value){defaultProject=value},
    async read(id){if(id===thread){dirty=true;await drain();}return call(endpoint(id));},
    get course(){return scope()}, get thread(){return thread}, get title(){return title},
    get ready(){return ready}, get switching(){return switching}};
}
