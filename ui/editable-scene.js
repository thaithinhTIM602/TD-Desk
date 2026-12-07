import {composition,centerObjects} from "./scene-composition.js";
import {pictureCommand} from "./request-language.js";
import {objects,fruitKinds,paint,settings,skies,simple,numberWords,numberPattern,amount} from "./scene-catalog.js";
import {wildlife,needsAnimalPortrait} from "./animal-scenes.js";

const names = new Map();
for(const [kind,aliases] of Object.entries({...wildlife,...objects}))
  for(const word of aliases){const name=simple(word);if(!names.has(name))names.set(name,kind);}
const terms=new RegExp("\\b(?:"+[...names.keys()].sort((a,b)=>b.length-a.length).join("|")+")\\b","g");
const colors=Object.keys(paint).join("|");
const modifiers=new RegExp("\\b("+numberPattern+")\\s+(?:(?:"+colors+"|small|big|large|little|ripe|fresh)\\s+)*$");
const colorBefore=new RegExp("\\b("+colors+")\\s*$");
const edits=/^(?:(?:please|now|then|also|and|can you|could you|would you)[, ]+)*(?:move|put|place|shift|arrange|line up|line|group|add|include|remove|delete|take away|replace|swap|change|turn|make|colou?r|paint|recolou?r|switch|clear|take out|leave out)\b/i;
const draw=/\b(?:draw|sketch|illustrate|paint|depict|doodle|visuali[sz]e|picture|illustration|drawing|scene|show me)\b/i;
const nonLiteral=/\b(?:supply|demand|price (?:floor|ceiling)|opportunity cost|graph|chart|concept map|family tree|food (?:web|chain)|life cycle|process|production possibilities|anatomy|equilibrium|diagram|compare|timeline|storyboard|comic|conversation|dialogue)\b/i;
const fromSource=/\b(?:according to|based on|from|using|in)\s+(?:the |my |this |attached |uploaded )*(?:notes?|files?|passages?|slides?|source|photo|image|readings?)\b/i;
const settingWords={desk:/\b(?:on|at|over|upon) (?:top of )?(?:(?:a|the|my|his|her|their) )?(?:study |office |school )?desk\b(?! lamp)/,station:/\b(?:(?:train|railway|railroad) )?(?:station|platform)\b/,farm:/\b(?:farm|orchard|farmland)\b/,park:/\bpark\b/,beach:/\bbeach\b/,street:/\b(?:street|road)\b/,room:/\b(?:room|bedroom|classroom)\b/,table:/\b(?:on|at|over|upon) (?:top of )?(?:(?:a|the|my|his|her|their) )?(?:dining |kitchen )?table\b/,landscape:/\b(?:sky|landscape|weather|countryside)\b/};
const weatherWords={rain:/\b(?:rain|raining|rainy|rainstorm|showers)\b/,snow:/\b(?:snow|snowing|snowy|snowfall)\b/,sunny:/\b(?:sunny|sunshine|sunlight|sun)\b/,cloudy:/\b(?:cloudy|overcast)\b/,clear:/\b(?:clear sky|clear weather)\b/};
const foodKinds = new Set(Object.keys(objects).slice(0,Object.keys(objects).indexOf("laptop")));
const gearKinds=new Set(["laptop","notebook","book","lamp","phone","calculator","pencil","backpack"]);
const animalPortrait=q=>needsAnimalPortrait(q.replace(/\bcomputer (?:mouse|mice)\b/g,""));
const skyFor=q=>Object.keys(weatherWords).find(key=>weatherWords[key].test(q));
const placeFor=q=>Object.keys(settingWords).find(key=>settingWords[key].test(q));
const known = kind=>Object.hasOwn(objects,kind)||Object.hasOwn(wildlife,kind);
export const objectName=kind=>objects[kind]?.[0]||wildlife[kind]?.[0]||"item";
const firstLine = v=>({paper:"A sketch",table:"At the table",desk:"Study desk",station:"At the station",farm:"At the farm",park:"In the park",street:"On the street",beach:"At the beach",room:"Indoors",landscape:"A landscape"})[v.setting];
const defaultCols=[3,1,5,2,4,0,6];
const sideCols={left:[0,1,2],right:[6,5,4],middle:[3,2,4],any:defaultCols};
export const sceneX=slot=>55+(slot%7)*95;
export const sceneY=slot=>[197,275,117][Math.floor(slot/7)];
function pickSlot(items,side="any",near){
  let pool=sideCols[side]||defaultCols;
  if(near!=null){const ref=near%7;pool=pool.filter(c=>side==="left"?c<ref:side==="right"?c>ref:true).sort((a,b)=>Math.abs(a-ref)-Math.abs(b-ref));}
  for(const row of [0,1,2])for(const col of pool){const slot=row*7+col;if(!items.some(e=>e.slot===slot&&!e.parent))return slot;}
  return -1;
}
function relativeSlot(items,relation,anchor,moving=null){
  const open=slot=>slot>=0&&slot<21&&!items.some(e=>e!==moving&&!e.parent&&e.slot===slot);
  const col=anchor.slot%7,row=Math.floor(anchor.slot/7),ay=sceneY(anchor.slot);
  let candidates=[];
  if(/^(?:left of|right of)$/.test(relation)){
    const direction=relation==="left of"?-1:1;
    for(let distance=1;distance<7;distance++)candidates.push(row*7+col+direction*distance);
  }else if(/^(?:above|below|under|underneath|beneath)$/.test(relation)){
    const above=relation==="above";
    candidates=[0,1,2].map(r=>r*7+col).filter(slot=>slot!==anchor.slot&&(above?sceneY(slot)<ay:sceneY(slot)>ay)).sort((a,b)=>Math.abs(sceneY(a)-ay)-Math.abs(sceneY(b)-ay));
  }else{
    for(let distance=1;distance<7;distance++)candidates.push(row*7+col-distance,row*7+col+distance);
  }
  const exact=candidates.find(open);if(exact!=null)return exact;
  const all=Array.from({length:21},(_,slot)=>slot).filter(open).sort((a,b)=>{
    const adx=Math.abs(a%7-col),bdx=Math.abs(b%7-col),ady=Math.abs(sceneY(a)-ay),bdy=Math.abs(sceneY(b)-ay);
    return adx+ady/95-(bdx+bdy/95);
  });
  return all[0]??-1;
}
const ordinal=/\b(first|second|third|last)\b/;
function scan(raw){
  // A train station is a place. A separate train still counts as a subject.
  const q=simple(raw).replace(/\b(train|railway|railroad) station\b/g,m=>m.replace(/^[^ ]+/g,t=>" ".repeat(t.length)));
  const matches=[...q.matchAll(terms)];
  const found=matches.filter((m,i)=>!(m[0]==="orange" && matches[i+1] && /^\s+$/.test(q.slice(m.index+m[0].length,matches[i+1].index))));
  const subjects=found.filter(m=>!(["obj_desk","tabletop"].includes(names.get(m[0])) && /\b(?:on|at|over|upon) (?:top of )?(?:(?:a|the|my|his|her|their) )?$/.test(q.slice(0,m.index))));
  return subjects.map((m,i)=>{
    const before=q.slice(i?subjects[i-1].index+subjects[i-1][0].length:0,m.index);
    const after=q.slice(m.index+m[0].length,subjects[i+1]?.index??q.length);
    const kind=names.get(m[0]),specific=before.match(modifiers);
    const paired=["obj_eyeglasses","obj_sunglasses","obj_goggles","obj_binoculars","obj_scissors","obj_headphones","obj_pants"].includes(kind);
    const isPlural=(!paired || /^pairs of /.test(m[0])) && m[0]!==simple(objectName(kind)) && (/(?:s|men|children|people)$/.test(m[0])||kind==="person"&&m[0]==="people");
    const side=after.match(/^\s+(?:(?:on|at|to|in)\s+)?(?:the\s+)?(left|right|middle|center)\b/)?.[1];
    return {kind,at:m.index,end:m.index+m[0].length,count:specific?(paired && specific[1]==="a pair of"?1:amount(specific[1])):isPlural?2:1,numbered:!!specific,side:side==="center"?"middle":side||"any",color:before.match(colorBefore)?.[1]||"",order:before.match(ordinal)?.[1]||""};
  });
}
function fitsBowl(items){
  return items.filter(item=>item?.kind==="bowl").length===1 && items.every(item=>item?.kind==="bowl" || fruitKinds.has(item?.kind));
}
const bowlOfFruit=/\b(?:(?:fruit|fruits) bowls?|bowls? (?:of|with|filled with|full of|containing)|in(?:side)? (?:a|the) bowl)\b/;
// Protect changeable names such as “passion fruit” before expanding a generic fruit bowl.
const fruitCompounds=new Map([...fruitKinds].flatMap(kind=>objects[kind]
  .filter(alias=>/ fruits?$/.test(alias))
  .map(alias=>[alias,kind])));
