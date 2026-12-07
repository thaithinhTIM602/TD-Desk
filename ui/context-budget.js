import {chatInstructions} from "./chat-instructions.js";
import {compactEvidence} from "./learning-core.js";
// Keep the longest recent run of complete exchanges that fits the model's real prompt budget.
export async function fitSuffix(pairs,system,content,fits,questions=null,removedHistory=false){
 const prefix=system?[{role:"system",content:system}]:[],tail={role:"user",content};
 const current=typeof content==="string"&&!content.includes("Excerpts:")?content:"";
 const explicit=chatInstructions(questions||[...pairs.map(p=>p[0]?.content),current]);
 const reminder=explicit.length?"Earlier instructions you gave for this chat. Apply the most recent request if it changes them.\n"+explicit.join("\n")+"\n\nCurrent request:\n":"";
 const withReminder=typeof content==="string"?reminder+content:Array.isArray(content)?[{type:"text",text:reminder},...content]:content;
 const build=start=>compactEvidence([...prefix,...pairs.slice(start).flat(),(start||removedHistory)&&reminder?{role:"user",content:withReminder}:tail]);
 const full=build(0);
 if(await fits(full))return {messages:full,trimmed:0};
 let lo=0,hi=1,best=null;
 while(hi<=pairs.length){
  const attempt=build(hi);
  if(await fits(attempt)){best=attempt;break;}
  lo=hi;
  if(hi===pairs.length)break;
  hi=Math.min(pairs.length,hi*2);
 }
 if(!best)throw Object.assign(Error("This message is too long for the local context. Add it as a source note or ask about a shorter excerpt."),{code:"context"});
 while(hi-lo>1){
  const mid=Math.floor((lo+hi)/2), attempt=build(mid);
  if(await fits(attempt)){hi=mid;best=attempt;}else lo=mid;
 }
 return {messages:best,trimmed:hi};
}
