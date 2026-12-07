// Only evaluate a single named statistic on an explicitly supplied numeric list.
const names = "mean absolute deviation|sample standard deviation|population standard deviation|sample variance|population variance|standard deviation|variance|arithmetic mean|average|mean|median|range|modes?|sum";
const request = new RegExp("^(?:(?:please|can you|could you|what is|what's|find|calculate|compute|give me|work out|the) +)*("+names+")\\s*(?:of|for|:)\\s*(.+)$","i");
const token = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const list = new RegExp("^"+token+"(?:(?:\\s*[,;]\\s*(?:and\\s+)?|\\s+and\\s+|\\s+)"+token+")*$","i");
const pretty = n => Number(n.toPrecision(10)).toLocaleString("en-US",{maximumSignificantDigits:10});
export function sampleStats(input) {
  if(typeof input!=="string" || input.length>2000)return null;
  let q=input.trim().replace(/[.!?]+$/,"");
  const only=/\b(?:answer only|just the (?:answer|number|result)|no explanation)\b/i.test(q);
  q=q.replace(/^(?:answer only|just the (?:answer|number|result))\s*[:,.]\s*/i,"").replace(/\s*[,;.]?\s*(?:answer only|just the (?:answer|number|result)|no explanation|show (?:the |your )?work(?:ing)?|show the steps)\s*$/i,"");
  const m=request.exec(q);
  if(!m)return null;
  const raw=m[2].trim().replace(/^\[([^\]]*)\]$/,"$1");
  if(!list.test(raw))return null;
  if(/\d,\d{3}(?:\D|$)/.test(raw))return {answer:"Are the commas separating values or thousands? Use a space after each list comma and write 1000 for one thousand."};
  const values=raw.match(new RegExp(token,"g")).map(Number);
  if(values.some(n=>!Number.isFinite(n) || Math.abs(n)>Number.MAX_SAFE_INTEGER))return null;
  const op=m[1].toLowerCase(), n=values.length;
  if(op==="variance"||op==="standard deviation")return {answer:"Should I treat these values as a sample or the whole population? The denominator changes."};
  if(op.startsWith("sample")&&n<2)return {answer:"Sample "+op.slice(7)+" needs at least two observations because its denominator is n − 1."};
  const sorted=[...values].sort((a,b)=>a-b), half=Math.floor(n/2);
  // Center before summing small deviations in lists with large common offsets.
  const origin=values[0], offsets=values.map(x=>x-origin);
  const offsetMean=offsets.reduce((a,x)=>a+x,0)/n, mean=origin+offsetMean;
  const squares=offsets.reduce((a,x)=>a+(x-offsetMean)**2,0);
  let value,work,label=op;
  if(/^(?:mean|arithmetic mean|average)$/.test(op)){label="Mean";value=mean;work="Sum ÷ count = "+pretty(mean*n)+" ÷ "+n+".";}
  else if(op==="sum"){value=values.reduce((s,x)=>s+x,0);work=n+" observations.";}
  else if(op==="median"){value=n%2?sorted[half]:(sorted[half-1]+sorted[half])/2;work=n%2?"Middle value after sorting.":"Average of the two middle values, "+pretty(sorted[half-1])+" and "+pretty(sorted[half])+".";}
  else if(op==="range"){value=sorted.at(-1)-sorted[0];work="Highest minus lowest = "+pretty(sorted.at(-1))+" − "+pretty(sorted[0])+".";}
  else if(op.startsWith("mode")){
    const counts=new Map();for(const x of sorted)counts.set(x,(counts.get(x)||0)+1);
    const freq=Math.max(...counts.values()), top=[...counts].filter(([,count])=>count===freq).map(([x])=>pretty(x));
    if(freq===1)return {answer:"No repeated value."};
    return {answer:only?top.join(", "):(top.length>1?"Modes: ":"Mode: ")+top.join(", ")+". Frequency: "+freq+"."};
  }else if(op==="mean absolute deviation"){value=offsets.reduce((a,x)=>a+Math.abs(x-offsetMean),0)/n;work="Average absolute distance from the mean of "+pretty(mean)+".";}
  else {
    const d=op.startsWith("sample")?n-1:n;
    const variance=squares/d;
    value=op.endsWith("variance")?variance:Math.sqrt(variance);
    work="Mean "+pretty(mean)+". Squared deviations sum to "+pretty(squares)+". "+(op.endsWith("variance")?pretty(squares)+" ÷ "+d:"√("+pretty(squares)+" ÷ "+d+")")+".";
  }
  if(!Number.isFinite(value))return null;
  return {answer:only?pretty(value):label[0].toUpperCase()+label.slice(1)+": "+pretty(value)+". "+work};
}
