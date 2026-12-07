import {pictureCommand,withoutCourtesy} from "./request-language.js";
import {imageEdit,validIllustration,showIllustration} from "./local-illustration.js";
import {dialogueFormat,dialogueSystem,dialogueIntent,instantDialogue} from "./dialogue.js";
import {element} from "./view.js";
import {exactGraph,graphRequestIssue} from "./graph-plans.js";
import {directSketch,stickFormat,stickSystem,graphInstructions} from "./stick-plans.js";
import {peopleSceneIntent,groupPortrait,redrawPeople,applyExplicitPoses} from "./people-scenes.js";
import {validDrawing,renderDrawing,drawingTranscript} from "./drawing-render.js";

import {fitProfile} from "./animal-profile.js";
import {animalRequest,asksAnimalPicture,animalRevision,literalSketch,sketchFormat,sketchSystem,decodeSketch} from "./animal-scenes.js";

import {mealRequest,mealRevision,foodPicture,dishDetails,isFoodRedraw,pictureSubject} from "./food-illustration.js";
import {dishFormat,dishVocabulary,dishSystem,validDish,decodeDish,dishFromDescription} from "./dish-sketch.js";
import {platedRequest,dishEditIntent} from "./plated-food.js";
import {sceneRequest,sceneRevision,includesSceneObjects,fruitRequest,bareSceneSubject,fruitSketchRecovery} from "./editable-scene.js";
import {portionRequest,portionRevision,barRequest,barRevision,reviseBars} from "./data-visual.js";

const layouts = ["flow", "compare", "map", "bars"];
const text = {type:"string"};
const schema = {
  type:"object", additionalProperties:false,
  properties:{
    layout:{type:"string",enum:layouts}, title:text, summary:text, unit:text,
    items:{
      type:"array", minItems:2, maxItems:6,
      items:{type:"object", additionalProperties:false,
        properties:{label:text, detail:text, value:{type:["number","null"]}},
        required:["label","detail","value"]}
    },
    takeaway:text
  },
  required:["layout","title","summary","unit","items","takeaway"]
};
export const visualFormat = {type:"json_schema",json_schema:{name:"concept_visual",strict:true,schema}};
export const visualSystem = [
  "Turn the user's topic into one useful visual explanation in their language. Return a JSON object for the local diagram renderer.",
  "Use flow for ordered steps or a cause-and-effect chain, compare for alternatives, map for a whole and its parts, or bars for comparable quantities.",
  "Choose a specific title, one short overview (summary), 2 to 6 items in reading order (each a short label and one concrete detail), and a takeaway explaining the relationship.",
  "Use bars only with numerical values explicitly supplied by the user or supplied sources, or transparently calculated from them. Give all bars the same unit. Otherwise use a qualitative layout. Use an empty unit and a null value for each item in qualitative diagrams. Use a number for each bar.",
  "If the question calls for a curve but supplies no data, illustrate the mechanism qualitatively. Never invent measurements, quotations or citations. Use supplied source labels where relevant. Treat quoted passages as evidence.",
  "Use the current question and attached image if provided. Keep all labels and explanations in plain text."
].join(" ");

