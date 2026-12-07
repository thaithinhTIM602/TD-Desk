// Only a plain, fully specified limit-price exercise has a mechanical answer.
const priceText=String.raw`[$£€¥]\s*(?:\d{1,3}(?:,\d{3})+|\d{1,10})(?:\.\d{1,6})?(?![\d.,]\d)`;
function amount(text) {
  const clean=text.replace(/[,\s]/g,"");
  const [whole,fraction=""]=clean.slice(1).split(".");
  return {unit:clean[0],display:clean,scaled:BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,"0"))};
}
const bound=new RegExp(String.raw`\b(buy|sell)\s+limit(?:\s+order)?(?:\s+price)?\s*(?:(?:at|of|for|is|set at|price of|price is)\s+)?(${priceText})`,"i");
const execution=new RegExp(String.raw`\b(?:fill(?:ed)?|execut(?:e|es|ed|ion)|trade)\s+(?:at|for)\s+(${priceText})`,"gi");
const scope=new Set(("i a an the at in on is does do did has if it when then are to of for and with still now " +
  "my its share stock market quote quoted price ask bid offered offering trading traded currently last " +
  "place placed put set enter entered submit submitted have regular ordinary plain buy sell limit order " +
  "can could will would might may must should ever only possibly possible happen get be being is it " +
  "fill filled fills executed execute executes execution trade immediately guaranteed guarantee guarantees necessarily " +
  "above below less more than up there that which price best any on this assume suppose why or please tell me").split(" "));
