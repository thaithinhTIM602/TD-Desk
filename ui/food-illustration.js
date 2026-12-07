import {simple,amount,numberPattern} from "./scene-catalog.js";

const portions = {
  brokenrice: ["broken rice", "cơm tấm"],
  rice: ["rice", "steamed rice", "white rice", "cơm"],
  salmon: ["salmon", "salmon fillet", "cá hồi"],
  tuna: ["tuna", "tuna steak", "cá ngừ"],
  shrimp: ["shrimp", "grilled shrimp", "prawns", "tôm"],
  avocado: ["avocado", "avocado slices", "bơ"],
  porkbelly: ["pork belly", "pork-belly", "pork belly slices", "pork belly strips", "thịt ba chỉ", "ba chỉ", "thịt ba rọi", "ba rọi"],
  porkchop: ["pork chop", "pork chops", "grilled pork chop", "grilled pork chops", "sườn nướng"],
  chicken: ["grilled chicken", "chicken breast", "grilled chicken breast", "gà nướng"],
  tofu: ["tofu", "fried tofu", "đậu hũ", "đậu phụ"],
  egg: ["fried egg", "fried eggs", "egg", "eggs", "sunny-side-up egg", "trứng ốp la", "trứng"],
  cucumber: ["cucumber", "cucumbers", "cucumber slices", "dưa leo", "dưa chuột"],
  tomato: ["tomato", "tomatoes", "tomato slices", "cà chua"],
  scallions: ["scallions", "scallion", "spring onions", "green onions", "mỡ hành", "hành lá"]
};
const word=s=>simple(s).replace(/đ/g,"d");
const keys=new Map(Object.entries(portions).flatMap(([kind,aliases])=>aliases.map(a=>[word(a),kind])));
const foodWords=new RegExp("\\b(?:"+[...keys.keys()].sort((a,b)=>b.length-a.length).join("|")+")\\b","g");
const countBefore=new RegExp("\\b("+numberPattern+")\\s*$");
const garnish=new Set(["egg","cucumber","tomato","scallions"]);
const staples=new Set(["rice","brokenrice"]);
export const mealPartName=kind=>portions[kind][0];

const instruction=/^(?:(?:hey|please|can you|could you|would you|i want you to|now)[,\s]+)*(?:(?:draw|sketch|illustrate|paint|doodle|depict|redraw|render|visuali[sz]e|ve)\b\s*(?:me\s+|cho (?:toi|minh)\s+)?|(?:make|show|create|give|generate)\s+(?:me\s+)?(?:(?:an?|the|a simple|a quick)\s+)?(?:drawing|sketch|picture|photo|portrait|illustration|doodle|image)\s+of\s+|(?:(?:a|an|the)\s+)?(?:picture|illustration|sketch|drawing)\s+of\s+)/i;
const concept=/\b(?:diagram|graph|plot|flow\s?chart|classify|classification|chart|food (?:web|chain)|supply chain|demand|supply|steps?|how to|how (?:it|to|do|can)|how (?:rice|food|chicken|meat) is|timeline|recipe|nutrition|nutritional|calories|protein content|budget|compare|versus|process|instructions|ingredient list|list of ingredients|family tree)\b/i;
const foodCue=/\b(?:meal|dish|platter|(?:plate|bowl|serving) of|food|cuisine|sandwich(?:es)?|quesadillas?|tacos?|tortillas?|burritos?|enchiladas?|tamales?|pasta|spaghetti|tagliatelle|ravioli|lasagn[ae]|gnocchi|risotto|paella|curry|biryan[iy]|dal|samosas?|wontons?|dumplings?|dim sum|shakshuka|soup|stew|noodles?|ramen|udon|pho|banh (?:mi|xeo|cuon)|bun (?:bo|thit|cha)|com tam|pork belly|steaks?|filets?|fillets?|salad|pizza|fried rice|broken rice|rice bowl|omelet(?:te)?s?|pancakes?|waffles?|croissants?|bagels?|cakes?|ice cream|sorbet|grilled cheese|sushi|nigiri|sashimi|maki|uramaki|(?:salmon|tuna|shrimp|avocado|cucumber) rolls?|tempura|pan.seared|stir.fr(?:y|ied)|barbecue|fried (?:chicken|fish|tofu|egg|shrimp)|grilled (?:chicken|fish|pork|salmon|shrimp)|roast(?:ed)? (?:chicken|duck|pork|turkey)|fish and chips)\b/i;
const liveSubject=/\b(?:living|live (?:animal|chicken|pig|duck|turkey|bird|fish)|alive|flying|swimming|playing|grazing|wearing|standing|perched|talking|eating|chasing|riding|feeding|carrying|running|walking|in a pond|in a field)\b/i;
const editPrefix=/^(?:(?:please|now|then|also|and|can you|could you)[,\s]+)*(add|include|remove|delete|take out|leave out|move|shift|replace|swap|put|place)\s+/i;
const residualNoise=/\b(?:draw|me|please|a|an|the|some|of|with|and|on|over|riceplate|plate|plated|dish|bowl|meal|serving|portions?|portion|side|slices?|strips?|pieces?|topped|garnished|alongside|next|to|crispy|crisp|grilled|roasted|roast|charred|braised|caramelized|caramelised|steamed|sliced|cooked|simple|vietnamese|vietnam|style|cho|toi|minh|dia|mot|voi|va|them|nuong|quay|chay|canh|a pair of|first|one|two|three|four|five|six|in|at|near|the|left|right|center|centre|middle|more|another|extra)\b/g;
const useSource=/\b(?:based on|according to|copy|match|from|using|like|exactly as in)\s+(?:(?:my|this|the|attached|uploaded|reference|source|saved|that|same)\s+)*(?:photo|image|sketch|drawing|picture|reading|notes?|files?)\b/i;

