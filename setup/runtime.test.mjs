import assert from "node:assert/strict";
import { hotelComparison } from "../ui/learning-core.js";
import { imageReadiness, imageRoute, localPicture, validIllustration } from "../ui/local-illustration.js";
import { streamAnswer } from "../ui/reply-stream.js";
import { deflateSync } from "node:zlib";

const question = "Which has higher RevPAR? Which earns more total room revenue? Show both calculations.";
const prompt = (left, right) => `Hotel A has ${left}. Hotel B has ${right}. ${question}`;
const left = ["200 rooms", "80% occupancy", "a $150 ADR"];
const right = ["150 rooms", "70% occupancy", "a $180 ADR"];
function perms([a,b,c]) { return [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]; }
for (const a of perms(left)) for (const b of perms(right)) {
  const answer = hotelComparison(prompt(a.join(", "), b.join(", ")));
  for (const text of ["Higher RevPAR: Hotel B.", "Higher total room revenue: Hotel A.", "$120", "$126", "$24,000", "$18,900"]) assert.ok(answer?.includes(text), text);
}
const base = prompt(left.join(", "), right.join(", "));
for (const q of [base.replace("200 rooms", "2,00 rooms"), base.replace("80%", "101%"),
  base.replace("80%", "-10%"), base.replace("Hotel B", "Hotel A"), base.replace("$150", "€150"),
  base.replace("$150", "$1,50"), base.replace("200 rooms", "0 rooms"), base+" Adjust for taxes.",
  base+" Which has higher profit?", base+" Use my notes.", base.replace("rooms", "booked rooms"),
  base.replace("$150", "$9007199254740999")]) assert.equal(hotelComparison(q), null, q);
const reordered = hotelComparison(prompt("ADR of $1,050, 1,000 available rooms, and occupancy of 12.5%", right.join(", ")));
assert.ok(reordered?.includes("$131,250"));
assert.ok(hotelComparison(prompt("10 rooms, 1% occupancy, $0.50 ADR", "10 rooms, 0% occupancy, $0 ADR")).includes("= $0.05"));
assert.ok(hotelComparison(prompt(left.join(", "),left.join(", "))).startsWith("Higher RevPAR: Tie. Higher total room revenue: Tie."));
console.log("PASS hotel comparisons, 36 field orders, malformed inputs, ties and fractional revenue");

const waitAbort = (_path, _body, signal) => new Promise((_, reject) => {
  signal.throwIfAborted();
  signal.addEventListener("abort", () => reject(signal.reason), {once:true});
});
for (const ready of [true, false]) {
  const state = await imageReadiness((route,body,signal) => {
    assert.equal(route,"/desk/studio/image-ready"); assert.equal(body,null); assert.equal(signal.aborted,false);
    return Response.json({ready,message:"fixture"});
  },new AbortController().signal);
  assert.equal(state.ready,ready);
}
await assert.rejects(imageReadiness(waitAbort,new AbortController().signal,15), /did not respond/);
await assert.rejects(imageReadiness(() => Response.json({}),new AbortController().signal), /unreadable/);
const cancel = new AbortController();
const pending = imageReadiness(waitAbort,cancel.signal);
cancel.abort(Error("Explicit stop")); await assert.rejects(pending,/Explicit stop/);
assert.equal(imageRoute("Create a photorealistic restaurant interior","auto",null,null,false),"required");

// Generate genuine small compressed fixture PNGs at the three supported output sizes.
function chunk(name,data) {
  const bytes=Buffer.alloc(12+data.length);
  bytes.writeUInt32BE(data.length); bytes.write(name,4); data.copy(bytes,8);
  let crc=0xffffffff;
  for(const octet of bytes.subarray(4,-4)) {
    crc ^= octet;
    for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  bytes.writeUInt32BE((~crc)>>>0,bytes.length-4); return bytes;
}
function png(width,height) {
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",header),
    chunk("IDAT",deflateSync(Buffer.alloc(height*(1+width)))),chunk("IEND",Buffer.alloc(0))]);
}
globalThis.FileReader ??= class {
  async readAsDataURL(blob) {this.result="data:"+blob.type+";base64,"+Buffer.from(await blob.arrayBuffer()).toString("base64");this.onload();}
};
for (const [shape,w,h,phrase] of [["square",512,512,"a lighthouse"],["landscape",640,448,"a wide composition"],["portrait",448,640,"a tall image"]]) {
  const bytes=png(w,h);
  const fake=buf=>(route,body)=>{assert.equal(route,"/desk/studio/image");assert.equal(body.shape,shape);return new Response(buf,{headers:{"Content-Type":"image/png"}});};
  const result=await localPicture(fake(bytes),phrase,null,null,null,new AbortController().signal);
  assert.ok(validIllustration(result));assert.equal(result.shape,shape);
  await assert.rejects(localPicture(fake(bytes.subarray(0,-12)),phrase,null,null,null,new AbortController().signal),/unreadable/);
}
console.log("PASS image routing, ready/missing status, deadline, cancellation, three PNG shapes and truncated downloads");

const encoder=new TextEncoder();
const complete='data: '+JSON.stringify({choices:[{index:0,delta:{content:"café"},finish_reason:"stop"}]})+'\r\n\r\n';
function stream(parts,close=true,onCancel=()=>{}) {
  return new Response(new ReadableStream({start(c){for(const p of parts)c.enqueue(p);if(close)c.close();},cancel:onCancel}),{headers:{"Content-Type":"text/event-stream"}});
}
const bytes=encoder.encode(complete);
for(let i=0;i<=bytes.length;i++) {
  let text="",cancelled=false;
  assert.equal(await streamAnswer(stream([bytes.slice(0,i),bytes.slice(i)],false,()=>{cancelled=true;}),s=>{text+=s;},null,{idleMs:1000}),"stop");
  assert.equal(text,"café");assert.equal(cancelled,true);
}
await assert.rejects(streamAnswer(stream([encoder.encode('data: {broken}\n\n')]),()=>{}),/unreadable/);
await assert.rejects(streamAnswer(stream([encoder.encode('data: {"choices":[]}\n\n')]),()=>{}),/before finishing/);
await assert.rejects(streamAnswer(stream([],false),()=>{},null,{idleMs:15}),/stopped making progress/);
console.log("PASS streamed completion, all UTF-8/CRLF split positions, stalled transports and malformed data");
