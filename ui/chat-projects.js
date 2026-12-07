import {initialView} from "./conversation-views.js";
const $ = id => document.getElementById(id);
const ALL = "*";

export function mountProjects(journal, redraw) {
  let items = [], filter = initialView?.project||ALL, dialogAction, subject, revision = 0, selecting = false, saving = false;
  const box = $("project-dialog"), folderList = $("project-list");
  const nameFor = id => items.find(p=>p.id===id)?.name;
  const canonical = id => nameFor(id) ? id : "";
  const matches = row => row.id!==journal.mainThread && (filter===ALL ? ($("chat-search").value.trim() || !items.find(p=>p.id===row.project)?.archived) : canonical(row.project)===filter);
  function button(label, value) {
    const b = document.createElement("button");
    b.type="button"; b.className="project-choice"; b.dataset.project=value;
    b.setAttribute("aria-pressed",String(filter===value)); b.title=label;
    const icon=document.createElement("span"); icon.className=value===ALL?"stack-icon":"folder-icon";icon.setAttribute("aria-hidden","true");
    const text=document.createElement("span"); text.textContent=label; b.append(icon,text);
    return b;
  }
  function render() {
    const focused = document.activeElement?.dataset.project;
    const frag=document.createDocumentFragment();
    if(filter!==ALL)frag.append(button("All side chats",ALL));
    for(const item of items.filter(p=>!p.archived))frag.append(button(item.name,item.id));
    const archived=items.filter(p=>p.archived);
    $("archive-list").replaceChildren(...archived.map(p=>button(p.name,p.id)));
    $("archived-projects").hidden=!archived.length;
    $("archive-project").textContent=items.find(p=>p.id===filter)?.archived?"Unarchive project":"Archive project";
    folderList.replaceChildren(frag);
    if(focused!==undefined) [...folderList.children].find(n=>n.dataset.project===focused)?.focus({preventScroll:true});
    $("history-heading").textContent=nameFor(filter)||"Side chats";
    $("project-tools").hidden=!nameFor(filter);
    journal.defaultProject=filter===ALL?"":filter;
    redraw();
  }
  async function refresh() {
    if (!journal.course) return;
    const stamp=++revision;
    try {
      const result=await journal.projects();
      if(stamp!==revision) return;
      items=result;
      if(filter!==ALL && filter!=="" && !nameFor(filter)) filter=ALL;
      render();
    } catch(e) { if(stamp===revision)$("project-status").textContent=e.message; }
  }
  async function choose(value) {
    if(selecting || !journal.ready || journal.switching) return;
    value=value||ALL;
    selecting=true;
    journal.events.dispatchEvent(new CustomEvent("project-selection", {detail:true}));
    const previous=filter;
    try {
      filter=value; render();
      if(value!==ALL && (canonical(journal.project)!==value || !journal.persisted)) {
        const rows=await journal.list();
        const target=rows.find(matches);
        await journal.open(target?.id||"");
      }
      $("chat-search").value="";
      $("chat-search").dispatchEvent(new Event("input"));
      $("project-status").textContent="";
    } catch(e) { filter=previous;render();$("project-status").textContent=e.message; }
    finally { selecting=false; journal.events.dispatchEvent(new CustomEvent("project-selection", {detail:false})); }
  }
  $("archive-list").onclick=folderList.onclick=e=>{ const b=e.target.closest("button[data-project]"); if(b)choose(b.dataset.project); };
  function open(action, row) {
    if(!journal.ready || journal.switching) return;
    $("project-tools").open=false;
    dialogAction=action; subject=row;
    const title={create:"New project",rename:"Rename project",delete:"Remove project?",move:"Move chat to project"}[action];
    $("project-dialog-title").textContent=title;
    $("project-detail").textContent=action==="delete"?"Chats in “"+row.name+"” will stay in Side chats.":action==="move"?row.title:"";
    const naming=action==="create" || action==="rename";
    $("project-name-label").hidden=!naming; $("project-input").required=naming;
    $("project-input").value=action==="rename"?row.name:"";
    $("project-destination-label").hidden=action!=="move";
    const select=$("project-destination");
    select.replaceChildren(new Option("No project",""),...items.filter(p=>!p.archived||p.id===row?.project).map(p=>new Option(p.name,p.id)),new Option("New project…","new"));
    select.value=canonical(row?.project);
    $("project-submit").textContent={create:"Create project",rename:"Save",delete:"Remove project",move:"Move chat"}[action];
    $("project-submit").className=action==="delete"?"confirm-danger":"confirm-normal";
    $("project-error").textContent=""; box.showModal();
    if(naming){$("project-input").focus();$("project-input").select();} else if(action==="move")select.focus();else $("project-cancel").focus();
  }
  $("project-destination").onchange=()=>{
    const add=$("project-destination").value==="new";
    $("project-name-label").hidden=!add; $("project-input").required=add;
    if(add)$("project-input").focus();
  };
  document.addEventListener("pointerdown",e=>{if(!e.target.closest("#project-tools"))$("project-tools").open=false;});
  $("project-tools").onkeydown=e=>{if(e.key==="Escape"){$("project-tools").open=false;$("project-tools").querySelector("summary").focus();}};
  $("create-project").onclick=()=>open("create");
  $("archive-project").onclick=async()=>{
    $("project-tools").open=false;const id=filter,undo=items.find(p=>p.id===id)?.archived;
    try{await journal.projectAction(undo?"unarchive":"archive",id,"");await refresh();if(!undo){await choose(ALL);if(journal.project===id)await journal.open("");}}catch(e){$("project-status").textContent=e.message;}
  };
  $("edit-project").onclick=()=>open("rename",{id:filter,name:nameFor(filter)});
  $("remove-project").onclick=()=>open("delete",{id:filter,name:nameFor(filter)});
  $("project-cancel").onclick=()=>box.close();
  box.addEventListener("cancel",e=>{if(saving)e.preventDefault();});
  $("project-form").onsubmit=async e=>{
    e.preventDefault(); if(saving)return; saving=true;
    $("project-submit").disabled=$("project-cancel").disabled=true;
    try {
      const name=$("project-input").value.trim();
      if(dialogAction==="move") {
        let dest=$("project-destination").value;
        if(dest==="new"){
          const added=await journal.projectAction("create","",name);
          await refresh();dest=added.id;
          $("project-destination").add(new Option(added.name,added.id));
          $("project-destination").value=dest; $("project-destination").onchange();
        }
        await journal.manage("move",subject.id,dest);
        if(subject.id===journal.thread)await choose(dest);
      } else {
        const result=await journal.projectAction(dialogAction,subject?.id||"",name);
        await refresh();
        if(dialogAction==="create")await choose(result.id);
        if(dialogAction==="delete")journal.events.dispatchEvent(new CustomEvent("scope"));
      }
      box.close();
    } catch(err) { $("project-error").textContent=err.message; }
    finally {saving=false;$("project-submit").disabled=$("project-cancel").disabled=false;}
  };
  journal.events.addEventListener("loaded",refresh);
  journal.events.addEventListener("active",()=>{if(journal.thread===journal.mainThread && filter!==ALL){filter=ALL;render();}});
  window.addEventListener("td-view-visible",()=>{if(journal.thread===journal.mainThread && filter!==ALL){filter=ALL;render();}});
  journal.events.addEventListener("projects",refresh);
  window.addEventListener("focus",refresh);
  return {matches, choose, openMove:row=>open("move",row), nameFor};
}
