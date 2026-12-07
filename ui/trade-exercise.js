// Two producers, two interchangeable goods and a constant production rate.
// Keep rates as integer ratios so a rounding tie cannot change the conclusion.
const names = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen","twenty"];
const amount = "(?:\\d{1,7}(?:\\.\\d{1,6})?|"+names.join("|")+")";
const producer = "([\\p{L}][\\p{L}’' -]{0,39}?)";
const noun = "(?:[\\p{L}][\\p{L}’-]{0,20})(?: (?!and\\b|or\\b|while\\b|whereas\\b|per\\b|in\\b|each\\b|a\\b|the\\b|at\\b|who\\b|what\\b|which\\b|country\\b)[\\p{L}][\\p{L}’-]{0,20})?";
const timeRate = "("+amount+")\\s*(hours?|hrs?|minutes?|mins?)\\s+(?:per|for (?:each|one)|to (?:make|produce) (?:a|an|one))\\s+(?:unit of )?("+noun+")";
const timed = new RegExp("^"+producer+"\\s+(?:needs?|takes?|requires?|uses?)\\s+"+timeRate+"\\s*(?:,?\\s+and|,)\\s+"+timeRate+"(?=[\\s.,;?!]|$)","iu");
const outputRate = "("+amount+")\\s+(?:units of )?("+noun+")";
const capacity = new RegExp("^"+producer+"\\s+can\\s+(?:produce|make|grow)\\s+"+outputRate+"\\s+or\\s+"+outputRate+"\\s+(?:per|each|in (?:one|an?|a))\\s+(hour|day|week)\\b","iu");
const scale = 1000000n;
function units(text) {
  const word=names.indexOf(text.toLowerCase());
  if (word!==-1) return BigInt(word)*scale;
  const [integer,fraction=""]=text.split(".");
  return BigInt(integer)*scale+BigInt(fraction.padEnd(6,"0"));
}
function singular(name) {
  let s=name.toLowerCase();
  if (/ies$/u.test(s)) return s.slice(0,-3)+"y";
  if (/(?:boxes|buses|dishes|watches|peaches)$/u.test(s)) return s.slice(0,-2);
  return /[^s]s$/u.test(s) && !/(?:us|is)$/u.test(s) ? s.slice(0,-1) : s;
}
function readProducer(text) {
  const t=timed.exec(text), c=t ? null : capacity.exec(text);
  if (!t && !c) return null;
  const m=t || c, names=t?[m[4],m[7]]:[m[3],m[5]];
  const goods=names.map(singular);
  if(goods[0]===goods[1]) return null;
  let amounts,period;
  if(t) {
    amounts=[[m[2],m[3]],[m[5],m[6]]].map(([value,time])=>units(value)*(/^h/i.test(time)?60n:1n));
    period="minutes per unit";
  }else{
    amounts=[units(m[2]),units(m[4])];period=c[6].toLowerCase();
  }
  if(amounts.includes(0n))return null;
  const name=m[1].trim();
  if(name.split(/\\s/u).length>5 || /\\b(?:if|unless|but|except|while|after|before|and|needs?|can|requires?|labor|labour|double|halve|increase|decrease)\\b/i.test(name))return null;
  return {name,goods,amounts,period,timed:!!t,rest:text.slice(m[0].length)};
}
const materials=new Set(["rice","wheat","coffee","tea","oil","steel","silk","cloth","corn","wood","water","sugar","fuel","cheese","butter","paper","gold","silver","coal","fish"]);
function plural(good) {
  if(materials.has(good)) return good;
  if(/[^aeiou]y$/u.test(good)) return good.slice(0,-1)+"ies";
  if(/(?:s|x|z|ch|sh)$/u.test(good)) return good+"es";
  return good+"s";
}
function one(good) { return materials.has(good) ? "one unit of "+good : "one "+good; }
function quantity(n,d,good) {
  return ratio(n,d)+(materials.has(good)?" units of "+good:" "+(n<=d?good:plural(good)));
}
const numberFormat = new Intl.NumberFormat("en-US",{maximumSignificantDigits:6});
function ratio(a,b) {
  if (a%b===0n) return (a/b).toString();
  let x=a,y=b;
  while(y){const r=x%y;x=y;y=r;}
  const numerator=a/x,denominator=b/x;
  if (denominator<=100n) return numerator+"/"+denominator;
  return numerator+"/"+denominator+" (about "+numberFormat.format(Number(a)/Number(b))+")";
}
const relation=(a,b)=>a<b?-1:a>b?1:0;
const extraFormat=/[?.!,;\s]+(?:use|show|explain (?:using|with))(?: the| both| their)? opportunity costs?(?: to explain)?[?.!\s]*$/iu;
const simpleTail=/[?.!,;\s]+(?:explain (?:briefly|why)|show your work|keep it (?:short|brief)|please)[?.!\s]*$/iu;

