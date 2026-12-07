import {shortCorrection,originalQuestion} from "./turn-context.js";
import {marketRules,tradeQuestion,openMarket} from "./graph-plans.js";

const clean = value => String(value || "").replace(/\s+/g, " ").trim();
const fmt = n => Number(n.toPrecision(6)).toString();
const cues = [
  /^(?:explain|show(?: me)?|why) (?:step|part)\s*#?\d+[?.!]*$/i,
  /^(?:you sure|u sure|are u sure|you certain|wdym|what do you mean|can you explain why|what about the other one|double[- ]check (?:it|that|this)|check (?:it|that|this) again|give me real numbers|show me with (?:real )?numbers|explain (?:it )?like i['’]?m (?:new|a beginner))[?.!]*$/iu,
  /^(?:why|how so|how come|what about this one|what about that one|are you sure|r u sure|go deeper|explain more|can you explain further|tại sao vậy|giải thích lại)[?.!]*$/iu,
  /^(?:why (?:is|does|did|would|was|are) (?:it|that|this|they|those|these)|how (?:did (?:you|we|they)|does (?:this|that|it))|what (?:does (?:that|this|it)|about (?:that|this|the (?:other|second|first)|it)))\b/i,
  /^(?:what (?:if|happens if)|suppose) (?:the )?(?:(?:world |domestic )?price|quantity|demand|supply|rate|value|assumption)\b/i,
  /^where did (?:that|this|the|those|these|you|we|[-+]?\d)/i,
  /^(?:explain|simplify|repeat|redo|rewrite|expand|show|draw|graph|plot)\s+(?:me\s+)?(?:it|that|this|the (?:steps|math|working|graph|calculation|last (?:point|step))|source\s*\d+)\b/i,
  /^(?:(?:give|show) me (?:another|an) example|i (?:still )?(?:don.t|do not) (?:get|understand) (?:it|that|this)|(?:actually[, ]+)?i meant|i mean|that.s not what i meant|tại sao lại|ý (?:này|đó))/iu
];
function follows(text){
  const q=text.replace(/^(?:(?:ok(?:ay)?|wait|so|and|but|then|ủa|vậy)[,\s]+)+/iu,"");
  return shortCorrection(q) || cues.some(re=>re.test(q));
}
const reference = /\b(?:the previous (?:graph|answer|step)|the (?:graph|chart|example|passage|equation)s? (?:above|earlier)|that number|those numbers|that passage|that graph|this graph|your last answer|the same example)\b/i;
const newSubject = /(?:\b(?:new topic|unrelated|switch (?:topic|subject)|instead[, ]+explain|forget (?:that|this))\b|\b(?:qd|qs|y)\s*=)/i;

export function previousContext(question, turns) {
  const q = clean(question);
  if (!turns.length || newSubject.test(q) || !(follows(q) || reference.test(q))) return null;
  let index = turns.length - 1;
  while (index >= 0 && !turns[index].complete) index--;
  if (index < 0) return null;
  const last = turns[index];
  let anchor = last;
  // Retain the subject over consecutive short questions. Never traverse into a different chat.
  for (let i = index; i > Math.max(0, index - 3) && !anchor.visual && (follows(clean(originalQuestion(anchor))) || reference.test(clean(originalQuestion(anchor)))); i--) {
    if (!turns[i - 1].complete) break;
    anchor = turns[i - 1];
  }
  const selectedIndex=last.selection?.index;
  if(Number.isInteger(selectedIndex)&&selectedIndex>=0&&selectedIndex<index&&turns[selectedIndex]?.complete)anchor=turns[selectedIndex];
  const subject = [originalQuestion(anchor), anchor.visual?.title].filter(Boolean).map(clean).join(" ").slice(0, 230);
  const hint = [subject, anchor.visual?.takeaway, last === anchor ? last.answer : originalQuestion(last)+" "+last.answer]
    .filter(Boolean).map(clean).join("\n").slice(0, 1150);
  return {anchor, last, search:q.slice(0,180)+" "+subject, hint};
}

export function followSources(found, context, docs) {
  if (!context) return found;
  const lastRefs=context.last.refs || [];
  const target=context.search.match(/^(?:explain|show|repeat)\s+(?:me\s+)?source\s*(\d+)\b/i);
  const named=target ? lastRefs[Number(target[1])-1] : null;
  const previous = [...(named?[named]:[]),...lastRefs,...(context.anchor.refs || [])];
  const combined = [];
  const add = ref => {
    if (!combined.some(r => r.name === ref.name && r.page === ref.page && r.text === ref.text && r.anchor === ref.anchor)) combined.push(ref);
  };
  // Only carry citations still present in the selected project's actual files.
  for (const ref of previous) {
    if (combined.length >= 2) break;
    const doc = docs.find(d => d.name === ref.name && (!ref.blob || d.blob === ref.blob));
    const matches=c=>c && c.text===ref.text && (c.page||0)===(ref.page||0) && (c.anchor||"")===(ref.anchor||"");
    if(doc && (matches(doc.chunks[Number(ref.section)-1])||doc.chunks.some(matches)))add(ref);
  }
  found.forEach(add);
  return combined.slice(0,5);
}

export function equilibriumSteps(question, context) {
  if(context?.last?.tradeScenario||context?.anchor?.visual?.title==="Trade at the world price"){
    const q=clean(question).replace(/[?!.]+$/,"").trim();
    const last=context.last?.tradeScenario||context.anchor.question, rules=marketRules(last), visual=openMarket(last)?.visual;
    if(!visual||!rules)return null;
    const changed=q.match(/^(?:what (?:if|happens if) |suppose )(?:the )?world price (?:were|was|is|falls to|rises to|changes to|equals)\s*[$€£]?\s*(\d+(?:\.\d+)?)(?: instead)?$/i);
    if(changed){
      const replace=/(?:\b(?:world|international|global|foreign) (?:market )?price|\bP_?w\b)\s*(?:(?:is|of|at|equals|equal to|set at)\s+|[:=]\s*)?[$€£]?\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/ig;
      const tradeScenario=last.replace(replace,"world price = "+changed[1]);
      const shifted=openMarket(tradeScenario)?.visual;
      if(shifted)return {answer:shifted.takeaway,comparison:true,tradeScenario};
    }
    if(!/^(?:show (?:me )?(?:the )?(?:steps|math|working|calculation)|where did (?:those|these|the) numbers come from|how did you (?:get|calculate) (?:that|this|the imports|the exports))$/i.test(q))return null;
    const price=visual.marks[0].y;
    const formula=([a,b])=>fmt(a)+(b<0?" − ":" + ")+fmt(Math.abs(b))+" × "+fmt(price);
    return {tradeScenario:last,answer:"Use the domestic price, "+fmt(price)+", in each equation. At a negative calculated quantity, use zero.\n\nQuantity demanded: "+formula(rules.d)+".\nQuantity supplied: "+formula(rules.s)+".\n\n"+visual.takeaway};
  }
  if(tradeQuestion(question)||tradeQuestion(context?.anchor?.question||""))return null;
  const v = context?.anchor.visual;
  if (v?.layout !== "graph" || v.title !== "Market equilibrium" || v.scale !== "numeric") return null;
  const m = marketRules(context.anchor.question);
  const mark = v.marks?.find(p => p.name === "E");
  if (!m || !mark || Math.abs(m.qty-mark.x)>1e-6 || Math.abs(m.p-mark.y)>1e-6) return null;
  const q = clean(question).replace(/^(?:(?:ok(?:ay)?|wait|so|and)[,\s]+)+/i,"").replace(/[?!.]+$/,"");
  const number = q.match(/^(?:where did (?:the )?|how did (?:you|we) (?:get|calculate) (?:the )?)([-+]?\d+(?:\.\d+)?)(?: (?:come from|units come from))?$/i);
  const general = /^(?:where did (?:that|this|those|these)(?: numbers?)? come from|show (?:me )?the (?:steps|math|working|calculation)|explain (?:that|this) (?:calculation|intersection)|how did you (?:get|calculate) (?:that|this|the equilibrium))$/i;
  const expr = ([a,b], arg) => fmt(a)+(b < 0 ? " − " : " + ")+fmt(Math.abs(b))+" × "+arg;
  const changed = q.match(/^what (?:if|happens if) (?:the )?price (?:is|were|was|rises to|falls to|changes to|equals)\s*\$?(\d+(?:\.\d+)?)(?: instead)?$/i);
  if(changed){
    const at=Number(changed[1]), demand=m.d[0]+m.d[1]*at, supply=m.s[0]+m.s[1]*at;
    if(!Number.isFinite(at+demand+supply)||Math.min(demand,supply)<0||at>1e9)return null;
    const gap=demand-supply, balanced=Math.abs(gap)<1e-9;
    const conclusion=balanced ? "Supply equals demand at this price." : gap>0 ? "Buyers want "+fmt(gap)+" more units than sellers offer. That is a shortage." : "Sellers offer "+fmt(-gap)+" more units than buyers want. That is a surplus.";
    return {rules:m,comparison:true,answer:"Use the equations from your graph and substitute the new price, "+fmt(at)+".\n\nDemand: "+expr(m.d,fmt(at))+" = "+fmt(demand)+" units.\n\nSupply: "+expr(m.s,fmt(at))+" = "+fmt(supply)+" units.\n\n"+conclusion};
  }
  if (number ? ![fmt(m.p),fmt(m.qty)].includes(fmt(Number(number[1]))) : !general.test(q)) return null;
  const answer = "At equilibrium, buyers want the same quantity that sellers offer.\n\n1. Set demand equal to supply: "+expr(m.d,"P")+" = "+expr(m.s,"P")+".\n2. Solve for price: P = ("+fmt(m.d[0])+" − "+fmt(m.s[0])+") ÷ ("+fmt(m.s[1])+" − ("+fmt(m.d[1])+")) = "+fmt(m.p)+".\n3. Substitute that price. Demand: "+expr(m.d,fmt(m.p))+" = "+fmt(m.qty)+" units. Supply: "+expr(m.s,fmt(m.p))+" = "+fmt(m.qty)+" units.";
  return {answer, qty:m.qty, price:m.p, rules:m};
}

export function matchingMarketSources(refs, market, equationsOnly=false) {
  if (!market) return [];
  return refs.filter(ref => {
    const normalized = ref.text.toLowerCase().replace(/[−–]/g,"-").replace(/[×*\s_]/g,"");
    if (/\b(?:incorrect|wrong|do not use|not the (?:correct )?equations?)\b/i.test(ref.text)) return false;
    const rule = ([a,b]) => fmt(a)+(b<0?"-":"+")+fmt(Math.abs(b))+"p";
    const matchesRule=(key,c)=>{
      const full=key+"="+rule(c), forms=[full];
      if(Math.abs(c[1])===1) forms.push(full.replace(/1p$/,"p"));
      return forms.some(needle=>{
        const at=normalized.indexOf(needle);
        if(at<0)return false;
        const next=normalized.charAt(at+needle.length);
        return !next || !/[0-9+*^/−-]/.test(next);
      });
    };
    if(matchesRule("qd",market.d) && matchesRule("qs",market.s)) return true;
    if(equationsOnly)return false;
    const read = ref.text.toLowerCase().replace(/[,$]/g,"");
    const prices = [...read.matchAll(/\bprice\s*(?:(?:of|is|was|equals|=|:)\s*)?(-?\d+(?:\.\d+)?)/g)].map(m=>Number(m[1]));
    const quantities = [...read.matchAll(/(?:(-?\d+(?:\.\d+)?)\s+units\b|\bquantity\s*(?:(?:of|is|was|equals|=|:)\s*)?(-?\d+(?:\.\d+)?))/g)].map(m=>Number(m[1]||m[2]));
    return /\bequilibrium\b/.test(read) && prices.length===1 && prices[0]===market.p &&
      quantities.length>0 && quantities.every(n=>n===market.qty) && !/\b(?:not|incorrect|wrong)\b/.test(read);

  });
}

export function citationNote(answer,refs,requirePassage=true) {
  if(!answer)return "";
  const prose=answer.replace(/`{3}[\s\S]*?`{3}|`[^`\n]*`/g,"");
  if(!refs?.length){
    const tagged=[...prose.matchAll(/\b(?:according to|cited in|sources?|excerpts?|passages?|references?)\s+(\[\d+\](?:\s*(?:,|and)?\s*\[\d+\])*)/gi)];
    const ids=[...new Set(tagged.flatMap(m=>m[1].match(/\[\d+\]/g)))];
    return ids.length ? "This reply mentions "+ids.join(", ")+", but it has no linked source passage. Verify that claim before citing it." : "";
  }
  const ids=[...prose.matchAll(/\[(\d+)\]/g)].map(match=>Number(match[1]));
  const missing=[...new Set(ids.filter(n=>n<1||n>refs.length))];
  if(missing.length)return "No supplied passage matches "+missing.map(n=>"["+n+"]").join(", ")+". Open the source passages to check the answer.";
  if(!ids.length && (requirePassage || refs.some(r=>!r.public)))return "This answer did not identify a supporting passage. You can check the excerpts below.";
  return "";
}
