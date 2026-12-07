import {validPlating,enrichDish} from "./plated-food.js";
import {sushiSheet,dishSides,hueNoodles} from "./plated-art.js";

const forms=["folded","round","soup","noodles","dumplings","rolls","sandwich","skewers","rice","salad","sliced","pastry","slice","scoops","whole"];
const colors={gold:"#daa350",cream:"#f3dca6",white:"#f8edda",brown:"#9f6342",dark:"#643b33",red:"#b8523b",pink:"#c87966",green:"#829446",orange:"#df883e",purple:"#93657e"};
export const dishTextures=["toasted","grill-marks","melted-cheese","shredded-filling","noodle-strands","sauce-stripes","crosshatch","flakes","herbs","seeds","vegetables","spiral","layers","berries","slices","crumbs","leaf","glaze"];
const palette=Object.keys(colors);
const choice=values=>({type:"string",enum:values});
const feature={type:"string"};
export const dishSchema={type:"object",additionalProperties:false,properties:{
  layout:choice(["dish"]),title:{type:"string"},summary:{type:"string"},
  form:choice(forms),base:choice(palette),features:{type:"array",minItems:0,maxItems:5,items:feature}
},required:["layout","title","summary","form","base","features"]};
export const dishFormat={type:"json_schema",json_schema:{name:"dish_illustration",strict:true,schema:dishSchema}};
export const dishVocabulary="Forms: "+forms.join(", ")+". Textures: "+dishTextures.join(", ")+". Colors: "+palette.join(", ")+".";
export const dishSystem=[
  "Illustrate the food the user named as it is served. Use layout dish, its actual name as title and one short visual description as summary.",
  "Choose the dominant silhouette: folded for a folded tortilla, round for a flat pancake or pie, soup for broth, noodles for a tangle of strands, dumplings for small pleated parcels, rolls for cylinders, sandwich for stacked bread, skewers for grilled pieces on sticks, rice for a mound of grains, salad for leaves, sliced for slices of meat, pastry for curved or baked dough, slice for a wedge of cake, scoops for ice cream, whole for one irregular solid serving.",
  "In features use short strings, each exactly one texture, one space, and one color. For example: toasted brown. Use [] for a plain surface.",
  dishVocabulary,
  "Name visible toppings precisely in the description, including fish, vegetables and type of egg. A surface texture describes a surface and cannot stand in for a whole egg or fish fillet.",
  "Choose a base color and up to five visible surface or filling details, each with its own color. Only include details that belong on this dish. Toasted is for brown griddle spots. Shredded-filling and melted-cheese appear inside a fold. Sauce-stripes and crosshatch are distinct sauce patterns. Use the attached reference when present. Do not turn a dish into steps or show a live animal."
].join(" ");
const foodNouns={
  folded:"tortilla|wrap|quesadilla", round:"pancake|flatbread|base|crust",
  soup:"broth|soup",noodles:"noodles|broth",sandwich:"bread|bun",pastry:"pastry|dough|crust",rice:"rice|grains",
  slice:"cake|filling|crust",dumplings:"wrapper|dumplings?",rolls:"wrapper|rolls?",salad:"leaves|greens"
};
const colorWords={"golden-brown":"gold","golden brown":"gold",golden:"gold",yellow:"gold",beige:"cream",ivory:"cream",black:"dark",...Object.fromEntries(palette.map(c=>[c,c]))};
function describedColor(form,question,summary){
  if(!Object.hasOwn(foodNouns,form))return;
  const expression=new RegExp("\\b("+Object.keys(colorWords).join("|")+")\\s+(?:(?:folded|crisp|crispy|grilled|toasted|wheat|corn|rice|flour|egg|savory|savoury|thin|thick|curry)\\s+){0,2}(?:"+foodNouns[form]+")\\b","i");
  const match=expression.exec(question)||expression.exec(summary);
  return match?colorWords[match[1].toLowerCase()]:undefined;
}
export function decodeDish(v,question="",hasReference=false){
  if(v?.layout!=="dish")return null;
  // Open-ended drawing requests share one compact list of marks. Interpret only
  // the same controlled shapes and textures that are available to a named dish.
  if(Array.isArray(v.marks)){
    if(v.marks.length>16||!v.marks.every(s=>typeof s==="string"&&s.length<=100))return null;
    const field=key=>v.marks.find(s=>s.startsWith(key+" "))?.slice(key.length+1).trim();
    v={layout:"dish",title:v.title,summary:v.summary,form:field("form"),base:field("base"),features:v.marks.filter(s=>!/^(?:form|base) /.test(s))};
  }
  if(!Array.isArray(v.features)||v.features.length>5)return null;
  const features=[];
  // Some local models send the allowed texture without its optional color.
  const defaults={toasted:"brown","grill-marks":"dark","melted-cheese":"gold","shredded-filling":"cream","noodle-strands":"cream","sauce-stripes":"brown",crosshatch:"cream",flakes:"brown",herbs:"green",seeds:"cream",vegetables:"green",spiral:"cream",layers:"cream",berries:"red",slices:"brown",crumbs:"gold",leaf:"green",glaze:"cream"};
  for(const item of v.features){
    let texture,color;
    if(typeof item==="string"&&item.length<90){
      const words=item.trim().toLowerCase().split(/\s+/);
      const bare=words.join("-").replace(/^texture-/,"");
      if(Object.hasOwn(defaults,bare)){texture=bare;color=defaults[bare];}
      else{color=words.pop();texture=words.join("-").replace(/^texture-/,"");}
    }else if(item&&typeof item==="object"){
      ({texture,color}=item);
    }
    if(typeof color!=="string"||!dishTextures.includes(texture)||features.some(f=>f.texture===texture))continue;
    color=Object.hasOwn(colorWords,color)?colorWords[color]:color;
    if(Object.hasOwn(colors,color))features.push({texture,color});
  }
  const dish={layout:"dish",title:v.title,summary:v.summary,form:v.form,base:v.base,features};
  if(!validDish(dish))return null;
  dish.base=describedColor(dish.form,question,dish.summary)||dish.base;
  const description=question+" "+dish.summary;
  if(dish.form==="folded"){
    dish.features=dish.features.filter(f=>{
      if(f.texture==="sauce-stripes"||f.texture==="crosshatch")return /\b(?:sauce|salsa|drizzl|striped|dressing|crema|glaze)/i.test(description);
      if(f.texture==="crumbs")return /\b(?:crumb|crumbs|crumbled|crumbly|breadcrumbs)\b/i.test(description);
      return true;
    });
  }
  if(dish.form==="soup"&&/\b(?:noodles?|vermicelli)\b/i.test(description)&&!/\b(?:no|without) (?:any )?noodles?\b/i.test(description)&&!dish.features.some(f=>f.texture==="noodle-strands")){
    dish.features=[{texture:"noodle-strands",color:"cream"},...dish.features.slice(0,4)];
  }
  return enrichDish(dish,question,hasReference);
}
// A small local model can describe a dish accurately while misplacing its drawing
// coordinates. Use a named food shape only when the description identifies one.
const foodShapes=[
  ["folded",/\b(?:folded (?:corn |flour )?(?:tortilla|flatbread)|quesadilla|taco)\b/,"gold"],
  ["round",/\b(?:pancakes?|flatbread|crepe|crêpe|round pie|waffle)\b/,"gold"],
  ["soup",/\b(?:soup|broth|stew)\b/,"brown"],
  ["noodles",/\b(?:noodles?|pasta|spaghetti|vermicelli)\b/,"cream"],
  ["dumplings",/\b(?:dumplings?|wontons?|gyoza)\b/,"cream"],
  ["rolls",/\b(?:spring rolls?|rice.paper rolls?|sushi rolls?|rolled pastry)\b/,"cream"],
  ["sandwich",/\b(?:sandwich|burger|filled bun)\b/,"gold"],
  ["skewers",/\b(?:skewers?|kebabs?|satay)\b/,"brown"],
  ["rice",/\b(?:rice|risotto|pilaf)\b/,"cream"],
  ["salad",/\b(?:salad|leafy greens)\b/,"green"],
  ["sliced",/\b(?:pork belly|sliced (?:meat|beef|pork|chicken))\b/,"brown"],
  ["pastry",/\b(?:croissant|pastry|turnover)\b/,"gold"],
  ["slice",/\b(?:slice of (?:cake|pie)|cake slice|cheesecake)\b/,"cream"],
  ["scoops",/\b(?:ice cream|gelato|sorbet)\b/,"cream"]
];
const visibleFeatures=[
  [/\b(?:cabbage|greens|vegetables|lettuce|peppers)\b/,"vegetables","green"],
  [/\b(?:pork|sliced beef|sausage|bacon)\b/,"slices","brown"],
  [/\b(?:shredded|pulled|filled with chicken)\b/,"shredded-filling","cream"],
  [/\b(?:cheese|cheesy)\b/,"melted-cheese","gold"],
  [/\b(?:seared|grilled|charred)\b/,"grill-marks","brown"],
  [/\b(?:toasted|griddled|browned)\b/,"toasted","brown"],
  [/\b(?:sauce|drizzle|drizzled)\b/,"sauce-stripes","dark"],
  [/\b(?:mayonnaise|mayo|crosshatch)\b/,"crosshatch","cream"],
  [/\b(?:bonito|flakes)\b/,"flakes","brown"],
  [/\b(?:scallions?|chives?|herbs?|parsley|cilantro|green onions?)\b/,"herbs","green"],
  [/\b(?:sesame|seeds?)\b/,"seeds","cream"],
  [/\b(?:berries|strawberries)\b/,"berries","red"]
];
export function dishFromDescription(v,question,hasReference=false){
  if(typeof v?.summary!=="string"||typeof v.title!=="string")return null;
  const text=v.summary.toLowerCase();
  const head=text.split(/[,.;]|\b(?:with|topped|filled|covered|served|containing|eating|eats|holding|carrying|beside|shaped like)\b/)[0].split(/\s+/).slice(0,15).join(" ");
  if(/\b(?:child|person|people|chef|student|boy|girl|woman|man|family|dog|cat|puppy|kitten|toy|machine|vehicle|sculpture|painting of a|map|diagram|graph|robot)\b/.test(head))return null;
  const shape=foodShapes.find(([,match])=>match.test(head));
  if(!shape)return null;
  const [form,,base]=shape,features=[];
  for(const [has,texture,color] of visibleFeatures)if(has.test(text)&&features.length<5)features.push({texture,color});
  return decodeDish({layout:"dish",title:v.title,summary:v.summary,form,base,features},question,hasReference);
}
export function validDish(v){
  return v?.layout==="dish"&&validPlating(v)&&typeof v.title==="string"&&!!v.title.trim()&&v.title.length<=240&&typeof v.summary==="string"&&v.summary.length<=1200&&forms.includes(v.form)&&Object.hasOwn(colors,v.base)&&Array.isArray(v.features)&&v.features.length<=5&&v.features.every(f=>f&&dishTextures.includes(f.texture)&&Object.hasOwn(colors,f.color));
}

