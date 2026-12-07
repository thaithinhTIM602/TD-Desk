// Bounded exercises. Every operand must be named, every numeric input accounted for.
const priceToken="([£€$¥]?)\\s*([+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)";
const factors={thousand:1e3,million:1e6,billion:1e9,trillion:1e12};
const metrics=[
  ["mid",/\b(?:quote |bid[ /-]ask )?midpoint\b/i],
  ["cents",/\bspread in cents\b|\bcent spread\b/i],
  ["half",/\bhalf[- ]spread\b/i],
  ["yield",/\b(?:cash |annual )?dividend yield\b/i],
  ["total",/\b(?:total (?:holding[- ]period )?return|holding[- ]period total return)\b/i],
  ["price",/\b(?:price[- ]only (?:holding[- ]period )?return|price return|capital gains? yield)\b/i],
  ["cap",/\bmarket cap(?:itali[sz]ation)?\b/i],
  ["bps",/\b(?:basis[- ]point change|change in basis points|change in bps)\b/i],
  ["pp",/\b(?:percentage[- ]point change|change in percentage points)\b/i],
  ["pe",/\b(?:P\s*\/\s*E(?: ratio)?|price[- ]to[- ]earnings ratio)\b/i],
];
const keys={
 bid:"(?:bid(?: price)?)",ask:"(?:(?:ask|offer)(?: price)?)",
 annual:"(?:annual (?:cash )?dividend(?: per share)?)",div:"(?:(?:cash )?dividend(?: per share)?)",
 price:"(?:(?:share|stock|market) price|price per share|price)",start:"(?:starting|initial|purchase|buy|beginning|opening)(?: (?:share )?price)?",
 end:"(?:ending|final|sale|sell|closing)(?: (?:share )?price)?",shares:"(?:shares outstanding|outstanding shares)",eps:"(?:earnings per share|EPS)",
};
const fmt=n=>Number(n.toPrecision(10)).toLocaleString("en-US",{maximumSignificantDigits:10});
const onlyRe=/\b(?:answer only|number only|just the (?:answer|number|result)|without (?:an? )?explanation)\b/i;
function operands(text,spec){
 const vals={},used=[];let cur="";
 for(const k of spec){
   const label=keys[k];
   const matcher=new RegExp("\\b"+label+"\\s*(?:(?:is|of|at|was|equals)\\s+)?[=:]?\\s*"+priceToken+(k==="shares"?"(?:\\s+(thousand|million|billion|trillion))?":""),"gi");
   let hits=[...text.matchAll(matcher)];
   if(k==="shares"&&!hits.length){hits=[...text.matchAll(new RegExp(priceToken+"(?:\\s+(thousand|million|billion|trillion))?\\s+shares outstanding\\b","gi"))];}
   if(hits.length!==1)return null;
   const m=hits[0],v=Number(m[2].replace(/,/g,""))*(factors[m[3]?.toLowerCase()]||1);
   if(!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER||k==="shares"&&(m[1]||!Number.isInteger(v)))return null;
   if(m[1]){if(cur&&cur!==m[1])return null;cur=m[1];}
   vals[k]=v;used.push([m.index,m.index+m[0].length]);
 }
 let rest=text;for(const [a,b] of used.sort((x,y)=>y[0]-x[0]))rest=rest.slice(0,a)+" "+rest.slice(b);
 return {vals,cur,rest};
}
// Convert a complete one-share holding-period example into the same checked calculation
// used for labeled operands. Any leftover fee, date, reinvestment, or extra task
// keeps the original request on the general reasoning path.
const quotedAmount="([£€$¥]?\\s*(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)";
const share="(?:(?:an?|my|the|one)\\s+)?(?:stock|share|fund(?: share)?|ETF(?: share)?)(?: price)?";
const move="(?:goes|went|moves?|moved|rises?|rose|falls?|fell|drops?|dropped|climbs?|climbed|declines?|declined|increases?|increased|decreases?|decreased)";
const payment="(?:pays?|paid|distributes?|distributed)\\s+(?:an?\\s+)?"+quotedAmount+"(?:\\s+(?:in\\s+)?(?:(?:cash\\s+)?dividends?|cash distribution))?(?:\\s+(?:per|a)\\s+share)?";
const amountsFirst=new RegExp("^"+share+"\\s+("+move+")\\s+from\\s+"+quotedAmount+"(?: per share)?\\s+to\\s+"+quotedAmount+"(?: per share)?(?:\\s*,?\\s+and\\s+|,\\s*)"+payment+"$","i");
const distributionFirst=new RegExp("^"+share+"\\s+(?:starts?|started|opens?|opened)\\s+at\\s+"+quotedAmount+"(?: per share)?(?:\\s*,\\s*|\\s+and\\s+)"+payment+"(?:\\s*,?\\s+and\\s+|,\\s*)(?:ends?|ended|closes?|closed|finishes?|finished)\\s+at\\s+"+quotedAmount+"(?: per share)?$","i");
function fromNarrative(text) {
  if(!/\b(?:total|holding.period) return\b/i.test(text))return null;
  const pair=text.trim().match(/^(.+?)\s*[.?!;]\s*((?:what(?:'s|’s|\s+(?:is|was))|calculate|compute|find)\s+(?:(?:my|its|the|this|holding.period|total)\s+)*(?:holding.period\s+)?(?:total\s+)?return)(?:[ ,]+(?:before (?:fees(?: and taxes)?|taxes(?: and fees)?)|(?:assuming |with )?no (?:taxes or fees|fees or taxes|fees|taxes)))?(?:\s*[.?!,]\s*(?:just the answer|answer only|number only))?[.?!\s]*$/i);
  if(!pair)return null;
  const forward=amountsFirst.exec(pair[1]), between=forward?null:distributionFirst.exec(pair[1]);
  if(!forward&&!between)return null;
  const [start,end,dividend]=forward?forward.slice(2):[between[1],between[3],between[2]];
  const numeric=x=>Number(x.replace(/[£€$¥,\s]/g,""));
  if(forward){
    const verb=forward[1], change=numeric(end)-numeric(start);
    if(/^(?:r[io]|climb|increas)/i.test(verb)&&change<=0 || /^(?:fa|fell|drop|declin|decreas)/i.test(verb)&&change>=0)return null;
  }
  return {question:"Total return: starting price "+start+", ending price "+end+", cash dividend "+dividend+(onlyRe.test(text)?", answer only.":"."),
    assume:/\bfund\b/i.test(pair[1]) && !/\bper share\b|\bfund share\b/i.test(pair[1])};
}

export function securitiesMath(q){
 if(typeof q!=="string"||q.length>620||/\b(?:live|currently|now|forecast|recommend|after tax|including fees|commissions?|quarterly|monthly|per month|adjusted for|in euros|in dollars|vs\.?|compare|then|explain why|according to|show.+chart)\b/i.test(q))return null;
 const story=fromNarrative(q);
 if(story){
   const checked=securitiesMath(story.question);
   if(checked && story.assume && !onlyRe.test(q))checked.answer+=" This treats the starting value, ending value and payment as per-share amounts.";
   return checked;
 }
 const matches=metrics.filter(([,re])=>re.test(q));
 if(matches.length!==1)return null;
 const [id,pattern]=matches[0],only=onlyRe.test(q);
 let core=q.replace(/\bwhat['’]s\b/gi,"what is").replace(pattern," ").replace(onlyRe," ").replace(/([+-])\s*([£€$¥])\s*(?=\d)/g,"$2$1");
 const specs={mid:["bid","ask"],cents:["bid","ask"],half:["bid","ask"],yield:["annual","price"],price:["start","end"],total:["start","end","div"],cap:["price","shares"],pe:["price","eps"]};
 let result,title,formula="";
 if(id==="bps"||id==="pp"){
   const m=core.match(/\bfrom\s+([+-]?\d+(?:\.\d+)?)\s*%\s+to\s+([+-]?\d+(?:\.\d+)?)\s*%/i);
   if(!m)return null;
   core=core.replace(m[0]," ");
   const v=(Number(m[2])-Number(m[1]))*(id==="bps"?100:1);
   if(!Number.isFinite(v))return null;
   result=(v>0?"+":"")+fmt(v)+(id==="bps"?" bps":Math.abs(v)===1?" percentage point":" percentage points");title="Change";formula="Final rate minus initial rate.";
 }else{
   const got=operands(core,specs[id]);if(!got)return null;
   let {vals:v,cur,rest}=got;core=rest;
   const codes=[...new Set([...core.matchAll(/\b(USD|EUR|GBP|JPY|CAD|HKD|AUD|CNY)\b/gi)].map(m=>m[1].toUpperCase()))];
   if(codes.length>1)return null;
   if(codes.length){
     const sign={USD:"$",EUR:"€",GBP:"£",JPY:"¥"}[codes[0]];
     if(cur&&cur!==sign)return null;
     cur=sign||codes[0]+" ";core=core.replace(new RegExp("\\b"+codes[0]+"\\b","gi"),"");
   }
   const p=x=>cur+fmt(x), pct=x=>fmt(100*x)+"%";
   if(["mid","half","cents"].includes(id)){
     if(v.bid<0||v.ask<v.bid)return null;
     if(id==="cents"&&cur!=="$"&&codes[0]!=="USD")return null;
     if(id==="mid"){title="Midpoint";result=p((v.ask+v.bid)/2);formula="("+p(v.bid)+" + "+p(v.ask)+") ÷ 2.";}
     if(id==="half"){title="Half-spread";result=p((v.ask-v.bid)/2);formula="("+p(v.ask)+" − "+p(v.bid)+") ÷ 2.";}
     if(id==="cents"){title="Spread";const cents=(v.ask-v.bid)*100;result=fmt(cents)+(Math.abs(cents-1)<1e-9?" cent":" cents");formula=p(v.ask)+" minus "+p(v.bid)+" per share.";}
   }else if(id==="yield"){if(v.annual<0||v.price<=0)return null;title="Annual dividend yield";result=pct(v.annual/v.price);formula=p(v.annual)+" annual dividend per share ÷ "+p(v.price)+" per share.";}
   else if(id==="cap"){if(v.price<0||v.shares<0)return null;title="Market capitalization";result=p(v.price*v.shares);formula=p(v.price)+" × "+fmt(v.shares)+" shares.";}
   else if(id==="pe"){if(v.price<0)return null;title="P/E";result=v.eps<=0?"Not meaningful with nonpositive earnings per share.":fmt(v.price/v.eps)+"×";if(v.eps>0)formula=p(v.price)+" ÷ "+p(v.eps)+".";}
   else{if(v.start<=0||v.end<0||(v.div??0)<0)return null;const dividend=v.div??0;title=id==="price"?"Price return":"Total return";result=pct((v.end-v.start+dividend)/v.start);formula="("+p(v.end)+" − "+p(v.start)+(id==="total"?" + "+p(dividend)+" dividend per share":"")+") ÷ "+p(v.start)+".";}
 }
 // Decline extra operations, units and clauses instead of silently discarding them.
 if(core.replace(/\b(?:what|is|was|would|be|the|a|an|find|calculate|compute|give|me|please|with|if|and|given|using|for|my|stock|its|quote|of|per|share|has|show|your|work|from|to)\b/gi,"").replace(/[\s.,:?!=();-]/g,""))return null;
 return {answer:only?result:title+": "+result+(formula?". "+formula:"")};
}

// Relative quoted spread uses the midpoint. Other denominators and execution costs
// need different evidence, so every word and amount must belong to this exercise.
export function quotedSpread(q) {
  if(!/\bspread\b/i.test(q))return null;
  const got=operands(q,["bid","ask"]);
  if(!got)return null;
  const {bid,ask}=got.vals;
  if(!(bid>0 && ask>=bid))return null;
  const percent=/\b(?:percent(?:age)?|relative)\b|%/i.test(q);
  const bps=/\bbasis points?\b|\bbps\b/i.test(q);
  const midpointAsked=/\b(?:and (?:the )?midpoint|(?:the )?midpoint and|find (?:the )?midpoint)\b/i.test(q);
  const absolute=/\b(?:absolute|dollars?|currency units?|per.share|per share|dollar terms)\b/i.test(q) || !percent&&!bps;
  const compact=onlyRe.test(q)||/\b(?:numbers? only|percentage only|just the percentage)\b/i.test(q);
  let rest=got.rest.replace(/\b(?:bid[\s/-]+ask|ask[\s/-]+bid)\b/gi," ").replace(onlyRe," ");
  let unit=got.cur;
  const codes=[...new Set([...rest.matchAll(/\b(?:USD|GBP|EUR|JPY|CAD|AUD|HKD|CNY)\b/gi)].map(m=>m[0].toUpperCase()))];
  if(codes.length>1)return null;
  if(codes.length){
    const signs={USD:"$",GBP:"£",EUR:"€",JPY:"¥",CNY:"¥",CAD:"$",AUD:"$",HKD:"$"};
    if(unit&&unit!==signs[codes[0]])return null;
    unit=["USD","GBP","EUR","JPY"].includes(codes[0])?signs[codes[0]]:codes[0]+" ";
    rest=rest.replace(new RegExp("\\b"+codes[0]+"\\b","gi")," ");
  }
  if(/\bdollars?\b/i.test(rest) && unit && !/\$|CAD|AUD|HKD/.test(unit))return null;
  if(!unit&&/\bdollars?\b/i.test(rest))unit="$";
  // "As a percent of the ask" is different from a percent of midpoint.
  if(/\b(?:of|to|over|versus)\s+(?:the\s+)?(?:ask|bid|last|close)\b/i.test(rest))return null;
  const words=new Set(("what is are would be was how much a an the quote quoted spread stock has at of its midpoint mid point and or in as " +
    "relative to percentage percent basis points point bps per share shares absolute dollar dollars currency units terms " +
    "find calculate compute give me please with if given this express expressed number numbers only just show your work").split(" "));
  const unknown=rest.toLowerCase().replace(/what['’]s/g,"what is").replace(/[.,!?:;()=%/+\s_-]+/g," ").trim().split(/\s+/).some(w=>w&&!words.has(w));
  if(unknown)return null;
  const spread=ask-bid, mid=(ask+bid)/2, rate=spread/mid*100;
  const currency=n=>unit+fmt(n);
  const parts=[];
  if(absolute)parts.push(compact?currency(spread):"The quoted spread is "+currency(spread)+" per share ("+currency(ask)+" ask minus "+currency(bid)+" bid).");
  if(midpointAsked)parts.push(compact?currency(mid):"The midpoint is "+currency(mid)+".");
  if(percent||bps){
    const values=[...(percent?[fmt(rate)+"%"]:[]),...(bps?[fmt(rate*100)+" bps"]:[])];
    parts.push(compact?values.join(", "):"Relative to the "+currency(mid)+" midpoint, the spread is "+values.join(", or ")+".");
  }
  return {answer:parts.join(compact?", ":" ")};
}
