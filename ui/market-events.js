// Event-window calculations use the return units explicitly supplied in the
// question. An estimate of a price effect also needs an identification argument.
const change = "([+−-]?(?:(?:\\d{1,3}(?:,\\d{3})+|\\d{1,8})(?:\\.\\d{1,5})?|\\.\\d{1,5}))\\s*(%|percent(?:age points?)?\\b|basis points?\\b|bps\\b)";
const pct = (value,unit)=>Number(value.replace("−","-").replaceAll(",",""))*(/^(?:bps|basis)/iu.test(unit)?0.01:1);
const shown=n=>Number(n.toFixed(7)).toLocaleString("en-US",{maximumFractionDigits:7});
const abnormal=/\b(?:abnormal returns?|market[- ]adjusted returns?|benchmark[- ]adjusted returns?|event[- ]study returns?)\b/iu;
const exceptional=/\b(?:my portfolio|my broker|should I (?:buy|sell)|fees?|after tax|annualiz\w*|compound\w*|buy[- ]and[- ]hold|log(?:arithmic)? returns?|forecast\w*|predict\w*|translat\w*|rewrit\w*|my notes|my file|confidence interval|statistical(?: significance|ly significant)|p[- ]value|standardized|different currenc\w*|local currencies|risk[- ]free|CAPM|today|yesterday|this morning|last week)\b/iu;
const stockLabel="(?:stock|security|share|asset|firm|company|portfolio)";
const marketLabel="(?:market|index|benchmark)";
function labeled(q,label) {
 const re=new RegExp("\\b"+label+"(?:['’]s)?\\s+(?:return(?:s|ed)?(?:\\s+(?:was|were|is|of))?|gained|lost|fell(?: by)?|rose(?: by)?|dropped(?: by)?)\\s*[:=]?\\s*"+change,"giu");
 const found=[...q.matchAll(re)];
 if(found.length!==1)return null;
 const m=found[0];
 const down=/\b(?:lost|fell|dropped)\b/iu.test(m[0]),up=/\b(?:gained|rose)\b/iu.test(m[0]);
 const v=pct(m[1],m[2]);
 if(v<0&&(down||up))return null;
 return down?-v:v;
}
function dailyList(q){
 const list=/\b(?:daily |event[- ]window )?abnormal returns?\s+(?:were|are|of|were reported as|are given as)\s+([^?!;]+?)(?=\.\s+[A-Z]|[?!;]|$)/iu.exec(q);
 if(!list)return null;
 const text=list[1].trim().replace(/[.]$/u,"");
 const matches=[...text.matchAll(new RegExp(change,"giu"))];
 if(matches.length<2||matches.length>14)return null;
 const residue=text.replace(new RegExp(change,"giu"),"").replace(/\band\b|\s|,/giu,"");
 if(residue)return null;
 return matches.map(m=>pct(m[1],m[2]));
}
function coefficient(q,name,rate) {
 const val=rate?change:"([+−-]?(?:\\d{1,2}(?:\\.\\d{1,5})?|\\.\\d{1,5}))(?!%|\\d|\\.\\d)";
 const re=new RegExp("(?:\\b"+name+"|"+(name==="alpha"?"α":"β")+")\\s*(?:(?:is|was|of)\\s+|[=:]\\s*)?"+val,"giu");
 const all=[...q.matchAll(re)];if(all.length!==1)return null;
 const m=all[0];return rate?pct(m[1],m[2]):Number(m[1].replace("−","-"));
}
function sameBasis(q){
 const periods=q.toLowerCase().match(/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|q[1-4]|(?:19|20)\d\d)\b/gu)||[];
 const classOf=p=>/^\d/u.test(p)?"year":p.startsWith("q")?"quarter":p.endsWith("day")?"weekday":"month";
 const groups=new Map();
 for(const p of periods){const type=classOf(p);if(groups.has(type)&&groups.get(type)!==p)return false;groups.set(type,p);}
 const horizons=new Set((q.toLowerCase().match(/\b(?:daily|weekly|monthly|quarterly|annual|annually|yearly)\b/gu)||[]).map(p=>/^(?:annual|yearly)/u.test(p)?"yearly":p));
 if(horizons.size>1||/\b(?:last|previous) (day|week|month|quarter|year)\b[\s\S]*\bthis \1\b|\bthis (day|week|month|quarter|year)\b[\s\S]*\b(?:last|previous) \2\b/iu.test(q))return false;
 const fx=new Set((q.match(/\b(?:USD|EUR|GBP|JPY|CAD|AUD|CNY|VND|CHF|HKD|KRW|SGD|MXN|BRL|INR)\b/giu)||[]).map(c=>c.toUpperCase()));
 return fx.size<2;
}
export function marketEventEvidence(question,items) {
 const q=String(question||"").trim();
 if(!q||q.length>480||q.includes("\n")||exceptional.test(q))return null;
 const note=slug=>items.find(row=>row.group==="study:"+slug&&row.details?.kind==="study note"&&row.url);
 const method=note("event-returns");
 if(!method)return null;
 if(abnormal.test(q)&&/\d/u.test(q)){
  if(/\bCAR\b/u.test(q)||/\bcumulative abnormal returns?\b/iu.test(q)){
   const changes=dailyList(q);if(!changes)return null;
   if([...q.matchAll(new RegExp(change,"giu"))].length!==changes.length)return null;
   const total=changes.reduce((a,b)=>a+b,0);
   return {rows:[method],answer:"The cumulative abnormal return is "+shown(total)+"%. Adding the daily abnormal returns gives "+changes.map(v=>v<0?"("+shown(v)+"%)":shown(v)+"%").join(" + ")+" = "+shown(total)+"% [1]."};
  }
  if(!sameBasis(q))return {rows:[method],answer:"The supplied returns use different periods or currencies. To calculate the abnormal return, give the stock and benchmark returns over the same interval on the same currency basis [1]."};
  const stock=labeled(q,stockLabel),market=labeled(q,marketLabel),expected=labeled(q,"(?:expected|normal|model-implied)");
  const count=[...q.matchAll(new RegExp(change,"giu"))].length;
  const model=/\bmarket model\b/iu.test(q),hasCoefficients=/\b(?:alpha|beta)\b|[αβ]/iu.test(q);
  if(stock==null||expected!=null&&market!=null||!model&&hasCoefficients)return null;
  let reference=expected,why="the supplied normal return";
  if(model||hasCoefficients){
   const alpha=coefficient(q,"alpha",true),beta=coefficient(q,"beta",false);
   if(alpha==null||beta==null||market==null||count!==3)return null;
   reference=alpha+beta*market;
   why="the market-model return of "+shown(reference)+"% ("+shown(alpha)+"% + "+shown(beta)+" × "+shown(market)+"%)";
  }else if(reference==null&&market!=null&&/\b(?:market|benchmark)[- ]adjusted\b/iu.test(q)){
   reference=market;why="the same-period benchmark return";
  }
  if(reference==null||(!model&&!hasCoefficients&&count!==2))return null;
  const difference=stock-reference;
  return {rows:[method],answer:"The abnormal return is "+shown(difference)+"%. Subtracting "+why+" from the stock return gives "+shown(stock)+"% − "+(reference<0?"("+shown(reference)+"%)":shown(reference)+"%")+" = "+shown(difference)+"% [1]."};
 }
 const prices=/\b(?:shares?|share prices?|stocks?|stock prices?|ETFs?|bonds?|bond yields?|Treasury yields?|oil prices?|exchange rates?|equities|indices|indexes|index|currenc(?:y|ies))\b/iu;
 const event=/\b(?:announcement|tariffs?|sanctions?|election|policy decision|rate decision|central bank meeting|earnings release)\b/iu;
 const asksTiming=/\b(?:prove|proof|establish|enough|tell (?:me|us)|attribute|caused by|necessarily mean|automatically mean)\b/iu;
 if(prices.test(q)&&event.test(q)&&asksTiming.test(q)&&/\b(?:after|around|same day|at the same time|on the day)\b/iu.test(q)&&/\b(?:alone|by itself|necessarily|automatically|prove|proof|enough)\b/iu.test(q)&&!/\d|\b(?:assume no other|rule out|no other news|controlled for|randomized|give both sides)\b/iu.test(q)){
  const paper=note("event-tariffs");if(!paper)return null;
  return {rows:[method,paper],answer:"Timing alone cannot establish what caused the price move. Compare the return around the announcement with a credible benchmark and check what other news arrived in the same window [1][2]."};
 }
 return null;
}

