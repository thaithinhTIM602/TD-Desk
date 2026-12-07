// The model chooses visible anatomy, while the local renderer lays it out.
export const bodies=["cat","canine","hoofed","rodent","bear","rabbit","long-neck","bird","owl","fish","shark","whale","lizard","salamander","turtle","snake","frog","butterfly","insect","octopus","bat"];
export const coats=["cream","white","amber","rust","brown","black","gray","blue","teal","green","pink","red","violet"];
export const markings=["plain","spots","stripes","scales"];
export const traits=["feathery gills","antlers","nose horn","long ears","quills","crest","tusks","whiskers","shell plates","flippers","webbed feet","tail fin","ringed tail","long snout","antennae"];
const str={type:"string"};
const schema={type:"object",additionalProperties:false,properties:{
  layout:{type:"string",enum:["animal-portrait"]},title:str,summary:str,
  subjects:{type:"array",minItems:1,maxItems:6,items:{type:"object",additionalProperties:false,properties:{
    name:str,body:{type:"string",enum:bodies},coat:{type:"string",enum:coats},marking:{type:"string",enum:markings},
    traits:{type:"array",maxItems:3,items:{type:"string",enum:traits}}
  },required:["name","body","coat","marking","traits"]}}
},required:["layout","title","summary","subjects"]};
export const profileFormat={type:"json_schema",json_schema:{name:"animal_portrait",strict:true,schema}};
export const profileSystem="Choose the body and visible identifying traits for an actual animal illustration. Choose one subject per animal requested. Choose the closest silhouette for each species. Prefer its anatomical family, for example a newt has a salamander body and a porcupine has a rodent body. Coat is the main body color; use the requested color if specified. Use up to three distinctive traits present in the species, with an empty array if no listed trait applies. Use plain marking unless a different marking belongs on most of that body. Keep names short, and write a one-sentence visual caption. The user's photo or source takes priority when provided. Return only the structured portrait.";
export function validProfile(v){
  const text=(s,n)=>typeof s==="string"&&s.trim()&&s.length<=n;
  return v?.layout==="animal-portrait"&&text(v.title,240)&&typeof v.summary==="string"&&v.summary.length<=1000
    &&Array.isArray(v.subjects)&&v.subjects.length>=1&&v.subjects.length<=6
    &&v.subjects.every(a=>a&&text(a.name,70)&&bodies.includes(a.body)&&coats.includes(a.coat)&&markings.includes(a.marking)
      &&Array.isArray(a.traits)&&a.traits.length<=3&&a.traits.every(t=>traits.includes(t)));
}

// Accessories should attach to anatomy this silhouette can represent.
const fits={
  "feathery gills":["salamander"],
  "antlers":["hoofed","long-neck"],"nose horn":["hoofed","lizard"],"long ears":["rodent","rabbit","hoofed","canine","cat","bat"],
  "quills":["rodent","fish","lizard"],"crest":["bird","owl","lizard","salamander"],"tusks":["bear","hoofed","whale"],
  "whiskers":["rodent","rabbit","cat","canine","bear","fish"],"shell plates":["turtle","lizard","rodent","insect"],
  "flippers":["whale","turtle","fish","shark","bird"],"webbed feet":["bird","frog","salamander","lizard","rodent","bear"],
  "tail fin":["salamander","fish","shark","whale"],"ringed tail":["canine","cat","rodent","bear","lizard"],
  "long snout":["canine","hoofed","rodent","lizard","whale","fish"],"antennae":["insect","butterfly"]
};
export function fitProfile(v){
  if(!validProfile(v))return null;
  let trimmed=false;
  const subjects=v.subjects.map(s=>{
    const traits=[...new Set(s.traits)].filter(t=>fits[t].includes(s.body));
    if(traits.length!==s.traits.length)trimmed=true;
    return {...s,traits};
  });
  return {...v,subjects,summary:trimmed?"":v.summary};
}