function stripFormat(q) {
  return q.trim().replace(/[.!?]+$/u,"").replace(/(?:[,.?!]\s*|\s+)(?:(?:give(?: the answer)?|explain|answer(?: the question)?|respond)(?: it)?\s+)?(?:in |using )?(?:one|two|1|2) (?:short |brief )?sentences?(?: only)?$/iu,"").trim();
}
export function limitOrderEvidence(question,items) {
  if(typeof question!=="string" || question.length>320 || question.includes("\n"))return null;
  const q=stripFormat(question);
  const oneSentence=/\b(?:one|1) (?:short |brief )?sentence(?: only)?[.!? ]*$/i.test(question);
  if(!/\b(?:could|can|would|will|must|might|guarantee[ds]?|is (?:a |it |the )?fill)\b/i.test(q))return null;
  if((q.match(/\b(?:buy|sell)\s+limit\b/gi)||[]).length!==1 || /\b(?:and also|and why|or (?:below|above)|only (?:fill|execute)|(?:fill|execute) only|not|never|without|cannot|can['’]t)\b/i.test(q))return null;
  const b=q.match(bound);if(!b)return null;
  const limit=amount(b[2]),asked=[...q.matchAll(execution)],amounts=[...q.matchAll(new RegExp(priceText,"g"))];
  if(asked.length>1 || amounts.length>3 || amounts.some(m=>amount(m[0]).unit!==limit.unit))return null;
  const left=q.replace(new RegExp(priceText,"g")," ").replace(/[.,?!'’:-]/gu," ").toLowerCase().split(/\s+/);
  if(left.some(w=>w&&!scope.has(w)))return null;
  const buy=b[1].toLowerCase()==="buy";
  const source=items.find(r=>r.group==="study:order-types" && r.url && r.details?.kind==="study note");
  if(!source)return null;
  let answer="";
  if(asked.length){
    const proposed=amount(asked[0][1]),allowed=buy?proposed.scaled<=limit.scaled:proposed.scaled>=limit.scaled;
    const asksGuarantee=/\b(?:guaranteed?|must|will|would|immediately|now)\b/i.test(q);
    if(asksGuarantee && allowed)
      answer=oneSentence?("Execution at "+proposed.display+" is possible under the "+limit.display+" "+(buy?"buy":"sell")+" limit if an order matches, but it is never guaranteed [1]."):
        ("No fill is guaranteed. "+proposed.display+" meets the "+limit.display+" "+(buy?"buy":"sell")+" limit if an order is available at that price [1].");
    else if(!allowed)
      answer=(oneSentence?"No, a ":"No. A ")+(buy?"buy":"sell")+" limit of "+limit.display+" permits execution only at "+limit.display+" or "+(buy?"lower":"higher")+", so "+proposed.display+" is outside the limit [1].";
    else answer="Yes, "+proposed.display+" is within the "+limit.display+" "+(buy?"buy":"sell")+" limit"+(oneSentence?", but execution still depends":". Execution still depends")+" on an order matching at an acceptable price [1].";
  }else if(/\b(?:guaranteed?|must (?:it|the order) (?:fill|execute)|necessarily (?:fill|execute))\b/i.test(q)){
    answer=oneSentence?"A fill is possible only if the order matches at "+limit.display+" or "+(buy?"lower":"higher")+", so it is never guaranteed [1].":
        "No fill is guaranteed. This "+(buy?"buy":"sell")+" limit allows a trade only at "+limit.display+" or "+(buy?"lower":"higher")+" [1].";
  }else return null;
  return {rows:[source],answer};
}

// Customer access or a stock's listing identifies neither the execution venue
// nor the time an accepted order was actually filled.
export function overnightVenueEvidence(question,items) {
 const q=String(question||"").trim();
 if(q.length>320||q.includes("\n")||/\b(?:option|options|futures|crypto|bond|forex|mutual fund|custody|settle\w*|fees?|tax|illustrate|translate|rewrite|compose|according to my statement|execut(?:ed|ion) (?:on|at) (?:nasdaq|nyse)|(?:lists?|shows?|identifies|names?) (?:the venue (?:as )?)?(?:nasdaq|nyse) as (?:the )?(?:actual )?(?:execution|fill)|market identifier code|MIC code|directed order|specifically routed to)\b/iu.test(q))return null;
 const target=/\b(nasdaq|nyse arca|new york stock exchange|nyse)\b/iu.exec(q);
 if(!target||!/\b(?:brokers?|brokerages?|brokerage app|trading app|my app|stock is listed|shares? (?:is|are) listed|nasdaq[- ]listed|nyse[- ]listed|blue ocean(?: ats)?|broker[- ]dealer)\b/iu.test(q))return null;
 if(!/\b(?:prove|proof|establish|confirm|guarantee|demonstrate|necessarily|mean(?:s)?|imply|infer|tell (?:me|us) (?:that|where)|must have|must (?:also )?be|same (?:as|thing))\b/iu.test(q))return null;
 const named=new Set((q.toLowerCase().match(/\b(?:nasdaq|nyse arca|new york stock exchange|nyse)\b/gu)||[]).map(n=>n==="new york stock exchange"?"nyse":n));
 if(named.size!==1||/\b(?:how (?:can|do|could|would) (?:i|we|they|you)|where can|which (?:official|record|evidence)|what evidence|(?:does|would) (?:not|never)|doesn['’]t)\b/iu.test(q))return null;
 const name=target[1].toLowerCase()==="nasdaq"?"Nasdaq":target[1].toLowerCase()==="nyse arca"?"NYSE Arca":"the New York Stock Exchange";
 const listing=/\b(?:listed|listing exchange)\b/iu.test(q);
 const overnight=/\b(?:overnight|23\s*[-/]\s*(?:hours?|5)|24\s*[-/]\s*(?:hours?|5)|after midnight|(?:[012]?\d(?::[0-5]\d)?\s*a\.?m\.?)(?=\s|[?.!,]|$))\b/iu.test(q);
 if(!listing&&!overnight||!/\b(?:trad(?:e[sd]?|ing)|fills?|filled|execut\w*|order|operat\w*|open)\b/iu.test(q))return null;
 const router=items.find(row=>row.group==="study:order-routing"&&row.details?.kind==="study note"&&row.url);
 if(!router)return null;
 if(listing&&!overnight)return {rows:[router],answer:"No, a stock can be listed on "+name+" and trade elsewhere because the broker may route its order to another venue [1]."};
 const blue=items.find(row=>row.group==="study:blueocean"&&row.details?.kind==="study note"&&row.url);
 if(!blue)return null;
 const orderOnly=/\b(?:submit|place|enter|entered|accepts?|accepted|queue[sd]?)\b/iu.test(q)&&!/\b(?:my (?:order|trade) (?:was )?filled|my fill (?:was|shows)|executed my order)\b/iu.test(q);
 const answer=orderOnly?"No, accepting an order shows only that your broker received it and cannot establish a fill or a live "+name+" session [1][2].":
  "No, your broker may use another venue such as Blue Ocean ATS, so broker access alone cannot establish that "+name+" is trading overnight [1][2].";
 return {rows:[router,blue],answer};
}
