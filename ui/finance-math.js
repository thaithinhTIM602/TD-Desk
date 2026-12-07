import {tradeExercise} from "./trade-exercise.js";
import {securitiesMath,quotedSpread} from "./securities-math.js";
// A worked result is safe only when the question supplies the quantity, unit and direction.
const number = "(\\d+(?:\\.\\d+)?)";
const up =
  "rose|rises?|rising|increas(?:e|es|ed)|went up|goes up|gains?|gained|appreciat(?:es?|ed)|strengthen(?:s|ed)?|climb(?:s|ed)?";
const down =
  "fell|falls?|falling|declin(?:es?|ed)|decreas(?:e|es|ed)|went down|goes down|lost|loses?|depreciat(?:es?|ed)|weaken(?:s|ed)?|drop(?:s|ped)?";
const direction = "(" + up + "|" + down + ")";
function signed(verb, n) {
  return new RegExp("^(?:" + down + ")$", "i").test(verb)
    ? -Number(n)
    : Number(n);
}
const fmt = (x) =>
  (Number(x.toFixed(8)) || 0).toLocaleString("en-US", {
    maximumFractionDigits: 6,
  });
const strictFormat =
  /\b(?:number only|numeric answer only|just the (?:number|percentage)|percentage only|numbers? only)\b/i;