const outline="#704b38";
function brush(parent,add){
  return {
    p:(d,fill="none",stroke=outline,width=2)=>add(parent,"path",{d,fill,stroke,"stroke-width":width,"stroke-linecap":"round","stroke-linejoin":"round"}),
    e:(cx,cy,rx,ry,fill,stroke="none",width=1)=>add(parent,"ellipse",{cx,cy,rx,ry,fill,stroke,"stroke-width":width})
  };
}
function silhouette(group,add,v){
  const {p,e}=brush(group,add),fill=colors[v.base];
  switch(v.form){
  case "folded":
    p("M-124 28 Q-86 -75 9 -74 Q85 -69 124 17 Q51 62 -118 48Z","#aa7341");
    p("M-124 24 Q-77 -78 12 -72 Q81 -62 121 10 Q33 49 -124 38Z",fill);
    p("M-120 37 Q0 47 120 11 Q99 28 54 37 Q-19 51 -117 46Z","#c18747");
    p("M-100 28 Q-20 38 91 13","none","#e6bd79",2);break;
  case "round":
    e(0,9,122,64,"#ae7941",outline,2.3);e(0,0,122,63,fill,outline,2.3);
    p("M-103 31 Q-73 53 -33 53 M53 48 l18 -6","none","#e2b579",2.2);break;
  case "soup":
  case "noodles":
    p("M-145 -8 Q-117 83 0 85 Q113 85 145 -8Z","#9ab2aa","#526e6c",2.5);
    e(0,-8,145,60,"#e1e5d7","#526e6c",2.4);e(0,-7,132,49,fill,"#9e9277",1.8);
    if(v.form==="noodles")for(let i=0;i<10;i++){const y=-36+i*6;p("M-91 "+y+" q22 -17 45 -2 t47 2 t52 -7 q22 -3 37 2","none",i%2?"#f5dfac":"#ceab6a",3.6);}
    break;
  case "dumplings":
    for(const [x,y,a] of [[-75,-12,-12],[18,-21,8],[65,21,12],[-39,28,2]]){
      const local=add(group,"g",{transform:"translate("+x+" "+y+") rotate("+a+")"}),b=brush(local,add);
      b.p("M-43 12 Q-39 -8 -20 -20 Q-5 -34 16 -27 Q33 -18 44 4 Q39 22 8 26 Q-24 26 -43 12Z",fill);
      for(const k of [-22,-10,2,14])b.p("M"+k+" 6 q6 -11 2 -22","none","#b5956c",2);
    }break;
  case "rolls":
    for(const [x,y,a] of [[-38,-18,15],[34,5,14],[-16,33,12]]){
      const local=add(group,"g",{transform:"translate("+x+" "+y+") rotate("+a+")"}),b=brush(local,add);
      b.p("M-73 -16 Q-64 -23 -55 -22 L55 -22 Q80 -20 76 8 Q71 25 51 24 L-59 21 Q-78 19 -73 -16Z",fill);b.e(56,0,19,21,"#e0bc86",outline,1.7);b.e(57,0,12,15,"#9e6c4a");b.p("M51 -8 q11 -7 14 4 q-2 10 -11 8","none","#e3c58e",2);
    }break;
  case "sandwich":
    p("M-112 16 Q-22 -52 99 -11 L115 31 Q48 68 -94 53Z",fill);
    p("M-111 14 L-61 -44 Q4 -74 96 -25 L112 17 Q36 58 -97 40Z","#b37842");
    p("M-113 4 L-74 -43 Q-6 -79 85 -41 L107 3 Q28 43 -104 32Z",fill);
    p("M-94 26 Q-15 38 83 8","none","#edc78f",2.2);break;
  case "skewers":
    for(const [x,y] of [[-28,-24],[0,7],[28,35]]){
      p("M"+(x-98)+" "+(y+29)+" l202 -61","none","#9b7650",4);
      for(let i=0;i<4;i++){const cx=x-59+i*36,cy=y+16-i*11;p("M"+(cx-16)+" "+cy+" q-1 -13 12 -17 l16 2 q10 9 1 23 l-17 4Z",fill);}
    }break;
  case "rice":
    p("M-105 32 Q-98 -9 -70 -28 Q-27 -66 13 -55 Q69 -55 99 5 Q117 37 79 48 Q-10 69 -93 47Z",fill);
    for(let j=0;j<5;j++)for(let i=0;i<8;i++){const x=-68+i*18+(j%2)*5,y=-20+j*13+(i%3)*2;p("M"+x+" "+y+" l6 -3","none","#e8d2a4",2.2);}break;
  case "salad":
    for(const [x,y,a] of [[-70,-2,-32],[-40,-22,13],[0,-18,-10],[36,-22,36],[70,-6,49],[-63,24,-53],[-18,26,1],[37,20,39],[5,4,22]]){
      const l=add(group,"g",{transform:"translate("+x+" "+y+") rotate("+a+")"}),b=brush(l,add);
      b.p("M0 29 Q-33 18 -33 -6 Q-24 -2 -23 -18 Q-2 -13 7 -29 Q31 -19 23 3 Q30 17 0 29Z",fill,"#586942",1.6);b.p("M-1 23 l9 -33","none","#bbbd80",1.6);
    }break;
  case "sliced":
    for(let i=0;i<5;i++){const l=add(group,"g",{transform:"translate("+(-40+i*17)+" "+(-34+i*15)+") rotate(-12)"}),b=brush(l,add);
      b.p("M-70 -2 Q-47 -25 -5 -22 Q53 -22 70 -8 Q63 10 30 15 Q-34 26 -68 14Z",fill);
      b.p("M-60 9 Q-24 20 15 13 Q45 9 57 3","none","#e5b395",2);}
    break;
  case "pastry":
    p("M-112 34 Q-114 -30 -58 -49 Q11 -91 85 -34 Q103 -24 110 29 Q74 3 55 1 Q10 38 -53 7 Q-72 -1 -112 34Z",fill);
    for(const x of [-66,-38,-6,24,50])p("M"+x+" -40 q17 18 11 43","none","#a2764c",2.4);break;
  case "slice":
    p("M-110 4 L35 -59 L108 -20 L102 39 L-101 54Z",fill);
    p("M-109 5 L34 -60 Q84 -51 109 -22 L-101 25Z","#e2bb8c");
    p("M-99 39 L100 7","none","#f4d9ab",5);break;
  case "scoops":
    e(-45,15,46,39,fill,outline,2);e(39,17,49,38,fill,outline,2);e(-1,-27,45,39,fill,outline,2);
    for(const [x,y] of [[-67,1],[19,5],[-23,-38]])p("M"+x+" "+y+" q11 -11 23 -10","none","#f1d8b7",2.4);break;
  default:
    p("M-111 25 Q-116 -18 -70 -33 Q-36 -59 13 -55 Q35 -52 57 -38 Q102 -36 115 -1 Q125 34 71 48 Q12 69 -63 50 Q-100 49 -111 25Z",fill);
  }
}
function texture(group,add,detail,form){
  const {p,e}=brush(group,add),c=colors[detail.color];
  const dots=[[-70,-9],[-57,8],[-35,-25],[-26,12],[-2,-34],[11,-11],[21,14],[45,-20],[59,8],[73,-6]];
  const edge=(form==="folded"||form==="sandwich");
  switch(detail.texture){
  case "toasted":case "crumbs":case "flakes":case "seeds":
    for(const [i,[x,y]] of dots.entries()){
      if(detail.texture==="flakes")p("M"+x+" "+y+" q7 -4 14 -1 l-6 4 -6 1Z",c,"none");
      else if(detail.texture==="seeds")e(x,y,3,1.7,c);
      else e(x,y,detail.texture==="toasted"?5+i%4:2+i%2,detail.texture==="toasted"?2.4+i%2:1.8,c);
    }break;
  case "noodle-strands":
    for(let i=0;i<6;i++){const y=-25+i*7;p("M-61 "+y+" q13 -10 27 -2 t33 1 t32 -6 q12 -2 21 3","none",c,2.8);}break;
  case "sauce-stripes":case "crosshatch":
    for(let i=0;i<7;i++){
      const x=-81+i*23,len=43-Math.abs(i-3)*6;
      if(detail.texture==="crosshatch")p("M"+(x-11)+" "+(-len)+" q7 15 18 37 t9 "+(len*2-37),"none",c,2.8);
      else p("M"+(x-12)+" "+len+" q12 -7 23 -32 t11 "+(-len*2+32),"none",c,4.2);
    }break;
  case "melted-cheese":case "shredded-filling":
    if(edge){
      for(let i=0;i<11;i++){
        const x=-96+i*17,y=40-Math.pow(i/10,2)*21;
        p("M"+x+" "+y+(detail.texture==="melted-cheese"?" q4 -2 8 3 t8 -2":" l5 -3 5 1 m-5 4 7 -3"),"none",c,detail.texture==="melted-cheese"?3.8:2.5);
      }
    }else for(const [x,y] of dots)p("M"+x+" "+y+" q6 -4 11 -3","none",c,2.7);
    break;
  case "grill-marks":case "layers":
    for(let i=0;i<5;i++){const x=-69+i*31;if(detail.texture==="grill-marks")p("M"+x+" 23 q8 -18 23 -42","none",c,3.5);else p("M-78 "+(18+i*5)+" q67 12 151 -12","none",c,2.2);}break;
  case "slices":case "berries":case "vegetables":
    for(const [i,[x,y]] of dots.entries()){if(i%2)continue;e(x,y,detail.texture==="slices"?14:7,detail.texture==="slices"?6:5,c,outline,1);if(detail.texture!=="slices")e(x-1.5,y-2,1.6,1,"#f0d9a9");}break;
  case "spiral":
    p("M0 -3 q8 -7 16 -2 q7 12 -13 16 q-27 3 -32 -14 q-1 -20 31 -25 q37 -5 54 15 q14 24 -34 38 q-59 13 -81 -15","none",c,3.6);break;
  case "leaf":case "herbs":
    for(const [i,[x,y]] of dots.entries()){if(detail.texture==="leaf"&&i%3)continue;p("M"+x+" "+y+" q4 -5 10 -6 q-2 7 -10 8Z",c,"none");}break;
  case "glaze":
    p("M-69 -6 q15 -9 34 -10 M-19 -22 q13 -5 25 -4 M41 19 q13 -2 25 -7","none",c,3.6);
  }
}
export function dishSheet(v,{canvas,add}){
  if(v.plating)return sushiSheet(v,{canvas,add});
  const root=canvas(640,320,v);root.classList.add("dish-sheet");
  const g=add(root,"g",{transform:"translate(320 159)","data-dish-form":v.form}),{e}=brush(g,add);
  if(!["soup","noodles"].includes(v.form)){
    e(2,17,215,105,"#d9cfb8");e(0,7,217,105,"#e5eadc","#67847d",2.4);e(0,5,197,89,"#f9efda","#9ba99a",1.5);
  }else e(0,76,121,13,"#d6cbb4");
  silhouette(g,add,v);
  if(v.broth==="hue")hueNoodles(g,add);
  for(const feature of v.features){if(v.broth==="hue"&&feature.texture==="noodle-strands")continue;const layer=add(g,"g",{"data-food-texture":feature.texture});texture(layer,add,feature,v.form);}
  dishSides(root,add,v);return root;
}
