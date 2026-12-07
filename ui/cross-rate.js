// In the conventional BASE/QUOTE notation each edge carries QUOTE units per BASE.
// Keep currency codes explicit so an ambiguous dollar or peso never determines the path.
export const currencyCodes=("AED ARS AUD BDT BRL CAD CHF CLP CNY COP CZK DKK EGP EUR GBP HKD HUF IDR ILS INR ISK JPY KES KRW KWD LKR MAD MXN MYR NGN NOK NZD PEN PHP PKR PLN QAR RON SAR SEK SGD THB TRY TWD USD VND ZAR").split(" ");
const known=new Set(currencyCodes);
const pair=String.raw`\b([A-Z]{3})\s*\/\s*([A-Z]{3})\b`;
const number=String.raw`(?:\d{1,3}(?:,\d{3})+|\d{1,11})(?:\.\d{1,12})?(?!\d|[.,]\d)`;
const quote=new RegExp(pair+String.raw`\s*(?:=|is|at|:|of)\s*(`+number+")","gi");
const conversion=new RegExp(String.raw`\b(?:convert|exchange|change)\s+(`+number+String.raw`)\s*([A-Z]{3})\s+(?:to|into|for|in)\s+([A-Z]{3})\b`,"i");
const terms=new Set(("a an the if using with when given provided supplied rate rates exchange fx cross currency reciprocal implied at and then what is would be it calculate find compute please show me give tell value quote units before fees costs " +
 "for per pair result convert change exchange to into of how much equals work out").split(" "));
