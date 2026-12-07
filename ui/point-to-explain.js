import {writingRequest} from "./request-language.js";
import {coordinateWorking} from "./graph-plans.js";
import {equilibriumSteps} from "./follow-ups.js";
import {flat} from "./original-reader.js";
const $=id=>document.getElementById(id);
const fmt=n=>String(Number(n.toPrecision(7)));
const shortQuery=/^(?:(?:ok|so|wait)[, ]+)?(?:why(?: (?:this|that)(?: one| number| step| point)?)?|where did (?:this|that) come from|explain(?: (?:this|that|it)(?: one| number| point| step)?)?|how (?:did (?:you|we) get (?:this|that)|so)|what does (?:this|that) mean)[?!. ]*$/iu;
export function shortTargetQuery(q){return shortQuery.test(q.trim());}
export function selectedGraphMath(s,turn){
  const g=turn?.visual;
  if(g?.layout!=="graph"||g.scale!=="numeric")return null;
  if(g.title!=="Market equilibrium"){
    const answer=coordinateWorking(turn.question,s);return answer?{answer}:null;
  }
  const e=g.marks.find(m=>m.name==="E");
  if(!e)return null;
  const wanted=s.kind==="mark"&&s.key==="E"||s.kind==="tick"&&Math.abs(s.value-(s.axis==="x"?e.x:e.y))<1e-9 ||
    s.kind==="point"&&s.x===e.x&&s.y===e.y;
  return wanted?equilibriumSteps("show me the math",{anchor:turn}):null;
}
export function pointSelection({turns,changed,busy}){
  let selected=null;
  const bound=new WeakMap();
  function set(item,quiet=false){
    selected=item;
    $("study-target").hidden=!item;
    $("target-label").textContent=item?.label||"";
    $("target-excerpt").textContent=item?.text||"";
    if(!quiet){changed();if(item)$("prompt").focus({preventScroll:true});}
  }
  $("target-clear").onclick=()=>set(null);
  $("target-explain").onclick=()=>{if(busy()||!selected)return;if(!$("prompt").value.trim())$("prompt").value="Why this one?";$("composer").requestSubmit();};
  function activate(el,item){
    el.dataset.inspect="";el.setAttribute("role","button");el.setAttribute("tabindex","0");
    el.setAttribute("aria-label","Ask about "+item.label);
    const pick=e=>{
      if(busy()||e.type==="keydown"&&!["Enter"," "].includes(e.key))return;
      if(e.type==="click"&&window.getSelection()?.toString().trim())return;
      e.preventDefault();e.stopPropagation();set(item);
    };
    el.addEventListener("click",pick);el.addEventListener("keydown",pick);
  }
  function bind(article,turn,idx){
    if(!article||!turn?.complete||bound.get(article)?.root===article.querySelector(".body")?.firstElementChild)return;
    bound.set(article,{turn,idx,root:article.querySelector(".body")?.firstElementChild});
    const body=article.querySelector(".body"),g=turn.visual;
    const create=(kind,label,text,extra={})=>({kind,label,text:flat(text).slice(0,800),index:idx,...extra});
    if(g?.layout==="graph"){
      const sheet=body.querySelector("svg");
      if(sheet){
        sheet.setAttribute("role","group");
        if(!body.querySelector(".inspect-hint")){const hint=document.createElement("small");hint.className="inspect-hint";hint.textContent="Select a point, axis or marked intersection to ask about it.";sheet.after(hint);}
        for(const el of sheet.querySelectorAll("[data-mark]")){
          const m=g.marks[Number(el.getAttribute("data-mark-index"))];if(!m)continue;
          activate(el,create("mark",m.name,g.scale==="numeric"?g.xLabel+" = "+fmt(m.x)+", "+g.yLabel+" = "+fmt(m.y):"Marked point on "+g.title,{key:m.name,x:g.scale==="numeric"?m.x:undefined,y:g.scale==="numeric"?m.y:undefined}));
        }
        for(const el of sheet.querySelectorAll("[data-axis]")){
          const axis=el.dataset.axis,label=axis==="x"?g.xLabel:g.yLabel;
          activate(el,create("axis",label,(axis==="x"?"Horizontal":"Vertical")+" axis on "+g.title,{axis}));
        }
        for(const el of sheet.querySelectorAll("[data-tick]")){
          const axis=el.dataset.tick,val=Number(el.dataset.value),label=axis==="x"?g.xLabel:g.yLabel;
          activate(el,create("tick",label+" · "+fmt(val),"Tick on the "+(axis==="x"?"horizontal":"vertical")+" axis of "+g.title,{axis,value:val}));
        }
        for(const el of sheet.querySelectorAll("[data-curve]")){
          const series=g.series[Number(el.dataset.curve)],samples=el.plotSamples;
          if(!series||!samples?.length)continue;
          let at=Math.floor(samples.length/2),cursor=null;
          el.dataset.inspect="";el.setAttribute("role","button");el.setAttribute("tabindex","0");
          const label=()=>el.setAttribute("aria-label",series.name+", "+series.points[at].map(fmt).join(", ")+". Use arrow keys to choose a point and Enter to ask.");
          const indicate=()=>{
            if(!cursor){cursor=document.createElementNS(sheet.namespaceURI,"circle");for(const [k,v] of Object.entries({r:5,fill:"#a74929",stroke:"#fff","pointer-events":"none"}))cursor.setAttribute(k,v);el.after(cursor);}
            cursor.setAttribute("cx",samples[at][0]);cursor.setAttribute("cy",samples[at][1]);label();
          };
          const pick=()=>{const pair=series.points[at];set(create("point",series.name+" · ("+pair.map(fmt).join(", ")+")",g.xLabel+" = "+fmt(pair[0])+", "+g.yLabel+" = "+fmt(pair[1]),{x:pair[0],y:pair[1],series:series.name}));};
          label();el.addEventListener("focus",indicate);el.addEventListener("blur",()=>{cursor?.remove();cursor=null;});
          el.addEventListener("click",e=>{
            if(busy())return;const matrix=sheet.getScreenCTM();if(!matrix)return;
            const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
            let min=Infinity;
            for(let i=0;i<samples.length;i++){const [x,y]=samples[i],distance=(x-point.x)**2+(y-point.y)**2;if(distance<min){min=distance;at=i;}}
            pick();
          });
          el.addEventListener("keydown",e=>{
            if(busy())return;
            if(["ArrowRight","ArrowDown","ArrowLeft","ArrowUp"].includes(e.key)){e.preventDefault();at=Math.max(0,Math.min(samples.length-1,at+(["ArrowLeft","ArrowUp"].includes(e.key)?-1:1)));indicate();}
            else if([" ","Enter"].includes(e.key)){e.preventDefault();pick();}
          });
        }
        for(const el of sheet.querySelectorAll("[data-point]")){
          const series=g.series[Number(el.dataset.line)],pair=series?.points[Number(el.dataset.point)];
          if(pair&&g.scale==="numeric")activate(el,create("point",series.name+" · ("+pair.map(fmt).join(", ")+")",g.xLabel+" = "+fmt(pair[0])+", "+g.yLabel+" = "+fmt(pair[1]),{x:pair[0],y:pair[1],series:series.name}));
        }
      }
    }
    const written=!turn.visual && (writingRequest(turn.question) || ["Rewrite","Plain-language edit","Humanize in my style"].includes(turn.engine));
    const steps=written?[]:body.querySelectorAll("ol>li, .visual-items>li");
    for(const [i,li] of Array.from(steps).entries()){
      const text=flat(li.textContent);const b=document.createElement("button");
      b.type="button";b.className="inspect-step";b.textContent="Ask about step "+(i+1);
      activate(b,create("step","Step "+(i+1),text));li.append(b);
    }
    const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT), nodes=[];let n;
    while(n=walker.nextNode()){
      if(n.parentElement.closest("button,a,code,pre,svg,math,.katex,.inspect-hint,figcaption h3"))continue;
      if(/\d/.test(n.data))nodes.push(n);
    }
    for(const n of nodes){
      const s=n.data, parent=n.parentElement;const context=flat(parent.closest("li,p")?.textContent||s);
      const re=/(?<![\p{L}\p{N}_\[])[−-]?\d+(?:[,.]\d+)*(?:%)?(?![\p{L}\p{N}_\]])/gu;
      const f=document.createDocumentFragment();let start=0,count=0;
      for(const m of s.matchAll(re)){if(count++>=30)break;
        f.append(s.slice(start,m.index));const b=document.createElement("button");b.type="button";b.className="inspect-number";b.textContent=m[0];
        activate(b,create("number",m[0],context));f.append(b);start=m.index+m[0].length;
      }
      if(start){f.append(s.slice(start));n.replaceWith(f);}
    }
  }
  function highlight(){
    if(busy())return;
    const s=window.getSelection();
    if(!s?.rangeCount||s.isCollapsed)return;
    const node=s.anchorNode?.parentElement?.closest("article[data-speaker=assistant]");
    if(!node||!node.querySelector(".body")?.contains(s.focusNode)||!node.querySelector(".body")?.contains(s.anchorNode))return;
    const item=bound.get(node),text=flat(s.toString());if(!item||text.length<2)return;
    set({kind:"quote",label:"Selected text",text:text.slice(0,800),index:item.idx},true);changed();
  }
  $("turns").addEventListener("mouseup",highlight);$("turns").addEventListener("touchend",()=>setTimeout(highlight,0));
  $("turns").addEventListener("keyup",e=>{if(e.key.startsWith("Arrow")&&e.shiftKey)highlight();});
  document.addEventListener("selectionchange",()=>{const s=window.getSelection();if(s&&!s.isCollapsed)highlight();});
  function stepFor(q){
    const m=q.trim().match(/^(?:explain|show(?: me)?|why) (?:step|part)\s*#?(\d+)[?!. ]*$/i);
    if(!m)return null;
    const articles=[...$("turns").querySelectorAll("article[data-speaker=assistant]")];
    const last=articles.at(-1),record=last&&bound.get(last);if(!record)return null;
    const li=last.querySelectorAll(".body ol>li, .body .visual-items>li")[Number(m[1])-1];
    if(!li)return null;
    return {kind:"step",label:"Step "+m[1],text:flat(li.textContent.replace(/Ask about step \d+$/,"")).slice(0,800),index:record.idx};
  }
  return {bind,set,stepFor,get value(){return selected},restore(item,docs){
    const valid=item&&typeof item.text==="string"&&item.text.length<=800&&typeof item.label==="string"&&
      (item.kind==="source"?docs.some(d=>d.name===item.ref?.name&&d.blob===item.ref?.blob):Number.isInteger(item.index)&&turns[item.index]?.complete);
    set(valid?item:null,true);
  }};
}
