// Keep invoice cost, selling price and the denominator of a percentage explicit.
import {currencyCodes} from "./cross-rate.js";

const priceRatio=/\b(?:gross (?:profit )?margins?|mark[- ]?ups?|net (?:income|profits?|(?:profit )?margins?)|gross profits?|operating (?:income|profits?|margins?))\b/i;
const exclude=/\b(?:margin (?:call|loan|account|requirement|of error)|basis points?|markdowns?|coupons?|discounts?|multiple items|periods?|volumes?|units sold|inventory method|VAT|sales tax|including tax|after tax|per annum|annualiz\w*|commissions?|FX|exchange rate|my (?:notes|portfolio)|translate|rewrite|consider these|two products)\b/i;
const code=currencyCodes.join("|");
const symbol="(?:US\\$|CA?\\$|AU?\\$|HK\\$|SG?\\$|NZ\\$|NT\\$|R\\$|[$€£¥₹₫₩])";
const numeral="(?:\\d{1,3}(?:,\\d{3})+|\\d{1,12})(?:\\.\\d{1,7})?(?!\\d|[.,]\\d)";
const magnitude={thousand:1e3,million:1e6,billion:1e9};
const moneyPattern="(?:(?<prefix>"+symbol+"|(?:"+code+")\\b)\\s*)?(?<value>[−+-]?"+numeral+")"+
 "(?:\\s*(?<scale>thousand|million|billion)\\b)?(?:\\s+(?<suffix>"+code+"|dollars?|euros?|pounds?|yen)\\b)?";
