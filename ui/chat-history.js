import {replyState,openViews} from "./conversation-views.js";
import {mountShare} from "./share.js";
import {mountProjects} from "./chat-projects.js";
const $ = id => document.getElementById(id);
const dates = new Intl.DateTimeFormat(undefined, {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"});

export function mountChatHistory(journal, showChat) {
  const list = $("chat-list"), search = $("chat-search"), menu = $("history-menu");
  const box = $("chat-dialog"), trash = $("trash-dialog");
  let rows = [], selection, action, searchTimer, generation = 0, trashGeneration = 0, binTimer;
  let performing = false, query = "";
  const projects = mountProjects(journal,render);
  const share=mountShare(journal);
  $("main-chat").onclick=async()=>{
    try{closeMenu();search.value="";search.dispatchEvent(new Event("input"));await projects.choose("*");await journal.openMain();showChat();}
    catch(error){$("project-status").textContent=error.message;}
  };
  $("clear-main").onclick=()=>{
    const row=rows.find(r=>r.id===journal.mainThread)||{id:journal.mainThread,title:"Main chat"};
    promptAction("delete",row);
  };
  $("move-current").onclick=()=>projects.openMove({id:journal.thread,title:journal.title,project:journal.project});
  function button(label, className) {
    const element = document.createElement("button");
    element.type = "button"; element.textContent = label; element.className = className;
    return element;
  }
  function closeMenu(refocus = false) {
    menu.hidden = true;
    if (!selection) return;
    const toggle = list.querySelector('[data-options="' + selection.id + '"]');
    toggle?.setAttribute("aria-expanded", "false");
    if (refocus) toggle?.focus();
  }
  function setHeader() {
    const main = !!journal.mainThread && journal.thread===journal.mainThread;
    $("thread-title").textContent = main?"Main chat":journal.title||"New side chat";
    $("main-chat").disabled=!journal.ready || journal.switching;
    if(main)$("main-chat").setAttribute("aria-current","page");else $("main-chat").removeAttribute("aria-current");
    $("main-busy").textContent=replyState(journal.mainThread);
    $("clear-main").hidden=!(main && journal.persisted);
    $("move-current").hidden=main;
    $("thread-title").title = $("thread-title").textContent;
    $("share-current").disabled=!journal.persisted;
    $("move-current").disabled=main||!journal.persisted;
    $("move-current").title=projects.nameFor(journal.project)||"Move this chat into a project";
  }
  function render() {
    const focused = document.activeElement;
    const focusID = focused?.dataset.chat || focused?.dataset.options;
    const fragment = document.createDocumentFragment();
    const persistedIDs=new Set(rows.map(r=>r.id));
    const ephemeral=openViews().filter(r=>!persistedIDs.has(r.id)&&(!query||r.title.toLowerCase().includes(query.toLowerCase())));
    const visible = [...ephemeral,...rows].filter(projects.matches);
    for (const row of visible) {
      const group = document.createElement("div"); group.className = "chat-row";
      const title = row.title || "Untitled chat";
      const link = button(title, "chat-link");
      link.draggable=true;link.dataset.chat = row.id; link.title = title;
      if (row.id === journal.thread) link.setAttribute("aria-current","page");
      const options = button("⋯","chat-options");
      options.dataset.options = row.id; options.title = "Chat options";
      options.setAttribute("aria-label", "Options for " + title);
      options.setAttribute("aria-haspopup","menu");
      options.setAttribute("aria-expanded", String(!menu.hidden && selection?.id === row.id));
      group.append(link);
      const status=replyState(row.id);
      if(status){const tag=document.createElement("small");tag.className="reply-badge";tag.textContent=status;group.append(tag);link.setAttribute("aria-label",title+", "+status);}
      if(persistedIDs.has(row.id))group.append(options); fragment.append(group);
    }
    list.replaceChildren(fragment);
    $("history-empty").textContent = visible.length ? "" : (query ? "No matching chats." : "No side chats here yet.");
    if (focusID) list.querySelector(focused.dataset.options ? '[data-options="'+focusID+'"]' : '[data-chat="'+focusID+'"]')?.focus({preventScroll:true});
    setHeader();
  }
  async function refresh() {
    if (!journal.course) return;
    const request = ++generation, q = search.value.trim();
    try {
      const result = await journal.list("", q);
      if (request !== generation || search.value.trim() !== q) return;
      query = q; rows = result; render();
    } catch (error) { if (request === generation) $("history-empty").textContent = error.message; }
  }
  function queueSearch() {
    generation++; clearTimeout(searchTimer);
    searchTimer = setTimeout(refresh, 160);
  }
  search.oninput = () => { closeMenu(); queueSearch(); };
  let dragged=null;
  const rail=$("history-rail");
  function clearDrop(){rail.querySelectorAll(".drop-project").forEach(n=>n.classList.remove("drop-project"));}
  list.addEventListener("dragstart",e=>{
    const button=e.target.closest("[data-chat]");dragged=button?rows.find(r=>r.id===button.dataset.chat):null;
    if(!dragged||!journal.ready||journal.switching){e.preventDefault();return;}
    e.dataTransfer.setData("text/plain",dragged.title);e.dataTransfer.effectAllowed="move";
  });
  list.addEventListener("dragend",()=>{dragged=null;clearDrop();});
  rail.addEventListener("dragover",e=>{
    if(!dragged)return;const folder=e.target.closest("#project-list [data-project]");
    clearDrop();if(!folder||folder.dataset.project==="*"||folder.dataset.project===(dragged.project||""))return;
    e.preventDefault();e.dataTransfer.dropEffect="move";folder.classList.add("drop-project");
  });
  rail.addEventListener("dragleave",e=>{if(!rail.contains(e.relatedTarget))clearDrop();});
  rail.addEventListener("drop",async e=>{
    const folder=e.target.closest("#project-list [data-project]"),row=dragged;dragged=null;clearDrop();
    if(!row||!folder||folder.dataset.project==="*")return;e.preventDefault();
    try{await journal.manage("move",row.id,folder.dataset.project);if(row.id===journal.thread)await projects.choose(folder.dataset.project);}
    catch(error){$("project-status").textContent=error.message;}
  });
  list.onclick = async e => {
    const target = e.target.closest("button");
    if (!target || !journal.ready || journal.switching) return;
    if (target.dataset.chat) {
      closeMenu();
      try { await journal.open(target.dataset.chat); showChat(); }
      catch(error) { $("history-empty").textContent = error.message; await refresh(); $("status").textContent=error.message; }
      return;
    }
    const item = rows.find(row => row.id === target.dataset.options);
    if (!item) return;
    const same = !menu.hidden && selection?.id === item.id;
    closeMenu();
    if (same) return;
    selection = item; target.setAttribute("aria-expanded","true");
    menu.hidden = false;
    const rect = target.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, rect.right - menu.offsetWidth)) + "px";
    menu.style.top = (rect.bottom + menu.offsetHeight + 8 <= innerHeight ? rect.bottom + 4 : Math.max(8,rect.top-menu.offsetHeight-4)) + "px";
    menu.querySelector("button").focus();
  };
  document.addEventListener("pointerdown", e => {
    if (!menu.hidden && !e.target.closest("#history-menu,[data-options]")) closeMenu();
  });
  document.addEventListener("focusin", e => {
    if (!menu.hidden && !e.target.closest("#history-menu,[data-options]")) closeMenu();
  });
  list.addEventListener("scroll", () => closeMenu());
  window.addEventListener("resize", () => closeMenu());
  menu.onkeydown = e => {
    const choices = [...menu.querySelectorAll("button")];
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
    if (["ArrowDown","ArrowUp","Home","End"].includes(e.key)) {
      e.preventDefault();
      const index = choices.indexOf(document.activeElement);
      const next = e.key === "Home" ? 0 : e.key === "End" ? choices.length-1 : (index+(e.key==="ArrowUp"?-1:1)+choices.length)%choices.length;
      choices[next].focus();
    }
  };
  function promptAction(kind, item) {
    closeMenu();
    action = {kind, item};
    const title = item.title || "Untitled chat";
    const rename = kind === "rename", permanent = kind === "purge";
    $("dialog-title").textContent = rename ? "Rename chat" : permanent ? "Delete permanently?" : "Delete chat?";
    $("dialog-detail").textContent = kind==="delete"&&item.id===journal.mainThread
      ? "This conversation will move to Recently deleted for 10 days. Main chat will open empty."
      : rename ? title : permanent
      ? "Permanently erase “" + title + "” from this Mac?"
      : "“" + title + "” will move to Recently deleted for 10 days.";
    $("rename-label").hidden = !rename;
    $("rename-title").value = rename ? title : "";
    $("rename-title").required = rename;
    $("dialog-accept").textContent = rename ? "Save" : permanent ? "Delete permanently" : "Delete chat";
    $("dialog-accept").className = rename ? "confirm-normal" : "confirm-danger";
    $("dialog-error").textContent = "";
    box.showModal();
    if (rename) { $("rename-title").focus(); $("rename-title").select(); } else $("dialog-cancel").focus();
  }
  menu.onclick = e => { const kind = e.target.closest("button")?.dataset.action; if(kind==="share"&&selection){closeMenu();share(selection.id);} else if (kind === "move" && selection) {closeMenu();projects.openMove(selection);} else if (kind && selection) promptAction(kind,selection); };
  $("dialog-cancel").onclick = () => box.close();
  box.addEventListener("cancel",e=>{if(performing)e.preventDefault()});
  box.addEventListener("close",()=>{
    if (!trash.open && action?.item) {
      const next=list.querySelector('[data-options="'+action.item.id+'"]');
      (next || $("new")).focus({preventScroll:true});
    }
  });
  $("chat-action-form").onsubmit = async e => {
    e.preventDefault();
    if (!action || performing) return;
    const {kind,item}=action, title=$("rename-title").value.trim();
    if (kind === "rename" && !title) { $("dialog-error").textContent = "Enter a title."; return; }
    performing = true; $("dialog-accept").disabled = $("dialog-cancel").disabled = true;
    try {
      await journal.manage(kind,item.id,title);
      box.close();
      if (trash.open) await populateTrash();
    } catch(error) {
      $("dialog-error").textContent = error.message;
      if (error.status === 410 || error.status === 404) { refresh(); if(trash.open) populateTrash(); }
    } finally { performing = false; $("dialog-accept").disabled = $("dialog-cancel").disabled = false; }
  };
  async function populateTrash() {
    const request = ++trashGeneration;
    try {
      const removed = await journal.list("trash");
      if (!trash.open || request !== trashGeneration) return;
      const fragment=document.createDocumentFragment();
      for (const item of removed) {
        const row=document.createElement("div"); row.className="trash-row";
        const text=document.createElement("div"), name=document.createElement("strong"), time=document.createElement("time");
        name.textContent=item.title||"Untitled chat"; time.dateTime=item.expiresAt;
        time.textContent="Deletes "+dates.format(new Date(item.expiresAt));
        text.append(name,time);
        const recover=button("Restore","restore-chat");
        recover.setAttribute("aria-label","Restore "+name.textContent);
        recover.onclick=async()=>{
          recover.disabled=true;
          try { await journal.manage("restore",item.id); await populateTrash(); $("trash-status").textContent="Restored “"+name.textContent+"” to your chats."; }
          catch(error){ await populateTrash(); $("trash-status").textContent=error.message; }
        };
        const erase=button("Delete now","purge-chat"); erase.setAttribute("aria-label","Permanently delete "+name.textContent);
        erase.onclick=()=>promptAction("purge",item);
        row.append(text,recover,erase);fragment.append(row);
      }
      $("trash-list").replaceChildren(fragment);
      $("trash-status").textContent=removed.length?"":"No recently deleted chats.";
    } catch(error) { if(request===trashGeneration)$("trash-status").textContent=error.message; }
  }
  $("open-trash").onclick=()=>{
    if (!journal.course) return;
    closeMenu(); trash.showModal(); $("trash-close").focus(); populateTrash();
    binTimer=setInterval(populateTrash,30000);
  };
  $("trash-close").onclick=()=>trash.close();
  trash.addEventListener("close",()=>{clearInterval(binTimer);trashGeneration++;});
  journal.events.addEventListener("pin",render);
  window.addEventListener("td-reply-states",render);
  window.addEventListener("td-view-visible",refresh);
  journal.events.addEventListener("loaded",e=>{ rows=e.detail; render(); });
  journal.events.addEventListener("active",()=>{ render(); });
  journal.events.addEventListener("saved",({detail:row})=>{
    setHeader();
    if (search.value.trim()) { queueSearch(); return; }
    if (rows[0]?.id === row.id && rows[0].title === row.title && rows[0].project === row.project) {rows[0]=row;return;}
    rows=[row,...rows.filter(r=>r.id!==row.id)]; render();
  });
  journal.events.addEventListener("removed",({detail})=>{
    rows=rows.filter(r=>r.id!==detail.id); render();
    if(trash.open) populateTrash();
    refresh();
  });
  journal.events.addEventListener("changed",()=>{setHeader();refresh();if(trash.open)populateTrash();});
  journal.events.addEventListener("switching",({detail})=>{ document.querySelector(".workspace").inert=detail;setHeader(); });
  window.addEventListener("focus",()=>{ if(journal.ready)refresh(); if(trash.open)populateTrash(); });
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"&&!box.open&&!trash.open&&!$("project-dialog").open) {
      e.preventDefault();
      if($("history-rail").hidden)$("rail-toggle").click();
      search.focus(); search.select();
    }
  });
}