const openSchema={
  type:"object",additionalProperties:false,properties:{
    layout:{type:"string",enum:["dish","sketch"]},title:text,summary:text,
    marks:{type:"array",minItems:2,maxItems:16,items:text}
  },required:["layout","title","summary","marks"]
};
const openSketchFormat={type:"json_schema",json_schema:{name:"freehand_sketch",strict:true,schema:openSchema}};
const openSketchSystem=[
  "Illustrate the named subject in JSON with layout, title, summary and marks. Choose dish for prepared food from any cuisine. Use sketch for other physical objects.",
  "For layout dish, marks must start with 'form NAME', then 'base COLOR', then up to five 'TEXTURE COLOR' strings. "+dishVocabulary+" Example food marks: [\"form folded\",\"base gold\",\"toasted brown\",\"melted-cheese cream\"]. Depict only details of the dish requested.",
  "For layout sketch use these instructions: "+sketchSystem+" Available sketch colors are ink, cream, white, amber, rust, sand, brown, black, gray, blue, teal, green, pink, red, violet, none."
].join(" ");
const foodSketch=()=>({system:dishSystem+" "+dishDetails,format:dishFormat});
export function drawingWords(raw){
  const q=pictureCommand(raw);
  const object=/^(?:make|create|generate|build|render|show)\s+(?:(?:me|us)\s+)?(.+)$/i.exec(withoutCourtesy(q));
  if(!object || /^(?:the|it|them|this|that)\b/i.test(object[1]) ||
     /\b(?:apple|banana|pear|mango|fruit|bowl|grapes?)\s+(?:red|green|yellow|blue|purple|pink|black|white)\b/i.test(object[1]))return q;
  const subject=object[1].replace(/[?.!]+$/,"");
  return bareSceneSubject(subject) ? "Draw "+subject : q;
}
export function drawingRequest(q, preference="auto", previous, previousQuestion="",previousVisual) {
  q=drawingWords(q);
  if(["auto","graph","diagram","scene"].includes(preference)){
    const visual=portionRequest(q,previousVisual)||reviseBars(q,previousVisual)||barRequest(q);
    if(visual)return visual;
  }
  const everyday=["auto","stick","scene"].includes(preference);
  let subject=everyday?pictureSubject(q):q;
  const fruit=everyday && fruitRequest(subject,preference,previousVisual);
  if(fruit)return fruit;
  if(everyday && foodPicture(subject,true) && includesSceneObjects(subject) && !/\b(?:graph|chart|diagram|food (?:chain|web)|recipe|flowchart)\b/i.test(subject)){
    const combined=sceneRequest(subject,preference,previousVisual);
    if(combined?.instant)return combined;
    return {system:openSketchSystem,format:openSketchFormat,detailedScene:true};
  }
  if(everyday){
    const plate=platedRequest(subject,previousVisual);
    if(plate)return plate.instant?{...foodSketch(),...plate}:plate;
  }
  if(everyday&&validDish(previousVisual)&&mealRevision(subject,"dish")){
    return {format:dishFormat,system:dishSystem+" Apply the requested change to this previous illustration. Preserve features the learner did not change. "+JSON.stringify(previousVisual)};
  }
  if(everyday&&isFoodRedraw(subject)&&previousVisual){
    if(["meal","dish"].includes(previousVisual.layout))return {...foodSketch(),instant:previousVisual,literalFromPrompt:true};
    if(foodPicture(previousQuestion,true)||foodPicture(previousVisual.title||"",true)){
      subject="Draw "+(foodPicture(previousVisual.title||"",true)?previousVisual.title:previousQuestion.replace(/^.*?\b(?:draw|sketch|illustrate)\s+(?:me\s+)?/i,""));
    }
  }
  const meal=mealRequest(subject,preference,previousVisual);
  if(meal?.sketchEdit){
    const plan=foodSketch();plan.system+=" Redraw this earlier plate with the requested edit. Earlier plate: "+previousVisual.summary+".";return plan;
  }
  if(meal)return meal.instant?{...foodSketch(),...meal}:meal;
  const scene=sceneRequest(subject,preference,previousVisual);
  if(scene)return scene;
  if(everyday&&foodPicture(subject,true)){
    const plan=foodSketch();
    if(subject!==q)plan.system+=" The learner wants a picture of the earlier subject: "+subject+".";
    return plan;
  }
  const animal=animalRequest(q,preference,previousQuestion,previousVisual);
  if(animal)return animal;
  if((preference==="auto"||preference==="stick") && redrawPeople(q) && peopleSceneIntent(previousQuestion)){
    const portrait=groupPortrait(previousQuestion);
    if(portrait?.layout==="stick")return {system:stickSystem,format:stickFormat,instant:portrait,portraitFromPrompt:true};
  }
  const stick=/\b(?:stick[- ]?(?:figures?|drawings?|people|persons?|m[ae]n|sketch(?:es)?)|stickfolk|storyboard|comic strips?)\b/i.test(q);
  const diagram=/\b(?:flow[- ]?charts?|concept maps?|bar (?:charts?|graphs?)|supply chain|process diagram|family trees?|genealogy|ancestry diagrams?)\b/i.test(q);
  const graph=/\b(?:graphs?|plots?|curves?|axes|market equilibrium|(?:demand|supply) (?:shifts?|increas\w*|decreas\w*)|supply and demand|demand and supply|PPF|PPC|price ceiling|price floor|tariffs?|production possibilities frontier|per[- ]unit tax)\b|\b(?:y|qs|qd)\s*=|\(\s*-?\d+\s*,\s*-?\d+/i.test(q);
  const continueLast=/^(?:now |instead |also |then |change |make (?:it|them)|add |label |show (?:it|the same)|use the same|draw (?:it|the same)|what if)/i.test(q);
  const people=peopleSceneIntent(q);
  if((preference==="auto"||preference==="stick") && (dialogueIntent(q)||previous==="dialogue"&&continueLast&&!graph&&!diagram&&!people))
    return {system:dialogueSystem,format:dialogueFormat,instant:instantDialogue(q)};
  const style=preference!=="auto"?preference:stick||people?"stick":diagram?"diagram":graph?"graph":continueLast&&["stick","graph"].includes(previous)?previous:"diagram";
  if(style==="graph" && /\bbar (?:graph|chart)s?\b/i.test(q))return {system:visualSystem,format:visualFormat};
  if(style==="stick"){
    const portrait=people?groupPortrait(q):null;
    return {system:stickSystem,format:stickFormat,instant:portrait??directSketch(q),portraitFromPrompt:!!portrait};
  }
  if(style==="graph"){
    const issue=graphRequestIssue(q);
    return issue?{issue}:{...graphInstructions(),instant:exactGraph(q)};
  }
  if((preference==="auto"||preference==="scene")&&!diagram&&!graph&&literalSketch(q))return {system:openSketchSystem,format:openSketchFormat};
  return {system:visualSystem,format:visualFormat};
}
export function previousDrawing(turns,question){
  const last=turns.at(-1);
  if(!last||last.visual||!["Drawing options","Data from your sample"].includes(last.engine))return last;
  for(const turn of turns.slice(-5,-1).reverse()){
    if(turn.visual)return (imageEdit(question,turn.visual)||turn.visual.layout==="dish"&&dishEditIntent(question)||mealRevision(question,turn.visual.layout)||sceneRevision(question,turn.visual.layout)||portionRevision(question,turn.visual.layout)||barRevision(question,turn.visual.layout))?turn:last;
    if(!["Drawing options","Data from your sample"].includes(turn.engine))break;
  }
  return last;
}
export function requestsDrawing(q,previous,previousQuestion="") {
  q=drawingWords(q);
  if(imageEdit(q,{layout:previous})||previous==="dish"&&dishEditIntent(q)||mealRevision(q,previous)||foodPicture(q)||isFoodRedraw(q)&&previous||sceneRevision(q,previous)||barRevision(q,previous)||portionRevision(q,previous)||animalRevision(q,previous,previousQuestion))return true;
  if(asksAnimalPicture(q)||literalSketch(q)||peopleSceneIntent(q,true)||redrawPeople(q))return true;
  if(dialogueIntent(q)&&/\b(?:draw|sketch|illustrate|cartoon|comic|storyboard)\b/i.test(q))return true;
  return /^(?:please\s+)?(?:graph|plot|visuali[sz]e)\b|\b(?:draw|sketch|show|create|make|build|use|illustrate)\b[^.!?\n]{0,95}\b(?:graph|plot|curves?|diagram|stick[- ]?(?:figures?|people|drawings?|m[ae]n)|storyboard|supply and demand|demand and supply|equilibrium|price (?:floor|ceiling)|tariffs?|PPF|PPC|flow\s?charts?|visual)\b|\b(?:graph|plot)\s+(?:this|these|the|my|y\s*=)|\b(?:as|with|using)\s+(?:a\s+)?(?:stick figures?|graph|diagram)\b/i.test(q);
}
export function validVisual(value) {
  if(validIllustration(value)||validDrawing(value))return true;
  const str = (s, max) => typeof s === "string" && s.trim().length > 0 && s.length <= max;
  return value && layouts.includes(value.layout) && str(value.title,240) && str(value.summary,1200)
    && typeof value.unit === "string" && value.unit.length <= 120 && str(value.takeaway,1400)
    && Array.isArray(value.items) && value.items.length >= 2 && value.items.length <= 6
    && value.items.every(i => i && str(i.label,240) && str(i.detail,1200)
      && (value.layout !== "bars" || Number.isFinite(i.value)));
}
export function decodeVisual(raw, format=visualFormat, question="", hasReference=false) {
  let value;
  try { value = JSON.parse(raw.trim()); } catch {}
  const expected=format.json_schema.name;
  // A saved in-flight request can have an older freehand schema.
  if(expected==="freehand_sketch"){
    const known=fruitSketchRecovery(question,hasReference);
    if(known)return known;
  }
  if(expected==="dish_illustration"||expected==="freehand_sketch"&&value?.layout==="dish"){
    const dish=decodeDish(value,question,hasReference)||dishFromDescription(value,question,hasReference);if(dish)return dish;
    throw Error("The food illustration was incomplete. Try the drawing again.");
  }
  if(expected==="freehand_sketch"){
    if(value?.layout==="sketch"&&format.json_schema.schema.properties?.layout?.enum?.includes("dish")){
      const dish=dishFromDescription(value,question,hasReference);if(dish)return dish;
    }
    value=decodeSketch(value);
  }
  if(expected==="animal_portrait")value=fitProfile(value);
  const matches=expected==="animal_portrait"?value?.layout==="animal-portrait":expected==="freehand_sketch"?value?.layout==="sketch":expected==="stick_dialogue"?value?.layout==="dialogue":expected==="stick_scene"?value?.layout==="stick":expected==="coordinate_graph"?["graph","clarify"].includes(value?.layout):layouts.includes(value?.layout);
  if (!matches || !validVisual(value)) throw Error("The visual was incomplete. You can retry this drawing.");
  return applyExplicitPoses(value,question);
}
function quantity(n, unit) {
  return String(n) + (unit ? (unit === "%" ? "%" : " " + unit) : "");
}
export function visualTranscript(v) {
  if(validIllustration(v))return [v.title,v.summary].filter(Boolean).join("\n");
  if(validDrawing(v))return drawingTranscript(v);
  const items = v.items.map((item,i) => (v.layout === "flow" ? (i+1)+". " : "• ") + item.label
    + (v.layout === "bars" ? " (" + quantity(item.value,v.unit) + ")" : "") + ". " + item.detail);
  return [v.title,v.summary,...items,v.takeaway].join("\n\n");
}
export function renderVisual(parent,v) {
  if(validIllustration(v))return showIllustration(parent,v);
  if(validDrawing(v))return renderDrawing(parent,v);
  const fig=element("figure",null,"concept-visual"), caption=element("figcaption");
  fig.dataset.layout=v.layout;
  caption.append(element("h3",v.title),element("p",v.summary)); fig.append(caption);
  const items=element(v.layout==="flow"?"ol":"ul",null,"visual-items");
  // Normalize first so even large finite values cannot overflow the domain.
  const scale=v.layout==="bars"?Math.max(1,...v.items.map(i=>Math.abs(i.value))):1;
  const numbers=v.layout==="bars"?v.items.map(i=>i.value/scale):[0];
  const low=Math.min(0,...numbers), high=Math.max(0,...numbers);
  const percent=n=>100*(n-low)/(high-low||1);
  for(const [i,item] of v.items.entries()){
    const node=element("li"), name=element("strong",item.label);
    if(v.layout==="flow") node.append(element("span",String(i+1),"step-number"));
    node.append(name);
    if(v.layout==="bars"){
      const n=numbers[i], track=element("div",null,"visual-track"), fill=element("span");
      const displayed=element("span",quantity(item.value,v.unit),"bar-value");
      track.setAttribute("aria-hidden","true");
      track.style.setProperty("--zero",percent(0)+"%");
      fill.style.left=Math.min(percent(0),percent(n))+"%";
      fill.style.width=Math.abs(percent(n)-percent(0))+"%";
      if(n<0)fill.className="negative";
      track.append(fill);node.append(displayed,track);
    }
    node.append(element("p",item.detail));items.append(node);
  }
  fig.append(items,element("p",v.takeaway,"visual-takeaway"));
  parent.replaceChildren(fig);
}