function duration(q) {
  if (
    !/\bmodified duration\b/i.test(q) ||
    !/price (?:change|effect|impact|sensitivity|move)|change in (?:its |the |bond )?price|price (?:rise|fall)|price by|bond price/i.test(
      q,
    )
  )
    return null;
  if (
    /\b(?:convexity|macaulay duration|dollar duration|cash flow|portfolio of|one bond .+ another|exact price|key rate|hedge|how many dollars)\b/i.test(
      q,
    )
  )
    return null;
  const d = q.match(
    new RegExp(
      "\\bmodified duration(?:\\s+(?:of|is|equals|equal to))?\\s*(?:=|:)?\\s*" +
        number +
        "\\b",
      "i",
    ),
  );
  const y = q.match(
    new RegExp(
      "\\byields?\\s+" +
        direction +
        "(?:\\s+by)?\\s+" +
        number +
        "\\s*(basis[- ]points?|bps?\\b|percentage points?\\b)",
      "i",
    ),
  );
  if (!d || !y) return null;
  const D = Number(d[1]),
    points = signed(y[1], y[2]),
    bp = /^(?:basis|bp)/i.test(y[3]) ? points : points * 100;
  if (
    !Number.isFinite(D) ||
    !Number.isFinite(bp) ||
    D < 0 ||
    Math.abs(bp) > 10000 ||
    D > 150
  )
    return null;
  const dy = bp / 10000,
    percent = -D * dy * 100;
  if (strictFormat.test(q)) return { answer: fmt(percent) + "%" };
  return {
    answer:
      "The estimated price change is " +
      fmt(percent) +
      "%." +
      "\n\nConvert the yield move first. " +
      fmt(bp) +
      " basis points ÷ 10,000 = " +
      fmt(dy) +
      " in decimal yield. Modified duration gives ΔP/P ≈ −D × Δy = −" +
      fmt(D) +
      " × (" +
      fmt(dy) +
      ") = " +
      fmt(percent / 100) +
      ". This is a first-order estimate. The bond’s actual price change can differ because its price-yield relationship is curved.",
  };
}
const currencies = [
  ["JPY", "yen|jpy"],
  ["EUR", "euros?|eur"],
  ["GBP", "(?:british )?pounds?|sterling|gbp"],
  ["CNY", "yuan|renminbi|cny"],
  ["CAD", "canadian dollars?|cad"],
  ["AUD", "australian dollars?|aud"],
  ["CHF", "(?:swiss )?francs?|chf"],
  ["INR", "(?:indian )?rupees?|inr"],
  ["BRL", "(?:brazilian )?reais|brl"],
  ["VND", "(?:vietnamese )?dong|vnd"],
  ["MXN", "(?:mexican )?pesos?|mxn"],
  ["KRW", "(?:korean )?won|krw"],
];
const usd = "(?:(?:u\\.?s\\.?|american) dollars?|usd|dollars?)";
function foreignReturn(q) {
  const breakEven=/\b(?:break[- ]?even|come out even|end up even)\b.{0,30}\b(?:dollars?|USD)\b/i.test(q);
  if(/\b(?:in|in terms of|for (?:an? )?) (?:Canadian|Australian|New Zealand|Hong Kong|Singapore|Taiwan) dollars?\b/i.test(q))return null;
  if (
    !breakEven && !/(?:dollar|usd)(?:[ -](?:denominated|based))? return|return (?:in|to (?:a|an)) (?:u\.?s\.? |american )?(?:dollars?|usd)|return to (?:a|an) u\.?s\.? investor/i.test(
      q,
    )
  )
    return null;
  if (
    /\b(?:hedg(?:e|es|ing)|tax rate|fee of|dividend (?:of|yield)|short position|compound annual|inflation.adjusted|real return|leverage|annualiz\w*|exchange rate went)\b/i.test(
      q,
    )
  )
    return null;
  const asset = q.match(
    new RegExp(
      "\\b(?:stock|share|index|bond|investment|fund|portfolio)(?: (?:that|which))?\\s+" +
        direction +
        "(?:\\s+by)?\\s+" +
        number +
        "\\s*(?:%|percent\\b)",
      "i",
    ),
  );
  if (!asset) return null;
  for (const [symbol, cur] of currencies) {
    const local = "(?:" + cur + ")";
    const inscope = new RegExp(
      "\\b(?:in|measured in|priced in|denominated in|local currency of)\\s+(?:(?:japanese|british|chinese|indian|swiss|mexican|vietnamese) )?" +
        local +
        "\\b",
      "i",
    ).test(q);
    if (!inscope) continue;
    const changed = (from, to) =>
      new RegExp(
        "\\b(?:the )?" +
          from +
          "\\s+" +
          direction +
          "(?:\\s+by)?\\s+" +
          number +
          "\\s*(?:%|percent\\b)\\s+(?:against|versus|relative to|vs\\.?)\\s+(?:the )?" +
          to +
          "\\b",
        "i",
      ).exec(q);
    const direct = changed(local, usd),
      inverse = changed(usd, local),
      fx = direct || inverse;
    if (!fx || (direct && inverse)) continue;
    const a = signed(asset[1], asset[2]) / 100,
      f = signed(fx[1], fx[2]) / 100;
    if (a < -1 || f <= -1) return null;
    const multiplier = inverse ? 1 / (1 + f) : 1 + f,
      result = 100 * ((1 + a) * multiplier - 1);
    if (strictFormat.test(q)) return { answer: fmt(result) + "%" };
    if(breakEven){
      const atPar=Math.abs(result)<1e-10;
      const start="A position initially worth $100 would finish at $"+fmt(100+result)+" in the same currency, before fees and distributions.";
      return {answer:(atPar?"Yes. ":"No. ")+"The dollar return is "+fmt(atPar?0:result)+"%. "+start};
    }
    const op = inverse ? " ÷ " : " × ";
    return {
      answer:
        "The dollar return is " +
        fmt(result) +
        "%. Multiply the local investment’s growth factor by the change in the dollar value of one unit of " +
        symbol +
        ".\n\n(1 " +
        (a < 0 ? "−" : "+") +
        " " +
        fmt(Math.abs(a)) +
        ")" +
        op +
        "(1 " +
        (f < 0 ? "−" : "+") +
        " " +
        fmt(Math.abs(f)) +
        ") − 1 = " +
        fmt(result / 100) +
        " = " +
        fmt(result) +
        "%." +
        (inverse
          ? " The currency percentage was quoted as " +
            symbol +
            " per dollar, so its growth factor goes in the denominator."
          : "") +
        " A starting $100 would be worth $" +
        fmt(100 + result) +
        " before fees, taxes or separate distributions.",
    };
  }
  return null;
}
function purchasingPower(q) {
  if (
    !/\b(?:purchasing power|real (?:income|wage|salary|pay|raise|return))\b/i.test(
      q,
    ) ||
    /\b(?:tax|fees?|dividends?|monthly.+annual|annual.+monthly|year.+month|month.+year|expected|forecast)\b/i.test(
      q,
    )
  )
    return null;
  const nominal =
    q.match(
      new RegExp(
        "\\b(?:nominal (?:wages?|pay|salary|income|return)|wages?|pay|salary|income|investment)\\s+" +
          direction +
          "(?: by)?\\s+" +
          number +
          "\\s*%",
        "i",
      ),
    ) ||
    q.match(
      new RegExp(
        "\\b" +
          number +
          "\\s*%\\s+(?:nominal )?(pay raise|raise|salary increase)\\b",
        "i",
      ),
    );
  const prices = q.match(
    new RegExp(
      "\\b(?:prices?|CPI|price level)\\s+" +
        direction +
        "(?: by)?\\s+" +
        number +
        "\\s*%",
      "i",
    ),
  );
  const rate =
    q.match(
      /\b(inflation|deflation)(?:\s+(?:is|was|of|at|ran at))?\s*([−-]?\d+(?:\.\d+)?)\s*%/i,
    ) || q.match(/(\d+(?:\.\d+)?)\s*%\s+(inflation|deflation)\b/i);
  if (!nominal || (!prices && !rate)) return null;
  const n =
    (/^\d/.test(nominal[1])
      ? Number(nominal[1])
      : signed(nominal[1], nominal[2])) / 100;
  const label = rate && (/^\d/.test(rate[1]) ? rate[2] : rate[1]);
  const amount =
    rate && Number((/^\d/.test(rate[1]) ? rate[1] : rate[2]).replace("−", "-"));
  if (label && /^defl/i.test(label) && amount < 0) return null;
  const i =
    (prices
      ? signed(prices[1], prices[2])
      : /^defl/i.test(label)
        ? -amount
        : amount) / 100;
  if (!Number.isFinite(n) || !Number.isFinite(i) || i <= -1 || n < -1)
    return null;
  const factor = (1 + n) / (1 + i),
    real = (factor - 1) * 100;
  const rounded = Number(real.toFixed(2)).toLocaleString("en-US", {
    maximumFractionDigits: 2,
  });
  if (strictFormat.test(q)) return { answer: fmt(real) + "%" };
  return {
    answer:
      "Purchasing power changed by about " +
      rounded +
      "%. Divide the growth in nominal money by the growth in prices over the same period.\n\n(" +
      fmt(1 + n) +
      " ÷ " +
      fmt(1 + i) +
      " − 1) × 100 ≈ " +
      rounded +
      "%. A starting $100 of purchasing power becomes $" +
      (100 * factor).toFixed(2) +
      " in starting-period dollars.",
  };
}

