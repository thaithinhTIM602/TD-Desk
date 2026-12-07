import {profileFormat,profileSystem} from "./animal-profile.js";

// Small illustrations are stored as scene data so they also work in saved and shared chats.
export const wildlife = {
  lion:["lion","lions"],lioness:["lioness","lionesses","female lion","female lions"],
  cub:["lion cub","lion cubs"],
  tiger:["tiger","tigers"],leopard:["leopard","leopards"],cheetah:["cheetah","cheetahs"],
  cat:["cat","cats","kitten","kittens"],dog:["dog","dogs","puppy","puppies"],
  fox:["fox","foxes"],wolf:["wolf","wolves"],bear:["bear","bears","brown bear","brown bears"],
  panda:["panda","pandas","giant panda","giant pandas"],rabbit:["rabbit","rabbits","bunny","bunnies"],
  elephant:["elephant","elephants"],giraffe:["giraffe","giraffes"],horse:["horse","horses","pony","ponies"],
  zebra:["zebra","zebras"],deer:["deer","stag","stags"],cow:["cow","cows"],pig:["pig","pigs"],
  sheep:["sheep","lamb","lambs"],goat:["goat","goats"],bird:["bird","birds","sparrow","sparrows"],
  owl:["owl","owls"],duck:["duck","ducks","duckling","ducklings"],penguin:["penguin","penguins"],
  fish:["fish","fishes","goldfish"],shark:["shark","sharks"],whale:["whale","whales"],
  dolphin:["dolphin","dolphins"],turtle:["turtle","turtles","tortoise","tortoises"],
  snake:["snake","snakes"],frog:["frog","frogs"],butterfly:["butterfly","butterflies"],
  octopus:["octopus","octopuses","octopi"]
};
const aliases=new Map(Object.entries(wildlife).flatMap(([kind,words])=>words.map(w=>[w,kind])));
const otherAnimals=[
  "sea lions?|mountain lions?|red pandas?|polar bears?|black bears?|bear cubs?|teddy bears?|guinea pigs?",
  "catfish|lionfish|dogfish|sea horses?|seahorses?|komodo dragons?|blue jays?|blue whales?",
  "humpback whales?|hammerhead sharks?|flying fish|tree frogs?|snow leopards?|clouded leopards?|amur leopards?|big cats?",
  "monkeys|monkey|apes?|gorillas?|chimpanzees?|orangutans?|baboons?|lemurs?",
  "hyenas?|jaguars?|pumas?|cougars?|lynx|ocelots?|rhinos?|rhinoceros(?:es)?",
  "hippos?|hippopotamus(?:es)?|buffalo(?:es)?|bison|antelope|gazelles?|wildebeests?|moose",
  "reindeer|elk|donkeys?|mules?|alpacas?|llamas?|camels?|zebus?",
  "tapirs?|quokkas?|kangaroos?|koalas?|wombats?|platypus(?:es)?|echidnas?|sloths?|armadillos?",
  "pangolins?|anteaters?|capybaras?|otters?|beavers?|raccoons?|badgers?|skunks?",
  "hedgehogs?|porcupines?|squirrels?|chipmunks?|meerkats?|mice|mouse|rats?",
  "hamsters?|bats?|seals?|walruses?|manatees?|orcas?|narwhals?|mantas?",
  "stingrays?|eels?|squids?|crabs?|lobsters?|jellyfish|starfish|seals?",
  "crocodiles?|alligators?|iguanas?|chameleons?|geckos?|lizards?|newts?|axolotls?",
  "salamanders?|toads?|eagles?|hawks?|falcons?|ravens?|crows?|robins?",
  "pigeons?|parrots?|flamingos?|peacocks?|swans?|geese|goose|chickens?",
  "roosters?|hens?|ostrich(?:es)?|emus?|hummingbirds?|kingfishers?|puffins?|dragonflies",
  "dragonfly|bees?|ants?|spiders?|beetles?|moths?|snails?|dinosaur(?:s)?",
  "triceratops|stegosaurus|tyrannosaurus|t[- ]rex|unicorns?|dragons?"
].join("|");
const subjects=new RegExp("\\b(?:"+otherAnimals+"|"+[...aliases.keys()].sort((a,b)=>b.length-a.length).join("|")+")\\b","gi");
const drawVerb=/\b(?:draw|redraw|sketch|illustrate|doodle|paint|depict|portray|visuali[sz]e)\b|\b(?:show|make|create|give|generate|want|need|like)\b[^.!?\n]{0,55}\b(?:picture|drawing|portrait|cartoon|silhouette|sketch|illustration)\b|^(?:an? )?(?:picture|drawing|portrait|cartoon|sketch|illustration) of\b/i;
const instead=/^(?:(?:please|no|actually|can you|now)[, ]+)*(?:redraw(?: it| that| them)?|(?:draw|sketch|illustrate|paint) (?:it|them|that|the same(?: animal)?)|(?:make|give me) (?:a |an )(?:picture|drawing|illustration)(?: of (?:it|them|that))?)(?:\b.{0,65})?$/i;
const concept=/\b(?:chart|graph|plot|tree diagram|family tree|diagram|timeline|food web|food chain|life cycle|flowchart|concept map|bar chart|supply and demand|population trend|compare and contrast)\b/i;
const asksSource=/\b(?:notes?|sources?|textbooks?|photos?|images?|files?|passages?|slides?|references?)\b/i;
const counts=["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen","twenty"];
const colors={red:"#bb5449",orange:"#dc8b45",yellow:"#e1b44e",golden:"#d4a050",gold:"#d4a050",green:"#71956c",blue:"#749ab2",purple:"#9b82a6",pink:"#d795a2",brown:"#a47c60",black:"#51515a",gray:"#929399",grey:"#929399",white:"#f1ede4"};
const bounds=12;
const titleFor=kind=>wildlife[kind][0];
const pluralFor=kind=>wildlife[kind][1]||titleFor(kind);
const nounEnd=/^(?:\s*(?:and|with|beside|next to|alongside|,|&|plus)\s*)?(?:(?:a|an|the|some|please|simple|small|large|little|big|cute|cartoon|single|standing|smiling|adult|male|stick|style|figures?|of|a pair of|pair of|straight|facing|right|left|in|line|art|on|paper|together|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|one|\d+|red|orange|yellow|golden|gold|green|blue|purple|pink|brown|black|gray|grey|white)\b[ ,.-]*)*$/i;
function field(prompt){
  return [...prompt.matchAll(subjects)].map(m=>({word:m[0].toLowerCase(),at:m.index,kind:aliases.get(m[0].toLowerCase())||""}));
}
export const needsAnimalPortrait=q=>field(q).some(entry=>!entry.kind);
export function asksAnimalPicture(q){
  if(concept.test(q))return false;
  const show=/^(?:please )?show (?:me )?(?:a|an|the|two|three|\d+)\b/i.test(q.trim());
  return (drawVerb.test(q)||show) && (field(q).length>0||/\banimals?\b/i.test(q));
}
export function animalRevision(q,previous,previousQuestion){
  if(previous!=="animals"&&previous!=="sketch"&&!asksAnimalPicture(previousQuestion||""))return false;
  return /^(?:please |now )?add\s+/i.test(q.trim())&&field(q).length>0 || /^(?:please |now )?(?:make (?:it|them|the animals?)|turn (?:it|them)|change (?:it|them|its colou?r|their colou?r)|redraw (?:it|them)|draw (?:it|them))\b/i.test(q.trim());
}
function compactRoster(q,found){
  const roster=[];let priorEnd=0;
  for(const m of found){
    if(!m.kind)return null;
    const before=q.slice(priorEnd,m.at);
    const mods=before.toLowerCase().match(/(?:\b(?:\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|a pair of|pair of))\s+(?:(?:[a-z]+)\s+){0,3}$/i);
    const number=mods?.[0].trim().split(/\s+/)[0];
    const plural=wildlife[m.kind][1]===m.word && m.word!==m.kind || /(?:ies|esses|xes|ves|lings|tens|nies|cubs|lambs|sparrows|stags|salmons)$/.test(m.word);
    const count=number==null?(plural?2:1):/^\d+$/.test(number)?Number(number):number==="a"||number==="pair"?2:counts.indexOf(number);
    if(count<1||!Number.isInteger(count)||count+roster.length>bounds)return {overflow:true};
    const shade=Object.keys(colors).find(c=>new RegExp("\\b"+c+"\\b","i").test(before));
    const facing=/\bfacing (?:the )?left\b/i.test(q)?"left":"right";
    for(let i=0;i<count;i++)roster.push({kind:m.kind,color:shade||"",facing});
    priorEnd=m.at+m.word.length;
  }
  return roster;
}
const palette=["ink","cream","white","amber","rust","sand","brown","black","gray","blue","teal","green","pink","red","violet","none"];
export const pigments={ink:"#32404b",cream:"#fbf2dc",white:"#fffdfa",amber:"#dca34e",rust:"#ab5d3e",sand:"#d6bd91",brown:"#86634f",black:"#393743",gray:"#899395",blue:"#6395ac",teal:"#508f90",green:"#78915c",pink:"#d18f9e",red:"#b65751",violet:"#8d7a9c"};
const label={type:"string"};
// Constrain every model stroke to a small drawing vocabulary. A compact string
// avoids spending the generation budget on indentation and repeated JSON keys.
const swatch="("+palette.join("|")+")",pair="([0-9]{1,2}|100),([0-9]{1,2}|100)";
const mark={type:"string",pattern:"^(ellipse|line|polygon|curve) "+swatch+" "+swatch+" "+pair+"( "+pair+"){1,7}$"};
export function decodeSketch(value){
  if(value?.layout!=="sketch"||!Array.isArray(value.marks)||value.marks.length>16)return null;
  const marks=[];
  for(const command of value.marks){
    if(typeof command!=="string"||command.length>145)return null;
    const [kind,fill,stroke,...coords]=command.trim().split(/\s+/);
    if(!coords.every(c=>/^\d{1,3},\d{1,3}$/.test(c)))return null;
    const points=coords.flatMap(c=>c.split(",").map(Number));
    if(fill==="none"&&stroke==="none")continue;
    if(kind==="ellipse"&&(points[2]===0||points[3]===0))continue;
    if(kind==="polygon"&&points.length<6)continue;
    const mark={kind,fill,stroke,points:kind==="ellipse"?points.slice(0,4):points};
    if(!marks.some(m=>JSON.stringify(m)===JSON.stringify(mark)))marks.push(mark);
  }
  if(marks.length && marks.every(m=>m.kind==="ellipse" && m.points[0]===marks[0].points[0] && m.points[1]===marks[0].points[1]))return null;
  return {...value,marks};
}
const sketchSchema={type:"object",additionalProperties:false,properties:{
  layout:{type:"string",enum:["sketch"]},title:label,summary:label,
  marks:{type:"array",minItems:3,maxItems:16,items:mark}
},required:["layout","title","summary","marks"]};
export const sketchFormat={type:"json_schema",json_schema:{name:"freehand_sketch",strict:true,schema:sketchSchema}};
export const sketchSystem=[
  "Draw an actual recognizable illustration. Output JSON with layout sketch, a short title, one-sentence alt description (summary), and marks in back-to-front order.",
  "Imagine squared paper: x goes 0 to 100 from left to right, y goes 0 to 75 from top to bottom. Center and fill the page.",
  "Use about 10 compact marks. Each mark is exactly: shape fill-color stroke-color x,y x,y ...",
  "An ellipse uses just center and radii, e.g. 'ellipse amber ink 48,42 19,9'. A polygon fills its outline. A curve draws a smooth stroke through its points, e.g. 'curve none ink 18,42 12,37 8,40'. A line joins points with straight segments.",
  "Draw the subject's main silhouette first, then the features that make it recognizable. For an animal, add its distinctive anatomy. For a dish, show the food as served and its visible textures. Include the requested companions or surrounding objects. Draw from the user's attached evidence when asked."
].join(" ");
export function animalRequest(q,preference,previousQuestion="",previousVisual){
  if(!["auto","stick","animals"].includes(preference)||concept.test(q))return null;
  const previousAnimals=previousVisual?.layout==="animals"&&validAnimal(previousVisual)?previousVisual.animals:null;
  const plan={system:sketchSystem,format:sketchFormat};
  if(previousAnimals){
    const add=q.trim().match(/^(?:now |please )?add\s+(.+)/i);
    if(add && field(add[1]).length){
      const extra=animalRequest("Draw "+add[1],"auto");
      if(extra?.instant?.layout==="animals"){
        const joined=[...previousAnimals,...extra.instant.animals];
        return {...plan,instant:joined.length>bounds?tooMany():animalScene(joined),literalFromPrompt:true};
      }
      return {...plan,system:sketchSystem+" Keep the earlier subjects: "+previousVisual.description};
    }
    const edit=q.trim().match(/^(?:now |please )?(?:draw|redraw|make|turn) (?:it|them) (?:in )?(red|orange|yellow|golden|gold|green|blue|purple|pink|brown|black|gr[ae]y|white|facing (?:left|right))[.!? ]*$/i);
    if(edit){
      const term=edit[1].toLowerCase();
      const roster=previousAnimals.map(a=>term.startsWith("facing")?{...a,facing:term.split(" ")[1]}:{...a,color:term});
      return {...plan,instant:animalScene(roster),literalFromPrompt:true};
    }
  }
  let prompt=q,found=field(q);
  const redraw=!found.length && (instead.test(q)||animalRevision(q,null,previousQuestion)) && !concept.test(previousQuestion);
  if(redraw){
    found=field(previousQuestion);
    if(found.length){
      const onlyPicture=/^(?:(?:please|no|actually|can you|now)[, ]+)*(?:redraw(?: it| them)?|(?:draw|sketch|illustrate|paint) (?:it|them|that)|(?:make|give me) (?:a|an) (?:picture|drawing|illustration)(?: of (?:it|them|that))?)(?: (?:again|instead|please|as (?:a |an )?(?:picture|drawing|illustration)(?: instead)?))*[.!? ]*$/i;
      if(onlyPicture.test(q))prompt=previousQuestion;
      else{
        const change=q.match(/^(?:now |please )?(?:draw|redraw|make|turn) (?:it|them) (?:in )?(red|orange|yellow|golden|gold|green|blue|purple|pink|brown|black|gr[ae]y|white|facing (?:left|right))[.!? ]*$/i);
        if(!change)return {system:sketchSystem+" The previous drawing request was "+JSON.stringify(previousQuestion.slice(0,900))+". Apply the newest changes to that subject.",format:sketchFormat};
        prompt=previousQuestion.replace(new RegExp("\\b(?:"+Object.keys(colors).join("|")+")\\b|\\bfacing (?:left|right)\\b","gi"),"");
        const modifier=change[1].toLowerCase();
        found=field(prompt);
        if(modifier.startsWith("facing"))prompt+=" "+modifier;
        else for(const m of [...found].reverse())prompt=prompt.slice(0,m.at)+modifier+" "+prompt.slice(m.at);
        found=field(prompt);
      }
    }
  }
  if(!found.length && preference!=="animals"&&!/\banimals?\b/i.test(prompt))return null;
  const standaloneAnimal=found.length && found[0].word===q.toLowerCase().trim().replace(/^(?:an? |the )|[!.]$/g,"");
  if(preference!=="animals"&&!asksAnimalPicture(q)&&!redraw&&!standaloneAnimal)return null;
  if(!found.length){
    const generic=prompt.trim().match(/^(?:please )?(?:draw|sketch|illustrate|show|paint) (?:me )?(?:(an?|some|a few|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) )?(?:(?:random|different|simple|cute) )*animals?[.!? ]*$/i);
    if(!generic)return {format:profileFormat,system:profileSystem};
    const requested=(generic[1]||"").toLowerCase();
    const count=/^\d+$/.test(requested)?Number(requested):counts.includes(requested)?counts.indexOf(requested):/\banimals\b/i.test(prompt)?3:1;
    if(count>0 && count<=bounds){
      const pool=Object.keys(wildlife).filter(k=>k!=="cub");
      const animals=[];
      for(let i=0;i<count;i++)animals.push({kind:pool.splice(Math.floor(Math.random()*pool.length),1)[0],color:"",facing:"right"});
      return {...plan,instant:animalScene(animals),literalFromPrompt:true};
    }
    return {...plan,instant:tooMany(),literalFromPrompt:true};
  }
  const roster=compactRoster(prompt,found);
  if(roster?.overflow)return {...plan,instant:tooMany(),literalFromPrompt:!asksSource.test(prompt)};
  if(!roster && !/\b(?:holding|riding|wearing|chasing|playing|conversation|house|car|bicycle|castle|person|human|child|children|background|sunset)\b/i.test(prompt))return {format:profileFormat,system:profileSystem};
  if(!roster||asksSource.test(prompt))return plan;
  // The instant renderer handles a named cast on paper. Route action, scenery,
  // exclusions, mixed human scenes and other specific directions to the drawing model.
  let rest=prompt;
  for(const m of [...found].reverse())rest=rest.slice(0,m.at)+" "+rest.slice(m.at+m.word.length);
  rest=rest.replace(/^(?:(?:hey|please|can you|could you|would you)\s*[, ]+)*(?:draw|sketch|visuali[sz]e|illustrate|paint|doodle|depict|show|make|create)?\s*(?:me\s+)?(?:(?:an? |the )?(?:picture|cartoon|illustration|portrait|drawing|sketch|silhouette)(?: of)?\s+)?/i,"").replace(/[.!?]+$/,"").trim();
  if(!nounEnd.test(rest.replace(/\b(?:and|with|beside|next to|alongside|plus)\b|[&,]/gi," ").trim()))return plan;
  return {...plan,instant:animalScene(roster),literalFromPrompt:true};
}
function tooMany(){
  return {layout:"clarify",title:"Choose a smaller group",summary:"",takeaway:"I can fit 1 to 12 animals in one drawing. Which animals should I include?",series:[],marks:[]};
}
function animalScene(roster){
  const names=[...new Set(roster.map(a=>a.kind))];
  const title=names.length===1?(roster.length===1?titleFor(names[0]):pluralFor(names[0])):names.map(titleFor).join(" and ");
  const description=names.map(n=>{const count=roster.filter(a=>a.kind===n).length;return count+" "+(count===1?titleFor(n):pluralFor(n));}).join(", ");
  return {layout:"animals",title:title[0].toUpperCase()+title.slice(1),summary:"",takeaway:"",animals:roster,description};
}
export function bodyColor(animal,fallback){return colors[animal.color]||fallback;}
export function validAnimal(v){
  if(!v||typeof v.title!=="string"||!v.title.trim()||v.title.length>240||typeof v.summary!=="string"||v.summary.length>1200)return false;
  if(v.layout==="animals")return typeof v.description==="string"&&v.description.length<=400 &&Array.isArray(v.animals)&&v.animals.length>0&&v.animals.length<=bounds&&v.animals.every(a=>a&&Object.hasOwn(wildlife,a.kind)&&(a.color===""||Object.hasOwn(colors,a.color))&&["left","right"].includes(a.facing));
  return v.layout==="sketch" && Array.isArray(v.marks)&&v.marks.length>=3&&v.marks.length<=28&&v.marks.every(m=>
    m && ["ellipse","line","polygon","curve"].includes(m.kind)&&palette.includes(m.fill)&&palette.includes(m.stroke)&&
    (m.fill!=="none"||m.stroke!=="none")&&Array.isArray(m.points)&&m.points.length>=4&&m.points.length<=24&&m.points.length%2===0&&
    m.points.every(n=>Number.isInteger(n)&&n>=0&&n<=100)&&
    (m.kind!=="ellipse"||m.points.length===4&&m.points[2]>0&&m.points[3]>0)&&
    (m.kind!=="polygon"||m.points.length>=6));
}

