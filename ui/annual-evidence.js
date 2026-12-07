import {currencyCodes} from "./cross-rate.js";
import {regionsIn} from "./international-evidence.js";
import {officeCountries} from "./office-countries.js";
import {cutoffDate, dateIssue} from "./evidence-calendar.js";
import {periodRequested} from "./economic-evidence.js";

const countryNames=new Intl.DisplayNames(["en"],{type:"region"});
const placeList=[...officeCountries.map(([code])=>code),"HK","MO","XK","TW","PR","BM","GL","FO","AW","CW","SX","IM","JE","GG","PF","NC","VI","VG","KY","TC","GU","AS","MP","MF","BL","AI","BQ","GI"];
const placeCodes=new Set(placeList);
const regionNames=placeList.map(code=>({details:{region:code,regionName:countryNames.of(code)}}));
const aggregateNames={
 WORLD:["World","worldwide","global aggregate"],XM:["Euro area","eurozone"],EU:["European Union"],
 Z7:["Europe and Central Asia","Europe & Central Asia"],Z4:["East Asia and Pacific","East Asia and the Pacific","East Asia & Pacific"],
 ZJ:["Latin America and the Caribbean","Latin America & Caribbean"],ZG:["Sub-Saharan Africa"],"8S":["South Asia"],
 XU:["North America"],OE:["OECD members"],"1A":["Arab World"],XP:["Middle income economies","middle income countries"],
 "WDI-XD":["High income","high-income"],"WDI-XM":["Low income","low-income"],
 "WDI-XN":["Lower middle income","lower-middle-income"],"WDI-XT":["Upper middle income","upper-middle-income"]
};
for(const [code,names] of Object.entries(aggregateNames))for(const name of names)regionNames.push({details:{region:code,regionName:name}});
const indicator={
 "per-person":["NY.GDP.PCAP.CD","GDP per capita","current US$ per person"],
 "per-person-ppp":["NY.GDP.PCAP.PP.CD","GDP per capita at purchasing power parity","current international dollars per person"],
 output:["NY.GDP.MKTP.CD","GDP","current US$"],
 labour:["SL.UEM.TOTL.ZS","modeled ILO unemployment","percent of the total labor force"],
 external:["BN.CAB.XOKA.GD.ZS","current account balance","percent of GDP"]
};
const gdp=/\b(?:GDP|gross domestic product)\b/i;
const perPerson=/\bper[ -](?:capita|person|head)|\bper capita\b/i;
const parity=/\bPPP\b|purchasing[ -]power(?:[ -]parity)?|international dollars?/i;
const numberUnemployed=/\bhow many (?:people|workers|persons|adults).{0,45}\b(?:unemployed|out of work)\b|\b(?:number|count|total number) of (?:unemployed|jobless)(?: people| workers| persons)?\b/i;
const otherCurrency=currencyCodes.filter(code=>code!=="USD").join("|")+"|(?:Canadian|Australian|Hong Kong|Singapore|Taiwan|New Zealand) dollars?|(?:Japanese |Chinese )?(?:yen|yuan|renminbi)|(?:Vietnamese )?(?:dong|đồng)|(?:South Korean |Korean )?won|(?:Indian )?rupees?|(?:Mexican )?pesos?|(?:British )?pounds?|(?:Swiss )?francs?|euros?|rupiah|Brazilian reals?";
const denomination=new RegExp("\\b(?:in|into|denominated in|converted to|using) (?:millions? of |billions? of |trillions? of )?("+otherCurrency+")(?![\\p{L}])","iu");
const amountScale=/\b(?:in|express(?:ed)? in|show in|give in) (?:current |nominal )?(?:(?:USD?|U\.S\.|US) dollars? |US\$ |USD )?(thousands?|millions?|billions?|trillions?)\b/i;
const unemployed=/\bunemployment(?: rate)?\b|\bjobless rate\b/i;
const currentAccount=/\bcurrent[ -]account(?: balance| deficit| surplus)?\b/i;
const explicitDollar=/US\$|\b(?:USD|U\.S\. dollars?|dollar terms|US dollars?|current dollars?|nominal|market exchange rates?)\b/i;
const realOrLocal=/\b(?:real GDP|real gross domestic product|constant (?:prices|dollars|US|international)|inflation.adjusted|domestic currency|local currency|per.capita growth|growth (?:in|of) (?:real )?GDP per (?:capita|person)|GDP per (?:capita|person) growth)\b/i;
const subannual=/\b(?:month(?:ly)?|quarter(?:ly)?|Q[1-4]|seasonally adjusted|monthly update|yesterday|weekly|daily)\b/i;
const topicRequest=/\b(?:why|what causes|how (?:does|do|can|would|might)|should|assume|imagine|suppose|hypothetical|what if|write|rewrite|translate|graph|plot|draw|define|definition|what does .{1,65} mean|explain (?:the )?(?:meaning|concept|difference|definition))\b/i;
const difference=/\b(?:how much (?:higher|lower|larger|smaller|more|less)|what(?:’s|'s| is| was) the (?:numerical )?(?:gap|difference)|difference in (?:dollars|percentage points))\b/i;
const separated=/\b(?:compare|versus|vs\.?|both|and|difference|against)\b/i;
const literalGDP=/\b(?:size|level|value) of .{0,65}(?:GDP|gross domestic product)\b|\b(?:GDP|gross domestic product) (?:level|size|in (?:US|U\.S\.|dollars?|USD))\b/i;
const historicalCutoff=/\b(?:as (?:of|known)|known (?:by|on)|available (?:by|on))\b/i;
const currencyOnly=/\b(?:in|using|measured in|expressed in) (?:US|U\.S\.|local|current|nominal)?\s*(?:USD|dollars|dong|yen|euros|pounds|yuan)\b|US\$/i;
const advancedCount=/\b(?:adults?|women|female|men|male|youth|youths|teenagers|under[ -]?25|urban|rural|national estimate)\b/i;
const percentTotal=/percentage? of (?:the )?(?:population|adults)|percent of (?:the )?(?:population|adults)/i;

function annualCountries(q){
 const clean=q.replace(/World Bank(?:'s|’s)?|World Development Indicators/gi," ").replace(/\bU\.?S\.?\s*(?:dollars?\b|\$)/gi," ");
 const geographic=clean.replace(denomination," ");
 const regions=regionsIn(geographic,regionNames);
 for(const match of geographic.matchAll(/\b(?:in|for|of|and|vs\.?|versus|between|to)\s+([A-Za-z]{2})(?=\b)/giu)){
  const code=match[1];
  if(code===code.toUpperCase()&&placeCodes.has(code)&&!regions.includes(code))regions.push(code);
 }
 if(/\b(?:the world|worldwide|world aggregate|global aggregate)\b/i.test(clean)&&!regions.includes("WORLD"))regions.push("WORLD");
 return regions;
}
export function annualQuery(question,now=new Date()){
 const q=String(question||"").trim();
 const numericCompare=/^how (?:do|does|did|has|have)\b.{0,125}\b(?:compar(?:e|ed)|chang(?:e|ed)|increas(?:e|ed)|decreas(?:e|ed)|grow|grown|risen|fallen)\b/i.test(q);
 if(q.length>480||q.includes("\n")||topicRequest.test(q)&&!numericCompare)return null;
 const isGdp=gdp.test(q),per=isGdp&&perPerson.test(q),ppp=isGdp&&parity.test(q);
 const labor=unemployed.test(q)||numberUnemployed.test(q),external=currentAccount.test(q),total=isGdp&&!per&&!external&&(explicitDollar.test(q)||literalGDP.test(q));
 if(!per&&!total&&!ppp&&!labor&&!external)return null;
 const countries=annualCountries(q);if(!countries.length)return null;
 const measures=[];
 if(per&&(!ppp||separated.test(q)&&explicitDollar.test(q)))measures.push("per-person");
 if(per&&ppp)measures.push("per-person-ppp");
 if(total&&!ppp)measures.push("output");
 if(labor)measures.push("labour");
 if(external)measures.push("external");
 const isAnnual=/\b(?:annual(?:ly)?|modeled|modelled|ILO|World Bank|WDI)\b/i.test(q);
 if(labor&&measures.length===1&&countries.length===1&&countries[0]==="US"&&!numberUnemployed.test(q)&&!isAnnual&&!/\b(?:in|for|during) (?:19|20)\d{2}\b/i.test(q))return null;
 let problem="";
 if(isGdp&&realOrLocal.test(q))problem="The requested real, growth or local-currency GDP measure needs a different series. My saved levels here are in current US dollars or, for GDP per capita at PPP, current international dollars.";
 if(ppp&&!per)problem="I have GDP per capita at purchasing power parity. I need a separate series for total GDP at purchasing power parity.";
 if(labor&&(advancedCount.test(q)||percentTotal.test(q)))problem="This World Bank series measures modeled unemployment as a share of the total labor force. The group or denominator you requested needs a separate series.";
 if(external&&currencyOnly.test(q)&&(!isGdp||measures.length===1))problem="My saved current account series is a percentage of GDP. A balance in currency units needs a separate series.";
 const foreign=denomination.exec(q);
 if(isGdp&&foreign)problem="The monetary GDP series here use current US dollars or current international dollars. A conversion into "+foreign[1]+" needs an exchange rate and a date.";
 if(labor&&numberUnemployed.test(q))problem="My World Bank unemployment series gives a percentage of the labor force. A count of unemployed people needs the corresponding labor-force total or a headcount series.";
 const cutoff=cutoffDate(q);const clean=cutoff?q.slice(0,cutoff.at)+" "+q.slice(cutoff.end):q;
 if(historicalCutoff.test(q)&&!cutoff)problem="Give the exact date for the edition you want me to use, for example “as of 2026-12-01”.";
 if(cutoff?.issue||dateIssue(q))problem=cutoff?.issue||dateIssue(q);
 const period=periodRequested(clean,now);
 if(subannual.test(clean)||period&&!/^\d{4}$/u.test(period))problem="These World Bank series are annual. A monthly, quarterly or daily figure needs a source for that frequency.";
 const years=[...new Set(clean.match(/\b(?:19|20)\d{2}\b/g)||[])];
 if(!years.length&&/^\d{4}$/u.test(period))years.push(period);
 const movement=/\b(?:chang(?:e|ed)|increas(?:e|ed)|decreas(?:e|ed)|grew|grow|grown|rose|risen|fell|fallen|how (?:much|many percentage points) did)\b/i.test(clean)&&/\b(?:from|between|since|to|through)\b/i.test(clean);
 const percentChange=/\b(?:percentage|percent|relative) (?:change|increase|decrease|growth)|by what percent/i.test(clean);
 const range=/\b(?:from|between)\s+((?:19|20)\d{2})\s+(?:to|through|and)\s+((?:19|20)\d{2})\b/i.exec(clean)||/\b((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})\b/u.exec(clean);
 if(movement&&years.length!==2)problem="Give two observation years to measure that change.";
 if(range&&!movement&&Number(range[2])>=Number(range[1])){
  if(Number(range[2])-Number(range[1])>5)problem="Choose up to six observation years for a single comparison.";
  else for(let year=Number(range[1]);year<=Number(range[2]);year++)if(!years.includes(String(year)))years.push(String(year));
 }
 years.sort();
 if(countries.length>8||Math.max(1,years.length)*measures.length*countries.length>36)problem="Choose up to eight economies or shorten the period so I can give each comparison with its source.";
 // A requested forecast cannot be verified using a table of historical observations.
 if(/\b(?:forecast|prediction|projected|predict|projection)\b/i.test(q))problem="These saved WDI tables contain historical observations. I need a dated forecast for a projection.";
 const other=/\binflation|\binterest rate|\bGDP growth|\btrade openness\b/i.test(q)&&!realOrLocal.test(q);
 const scale=(amountScale.exec(q)?.[1]||"").toLowerCase().replace(/s$/u,"");
 return {countries,measures,years,cutoff,problem,other,movement,percentChange,scale,balanceSign:/\b(?:surplus|deficit)\b/i.test(q),independent:/latest (?:available )?(?:for each|in each)|each (?:country|economy)[’']s latest/i.test(q),gap:difference.test(q),exact:/\b(?:exact|full amount|unrounded)\b/i.test(q)};
}
export async function annualState(question,getJSON){
 const query=annualQuery(question);
 if(!query)return null;
 if(query.problem||!query.measures.length)return {annualTables:[],items:[]};
 const params=new URLSearchParams({measures:query.measures.join(","),countries:query.countries.join(",")});
 return {annualTables:await getJSON("/desk/studio/annual?"+params),items:[]};
}
function rounded(value,exact){
 const options=exact?{maximumSignificantDigits:21}:value!==0&&Math.abs(value)<0.01?{maximumSignificantDigits:2}:{maximumFractionDigits:2};
 return value.toLocaleString("en-US",options);
}
const scales={thousand:1e3,million:1e6,billion:1e9,trillion:1e12};
function showAmount(key,amount,exact,scale=""){
 if(key==="labour"||key==="external")return rounded(amount,exact)+"%";
 const ppp=key==="per-person-ppp",prefix=ppp?"":"US$",unit=ppp?" international dollars":"";
 if(scales[scale])return prefix+rounded(amount/scales[scale],exact)+" "+scale+unit;
 if(!exact&&key==="output")for(const word of ["trillion","billion","million"]){
  if(Math.abs(amount)>=scales[word])return prefix+rounded(amount/scales[word],false)+" "+word;
 }
 return prefix+rounded(amount,exact)+unit;
}
function locationLabel(id){
 if(aggregateNames[id])return aggregateNames[id][0];
 try{return countryNames.of(id);}catch{return id;}
}
function releaseDay(value) {
 if(typeof value!=="string"||!/^\d{4}-\d\d-\d\d$/u.test(value))return false;
 const ms=Date.parse(value+"T00:00:00Z");
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;
}
function verifiedEdition(row){
 if(!row||!Object.hasOwn(indicator,row.measure))return false;
 const [code,,unit]=indicator[row.measure];
 const location=row.country==="WORLD"?"1W":row.country==="XM"?"XC":String(row.country).replace(/^WDI-/u,"");
 if(row.indicator!==code||row.unit!==unit||!/^[A-Z0-9]{2}$/u.test(location)||row.economy?.location!==location)return false;
 if(!row.economy.values||typeof row.economy.values!=="object"||Array.isArray(row.economy.values)||!releaseDay(row.updated))return false;
 if(typeof row.captured!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/u.test(row.captured))return false;
 const time=Date.parse(row.captured);
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,19)===row.captured.slice(0,19)&&row.updated<=row.captured.slice(0,10);
}
function usableValue(key,value){
 return Number.isFinite(value)&&(key==="external"||value>=0)&&(key!=="labour"||value<=100);
}
export function annualEvidence(intent,records,now=new Date()){
 if(!intent)return null;
 const empty=answer=>({rows:[],answer});
 if(intent.problem)return empty(intent.problem);
 const {cutoff,countries,measures,exact}=intent;
 const ceiling=cutoff?.stamp?Date.parse(cutoff.stamp):cutoff?.day?Date.parse(cutoff.day+"T23:59:59.999Z"):now.getTime();
 if(!Number.isFinite(ceiling))return empty("Give a valid date for the data edition.");
 if((cutoff?.stamp&&ceiling>now.getTime())||(cutoff?.day&&!cutoff.stamp&&cutoff.day>now.toISOString().slice(0,10)))return empty("That cutoff is in the future. I can check data captured through today.");
 const available=new Map();
 for(const r of Array.isArray(records)?records:[]){
  if(!verifiedEdition(r)||!countries.includes(r.country)||!measures.includes(r.measure))continue;
  const at=Date.parse(r.captured);
  if(at>Math.min(ceiling,now.getTime()))continue;
  const id=r.country+"|"+r.measure,prior=available.get(id);
  if(!prior||r.updated>prior.updated||r.updated===prior.updated&&r.captured>prior.captured)available.set(id,r);
 }
 if(!available.size&&cutoff)return empty("I don’t have a saved World Bank edition captured by that cutoff for the requested series.");
 const cells=countries.flatMap(c=>measures.map(m=>({country:c,key:m,row:available.get(c+"|"+m)})));
 const yearsFor=row=>Object.keys(row?.economy.values||{}).filter(y=>/^\d{4}$/u.test(y)&&usableValue(row.measure,row.economy.values[y])&&y<=now.toISOString().slice(0,4)&&y<=row.updated.slice(0,4));
 let selection=intent.years;
 if(!selection.length&&cells.length>1&&!intent.independent){
  const sets=cells.filter(c=>c.row).map(c=>new Set(yearsFor(c.row)));
  const common=sets.length?[...sets[0]].filter(y=>sets.every(s=>s.has(y))).sort().at(-1):"";
  if(sets.length>1&&!common)return empty("I don’t have a common calendar year for those series. Ask for the latest available for each to see their separate dates.");
  if(common)selection=[common];
 }
 const rows=[],lines=[],missing=[],comparable=[];
 for(const {country,key,row}of cells){
  const label=locationLabel(country),title=indicator[key][1];
  const selected=selection.length?selection:[yearsFor(row).sort().at(-1)].filter(Boolean);
  const values=selected.filter(y=>row&&yearsFor(row).includes(y));
  const absent=selected.filter(y=>!values.includes(y));
  if(!values.length||absent.length)missing.push(label+"’s "+title+(absent.length?" for "+absent.join(", "):""));
  if(!values.length)continue;
  const ref=rows.length+1;
  const entries=values.map(y=>showAmount(key,row.economy.values[y],exact,intent.scale)+" in "+y);
  const suffix=key==="external"?" of GDP":key==="labour"?" of the labor force":"";
  const details=values.map((y,i)=>suffix?entries[i].replace(" in "+y,suffix+" in "+y):entries[i]);
  const sign=(value)=>value>0?"a surplus":value<0?"a deficit":"a zero balance";
  const text=key==="external"&&intent.balanceSign&&values.length===1?label+" recorded "+sign(row.economy.values[values[0]])+" of "+showAmount(key,Math.abs(row.economy.values[values[0]]),exact)+" of GDP in "+values[0]+".":title[0].toUpperCase()+title.slice(1)+" in "+label+" was "+details.join(" and ")+".";
  lines.push(text.slice(0,-1)+" ["+ref+"].");
  rows.push({title:label+" · "+title,source:"World Bank · World Development Indicators",url:"https://data.worldbank.org/indicator/"+row.indicator+"?locations="+row.economy.location,date:row.updated,text:text+" The unit is "+row.unit+". The World Bank updated the table on "+row.updated+". This copy was captured on "+row.captured.slice(0,10)+".",details:{period:values.join(", "),retrieved:row.captured,metric:row.indicator}});
  if(intent.movement&&values.length===2){
   const [first,last]=values,old=row.economy.values[first],latest=row.economy.values[last],delta=latest-old;
   const direction=delta>0?"rose":delta<0?"fell":"was unchanged";
   const isRate=key==="external"||key==="labour";
   if(delta===0)lines.push("It was unchanged between those years ["+ref+"].");
   else if(intent.percentChange&&old<=0)lines.push("A relative percentage change from a zero or negative starting value would be misleading ["+ref+"].");
   else{
    const display=intent.percentChange?(Math.abs(delta/old)*100).toLocaleString("en-US",{maximumFractionDigits:2})+"%":isRate?Math.abs(delta).toLocaleString("en-US",{maximumFractionDigits:2})+" percentage points":showAmount(key,Math.abs(delta),exact,intent.scale);
    lines.push("It "+direction+" by "+display+" from "+first+" to "+last+" ["+ref+"].");
   }
  }
  if(values.length===1)comparable.push({name:label,key,year:values[0],v:row.economy.values[values[0]],ref});
 }
 if(intent.gap&&comparable.length===2&&comparable[0].key===comparable[1].key&&comparable[0].year===comparable[1].year){
  const [high,low]=[...comparable].sort((a,b)=>b.v-a.v),diff=high.v-low.v;
  const amount=["external","labour"].includes(high.key)?diff.toLocaleString("en-US",{maximumFractionDigits:exact?12:2})+" percentage points":showAmount(high.key,diff,exact,intent.scale);
  lines.push(diff===0?"The two reported values are equal ["+high.ref+"]["+low.ref+"].":high.name+" was higher by "+amount+" ["+high.ref+"]["+low.ref+"].");
 }
 if(missing.length)lines.push("I don’t have a verified annual value for "+missing.join(" or ")+".");
 if(intent.other)lines.push("This comparison covers "+measures.map(m=>indicator[m][1]).join(" and ")+". The other requested measure needs a separate series.");
 return {rows,answer:lines.join("\n")||"I don’t have a verified World Bank observation for those economies and years."};
}