export function futureStockOutcome(question,items) {
 const q=String(question||"").trim();
 if(q.length>260||q.includes("\n")||/\b(?:if|assuming|assume|scenario|suppose|expected value|expected return|probabilit\w*|historical|according to|predicted|forecasted|target price|price target|analysts?|forecasters?|rewrite|translate|draft|example|hypothetical|estimate using|model with|options? contract|dividend yield)\b/iu.test(q))return null;
 const period=/\b(?:tomorrow|next (?:week|month|quarter|year)|by (?:friday|monday|next week)|this (?:coming |upcoming )?(?:week|month|quarter)|after (?:tomorrow|the announcement))\b/iu;
 if(!period.test(q)||!/\b(?:stocks?|shares?|equities|ETFs?)\b/iu.test(q))return null;
 if(!/\b(?:what (?:exact )?(?:return|price|gain)|how (?:much|many)|will .{1,55}(?:go up|rise|fall|go down|double|outperform|gain|lose)|predict .{0,30}(?:price|return))\b/iu.test(q))return null;
 if(!/\b(?:will|going to|predict|for sure|guaranteed)\b/iu.test(q))return null;
 const ref=items.find(row=>row.group==="study:future-stock-return"&&row.details?.kind==="study note"&&row.url);
 if(!ref)return null;
 const news=/\b(?:news|headline|announcement)\b/iu.test(q);
 return {rows:[ref],answer:news?"A headline can change what investors expect. The future share price and return are uncertain, so that headline cannot establish a direction or percentage [1].":"The future price or return is uncertain. A stock can gain or lose value over that period. Once the period ends, its prices and any cash distributions can be used to calculate the realized return [1]."};
}

