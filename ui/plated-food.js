import {simple, amount, numberPattern} from "./scene-catalog.js";

const clean = value => simple(value).replace(/đ/g, "d").replace(/[‐‑–]/g, "-").trim();
const names = {
  salmon:["salmon","cá hồi"], tuna:["tuna","ahi","maguro","cá ngừ"], shrimp:["shrimp","shrimps","prawn","prawns","ebi","tôm"],
  avocado:["avocado","avocados","avocado slices"], cucumber:["cucumber","cucumbers","cucumber slices"],
  friedEgg:["fried egg","fried eggs","sunny side up egg","sunny side up eggs","sunny-side-up egg","sunny-side-up eggs","sunny side up","sunny-side-up","trứng ốp la","trứng chiên"],
  boiledEgg:["soft boiled egg","soft-boiled egg","soft boiled eggs","soft-boiled eggs","boiled egg","boiled eggs","ramen egg","jammy egg","ajitama"],
  beef:["beef","brisket","sliced beef","thịt bò"], lime:["lime","limes","lime wedge","lime wedges","chanh"],
  herbs:["herbs","cilantro","coriander","thai basil","basil","mint","rau thơm"],
  wasabi:["wasabi"], ginger:["pickled ginger","sushi ginger","ginger","gari"], soy:["soy sauce","soy dip","shoyu"],
  scallions:["scallions","scallion","green onions","spring onions","hành lá"]
};
const kinds = Object.keys(names);
const fish = ["salmon","tuna","shrimp"];
const fillings = [...fish,"avocado","cucumber"];
const styles = ["nigiri","maki","inside-out","hand-roll","sashimi"];
const positions = ["side","top","left"];
const decimal = new RegExp("\\b("+numberPattern+")\\s*$");
const label = k => ({ginger:"pickled ginger",soy:"soy sauce",friedEgg:"fried egg",boiledEgg:"soft-boiled egg",herbs:"herbs",scallions:"scallions",lime:"lime wedge"}[k] || k);
const list = a => a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a.at(-1);
const cap = s => s.charAt(0).toUpperCase()+s.slice(1);
const aliases = new Map(Object.entries(names).flatMap(([k,values])=>values.map(v=>[clean(v),k])));
const ingredientWords = [...aliases.keys()].sort((a,b)=>b.length-a.length).join("|");
const ingredientPattern = new RegExp("\\b("+ingredientWords+")\\b","g");
const eggAlone = /\beggs?\b(?!\s+(?:rolls?|noodles?|wash|batter|salad|whites?|yolks?))/g;
const stop = /\b(?:diagram|food chain|food web|food pyramid|recipe|anatomy|process|ingredients list|list of ingredients|step by step|steps|how to|nutrition|calories|graph|chart|plot|compare|versus|timeline|family tree|holding|eating|cooking|serving customers|swimming|wearing|chef|restaurant logo|logo|poster of a person)\b/;
const source = /\b(?:from|based on|according to|using|match|copy|like|in|as in)\s+(?:(?:the|my|this|that|a|an|attached|uploaded|reference)\s+)*(?:photo|image|sketch|drawing|source|picture|attachment|notes|files?)\b|\b(?:attached|uploaded|reference) (?:image|picture|photo|drawing|file)|\b(?:my notes|my files)\b/;
const bowlName = /\b(?:bun bo hue|hue beef noodle soup)\b/;
const sushiWords = /\b(?:sushi|nigiri|niguiri|sashimi|uramaki|maki|hosomaki|temaki|hand[ -]rolls?|inside[ -]out rolls?|(?:salmon|tuna|avocado|cucumber|shrimp) rolls?)\b/;
const englishDraw = /^(?:(?:please|now|then|actually|can you|could you|would you)[,\s]+)*(?:(?:draw|illustrate|sketch|paint|render|redraw|visuali[sz]e|depict|doodle|ve)\s+(?:me\s+|cho (?:toi|minh)\s+)?|(?:make|give|show|create|generate)\s+(?:me\s+)?(?:(?:an?|the|a simple|a quick)\s+)?(?:(?:image|picture|drawing|illustration|sketch)\s+(?:of\s+)?)?)/;
const residue = /\b(?:please|the|a|an|some|and|or|of|with|in|on|into|inside|out|side|left|right|top|to|over|alongside|beside|at|next|plus|topped|topping|toppings|filled|filling|wrapped|rolled|sliced|slices?|cut|fresh|raw|pink|orange|white|japanese|illustration|style|simple|small|large|hand|pressed|handmade|piece|pieces|portion|portions|serving|servings|plate|platter|tray|dish|rice|seaweed|nori|outside|temaki|hand-roll|hand|only|vegetarian|vegan|fish|maki|uramaki|hosomaki|nigiri|niguiri|sashimi|sushi|rolls?|inside-out|no|without|omit|hold|skip|any|them|another|second|more|extra|both|it|instead|pair|per|each|from|cho|toi|minh|mot|hai|ba|mieng|voi|va|dia|ve|kieu|nhat|ban|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|zero)\b/g;
const genericEgg = q=>q.replace(ingredientPattern," ").replace(eggAlone," ");
const isCovered = q=>!genericEgg(q).replace(residue," ").replace(/[\s\d\p{P}\p{S}]+/gu,"");
const editStart = /^(?:(?:please|now|then|also|and|can you|could you)[,\s]+)*(add|include|put|place|top|remove|delete|omit|take out|leave out|replace|swap|move|shift|make|change|them|bo|thay)\b\s*/;

