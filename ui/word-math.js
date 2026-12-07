// Solve only complete, self-contained word problems. Other requests keep the normal chat route.
const names =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const count = "(?:[0-9]{1,9}|" + names.join("|") + ")";
const amount = "[0-9]{1,9}(?:\\.[0-9]{1,2})?";
const money = "(?:\\$\\s*" + amount + "|" + amount + " (?:dollars?|cents?))";
const item = "[a-z]+(?:[- ][a-z]+){0,2}";
const sale = new RegExp(
  "^(?:(?:a|an|the|our|my|this) )?(?:[a-z'-]+ ){1,4}(?:sells?|sold) (" +
    count +
    ") (" +
    item +
    ") (?:at|for) (" +
    money +
    ") (?:each|apiece|per unit)\\b",
  "i",
);
const activeRefund =
  /^(?:(?:and |then |it |they |the (?:store|shop|club) )*)(?:(?:fully|completely) )?(?:refund(?:s|ed)?|(?:give|gives|gave|issue|issues|issued) (?:a |the )?(?:full )?refunds? (?:for|of)) /i;
const unitRefund = new RegExp(
  "^(" +
    count +
    ") (?:of (?:the |those )?)?(?:entire |whole |returned )?(" +
    item +
    ")$",
  "i",
);
const passiveRefund = new RegExp(
  "^(" +
    count +
    ") (" +
    item +
    ") (?:was|were|are|is) (?:fully )?(?:refunded|returned(?: for (?:a )?full refunds?)?)$",
  "i",
);
const cashRefund = new RegExp(
  "^(" + money + ")(?: (?:in total|total|altogether))?$",
  "i",
);
const proceeds =
  /\b(?:how (?:much(?: money| revenue)?|many dollars) (?:does|do|did|will) (?:it|they|we|i|(?:the |our )?[a-z'-]+(?: [a-z'-]+)?) (?:keep|retain|collect|take in|end up with)(?: (?:after (?:the |those )?refunds?|in total))?|what (?:is|was|are|were) (?:the |its |their )?(?:net (?:sales|revenue|receipts|proceeds)|(?:revenue|proceeds) after (?:the )?refunds?))\s*[?.!]*$/i;
const format =
  /(?:^|[.?!,;]\s*|\s+)(?:(?:please )?(?:answer|return|give|respond)(?:\s+(?:only|with|using|in|as|just|the|a|me|your|final))*\s+(?:digits?|numbers?|numeric (?:value|answer)|letter|choice|label|[a-z](?:\s*,\s*[a-z])?(?:\s*,)?\s+(?:or|and)\s+(?:tie|equal|[a-z]))(?:\s+only)?|(?:digits|numbers|number|letter) only)\s*[.!]?$/i;
const numeric = (word) =>
  /^\d+$/.test(word) ? BigInt(word) : BigInt(names.indexOf(word.toLowerCase()));
