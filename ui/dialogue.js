// Keep spoken lines and speaker identity separate from the scene captions.
const string={type:"string"};
const schema={type:"object",additionalProperties:false,required:["layout","title","left","right","lines"],
  properties:{layout:{type:"string",enum:["dialogue"]},title:string,left:string,right:string,
    lines:{type:"array",minItems:2,maxItems:8,items:{type:"object",additionalProperties:false,required:["speaker","text"],
      properties:{speaker:{type:"string",enum:["left","right"]},text:string}}}}};
export const dialogueFormat={type:"json_schema",json_schema:{name:"stick_dialogue",strict:true,schema}};
export const dialogueSystem="Draw a conversation as a two-character stick comic. Return the required JSON. Use the requested character names (or invent two distinct names), in left and right. Each item in lines is one actual spoken utterance, with its speaker left or right. Both characters must speak. Write 2 to 8 short lines in the user's language. Address the specific topic, honor previous turns, and respect provided source material. Use a short scene title. Write direct dialogue, with no stage directions or numbered outline.";
export function dialogueIntent(question) {
  return /\b(?:convos?|conversation[s]?|dialog(?:ue)?s?|chit[- ]?chat|speaking to each other|talk(?:ing)? (?:to|with|about)|chat(?:ting)? (?:with|about|to)|having a chat|(?:characters?|people|friends?|strangers?|figures?) (?:are )?(?:talking|chatting|speaking))\b/i.test(question)
   || /(?:đối thoại|trò chuyện|nói chuyện)/iu.test(question);
}
const bounded=(x,max)=>typeof x==="string"&&Boolean(x.trim())&&Array.from(x).length<=max;
export function validDialogue(v) {
 return v?.layout==="dialogue"&&bounded(v.title,200)&&bounded(v.left,64)&&bounded(v.right,64)
  &&v.left.trim().toLocaleLowerCase()!==v.right.trim().toLocaleLowerCase()&&Array.isArray(v.lines)&&v.lines.length>=2&&v.lines.length<=8
  && v.lines.every(l=>l&&["left","right"].includes(l.speaker)&&bounded(l.text,340))&&new Set(v.lines.map(l=>l.speaker)).size===2;
}
export const dialogueText=v=>[v.title,...v.lines.map(l=>v[l.speaker]+": "+l.text)].join("\n");
const names=["Nico","Mara","Ari","Kit","Lan","Tess","Noor","Milo","Rio","Jules","Remy","Jin"];
const scenes=[
 ["The lost bookmark","Is that my bookmark?","The one that says ‘do not lose’?","Yep. It hasn't been very persuasive.","Here. Give it another chance."],
 ["The wrong umbrella","Why are there stars inside your umbrella?","So I can stargaze when it rains.","Can I take a look?","Sure. The forecast looks excellent."],
 ["A seat by the window","Is this seat taken?","Only by my imaginary friend.","Mind if I join you both?","Go ahead. He's saving the window."],
 ["At the station","Did we just miss the train?","We did. I waved at it.","Did it wave back?","Just the person holding my coffee."],
 ["Two library cards","Do you know where the mystery shelf is?","I did yesterday. Now it's missing.","That feels a bit too perfect.","Let's ask the librarian for a clue."]
];
function pick(n){return crypto.getRandomValues(new Uint32Array(1))[0]%n;}
export function instantDialogue(q) {
 // Only an unconstrained English request can take this local illustrated shortcut.
 const words=q.toLowerCase().replace(/[.,?!’'()–—-]/g," ").trim().split(/\s+/);
 const allowed=new Set("please can could you for me create make draw show sketch illustrate write generate give a an the two 2 random simple short quick small different fictional characters character people persons friends strangers stick figures figure style in as having have talking talk chatting speak speaking with to each other between conversation convo dialogue dialog comic strip storyboard cartoon".split(" "));
 if(!dialogueIntent(q)||!words.every(w=>allowed.has(w)))return null;
 const left=names[pick(names.length)],others=names.filter(n=>n!==left),right=others[pick(others.length)];
 const [title,...lines]=scenes[pick(scenes.length)];
 return {layout:"dialogue",title,left,right,lines:lines.map((text,i)=>({speaker:i%2?"right":"left",text}))};
}
