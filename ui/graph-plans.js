import {ungroupNumbers} from "./grouped-number.js";
// All numbers in calculated graphs come from the question or from an explicitly labelled teaching example.
const num = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)`;
const compact = n => Number(n.toPrecision(6)).toString();
const series = (name,points) => ({name,points});
const point = (name,x,y) => ({name,x,y});
function graph(title,summary,xLabel,yLabel,series,marks,takeaway,scale="numeric") {
  return {layout:"graph",title,summary,xLabel,yLabel,series,marks,takeaway,scale};
}
function normalize(q) {
  return q.replace(/[−–]/g,"-").replace(/×/g,"*").replace(/²/g,"^2").replace(/³/g,"^3").replace(/[ₛ]/g,"s").replace(/[ᵈ]/g,"d");
}
// Read polynomial sums of signed monomials only. A partial parse must never become a different graph.
function polynomial(raw,variable,maxDegree) {
  const source=raw.replace(/\s+/g,"").toLowerCase();
  const tokens=source.match(/[+-]?[^+-]+/g);
  if(!tokens || tokens.join("")!==source || source.length>110)return null;
  const coefficients=new Array(maxDegree+1).fill(0);
  const term=new RegExp("^([+-]?)((?:\\d+(?:\\.\\d*)?|\\.\\d+)?)\\*?"+variable+"(?:\\^(\\d+))?$");
  for (const token of tokens) {
    const m=token.match(term);
    if(m){
      const degree=m[3]===undefined?1:Number(m[3]);
      if(degree>maxDegree)return null;
      coefficients[degree]+=(m[1]==="-"?-1:1)*(m[2]?Number(m[2]):1);
    } else if(new RegExp("^"+num+"$").test(token)) coefficients[0]+=Number(token);
    else return null;
  }
  return coefficients.every(n=>Number.isFinite(n)&&Math.abs(n)<1e12)?coefficients:null;
}
export function marketRules(query) {
  const q=ungroupNumbers(normalize(query));
  if(q===null)return null;
  const equations=[...q.replace(/\s+(?:and\s+)?(?=q\s*[_({]?\s*[ds]\s*[)}]?\s*=)/ig,", ").matchAll(/\bq\s*[_({]?\s*([ds])\s*[)}]?\s*=\s*([^,;\n]+)/ig)];
  if(!equations.length)return null;
  const rules={};
  for(const m of equations){
    const expr=m[2].split(/\s+(?:and|where|for|with|find|show|what|using|then|on|label|under|at|impose)\b|[?!.](?=\s|$)/i)[0].trim();
    const c=polynomial(expr,"p",1);
    if(!c || rules[m[1].toLowerCase()])return null;
    rules[m[1].toLowerCase()]=c;
  }
  const d=rules.d,s=rules.s;
  if(!d||!s||d[1]>=0||s[1]<=0)return null;
  const p=(d[0]-s[0])/(s[1]-d[1]), qty=d[0]+d[1]*p;
  if(!Number.isFinite(p)||p<=0||qty<=0)return null;
  return {d,s,p,qty};
}
const tradeScope=/\b(?:world|international|foreign|global)\s+(?:market\s+)?price|\b(?:small |large )?open economy|\b(?:imports?|exports?|tariffs?|quotas?|free trade|price.taker)\b|\bp_?w\b/i;
export const tradeQuestion=q=>tradeScope.test(q);
function statedValue(q,pattern) {
  const amount = String.raw`[+-]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)`;
  const results=[...q.matchAll(new RegExp(pattern+"\\s*(?:(?:is|of exactly|of|at|equals|equal to|set at)\\s+|[:=]\\s*)?[$€£]?\\s*("+amount+")(?![\\d.,]\\d|[\\w%/])", "gi"))];
  for(const match of results){
    const rest=q.slice(match.index+match[0].length);
    if(/^\s*(?:[+*×÷^/%]|[-−]\s*\d|(?:or|to|and|plus|minus|times)\s*[$€£]?\s*\d|(?:thousand|million|billion|hundred|percent)\b)/i.test(rest))return null;
  }
  const vals=[...new Set(results.map(row=>Number(row.at(-1).replaceAll(",",""))))];
  return vals.length===1 && Number.isFinite(vals[0]) && vals[0]>=0 ? vals[0] : null;
}
export function openMarket(q) {
  if(!tradeScope.test(q))return null;
  const market=marketRules(q);
  if(!market)return {issue:"Supply both domestic equations in the form Qd = a − bP and Qs = c + dP so I can calculate this graph."};
  const {d,s,p,qty}=market;
  const price=statedValue(q,"(?:\\b(?:world|international|foreign|global) (?:market )?price|\\bP_?w\\b)");
  const ask=message=>({issue:message});
  if(/\b(?:large.country|large open|market power|world price (?:changes|rises|falls)|endogenous|subsid(?:y|ies|ized|ised)|welfare|deadweight|surplus|elasticity|revenue|rent[s]?|terms of trade|(?:export|domestic|sales|excise|production|consumption) tax|export (?:tariff|quota)|price (?:floor|ceiling|cap)|embargo)\b/i.test(q))
    return ask("These trade conditions require a separate calculation. I can graph the fixed world price and quantities for free trade, a per-unit import tariff, or an import quota.");
  if(/\b(?:tax(?:es)?|subsidies)\b/i.test(q))return ask("Specify the trade restriction and how it changes the price. A domestic tax and an import tariff have different effects.");
  if(price===null)return ask("What fixed world price should I use? With only domestic demand and supply I can calculate the closed-market intersection, but import and export quantities depend on the world price.");
  const tariff=/\btariffs?\b/i.test(q),quota=/\bquotas?\b/i.test(q);
  if((tariff && quota)||(/\bfrom\s+[$€£]?\s*\d+\s+to\s+[$€£]?\s*\d+|\b(?:before and after the world price|two world prices|instead of|percent|ad valorem)\b|%/i.test(q)))
    return ask("This graph needs one world price and, if applicable, one import restriction with its unit. The comparison in your question needs more than one calculation.");
  const qd=v=>Math.max(0,d[0]+d[1]*v),qs=v=>Math.max(0,s[0]+s[1]*v);
  let domestic=price,policy="";
  if(tariff||quota){
    const term=tariff?"tariff":"quota";
    const level=statedValue(q,"\\b"+term+"\\b");
    if(level===null)return ask("Give the "+(tariff?"import tariff as an amount per unit":"import quota as a number of units")+".");
    if(price<p){
      if(tariff)domestic=Math.min(p,price+level);
      else if(level<qd(price)-qs(price)){
        let lo=price,hi=p;
        for(let i=0;i<64;i++){const mid=(lo+hi)/2;if(qd(mid)-qs(mid)>level)lo=mid;else hi=mid;}
        domestic=(lo+hi)/2;
      }
    }
    policy=(tariff?"Import tariff: ":"Import quota: ")+compact(level)+(tariff?" per unit. ":" units. ");
  }
  const demand=qd(domestic),supply=qs(domestic),gap=demand-supply;
  const text=Math.abs(gap)<=1e-9*Math.max(1,demand,supply)?"Imports and exports are both 0.":gap>0?"Imports = "+compact(demand)+" − "+compact(supply)+" = "+compact(gap)+" units.":"Exports = "+compact(supply)+" − "+compact(demand)+" = "+compact(-gap)+" units.";
  const hi=Math.max(price,domestic,p)*1.25+1;
  const hiD=Math.min(hi,-d[0]/d[1]);
  const loS=Math.max(0,-s[0]/s[1]);
  const right=Math.max(1,d[0],qs(hi),qty,demand,supply);
  const curves=[series("Domestic demand",[[qd(hiD),hiD],[qd(0),0]]),series("Domestic supply",[[qs(loS),loS],[qs(hi),hi]]),series("World price",[[0,price],[right,price]])];
  if(Math.abs(domestic-price)>1e-9)curves.push(series("Domestic price",[[0,domestic],[right,domestic]]));
  const visual=graph("Trade at the world price","Small, price-taking economy. Quantities follow the two domestic equations.","Domestic quantity","Price",curves,[point("Domestic demand",demand,domestic),point("Domestic supply",supply,domestic)],
    policy+"World price = "+compact(price)+". Domestic price = "+compact(domestic)+". Domestic consumption = "+compact(demand)+" units. Domestic production = "+compact(supply)+" units. "+text);
  return {visual};
}

function parseMarket(q) {
  q=ungroupNumbers(q);
  if(q===null)return null;
  if(tradeQuestion(q))return openMarket(q)?.visual || null;
  const market=marketRules(q);
  if(!market)return null;
  const {d,s,p,qty}=market;
  if(/\b(?:tariff|subsidy|shift|change the equations|increase in supply|increase in demand|decrease in demand|decrease in supply|elasticity|welfare|consumer surplus|producer surplus|deadweight)\b/i.test(q))return null;
  const reverseLimit=q.match(new RegExp("\\$?("+num+")\\s+price\\s+(floor|ceiling|cap)\\b","i"));
  const limit=q.match(new RegExp("(?:price\\s+)?(floor|ceiling|cap)\\s*(?:is\\s+|of\\s+|at\\s+|=\\s*)?\\$?("+num+")","i"))||
    (reverseLimit?[null,reverseLimit[2],reverseLimit[1]]:null);
  const tax=q.match(new RegExp("(?:per[- ]unit |excise |unit )?tax\\s*(?:of\\s+|at\\s+|=\\s*)\\$?("+num+")","i"))||
    q.match(new RegExp("\\$?("+num+")\\s+(?:per[- ]unit |excise |unit )?tax\\b","i"));
  if((limit && tax)||(/\b(?:floor|ceiling|cap)\b/i.test(q) && !limit)||(/\btax\b/i.test(q) && !tax))return null;
  let level=limit?Number(limit[2]):0;
  const levy=tax?Number(tax[1]):0;
  const policies=[...q.matchAll(/\b(?:price\s+)?(?:floor|ceiling|cap)\b/gi)];
  if(policies.length>1 || /\b(?:additional|plus|and)\s+(?:(?:a|an|the|separate)\s+)*(?:[$£€]\s*)?\d*\s*(?:fees?|surcharge|tax)\b/i.test(q))return null;
  if(limit && /%|\bpercent(?:age)?\b/i.test(q)){
    const relative=/\b(?:floor|ceiling|cap)\s*(?:is\s+|of\s+|at\s+|=\s*)?([0-9]+(?:\.[0-9]+)?)\s*(?:%|percent)\s*(above|higher than|below|lower than|of)\s+(?:the\s+)?(?:market\s+)?equilibrium(?:\s+price)?\b/i.exec(q);
    if(!relative || Number(relative[1])!==level)return null;
    const direction=relative[2].toLowerCase(),pct=level/100;
    level=p*(direction==="of"?pct:/above|higher/.test(direction)?1+pct:1-pct);
  }
  if(level<0||levy<0||!Number.isFinite(level+levy))return null;
  const hi=Math.max(1.65*p,level*1.15,p+levy*1.2);
  const plotRule=(c,name)=>{
    const lowP=Math.max(0,c[1]>0?-c[0]/c[1]:0), highP=c[1]<0?Math.min(hi,-c[0]/c[1]):hi;
    return series(name,[lowP,highP].map(price=>[Math.max(0,c[0]+c[1]*price),price]).sort((a,b)=>a[0]-b[0]));
  };
  const curves=[plotRule(d,"Demand"),plotRule(s,"Supply")],base=point("E",qty,p);
  if(limit){
    const floor=limit[1].toLowerCase()==="floor",binds=floor?level>p:level<p;
    const buyers=Math.max(0,d[0]+d[1]*level),sellers=Math.max(0,s[0]+s[1]*level);
    const ceiling=floor?"floor":"ceiling",title=(binds?"Binding ":"Nonbinding ")+"price "+ceiling;
    const right=Math.max(qty,buyers,sellers,...curves.flatMap(s=>s.points.map(p=>p[0])));
    curves.push(series("Price "+ceiling,[[0,level],[right,level]]));
    const marks=binds?[base,point("Qd",buyers,level),point("Qs",sellers,level)]:[base];
    const result="At P = "+compact(level)+", quantity demanded is "+compact(buyers)+" and quantity supplied is "+compact(sellers)+". The "+(floor?"surplus":"shortage")+" is "+compact(Math.abs(buyers-sellers))+" units.";
    return graph(title,"Calculated from your equations and the legal price limit.","Quantity (Q)","Price (P)",curves,marks,
      binds?result:"This price limit permits the market equilibrium. Quantity traded stays at "+compact(qty)+" and price stays at "+compact(p)+".");
  }
  if(tax){
    const buyer=(d[0]-s[0]+s[1]*levy)/(s[1]-d[1]),seller=buyer-levy,traded=d[0]+d[1]*buyer;
    if(levy===0||seller<0||traded<=0||/\b(?:buyers remit|collected from buyers|ad valorem|percent)\b|%/i.test(q))return null;
    curves.push(plotRule([s[0]-s[1]*levy,s[1]],"Supply with tax"));
    return graph("A per-unit tax","Calculated from the two market equations and the tax per unit.","Quantity (Q)","Price (P)",curves,
      [base,point("Buyer price",traded,buyer),point("Seller price",traded,seller)],
      "Buyers pay "+compact(buyer)+" and sellers keep "+compact(seller)+" per unit. The difference is the "+compact(levy)+" tax. Quantity traded falls from "+compact(qty)+" to "+compact(traded)+".");
  }
  if(/\b(?:surplus|shortage|increase|decrease|shifts?)\b/i.test(q))return null;
  return graph("Market equilibrium","Calculated from your two equations.","Quantity (Q)","Price (P)",
    [plotRule(d,"Demand"),plotRule(s,"Supply")],[point("E",qty,p)],
    "At P = "+compact(p)+", buyers demand "+compact(qty)+" units and sellers supply "+compact(qty)+" units. Their intersection is Q = "+compact(qty)+", P = "+compact(p)+".");
}
// With a linear argument we can locate a logarithm’s boundary, a square
// root's endpoint, or a reciprocal's pole before drawing either branch.
function elementaryRule(expression, question) {
  const compact=expression.toLowerCase().replace(/\s+/g,"").replace(/√/g,"sqrt");
  const unary=new RegExp("^([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)?)\\*?(sqrt|ln|log10|exp|abs|sin|cos)\\(([^()]+)\\)([+-](?:\\d+(?:\\.\\d*)?|\\.\\d+))?$").exec(compact);
  const reciprocal=new RegExp("^("+num+")/(?:\\(([^()]+)\\)|(x))([+-](?:\\d+(?:\\.\\d*)?|\\.\\d+))?$").exec(compact);
  if(!unary && !reciprocal)return null;
  const kind=unary?unary[2]:"reciprocal";
  const coef=unary?(unary[1]==="-"?-1:!unary[1]||unary[1]==="+"?1:Number(unary[1])):Number(reciprocal[1]);
  const inner=unary?unary[3]:reciprocal[2]||reciprocal[3];
  const line=polynomial(inner,"x",1);
  if(!line || !line[1] || !Number.isFinite(coef))return null;
  const offset=Number((unary?unary[4]:reciprocal[4])||0);
  const angular=kind==="sin"||kind==="cos", degrees=angular&&/\bdegrees?\b|°/i.test(question);
  const fn={sqrt:Math.sqrt,ln:Math.log,log10:Math.log10,exp:Math.exp,abs:Math.abs,sin:Math.sin,cos:Math.cos,reciprocal:z=>1/z}[kind];
  const factor=degrees?Math.PI/180:1;
  return {kind,root:-line[0]/line[1],slope:line[1],angular,degrees,cycles:width=>Math.abs(width*line[1]*factor)/(2*Math.PI),
    atRoot:offset+coef*fn(0),at:x=>offset+coef*fn((line[0]+line[1]*x)*factor)};
}
function elementaryPlot(entry,lo,hi,question) {
  const rule=elementaryRule(entry.expression,question);
  if(!rule)return null;
  const why=message=>({layout:"clarify",title:entry.name,summary:"",takeaway:message,series:[],marks:[]});
  const cycles=rule.angular?rule.cycles(hi-lo):0;
  if(cycles>16)return why("This interval has more than 16 full oscillations. Choose a shorter interval so the plotted curve shows each cycle clearly.");
  const root=rule.root, cuts=[lo],segments=[];
  if(root>lo && root<hi && ["sqrt","ln","log10","reciprocal","abs"].includes(rule.kind))cuts.push(root);
  cuts.push(hi);
  if(rule.kind==="abs" && cuts.length===3){
    const values=cuts.map(x=>[x,rule.at(x)]);
    if(values.every(pair=>Number.isFinite(pair[1])&&Math.abs(pair[1])<=1e12))segments.push(series(entry.name,values));
  }else {
    for(let i=1;i<cuts.length;i++){
      const a=cuts[i-1],b=cuts[i],mid=(a+b)/2;
      if(!Number.isFinite(rule.at(mid)))continue;
      const steps=Math.min(240,Math.max(48,Math.ceil(cycles*14)));
      const points=[];
      for(let k=0;k<=steps;k++){
        const x=k===0?a:k===steps?b:a+(b-a)*k/steps;
        if(x===root && ["ln","log10","reciprocal"].includes(rule.kind))continue;
        const y=rule.kind==="sqrt"&&x===root?rule.atRoot:rule.at(x);
        if(!Number.isFinite(y)||Math.abs(y)>1e12){
          if(points.length)return why("The curve exceeds the available numeric plotting range. Choose a narrower interval.");
          continue;
        }
        points.push([x,y]);
      }
      if(points.length>=2)segments.push(series(entry.name+(rule.kind==="reciprocal"&&cuts.length>2?(i===1?" · left branch":" · right branch"):""),points));
    }
  }
  if(!segments.length)return why("This interval has no drawable stretch of real values for that function. Choose an interval in its real domain.");
  const excluded=(root>=lo && root<=hi && ["ln","log10","reciprocal"].includes(rule.kind));
  let comment="";
  if(rule.angular)comment="Angles use "+(rule.degrees?"degrees.":"radians.");
  else if(excluded)comment="The function is undefined at x = "+compact(root)+".";
  else if(rule.kind==="sqrt")comment="The square root is drawn where its argument is zero or positive.";
  const bounds="Requested interval: "+compact(lo)+" ≤ x ≤ "+compact(hi)+".";
  return graph(entry.name,bounds,"x","y",segments,[],comment||"Each point is calculated from the supplied equation.");
}

// Disambiguate interval separators before normalizing thousands in a function.
function functionNumbers(question) {
  if (!/\d\s*,\s*\d/.test(question)) return question;
  let invalid = false;
  const endpoint = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
  function interval(contents) {
    const candidates = [];
    for (const comma of contents.matchAll(/,/g)) {
      const a = ungroupNumbers(contents.slice(0, comma.index).trim());
      const b = ungroupNumbers(contents.slice(comma.index + 1).trim());
      if (a !== null && b !== null && endpoint.test(a) && endpoint.test(b)) candidates.push([a, b]);
    }
    if (candidates.length === 1) return candidates[0].join(" to ");
    invalid = true;
    return contents;
  }
  // Brackets or parentheses after a domain marker explicitly contain two bounds.
  const bracketed = question.replace(/((?:\b(?:from|on|over|between|for)|\bx\s*(?:=|∈))\s*)[[(]([\d.,+\s-]+)[\])]/gi,
    (all, prefix, contents) => contents.includes(",") ? prefix + interval(contents) : all);
  // Support the original unbracketed comma-range syntax when there is
  // no following "to"/"through"/"and" specifying a second endpoint.
  const ranges = bracketed.replace(/(\b(?:from|on|over|between|for)\s+(?:x\s*=\s*)?|\bx\s*(?:=|∈)\s*)([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s*,\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+))*)/gi,
    (all, prefix, contents, index, input) => {
      if (!contents.includes(",") || /^\s*(?:to|through|and)\b/i.test(input.slice(index + all.length))) return all;
      return prefix + interval(contents);
    });
  const normalized = ungroupNumbers(ranges);
  return invalid || normalized === null || /\d\s*,\s*\d/.test(normalized) ? null : normalized;
}

function parseFunction(q) {
  q=functionNumbers(q);
  if(q===null)return null;
  const assignments=[...q.matchAll(/\b(y|f\(x\)|g\(x\))\s*=\s*/ig)];
  if(!assignments.length||assignments.length>4)return null;
  const entries=assignments.map((m,i)=>{
    const end=assignments[i+1]?.index??q.length;
    const expr=q.slice(m.index+m[0].length,end).split(/[,;\n]|\s+(?:from|for|over|on|with|where|between|and|using|please|find|label)\b|[?!.](?=\s|$)/i)[0].trim();
    return {name:m[1]+" = "+expr,expression:expr,coefficients:polynomial(expr,"x",6)};
  });
  const bounds=q.match(new RegExp("(?:from|between|over|for|on)\\s*(?:x\\s*(?:=|from)\\s*)?[[(]?\\s*("+num+")\\s*(?:to|through|and|,|\\.\\.)\\s*(?:x\\s*=\\s*)?("+num+")","i"))
    ||q.match(new RegExp("x\\s*(?:=|∈)\\s*\\[?\\s*("+num+")\\s*(?:to|,|\\.\\.)\\s*("+num+")","i"));
  if(!bounds && /\b(?:from|between|over the interval|domain)|[≤≥<>]|x\s*∈/i.test(q))return null;
  const lo=bounds?Number(bounds[1]):-5,hi=bounds?Number(bounds[2]):5;
  if(!(hi>lo)||Math.max(Math.abs(lo),Math.abs(hi))>1e9)return null;
  if(entries.some(s=>!s.coefficients))return entries.length===1?elementaryPlot(entries[0],lo,hi,q):null;
  const evaluate=(s,x)=>s.coefficients.reduceRight((a,b)=>a*x+b,0);
  const lines=entries.map(s=>series(s.name,Array.from({length:81},(_,i)=>{const x=lo+(hi-lo)*i/80;return [x,evaluate(s,x)];})));
  if(lines.some(s=>s.points.some(p=>!Number.isFinite(p[1])||Math.abs(p[1])>1e12)))return null;
  const marks=[];
  if(entries.length===2){
    const diff=entries[0].coefficients.map((c,i)=>c-entries[1].coefficients[i]);
    if(diff.slice(3).every(c=>c===0)){
      const [c,b,a]=diff,discriminant=b*b-4*a*c;
      const roots=a===0?(b===0?[]:[-c/b]):discriminant<0?[]:discriminant===0?[-b/(2*a)]:[(-b-Math.sqrt(discriminant))/(2*a),(-b+Math.sqrt(discriminant))/(2*a)];
      for(const x of roots.sort((a,b)=>a-b))if(x>=lo&&x<=hi)marks.push(point("I"+(marks.length+1),x,evaluate(entries[0],x)));
    }
  }
  let takeaway;
  const identical=entries.length===2 && entries[0].coefficients.every((c,i)=>c===entries[1].coefficients[i]);
  if(identical)takeaway="The equations give the same y value for every x in this interval. Their curves coincide throughout.";
  else if(marks.length)takeaway="The curves meet at "+marks.map(m=>"("+compact(m.x)+", "+compact(m.y)+")").join(" and ")+".";
  else if(entries.length===1)takeaway="At x = "+compact(lo)+", y = "+compact(lines[0].points[0][1])+". At x = "+compact(hi)+", y = "+compact(lines[0].points.at(-1)[1])+".";
  else takeaway="At a shared x value, the higher curve has the larger y value.";
  return graph(entries.length===1?entries[0].name:"Your equations", "Calculated from your "+(entries.length===1?"equation":"equations")+" over "+compact(lo)+" ≤ x ≤ "+compact(hi)+".","x","y",lines,marks,takeaway);
}
function teachingMarket(q) {
  if(/\b(?:supply and demand|demand and supply)\s+(?:curves?\s+)?(?:both\s+)?(?:increase|decrease|shift|rise|fall|move)|\b(?:increase|decrease|shift)\w*\s+in\s+(?:both\s+)?(?:supply and demand|demand and supply)/i.test(q))return null;
  if(/\d|[₀-₉]|\b(?:elastic|tariff|tax|subsid|welfare|consumer surplus|producer surplus|exchange|foreign|foreign currency|aggregate|loanable|money supply|labor|labour|multiple|simultaneous|perfect competition|monopoly|monopolist|deadweight|my data|my notes|this table|attached)\b/i.test(q))return null;
  const demand=/\bdemand\b/i.test(q), supply=/\bsupply\b/i.test(q);
  const cap=/\b(?:price (?:cap|ceiling)|rent control)\b/i.test(q), floor=/\bprice floor\b/i.test(q);
  if((!demand&&!supply&&!cap&&!floor)||cap&&floor)return null;
  const categories=["Demand","Supply"];
  const shifts=[];
  const direction=String.raw`(?:shift(?:s|ed|ing)?\s+(?:to\s+the\s+)?(?:right(?:ward)?|left(?:ward)?)|increas(?:e|es|ed|ing)|decreas(?:e|es|ed|ing)|rises?|falls?|rising|falling|grows?|drops?|higher|lower|rightward|leftward)`;
  for(const key of categories){
    const subject=key.toLowerCase();
    const after=new RegExp(subject+"(?:\\s+curve)?\\s+(?:will\\s+|has\\s+|is\\s+)?("+direction+")","i").exec(q);
    const before=new RegExp("("+direction+")\\s+(?:in\\s+|for\\s+|of\\s+|the\\s+)*"+subject,"i").exec(q);
    const explicit=new RegExp("(right(?:ward)?|left(?:ward)?)\\s+shift\\s+(?:in|of)\\s+(?:the\\s+)?"+subject,"i").exec(q);
    const m=after||before||explicit;
    if(m)shifts.push([key,/decreas|fall|drop|left|lower/i.test(m[1])?-1:1]);
  }
  if(shifts.length>1 || (cap||floor)&&shifts.length)return null;
  if(!cap&&!floor&&!shifts.length && (/\bshift|\bchanges?|\bshock|\bif\b|\bwhen\b|\btariffs?\b|\btaxation\b|\bafter\b/i.test(q) || !(demand&&supply||demand&&/demand curve/i.test(q)||supply&&/supply curve/i.test(q))))return null;
  const d=x=>7-.5*x,s=x=>1+.5*x;
  const make=(label,y)=>series(label,[[0,y(0)],[10,y(10)]]);
  const base=[make("Demand",d),make("Supply",s)],eq=point("E₀",6,4);
  let title,take,marks=[eq];
  if(cap||floor){
    const non=/\bnon[- ]?binding|\b(?:ceiling|cap) above|\bfloor below/i.test(q);
    const p=(cap!==non)?3:5, dAt=2*(7-p),sAt=2*(p-1);
    title=(non?"Nonbinding ":"Binding ")+(cap?"price ceiling":"price floor");
    base.push(make(cap?"Price ceiling":"Price floor",()=>p));
    if(!non)marks.push(point("Qs",sAt,p),point("Qd",dAt,p));
    take=non?"The market can still trade at its original equilibrium. The legal limit does not change the market price.":cap?"At the ceiling, buyers want more than sellers supply. The horizontal distance from Qs to Qd is the shortage.":"At the floor, sellers offer more than buyers demand. The horizontal distance from Qd to Qs is the surplus.";
  } else if(shifts.length){
    const [key,dir]=shifts[0],isD=key==="Demand",sign=isD?dir:-dir;
    const func=isD?d:s;base[isD?0:1].name=key+" before";
    base.push(make(key+" after",x=>func(x)+sign));
    const quantity=6+dir,price=4+sign*.5;
    marks.push(point("E₁",quantity,price));
    title=key+(dir===1?" increases":" decreases");
    take="Follow E₀ to E₁. Equilibrium quantity "+(dir===1?"rises":"falls")+" and equilibrium price "+(sign===1?"rises":"falls")+", holding the other curve fixed.";
  } else {
    if(demand!==supply) {
      const key=demand?"Demand":"Supply";
      return graph(key+" curve","Illustrative curve with quantity on the horizontal axis.","Quantity","Price",[base[demand?0:1]],[],demand?"A lower price is associated with a larger quantity demanded, holding other conditions fixed.":"A higher price is associated with a larger quantity supplied, holding other conditions fixed.","illustrative");
    }
    title="Supply and demand";take="Where demand and supply intersect, the quantity buyers want equals the quantity sellers offer.";
  }
  return graph(title,"Illustrative market with other conditions held fixed.","Quantity","Price",base,marks,take,"illustrative");
}
function policyGraph(q) {
  if(/\d|based on|my notes|my data|large[- ]country|export tariff|optimal tariff|deadweight|quotas?|subsid|elasticit|welfare areas|indifference|income effect/i.test(q))return null;
  const tariff=/\b(?:import tariffs?|tariffs?)\b/i.test(q),tax=/\b(?:per[- ]unit|unit|specific|excise) tax\b/i.test(q);
  if(tariff||tax) {
    const base=[series("Demand",[[0,7],[10,2]]),series("Supply",[[0,1],[10,6]])];
    if(tariff){
      if(/\bdecreas|\babolish|\bremov|\bcut|\blift|supply chain|process|stages/i.test(q))return null;
      base.push(series("World price",[[0,2.5],[10,2.5]]),series("World price + tariff",[[0,3.5],[10,3.5]]));
      return graph("An import tariff","Illustrative small importing country. The world price is fixed and imports continue after the tariff.","Domestic quantity","Price",base,
        [point("S₀",3,2.5),point("D₀",9,2.5),point("S₁",5,3.5),point("D₁",7,3.5)],
        "The tariff raises the domestic price. Domestic sellers supply more and buyers demand less. Imports shrink from the gap S₀ to D₀ to the smaller gap S₁ to D₁.","illustrative");
    }
    if(/\bdecreas|\bremov|on (?:buyers|consumers)|collected from (?:buyers|consumers)/i.test(q))return null;
    base.push(series("Supply with tax",[[0,2],[10,7]]));
    return graph("A per-unit tax","Illustrative competitive market. Sellers remit the tax on each unit sold.","Quantity","Price",base,
      [point("E₀",6,4),point("Buyer price",5,4.5),point("Seller price",5,3.5)],"At the smaller quantity sold, buyers pay more and sellers receive less. The vertical gap between their prices equals the tax per unit.","illustrative");
  }
  if(/\b(?:production possibilit(?:y|ies) (?:frontier|curve)|PPF|PPC)\b/i.test(q) && !/\bshift|\btrade|\blinear|straight|decreasing|constant/i.test(q)) {
    const pts=Array.from({length:41},(_,i)=>{const t=i*Math.PI/80;return [10*Math.sin(t),8*Math.cos(t)];});
    return graph("Production possibilities","Illustrative frontier with two goods, fixed resources and increasing opportunity cost.","Good A","Good B",[series("Production frontier",pts)],[point("Efficient",6,6.4),point("Inside",4,3)],
      "On the frontier, getting more of good A costs units of good B. Inside the frontier, some productive capacity is unused.","illustrative");
  }
  return null;
}
function graphIssue(q) {
  if(/\b(?:logarithmic|semilog(?:arithmic)?|log[- ]log|log[- ]scale|log\s+(?:x[- ]?|y[- ]?)?axis|log(?:arithmic)?\s+scale)\b/i.test(q))
    return "This plotter uses linear axes. A logarithmic axis needs different tick spacing. You can ask for a plot of ln(x) or give coordinates already converted to logarithms.";
  if(/\bq\s*[_({]?\s*[ds]\s*[)}]?\s*=/i.test(q)){
    if(ungroupNumbers(q)===null || /\d(?:\s+,\s*|,\s+)\d|\d\.\d*\.\d|\d[eE][+-]?\d|\d\s*(?:thousand|million|billion|hundred)\b/i.test(q))
      return "Use an explicit decimal amount, such as 2000 or 2,000.50, in each market equation and policy.";
    if((q.match(/\b(?:floor|ceiling|cap)\b/gi)||[]).length>1)return "This request includes multiple price controls. Specify which control to plot first, or ask for the cases one at a time.";
  }else if(/\b(?:[fg]\(x\)|y)\s*=/i.test(q)){
    if(functionNumbers(q)===null)return "Use explicit decimal coefficients and separate the two interval bounds with ‘to’.";
  }else{
    const tuples=[...q.matchAll(/\(([^()]*,[^()]*)\)/g)];
    if(tuples.length>80)return "This coordinate plot can show up to 80 pairs. Choose a smaller range to plot.";
    const pair=new RegExp("^\\s*"+num+"\\s*,\\s*"+num+"\\s*$");
    if(tuples.length && tuples.some(t=>pair.test(t[1])) && tuples.some(t=>!pair.test(t[1])))return "One of the coordinate pairs is incomplete or nonnumeric. Enter each point as (x, y) so every point can be plotted.";
  }
  return "";
}
export function graphRequestIssue(q){return graphIssue(normalize(q));}
export function exactGraph(question){
  const q=normalize(question).trim();
  if(graphIssue(q))return null;
  if(/\bprevious|\b(?:shown|diagram|example|data|table|picture|graph) above|\bmy (?:table|notes|data)|\bfrom (?:the |my )?(?:table|notes|file|image)/i.test(q))return null;
  if(/\bq\s*[_({]?\s*[ds]\s*[)}]?\s*=/i.test(q))return parseMarket(q);
  if(/\b(?:y|[fg]\(x\))\s*=/i.test(q))return parseFunction(q);
  const pairs=[...q.matchAll(new RegExp("\\(\\s*("+num+")\\s*,\\s*("+num+")\\s*\\)","g"))];
  if(pairs.length>=2 && pairs.length<=80 && !/\b(?:series|groups?|second|separate|versus|vs\.?|regression|fit|trendline|intersection)\b/i.test(q)){
    const pts=pairs.map(p=>[Number(p[1]),Number(p[2])]);
    if(pts.every(p=>p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e12))){
      const separate=/\b(?:do not|don['’]t|never) (?:join|connect)|\b(?:without|avoid|no) (?:joining|connecting|lines)|\b(?:unconnected|separate dots|scatter(?:plot| plot)?|points only)\b/i.test(q);
      const connect=!separate && /\b(?:connect|join)|\bline (?:graph|plot|chart)/i.test(q);
      return graph("Your coordinates","Plotted in the order you supplied.","x","y",[{name:"Supplied points",points:pts,scatter:!connect}],[],
        pts.length+" coordinate pairs. "+(connect?"The line joins consecutive observations.":"Each dot is one supplied observation."));
    }
  }
  return policyGraph(q)||teachingMarket(q);
}

// Explain a coordinate only when the original mathematical request recreates the same data.
export function coordinateWorking(question,selection) {
  if(selection.kind!=="point"&&selection.kind!=="mark")return null;
  const x=selection.x,y=selection.y;
  if(!Number.isFinite(x)||!Number.isFinite(y))return null;
  const graph=exactGraph(question);
  if(graph?.scale!=="numeric"||graph.xLabel!=="x"||graph.yLabel!=="y")return null;
  if(selection.kind==="mark" && !graph.marks.some(m=>m.name===selection.key&&m.x===x&&m.y===y))return null;
  const lines=graph.series.filter(s=>selection.kind==="mark" || (s.name===selection.series && s.points.some(p=>p[0]===x&&p[1]===y)));
  if(!lines.length)return null;
  const worked=[];
  for(const line of lines){
    if(line.name==="Supplied points")return "Your question supplied the pair ("+compact(x)+", "+compact(y)+"). The first number places it at x = "+compact(x)+" horizontally. The second places it at y = "+compact(y)+" vertically.";
    const match=line.name.split(" · ")[0].match(/^(?:y|[fg]\(x\))\s*=\s*(.+)$/i);
    const coeffs=match&&polynomial(match[1],"x",6);
    const rule=!coeffs&&match?elementaryRule(match[1],question):null;
    if(!coeffs && !rule)return null;
    const actual=coeffs?coeffs.reduceRight((a,b)=>a*x+b,0):rule.at(x);
    if(Math.abs(actual-y)>1e-8*Math.max(1,Math.abs(y)))return null;
    const substituted=match[1].replace(/(\d|\.)x/gi,"$1 × ("+compact(x)+")").replace(/(?<![a-z])x(?![a-z])/gi,"("+compact(x)+")");
    worked.push(line.name+". Substituting x = "+compact(x)+" gives "+substituted+" = "+compact(actual)+".");
  }
  return worked.join("\n\n")+(selection.kind==="mark"?"\n\nBoth curves have the same y value at this x.":"");
}