function questionPart(rest, goods) {
  let request=rest.trim().replace(extraFormat,"").replace(simpleTail,"").replace(/[?.!\s]+$/u,"").trim();
  const all=request.match(/^(?:who|which (?:country|producer|firm|worker)) (?:should specialize in (?:what|which good)|has (?:a |an? )?(comparative|absolute) advantage in (?:each|both) goods?)$/iu);
  if (all) return {kind:all[1]?.toLowerCase() || "comparative",focus:[0,1]};
  let m=request.match(/^(?:who|which (?:country|producer|firm|worker)) (?:has|holds) (?:an? |the )?(comparative|absolute) advantage (?:in|at) (?:producing |making |growing )?(.+)$/iu);
  if (m) {
    const target=goods.indexOf(singular(m[2].trim()));
    return target===-1?null:{kind:m[1].toLowerCase(),focus:[target]};
  }
  m=request.match(/^(?:what (?:range of |are (?:the )?|is (?:the )?)|give (?:the )?)(?:mutually beneficial |beneficial )?(?:terms of trade|trading ratios?)(?: (?:would (?:benefit|help) both(?: countries| producers)?|benefit both(?: countries| producers)?))? (?:in|measured in|expressed in) (.+?) per (?:one |unit of )?(.+)$/iu);
  if (m) {
    const a=goods.indexOf(singular(m[2])), b=goods.indexOf(singular(m[1]));
    return a!==-1 && b===1-a?{kind:"terms",focus:[a]}:null;
  }
  return null;
}
export function tradeExercise(question) {
  if (typeof question!=="string" || question.length>720 || !/advantage|speciali[sz]e|terms of trade|trading ratio/i.test(question)) return null;
  const text=question.trim().replace(/^(?:suppose|assume)(?: that)?\\s+/iu,"").replace(/\bU\.S\.(?:A\.)?(?=\s)/gu,"US").replace(/\s+/gu," ");
  const first=readProducer(text);
  if (!first) return null;
  const separator=first.rest.match(/^(?:[.,;]\s*(?:(?:while|whereas|and)\s+)?|\s+(?:while|whereas|and)\s+)/iu);
  if (!separator) return null;
  const second=readProducer(first.rest.slice(separator[0].length));
  if (!second || first.name.toLowerCase()===second.name.toLowerCase() || first.timed!==second.timed) return null;
  if (!second.goods.every(g=>first.goods.includes(g))) return null;
  const separator2=second.rest.match(/^[.?!;,]\s*/u);
  if (!separator2) return null;
  const request=questionPart(second.rest.slice(separator2[0].length),first.goods);
  if (!request || request.kind==="absolute" && first.period!==second.period) return null;
  const rows=[first,second],lines=[];
  for (const k of request.focus) {
    const good=first.goods[k], other=first.goods[1-k];
    const rates=rows.map(p=>{
      const i=p.goods.indexOf(good), own=p.amounts[i], alt=p.amounts[1-i];
      return {own,n:p.timed?own:alt,d:p.timed?alt:own};
    });
    const [a,b]=rates;
    if (request.kind==="absolute") {
      const r=relation(a.own,b.own)*(first.timed?1:-1);
      const better=r<0?first.name:second.name;
      const headline=(r===0?"Neither has an absolute advantage":better+" has the absolute advantage")+" in producing "+plural(good)+".";
      const verb=first.timed?" needs ":" can produce ";
      const unit=first.timed?" minutes for "+one(good):" "+plural(good)+" per "+first.period;
      lines.push(headline+" "+first.name+verb+ratio(a.own,scale)+unit+". "+second.name+verb+ratio(b.own,scale)+unit+".");
      continue;
    }
    const r=relation(a.n*b.d,b.n*a.d), cheap=r<0?first:second;
    const unit=(materials.has(other)?"units of "+other:plural(other))+" per "+(materials.has(good)?"unit of ":"")+good;
    if(request.kind==="terms"){
      if(r===0){lines.push("Both producers give up "+quantity(a.n,a.d,other)+" for "+one(good)+". There is no trading ratio strictly between their opportunity costs.");continue;}
      const [low,high]=r<0?[a,b]:[b,a];
      lines.push("Both can gain at a price strictly between "+ratio(low.n,low.d)+" and "+ratio(high.n,high.d)+" "+unit+". "+cheap.name+" exports "+plural(good)+". At either endpoint, one producer is indifferent. This assumes constant rates and no trade costs.");
    }else{
      const headline=r===0?"Neither has a comparative advantage":cheap.name+" has the comparative advantage";
      lines.push(headline+" in producing "+plural(good)+". To make "+one(good)+", "+first.name+" gives up "+quantity(a.n,a.d,other)+" and "+second.name+" gives up "+quantity(b.n,b.d,other)+".");
    }
  }
  return {answer:lines.join("\n\n")};
}
