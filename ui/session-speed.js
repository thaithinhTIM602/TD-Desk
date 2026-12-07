const $ = id => document.getElementById(id);
const names = {reply:"Model reply", drawing:"Drawing", calculation:"Local answer", check:"Evidence check", file:"Import file", page:"Open source"};
const sources = {searched:"Searched files", reused:"Reused passages", original:"Checked original", mixed:"Reused and searched"};
function duration(n) {
  if (n == null) return "—";
  return n < 1000 ? Math.round(n)+" ms" : (n/1000).toFixed(2)+" s";
}
export function sessionSpeed(key) {
  let pending = Promise.resolve(), renderVersion = 0;
  async function call(method, value) {
    const response=await fetch("/desk/lab/work/timings",{method,cache:"no-store",credentials:"omit",
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},...(value?{body:JSON.stringify(value)}:{})});
    if (!response.ok) throw Error("Could not open the timings on this Mac.");
    return response.status===204?null:response.json();
  }
  async function display(){
    const version=++renderVersion;
    try {
      await pending;
      const rows=await call("GET");
      if (version!==renderVersion) return;
      const list=$("session-timing-rows");
      list.replaceChildren();
      for (const r of rows.slice(-12).reverse()) {
        const tr=document.createElement("tr");
        const time=new Date(r.recorded).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
        for(const v of [names[r.kind],sources[r.source]||"",r.lookupMs?duration(r.lookupMs):"—",duration(r.firstMs),duration(r.totalMs)]){
          const cell=document.createElement("td");cell.textContent=v;tr.append(cell);
        }
        tr.firstChild.title=time;list.append(tr);
      }
      $("session-timing-empty").textContent=rows.length?"":"Open a source or send a message to record a timing.";
      $("clear-session-timings").disabled=rows.length===0;
    }catch(err){if(version===renderVersion)$("session-timing-empty").textContent=err.message;}
  }
  function queue(method,value){
    pending=pending.catch(()=>{}).then(()=>call(method,value));
    pending.catch(()=>{});
    if($("settings-dialog").open)display();
  }
  $("open-settings").addEventListener("click",display);
  $("clear-session-timings").onclick=()=>queue("DELETE");
  return {
    start(kind){
      const start=performance.now();
      let first=null, lookup=0, source="";
      return {
        set kind(v){kind=v},
        visible(){if(first==null)first=performance.now()-start},
        used(v){if(v)source=source && v!==source?"mixed":v;},
        async measure(fn){
          const t=performance.now();try{return await fn();}finally{lookup+=performance.now()-t;}
        },
        done(){
          const total=performance.now()-start;
          queue("POST",{kind,source,firstMs:first,lookupMs:Math.min(lookup,total),totalMs:total});
        }
      };
    }
  };
}
