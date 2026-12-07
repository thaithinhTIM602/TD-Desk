// Restrict the rule to whether complete exchange-rate pass-through is necessary.
// Any hedge, named country, provided price level, time series or empirical estimate goes to normal retrieval.
const words=new Set(("a an the if does do will would can could must every each all imported import imports retail consumer final good goods item items price prices " +
 "a currency exchange rate dollar local home domestic depreciates depreciate depreciation falls fell falling drop drops weakens weaker cost costs " +
 "means mean force guarantee automatically necessarily always inevitably exactly equally fully full same amount more less percent percentage " +
 "rise rises rising increase increases goes go go up by for of on in as when to at its it one two simple short brief sentences sentence " +
 "keep answer explain why how give reason under words is there pass through and effect priced products price change changes " +
 "price level after please foreign currency unit units in my country expensive makes make making any").split(" "));
export function passThroughEvidence(question,items){
 if(typeof question!=="string"||question.length>260||question.includes("\n"))return null;
 let q=question.toLowerCase().replace(/pass[- ]through/g,"pass through");
 if(!/\b(?:depreciat\w*|weaken\w*|(?:currency|dollar) (?:falls?|drops?))\b/.test(q) ||
    !/\b(?:imports?|imported)\b/.test(q)||!/\b(?:prices?|costs?|expensive)\b/.test(q)||
    !/\b(?:every|all|exactly|necessarily|must|always|automatically|guarantee|force|same|fully)\b/.test(q))return null;
 q=q.replace(/\b(?:under|in|within|at most) \d+ words?\b/g," ").replace(/\b\d+(?:\.\d+)?\s*(?:%|percent\b)/g," ");
 if(q.replace(/[,.?!]/g," ").trim().split(/\s+/).some(w=>w&&!words.has(w)))return null;
 const r=items.find(x=>x.group==="study:fx-pass-through"&&x.url);
 if(!r)return null;
 return {rows:[r],answer:"Import prices can respond by a different percentage than the currency because contracts and suppliers’ pricing decisions affect how much reaches buyers [1]."};
}

const fedWords=new Set(("a an the is are do does what how why give explain in on of for from by its s their and versus vs or at to with when " +
 "federal fed funds effective target range midpoint mid point stated announced committee committees fomc federal open market committee actual overnight rate rates " +
 "always identical same equal exactly match corresponds difference differences different differ distinguishes distinguish between compared compare " +
 "official tracked measured measure calculated calculation realized US united states borrowed unsecured loans traded transactions median volume weighted " +
 "policy bank central number meaning mean use uses is it market observed observation one two sentence sentences short brief under words please why " +
 "zero can ever necessarily have equal does have to match explain").toLowerCase().split(" "));