const costLabel="(?:unit cost|cost (?:per (?:unit|item)|of (?:each|one) (?:unit|item))|costs? (?:me|us|the shop)|cost(?:s|ing)?|bought (?:it )?for|paid)";
const priceLabel="(?:selling price|retail price|sale price|price per (?:unit|item)|sell(?:s)? (?:it )?(?:for|at)|sold (?:it )?(?:for|at)|sell(?:ing)? at|priced at|sell(?:ing)? price)";
const reportCost="(?:cost of (?:goods sold|sales)|COGS)";
const reportSales="(?:net sales|sales revenue|total revenue|revenues?|sales)";
const flags={USD:"USD","US$":"USD",EUR:"EUR","€":"EUR",GBP:"GBP","£":"GBP","HK$":"HKD","S$":"SGD","SG$":"SGD","C$":"CAD","CA$":"CAD","A$":"AUD","AU$":"AUD","NZ$":"NZD","NT$":"TWD","R$":"BRL","₹":"INR","₩":"KRW","₫":"VND","¥":"yen/yuan",EURO:"EUR",EUROS:"EUR",POUND:"pound",POUNDS:"pound",YEN:"JPY",DOLLAR:"dollar",DOLLARS:"dollar","$":"dollar"};
const mark=/\bmark[- ]?ups?\b/i;
const grossMargin=/\bgross (?:profit )?margins?\b/i;
const net=/\bnet (?:income|profits?|(?:profit )?margins?)\b/i;
const percent="[−+-]?(?:\\d{1,5}(?:\\.\\d{1,6})?|\\.\\d{1,6})";
const rateBefore=new RegExp("("+percent+")\\s*(?:%|percent\\b)\\s*(?:(?:target|required|desired) )?(gross (?:profit )?margin|mark[- ]?up)\\b","gi");
const rateAfter=new RegExp("\\b(gross (?:profit )?margin|mark[- ]?up)\\s+(?:of|is|at|=|equals)\\s*("+percent+")\\s*(?:%|percent\\b)","gi");
const show=value=>Number(value.toFixed(7)).toLocaleString("en-US",{maximumFractionDigits:7});
function extract(text,label,postfix){
 const match=new RegExp("\\b"+label+"\\s*(?:(?:was|were|is|are|of|equals?|at)\\b\\s*)?[:=]?\\s*"+moneyPattern+"(?![\\w%])","gi");
 let hits=[...text.matchAll(match)];
 if(!hits.length && postfix){
  const reversed=new RegExp(moneyPattern+"\\s+(?:(?:per[- ]unit|unit) )?"+postfix+"\\b","gi");
  hits=[...text.matchAll(reversed)];
 }
 if(hits.length!==1)return null;
 const parts=hits[0].groups;
 const unit=token=>token?(flags[token.toUpperCase()]||token.toUpperCase()):"";
 const prefix=unit(parts.prefix),suffix=unit(parts.suffix);
 let unitName=prefix||suffix;
 if(prefix&&suffix&&prefix!==suffix){
  const dollars=["USD","CAD","AUD","NZD","HKD","SGD","TWD"];
  if(prefix==="dollar"&&dollars.includes(suffix))unitName=suffix;
  else if(suffix==="dollar"&&dollars.includes(prefix))unitName=prefix;
  else return null;
 }
 const value=Number(parts.value.replaceAll(",","").replace("−","-"))*(magnitude[parts.scale?.toLowerCase()]||1);
 return Number.isFinite(value)?{value,unit:unitName,start:hits[0].index,end:hits[0].index+hits[0][0].length}:null;
}
function singleRate(q){
 const rates=[...q.matchAll(rateBefore)].map(m=>[m[1],m[2]]);
 for(const m of q.matchAll(rateAfter))rates.push([m[2],m[1]]);
 if(rates.length!==1)return null;
 const [v,label]=rates[0];
 return {n:Number(v.replace("−","-")),markup:mark.test(label)};
}
function denom(delta,base){return base===0?"undefined because the denominator is zero":show(100*delta/base)+"%";}
function formatMoney(n,currency){
 if(n<0)return "−"+formatMoney(-n,currency);
 const signs={dollar:"$",EUR:"€",GBP:"£",INR:"₹",KRW:"₩",VND:"₫"};
 if(signs[currency])return signs[currency]+show(n);
 if(currency==="pound")return show(n)+" pounds";
 if(currency==="yen/yuan")return "¥"+show(n);
 return show(n)+(currency?" "+currency:"");
}
export function businessPricing(question,items){
 const q=String(question||"").trim();
 if(!priceRatio.test(q)||!/[0-9]/.test(q)||q.length>420||q.includes("\n")||exclude.test(q))return null;
 const note=slug=>items.find(row=>row.group==="study:"+slug&&row.details?.kind==="study note");
 const pricing=note("retail-margin"),income=note("income-layers");
 if(!pricing||!income)return null;
 const result=(answer,rows=[pricing])=>({answer,rows});
 if(/\b(?:each|per (?:unit|item)|unit cost)\b/i.test(q) && /\b(?:in total|total (?:sales|selling price|revenue|receipts)|whole (?:batch|order))\b/i.test(q))return null;
 const report=!!new RegExp("\\b"+reportCost+"\\b","i").exec(q);
 const cost=extract(q,report?reportCost:costLabel,report?"(?:COGS|cost of (?:sales|goods sold))":"(?:(?:wholesale|acquisition|unit|purchase) cost)");
 // “Sales” in “cost of sales” labels an expense, not a second revenue observation.
 const salesText=report?q.replace(new RegExp("\\b"+reportCost+"\\b","gi")," "):q;
 const price=extract(salesText,report?reportSales:priceLabel,report?"(?:net sales|in sales|revenue)":"(?:selling price|sale price|retail price|price per (?:unit|item))");
 const rate=singleRate(q);
 const numbers=q.match(new RegExp(numeral,"g"))||[];
 // Avoid giving a single-item calculation for an invoice with extra figures or dates.
 const matched=[cost,price].filter(Boolean).length+Number(!!rate);
 if(!matched||matched!==numbers.length)return null;
 if(cost&&price){
  if(cost.unit!==price.unit && cost.unit && price.unit)
   return result("Put the cost and selling price in the same currency before calculating a margin or markup [1].");
  if(rate)return null;
  const c=cost.value,p=price.value,currency=price.unit||cost.unit;
  if(c<0||p<0)return null;
  const profit=p-c,base="Gross profit is "+formatMoney(profit,currency)+" ("+show(p)+" − "+show(c)+").";
  const operating=/\boperating (?:income|profits?|margins?)\b/i.test(q);
  const isNet=net.test(q),markup=mark.test(q);
  const margin=grossMargin.test(q) || (markup && /\b(?:margin and mark[- ]?up|mark[- ]?up and margin)\b/i.test(q));
  const brief=/\b(?:just (?:the )?(?:answers?|results?|numbers?)|answers? only|no explanation)\b/i.test(q);
  const amounts=[];
  if(!brief||(!margin&&!markup&&!operating&&!isNet)||/\bgross profit\b(?! margin)/i.test(q))amounts.push(base);
  if(margin)amounts.push("Gross margin is "+denom(profit,p)+".");
  if(markup)amounts.push("Markup on cost is "+denom(profit,c)+".");
  if(operating)amounts.push("Operating income also needs operating expenses.");
  if(isNet)amounts.push("Net profit requires the other expenses and any other income.");
  const rows=operating||isNet?(markup||margin?[pricing,income]:[income]):[pricing];
  return result(amounts.join(" ")+" "+(rows.length===2?"[1][2]":"[1]"),rows);
 }
 if(!rate || !(rate.n>=0) || price || (!cost && !(grossMargin.test(q)&&mark.test(q))))return null;
 const fraction=rate.n/100;
 if(!rate.markup&&fraction>=1)
  return result("With a positive cost, a gross margin of 100% or more has no finite positive selling price [1].");
 if(cost){
  if(report||cost.value<=0||!new RegExp(priceLabel+"|\\b(?:charge|price|sell for)\\b","i").test(q))return null;
  const value=rate.markup?cost.value*(1+fraction):cost.value/(1-fraction);
  const cents=/\b(?:nearest|whole) cents?\b|\b(?:price|charge|round\w*)[^.!?]{0,28}\bin cents\b/i.test(q);
  if(cents && (/\b(?:round up|round down)\b/i.test(q) && !/\b(?:at least|minimum|lowest|smallest)\b/i.test(q) || ["JPY","VND","KRW","yen/yuan"].includes(cost.unit)))return null;
  const minimum=/\b(?:at least|minimum|lowest|smallest)\b/i.test(q);
  const scaled=value*100;
  const tolerance=8*Number.EPSILON*Math.max(1,Math.abs(scaled));
  const resultPrice=cents ? (minimum?Math.ceil(scaled-tolerance):Math.round(scaled+tolerance))/100 : value;
  const rounding=cents?(minimum?" The price is rounded up to a whole cent.":" The price is rounded to the nearest cent."):"";
  return result("The selling price is "+formatMoney(resultPrice,cost.unit)+"."+rounding+" "+(rate.markup?"Price = cost × (1 + markup)":"Price = cost ÷ (1 − gross margin)")+" [1].");
 }
 const converted=rate.markup?fraction/(1+fraction):fraction/(1-fraction);
 return result("A "+show(rate.n)+"% "+(rate.markup?"markup on cost":"gross margin")+" corresponds to a "+show(converted*100)+"% "+(rate.markup?"gross margin":"markup on cost")+". Margin divides gross profit by sales, and markup divides it by cost [1].");
}

