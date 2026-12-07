import {countWords} from "./draft-tools.js";
// Direct replies are limited to complete, recognized definition or comparison requests.
// A leftover clause can change the requested task, so leave it for the normal chat.
const normalize = text => String(text).normalize("NFKC").toLowerCase()
  .replace(/[’‘]/gu, "'").replace(/[‐‑‒–—-]/gu, " ")
  .replace(/\bu\.\s*s\.(?=\s|$)/gu, "us").replace(/\s+/gu, " ").trim();

const suffixes = [
  [/(?:[\s.,;?!]+)(?:(?:answer|explain|respond|write it|keep it) (?:in |to )?)?(?:in )?(under|at most|no more than|up to|within) (\d{1,3}) words?$/i, "cap"],
  [/(?:[\s.,;?!]+)(?:(?:answer|respond) )?(?:in )?(\d{1,3}) words? (?:or fewer|or less|maximum|max)$/i, "max"],
  [/(?:[\s.,;?!]+)(?:(?:give|include|add|use) (?:me )?(?:one|an?|a brief|a short|a simple|a quick|a small|a numerical) example|with (?:one|an?|a brief|a short|a simple|a quick|a numerical) example)$/i, "example"],
  [/(?:[\s.,;?!]+)(?:(?:in|use|give me|answer in|respond in|keep (?:it|the answer) to) )?(one|two|1|2) (?:short |simple )?sentences?(?: only)?$/i, "sentences"],
  [/(?:[\s.,;?!]+)(?:in (?:plain english|simple (?:words|terms)|brief)|briefly|please|give me the gist|give the gist|keep it (?:short|simple|brief)|short answer|be (?:brief|concise)|using a source|with a source|cite (?:a|your|the) source)$/i, "tone"],
];
const intlSentence = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("en", {granularity:"sentence"}) : null;
function sentences(text) {
  if (intlSentence) return [...intlSentence.segment(text)].map(s => s.segment.trim()).filter(Boolean);
  return text.trim() ? text.trim().split(/(?<=[.!?])\s+(?=[A-Z])/) : [];
}
function unpack(question) {
  if (typeof question !== "string" || question.length > 260 || question.includes("\n")) return null;
  let text = normalize(question).replace(/[?.!]+$/u, "").trim();
  const format = {sentences:0, example:false, maxWords:null};
  for (let i=0; i<4; i++) {
    const found = suffixes.map(([re, kind])=>[text.match(re), kind]).find(([m])=>m);
    if (!found) break;
    const [m, kind] = found;
    if(kind==="cap")format.maxWords=Number(m[2])-(m[1]==="under"?1:0);
    if(kind==="max")format.maxWords=Number(m[1]);
    if (kind==="example") format.example=true;
    if (kind==="sentences") format.sentences=/^(?:two|2)$/i.test(m[1]) ? 2 : 1;
    text=text.slice(0,m.index).replace(/[\s?.!]+$/u,"").trim();
  }
  text=text.replace(/^(?:(?:please|can you|could you|would you)\s+)+/u,"");
  return {text,format};
}

