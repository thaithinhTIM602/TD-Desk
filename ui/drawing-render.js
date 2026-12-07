import {validDialogue,dialogueText} from "./dialogue.js";
import {poses,props,motions} from "./stick-plans.js";
import {maxSceneActors} from "./people-scenes.js";
import {validAnimal} from "./animal-scenes.js";
import {validProfile} from "./animal-profile.js";
import {animalSheet,sketchSheet,portraitSheet} from "./animal-art.js";
import {validMeal} from "./food-illustration.js";
import {validDish,dishSheet} from "./dish-sketch.js";
import {mealSheet} from "./meal-art.js";
import {validScene} from "./editable-scene.js";
import {sceneSheet} from "./scene-art.js";
import {validBars,validPortion,barSheet,portionSheet,barTranscript} from "./data-visual.js";
const svgNS="http://www.w3.org/2000/svg";
const ink="#253443", dim="#4d6070", paper="#faf7ee", grid="#d9d9ce";
const palette=["#235e73","#af4d30","#557548","#715a91","#876026"];
const okText=(s,n)=>typeof s==="string" && s.length<=n;
const nonempty=(s,n)=>okText(s,n)&&s.trim().length>0;
const coord=n=>Number.isFinite(n)&&Math.abs(n)<=1e12;
export function validDrawing(v) {
  if(v?.layout==="meal")return validMeal(v);
  if(v?.layout==="dish")return validDish(v);
  if(v?.layout==="scene")return validScene(v);
  if(v?.layout==="portion")return validPortion(v);
  if(v?.layout==="data-bars")return validBars(v);
  if(v?.layout==="animal-portrait")return validProfile(v);
  if(v?.layout==="animals"||v?.layout==="sketch")return validAnimal(v);
  if(v?.layout==="dialogue")return validDialogue(v);
  if(!v||!nonempty(v.title,240)||!okText(v.summary,1200)||!okText(v.takeaway,1400))return false;
  if(v.layout==="stick")return Array.isArray(v.panels)&&v.panels.length>0&&v.panels.length<=3&&v.panels.every(p=>p&&nonempty(p.caption,450)&&props.includes(p.prop)&&motions.includes(p.motion)&&Array.isArray(p.actors)&&p.actors.length>=1&&p.actors.length<=maxSceneActors&&p.actors.every(a=>a&&nonempty(a.name,120)&&poses.includes(a.pose)&&["left","right"].includes(a.facing)));
  if(v.layout==="clarify")return nonempty(v.takeaway,1400)&&v.series?.length===0&&v.marks?.length===0;
  return v.layout==="graph"&&nonempty(v.xLabel,120)&&nonempty(v.yLabel,120)&&["numeric","illustrative"].includes(v.scale)
    &&Array.isArray(v.series)&&v.series.length>0&&v.series.length<=6&&v.series.every(s=>s&&nonempty(s.name,160)&&Array.isArray(s.points)&&s.points.length>=2&&s.points.length<=250&&s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(coord)))
    &&Array.isArray(v.marks)&&v.marks.length<=12&&v.marks.every(m=>m&&nonempty(m.name,80)&&coord(m.x)&&coord(m.y));
}
const fmt=n=>Math.abs(n)<1e-12?"0":String(Number(n.toPrecision(6)));
export function drawingTranscript(v) {
  if(v.layout==="scene"||v.layout==="meal"||v.layout==="dish"||v.layout==="portion")return [v.title,v.summary,v.takeaway].filter(Boolean).join("\n\n");
  if(v.layout==="data-bars")return barTranscript(v);
  if(v.layout==="animal-portrait")return [v.title,v.summary,...v.subjects.map(a=>[a.name,...a.traits].join(", "))].filter(Boolean).join("\n\n");
  if(v.layout==="animals"||v.layout==="sketch")return [v.title,v.description||v.summary].filter(Boolean).join("\n\n");
  if(v.layout==="dialogue")return dialogueText(v);
  if(v.layout==="clarify")return [v.title,v.takeaway].join("\n\n");
  const middle=v.layout==="stick"?v.panels.map((p,i)=>"Panel "+(i+1)+". "+p.caption+" ("+p.actors.map(a=>a.name+", "+a.pose).join("; ")+")"):
    [v.xLabel+" × "+v.yLabel, ...v.series.map(s=>s.name+(v.scale==="numeric"?": "+s.points.map(p=>"("+p.map(fmt).join(", ")+")").join(" "):"")), ...v.marks.map(m=>m.name+(v.scale==="numeric"?" ("+fmt(m.x)+", "+fmt(m.y)+")":""))];
  return [v.title,v.summary,...middle,v.takeaway].filter(Boolean).join("\n\n");
}
function S(tag,attrs={},label) {
  const node=document.createElementNS(svgNS,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
  if(label!==undefined)node.textContent=label;return node;
}
function add(parent,tag,attrs,label){const el=S(tag,attrs,label);parent.append(el);return el;}
function txt(p,x,y,value,attrs={}){return add(p,"text",{x,y,fill:ink,"font-size":14,...attrs},value);}
const line=(p,x1,y1,x2,y2,attrs={})=>add(p,"line",{x1,y1,x2,y2,stroke:ink,"stroke-width":1.45,...attrs});
const path=(p,d,attrs={})=>add(p,"path",{d,fill:"none",stroke:ink,"stroke-linecap":"round","stroke-linejoin":"round",...attrs});
function canvas(w,h,v){
  const id="drawing-"+crypto.randomUUID(),root=S("svg",{viewBox:"0 0 "+w+" "+h,xmlns:svgNS,role:"img","aria-labelledby":id+" "+id+"-desc","font-family":"system-ui, sans-serif"});
  add(root,"title",{id},v.title);add(root,"desc",{id:id+"-desc"},[v.summary,v.takeaway].filter(Boolean).join(" "));
  add(root,"rect",{x:0,y:0,width:w,height:h,rx:12,fill:paper});
  return root;
}
function ticks(min,max) {
  if(min===max){const d=Math.abs(min)*.1||1;min-=d;max+=d;}
  const step0=(max-min)/5, m=10**Math.floor(Math.log10(step0)), step=([1,2,2.5,5,10].find(v=>v>=step0/m)||10)*m;
  const first=Math.floor(min/step+1e-9)*step,last=Math.ceil(max/step-1e-9)*step;
  const values=Array.from({length:Math.min(10,Math.max(2,Math.round((last-first)/step)+1))},(_,i)=>first+step*i);
  return {lo:first,hi:Math.max(last,first+step),values};
}
function short(value,n){return value.length<=n?value:value.slice(0,n-1)+"…";}
function graphSheet(v) {
  const w=680,h=360,p=canvas(w,h,v),left=75,right=646,top=35,bottom=295;
  const data=v.series.flatMap(s=>s.points).concat(v.marks.map(m=>[m.x,m.y]));
  const xx=data.map(p=>p[0]),yy=data.map(p=>p[1]),show=v.scale==="numeric";
  const xr=ticks(Math.min(...xx),Math.max(...xx)),yr=ticks(Math.min(...yy),Math.max(...yy));
  const X=n=>left+(n-xr.lo)/(xr.hi-xr.lo)*(right-left),Y=n=>bottom-(n-yr.lo)/(yr.hi-yr.lo)*(bottom-top);
  for(const t of xr.values){const x=X(t);line(p,x,top,x,bottom,{stroke:grid,"stroke-dasharray":"2 5"});if(show)txt(p,x,bottom+20,fmt(t),{"text-anchor":"middle","font-size":12,"data-tick":"x","data-value":t});}
  for(const t of yr.values){const y=Y(t);line(p,left,y,right,y,{stroke:grid,"stroke-dasharray":"2 5"});if(show)txt(p,left-10,y+4,fmt(t),{"text-anchor":"end","font-size":12,"data-tick":"y","data-value":t});}
  if(xr.lo<0&&xr.hi>0)line(p,X(0),top,X(0),bottom,{stroke:"#95a6a4"});
  if(yr.lo<0&&yr.hi>0)line(p,left,Y(0),right,Y(0),{stroke:"#95a6a4"});
  line(p,left,top,left,bottom);line(p,left,bottom,right,bottom);
  txt(p,left,21,short(v.yLabel,48),{"font-weight":650,"data-axis":"y"});
  txt(p,(left+right)/2,344,short(v.xLabel,55),{"font-weight":650,"text-anchor":"middle","data-axis":"x"});
  const styles=["","", "8 4","3 5","12 4 2 4","2 3"];
  v.series.forEach((s,i)=>{
    const color=palette[i%palette.length], coords=s.points.map(([x,y])=>[X(x),Y(y)]);
    const g=add(p,"g",{"data-series":s.name});add(g,"title",{},s.name);
    if(!s.scatter)path(g,coords.map(([x,y],i)=>(i?"L":"M")+x.toFixed(2)+" "+y.toFixed(2)).join(" "),{stroke:color,"stroke-width":3.1,"stroke-dasharray":styles[i]||"none"});
    if(show && coords.length>20 && !s.scatter){
      // A single hit area follows the line. The nearest actual sample is resolved only on interaction.
      const hit=path(g,coords.map(([x,y],j)=>(j?"L":"M")+x.toFixed(2)+" "+y.toFixed(2)).join(" "),
        {stroke:"transparent","stroke-width":14,"pointer-events":"stroke","data-curve":i});
      hit.plotSamples=coords;
    }else if(show)for(const [j,[x,y]] of coords.entries()){
      const dot=add(g,"g",{"data-point":j,"data-line":i});
      add(dot,"circle",{cx:x,cy:y,r:8,fill:"transparent"});
      add(dot,"circle",{cx:x,cy:y,r:3.5,fill:color,stroke:paper,"stroke-width":1});
    }
  });
  const equilibria=v.scale==="illustrative" && v.marks.length<=2 && v.marks.every(m=>/^E[₀₁]$/.test(m.name));
  if(equilibria)for(const m of v.marks){
    const suffix=m.name.slice(1);
    txt(p,left-9,Y(m.y)+4,"P"+suffix,{"text-anchor":"end","font-size":13});
    txt(p,X(m.x),bottom+20,"Q"+suffix,{"text-anchor":"middle","font-size":13});
  }
  const placed=[];
  v.marks.forEach((m,i)=>{
    const x=X(m.x),y=Y(m.y),g=add(p,"g",{"data-mark":m.name,"data-mark-index":i});
    path(g,"M"+left+" "+y+"H"+x+"V"+bottom,{stroke:dim,"stroke-dasharray":"3 5","stroke-width":1.2,"pointer-events":"none"});
    add(g,"circle",{cx:x,cy:y,r:11,fill:"transparent"});
    add(g,"circle",{cx:x,cy:y,r:4.8,fill:ink,stroke:paper,"stroke-width":2});
    const label=short(m.name,18),length=label.length*8.2;
    const candidates=[[10,-11],[10,21],[-length-12,-10],[-length-12,21],[14,-26]];
    let pos=[x+10,y-11];
    for(const [dx,dy] of candidates){
      const tx=x+dx,ty=y+dy;
      if(tx<left||tx+length>right||ty<top||ty>bottom||placed.some(([lx,ly,lw])=>tx<lx+lw+4&&lx<tx+length+4&&Math.abs(ty-ly)<17))continue;
      pos=[tx,ty];break;
    }
    placed.push([...pos,length]);txt(g,pos[0],pos[1],label,{"font-weight":750,"paint-order":"stroke",stroke:paper,"stroke-width":4});
    add(g,"title",{},m.name+(show?" · "+fmt(m.x)+", "+fmt(m.y):""));
  });
  return p;
}
// Coordinates describe a skeleton in profile: head, shoulder, hip and four
// elbow/hand or knee/foot chains. Mirroring the whole body mirrors its gestures.
const bones={
  stand: [[1,-53],[0,-35],[-1,-6],[-11,-20,-8,-4],[9,-22,9,-4],[-7,12,-10,30],[7,12,12,30]],
  walk: [[5,-54],[2,-35],[-2,-6],[-13,-19,-21,-22],[14,-22,24,-30],[-13,8,-23,25],[11,10,21,30]],
  run: [[11,-56],[5,-37],[-5,-8],[-10,-31,-20,-40],[16,-22,26,-38],[-13,5,-29,-2],[12,0,24,22]],
  sit: [[1,-49],[-1,-31],[-5,-3],[-12,-15,-1,-7],[9,-15,24,-6],[14,-1,16,22],[24,0,26,24]],
  point: [[4,-55],[1,-36],[-2,-6],[-12,-23,-9,-5],[17,-36,37,-41],[-10,12,-15,30],[6,12,15,30]],
  think: [[3,-54],[0,-35],[-1,-6],[-13,-17,6,-17],[15,-24,7,-42],[-8,12,-10,30],[6,12,13,30]],
  offer: [[6,-53],[1,-34],[-5,-6],[-7,-20,14,-22],[18,-21,33,-25],[-12,13,-17,30],[4,12,12,30]],
  receive: [[4,-52],[0,-34],[-3,-6],[6,-19,29,-17],[15,-26,33,-34],[-9,12,-16,30],[7,11,13,30]],
  carry: [[5,-54],[1,-35],[-3,-6],[3,-16,20,-16],[16,-21,29,-22],[-12,12,-20,29],[6,10,15,29]],
  reach: [[9,-59],[2,-39],[-4,-7],[-13,-25,-11,-11],[16,-49,27,-65],[-10,11,-16,28],[9,8,18,22]],
  jump: [[2,-61],[0,-43],[1,-15],[-13,-49,-21,-64],[15,-51,23,-65],[-16,-1,-25,-11],[14,-2,23,-14]],
  wave: [[3,-54],[0,-35],[-2,-6],[-10,-21,-10,-6],[15,-43,17,-62],[-8,12,-12,30],[7,12,12,30]],
  push: [[14,-52],[7,-34],[-6,-7],[16,-25,33,-30],[23,-35,35,-41],[-19,8,-29,24],[6,7,12,28]],
  read: [[8,-48],[1,-32],[-4,-6],[-6,-17,9,-20],[15,-19,22,-29],[-8,10,-12,29],[6,10,11,29]],
  celebrate:[[0,-55],[0,-36],[-1,-6],[-13,-46,-22,-61],[14,-48,19,-64],[-9,12,-16,30],[9,12,17,30]]
};
function figure(p,a,x,y,scale,color){
  const g=add(p,"g",{transform:"translate("+x+" "+y+") scale("+(a.facing==="left"?-scale:scale)+" "+scale+")","data-actor":a.name,"data-pose":a.pose,"data-facing":a.facing});
  const [head,shoulder,hip,backArm,frontArm,backLeg,frontLeg]=bones[a.pose];
  add(g,"title",{},a.name+" · "+a.pose);
  function limb(start,points,stroke,leg=false){
    const [jx,jy,ex,ey]=points;
    path(g,"M"+start.join(" ")+" Q"+((start[0]+jx)/2+1)+" "+((start[1]+jy)/2)+" "+jx+" "+jy+" L"+ex+" "+ey,{stroke,"stroke-width":3.2});
    if(leg)path(g,"M"+ex+" "+ey+" q3 2 8 0",{stroke,"stroke-width":3});
    else add(g,"circle",{cx:ex,cy:ey,r:1.9,fill:stroke});
  }
  limb(hip,backLeg,"#677278",true);limb(shoulder,backArm,"#677278");
  path(g,"M"+hip.join(" ")+" Q"+(shoulder[0]-3)+" "+(shoulder[1]+13)+" "+shoulder.join(" ")+" L"+head[0]+" "+(head[1]+8),{"stroke-width":4});
  limb(hip,frontLeg,ink,true);
  add(g,"ellipse",{cx:head[0],cy:head[1],rx:9.6,ry:10.7,fill:paper,stroke:ink,"stroke-width":2.8,transform:"rotate(8 "+head.join(" ")+")"});
  add(g,"circle",{cx:head[0]+4.5,cy:head[1]-1.5,r:1.15,fill:ink});
  path(g,"M"+(head[0]+4)+" "+(head[1]+4)+" q2 1 4 -1",{"stroke-width":1.05});
  path(g,"M"+(shoulder[0]-3)+" "+(shoulder[1]+4)+" l7 2",{stroke:color,"stroke-width":3.8});
  limb(shoulder,frontArm,ink);
  if(a.pose==="point"){const [,,ex,ey]=frontArm;path(g,"M"+ex+" "+ey+" l5 -2",{"stroke-width":2});}
  if(a.pose==="run"||a.pose==="jump")path(g,"M-31 -33 l-8 1 M-26 -26 l-7 2",{stroke:color,"stroke-width":1.4});
}
function prop(p,name,x,y) {
  if(name==="none")return;
  const g=add(p,"g",{transform:"translate("+x+" "+y+")","data-prop":name,stroke:ink,"stroke-width":1.8,"stroke-linejoin":"round","stroke-linecap":"round",fill:"#edddba"});
  const P=(d,o={})=>add(g,"path",{d,...o}),R=(x,y,width,height,o={})=>add(g,"rect",{x,y,width,height,rx:2,...o});
  switch(name){
    case "book":P("M-14 -8 Q-7 -11 0 -6 Q7 -11 15 -8 L13 8 Q6 6 0 11 Q-7 7 -14 8 Z",{fill:"#bcd6cf"});P("M0 -6 V10 M-11 -5 l7 2 M4 -3 l7 -2",{fill:"none"});break;
    case "coins":for(let i=0;i<3;i++){const y=7-i*4;add(g,"ellipse",{cx:-3,cy:y,rx:11,ry:4,fill:"#e6bd65"});}add(g,"ellipse",{cx:10,cy:2,rx:5.8,ry:8,fill:"#f3d586",transform:"rotate(18 10 2)"});break;
    case "box":P("M-13 -7 L0 -14 L15 -7 V9 L1 16 L-13 8 Z M-13 -7 L1 0 L15 -7 M1 0 V16");break;
    case "ball":add(g,"circle",{cx:0,cy:0,r:11,fill:"#eeb59c"});P("M-10 4 Q0 0 3 -10 M0 10 Q4 3 11 2",{fill:"none"});break;
    case "desk":case "bench":R(-24,-3,48,6);P("M-20 4 v15 M20 4 v15",{fill:"none"});break;
    case "board":R(-24,-20,48,35,{fill:"#c8d8cf"});P("M-17 19 l-6 10 M17 19 l6 10 M-14 6 l9 -10 7 4 10 -11",{fill:"none"});break;
    case "clock":add(g,"circle",{cx:0,cy:0,r:14,fill:"#f1ddad"});P("M0 -9 V0 L7 4",{fill:"none"});break;
    case "bag":R(-11,-8,22,24,{rx:5,fill:"#c1cdd7"});P("M-5 -8 q0 -12 10 0 M-6 5 h12",{fill:"none"});break;
    case "plant":P("M-10 3 H10 L6 15 H-6 Z");P("M0 3 q1 -12 0 -22 M0 -5 q-13 -1 -13 -11 q11 0 13 11 M1 -9 q2 -15 15 -15 q-1 10 -15 15",{fill:"#a2b69a"});break;
    case "flag":P("M-8 16 v-34 m0 0 q9 -5 22 1 l-6 6 5 6 q-13 -5 -21 -1",{fill:"#e8aa8f"});break;
  }
}
function arrow(p,x,y,direction){
  if(direction==="none")return;
  const angle={right:0,left:180,up:-90,down:90,both:0}[direction];
  const g=add(p,"g",{transform:"translate("+x+" "+y+") rotate("+angle+")","data-motion":direction});
  path(g,"M-14 0 Q0 -3 14 0 M8 -5 L15 0 L8 4",{stroke:"#a75235","stroke-width":1.85});
  if(direction==="both")path(g,"M-8 -4 L-15 0 L-8 5",{stroke:"#a75235","stroke-width":1.85});
}
function comicSheet(v,turn,index) {
  const w=350, actorX={left:84,right:264}, speaker=turn.speaker;
  const words=turn.text.trim().split(/\s+/u);
  const measure=document.createElement("canvas").getContext("2d");
  measure.font="16px system-ui, sans-serif";
  const lines=[];
  let row="";
  for(const word of words){
    const joined=row?row+" "+word:word;
    if(measure.measureText(joined).width<=267){row=joined;continue;}
    if(row){lines.push(row);row="";}
    for(const ch of word){if(row&&measure.measureText(row+ch).width>267){lines.push(row);row="";}row+=ch;}
  }
  if(row)lines.push(row);
  const box=22+lines.length*21, base=box+101, h=base+46;
  const p=canvas(w,h,{title:v.title+", panel "+(index+1),summary:v[speaker]+": "+turn.text,takeaway:""});
  p.dataset.speaker=v[speaker];
  const bubble=add(p,"g",{"data-bubble":speaker}), color=speaker==="left"?palette[0]:palette[1];
  const x=speaker==="left"?16:36,anchor=actorX[speaker];
  add(bubble,"rect",{x,y:10,width:298,height:box,rx:15,fill:"#fffdf6",stroke:color,"stroke-width":1.7});
  path(bubble,"M"+(anchor-9)+" "+(box+9)+" l10 15 8 -15",{stroke:color,fill:"#fffdf6","stroke-width":1.8});
  lines.forEach((value,i)=>txt(bubble,x+15,36+i*21,value,{"font-size":16}));
  for(const side of ["left","right"]){
    const xpos=actorX[side],speaks=speaker===side,pose=poses.includes(turn.poses?.[side])?turn.poses[side]:speaks?(index%3===0?"wave":index%3===1?"point":"offer"):(index%2?"stand":"think");
    add(p,"ellipse",{cx:xpos,cy:base+24,rx:23,ry:2,fill:"#d0ccba"});
    figure(p,{name:v[side],pose,facing:side==="left"?"right":"left"},xpos,base,.8,side==="left"?palette[0]:palette[1]);
    const cap=txt(p,xpos,base+40,v[side],{"text-anchor":"middle","font-size":12,"font-weight":speaks?740:500,fill:speaks?color:dim});
    if(measure.measureText(v[side]).width>157){cap.setAttribute("textLength","145");cap.setAttribute("lengthAdjust","spacingAndGlyphs");}
  }
  return p;
}

function stickSheet(v,panel,index){
  const n=panel.actors.length,rows=n>6?2:1,cols=Math.ceil(n/rows);
  const w=n>3?cols*92+20:300,h=rows===1?196:340,p=canvas(w,h,{title:v.title+", panel "+(index+1),summary:panel.caption,takeaway:""});
  for(let y=31;y<h-10;y+=23)line(p,8,y,w-8,y,{stroke:"#e1e2d5","stroke-width":.7});
  const base=116,smallXs=n===1?[136]:n===2?[75,225]:[50,150,250];
  panel.actors.forEach((a,i)=>{
    const row=Math.floor(i/cols),widthOfRow=Math.min(cols,n-row*cols);
    const x=n<=3?smallXs[i]:(w-widthOfRow*92)/2+46+(i%cols)*92;
    const size=n>3?1.12:n===3?.82:.98;
    const scale=/^(?:child|kid|boy|girl|son|daughter|baby|toddler)(?: \d+)?$/i.test(a.name)?size*.75:size;
    const ground=base+size*31+row*146;
    add(p,"ellipse",{cx:x,cy:ground,rx:23*scale,ry:2.4,fill:"#b2b7a6",opacity:.45});
    figure(p,a,x,ground-scale*31,scale,palette[i%palette.length]);
    const name=txt(p,x,174+row*146,short(a.name,16),{"text-anchor":"middle","font-size":13,"font-weight":600});
    if(n>3&&name.textContent.length>11){name.setAttribute("textLength","81");name.setAttribute("lengthAdjust","spacingAndGlyphs");}
  });
  const solo=panel.actors[0],dir=solo.facing==="left"?-1:1;
  const middle=n>3?10+Math.floor(cols/2)*92:150;
  let px=n===1?smallXs[0]+dir*37:n===3?197:middle, py=base-26;
  if(["bench","desk"].includes(panel.prop)){py=base+1;px=n===1?smallXs[0]+(panel.prop==="desk"?dir*30:0):middle;}
  if(panel.prop==="board"||panel.prop==="plant")px=n===1?smallXs[0]+dir*61:px;
  prop(p,panel.prop,px,py);
  arrow(p,n===1?smallXs[0]+dir*55:middle,base-59,panel.motion);
  return p;
}
const html=(tag,content,cls)=>{const el=document.createElement(tag);if(content)el.textContent=content;if(cls)el.className=cls;return el;};
function legend(v) {
  const list=html("ul",null,"plot-legend");
  v.series.forEach((s,i)=>{const li=html("li"),swatch=html("i");
    swatch.style.borderColor=palette[i%palette.length];swatch.style.borderTopStyle=i>1?"dashed":"solid";
    li.append(swatch,document.createTextNode(s.name));list.append(li);});
  return list;
}
function download(v,svgs) {
  let width=680, offset=46;
  const root=S("svg",{xmlns:svgNS,width,"font-family":"system-ui, sans-serif"});
  const lines=(value,x=18,size=15)=>{
    let row="";
    for(const word of value.split(/\s+/)){
      if((row+" "+word).length>Math.floor(85*15/size) && row){txt(root,x,offset,row,{"font-size":size});offset+=size*1.5;row="";}
      row+=(row?" ":"")+word;
    }
    if(row){txt(root,x,offset,row,{"font-size":size});offset+=size*1.6;}
  };
  lines(v.title,18,23); if(v.summary)lines(v.summary);
  svgs.forEach((sheet,i)=>{
    const clone=sheet.cloneNode(true),bounds=sheet.viewBox.baseVal,h=Math.round(width*bounds.height/bounds.width);
    clone.setAttribute("x","0");clone.setAttribute("y",offset);clone.setAttribute("width",width);clone.setAttribute("height",h);root.append(clone);offset+=h+14;
    if(v.layout==="stick")lines(v.panels[i].caption);
  });
  if(v.layout==="graph")v.series.forEach((s,i)=>{line(root,20,offset-5,42,offset-5,{stroke:palette[i%palette.length],"stroke-width":3,"stroke-dasharray":i>1?"6 3":"none"});lines(s.name,50);});
  if(v.takeaway)lines(v.takeaway);
  root.setAttribute("height",offset+12);root.setAttribute("viewBox","0 0 "+width+" "+(offset+12));root.prepend(S("rect",{width:"100%",height:"100%",fill:paper}));
  const blob=new Blob([new XMLSerializer().serializeToString(root)],{type:"image/svg+xml;charset=utf-8"});
  const url=URL.createObjectURL(blob),link=html("a");link.download=(v.title.replace(/[^\p{L}\p{N} -]/gu,"").trim().slice(0,70)||"TD drawing")+".svg";link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function renderDrawing(parent,v){
  const fig=html("figure",null,"concept-visual drawing-figure");fig.dataset.layout=v.layout;
  const head=html("figcaption");head.append(html("h3",v.title));if(v.summary)head.append(html("p",v.summary));fig.append(head);
  const sheets=[];
  if(["dish","meal","scene","portion","data-bars","animals","sketch","animal-portrait"].includes(v.layout)){
    const renderSheet= {dish:dishSheet,meal:mealSheet,scene:sceneSheet,portion:portionSheet,"data-bars":barSheet,animals:animalSheet,sketch:sketchSheet,"animal-portrait":portraitSheet}[v.layout];
    const sheet=renderSheet(v,{canvas,add});
    fig.append(sheet);sheets.push(sheet);
    if(v.layout==="sketch")fig.append(html("small","Basic shape sketch. For a more detailed drawing, choose Local image in Moon.","sketch-format-note"));
  }else if(v.layout==="graph"){
    const plot=graphSheet(v);fig.append(plot,legend(v));sheets.push(plot);
  } else if(v.layout==="dialogue"){
    const panels=html("div",null,"drawing-panels dialogue-panels");
    for(const [i,turn] of v.lines.entries()){
      const sheet=comicSheet(v,turn,i),cell=html("div");cell.append(sheet);panels.append(cell);sheets.push(sheet);
    }
    fig.append(panels);
  } else if(v.layout==="stick"){
    const panels=html("div",null,"drawing-panels");
    for(const [i,item] of v.panels.entries()){
      const cell=html("div"),sheet=stickSheet(v,item,i);if(item.actors.length>3)cell.className="group-scene";cell.append(sheet,html("p",item.caption));panels.append(cell);sheets.push(sheet);
    }
    fig.append(panels);
  }
  if(v.takeaway)fig.append(html("p",v.takeaway,"visual-takeaway"));
  if(sheets.length){const save=html("button","Save drawing","drawing-save");save.type="button";save.title="Download this drawing as an SVG";save.onclick=()=>download(v,sheets);fig.append(save);}
  parent.replaceChildren(fig);
}
