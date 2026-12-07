import {bindEconomicBrowser} from "./economic-browser.js";
import {checkedWordMath} from "./word-math.js";
const $=id=>document.getElementById(id);
const unavailableCheck = c => !!c.unavailable || /^(?:local model router returned \d{3}|The test image could not be read\.)$/.test(c.answer||"");
// Identify a stated first answer separately from a strict answer-only pass.
export function statedCheckAnswer(check) {
 if (check.pass || !check.answer || !check.expected) return false;
 const first = check.answer.trim().split(/\n|[.!?](?:\s|$)/, 1)[0].trim().replace(/[.!?]$/, "");
 const expected = String(check.expected).toLowerCase();
 if (/\b(?:not|never|incorrect|wrong|possibly|maybe|unsure|either|or)\b/i.test(first) || first.includes("?")) return false;
 if (first.toLowerCase() === expected) return true;
 const stated = first.match(/\b(?:is|was|equals|would be)\s+([^\s]+)$/i);
 if (stated?.[1].toLowerCase() !== expected) return false;
 const numbers = first.match(/\d+(?::\d+|\.\d+)?/g) || [];
 return !/\d/.test(expected) || numbers.every(value => value === expected);
}
function checkScore(checks) {
 const attempted = checks.filter(check => !unavailableCheck(check));
 const skipped = checks.length - attempted.length;
 const score = attempted.length ? attempted.filter(check => check.pass).length + " of " + attempted.length +
   (skipped ? " attempted checks passed" : " checks passed") : "No checks could run";
 return score + (skipped ? " · " + skipped + " unavailable" : "");
}
export function settingsDialog(key){
 bindEconomicBrowser(key);
 const dialog=$("settings-dialog"),status=$("setting-status");
 const controls=["update-wifi","update-wire","update-folder","update-fingerprint","pair-release","check-release"].map($);
 let channel={},busy=false;
 async function request(path,body,signal){
  const r=await fetch("/desk/lab/"+path,{method:body?"POST":"GET",cache:"no-store",signal,credentials:"omit",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  if(!r.ok)throw Error((await r.text()).trim()||"Could not read settings.");return r.status===204?null:r.json();
 }
 async function load(){
  const cfg=await request("work/settings");channel=cfg.channel||{};
  $("update-wifi").checked=cfg.auto;$("update-wire").checked=cfg.ethernet;
  const times=$("news-source-times");
  if(times)times.replaceChildren(...(cfg.newsFeeds||[]).map(feed=>{
   const li=document.createElement("li");
   const checked=feed.checked && !feed.checked.startsWith("0001") ? new Date(feed.checked).toLocaleString() : "";
   li.textContent=feed.publisher+" · "+(checked?"Last refreshed "+checked:"Awaiting first refresh")+(feed.unavailable?" · Latest attempt unavailable":"");
   return li;
  }));
  $("channel-state").textContent=channel.message||(channel.enabled?"Private releases paired.":"Choose a private folder for app releases.");
  $("update-folder").value=channel.folder||cfg.defaultFolder||"";$("update-fingerprint").value=channel.fingerprint||cfg.folderFingerprint||"";
 }
 async function run(fn){if(busy)return;busy=true;controls.forEach(c=>c.disabled=true);
  try{status.textContent="";await fn();}catch(e){status.textContent=e.message;}finally{controls.forEach(c=>c.disabled=false);busy=false;}}
 let benchmark=null, checkRevision=0;
 function result(v){
  if(!v||v.suite!==5)return;
  const checks=v.checks||[],times=checks.map(c=>c.tokensPerSecond).filter(t=>t>0).sort((a,b)=>a-b);
  const median=times.length?(times[(times.length-1)>>1]+times[times.length>>1])/2:0;
  const total=checks.reduce((sum,c)=>sum+c.seconds,0);
  $("bench-result").textContent="Model, quick answers · "+checkScore(checks)+" · "+total.toFixed(1)+" s total"+(median?" · "+median.toFixed(1)+" tokens/s median":"");
  const reasoned=$("bench-reasoned"), reasoning=v.mathReasoning||[];
  reasoned.hidden=false;
  if(reasoning.length){
    reasoned.textContent="Model with math reasoning · "+checkScore(reasoning)+". "+reasoning.map(c=>c.name+" "+(unavailableCheck(c)?"unavailable":(c.pass?"✓ ":"✕ ")+(c.answer||"no answer"))).join(" · ");
  }else reasoned.textContent="Run the local check again to measure math reasoning on this Mac.";
  const math=checks.filter(c=>c.name==="Arithmetic"||c.name==="Comparing proportions");
  const panel=$("bench-calculator");
  panel.hidden=!math.length;
  if(math.length && math.every(c=>c.prompt)){
    const rows=math.map(c=>{
      const answer=checkedWordMath(c.prompt)?.value;
      return {name:c.name,answer,pass:answer!==undefined && answer.toUpperCase()===String(c.expected).toUpperCase()};
    });
    panel.textContent="Chat calculator · "+rows.filter(r=>r.pass).length+" of "+rows.length+" passed. "+rows.map(r=>r.name+" "+(r.pass?"✓":"✕")+" "+(r.answer??"no calculation")).join(" · ");
  }else{panel.textContent="Run the local check again to see the chat calculator’s results.";}
  $("bench-cases").replaceChildren(...checks.map(c=>{const li=document.createElement("li");if(unavailableCheck(c)){li.textContent="○ "+c.name+" · could not run. "+(c.answer||"The engine returned no reply.");return li;}const stated=statedCheckAnswer(c);li.textContent=(c.pass?"✓ ":stated?"△ ":"✕ ")+c.name+(c.pass?"":stated?" · first answer gives "+c.expected+". The check asked for the answer alone.":" · expected "+c.expected+", got "+(c.answer||"no answer"));return li;}));
 }
 $("bench-run").onclick=async()=>{
  if(benchmark)return;checkRevision++;const controller=new AbortController();benchmark=controller;
  $("bench-run").disabled=true;$("bench-reasoned").hidden=true;$("bench-calculator").hidden=true;$("bench-result").textContent="Checking the default model…";$("bench-cases").replaceChildren();
  try{
    const resultData = await request("work/compare?model=td-desk",{},controller.signal);
    result(resultData);
    const budgets = resultData.reasoning;
    if (budgets) $("bench-result").textContent += " · Reasoning budgets: quick "+budgets.quick+", deep "+budgets.deep+" tokens.";
  }
  catch(e){$("bench-result").textContent=controller.signal.aborted?"Check stopped.":e.message;}
  finally{document.dispatchEvent(new Event("td-local-check-ended"));benchmark=null;$("bench-run").disabled=false;}
 };
 dialog.addEventListener("close",()=>benchmark?.abort());
 $("open-settings").onclick=()=>{
  dialog.showModal();
  const openedAt = checkRevision;
  run(async()=>{
   await load();
   const prior = await request("work/compare");
   if (!benchmark && openedAt === checkRevision && dialog.open) result(prior["td-desk"]);
  });
 };
 $("close-settings").onclick=()=>dialog.close();
 async function preferences(){await request("work/settings",{auto:$("update-wifi").checked,ethernet:$("update-wire").checked});await load();status.textContent="Saved on this Mac.";}
 $("update-wifi").onchange=$("update-wire").onchange=()=>run(preferences);
 $("pair-release").onclick=()=>run(async()=>{await request("channel",{action:"connect",folder:$("update-folder").value.trim(),fingerprint:$("update-fingerprint").value.trim(),models:!!channel.models});await load();});
 $("check-release").onclick=()=>run(async()=>{await request("channel",{action:"check"});await load();});
}
