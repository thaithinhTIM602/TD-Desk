import assert from "node:assert/strict";
import {rerankPassages} from "../ui/rerank.js";
import {restoreNotes} from "../ui/notebook.js";
const hits=Array.from({length:25},(_,i)=>({name:"doc"+(i%3),text:"passage "+i}));
const signal=new AbortController().signal;
const ranked=await rerankPassages("why",hits,async(route,b)=>{
  assert.equal(route,"/v1/rerank");assert.equal(b.documents.length,20);
  return {results:b.documents.map((_,index)=>({index,relevance_score:index}))};
},signal,false);
assert.deepEqual(ranked,hits.slice(15,20).reverse());
for(const response of [()=>{throw Error("offline")},()=>({results:[]}),()=>({results:hits.slice(0,20).map(()=>({index:0,relevance_score:1}))})]){
  assert.deepEqual(await rerankPassages("why",hits,response,signal,false),hits.slice(0,5));
}
await assert.rejects(rerankPassages("why",hits,()=>{throw Object.assign(Error("reconnect"),{status:401})},signal,false));
const stored={name:"prior",chunks:[{text:"keep my citation",vector:Buffer.alloc(384*4).toString("base64")}]};
const saved=await restoreNotes(async p=>p==="/desk/notes"?{ids:["1"]}:structuredClone(stored));
assert.equal(saved.failed,0);assert.equal(saved.docs[0].keywordFallback,true);assert.equal(saved.docs[0].chunks[0].text,"keep my citation");
console.log("PASS: 20 to 5, keyword fallback, invalid scores, authorization, legacy notes.");