const compoundNames=new RegExp("\\b(?:"+[...fruitCompounds.keys()].sort((a,b)=>b.length-a.length).join("|")+")\\b","g");
function fruitWording(raw) {
  // Generic fruit gets a small assortment. A named list supplies its own contents.
  raw=raw.replace(compoundNames,name=>{
    const compact=name.replace(/ /g,"");
    return names.has(compact)?compact:objects[fruitCompounds.get(name)][0];
  });
  if(!/\bfruits?\b/.test(raw))return raw;
  const named=scan(raw).some(item=>fruitKinds.has(item.kind));
  const assortment=named?"":"a banana, an apple and a bunch of grapes";
  return raw.replace(/\b(?:mixed |assorted )?fruits? bowls?\b/g,named?"bowl":"bowl of "+assortment)
    .replace(/\b(?:(?:mixed|assorted|some|fresh) )*fruits?\b(?=\s*(?:$|[,.!?;&]|(?:and|with|on|in|at|next|beside|near|inside|please)\b))/g,assortment);
}
export function bareSceneSubject(raw){
  const q=composition(simple(raw).trim()).text.trim();
  if(!q || q.includes("?") || q.includes("\n"))return false;
  const text=q.replace(new RegExp("^(?:(?:"+numberPattern+"|the|some|fresh|ripe|simple|small|large|"+colors+")\\s+)+"),"");
  return (/^(?:mixed |assorted )?fruits?\b/.test(text) || scan(text)[0]?.at===0) && !unknownWords(fruitWording(q));
}
export function fruitRequest(raw,preference,previous){
  const q=simple(raw);
  const list=scan(q);
  if(!/\bfruits?\b/.test(q) && !list.some(item=>fruitKinds.has(item.kind)))return null;
  if(list.some(item=>foodKinds.has(item.kind) && !fruitKinds.has(item.kind) && !["bowl","plate"].includes(item.kind)))return null;
  return sceneRequest(raw,preference,previous);
}
function info(v){
  const counts=new Map();
  for(const item of v.items){const key=(item.color?item.color+" ":"")+objectName(item.kind);counts.set(key,(counts.get(key)||0)+1);}
  const groups=[...counts].map(([name,n])=>n===1?name:name+" × "+n);
  return {...v,title:v.arrangement==="fruit-bowl"?"Fruit bowl":v.setting==="paper"&&groups.length&&groups.length<=3?groups.join(" and ").replace(/^./,c=>c.toUpperCase()):firstLine(v),summary:groups.join(" · ")+(v.weather!=="clear"?(groups.length?" · ":"")+v.weather:""),takeaway:""};
}
export function validScene(v){
  if(v?.layout!=="scene"||!settings.includes(v.setting)||!skies.includes(v.weather)||typeof v.title!=="string"||!v.title.trim()||v.title.length>180||typeof v.summary!=="string"||v.summary.length>1200||v.takeaway!==""||!Array.isArray(v.items)||v.items.length>22||!Number.isSafeInteger(v.nextId)||v.nextId<1)return false;
  if(v.arrangement==="fruit-bowl"){if(!fitsBowl(v.items))return false;}
  else if(v.arrangement!=null && (v.arrangement!=="desk-with-chair" || v.items.length!==2 || !["obj_desk","obj_chair"].every(k=>v.items.some(e=>e.kind===k))))return false;
  const ids=new Set(),slots=new Set();
  for(const e of v.items){
    if(!e||!known(e.kind)||!Number.isSafeInteger(e.id)||e.id<1||e.id>=v.nextId||ids.has(e.id)||!Number.isInteger(e.slot)||e.slot<0||e.slot>=21||typeof e.color!=="string"||e.color!==""&&!Object.hasOwn(paint,e.color))return false;
    if(e.parent!=null){
      if(!["lime","lemon"].includes(e.kind)||!v.items.some(p=>p.id===e.parent&&!p.parent&&p.slot===e.slot)||v.items.some(p=>p!==e&&p.parent===e.parent))return false;
    }else if(slots.has(e.slot))return false; else slots.add(e.slot);
    ids.add(e.id);
  }
  return true;
}
function requestHelp(message){return {issue:message};}
export const sceneRevision=(q,previous)=>previous==="scene" && !nonLiteral.test(q) && edits.test(simple(q));
function addItems(v,entries){
  for(const e of entries){
    if(e.count<1||e.count>21||e.count+v.items.length>22)return "This drawing has room for 21 separate objects and one garnish. A smaller count will fit.";
    for(let i=0;i<e.count;i++){
      const p=e.garnish&&v.items.find(it=>["pho","rice","noodles","tea","water","juice","icedcoffee"].includes(it.kind)&&!v.items.some(x=>x.parent===it.id));
      const slot=p?p.slot:e.relative?relativeSlot(v.items,e.relative.relation,e.relative.anchor):pickSlot(v.items,e.side);
      if(slot<0)return "There is no more space in that part of the drawing. Try another position or a smaller count.";
      v.items.push({id:v.nextId++,kind:e.kind,color:e.color||"",slot,...(p?{parent:p.id}:{})});
    }
  }
  return "";
}
const ignored=/\b(?:a|an|the|some|my|of|for|in|one|with|and|also|or|beside|alongside|next|to|left|right|on|at|by|side|middle|center|foreground|background|draw|sketch|paint|illustrate|visualize|depict|doodle|picture|illustration|drawing|scene|show|give|create|make|me|please|can|could|would|you|i|want|like|simple|small|big|large|little|new|everyday|matching|wooden|stick|figure|figures|style|line|art|cartoon|sitting|standing|waiting|arriving|parked|growing|holding|facing|under|underneath|beneath|above|below|next|near|over|day|pair|dozen|few|plus|fresh|ripe|single|between|there|are|is|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|clear|sky)\b/g;
function unknownWords(q){
  let rest=composition(simple(q)).text.replace(terms," ");
  for(const p of [...Object.values(settingWords),...Object.values(weatherWords)])rest=rest.replace(new RegExp(p.source,"g")," ");
  rest=rest.replace(new RegExp("\\b(?:"+colors+"|study desk|desk|station|farm|platform|plus)\\b","g")," ").replace(ignored," ").replace(/[\d\s\p{P}\p{S}]/gu,"");
  return rest.length>0;
}
function matches(v,e,phrase){
  let choices=v.items.filter(it=>it.kind===e.kind);
  if(!choices.length && e.kind==="coffee")choices=v.items.filter(it=>it.kind==="icedcoffee");
  if(!choices.length && e.kind==="tree")choices=v.items.filter(it=>it.kind.endsWith("tree"));
  if(e.order){const index={first:0,second:1,third:2,last:choices.length-1}[e.order];return choices.slice(index,index+1);}
  if(e.numbered||/\bone\b/.test(phrase))return choices.slice(0,e.count);
  return choices;
}
function editScene(q,previous){
  const v={...previous,items:previous.items.map(e=>({...e}))};
  const chunks=q.trim().replace(/[.!?]+$/,"").split(/(?:[;,]\s*|\s+(?:and(?: then)?|then)\s+)(?=(?:please\s+)?(?:move|put|place|shift|add|include|remove|delete|take|replace|swap|change|turn|make|colou?r|paint|recolou?r|switch|clear|leave)\b)/);
  for(const chunk of chunks){
    let action=chunk.replace(/^(?:(?:please|now|then|also|and|can you|could you|would you)[, ]+)*/,"");
    if(/^(?:move|shift|put|place|make|paint|colou?r|recolou?r|turn|change) it\b/.test(action) && !skyFor(action)){
      if(v.items.length!==1)return requestHelp("Which object do you mean? Name the item so the rest of the drawing stays in place.");
      action=action.replace(/\bit\b/,"the "+objectName(v.items[0].kind));
    }
    const group=/^(?:(?:put|place|arrange|move|group|show) (?:them(?: both)?|both|everything|the (?:fruit|fruits|objects|items)) (.+)|line (?:them|the (?:items|fruit|objects)) up|line up (?:the (?:items|fruit|objects)|both))$/.exec(action);
    if(group){
      const layout=composition(group[1]||"in one row");
      if(layout.clustered && !layout.text.trim()){
        if(v.arrangement||v.items.some(item=>item.parent))return requestHelp("Should the objects keep their current arrangement or be drawn separately in a row?");
        const problem=centerObjects(v.items,layout.singleRow);
        if(problem)return requestHelp(problem);
        continue;
      }
    }
    const list=scan(action),e=list[0], sky=skyFor(action);
    const relation=action.match(/\b(next to|beside|near|left of|right of|above|below|under|underneath|beneath)\b/)?.[1];
    if(sky&&/^(?:make|change|turn|switch|add|clear)/.test(action)&&!e){v.weather=sky;continue;}
    if(/^(add|include|put|place)\b/.test(action)&&(!/^(put|place)\b/.test(action)||!/\b(?:the|my)\b/.test(action.split(/\b(?:on|to|at|in)\b/)[0]))){
      if(!e)return requestHelp("Which object should I add to this scene?");
      if(unknownWords(action.replace(/^(?:add|include|put|place)\s+/,"").replace(/\b(?:more|another|extra)\b/g," ")))return requestHelp("I couldn’t identify every item to add. Name the object you want to put in this scene.");
      let additions=list;
      if(relation&&list[1]){
        const anchor=matches(v,list[1],action)[0];
        if(!anchor)return requestHelp("I couldn’t find the reference object in the drawing.");
        additions=[{...e,relative:{relation,anchor}}];
      }
      const problem=addItems(v,additions);if(problem)return requestHelp(problem);continue;
    }
    if(!e)return requestHelp("Name the item to move, remove, replace or recolor so I can keep the rest of the drawing.");
    const chosen=matches(v,e,action);
    if(!chosen.length||e.numbered&&chosen.length<e.count)return requestHelp("I couldn’t find that many matching objects in the drawing.");
    if(/^(?:move|shift|put|place)\b/.test(action)){
      const other=relation?list[1]:null;
      const anchor=other?matches(v,other,action)[0]:null;
      if(relation&&!anchor)return requestHelp("I couldn’t find the object to use as the position reference.");
      const dir=!relation&&action.match(/\b(left|right|center|middle)\b/);
      if(!relation&&!dir)return requestHelp("Where should I move it: left, center or right?");
      const side=dir&&(dir[1]==="center"?"middle":dir[1]);
      for(const x of chosen){
        const slot=relation?relativeSlot(v.items,relation,anchor,x):pickSlot(v.items.filter(it=>it!==x),side);if(slot<0)return requestHelp("That part of the drawing is full. Try another position.");
        delete x.parent;x.slot=slot;for(const g of v.items)if(g.parent===x.id)g.slot=slot;
      }
    }else if(/^(?:remove|delete|take (?:out|away)|leave out)\b/.test(action)){
      const ids=new Set(chosen.map(x=>x.id));v.items=v.items.filter(x=>!ids.has(x.id)&&!ids.has(x.parent));
    }else if(/^(?:replace|swap|turn|change)\b/.test(action)&&list.length===2&&(!Object.hasOwn(paint,simple(objectName(list[1].kind)))||/^(?:replace|swap)\b|\binto (?:an? |the )/.test(action))){
      for(const x of chosen){x.kind=list[1].kind;x.color=list[1].color||"";if(x.parent&&!["lemon","lime"].includes(x.kind)){delete x.parent;const slot=pickSlot(v.items.filter(it=>it!==x));if(slot<0)return requestHelp("Make room in the drawing first.");x.slot=slot;}}
    }else{
      const shade=action.match(new RegExp("\\b("+colors+")\\b","g"))?.at(-1);
      if(!shade)return requestHelp("Tell me which color to use, or name the object to replace it with.");
      for(const x of chosen)x.color=shade;
    }
  }
  if(v.arrangement==="fruit-bowl" && !fitsBowl(v.items))delete v.arrangement;
  if(v.arrangement==="desk-with-chair" && (v.items.length!==2 || !["obj_desk","obj_chair"].every(k=>v.items.some(e=>e.kind===k)) || /\b(?:move|shift|place|put)\b/.test(q)))delete v.arrangement;
  return {instant:info(v),literalFromPrompt:true};
}
// A dish schema represents a plate, so a meal with furniture, people or
// other scene objects needs the scene renderer or the local image model.
export function includesSceneObjects(raw) {
  return scan(raw).some(entry => !foodKinds.has(entry.kind) && !Object.hasOwn(wildlife,entry.kind));
}
export function sceneRequest(raw,preference,previous){
  if(!["auto","scene","stick"].includes(preference)||fromSource.test(raw))return null;
  const original=simple(raw).trim();
  const inBowl=bowlOfFruit.test(original);
  const grouped=composition(original);
  const expanded=fruitWording(grouped.text);
  const q=inBowl?expanded.replace(/\b(?:filled with|full of|containing)\b/g,"with").replace(/\binside (?=(?:a|the) bowl\b)/g,"in "):expanded;
  if(validScene(previous)&&sceneRevision(original,"scene"))return animalPortrait(original)?requestHelp("That animal needs a separate portrait. Start a drawing with its species, or choose another animal for this scene."):editScene(original,previous);
  if(nonLiteral.test(q)||animalPortrait(q)||!draw.test(q)&&preference!=="scene")return null;
  const list=scan(q),setting=placeFor(q),sky=skyFor(q);
  if(!setting&&!sky&&!list.some(e=>Object.hasOwn(objects,e.kind)&&e.kind!=="person"))return null;
  const deskPair=list.length===2 && list.every(e=>e.count===1 && e.side==="any") && ["obj_desk","obj_chair"].every(k=>list.some(e=>e.kind===k));
  const relation = list.length===2 && list.every(e=>e.count===1 && e.side==="any") &&
    /^\s+(?:(?:directly|right)\s+)?(above|below|under|underneath|beneath)\s+(?:(?:a|an|the|my|one)\s+)?(?:[a-z]+\s+)?$/.exec(q.slice(list[0].end,list[1].at));
  const deskNook=deskPair && /\b(?:with|next to|beside|tucked|under(?:neath)?)\b/.test(q);
  const subjectText=relation?q.slice(0,list[0].end)+" and "+q.slice(list[1].at):deskNook?q.replace(/\b(?:tucked|underneath)\b/g," "):q;
  if(unknownWords(subjectText)||/\b(?:holding|riding|wearing|inside|in front of|behind|underneath)\b/.test(subjectText))return null;
  const fruitOnly=list.length>0 && list.every(e=>fruitKinds.has(e.kind) || e.kind==="bowl") && list.some(e=>fruitKinds.has(e.kind));
  const v={layout:"scene",setting:setting||(fruitOnly?"paper":null)||(list.some(e=>foodKinds.has(e.kind))?"table":list.some(e=>gearKinds.has(e.kind))?"desk":sky?"landscape":"paper"),weather:sky||"clear",items:[],nextId:1};
  for(const entry of list){
    if(["lemon","lime"].includes(entry.kind)&&/with\s+(?:a\s+)?$/.test(q.slice(0,entry.at)))entry.garnish=true;
    if(v.setting==="station" && entry.kind==="person" && entry.side==="any")entry.side="right";
  }
  if(deskNook && !relation)v.arrangement="desk-with-chair";
  const error=addItems(v,list);
  if(!error && !inBowl && !relation && !deskNook && (fruitOnly || grouped.clustered) && list.every(e=>e.side==="any") && !v.items.some(e=>e.parent)){
    const problem=centerObjects(v.items,grouped.singleRow);
    if(problem)return requestHelp(problem);
  }
  if(!error && inBowl && fruitOnly && fitsBowl(v.items))v.arrangement="fruit-bowl";
  if(!error && relation && v.items.length===2){
    // Slots in one column share an x coordinate. The upper and lower
    // rows leave enough space for two complete object silhouettes.
    const above=relation[1]==="above";
    v.items[0].slot=above?17:10;
    v.items[1].slot=above?10:17;
  }
  return error?requestHelp(error):{instant:info(v),literalFromPrompt:true};
}

