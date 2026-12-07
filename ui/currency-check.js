const codes = "USD|EUR|JPY|GBP|CAD|CHF|CNY|VND|MXN|AUD|NZD|KRW|SGD|INR|BRL";
const supported = new Set([...codes.split("|"),"dollar"]);
const names = {
  "us dollar":"USD", "us dollars":"USD", "american dollar":"USD", "american dollars":"USD",
  "japanese yen":"JPY", yen:"JPY", dollar:"dollar", dollars:"dollar", euro:"EUR", euros:"EUR",
  "mexican peso":"MXN", "mexican pesos":"MXN", "british pound":"GBP", "british pounds":"GBP",
  "canadian dollar":"CAD", "canadian dollars":"CAD", "australian dollar":"AUD", "australian dollars":"AUD"
};
const unit = "(?:" + [...Object.keys(names),codes].join("|") + ")";
const amount = "([0-9]+(?:,[0-9]{3})*(?:\\.[0-9]+)?)";
const number = text => Number(text.replaceAll(",", ""));
const code = text => names[text.toLowerCase()] || text.toUpperCase();
const format = n => n.toLocaleString("en-US", {maximumSignificantDigits:7});
const percent = n => (n > 0 ? "+" : "") + Number(n.toFixed(2)) + "%";

export function quoteChange(base, quote, old, now) {
  if (!supported.has(base) || !supported.has(quote) || base === quote ||
      ![old, now].every(n => Number.isFinite(n) && n > 0)) {
    throw Error("Choose two different currencies and enter two positive rates.");
  }
  const direction = now > old ? base : now < old ? quote : null;
  const other = direction === base ? quote : base;
  const statement = direction ? direction + " appreciated against " + other + "." : "The exchange rate stayed the same.";
  const text = statement + " One " + base + " bought " + format(old) + " " + quote +
    " and now buys " + format(now) + " " + quote + " (" + percent(100*(now/old-1)) + "). One " + quote +
    " went from " + format(1/old) + " to " + format(1/now) + " " + base + " (" + percent(100*(old/now-1)) + ").";
  return {base, quote, old, now, direction, text};
}

export function quotedQuestion(question) {
  const raw = question.replace(/¥\s*(?=[0-9])/g,"JPY ").replace(/(?:US\$|\$)1(?![\d.,])/g,"1 USD").replace(/U\.S\.\s+/gi,"US ");
  const pair = raw.match(new RegExp("\\b("+codes+")\\s*/\\s*("+codes+")\\b[^.?!]{0,32}?\\bfrom\\s+"+amount+"\\s+to\\s+"+amount,"i"));
  const per=raw.match(new RegExp("\\bfrom\\s+"+amount+"\\s+to\\s+"+amount+"\\s+("+unit+")\\s+(?:per\\s+|/\\s*)("+unit+")\\b","i"));
  let base, quote, from, to;
  if(per && !pair){
    [,from,to,quote,base]=per;
    base=code(base);quote=code(quote);
    if(raw.slice(per.index+per[0].length).match(/\d/))return null;
  }else if (pair) {
    [,base,quote,from,to] = pair;
    base = code(base);
    quote = code(quote);
  } else {
    const start = raw.match(new RegExp("\\b(?:one|1|the)\\s+("+unit+")\\b", "i"));
    if (!start) return null;
    base = code(start[1]);
    const tail = raw.slice(start.index + start[0].length);
    if (!/\b(now|today|then|to|previously|yesterday|from)\b/i.test(tail)) return null;
    const after = new RegExp("\\b"+amount+"\\s+("+unit+")\\b","gi");
    const before = new RegExp("\\b("+unit+")\\s+"+amount+"\\b","gi");
    let values = [...tail.matchAll(after)].map(m => [m[1],code(m[2])]);
    if (values.length !== 2) values = [...tail.matchAll(before)].map(m => [m[2],code(m[1])]);
    if (values.length !== 2 || values[0][1] !== values[1][1]) return null;
    [[from,quote],[to]] = values;
  }
  const old=number(from),now=number(to);
  if (base===quote || [old,now,1/old,1/now,100*(now/old),100*(old/now)].some(v=>!Number.isFinite(v)||v<=0))return null;
  return quoteChange(base,quote,old,now);
}

