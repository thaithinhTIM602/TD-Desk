// Conservative checks for changes of meaning in study sources and sentence edits.
const clean = text => String(text || "").normalize("NFKC").toLowerCase().replace(/[’']/g,"'").replace(/n['’]t\b/g," not").replace(/\[\d+\]/g,"");
const sentences = text => clean(text).split(/(?<=[.!?;])\s+|\n+|\bwhereas\b/).map(s=>s.trim()).filter(Boolean);
const causal = /\b(?:caus(?:e[sd]?|ing|al(?:ity)?|ation)|led to|leads? to|trigger(?:s|ed)?|result(?:s|ed)? in|responsible for|because of|due to|dr(?:ove|ives?|iven)|brought about|attribut(?:e[sd]?|able) to|effect of)\b/;
const association = /\b(?:associat(?:ed|ion(?:s)?)|correlat(?:e[sd]?|ion(?:al)?)|observational|coincided|linked to|relationship|related to)\b/;
const negative = /\b(?:not|no|never|neither|cannot|without|unable|failed to|insufficient|lack(?:s|ed)?|unproven|unproved|ruled out)\b/;
const caution = /\b(?:may|might|possibly|perhaps|uncertain|inconclusive|could|suggest(?:s|ed)?|insufficient|no evidence|not establish|did not prove)\b/;
const strong = /\b(?:prov(?:e[sd]?|en)|demonstrat(?:e[sd]?)|establish(?:es|ed)?|certain(?:ly)?|definit(?:ely|ive)|always|must)\b/;
const ignores = new Set("a an the and for from that this these those study studies authors researchers evidence data showed show shows indicate indicates results found also was were are did does has have with which more less had thus both between but can will what who their there caused causes causing causal effect proved prove correlation association observed establish established higher lower better improved only not could should would must may".split(" "));
const words = s=>new Set((clean(s).match(/[a-z]{3,}/g)||[]).filter(w=>!ignores.has(w)).map(w=>w.replace(/(?:ing|ed|s)$/,"")));
function common(a,b){let n=0;for(const w of a)if(b.has(w))n++;return n;}
const uncertainCausation = s => causal.test(s) && (caution.test(s)||negative.test(s));
function polarity(s){
  return negative.test(s.replace(/\bnot (?:only|just)\b/g,""));
}
const force = s => [
  [/\b(?:all|every|each|always|everyone|everything)\b/,"all"],
  [/\b(?:some|sometimes|occasionally)\b/,"some"],
  [/\b(?:must|required|obligatory|mandatory|have to|has to)\b/,"must"],
  [/\b(?:should|ought to|recommend(?:s|ed)?)\b/,"should"],
  [/\b(?:may|might|could|possibly|perhaps)\b/,"may"],
  [/\b(?:at least|no fewer than|minimum)\b/,"atLeast"],
  [/\b(?:at most|no more than|maximum)\b/,"atMost"],
  [/\b(?:unless|except|provided that|only if|if)\b/,"condition"],
].filter(([pattern])=>pattern.test(s)).map(([,v])=>v).join("|");
function trend(s){
 const up=/\b(?:higher|more|increase[ds]?|raise[ds]?|rose|grow|grew|improve[ds]?)\b/.test(s);
 const down=/\b(?:lower|less|decrease[ds]?|reduce[ds]?|fell|decline[ds]?|worsen(?:ed)?)\b/.test(s);
 return up===down?"":up?"up":"down";
}
// Catch a literal reversal of a causal statement when both entities are named.
function roles(sentence){
  const m=sentence.match(/^(.+?)\s+(?:cause[sd]?|led to|leads? to|trigger(?:s|ed)?|result(?:s|ed)? in)\s+(.+)$/);
  return m&&!uncertainCausation(sentence)?[words(m[1]),words(m[2])]:null;
}
function reversed(a,b){
  const x=roles(a),y=roles(b);
  return x&&y&&common(x[0],y[1])>0&&common(x[1],y[0])>0&&!common(x[0],y[0])&&!common(x[1],y[1]);
}
export function writingShift(original,edited){
 // A unit price expressed as "$6 for every hour" is the same rate as "$6 per hour".
 const normalizeRate=s=>clean(s).replace(/((?:[$€£¥]\s*\d+(?:[.,]\d+)*|\d+(?:[.,]\d+)*\s+(?:dollars?|euros?|pounds?|yen)))\s+(?:for\s+)?(?:each|every)\s+(hour|day|week|month|year|credit)\b/gu,"$1 per $2");
 const a=normalizeRate(original),b=normalizeRate(edited);
 if(reversed(a,b)||polarity(a)!==polarity(b)||force(a)!==force(b))return true;
 if(causal.test(a)!==causal.test(b) && (association.test(a)||association.test(b)))return true;
 const x=trend(a),y=trend(b);
 return Boolean(x&&y&&x!==y);
}
export function meaningConflict(claim,source){
 const evidence=sentences(source);
 // In an answer such as "No, the owner retains title", the initial response
 // refers to the user's question. The clause following the comma states the claim.
 const affirmativeTransfer=/\b(?:government|state|ofac|treasury)\s+(?:(?:now|automatically|immediately|legally)\s+)*(?:owns?\b|becomes? (?:the )?(?:legal )?owner\b|(?:acquires?|takes?|receives?|gains?) (?:legal )?(?:title|ownership)\b)/;
 const retainedTitle=evidence.some(e=>/\bowner\s+(?:keeps?|retains?)\s+(?:legal )?title\b/.test(e)&&/\b(?:blocking|blocked|freezing|frozen)\b/.test(e));
 for(const sentence of sentences(claim)){
  const s=sentence.replace(/^(?:yes|no),\s+(?=\w)/,"");
  if(retainedTitle && affirmativeTransfer.test(s) && !polarity(s) && !caution.test(s) && !/\b(?:forfeit\w*|confiscat\w*|if|unless)\b/.test(s))
   return "The source says that the owner retains title under the blocking measure.";
  const tokens=words(s),matches=evidence.filter(e=>common(tokens,words(e))>=Math.min(2,Math.max(1,tokens.size)));
  if(evidence.includes(s.replace(/[.?!]+$/,"")+".")||evidence.includes(s))continue;
  if(causal.test(s)&&!uncertainCausation(s)){
    const explicit=matches.some(e=>causal.test(e)&&!uncertainCausation(e)&&!reversed(s,e));
    if(!explicit && matches.some(e=>reversed(s,e)))return "The quoted passage gives the causal relationship in the other direction.";
    if(!explicit && (evidence.some(uncertainCausation)||matches.some(e=>association.test(e)||caution.test(e))))
      return "The passage does not establish that one thing caused the other.";
  }
  if(!matches.length)continue;
  if(strong.test(s)&&!caution.test(s)&&!polarity(s)&&matches.every(e=>caution.test(e)||polarity(e)))
    return "The claim expresses more certainty than the passage.";
  if(matches.every(e=>polarity(e)!==polarity(s)) && matches.some(e=>common(tokens,words(e))>=2))
    return "The passage qualifies or negates this claim.";
  const opposed=matches.filter(e=>trend(e)&&trend(s));
  if(opposed.length&&opposed.every(e=>trend(e)!==trend(s)&&polarity(e)===polarity(s)))return "The passage describes the opposite direction.";
 }
 return "";
}