function etfPremium(q) {
  if (
    !/\bETF\b/i.test(q) ||
    !/\b(?:premium|discount)\b/i.test(q) ||
    !/\b(?:NAV|net asset value)\b/i.test(q)
  )
    return null;
  if (
    /\b(?:assets under management|total (?:net )?assets|fee|tax|spread|yesterday|last week|prior day|million|billion|euros?|yen|pounds?|CAD|AUD|HKD|when does|why)\b/i.test(
      q,
    )
  )
    return null;
  const price = q.match(
    /\b(?:market price|share price|trades? at|trading at|market price per share)(?:\s+(?:of|is|was|equals))?\s*[:=]?\s*(?:USD\s*|\$\s*)(\d+(?:\.\d+)?)/i,
  );
  const nav = q.match(
    /\b(?:NAV|net asset value)(?:\s+per share)?(?:\s+(?:of|is|was|equals))?\s*[:=]?\s*(?:USD\s*|\$\s*)(\d+(?:\.\d+)?)/i,
  );
  if (!price || !nav || Number(nav[1]) <= 0) return null;
  const p = Number(price[1]),
    v = Number(nav[1]),
    value = (p / v - 1) * 100;
  if (strictFormat.test(q)) {
    const requestsDiscount = /\bdiscount\b/i.test(q) && !/\bpremium\b/i.test(q);
    return { answer: fmt(requestsDiscount ? -value : value) + "%" };
  }
  const name = value > 0 ? "premium" : value < 0 ? "discount" : "at NAV";
  return {
    answer:
      value === 0
        ? "The ETF trades at NAV. The premium or discount is 0%."
        : "The ETF trades at a " +
          fmt(Math.abs(value)) +
          "% " +
          name +
          ".\n\n(Market price − NAV per share) ÷ NAV per share × 100 = (" +
          fmt(p) +
          " − " +
          fmt(v) +
          ") ÷ " +
          fmt(v) +
          " × 100 = " +
          fmt(value) +
          "%. The comparison assumes both per-share values are in the same currency and measured at comparable times.",
  };
}

// A quoted spread compares two sides of the same supplied quote.
export function financeMath(q) {
  if (
    typeof q !== "string" ||
    q.length > 850 ||
    /\b(?:my notes|the file|according to|using the attached|from the (?:document|passage)|quiz me|rewrite|translate|proofread|without calculating|formula only|where did|was this right)\b/i.test(
      q,
    )
  )
    return null;
  const supplied = tradeExercise(q) || securitiesMath(q) || quotedSpread(q);
  if (supplied) return supplied;
  const withoutUnits = q.replace(/(?:u\.s\.|US)/gi, "");
  if ((withoutUnits.match(/\d+(?:\.\d+)?/g) || []).length !== 2) return null;
  return duration(q) || foreignReturn(q) || purchasingPower(q) || etfPremium(q);
}