// This index contains only the immutable, bundled study notes. News copy,
// student documents and archived publisher text cannot supply glossary answers.
const indexes = new WeakMap();
function indexFor(items) {
  let index=indexes.get(items);
  if (index) return index;
  index=new Map();
  for (const row of items) {
    if (!row.group?.startsWith("study:") || row.details?.kind!=="study note" || !row.url?.startsWith("https://")) continue;
    for (const concept of row.details.concepts || []) {
      if (!concept.term || !concept.definition) continue;
      const originals=[concept.term,...(concept.aliases||[])];
      const countable=originals.filter(t=>/\b(?:deficit|bond|order|note|bill|spread|point|split|price|directive|regulation|asset|liability|stabilizer|ceiling)$/i.test(t))
        .map(t=>t.endsWith("liability")?t.slice(0,-1)+"ies":t+"s");
      for (const term of new Set([...originals,...countable])) {
        const key=normalize(term), older=index.get(key);
        if (older===null || older && older.concept!==concept) index.set(key,null);
        else index.set(key,{row,concept});
      }
    }
  }
  indexes.set(items,index);
  return index;
}
const pairExamples=new Map([
  ["current ratio|working capital","For example, $30,000 in current assets and $20,000 in current liabilities give a current ratio of 1.5 and working capital of $10,000."],
  ["customs union|free-trade area","For example, two members of a free-trade area may set different duties on a bicycle from a third country. Members of a customs union normally use a common external tariff."],
  ["international monetary fund|world bank","For example, a government might seek IMF support for foreign payment difficulties and World Bank financing for a long-term education project."],
  ["adverse selection|moral hazard","For example, someone who expects high bills may be more likely to buy insurance, while having coverage could also change how much care they use."],
  ["bank liquidity|solvency","For example, a bank with $100 in assets and $90 in debts can still have only $2 available for a $5 withdrawal."],
  ["limit order|market order","For example, a $50 buy limit can fill at $50 or less. A market buy instead seeks the best price available when it reaches the market."],
  ["primary market|secondary market","For example, the company receives money when it sells a new share. The investor who later resells it receives the money from that sale."],
  ["council of the european union|european council","For example, national leaders can choose a political priority at a summit. Ministers can then work on legislation with the European Parliament."]
]);
function comparisonTerms(keys) {
  if(keys.length!==2)return keys;
  const matches=keys.map(key=>key.match(/^(nato|un charter) article (?:\d+|four|five)$/u));
  return keys.map((key,i)=>/^article (?:\d+|four|five)$/u.test(key)&&matches[1-i]?matches[1-i][1]+" "+key:key);
}
function glossaryEntries(text,index) {
  const lookup=s=>index.get(s.replace(/^(?:the|a|an) /u,"").trim());
  const definition = text.match(/^(?:what (?:is|are|exactly is)|what's|what do we mean by|what is meant by|define|(?:briefly )?explain|give me (?:the gist|a definition) of) (.+)$/u)
    || text.match(/^what (?:does|do) (.+?) mean$/u);
  const qualified = text.match(/^what (?:does|do) (.+?) mean (in .+)$/u);
  const subject=definition?.[1] || (qualified ? qualified[1]+" "+qualified[2] : text);
  const single=lookup(subject);
  if (single) return [single];
  const compared=text.match(/^(?:what(?: is|'s) the difference between|what are the differences between|explain the difference between|difference between|distinguish between|compare and contrast|compare|contrast) (.+)$/u)
    || text.match(/^how (?:does|do) (.+? differ from .+)$/u)
    || text.match(/^how (?:do|are) (.+? and .+?) (?:differ|different)$/u);
  const phrase=compared?.[1] || text;
  const separators=compared ? / (?:and|with|to|versus|vs\.?|differ from) /gu : / (?:vs\.?|versus) /gu;
  const choices=[];
  for (const separator of phrase.matchAll(separators)) {
    const pair=comparisonTerms([phrase.slice(0,separator.index),phrase.slice(separator.index+separator[0].length)]).map(lookup);
    if(pair.every(Boolean) && pair[0].concept!==pair[1].concept)choices.push(pair);
  }
  return choices.length===1 ? choices[0] : null;
}
export function glossaryAnswer(question, items) {
  if (!Array.isArray(items)) return null;
  const request=unpack(question);
  if (!request) return null;
  const {text,format}=request;
  const matches=glossaryEntries(text,indexFor(items));
  if(!matches)return null;
  const rows=[], lines=[], illustrations=[];
  for (const {row,concept} of matches) {
    let position=rows.findIndex(item=>item.url===row.url);
    const passage=[concept.definition,concept.example].filter(Boolean).join(" ");
    if (position<0) { position=rows.length; rows.push({...row,text:passage}); }
    else rows[position].text+=" "+passage;
    lines.push(concept.definition+" ["+(position+1)+"]");
    if (concept.example) illustrations.push(concept.example);
  }
  const count=matches.reduce((n,m)=>n+sentences(m.concept.definition).length,0);
  let examples=matches.length===1 ? illustrations : [];
  if(matches.length===2 && format.example){
    const pair=matches.map(x=>normalize(x.concept.term)).sort().join("|");
    const shared=pairExamples.get(pair);
    // Unrelated terms may need a new illustration that genuinely connects both.
    if(!shared)return null;
    examples=[shared];
  }
  if (format.sentences) {
    if (count>format.sentences) return null;
    if (count===format.sentences && !format.example) examples=[];
    const n=count+examples.reduce((s,t)=>s+sentences(t).length,0);
    if (n!==format.sentences) {
      if (matches.length===1 && !format.example && count===1 && format.sentences===2 && examples.length) {
        examples=[sentences(examples[0])[0]];
      } else return null;
    }
  }
  const join=matches.length===1 && format.sentences ? " " : "\n\n";
  let answer=[...lines,...examples].join(join);
  if(format.maxWords!==null && countWords(answer.replace(/\[\d+\]/g,""))>format.maxWords) {
    if(format.example || format.sentences)return null;
    answer=lines.join(join);
    if(countWords(answer.replace(/\[\d+\]/g,""))>format.maxWords)return null;
  }
  return {rows,answer};
}
