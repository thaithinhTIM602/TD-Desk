import {maxSceneActors,poseForAction} from "./people-scenes.js";
export const poses=["stand","walk","run","sit","point","think","offer","receive","carry","reach","jump","wave","push","read","celebrate"];
export const props=["none","book","coins","ball","box","board","desk","clock","bag","plant","bench","flag"];
export const motions=["none","right","left","both","up","down"];
const actor=(name,pose,facing="right")=>({name,pose,facing});
const panel=(caption,actors,prop="none",motion="none")=>({caption,actors,prop,motion});
function sketch(title,summary,panels,takeaway){return {layout:"stick",title,summary,panels,takeaway};}
export function directSketch(q) {
  if(/\b(?:my notes|photo|image above|diagram above|as before|same person|previous|again)\b/i.test(q))return null;
  const basic=q.trim().replace(/[.!?]+$/g,"");
  if(/^(?:(?:please\s+)?(?:draw|make|show|sketch|illustrate)\s+)?(?:me\s+)?(?:a |one )?(?:(?:stick[- ]?(?:figure|person|man)|stickman|person|student)\s+)(?:who is |that is |is )?[\w -]{2,28}$/i.test(basic)){
    const tail=basic.toLowerCase().replace(/^.*?\b(?:stick[- ]?(?:figure|person|man)|stickman|person|student)\s+/i,"").replace(/^(?:who is |that is |is )/,"");
    const pose=poseForAction(tail.replace(/ (?:to the )?(?:left|right)$/,""));
    if(pose) {
      const facing=tail.includes("left")?"left":"right",label=basic.toLowerCase().includes("student")?"Student":"Figure";
      const props={read:"book",sit:"bench",push:"box",carry:"box"};
      return sketch("A figure in motion","", [panel(tail[0].toUpperCase()+tail.slice(1),[actor(label,pose,facing)],props[pose]||"none")],"");
    }
  }
  // Keep the instant scene specific. More detailed prompts go to the local scene planner.
  const exchange=/^(?:(?:please\s+)?(?:draw|show|sketch|illustrate)\s+)?(?:two |2 )(?:stick[- ]?figures?|people|students?)\s+(?:trading|exchanging|swapping)\s+(?:a |one )?book\s+for\s+(?:some )?(?:coins|money|cash)$/i;
  if(exchange.test(basic)){
    return sketch("A book changes hands","The same two people appear in each panel.",[
      panel("The seller offers a book.",[actor("Seller","offer"),actor("Buyer","receive","left")],"book","right"),
      panel("The buyer pays the seller.",[actor("Seller","receive"),actor("Buyer","offer","left")],"coins","left")
    ],"The book and the payment move in opposite directions.");
  }
  return null;
}
const string={type:"string"};
const choice=items=>({type:"string",enum:items});
const array=(items,minItems,maxItems)=>({type:"array",items,minItems,maxItems});
const object=properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
export function responseFormat(name,schema){return {type:"json_schema",json_schema:{name,strict:true,schema}};}
export const stickFormat=responseFormat("stick_scene",object({
  layout:choice(["stick"]),title:string,summary:string,
  panels:array(object({caption:string,actors:array(object({name:string,pose:choice(poses),facing:choice(["left","right"])}),1,maxSceneActors),prop:choice(props),motion:choice(motions)}),1,3),
  takeaway:string
}));
export const stickSystem="Draw the requested topic as a stick-figure sketch on paper. Output only the structured scene. Draw a portrait in one panel with every requested person in it, one actor entry per person. Preserve specified counts, names, roles and poses. Label repeated roles individually. Each panel can contain up to "+maxSceneActors+" actors in left-to-right order. Use up to three panels for a sequence. Facing controls the direction of the face and gestures. Use the prop and motion options for the central object and its movement. Depict the user's actual example, source and language. For an abstract concept, draw an everyday situation that explains it. Keep captions under 100 characters and the title and takeaway concise. Do not invent factual data.";
export function graphInstructions() {
  const coord={type:"array",minItems:2,maxItems:2,items:{type:"number"}};
  const schema=object({layout:choice(["graph","clarify"]),title:string,summary:string,xLabel:string,yLabel:string,scale:choice(["numeric","illustrative"]),series:array(object({name:string,points:array(coord,2,60),scatter:{type:"boolean"}}),0,5),marks:array(object({name:string,x:{type:"number"},y:{type:"number"}}),0,8),takeaway:string});
  return {format:responseFormat("coordinate_graph",schema), system:"Render a genuine two-axis graph for the user's request, using their language. Return the specified graphic JSON. For numeric graphs use ONLY data in the prompt, provided course source, or directly calculated from them. Put the independent variable on x, the dependent on y, and include units in axis labels. In market diagrams x is quantity and y is price. Points within each curve are in plotting order. Scatter=true draws dots only. Use marks for meaningful labelled intersections or turning points. For purely conceptual economics or science choose illustrative: coordinates then control shapes only and are never displayed as measurements. Label an illustration as an example in summary. Never treat a date, historical price, quote, or personal observation as known without input. If missing data prevents the requested graph, return layout clarify, empty series and marks, and the exact data needed in takeaway. Keep all text short and useful."};
}