function entries(s){
  let previousEnd=0;const result=[];
  for(const m of s.matchAll(foodWords)){
    const before=s.slice(previousEnd,m.index),kind=keys.get(m[0]);
    const count=before.match(countBefore);
    const side=before.match(/(?:on |to |at )?the (left|right|center|centre|middle)\s*[:,-]?\s*$/)?.[1];
    result.push({kind,count:count?amount(count[1]):1,numbered:!!count,at:m.index,end:m.index+m[0].length,side});
    previousEnd=m.index+m[0].length;
  }
  for(let i=0;i<result.length;i++){
    const part=result[i],next=s.slice(part.end,result[i+1]?.at??s.length);
    part.side=next.match(/^\s+(?:(?:on|to|at)\s+)?(?:the\s+)?(left|right|center|centre|middle)\b/)?.[1]||part.side;
  }
  return result;
}
function fullyParsed(s){
  return !s.replace(foodWords," ").replace(residualNoise," ").replace(/[\s\d\p{P}\p{S}]+/gu,"");
}
function bareSubject(q){
  return q.length<150&&!/[?]/.test(q)&&!/^(?:what|when|where|why|how|who|which|can|should|could|would|do|does|is|are|tell|explain|compare|summari[sz]e|describe|make|list|add|review|write|teach|calculate)\b/.test(q);
}
export function validMeal(v){
  if(v?.layout!=="meal"||!["plate","bowl"].includes(v.vessel)||typeof v.title!=="string"||!v.title.trim()||v.title.length>180||typeof v.summary!=="string"||v.summary.length>550||v.takeaway!==""||!Array.isArray(v.parts)||!v.parts.length||v.parts.length>6||!Number.isSafeInteger(v.nextId)||v.nextId<2)return false;
  const ids=new Set(),slots=new Set();
  return v.parts.every(p=>{
    if(!p||!Object.hasOwn(portions,p.kind)||!Number.isInteger(p.id)||p.id<1||p.id>=v.nextId||ids.has(p.id)||!Number.isInteger(p.slot)||p.slot<0||p.slot>5||slots.has(p.slot))return false;
    ids.add(p.id);slots.add(p.slot);return true;
  });
}
function describe(meal){
  const counts=new Map();
  for(const p of meal.parts)counts.set(p.kind,(counts.get(p.kind)||0)+1);
  const labels=[...counts].map(([kind,n])=>mealPartName(kind)+(n>1?" × "+n:""));
  const full=labels.join(" with ");const title=labels.length<=2?full:labels[0]+" with "+(labels.length-1)+" sides";
  return {...meal,title:title[0].toUpperCase()+title.slice(1),summary:labels.join(" · "),takeaway:""};
}
const spots={left:[0,4],right:[1,5],middle:[2,3],center:[2,3],centre:[2,3]};
function place(meal,entry){
  const {kind,count,side}=entry;
  if(!Number.isSafeInteger(count)||count<1||count+meal.parts.length>6)return "A plate has room for six portions. Which ones should I put on it?";
  const order=spots[side]||(staples.has(kind)?[0,1,2,3,4,5]:garnish.has(kind)?[2,3,4,5,0,1]:[1,0,2,3,4,5]);
  for(let n=0;n<count;n++){
    const slot=order.find(slot=>!meal.parts.some(part=>part.slot===slot));
    if(slot==null)return "That side of the plate is full. Choose another position.";
    meal.parts.push({kind,id:meal.nextId++,slot});
  }
}
const cookedBase=new Set(["brokenrice","porkbelly","porkchop","chicken"]);
export const mealRevision=(q,layout)=>["meal","dish"].includes(layout)&&editPrefix.test(word(q).trim());
function revise(text,previous){
  const meal={...previous,parts:previous.parts.map(p=>({...p}))};
  const actions=text.split(/\s*(?:;|,|\band(?: then)?\b)\s*(?=(?:please\s+)?(?:add|include|remove|delete|take out|leave out|move|shift|replace|swap|put|place)\b)/);
  for(const clause of actions){
    const m=clause.match(editPrefix);
    if(!m)return {issue:"Which part of the plate should I change?"};
    const op=m[1],target=clause.slice(m[0].length).trim();const items=entries(target);
    if(!items.length||!fullyParsed(target)){
      if(/^(add|include|put|place)$/.test(op))return {sketchEdit:true};
      return {issue:"Name the part of the plate to change. It currently has "+meal.parts.map(p=>mealPartName(p.kind)).join(", ")+"."};
    }
    if(/^(add|include)$/.test(op)||/^(put|place)$/.test(op)&&!items[0].side){
      for(const item of items){const issue=place(meal,item);if(issue)return {issue};}
      continue;
    }
    const indexes=meal.parts.map((p,i)=>p.kind===items[0].kind?i:-1).filter(i=>i>=0);
    if(!indexes.length)return {issue:"I couldn’t find "+mealPartName(items[0].kind)+" on this plate."};
    if(/^(?:remove|delete|take out|leave out)$/.test(op)){
      for(const item of items){
        const matches=meal.parts.filter(p=>p.kind===item.kind);
        if(!matches.length)return {issue:"I couldn’t find "+mealPartName(item.kind)+" on this plate."};
        const explicit=item.numbered||/\b(?:a|an)\s*$/.test(target.slice(0,item.at));
        if(explicit&&item.count>matches.length)return {issue:"There are fewer portions of that food on the plate."};
        const ids=new Set((explicit?matches.slice(0,item.count):matches).map(p=>p.id));
        meal.parts=meal.parts.filter(p=>!ids.has(p.id));
      }
      if(!meal.parts.length)return {issue:"That would leave the plate empty. Which food should replace it?"};
    }else if(/^(?:swap|replace)$/.test(op)&&items.length===2){
      const [from,to]=items;
      if(from.numbered&&from.count>indexes.length)return {issue:"There are fewer portions of that food on the plate."};
      const matched=from.numbered?indexes.slice(0,from.count):indexes;
      const number=to.numbered?to.count:matched.length;
      if(number<1||meal.parts.length-matched.length+number>6)return {issue:"Choose between one and six portions to fit on the plate."};
      const keep=Math.min(matched.length,number);
      for(const i of matched.slice(0,keep))meal.parts[i].kind=to.kind;
      const removeIds=new Set(matched.slice(keep).map(i=>meal.parts[i].id));
      meal.parts=meal.parts.filter(p=>!removeIds.has(p.id));
      if(number>keep){const issue=place(meal,{...to,count:number-keep});if(issue)return {issue};}
    }else if(/^(?:shift|move|put|place)$/.test(op)&&items.length===1&&items[0].side){
      const positions=spots[items[0].side],moving=meal.parts[indexes[0]];
      if(!positions.includes(moving.slot)){
        const free=positions.find(slot=>!meal.parts.some(p=>p.slot===slot));if(free==null)return {issue:"That side is full. Choose another position."};
        moving.slot=free;
      }
    }else return {issue:"Name the replacement, or say which side of the plate to move the food to."};
  }
  return {instant:describe(meal),literalFromPrompt:true};
}
export function pictureSubject(q){
  return q.replace(/[,.;!]?\s+(?:but\s+)?(?:not|without|instead of|rather than)\s+(?:an?\s+|the\s+|any\s+)?(?:ingredient (?:list|outline|breakdown)|list of ingredients|recipe(?: steps)?|diagram|outline|description|steps|instructions)(?:\s+(?:please|this time|again))?[.!?]*$/i,"").trim();
}
export function foodPicture(q,allowBare=false){
  const s=word(pictureSubject(q)).trim();
  if(concept.test(s)||liveSubject.test(s)||!instruction.test(s)&&!(allowBare&&bareSubject(s)))return false;
  const platedPair=/\b(?:chicken|duck|turkey|fish|beef|pork|shrimp|tofu)\s+(?:and|with|over)\s+(?:fried |steamed |white |brown )?(?:rice|beans|potatoes|pasta|noodles|chips)\b|\b(?:rice|noodles|pasta|potatoes|beans)\s+(?:and|with)\s+(?:chicken|duck|turkey|fish|beef|pork|shrimp|tofu)\b/i.test(s);
  return foodCue.test(s)||platedPair||entries(s).some(e=>cookedBase.has(e.kind));
}
export function mealRequest(raw,style,previous){
  if(!["auto","scene","stick"].includes(style))return null;
  const q=word(raw).trim();
  if(validMeal(previous)&&mealRevision(q,"meal"))return revise(q,previous);
  if(concept.test(q)||liveSubject.test(q)||useSource.test(q)||!instruction.test(q)&&!bareSubject(q))return null;
  const subject=q.replace(instruction,"");
  const list=entries(subject);
  if(!list.length||!fullyParsed(subject))return null;
  if(!list.some(e=>cookedBase.has(e.kind))&&!(list.length>1&&list.some(e=>staples.has(e.kind))&&list.some(e=>!staples.has(e.kind))))return null;
  const meal={layout:"meal",vessel:/\bbowl\b/.test(subject)?"bowl":"plate",parts:[],nextId:1};
  for(const item of list){const issue=place(meal,item);if(issue)return {issue};}
  return {instant:describe(meal),literalFromPrompt:true};
}
export const dishDetails="Depict the finished edible dish in an illustrated menu style. Choose its recognizable outline and texture. Show the specified ingredients together as served. Prioritize the defining details: a folded tortilla for a quesadilla, layered flesh and fat for pork belly, short pale grains for broken rice. Use the plate or bowl as background only when appropriate. For a food made from an animal, show the prepared food. Leave out guessed garnishes, captions and recipe steps.";
export function isFoodRedraw(raw){
  return /^(?:(?:no|please|actually|now|instead|just|can you)[,\s]+)*(?:(?:re)?draw|sketch|illustrate|paint|show)\s+(?:me\s+)?(?:it|that|this|the (?:dish|meal|food|plate))\s*(?:(?:as|in)\s+(?:an?\s+)?(?:picture|illustration|drawing|sketch|scene))?(?:\s+instead)?[.!?]*$/i.test(raw.trim());
}