function cents(text) {
  const [whole, decimal = ""] = text
    .match(/[0-9]+(?:\.[0-9]{1,2})?/)[0]
    .split(".");
  if (/cents?$/i.test(text)) return decimal ? null : BigInt(whole);
  return BigInt(whole) * 100n + BigInt(decimal.padEnd(2, "0"));
}
function dollars(value) {
  const remainder = value % 100n;
  return (
    String(value / 100n) +
    (remainder ? "." + String(remainder).padStart(2, "0") : "")
  );
}
function singular(text) {
  return text
    .toLowerCase()
    .replace(/ies$/, "y")
    .replace(/(?:ch|sh|ss|x|z)es$/, (end) => end.slice(0, -2))
    .replace(/([^s])s$/, "$1");
}
function refundProblem(text) {
  const question = proceeds.exec(text);
  if (!question) return null;
  const facts = text
    .slice(0, question.index)
    .trim()
    .replace(/[.,;!?]+$/, "");
  if (
    /\b(?:not|never|discount|tax|half|partial|except|maybe|if|might|could|usually|sometimes|would|didn't|doesn't|cannot)\b/i.test(
      facts,
    )
  )
    return null;
  const trade = sale.exec(facts);
  if (!trade) return null;
  const seller = trade[0]
    .slice(0, trade[0].search(/\b(?:sell|sells|sold)\b/i))
    .trim()
    .toLowerCase()
    .replace(/^(?:a|an|the|our|my|this) /, "");
  const askedSeller =
    /(?:does|do|did|will) (.*?) (?:keep|retain|collect|take in|end up with)/i
      .exec(question[0])?.[1]
      .toLowerCase()
      .replace(/^(?:the|our) /, "");
  if (
    askedSeller &&
    !["it", "they", "we", "i"].includes(askedSeller) &&
    askedSeller !== seller
  )
    return null;
  const sold = numeric(trade[1]),
    price = cents(trade[3]);
  if (price === null) return null;
  const gross = sold * price;
  const rest = facts.slice(trade[0].length).replace(/^[\s.,;]+/, "");
  const action = activeRefund.exec(rest);
  const details = action ? rest.slice(action[0].length).trim() : rest;
  const flat = action && cashRefund.exec(details);
  let refund, line;
  if (flat) {
    refund = cents(flat[1]);
    if (refund === null || refund > gross) return null;
    line = "The total refund was $" + dollars(refund) + ".";
  } else {
    const units = action
      ? unitRefund.exec(details)
      : passiveRefund.exec(details);
    if (
      !units ||
      !(
        units[2].toLowerCase() === "them" ||
        singular(units[2]) === singular(trade[2])
      )
    )
      return null;
    const returned = numeric(units[1]);
    if (returned > sold) return null;
    refund = returned * price;
    line =
      "Refunding the items gives " +
      returned +
      " × $" +
      dollars(price) +
      " = $" +
      dollars(refund) +
      ".";
  }
  const value = dollars(gross - refund);
  return {
    value,
    explanation:
      "It keeps $" +
      value +
      ".\n\nThe original sales were " +
      sold +
      " × $" +
      dollars(price) +
      " = $" +
      dollars(gross) +
      ".\n" +
      line +
      "\nAfter the refund, it keeps $" +
      dollars(gross) +
      " − $" +
      dollars(refund) +
      " = $" +
      value +
      ".",
  };
}

const group =
  "(?:(?:class|group|team|cohort|section|club|school|store|workshop)\\s+)?([a-z][a-z'-]{0,24})";
const pair = new RegExp(
  "^" +
    group +
    "\\s*(?:(?:has|had|reports?|recorded|is|was)\\s+|[:=]\\s*)(" +
    count +
    ")\\s*(?:\\/|(?:out of|of) )\\s*(" +
    count +
    ")\\b(.*)$",
  "i",
);
// "3 passes out of 6 attempts" puts the measured event before the denominator.
const countedEvent = new RegExp("^"+group+"\\s*(?:(?:has|had|reports?|recorded)\\s+|[:=]\\s*)("+count+") (passes|wins|losses|successes|failures|returns|conversions|graduates) (?:in|out of|from) ("+count+") (?:attempts|trials|games|matches|students|purchases|orders|visits|participants)[.!]?$","i");
const among = new RegExp(
  "^(?:among|of) (" +
    count +
    ") (?:[a-z-]+ ){1,3}in " +
    group +
    ",\\s*(" +
    count +
    ")\\b(.*)$",
  "i",
);
const ratioAsk =
  /\bwhich (?:of the two (?:groups|classes|teams) |(?:group|class|team|one|section|cohort|club|school|store|workshop) )?(?:has|had|shows|reported|recorded|is) (?:the |a )?(higher|larger|greater|bigger|highest|lower|smaller|lesser|lowest) (?:([a-z]+) )?(?:fraction|share|rate|proportion|percentage|percent)(?: of (?:students |people |members )?(?:who |that )?([a-z -]+?))?\s*[?.!]*$/i;