function simpleFruitPicture(question) {
  if(/\b(?:photo(?:graph|realistic)?|realistic|oil paint(?:ing)?|watercolou?r|charcoal|cubist|abstract|geometric|logo|emoji|3d|reference|according to|using my)\b/i.test(question))return null;
  const visual=sceneRequest(pictureCommand(question),"auto",null)?.instant;
  if(!visual || !visual.items.some(i=>fruitKinds.has(i.kind)))return null;
  return visual.items.every(i=>fruitKinds.has(i.kind)||i.kind==="bowl"||i.kind==="plate")?visual:null;
}
export function fruitSketchRecovery(question,hasReference) {
  return hasReference?null:simpleFruitPicture(question);
}
export function repairObjectTurns(turns){
  return turns.map(t=>{
    if(!t?.complete || !t.question || t.imageName || t.selection || t.refs?.length || Array.isArray(t.content))return t;
    const layout=t.visual?.layout;
    if(!["sketch","flow","map","compare"].includes(layout))return t;
    const generic=layout!=="sketch" || Array.isArray(t.visual.marks) && t.visual.marks.length>0 &&
      t.visual.marks.length<=8 && t.visual.marks.every(m=>["ellipse","circle","rect"].includes(m?.kind));
    let visual=generic?simpleFruitPicture(t.question):null;
    if(!visual && layout==="sketch"){
      const object=sceneRequest(t.question,"auto",null)?.instant;
      if(object?.items?.some(i=>i.kind==="bike" || i.kind.startsWith("obj_")))visual=object;
    }
    return visual?{...t,visual,answer:[visual.title,visual.summary].filter(Boolean).join("\n\n")}:t;
  });
}