export function literalSketch(q){
  // A table can be furniture in a physical scene or a presentation of data.
  q=q.replace(/\b(?:wooden|dining|kitchen|coffee|picnic|folding|side) tables?\b/gi,"furniture")
     .replace(/\b(on|under|beside|near) (?:a|the|my) table\b/gi,"$1 furniture");
  if(concept.test(q))return false;
  if(/\b(?:conclusions?|inferences?|comparisons?|analog(?:y|ies)|parallels?|distinctions?|attention|theor(?:y|ies)|examples?|cases?|ideas?|proofs?|principles?|impacts?|importance|lessons?|connections?|concepts?|process|cycle|steps?|relationships?|outline|recipes?|ingredients? list|how to|instructions|roadmap|equilibrium|supply|demand|tradeoff|trade-off|budgets?|econom(?:y|ies)|costs?|inflation|dynamics|financial|polic(?:y|ies)|formulas?|derivatives?|systems?|probabilit(?:y|ies)|distributions?|opportunity cost|timeline|diagram|table|map|graph|plot)\b/i.test(q))return false;
  const prefix=q.trim().replace(/^(?:(?:please|hey|now|could you|would you|can you)\s*[, ]\s*)+/i,"");
  if(/^(?:draw|sketch|illustrate)\s+(?:me\s+)?(?:from|on|out of|up|how|why|whether|what happens|lots|blood|breath|upon|down)\b/i.test(prefix))return false;
  return /^(?:(?:draw|redraw|sketch|doodle|depict|paint|illustrate)\s+(?:me\s+)?\S|(?:make|show|create|give|generate)\s+(?:me\s+)?(?:an?\s+)?(?:drawing|sketch|picture|portrait|illustration|image) of\s+)/i.test(prefix);
}
