import test from "node:test";
import assert from "node:assert/strict";
import {hotelComparison} from "../ui/learning-core.js";
import {localPicture} from "../ui/local-illustration.js";
const data="Hotel A has 200 rooms, 80% occupancy, and a $150 ADR. Hotel B has 150 rooms, 70% occupancy, and a $180 ADR. ";
for(const [question,expect] of [
 ["Which has lower RevPAR? By how much?",["Lower RevPAR: Hotel A.","$6 per available room"]],
 ["Which earns less total room revenue and by how much?",["Lower total room revenue: Hotel B.","$5,100 per night"]],
 ["Which has lower RevPAR and higher room revenue?",["Lower RevPAR: Hotel A.","Higher total room revenue: Hotel A."]],
 ["Which has higher RevPAR and lower room revenue?",["Higher RevPAR: Hotel B.","Lower total room revenue: Hotel B."]],
 ["How much more room revenue does Hotel B earn than Hotel A?",["Higher total room revenue: Hotel A.","$5,100 per night"]],
 ["Compare RevPAR and total room revenue. Show both differences.",["Higher RevPAR: Hotel B.","Higher total room revenue: Hotel A.","$6 per available room","$5,100 per night"]],
 ["Hotel B opened in 1990. Which hotel has higher RevPAR?",["Higher RevPAR: Hotel B."]],
 ["By how much does Hotel A beat Hotel B on RevPAR?",["Higher RevPAR: Hotel B.","$6 per available room"]],
 ["Which hotel has lower RevPAR and room revenue?",["Lower RevPAR: Hotel A.","Lower total room revenue: Hotel B."]]
]){
 test(question,()=>{const answer=hotelComparison(data+question);for(const part of expect)assert.ok(answer?.includes(part),answer??"unhandled");});
}
for(const suffix of ["Which has higher room revenue per room?","Compare profit and RevPAR.","Which hotel has higher RevPAR after taxes?","Adjust for 2 nights. Compare room revenue.","Hotel C opened in 1990. Which has higher RevPAR?","Does Hotel C beat Hotel A on RevPAR?","Estimate next year's room revenue."]){
 test("handoff "+suffix,()=>assert.equal(hotelComparison(data+suffix),null));
}
test("reject oversized chunked image before reading the remaining body",async()=>{
 const max=1_800_001;let reads=0,cancelled=false;
 const response={headers:new Headers({"Content-Type":"image/png"}),body:{getReader(){return {async read(){reads++;return {done:false,value:new Uint8Array(max)};},async cancel(){cancelled=true;},releaseLock(){}};}}};
 await assert.rejects(localPicture(async()=>response,"A lantern",null,null,null,new AbortController().signal),/size limit/);
 assert.equal(reads,1);assert.equal(cancelled,true);
});