const simpleReturnValue=String.raw`([+−-]?(?:\d{1,5}(?:\.\d{1,5})?|\.\d{1,5}))\s*(%|percent\b|bps\b|basis points?\b)`;
const simpleReturnVerb=String.raw`(fell|lost|declined|dropped|was down|went down|rose|gained|increased|was up|went up|returned|return was|return is|was|is)\s+(?:by\s+)?`;
function observedReturn(question,label){
 const pattern=new RegExp(String.raw`\b(?:${label})\s+${simpleReturnVerb}${simpleReturnValue}`,"giu");
 const hits=[...question.matchAll(pattern)];if(hits.length!==1)return null;
 const [,verb,value,unit]=hits[0],numeric=Number(value.replace("−","-"));
 const down=/^(?:fell|lost|declined|dropped|was down|went down)$/iu.test(verb);
 const up=/^(?:rose|gained|increased|was up|went up)$/iu.test(verb);
 if((up||down)&&numeric<0)return null;
 const pctValue=(down?-numeric:numeric)*(/^(?:bps|basis)/iu.test(unit)?0.01:1);
 return Number.isFinite(pctValue)&&pctValue>=-100?pctValue:null;
}
export function benchmarkComparison(question,items){
 const q=String(question||"").trim();
 if(q.length>480||q.includes("\n")||!/\b(?:outperform\w*|underperform\w*|beat|did better|performed better|higher return|lag\w*|excess return|percentage[- ]point (?:gap|difference)|return (?:gap|difference))\b/iu.test(q))return null;
 if(/\b(?:currency|currencies|dollars?|euros?|GBP|USD|EUR|CAD|JPY|FX|log(?:arithmic)?|risk[- ]adjusted|compound\w*|annualiz\w*|leverage|fees?|tax|gross|net|expected|alpha|beta|dividend|benchmarks|statistical|tracking error|ratio|relative wealth|relative return|relative percentage|relative to|percentage change relative|different periods|today|yesterday|earlier|prior|previous|last (?:day|week|month|year)|tomorrow|next (?:day|week|month|year)|rewrite|translate|quote|discount)\b/iu.test(q))return null;
 const windows=new Set([...q.toLowerCase().matchAll(/\b(day|week|month|quarter|year)s?\b/gu)].map(m=>m[1]));
 if(windows.size>1||/\b(?:on )?(?:monday|tuesday|wednesday|thursday|friday|january|february|march|april|june|july|august|september|october|november|december)\b|\b(?:19|20)\d\d\b/iu.test(q))return null;
 const asset=observedReturn(q,"ETF|fund|stock|portfolio"),bench=observedReturn(q,"benchmark(?: index)?|index");
 if(asset===null||bench===null)return null;
 const source=items.find(row=>row.group==="study:event-returns"&&row.details?.kind==="study note"&&row.url);
 if(!source)return null;
 const gap=Number((asset-bench).toFixed(7)),num=n=>shown(n).replace("-","−");
 const magnitude=num(Math.abs(gap))+" percentage point"+(Math.abs(gap)===1?"":"s");
 if(gap===0)return {rows:[source],answer:"The investment matched the benchmark at "+num(asset)+"%, a difference of 0 percentage points [1]."};
 const comparison=gap>0?"outperformed":"underperformed";
 return {rows:[source],answer:"The investment "+comparison+" its benchmark by "+magnitude+" because "+num(asset)+"% − "+(bench<0?"("+num(bench)+"%)":num(bench)+"%")+" = "+num(gap)+" percentage point"+(Math.abs(gap)===1?"":"s")+" [1]."};
}