export function fedRateMeasure(question,items){
 if(typeof question!=="string"||question.length>260||question.includes("\n"))return null;
 const q=question.toLowerCase().replace(/u\.s\./g,"us").replace(/[’']/g," ").replace(/[,.?!:-]/g," ").replace(/\s+/g," ").trim();
 if(!/\b(?:effr|federal funds|fed funds|fomc)\b/.test(q)||!/\b(?:target|midpoint|mid point)\b/.test(q)||
    !/\b(?:effective|actual|overnight|realized|observed|effr)\b/.test(q)||
    !/\b(?:always|same|equal|identical|differ\w*|compare\w*|match|distinguish\w*|versus|vs)\b/.test(q))return null;
 if(q.split(" ").some(w=>w!=="effr"&&!fedWords.has(w)))return null;
 const r=items.find(x=>x.group==="study:fed-effective"&&x.url);
 if(!r)return null;
 return {rows:[r],answer:"The FOMC sets the target range. The effective federal funds rate is the volume-weighted median of actual overnight trades and can differ from the range midpoint [1]."};
}

const rateNumber=String.raw`([+−-]?(?:\d{1,3}(?:\.\d{1,4})?|\.\d{1,4}))\s*(?:%|percent\b)`;
const inflationFrom=new RegExp(String.raw`\b(?:inflation(?: rate)?|rate of inflation)\s+(?:(?:fell|falls|slowed|slows|decreased|decreases|dropped|drops|went|goes|rose|rises|increased|increases|changed|changes|moved|moves)\s+)?from\s+${rateNumber}\s+to\s+${rateNumber}`,"iu");
export function suppliedBasket(question,items){
 const q=String(question||"").trim();
 if(q.length>460||q.includes("\n")||!/\b(?:basket|cheaper|more expensive|price level|prices? (?:fell|fall|rise|rose|go down|go up))\b/iu.test(q)||
    /\b(?:latest|today|this month|last month|currently|reported|release|actual (?:cpi|inflation)|United States|official|BLS|Eurostat|weighted|weights?|rent|tuition|nominal wage|real wage|interest|rewrite|translate|calculate the (?:median|variance|mean)|how much should|why did|caused|subsidy|tariff)\b|\b(?:19|20)\d{2}\b/iu.test(q))return null;
 const change=inflationFrom.exec(q);
 if(!change)return null;
 const first=Number(change[1].replace("−","-")),second=Number(change[2].replace("−","-"));
 if(!Number.isFinite(first)||!Number.isFinite(second)||first<=-100||second<=-100)return null;
 const source=items.find(row=>row.group==="study:cpi-basket"&&row.details?.kind==="study note"&&row.url);
 if(!source)return null;
 const number=n=>Number(n.toFixed(6)).toLocaleString("en-US",{maximumFractionDigits:6}).replace("-","−");
 const direction=second>0?(second<first?"The basket is still getting more expensive, at a slower rate.":"The basket is getting more expensive."):second===0?"The basket’s price is unchanged in the second period.":"The basket’s price falls in the second period.";
 const money=[...q.matchAll(/([$€£¥])\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{1,10}(?:\.\d{1,2})?)(?!\d|\.\d)/gu)];
 if(!money.length){
  if(/\b(?:basket (?:starts|costs)|starting (?:at|with)|index (?:starts|begins)|assume a starting|initial price)\b/iu.test(q))return null;
  const summary=second>0?"At "+number(second)+"% inflation, the overall price level is higher than in its comparison period":second===0?"At 0% inflation, the overall price level matches its comparison period":"At "+number(second)+"% inflation, the overall price level is lower than in its comparison period";
  return {rows:[source],answer:summary+" [1]. The reported rates alone cannot tell you what happened to an individual item’s price [1]."};
 }
 const before=/\b(?:start(?:ing)? (?:with|at|from)|initial(?:ly)?|before (?:year (?:one|1)|the first year|either (?:increase|year))|at the (?:start|beginning)|original(?:ly)?|beg(?:an|ins?) (?:with|at)|base[- ]year)\b/iu.test(q);
 const sequential=/\b(?:two (?:consecutive )?years|both years|second year|year (?:two|2)|two (?:successive|consecutive) (?:periods|months))\b/iu.test(q);
 if(money.length!==1||!sequential||/\b(?:monthly annualized|annualized monthly|overlap|different baskets)\b/iu.test(q))return null;
 const at=money[0].index,prior=q.slice(0,at),following=q.slice(at+money[0][0].length);
 const afterFirst=/^\s*(?:basket\s+)?(?:at the end of|after|at the close of) (?:year (?:one|1)|the first year|the first increase)\b/iu.test(following)||
   /\b(?:at the end of|after|at the close of) (?:year (?:one|1)|the first year|the first increase)[,:]?\s+(?:(?:the |my |this )?(?:basket|price)\s+)?(?:was |was already |cost |costs |is |stood at )?$/iu.test(prior);
 if(!before&&!afterFirst||/\b(?:in year two|in the second year|at the end of year two|after the second year)\b/iu.test(following.slice(0,35))&&!afterFirst)return null;
 const amounts=q.match(new RegExp(rateNumber,"giu"))||[];if(amounts.length>3)return null;
 if(amounts.length===3 && Math.abs(Number(amounts[2].replace(/[^0-9.−-]/gu,"").replace("−","-")))!==Math.abs(second))return null;
 const base=Number(money[0][2].replaceAll(",",""));
 if(!Number.isFinite(base)||base<=0||base>1e10)return null;
 const display=n=>money[0][1]+n.toLocaleString("en-US",{minimumFractionDigits:0,maximumFractionDigits:2});
 const after=afterFirst?base:base*(1+first/100),final=after*(1+second/100);
 if(!Number.isFinite(final))return null;
 const rounded=[after,final].some(n=>Math.abs(n*100-Math.round(n*100))>0.00001);
 const period=/\btwo (?:successive|consecutive) months\b/iu.test(q)?"month":/\byear/iu.test(q)?"year":"period";
 if(afterFirst)return {rows:[source],answer:"The basket already cost "+display(after)+" after year one, so year two brings it to "+display(final)+" ("+display(after)+" × "+number(1+second/100)+(rounded?", rounded to two decimals":"")+") [1]."};
 return {rows:[source],answer:"The "+display(base)+" basket costs "+display(after)+" after "+period+" one and "+display(final)+" after "+period+" two ("+display(after)+" × "+number(1+second/100)+(rounded?", amounts rounded to two decimals":"")+"). "+direction.replace(/\.$/u,"")+" [1]."};
}

// Keep a supplied worksheet's numbers in scope even when its timing or format
// calls for model reasoning. A live national CPI release cannot fill those gaps.
export function hypotheticalBasketContext(question,items){
 const q=String(question||"");
 if(q.length>700||!/\binflation\b/iu.test(q)||!/\bbasket\b/iu.test(q)||!/[$£€¥]\s*\d/u.test(q)||!/(?:\d\s*%|\d\s+percent\b)/iu.test(q))return null;
 if(!/\b(?:suppose|assume|hypothetical|imagine|start(?:ing)? with|using (?:these|the supplied|my) (?:rates|numbers)|before (?:year|the first)|after (?:year|the first)|began at|worksheet)\b/iu.test(q)||
    /\b(?:compare (?:it |this )?(?:with|to) (?:the )?(?:actual|official|national)|look up|fact[- ]check|find the actual|official (?:rate|CPI|data)|what did (?:the )?BLS|verify the published|source my figure|cite (?:the )?(?:BLS|Eurostat))\b/iu.test(q))return null;
 const source=items.find(row=>row.group==="study:cpi-basket"&&row.details?.kind==="study note"&&row.url);
 return source?{rows:[source],guidance:"This is a basket exercise using the learner’s rates. Use only their numbers for the calculation. An initial price applies before the first change, while a price measured after year one already includes its change. If the timing, units or required inputs are unclear, say exactly what is needed. Avoid inserting national data."}:null;
}
