import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const kit=resolve(process.argv[2] || ".");const load=file=>import(pathToFileURL(resolve(kit,"ui",file)));
const {exactGraph,marketRules,graphRequestIssue}=await load("graph-plans.js");
const {arithmeticReply}=await load("math6.js");
const prefix="Graph Qd=120−2P and Qs=20+3P, with ";
const checks=[
 ["grouped slope",()=>assert.deepEqual(exactGraph("Graph y=2,000x from 0 to 2.").series[0].points.at(-1),[2,4000])],
 ["fractional grouped slope",()=>assert.deepEqual(exactGraph("Graph y=2,000.25x from 0 to 2.").series[0].points.at(-1),[2,4000.5])],
 ["grouped upper bound",()=>assert.deepEqual(exactGraph("Graph y=x from 0 to 2,000.").series[0].points.at(-1),[2000,2000])],
 ["two grouped bounds",()=>{const pts=exactGraph("Graph y=2x from 1,000 to 2,000.").series[0].points;assert.deepEqual(pts[0],[1000,2000]);assert.deepEqual(pts.at(-1),[2000,4000])}],
 ["bracket endpoints",()=>assert.deepEqual(exactGraph("Graph y=x on [1,200].").series[0].points.at(-1),[200,200])],
 ["spaced comma endpoints",()=>assert.deepEqual(exactGraph("Graph y=x from 0, 100.").series[0].points.at(-1),[100,100])],
 ["grouped bracket bounds",()=>assert.deepEqual(exactGraph("Graph y=x on [1,000, 2,000].").series[0].points.at(-1),[2000,2000])],
 ...["Graph y=2,00x from 0 to 2.","Graph y=2, 000x from 0 to 2.","Graph y=x on [1,000,200].",prefix+"a price floor of 2, 000."].map((q,i)=>["ambiguous graph number "+i,()=>{assert.equal(exactGraph(q),null);assert.ok(graphRequestIssue(q))}]),
 ["grouped floor",()=>{const g=exactGraph(prefix+"a price floor of 2,000.");assert.equal(g.title,"Binding price floor");assert.deepEqual(g.marks.map(p=>[p.name,p.x,p.y]),[["E",80,20],["Qd",0,2000],["Qs",6020,2000]]);assert.match(g.takeaway,/surplus is 6020 units/)}],
 ["grouped ceiling",()=>assert.equal(exactGraph(prefix+"a price ceiling of 1,000.50.").title,"Nonbinding price ceiling")],
 ["grouped tax in larger market",()=>{const g=exactGraph("Graph Qd=20,000-2P and Qs=200+2P with a per-unit tax of 1,000.");assert.deepEqual(g.marks.map(p=>[p.x,p.y]),[[10100,4950],[9100,5450],[9100,4450]])}],
 ...["2,00","1,000,20","1e3","2 thousand","2.0.5"].map(n=>["ambiguous policy "+n,()=>{assert.equal(exactGraph(prefix+"a price floor of "+n+"."),null);assert.ok(graphRequestIssue(prefix+"a price floor of "+n+"."))}]),
 ["coordinate comma",()=>assert.deepEqual(exactGraph("Plot (1,200) and (2,300)").series[0].points,[[1,200],[2,300]])],
 ["calculator formula",()=>assert.equal(arithmeticReply("Calculate: -100 + 60/1.1 + 60/1.1**2").split("\n")[0],"500/121")],
 ["grouped expression",()=>assert.equal(arithmeticReply("Calculate 1,200 * (1 + 0.05)^2").split("\n")[0],"1323")],
 ["precedence",()=>assert.equal(arithmeticReply("Evaluate -2**2").split("\n")[0],"-4")],
 ["bad grouping",()=>assert.equal(arithmeticReply("Calculate 2,00 + 3"),null)],
 ["text handoff",()=>assert.equal(arithmeticReply("Calculate 2+2 using my notes"),null)],
 ["nonbinding near boundary",()=>assert.equal(exactGraph(prefix+"a price floor of 20.").title,"Nonbinding price floor")]
];
let fail=0;for(const [name,fn] of checks){try{fn();console.log("PASS",name)}catch(e){fail++;console.log("FAIL",name,String(e).slice(0,160))}}
console.log(JSON.stringify({cases:checks.length,passed:checks.length-fail,fail}));process.exitCode=Number(fail>0);
