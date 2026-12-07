const numberWords = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  ten: "10",
  twenty: "20",
  thirty: "30",
};
function tenors(question) {
  const raw = question
    .toLowerCase()
    .replace(
      /\b(one|two|three|four|five|six|seven|ten|twenty|thirty)\b/g,
      (w) => numberWords[w],
    );
  const matches = [
    ...raw.matchAll(
      /\b(\d+(?:\.\d+)?)\s*[- ]?\s*(years?|yrs?|yr|y|months?|mos?|m)\b/g,
    ),
  ];
  return matches.map((m) => ({
    key: m[1] + (m[2].startsWith("y") ? "y" : "m"),
    index: m.index,
    end: m.index + m[0].length,
  }));
}
const pretty = (k) =>
  k.slice(0, -1) + "-" + (k.endsWith("y") ? "year" : "month");
const fmt = (x) =>
  Number(x.toFixed(4)).toLocaleString("en-US", { maximumFractionDigits: 4 });
const show = (v) => Number(v).toFixed(2) + "%";
export function curveEvidence(row, q) {
  const v = { ...row.details.values };
  if (v["2y"] == null) v["2y"] = v.two;
  if (v["10y"] == null) v["10y"] = v.ten;
  const stamp = row.details.period;
  const requested = tenors(q),
    unique = [...new Set(requested.map((t) => t.key))];
  const supplied = (k) => Number.isFinite(v[k]);
  const missing = unique.filter((k) => !supplied(k));
  if (missing.length)
    return (
      "The U.S. Treasury curve saved for " +
      stamp +
      " has no " +
      missing.map(pretty).join(" or ") +
      " value. A spread involving an unavailable maturity cannot be verified."
    );
  let pair = null;
  const wantsSpread =
    /\b(?:spread|minus|subtract|difference|gap|inversion|inverted|slope|versus|vs\.?)\b/i.test(
      q,
    ) || /2s10s|10s2s|3m10y/i.test(q);
  if (unique.length === 2 && wantsSpread) {
    const first = requested[0],
      second = requested.find((x) => x.key !== first.key);
    const between = q.slice(first.end, second.index);
    if (/\bfrom\b/i.test(between) && /subtract/i.test(q))
      pair = [second.key, first.key];
    else if (/\bminus\b|−|\s-\s|less (?:the )?/i.test(between))
      pair = [first.key, second.key];
    else {
      const months = (k) => parseFloat(k) * (k.endsWith("y") ? 12 : 1);
      pair = [...unique].sort((a, b) => months(b) - months(a));
    }
  }
  if (!pair && /\b2s10s\b|\b10s2s\b/i.test(q)) pair = ["10y", "2y"];
  if (!pair && /\b3m10y\b/i.test(q)) pair = ["10y", "3m"];
  if (pair && pair.every(supplied)) {
    const [a, b] = pair,
      spread = Number(((v[a] - v[b]) * 100).toFixed(4));
    return (
      "On " +
      stamp +
      ", the U.S. Treasury reported " +
      show(v[a]) +
      " for the " +
      pretty(a) +
      " and " +
      show(v[b]) +
      " for the " +
      pretty(b) +
      ". The " +
      pretty(a) +
      " minus " +
      pretty(b) +
      " spread was (" +
      v[a].toFixed(2) +
      " − " +
      v[b].toFixed(2) +
      ") × 100 = " +
      fmt(spread) +
      " basis points."
    );
  }
  if (unique.length)
    return (
      "On " +
      stamp +
      ", U.S. Treasury par yields were " +
      unique.map((k) => pretty(k) + " " + show(v[k])).join(", ") +
      "."
    );
  return row.text;
}