// A cost still to be incurred belongs in the NRV calculation, not in today's cost.
const combinedSaleCost="(?:(?:remaining |expected |estimated |total )?(?:completion and selling|finishing and selling|completion and sale) costs?|costs? (?:to (?:finish|complete) and (?:to )?sell|of completion and sale))";
const remainingWork="(?:(?:estimated |remaining |expected )?(?:completion|finishing) costs?|costs? (?:to (?:finish|complete)|of completion))";
const saleExpense="(?:(?:estimated |remaining |expected )?(?:selling costs?|costs? (?:to sell|of selling|necessary to sell)))";
const clearAmounts=(s,amounts)=>{
 for(const a of amounts.filter(Boolean).sort((l,r)=>r.start-l.start))s=s.slice(0,a.start)+" ".repeat(a.end-a.start)+s.slice(a.end);
 return s;
};
export function inventoryAmount(question,items){
 const q=String(question||"").trim().replace(/\bIAS\s+2\b/gi,"IAS Two");
 if(q.length>470 || !/\b(?:IAS Two|IFRS|net reali[sz]able value|NRV)\b/i.test(q) || !/\d/.test(q) ||
    /\b(?:GAAP|US rules|commodity brokers?|joint products?|revers\w*|recovery|liquidation|tax|lease|gross margin|discount rate|counting|per unit and total|salvage|rewrite|translate|my notes|exchange rate)\b/i.test(q))return null;
 const note=items.find(row=>row.group==="study:inventory-ias2"&&row.details?.kind==="study note");
 if(!note)return null;
 const result=answer=>({rows:[note],answer});
 const combined=extract(q,combinedSaleCost,"(?:(?:in |of )?(?:completion and selling|finishing and selling) costs?|to (?:complete|finish) and (?:to )?sell)");
 const costs=combined?[combined]:[
  extract(q,remainingWork,"(?:(?:of |in )?(?:completion|finishing) costs?|to finish|to complete)"),
  extract(q,saleExpense,"(?:(?:of |in )?selling costs?|to sell|in order to sell)")
 ].filter(Boolean);
 const fixed=clearAmounts(q,costs);
 const book=extract(fixed,"(?:original cost|historical cost|purchase cost|inventory cost|cost price|had cost|costs?|bought (?:it )?for|purchased (?:it )?for)","(?:(?:original|purchase|historical) cost)");
 const sale=extract(fixed,"(?:(?:expected |estimated )?(?:selling price|sale price)|sell (?:it |the item )?(?:for|at)|expect(?:s)? to receive)","(?:(?:expected |estimated )?(?:selling price|sale price))");
 const stated=extract(fixed,"(?:net reali[sz]able value|NRV)","(?:net reali[sz]able value|NRV)");
 const all=[book,sale,stated,...costs].filter(Boolean);
 if(!all.length || all.length!==(q.match(new RegExp(numeral,"g"))||[]).length || all.some(a=>a.value<0))return null;
 const units=new Set(all.map(a=>a.unit).filter(Boolean));
 if(units.size>1)return result("Use one currency for costs and the expected sale before comparing the two inventory values [1].");
 const unit=[...units][0]||"";
 const money=n=>formatMoney(n,unit);
 if(stated && (sale||costs.length))return null;
 if(!stated && !sale)return null;
 if(!stated && !costs.length && !/\b(?:no|zero|without any) (?:further |additional |remaining |completion or selling |selling or completion )*costs?\b/i.test(q))
  return result("Net realisable value uses the estimated selling price less any costs still needed to finish and sell the item. Give those costs, or say that they are zero [1].");
 const difference=costs.reduce((sum,a)=>sum+a.value,0);
 const nrv=stated?stated.value:sale.value-difference;
 const explanation=stated?"The stated net realisable value is "+money(nrv)+".":"Net realisable value is "+money(sale.value)+" − "+money(difference)+" = "+money(nrv)+".";
 if(!book || nrv<0)return result(explanation+(nrv<0?" The expected remaining costs exceed the selling price. A full accounting assessment would need the facts about any further obligations.":/\b(?:carry|carrying|write[- ]?down)\b/i.test(q)?" Give the inventory’s existing cost to determine the carrying amount.":"")+" [1]");
 const carrying=Math.min(book.value,nrv),writeDown=book.value-carrying;
 const applied=writeDown>0?"This gives a write-down of "+money(writeDown)+".":"There is no write-down.";
 return result("Carry the inventory at "+money(carrying)+", the lower of cost ("+money(book.value)+") and net realisable value ("+money(nrv)+"). "+(stated?"":explanation+" ")+applied+" [1]");
}
