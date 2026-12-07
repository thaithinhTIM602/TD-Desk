import test from "node:test";
import assert from "node:assert/strict";
import {hotelComparison} from "../ui/learning-core.js";
import {simpleArithmetic} from "../ui/quick-math.js";
import {localPicture} from "../ui/local-illustration.js";
import {streamAnswer} from "../ui/reply-stream.js";

const q="Hotel A has 200 rooms, 80% occupancy, and a $150 ADR. Hotel B has 150 rooms, 70% occupancy, and a $180 ADR. Which has higher RevPAR and total room revenue?";
for(const [id,from,to,expected] of [
  [1,"$180","$180.75","$18,978.75"],[2,"70%","70.5%","$19,035"],
  [3,"80% occupancy","80% occupancy rate","$24,000"],[4,"$150 ADR","$150 average daily rate","$24,000"],
  [5,"RevPAR","revenue per available room","$24,000"],[6,"$180","USD 180","$18,900"],
  [7,"ADR. Hotel","ADR\nHotel","$24,000"],[8,"ADR. Which","ADR\nWhich","$24,000"]]){
  test("hotel "+id,()=>assert.ok(hotelComparison(q.replace(from,to))?.includes(expected)));
}
for(const [query,expected] of [
  ["1,200 + 300","1500"],["1,250.25 × 3","3750.75"],["2 · 3","6"],
  ["10 percentage of 200","20"],["percentage change from 0 to 10","Undefined"],
  ["percentage change from 100 down to 80","-20%"],["2,00 + 1",null],["percentage change from 90 down to 100",null]]){
  test(query,()=>{const a=simpleArithmetic(query)?.answer??null;if(expected==="Undefined")assert.match(a,/undefined/i);else assert.equal(a,expected);});
}
const read=(payload)=>streamAnswer(Response.json(payload),()=>{});
for (const [label,payload] of [["no choices",{}],["different index",{choices:[{index:1,message:{content:"other"}}]}],["wrong shape",{choices:{}}]]){
  test(label,()=>assert.rejects(read(payload),/choice|unreadable/i));
}
const frame=(text,finish=null)=>JSON.stringify({choices:[{index:0,delta:{content:text},finish_reason:finish}]});
for(const [label,last] of [["ignore extra text",frame("late")],["ignore late error",JSON.stringify({error:"too late"})]]){
  test(label,async()=>{
    const body=[frame("first "),frame("last","stop"),last,"[DONE]"].map(s=>"data: "+s).join("\n")+"\n\n";
    let text="";assert.equal(await streamAnswer(new Response(body),s=>{text+=s;}),"stop");assert.equal(text,"first last");
  });
}
for(const [label,type,length,actualSize,abort,expected] of [
 ["wrong image type","text/html",8,8,false,/PNG/],["declared oversize","image/png",3000000,0,false,/size|large/i],
 ["actual oversize","image/png",null,2000000,false,/size|large/i],["cancel after body","image/png",null,128,true,/User stop/]]){
 test(label,async()=>{
  const c=new AbortController();let bodyReads=0;
  const h=new Headers({"Content-Type":type});if(length!==null)h.set("Content-Length",String(length));
  const response={headers:h,body:{cancel:async()=>{}},blob:async()=>{bodyReads++;if(abort)c.abort(Error("User stop"));return {size:actualSize,type};}};
  await assert.rejects(localPicture(async()=>response,"a lighthouse",null,null,null,c.signal),expected);
  assert.equal(bodyReads,type==="text/html"||length===3000000?0:1);
 });
}