function readGroup(text) {
  const row = text.trim();
  const scored=countedEvent.exec(row);
  if(scored)return {label:scored[1],part:numeric(scored[2]),total:numeric(scored[4]),event:scored[3].toLowerCase()};
  const regular = pair.exec(row),
    reversed = !regular && among.exec(row);
  if (!regular && !reversed) return null;
  const [, label, part, total, tail] = regular || [
    null,
    reversed[2],
    reversed[3],
    reversed[1],
    reversed[4],
  ];
  if (tail && !/^\s+[a-z][a-z' -]*$/i.test(tail)) return null;
  const event = tail
    .trim()
    .toLowerCase()
    .replace(
      /^(?:(?:of )?(?:the )?(?:students|people|members|customers|participants|patients|runners|players|adults|voters|items|trials)\b\s*)/,
      "",
    )
    .replace(/^(?:(?:who |that )?(?:are |were |do |did ))/, "")
    .trim();
  return { label, part: numeric(part), total: numeric(total), event };
}
function percentage(part, total) {
  const numerator = part * 10000n;
  const scaled = (2n * numerator + total) / (2n * total);
  const decimals = String(scaled % 100n)
    .padStart(2, "0")
    .replace(/0+$/, "");
  return (
    (numerator % total ? "about " : "") +
    String(scaled / 100n) +
    (decimals ? "." + decimals : "") +
    "%"
  );
}
function ratioProblem(text) {
  const question = ratioAsk.exec(text);
  if (!question) return null;
  const facts = text
    .slice(0, question.index)
    .trim()
    .replace(/[.;,]+$/, "");
  const rows = facts.split(
    /\s*(?:[.;]\s*(?:and |while )?|,\s*(?=(?:and |while |(?:class|team|group|section|cohort|club|school|store|workshop)\b|[a-z]\s*[:=]))(?:and |while )?|\s+(?:and|while|versus|vs\.?)\s+(?=(?:class|team|group|section|cohort|club|school|store|workshop)\b|[a-z]\s*[:=]))\s*/i,
  );
  if (rows.length !== 2) return null;
  const [a, b] = rows.map(readGroup);
  if (!a || !b || a.label.toLowerCase() === b.label.toLowerCase()) return null;
  if (a.event && b.event && a.event !== b.event) return null;
  if (
    /\b(?:except|but|maybe|might|sometimes|usually|only if)\b/.test(
      a.event + " " + b.event,
    )
  )
    return null;
  // Match a named outcome to the rows, especially when the question asks about the opposite outcome.
  const requestedEvent = question[2] || question[3];
  if (requestedEvent) {
    const aliases = {
      qualification: "qualify",
      passing: "pass",
      passed: "pass",
      cycling: "cycle",
      biking: "bike",
      passes:"pass", passed:"pass", passing:"pass", wins:"win", winning:"win", losses:"loss",
      successes:"succeed", failures:"fail", returns:"return", conversions:"conversion", graduates:"graduate",
      graduation: "graduate",
      graduated: "graduate",
      success: "succeed",
      failure: "fail",
    };
    const normalize = (event) => {
      const word = event.trim().toLowerCase();
      return aliases[word] || word;
    };
    if (normalize(requestedEvent) !== normalize(a.event || b.event))
      return null;
  }
  if (!a.total || !b.total || a.part > a.total || b.part > b.total) return null;
  const diff = a.part * b.total - b.part * a.total;
  const low = /^(?:lower|smaller|lesser|lowest)$/i.test(question[1]);
  const winner = (low ? diff < 0n : diff > 0n) ? a.label : b.label;
  const value = diff === 0n ? "TIE" : winner;
  const describe = (x) =>
    x.label +
    ": " +
    x.part +
    "/" +
    x.total +
    " is " +
    percentage(x.part, x.total) +
    ".";
  const lead =
    diff === 0n
      ? "The proportions are equal."
      : winner + " has the " + (low ? "lower" : "higher") + " proportion.";
  return {
    value,
    explanation: lead + "\n\n" + describe(a) + "\n" + describe(b),
  };
}
function cashBackProblem(text) {
  // Apply a single, explicitly stated reward to a single purchase. Questions
  // about a card's eligibility, caps, taxes or competing offers need more facts.
  if (!/\bcash[ -]?back\b/i.test(text) ||
      /\b(?:eligible|qualify|up to|at (?:least|most)|cap(?:ped)?|limit|tax(?:es)?|fee[s]?|points?|bonus|discount|coupon|shipping|refund|exchange|convert|monthly|annual|months?|rates?|notes?|compare|best card|instead|exclud\w*|only if|can I (?:get|earn)|will I (?:get|earn))\b/i.test(text)) return null;
  const rates=[...text.matchAll(/(?<![-+\d.])(\d{1,3})(?:\.(\d{1,2}))?\s*%\s*cash[ -]?back\b/gi)];
  const prices=[...text.matchAll(/(?<![-+\w])\$\s*((?:\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.\d{1,2})?)(?![\d]|[.,]\d)/g)];
  if(rates.length!==1||prices.length!==1)return null;
  const rate=rates[0],price=prices[0];
  const remainder=text.replace(rate[0]," RATE ").replace(price[0]," PRICE ");
  if(/\d|[%$€£¥]|\b(?:CAD|AUD|NZD|SGD|Canadian|Australian|pounds?|euros?)\b/i.test(remainder))return null;
  const net=/\b(?:net|effective|real|final|actual) (?:purchase )?(?:cost|price|amount)|\b(?:cost|price) after (?:the )?(?:reward|cash[ -]?back)\b/i.test(text);
  const earned=/\b(?:how much (?:cash[ -]?back|do I (?:earn|get) back)|what(?:'s| is) (?:my |the )?(?:cash[ -]?back|reward)\b|what(?:'s| is)\s+RATE\s+on\s+PRICE)\b/i.test(remainder) ||
    /\bhow much cash[ -]?back\b/i.test(text);
  if(!net&&!earned)return null;
  const basisPoints=BigInt(rate[1])*100n+BigInt((rate[2]||"").padEnd(2,"0"));
  if(basisPoints>10000n)return null;
  const paid=cents("$"+price[1].replaceAll(",",""));
  const reward=(paid*basisPoints+5000n)/10000n, effective=paid-reward;
  const rateText=rate[1]+(rate[2]?"."+rate[2]:"")+"%";
  return {value:dollars(net?effective:reward),explanation:
    "On the $"+dollars(paid)+" purchase, "+rateText+" cash back earns $"+dollars(reward)+
    ". Your effective cost after that reward is $"+dollars(paid)+" − $"+dollars(reward)+" = $"+dollars(effective)+"."};
}

export function checkedWordMath(question) {
  if (typeof question !== "string" || question.length > 1600) return null;
  const text = question.trim().replace(/[’]/g, "'").replace(/\s+/g, " ");
  const requested = format.exec(text);
  const facts = requested ? text.slice(0, requested.index).trim() : text;
  const result = refundProblem(facts) || ratioProblem(facts) || cashBackProblem(facts);
  return (
    result && {
      ...result,
      answer: requested ? result.value : result.explanation,
    }
  );
}

export const numericGuide = "Use private reasoning for all intermediate arithmetic. For transactions with full refunds, multiply the number of items kept by the unit price. For groups, compare each numerator divided by its own denominator. In the visible response put only the requested number or choice. No working, explanation or restatement.";
export function numericalInstructions(question) {
  const finalOnly = /\b(?:digits?|numbers?|letters?|choice) only\b|\b(?:return|answer|give|respond with) (?:only )?[a-z] or [a-z](?: only)?[.!? ]*$/i.test(question);
  if (finalOnly) return numericGuide;
  return "Work through the calculation with the quantities and units in the question. Compare fractions on the same scale. Account for any items returned or otherwise excluded. Check the result and honor the requested level of detail.";
}
export function numericWordProblem(question) {
  const numbers = question.match(/\b\d+(?:[.,]\d+)?\b/g) || [];
  return numbers.length >= 2 && /\b(?:how (?:much|many)|net (?:sales|revenue|proceeds)|refunds?|fraction|percent(?:age)?|proportions?|ratio|per (?:person|unit)|larger (?:share|rate)|calculate|difference|remainder)\b/i.test(question);
}