// Direct arithmetic covers self-contained direction questions. Leave requests for
// policy, a graph, source analysis, or other interpretation to the chat model.
export function currencyAnswer(question) {
  const proof = quotedQuestion(question);
  if (!proof) return null;
  const measured=new RegExp("(?:what (?:happens|happened) to|how (?:does|did)) (?:the )?("+unit+") (?:change )?(?:when )?(?:measured in|against|in terms of|relative to) (?:the )?("+unit+")\\s*[?.!]?(?:\\s*(?:give|return|answer with) (?:only )?(?:the )?(?:percentage|percent change)(?: and direction)?(?: only)?[.!?]?)?$","i").exec(question);
  if(measured && !/[?]|\b(?:policy|graph|forecast|explain|compare sources?|readings?)\b/i.test(question.slice(0,measured.index))){
    const target=code(measured[1]),counter=code(measured[2]);
    if((target===proof.quote && counter===proof.base)||(target===proof.base && counter===proof.quote)){
      const change=100*((target===proof.quote?proof.old/proof.now:proof.now/proof.old)-1);
      return {proof,answer:change===0?"0% (unchanged).":percent(change)+(change>0?" (increase).":" (decrease).")};
    }
  }
  const direction = /\bwhich (?:of (?:the|these) two )?(?:currency|one) (?:has |had |is )?(strengthened|appreciated|stronger|weakened|depreciated|weaker|gained (?:value|purchasing power)|lost (?:value|purchasing power))\b/i.exec(question);
  if (!direction) return null;
  const lead = question.slice(0,direction.index);
  if (/[?]|\b(?:file|reading|source|cite|page|policy|graph|essay|also|forecast|translate|translation|chapter|rubric|portfolio|trade|code)\b/i.test(lead)) return null;
  const rest = question.slice(direction.index + direction[0].length).trim();
  const conclusion = rest.replace(/^(?:against|relative to) (?:the other(?: currency)?|each other)/i,"")
    .replace(/\b(?:and (?:by how much|why)|explain (?:briefly|why|your answer|in (?:one|two) sentences)|(?:reply|give|return|answer|respond|output|write) (?:with )?(?:just |only )?(?:its |the )?(?:three.letter |3.letter |currency )*(?:code|name)(?: only| alone)?|(?:currency )?code only)\b/gi,"")
    .replace(/[\s.,!?:-]+/g,"");
  if (conclusion) return null;
  const wantsCode = /\b(?:code|name)\b/i.test(rest) && !/\bwhy|how much\b/i.test(rest);
  const weaker = /weak|depreciat|lost/i.test(direction[1]);
  const other = proof.direction === proof.base ? proof.quote : proof.base;
  const chosen = proof.direction ? (weaker ? other : proof.direction) : "Neither";
  if(!wantsCode && /\bby how much\b/i.test(rest) && proof.direction){
    const movement=100*((chosen===proof.base?proof.now/proof.old:proof.old/proof.now)-1);
    return {proof,answer:chosen+(weaker?" weakened by ":" strengthened by ")+percent(Math.abs(movement)).replace(/^\+/,"")+" against "+(chosen===proof.base?proof.quote:proof.base)+"."};
  }
  return {proof, answer: wantsCode ? chosen : chosen === "Neither" ? "Neither currency changed in value." :
    chosen + (weaker ? " weakened" : " strengthened") + " against " + (chosen === proof.base ? proof.quote : proof.base) + ". " +
    (proof.now < proof.old ? "One " + proof.base + " now buys fewer " + proof.quote + "." : "One " + proof.base + " now buys more " + proof.quote + ".")};
}