function ingredients(text, allowPlainEgg=false){
  const matches=[...text.matchAll(ingredientPattern)].map(m=>({kind:aliases.get(m[0]),start:m.index,end:m.index+m[0].length}));
  if(allowPlainEgg)for(const m of text.matchAll(eggAlone)){
    if(!matches.some(x=>m.index>=x.start&&m.index<x.end))matches.push({kind:"friedEgg",start:m.index,end:m.index+m[0].length});
  }
  matches.sort((a,b)=>a.start-b.start);
  let end=0,negative=false;
  for(const item of matches){
    const before=text.slice(end,item.start);
    if(/\b(?:without|no|hold|skip|omit|excluding|minus|khong)\b/.test(before))negative=true;
    else if(!/^\s*(?:,|and|or|va|any|the|a|an|some|\d+|one|two|three|four|five|six| )*\s*$/.test(before)||/[,;]/.test(before))negative=false;
    item.negative=negative;
    const count=decimal.exec(before);item.n=count?amount(count[1]):1;
    item.numbered=!!count;
    end=item.end;
  }
  return matches;
}
const findPlace=(s,fallback="side")=>/\b(?:on top|on the top|over the|top it|in the (?:soup|broth|bowl)|in (?:the )?broth)\b/.test(s)?"top":/\b(?:on|to|at) (?:the )?left\b/.test(s)?"left":/\b(?:on|to|at) (?:the )?right|on the side|beside|alongside\b/.test(s)?"side":fallback;
function ingredientPosition(text,item,fallback="side"){
  const suffix=text.slice(item.end).split(/[,;]|\b(?:and|or|with|plus|alongside|beside)\b/,1)[0];
  const explicit=findPlace(suffix,"");
  if(explicit)return explicit;
  const prefix=text.slice(0,item.start);
  if(/\b(?:topped (?:with|by)|garnished with|top (?:it|them) with)\b[^;,]*$/.test(prefix))return "top";
  if(/\b(?:beside|alongside|side of)\b[^;,]*$/.test(prefix))return "side";
  return fallback;
}
const portionLimit=12, sideLimit=6;
function addSide(arr,kind,n,position){
  if(!Number.isInteger(n)||n<1||arr.length+n>sideLimit)return false;
  for(let i=0;i<n;i++){
    let seat=0;while(arr.some(p=>p.position===position&&p.seat===seat))seat++;
    arr.push({kind,position,seat});
  }
  return true;
}
function countLabel(sides){
  const totals=new Map();
  for(const {kind} of sides)totals.set(kind,(totals.get(kind)||0)+1);
  return list([...totals].map(([kind,n])=>n===1?label(kind):n+" "+label(kind)+(/(?:shrimp|salmon|beef|tuna|herbs|scallions)$/.test(label(kind))?"":"s")));
}
export function validPlating(v){
  if(v.broth!==undefined&&v.broth!=="hue")return false;
  if(v.foodCaption!==undefined&&(!v.foodCaption||typeof v.foodCaption.title!=="string"||v.foodCaption.title.length>240||typeof v.foodCaption.summary!=="string"||v.foodCaption.summary.length>1200))return false;
  if(v.sides!==undefined){
    if(!Array.isArray(v.sides)||v.sides.length>sideLimit)return false;
    const seats=new Set();
    for(const p of v.sides){
      if(!p||!kinds.includes(p.kind)||!positions.includes(p.position)||!Number.isInteger(p.seat)||p.seat<0||p.seat>=sideLimit||seats.has(p.position+p.seat))return false;
      seats.add(p.position+p.seat);
    }
  }
  if(v.plating===undefined)return true;
  const p=v.plating;
  if(p?.byPiece!==undefined&&(!Array.isArray(p.fillings)||!Array.isArray(p.byPiece)||p.byPiece.length!==p.count||!p.byPiece.every(k=>p.fillings.includes(k))))return false;
  return p&&styles.includes(p.style)&&Number.isInteger(p.count)&&p.count>=1&&p.count<=portionLimit&&Array.isArray(p.fillings)&&p.fillings.length>0&&p.fillings.length<=5&&new Set(p.fillings).size===p.fillings.length&&p.fillings.every(x=>fillings.includes(x));
}
function describe(v){
  if(v.plating){
    const {style,count,fillings:inside}=v.plating;
    const name=style==="inside-out"?"inside-out sushi rolls":style==="maki"?"maki":style==="hand-roll"?"hand roll":style;
    const subject=list(inside.map(label));
    const description=style==="nigiri"?" over hand-pressed sushi rice":style==="sashimi"?" served as slices without rice":style==="hand-roll"?" with rice in a cone of nori":style==="inside-out"?" rolled with nori inside and rice outside":" inside a nori roll with sushi rice";
    const pieces=count===1?"1 piece":count+" pieces";
    const extras=countLabel(v.sides||[]);
    return {...v,title:cap(subject)+" "+name+(extras?" with "+extras:""),summary:pieces+" · "+cap(subject)+description+"."+(extras?" Served with "+extras+".":""),takeaway:""};
  }
  const caption=v.foodCaption||{title:v.title,summary:v.summary},sides=v.sides||[];
  return {...v,foodCaption:caption,title:caption.title,summary:(caption.summary+(sides.length?" Served with "+countLabel(sides)+".":"")).slice(0,1200)};
}
function styleOf(q){
  if(/\b(?:sashimi|(?:no|without) (?:any )?rice)\b/.test(q))return "sashimi";
  if(/\b(?:hand[ -]?rolls?|temaki)\b/.test(q))return "hand-roll";
  if(/\b(?:inside[ -]out|uramaki|rice (?:on (?:the )?)?outside)\b/.test(q))return "inside-out";
  if(/\b(?:maki|hosomaki|rolls?|rolled)\b/.test(q))return "maki";
  return "nigiri";
}
function pieceCount(q){
  const counter=new RegExp("\\b("+numberPattern+")\\s+(?:(?:pieces?|slices?|mieng)\\b|(?:(?:salmon|tuna|shrimp|avocado|cucumber)\\s+)?(?:sushi|maki|nigiri|niguiri|sashimi|rolls?)\\b)");
  let hit=counter.exec(q);
  if(hit)return amount(hit[1]);
  hit=/\b(mot|hai|ba) mieng\b/.exec(q);return hit?{mot:1,hai:2,ba:3}[hit[1]]:null;
}
function requestSushi(raw){
  const q=clean(raw).replace(englishDraw,"").replace(/^(?:an? |the )?(?:picture|image|illustration|drawing|sketch) of /,"");
  if(!sushiWords.test(q)||stop.test(q)||source.test(q)||!isCovered(q))return null;
  let style=styleOf(q);
  const all=ingredients(q,true),vegetarian=/\b(?:vegan|vegetarian|(?:no|without) (?:any )?fish)\b/.test(q);
  if(vegetarian&&style==="nigiri"&&!/\b(?:nigiri|niguiri)\b/.test(q))style="maki";
  if(/\b(?:sashimi|nigiri)\b/.test(q)&&/\b(?:and|plus)\b/.test(q)&&new Set(q.split(/\b(?:and|plus)\b/).filter(part=>sushiWords.test(part)).map(styleOf)).size>1)
    return issue("This tray can show one sushi style at a time. Which style should I draw first?");
  const segments=q.split(/\s*(?:,|\band\b|\bplus\b)\s*/);
  const counted=segments.map(part=>({n:pieceCount(part),f:ingredients(part).filter(i=>fillings.includes(i.kind)&&!i.negative)}));
  const separate=counted.length>1&&counted.every(x=>x.n!==null&&x.f.length===1);
  const n=separate?counted.reduce((sum,x)=>sum+x.n,0):pieceCount(q)??(style==="maki"||style==="inside-out"?4:style==="hand-roll"?1:2);
  if(n<1||n>portionLimit||separate&&counted.some(x=>x.n<1||x.n>portionLimit))return {issue:"Choose between 1 and 12 pieces for this tray."};
  const excluded=new Set(all.filter(x=>x.negative).map(x=>x.kind));
  const main=[...new Set(all.filter(i=>fillings.includes(i.kind)&&!i.negative&&!excluded.has(i.kind)).map(i=>i.kind))];
  if(vegetarian&&main.some(k=>fish.includes(k)))return issue("Would you like a vegetable filling or the fish you named?");
  if(!main.length){
    if(vegetarian)main.push("cucumber");
    else if(excluded.size&&[...excluded].some(k=>fillings.includes(k)))return {issue:"Which fish or vegetable would you like in its place?"};
    else main.push(style==="maki"||style==="inside-out"?"cucumber":"salmon");
  }
  const sides=[];
  for(const i of all.filter(x=>!fillings.includes(x.kind)&&!x.negative&&!excluded.has(x.kind))){
    if(!addSide(sides,i.kind,i.n,ingredientPosition(q,i)))return {issue:"There is room for six additional toppings or sides."};
  }
  return {instant:describe({layout:"dish",form:style==="sashimi"?"sliced":style==="nigiri"?"rice":"rolls",base:"white",features:[],plating:{style,count:n,fillings:main,...(separate?{byPiece:counted.flatMap(x=>Array(x.n).fill(x.f[0].kind))}:{})},sides}),literalFromPrompt:true};
}
function styleChange(v,target){
  const style=styleOf(target);v.plating.style=style;
  v.form=style==="sashimi"?"sliced":style==="nigiri"?"rice":"rolls";
}
const issue=t=>({issue:t});
function editDish(previous,q){
  const v={...previous,sides:(previous.sides||[]).map(x=>({...x}))};
  if(v.plating)v.plating={...v.plating,fillings:[...v.plating.fillings]};
  const clauses=q.split(/\s*(?:;|,|\band(?: then)?\b)\s*(?=(?:add|include|remove|delete|take out|leave out|replace|swap|move|put|place|change|make|them|bo|thay)\b)/);
  for(const clause of clauses){
    const head=clause.match(editStart);if(!head)return null;
    const op=head[1],target=clause.slice(head[0].length),items=ingredients(target,true);
    if(v.plating&&/^(?:make|change)$/.test(op)){
      if(!isCovered(target.replace(/\b(?:into|to|it|them|that)\b/g,"")))return null;
      const n=pieceCount(target);
      if(n!==null){if(n<1||n>portionLimit)return issue("Choose between 1 and 12 pieces for this tray.");v.plating.count=n;delete v.plating.byPiece;}
      if(sushiWords.test(target))styleChange(v,target);
      if(n===null&&!sushiWords.test(target))return null;
      if(items.some(i=>fillings.includes(i.kind))){v.plating.fillings=[...new Set(items.filter(i=>fillings.includes(i.kind)).map(i=>i.kind))];delete v.plating.byPiece;}
      continue;
    }
    for(const i of items){
      if(i.kind==="friedEgg"&&/^eggs?$/.test(target.slice(i.start,i.end))&&!/^(?:add|include|put|top|place|them)$/.test(op)){
        const types=[...new Set(v.sides.filter(p=>p.kind==="friedEgg"||p.kind==="boiledEgg").map(p=>p.kind))];
        if(types.length===1)i.kind=types[0];
        if(types.length>1)return issue("Which egg should I change, the fried egg or the soft-boiled egg?");
      }
    }
    if(!items.length||!isCovered(target.replace(/\b(?:for|the existing|off|only|them|filling|instead|into)\b/g,"")))return null;
    if(/^(?:add|include|put|place|top|them)$/.test(op)){
      for(const item of items){
        if(item.negative)continue;
        if(v.plating&&fillings.includes(item.kind)&&/\b(?:inside|filling|into the rolls?)\b/.test(target)){
          if(!v.plating.fillings.includes(item.kind))v.plating.fillings.push(item.kind);
          delete v.plating.byPiece;
        }else if(!addSide(v.sides,item.kind,item.n,ingredientPosition(target,item,op==="top"?"top":"side")))return issue("There is room for six additional toppings or sides.");
      }
    }else if(/^(?:replace|swap|thay)$/.test(op)&&items.length===2){
      const [from,to]=items;
      if(v.plating?.fillings.includes(from.kind)&&fillings.includes(to.kind)){
        v.plating.fillings=[...new Set(v.plating.fillings.map(k=>k===from.kind?to.kind:k))];
        if(v.plating.byPiece)v.plating.byPiece=v.plating.byPiece.map(k=>k===from.kind?to.kind:k);
      }else{
        const selected=v.sides.filter(p=>p.kind===from.kind);
        if(!selected.length)return v.plating?issue("That ingredient isn’t on this tray."):null;
        for(const part of (from.numbered?selected.slice(0,from.n):selected))part.kind=to.kind;
      }
    }else if(/^(?:remove|delete|omit|take out|leave out|bo)$/.test(op)){
      for(const item of items){
        const found=v.sides.filter(p=>p.kind===item.kind);
        if(found.length){
          if(item.numbered&&item.n>found.length)return issue("There are fewer portions of that ingredient on the plate.");
          const removing=new Set(item.numbered?found.slice(0,item.n):found);
          v.sides=v.sides.filter(p=>!removing.has(p));
        }else if(v.plating?.fillings.includes(item.kind)){
          if(v.plating.fillings.length===1)return issue("That is the only sushi topping. What would you like to replace it with?");
          v.plating.fillings=v.plating.fillings.filter(k=>k!==item.kind);
          if(v.plating.byPiece){v.plating.byPiece=v.plating.byPiece.filter(k=>k!==item.kind);v.plating.count=v.plating.byPiece.length;}
        }else return v.plating?issue("That ingredient isn’t on this tray."):null;
      }
    }else if(/^(?:move|shift)$/.test(op)&&items.length===1){
      const part=v.sides.find(p=>p.kind===items[0].kind);if(!part)return null;
      const position=findPlace(target,"");if(!position)return null;
      if(part.position!==position){v.sides=v.sides.filter(p=>p!==part);addSide(v.sides,part.kind,1,position);}
    }else return null;
  }
  return {instant:describe(v),literalFromPrompt:true};
}
export function dishEditIntent(raw){
  const q=clean(raw),cmd=q.match(editStart);
  if(!cmd)return false;
  if(/^(?:make|change)$/.test(cmd[1]))return pieceCount(q)!==null||sushiWords.test(q);
  return true;
}
function hueBowl(raw){
  const q=clean(raw).replace(englishDraw,"");
  if(!bowlName.test(q)||!isCovered(q.replace(bowlName,"").replace(/\b(?:bowl|bowls|broth|noodles|spicy|to|phan)\b/g,"")))return null;
  const extras=q.replace(bowlName,""),tags=ingredients(extras),sides=[];
  const skipBeef=tags.some(i=>i.kind==="beef"&&i.negative);
  if(!skipBeef)addSide(sides,"beef",1,"top");
  for(const i of tags.filter(i=>!i.negative&&i.kind!=="beef")){
    if(!addSide(sides,i.kind,i.n,ingredientPosition(extras,i,i.kind==="lime"?"side":"top")))return issue("There is room for six additional toppings or sides.");
  }
  return {instant:describe({layout:"dish",broth:"hue",title:"Bún bò Huế",summary:"Round rice noodles in a red chili broth.",form:"soup",base:"red",features:[{texture:"noodle-strands",color:"cream"}],sides,takeaway:""}),literalFromPrompt:true};
}
export function platedRequest(raw,previous){
  const q=clean(raw);
  if(stop.test(q)||source.test(q))return null;
  if(previous?.layout==="dish"&&dishEditIntent(q)){
    const edit=editDish(previous,q);if(edit)return edit;
    if(previous.plating)return issue("I couldn’t apply that edit to this tray. You can change the piece count, switch the fish, or add a side such as egg, avocado, wasabi or pickled ginger.");
  }
  return requestSushi(q)||hueBowl(q);
}
// The finished dish and an added object are represented separately. A texture
// describes a surface (such as toasted bread), never a whole egg or fish fillet.
export function enrichDish(dish,question,hasReference=false){
  if(!dish||dish.plating)return dish;
  const text=clean(question), subject=text.replace(englishDraw,"");
  if(!hasReference&&!source.test(text)&&!stop.test(text)){
    const sushi=requestSushi(subject);if(sushi?.instant)return sushi.instant;
  }
  const toppingsIn=s=>{
    const join=/\b(?:with|topped (?:with|by)|alongside|beside|plus|voi|kem)\b/.exec(s);
    return join?ingredients(s.slice(join.index)).map(item=>({...item,start:item.start+join.index,end:item.end+join.index})):[];
  };
  const no=new Set(ingredients(subject,true).filter(i=>i.negative).map(i=>i.kind));
  const caption=clean(dish.summary),fromPrompt=toppingsIn(subject),fromCaption=toppingsIn(caption),sides=[...(dish.sides||[])];
  // An explicit arrangement in the question has priority. For an unspecified
  // placement, use the model's visible description before the dish default.
  const fallback=/^(soup|noodles|salad)$/.test(dish.form)?"top":"side";
  for(const [items,text] of [[fromPrompt,subject],[fromCaption,caption]]){
    for(const item of items){
      if(item.negative||no.has(item.kind)||sides.some(s=>s.kind===item.kind))continue;
      const described=fromCaption.find(i=>i.kind===item.kind&&!i.negative);
      const placement=described?ingredientPosition(caption,described,fallback):fallback;
      addSide(sides,item.kind,item.n,ingredientPosition(text,item,placement));
    }
  }
  if(!sides.length)return dish;
  // Avoid drawing a second "slice" as a pink dot when the salmon fillet is
  // already independently illustrated. Other surface textures stay intact.
  const features=dish.features.filter(f=>!(f.texture==="slices"&&((f.color==="pink"&&sides.some(p=>p.kind==="salmon"))||(f.color==="gold"&&sides.some(p=>p.kind==="friedEgg")))));
  return {...dish,features,sides};
}
export function repairedFoodTurns(records){
  const result=[];
  for(const turn of records)result.push(repairFoodTurn(turn,result.at(-1)));
  return result;
}
export function repairFoodTurn(turn,previous){
  if(!turn||turn.imageName||turn.selection||turn.refs?.length||!turn.complete||turn.visual?.layout!=="dish"||turn.visual.plating||turn.visual.sides)return turn;
  if(Array.isArray(turn.content)&&turn.content.some(x=>x?.type==="image_url"))return turn;
  if(!Array.isArray(turn.visual.features)||turn.visual.features.some(f=>!f||typeof f!=="object"))return turn;
  const q=turn.question||"";
  let plan=platedRequest(q,null);
  if(!plan?.instant&&(previous?.visual?.plating||previous?.visual?.broth)&&dishEditIntent(q))plan=platedRequest(q,previous.visual);
  if(!plan?.instant&&(!q||q==="Shared drawing"||dishEditIntent(q)))plan=requestSushi(turn.visual.title||"");
  const visual=plan?.instant||enrichDish(turn.visual,q);
  if(visual===turn.visual)return turn;
  return {...turn,visual,answer:[visual.title,visual.summary].filter(Boolean).join("\n\n")};
}