const amount=s=>Number(s.replaceAll(",",""));
const shown=n=>n.toLocaleString("en-US",{maximumSignificantDigits:9});
function makeEdge(graph,a,b,factor){
 if(!graph.has(a))graph.set(a,new Map());
 graph.get(a).set(b,factor);
}
const currencyWords = {
 USD:["us dollar","us dollars","american dollar","american dollars"],EUR:["euro","euros"],
 JPY:["yen","japanese yen"],VND:["dong","vietnamese dong","đồng","vietnamese đồng"],
 CAD:["canadian dollar","canadian dollars"],AUD:["australian dollar","australian dollars"],
 NZD:["new zealand dollar","new zealand dollars"],SGD:["singapore dollar","singapore dollars"],
 HKD:["hong kong dollar","hong kong dollars"],TWD:["taiwan dollar","taiwan dollars","new taiwan dollar","new taiwan dollars"],
 CNY:["yuan","chinese yuan","renminbi"],KRW:["south korean won","korean won"],GBP:["pound sterling","pounds sterling","british pound","british pounds"],
 CHF:["swiss franc","swiss francs"],INR:["indian rupee","indian rupees"],MXN:["mexican peso","mexican pesos"],
 BRL:["brazilian real","brazilian reals","brazilian reais"],THB:["baht","thai baht"],ZAR:["south african rand"],IDR:["rupiah","indonesian rupiah"],
 XDL:["dollar","dollars"],XPS:["peso","pesos"],XPN:["pound","pounds"],XRPX:["rupee","rupees"],XFR:["franc","francs"]
};
const genericFamilies={
 XDL:["dollar",["USD","CAD","AUD","NZD","SGD","HKD","TWD"]],XPS:["peso",["MXN","PHP","COP","ARS","CLP"]],
 XPN:["pound",["GBP","EGP"]],XRPX:["rupee",["INR","PKR","LKR"]],XFR:["franc",["CHF"]]
};
const wordCodes=new Map(currencyCodes.map(code=>[code.toLowerCase(),code]));
for(const [code,words]of Object.entries(currencyWords))for(const word of words)wordCodes.set(word,code);
const aliases="("+[...wordCodes.keys()].sort((a,b)=>b.length-a.length).join("|")+")";
const spokenAmount="("+number+"|one|an?)";
const unitValue=x=>/^(?:a|an|one)$/iu.test(x)?1:amount(x);
const buys=new RegExp("(?<![\\p{L}\\p{N}.+-])"+spokenAmount+"\\s+"+aliases+"\\s+(?:buys?|gets?|equals?|is worth|are worth|trades? for)\\s*"+spokenAmount+"\\s+"+aliases+"(?![\\p{L}\\p{N}])","giu");
const buysHowMany=new RegExp("\\bhow (?:many|much) "+aliases+" (?:does|do|can|will|would) "+spokenAmount+" "+aliases+" (?:buy|get|equal|purchase)(?![\\p{L}\\p{N}])","iu");
const convertInWords=new RegExp("\\b(?:convert|exchange|change) "+spokenAmount+" "+aliases+" (?:to|in|into|for) "+aliases+"(?![\\p{L}\\p{N}])","iu");
const worthInWords=new RegExp("\\b(?:what|how much) (?:is|are) "+spokenAmount+" "+aliases+" (?:worth )?in "+aliases+"(?![\\p{L}\\p{N}])","iu");
function spokenQuotes(question){
 const text=question.toLowerCase().replace(/\bu\.\s*s\.(?=\s)/gu,"us").replace(/\s+/gu," ");
 const rows=[...text.matchAll(buys)];
 if(!rows.length||rows.length>2)return null;
 const rest=text.replace(buys," ");
 const many=buysHowMany.exec(rest), to=convertInWords.exec(rest)||worthInWords.exec(rest);
 if((many?1:0)+(to?1:0)!==1)return null;
 const query=many||to;
 if(rest.replace(query[0]," ").replace(/[,.:;?!()]/gu," ").split(/\s+/u).some(t=>t&&!terms.has(t)))return null;
 const from=wordCodes.get(many?many[3]:to[2]),target=wordCodes.get(many?many[1]:to[3]),value=unitValue(many?many[2]:to[1]);
 const quotes=rows.map(m=>[m[0],wordCodes.get(m[2]),wordCodes.get(m[4]),String(unitValue(m[3])/unitValue(m[1]))]);
 const used=new Set([from,target,...quotes.flatMap(m=>[m[1],m[2]])]);
 for(const [code,[label,family]]of Object.entries(genericFamilies))if(used.has(code)&&family.some(c=>used.has(c))){
  return {problem:"Which "+label+" do you mean where the quote leaves it unnamed? I can use the rates once each currency is clear."};
 }
 if(rows.some(m=>unitValue(m[1])<=0||unitValue(m[3])<=0))return {problem:"Each exchange rate must use positive amounts. What rate should I use?"};
 return {quotes,turn:[query[0],String(value),from,target],generics:[...used].filter(c=>genericFamilies[c])};
}
function nameGeneric(answer,codes){
 for(const code of codes){
  const [word]=genericFamilies[code];
  answer=answer.replace(new RegExp("\\b(one|each|per) "+code+"\\b","giu"),(_,prev)=>prev+" "+word)
   .replace(new RegExp("(?<![\\p{N}.,])1 "+code+"\\b","gu"),"1 "+word)
   .replace(new RegExp("\\b"+code+"\\b","gu"),word+"s");
 }
 if(codes.length)answer+=" This assumes each unnamed currency is the same wherever it appears.";
 return answer;
}
export function crossRateEvidence(question,items){
 if(typeof question!=="string"||question.length>300||question.includes("\n"))return null;
 const q=question.trim();
 let quotes=[...q.matchAll(quote)],turn,ask=[],generics=[];
 if(quotes.length){
  if(quotes.length>2)return null;
  const remainder=q.replace(quote," ");
  turn=remainder.match(conversion);ask=[...remainder.matchAll(new RegExp(pair,"gi"))];
  if(turn&&ask.length||!turn&&ask.length!==1)return null;
  const cleaned=turn?remainder.replace(turn[0]," "):remainder.replace(ask[0][0]," ");
  if(cleaned.toLowerCase().replace(/[,.:;?!()]/g," ").trim().split(/\s+/).some(x=>x&&!terms.has(x)))return null;
 }else{
  const spoken=spokenQuotes(q);
  if(!spoken)return null;
  if(spoken.problem)return {rows:[],answer:spoken.problem};
  ({quotes,turn,generics}=spoken);
 }
 const from=(turn?turn[2]:ask[0][1]).toUpperCase(),to=(turn?turn[3]:ask[0][2]).toUpperCase();
 const accepted=code=>known.has(code)||generics.includes(code);
 if(!accepted(from)||!accepted(to)||from===to)return null;
 const r=items.find(x=>x.group==="study:fx-quote-units"&&x.url);
 if(!r)return null;
 const graph=new Map();
 for(const match of quotes){
  const a=match[1].toUpperCase(),b=match[2].toUpperCase(),v=amount(match[3]);
  if(!accepted(a)||!accepted(b)||a===b)return null;
  if(!Number.isFinite(v)||v<=0)return {rows:[],answer:"Each exchange rate must be a positive number. What rate should I use?"};
  if(graph.get(a)?.has(b))return null;
  makeEdge(graph,a,b,v);makeEdge(graph,b,a,1/v);
 }
 const initial=turn?amount(turn[1]):1;
 if(!Number.isFinite(initial))return null;
 const here=graph.get(from);
 if(!here||!graph.has(to))return {rows:[],answer:nameGeneric("The supplied rates do not connect "+from+" to "+to+". Give a direct rate or two rates sharing a currency.",generics)};
 let product=here.get(to), explanation="";
 if(product!==undefined){
  // An unrelated second rate or triangle can change what the user is testing.
  if(quotes.length!==1)return null;
  const input=quotes[0],forward=input[1].toUpperCase()===from;
  explanation=forward?"The quote gives "+shown(product)+" "+to+" per "+from+".":"Reverse the supplied quote by dividing 1 by "+shown(amount(input[3]))+".";
 }else{
  const paths=[...here].filter(([middle])=>graph.get(middle)?.has(to));
  if(paths.length!==1)return {rows:[],answer:"The supplied rates do not provide one unambiguous conversion from "+from+" to "+to+"."};
  const [mid,one]=paths[0],two=graph.get(mid).get(to);product=one*two;
  explanation="One "+from+" buys "+shown(one)+" "+mid+", and each "+mid+" buys "+shown(two)+" "+to+".";
 }
 const converted=initial*product;
 if(!Number.isFinite(converted))return null;
 const head=turn?shown(initial)+" "+from+" ≈ "+shown(converted)+" "+to+" before costs.":from+"/"+to+" ≈ "+shown(product)+" "+to+" per "+from+".";
 return {rows:[r],answer:nameGeneric(head+" "+explanation+" [1]",generics)};
}
