import assert from "node:assert/strict";
import {modelQuiz} from "../ui/learning-practice.js";
const valid=Array.from({length:5},(_,i)=>({prompt:"Question "+i,options:["A","B","C","D"],correct:i%4,why:"Example."}));
const signal=new AbortController().signal;
for(const bad of [null, {}, [...valid.slice(1),valid[1]], valid.map(x=>({...x,extra:true})),valid.map(x=>({...x,correct:4})),valid.map(x=>({...x,options:["A","a","B","C"]})),valid.map(x=>({...x,why:3}))]){
 let n=0;
 const quiz=await modelQuiz("Demand",async(s,p,fmt)=>{assert.equal(fmt.items.additionalProperties,false);return ++n===1?bad:valid;},signal);
 assert.equal(n,2);assert.equal(quiz.items.length,5);
}
let n=0;
await assert.rejects(modelQuiz("Demand",async()=>{n++;throw new SyntaxError("truncated");},signal));
assert.equal(n,3);
n=0;
await assert.rejects(modelQuiz("Demand",async()=>{n++;throw Error("offline");},signal));
assert.equal(n,1);
const cancelled=new AbortController();cancelled.abort();
await assert.rejects(modelQuiz("Demand",()=>assert.fail(),cancelled.signal));
console.log("PASS quiz constraints, retry limit, cancellation and transport errors");
const {retryWithExamples}=await import("../ui/learning-practice.js");
const source="An increase in demand raises the equilibrium price.";
const item={id:"demand",prompt:"Old question",why:source,ref:{text:source}};
const fresh={index:0,prompt:"What happens to the price?",options:["Rises","Falls","Doubles","Vanishes"],correct:0,why:source,quote:source};
let attempts=0;
await retryWithExamples({items:[item]},[{id:"demand"}],async()=>++attempts===1?[{...fresh,quote:"Unrelated text"}]:[fresh],signal);
assert.equal(attempts,2);assert.equal(item.prompt,fresh.prompt);
console.log("PASS source-grounded quiz retries");
