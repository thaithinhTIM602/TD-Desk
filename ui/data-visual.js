import {simple,numberPattern,amount} from "./scene-catalog.js";
import {readSmallData,readCell,pretty} from "./small-data.js";

const sliceWord="(?:slices?|pieces?|parts?|sectors?)";
const count="("+numberPattern+")";
const denominator=new RegExp("\\b"+count+"\\s+(?:equal\\s+)?"+sliceWord+"\\b");
const highlight=new RegExp("\\b(?:shade|shaded|shading|colou?r|fill(?:ed)?(?: in)?|highlight|mark)\\s+(?:(?:in|exactly|only|the|just|first)\\s+)*"+count+"\\b");
const fraction=/\b(\d{1,3})\s*\/\s*(\d{1,3})\b/;
const askDraw=/\b(draw|plot|graph|sketch|illustrate|visuali[sz]e|show|make|create|chart|shade|color|colour|highlight)\b/i;
export const portionRevision=(q,prev)=>prev==="portion"&&/^(?:please |now |instead |then )*(?:shade|unshade|colou?r|highlight|fill|change|make it|cut|divide|split)\b/i.test(q);
export function portionRequest(raw,previous){
  const q=simple(raw).replace(/[-–]slice/g," slice"),edit=portionRevision(q,previous?.layout);
  if(!edit&&(!askDraw.test(q)||!/\b(?:pizza|fractions?|pie|circle|fraction bar|rectangle)\b/.test(q)))return null;
  const slices=q.match(denominator);
  const of=q.match(new RegExp("\\b"+count+"\\s+(?:out\\s+)?of\\s+"+count+"\\b"));
  const frac=q.match(fraction),selected=q.match(highlight);
  if(!edit&&!slices&&!of&&!frac)return null;
  const total=frac?+frac[2]:of?amount(of[2]):slices?amount(slices[1]):previous?.total;
  let filled=frac?+frac[1]:of?amount(of[1]):selected?amount(selected[1]):edit?previous.filled:0;
  const more=q.match(new RegExp("\\b(?:shade|highlight|colou?r|fill)\\s+"+count+"\\s+(more|fewer|less)\\b"));
  const undo=q.match(new RegExp("\\bunshade\\s+"+count+"\\b"));
  if(edit&&more)filled=previous.filled+amount(more[1])*(more[2]==="more"?1:-1);
  if(edit&&undo)filled=previous.filled-amount(undo[1]);
  if(slices&&frac&&amount(slices[1])!==total||!Number.isInteger(total)||total<1||total>60||!Number.isInteger(filled)||filled<0||filled>total)
    return {issue:"Choose 1 to 60 equal parts and a shaded count between zero and the number of parts. Which counts should I draw?"};
  const shape=/\b(?:rectangle|fraction bar)\b/.test(q)?"bar":/\bpizza\b/.test(q)?"pizza":/\bcircle|pie|fraction\b/.test(q)?"circle":previous?.shape||"circle";
  return {instant:{layout:"portion",shape,total,filled,title:shape==="pizza"?"Pizza fractions":"Equal parts",summary:filled+" of "+total+" equal parts shaded.",takeaway:filled+"/"+total+" = "+pretty(100*filled/total,"%")},literalFromPrompt:true};
}
export function validPortion(v){
  return v?.layout==="portion"&&["pizza","circle","bar"].includes(v.shape)&&Number.isInteger(v.total)&&v.total>=1&&v.total<=60&&Number.isInteger(v.filled)&&v.filled>=0&&v.filled<=v.total&&["title","summary","takeaway"].every(k=>typeof v[k]==="string"&&v[k].length<=360);
}
export function barRequest(q,data,where="your prompt"){
  if(!/\b(?:chart|plot|graph|bars|visuali[sz]e)\b/i.test(q)||/\b(?:line|scatter|pie|supply|demand|equation|function|curve|histogram|time series|derivative)\b|\by\s*=/i.test(q))return null;
  data=data||readSmallData(q);if(!data)return null;if(data.issue)return {issue:data.issue};
  if(data.type!=="number")return null;
  const rows=data.rows;if(rows.length>40)return {issue:"Choose up to 40 rows for one readable bar chart."};
  return {instant:{layout:"data-bars",title:data.field||"Data comparison",summary:"Values from "+where+".",unit:data.unit,rows:rows.map(r=>({name:r.name,value:r.type==="missing"?null:r.value})),takeaway:rows.some(r=>r.type==="missing")?"A blank indicates an unreported value.":""},literalFromPrompt:true};
}
export const barRevision=(q,layout)=>layout==="data-bars"&&/^(?:(?:please|now|then)\s+)*(?:set|change|update|add|remove|delete|rename)\b/i.test(q);
export function reviseBars(raw,v){
  if(!barRevision(raw,v?.layout))return null;
  const q=raw.trim().replace(/[.!?]+$/,"").replace(/^(?:(?:please|now|then)\s+)*/i,"");
  const match=q.match(/^(set|change|update|rename|add)\s+(?:the (?:bar|price) (?:for|of) )?(.+?)\s+(?:to|at|as|=)\s*(.+)$/i)||q.match(/^(remove|delete)\s+(?:the (?:bar|price) (?:for|of) )?(.+)$/i);
  if(!match)return null;
  const [,action,rawName,rawValue]=match,op=action.toLowerCase(),name=rawName.trim();
  if(name.length>80||!name)return null;
  const rows=v.rows.map(r=>({...r})),same=s=>s.trim().toLowerCase()===name.toLowerCase(),found=rows.filter(r=>same(r.name)),row=found[0];
  if(op!=="add"&&found.length!==1||op==="add"&&row)return {issue:"Which bar should I change? The current labels are "+rows.map(r=>r.name).join(", ")+"."};
  if(op==="rename"){
    if(rawValue.length>80||rows.some(r=>r!==row&&r.name.toLowerCase()===rawValue.toLowerCase()))return {issue:"Choose a distinct label of 1 to 80 characters."};
    row.name=rawValue;
  }else if(op==="remove"||op==="delete")rows.splice(rows.indexOf(row),1);
  else{
    const cell=readCell(rawValue);
    if(!cell||cell.type==="status"||cell.unit&&cell.unit!==v.unit)return {issue:"Use a value in the chart’s original unit or mark the value unknown."};
    const value=cell.type==="missing"?null:cell.value;
    if(row)row.value=value;else rows.push({name,value});
  }
  const chart={...v,rows,summary:"Values from the earlier chart with your edit.",takeaway:rows.some(r=>r.value===null)?"A blank indicates an unreported value.":""};
  return validBars(chart)?{instant:chart,literalFromPrompt:true}:{issue:"The chart needs 1 to 40 bars and at least one reported number."};
}
export function validBars(v){
  return v?.layout==="data-bars"&&typeof v.unit==="string"&&v.unit.length<=48&&typeof v.title==="string"&&v.title.length<=180&&typeof v.summary==="string"&&v.summary.length<=450&&typeof v.takeaway==="string"&&v.takeaway.length<=450&&Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=40&&v.rows.some(r=>Number.isFinite(r?.value))&&v.rows.every(r=>r&&typeof r.name==="string"&&r.name.trim()&&r.name.length<=80&&(r.value===null||Number.isFinite(r.value)&&Math.abs(r.value)<=1e12));
}
export function barTranscript(v){return [v.title,v.summary,...v.rows.map(r=>r.name+" · "+(r.value==null?"unreported":pretty(r.value,v.unit))),v.takeaway].filter(Boolean).join("\n");}
export function portionSheet(v,{canvas,add}){
  const root=canvas(420,235,v),cx=210,cy=117,r=89;
  if(v.shape==="pizza")add(root,"circle",{cx,cy,r:r+7,fill:"#d6a475",stroke:"#8c653f","stroke-width":2});
  const polar=t=>[cx+r*Math.cos(t),cy+r*Math.sin(t)].map(n=>+n.toFixed(5)).join(" ");
  for(let i=0;i<v.total;i++){
    const shaded=i<v.filled,attr={"data-part":i+1,"data-shaded":shaded?"yes":"no",fill:shaded?(v.shape==="pizza"?"#b96143":"#418279"):(v.shape==="pizza"?"#f1dba2":"#e7e4d7"),stroke:"#695c47","stroke-width":v.total>24?.7:1.5};
    let cell;
    if(v.shape==="bar")cell=add(root,"rect",{x:25+i*370/v.total,y:74,width:370/v.total,height:85,...attr});
    else if(v.total===1)cell=add(root,"circle",{cx,cy,r,...attr});
    else cell=add(root,"path",{d:"M"+cx+" "+cy+" L"+polar(-Math.PI/2+i*2*Math.PI/v.total)+" A"+r+" "+r+" 0 0 1 "+polar(-Math.PI/2+(i+1)*2*Math.PI/v.total)+"Z",...attr});
    add(cell,"title",{},"Part "+(i+1)+(shaded?", shaded":", unshaded"));
  }
  return root;
}
export function barSheet(v,{canvas,add}){
  const rowHeight=35,height=v.rows.length*rowHeight+55,root=canvas(640,height,v);
  const values=v.rows.map(r=>r.value).filter(Number.isFinite),hi=Math.max(0,...values),lo=Math.min(0,...values);
  const x0=189,x1=480,x=n=>x0+(n-lo)*(x1-x0)/(hi-lo||1),zero=x(0);
  add(root,"line",{x1:zero,x2:zero,y1:14,y2:height-25,stroke:"#695f53","stroke-width":1.4});
  for(const [i,r] of v.rows.entries()){
    const y=29+i*rowHeight,g=add(root,"g",{"data-row":r.name,"data-value":r.value??""});
    add(g,"title",{},r.name+" · "+(r.value===null?"unreported":pretty(r.value,v.unit)));
    add(g,"text",{x:14,y:y+5,fill:"#363f3b","font-size":15},r.name.length>21?r.name.slice(0,20)+"…":r.name);
    if(r.value!==null&&r.value!==0)add(g,"rect",{x:Math.min(zero,x(r.value)),y:y-9,width:Math.abs(x(r.value)-zero),height:18,rx:2,fill:r.value<0?"#b16a50":"#518577"});
    else if(r.value===0)add(g,"circle",{cx:zero,cy:y,r:2,fill:"#518577"});
    add(g,"text",{x:494,y:y+5,fill:"#3a433e","font-size":15},r.value===null?"Unreported":pretty(r.value,v.unit));
  }
  add(root,"text",{x:zero,y:height-5,fill:"#514c44","font-size":12,"text-anchor":"middle"},"0");
  return root;
}