export function returnBasisContext(question,items){
 const q=String(question||"");
 if(q.length>450||q.includes("\n")||!/\b(?:outperform\w*|underperform\w*|beat|did better|performed better|higher return|excess return|return gap)\b/iu.test(q)||!/\b(?:ETF|stock|fund|portfolio)\b/iu.test(q)||!/\b(?:benchmark|index)\b/iu.test(q)||(q.match(/(?:\d\s*%|\d\s+(?:percent|basis points?|bps)\b)/giu)||[]).length<2)return null;
 if(/\b(?:convert|exchange rate|annualize|annualise|scale to|assum\w*|compound|hypothetical|what if|FX rate|after adjusting|if I|if we|formula|derive|forecast)\b/iu.test(q))return null;
 const currencies=new Set((q.match(/\b(?:EUR|USD|CAD|GBP|JPY|CHF|AUD|HKD|CNY|INR)\b/gu)||[]));
 const periods=new Set([...q.toLowerCase().matchAll(/\b(day|week|month|quarter|year)s?\b/gu)].map(m=>m[1]));
 if(currencies.size<2&&periods.size<2)return null;
 const note=items.find(row=>row.group==="study:event-returns"&&row.details?.kind==="study note"&&row.url);
 if(!note)return null;
 const missing=currencies.size>1&&periods.size>1?"the same period and currency":currencies.size>1?"the same currency":"the same period";
 return {rows:[note],answer:"These two returns use different "+(currencies.size>1&&periods.size>1?"currencies and periods":currencies.size>1?"currencies":"periods")+". To measure outperformance, compare both returns over "+(missing==="the same currency"?"the same interval in one currency":missing)+" [1]."};
}
