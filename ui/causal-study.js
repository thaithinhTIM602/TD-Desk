// Restrict the calculation to two explicitly labelled groups, one before/after
// pair per group, and the same outcome unit. Other designs need more context.
const groupName=/\b(treated|treatment|control|comparison)(?:\s+(?:group|schools?|districts?|stores?|firms?|regions?|arm))?\b/giu;
const observation=/([$€£¥]?)\s*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,5})?)\s*(%|percent(?:age points?)?|points?|dollars?|euros?|pounds?|yen|jobs?|units?|students?)?/giu;
const rawPair=/\bfrom\b\s*([^;!?]{1,75}?)\s+to\s+([^;!?]{1,55})/iu;
const advanced=/\b(?:standard errors?|confidence intervals?|statistically significant|regress(?:ion|or)|staggered|multiple periods?|triple differences?|weighted|logarithm|log[- ]?points?|placebo|spillovers?|randomi[sz]\w*|unrelated|counterexample|simulate|empirical data|latest|inflation[- ]adjusted|per (?:cent|capita|person)|in (?:thousand|million|billion)s?)\b/iu;
const didName=/\b(?:difference(?:s)?[- ]in[- ]difference(?:s)?|diff[- ]in[- ]diff|DID estimate|DiD estimator)\b/iu;
function unitOf(raw) {
 const s=(raw||"").toLowerCase();
 if(s==="%"||s==="percent")return "rate";
 if(s.startsWith("percentage point")||/^points?$/u.test(s))return "points";
 if(s==="dollar"||s==="dollars")return "$";
 if(s==="euro"||s==="euros")return "€";
 if(s==="pound"||s==="pounds")return "£";
 return s==="yen"?"¥":s.replace(/s$/u,"");
}
function datum(raw){
 const m=new RegExp("^"+observation.source,"iu").exec(raw.trim());
 if(!m)return null;
 const a=unitOf(m[1]),b=unitOf(m[3]);
 if(a&&b&&a!==b)return null;
 return {value:Number(m[2].replaceAll(",","")),unit:a||b,rest:raw.trim().slice(m[0].length).trim()};
}
function changeFor(part) {
 const pair=rawPair.exec(part);
 if(!pair)return null;
 const before=datum(pair[1]),after=datum(pair[2]);
 if(!before || !after || before.rest || /^\p{L}/u.test(after.rest) && !/^(?:and|while|whereas|versus)\b/iu.test(after.rest))return null;
 if(before.unit&&after.unit&&before.unit!==after.unit)return null;
 return {change:after.value-before.value,unit:before.unit||after.unit};
}
const fmt=x=>Number((Math.round((x+Number.EPSILON)*1e5)/1e5).toFixed(5)).toLocaleString("en-US",{maximumFractionDigits:5});
function render(x,unit) {
 if(["$","£","¥","€"].includes(unit))return (x<0?"−":"")+unit+fmt(Math.abs(x));
 const label=unit==="rate"?"percentage point":unit==="points"?"point":unit;
 return fmt(x)+(label?" "+label+(Math.abs(x)===1?"":"s"):"");
}
export function causalStudy(question,items) {
 const q=String(question||"").trim();
 if(q.length>580 || advanced.test(q) || /\b(?:my (?:file|notes)|according to my|ignore|without sources|translat\w*|rewrite|summari[sz]e)\b/iu.test(q))return null;
 const row=items.find(x=>x.group==="study:parallel-trends" && x.url);
 if(!row)return null;
 if(didName.test(q) && /\d/u.test(q)){
   const names=[...q.matchAll(groupName)];
   if(names.length!==2)return null;
   const vals={};let seenUnit=null;
   for(const [index,match] of names.entries()){
     const type=/^(?:treat)/iu.test(match[1])?"treated":"control";
     const value=changeFor(q.slice(match.index+match[0].length,names[index+1]?.index??q.length));
     if(!value || vals[type] || seenUnit!==null && value.unit!==seenUnit)return null;
     vals[type]=value;seenUnit=value.unit;
   }
   const numbers=[...q.matchAll(/[+-]?\d+(?:[,\.]\d+)*/gu)];
   if(!vals.treated||!vals.control||numbers.length!==4||numbers.some(m=>Math.abs(Number(m[0].replaceAll(",","")))>1e9))return null;
   const a=vals.treated.change,b=vals.control.change,total=render(a-b,seenUnit);
   if(/\b(?:answer only|just the (?:answer|number))\b/iu.test(q))return {rows:[row],answer:total+". [1]"};
   const causal=/\b(?:causal|caused?|prove|attribut\w*)\b/iu.test(q);
   const short=/\b(?:one|1) (?:short )?sentence\b/iu.test(q);
   const math="the treated group changed by "+render(a,seenUnit)+" and the comparison group by "+render(b,seenUnit);
   const answer=(short?"The estimate is "+total+" because "+math+".":"The difference-in-differences estimate is "+total+". The calculation subtracts the comparison group’s change ("+render(b,seenUnit)+") from the treated group’s change ("+render(a,seenUnit)+").");
   const qualified=short && causal?"The estimate is "+total+", and attributing it to treatment requires comparable trends without the policy and no other group-specific shock.":causal?answer+" A causal reading requires comparable trends without the intervention and no other group-specific shock that explains the difference.":answer;
   return {rows:[row],answer:qualified+" [1]"};
 }
 const groups=/\b(?:two|both|treated and (?:control|comparison)) (?:schools|groups|districts|regions|firms|stores|classes)\b/iu.test(q);
 const baseline=/\b(?:before|prior to|at baseline|at the start)\b/iu.test(q);
 const after=/\b(?:after|post[- ](?:reform|policy|treatment|intervention))\b/iu.test(q);
 const asks=/\b(?:isolate|identify|establish|prove|show|attribut\w*|measure)\b[^.!?]{0,75}\b(?:cause|effect|impact|causal)\b/iu.test(q);
 if(!groups||!baseline||!after||!asks||/\d|\b(?:same trend|parallel trend|identical trend|difference in changes|compare the changes|multiple interventions|natural experiment)\b/iu.test(q))return null;
 if(!/\b(?:score|scores|outcomes?|averages?|means?|levels?|performance|employment|prices?|sales)\b/iu.test(q))return null;
 const unequal=/\b(?:different|unequal|higher|lower|gap|differed)\b[^.?!]{0,65}\b(?:before|at baseline|prior to)\b/iu.test(q);
 return {rows:[row],answer:unequal?"No, the gap afterward could reflect a difference that was already there, so it cannot isolate the policy’s effect by itself. [1]":"No, a post-policy gap alone cannot rule out other changes that affected the two groups differently. [1]"};
}
