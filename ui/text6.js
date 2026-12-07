export const sentences = (s) =>
  String(s || "")
    .match(/[^.!?\n]+(?:[.!?]+(?=\s|$)|$)|[^.!?\n]+/g)
    ?.map((x) => x.trim())
    .filter(Boolean) || [];
export const words = (s) =>
  String(s || "")
    .toLowerCase()
    .match(/[\p{L}\d][\p{L}\d'-]*/gu) || [];
const ignore = new Set(
  "a an as at the some is to and from their these study those with for how then this on who into which where will be what of that can was your there were have are it more than".split(
    " ",
  ),
);
export function tokens(s) {
  return new Set(words(s).filter((w) => w.length > 2 && !ignore.has(w)));
}
export function similarity(a, b) {
  const x = tokens(a),
    y = tokens(b);
  if (!x.size || !y.size) return 0;
  return [...x].filter((t) => y.has(t)).length / Math.sqrt(x.size * y.size);
}
export const passages = (docs) =>
  docs.flatMap((d) =>
    (d.chunks || []).map((c, i) => ({
      name: d.name,
      blob: d.blob,
      page: c.page,
      anchor: c.anchor,
      section: c.section || i + 1,
      text: c.text,
    })),
  );
export const locator = (r) =>
  r.name + " · " + (r.anchor || "page " + (r.page || r.section || 1));
export function ranked(s, rows, n = 6) {
  return rows
    .map((r) => ({ r, k: similarity(s, r.text) }))
    .sort((a, b) => b.k - a.k)
    .slice(0, n)
    .map((x) => x.r);
}
export function sourceLabels(answer, refs) {
  return sentences(answer)
    .filter((s) => !/^\[\d+\]$/.test(s))
    .map((s, index, arr) => {
      const ids = [...s.matchAll(/\[(\d+)\]/g)].map((m) => +m[1] - 1);
      const next = arr[index + 1];
      if (next?.match(/^\[\d+\]/)) ids.push(+next.match(/^\[(\d+)\]/)[1] - 1);
      const norm = (v) => words(v).join(" ");
      const quote = refs.find(
        (r) =>
          norm(s).length > 15 &&
          norm(r.text).includes(norm(s.replace(/\[\d+\]/g, ""))),
      );
      const evidence = quote || ids.map((i) => refs[i]).find(Boolean) || null;
      const kind = quote
        ? "Direct source wording"
        : /\b(for example|imagine|suppose|consider a hypothetical|made-up|illustrative example)\b/i.test(
              s,
            )
          ? "Teaching example"
          : evidence
            ? "Interpretation of cited evidence"
            : "Model explanation without a direct citation";
      return { s, kind, evidence };
    });
}
export function requests(q) {
  const list = [];
  for (const [label, pattern, check] of [
    [
      "explanation",
      /\b(explain|explanation|why)\b/i,
      /\b(because|means|therefore|so|when|as a result|since|if)\b/i,
    ],
    ["graph", /\b(graph|plot|draw)\b/i, null],
    [
      "examples",
      /\bexamples?\b/i,
      /\b(example|imagine|suppose|for instance|e\.g\.)\b|\d+[.)]\s/gi,
    ],
    [
      "comparison",
      /\b(compare|contrast|difference between)\b/i,
      /\b(both|unlike|whereas|while|difference|compared|however)\b/i,
    ],
    [
      "calculation",
      /\b(calculate|compute|show the math)\b/i,
      /[=×÷]|\d+\s*[+*/-]\s*\d+/,
    ],
    ["citation", /\b(cite|citations?|source it)\b/i, /\[\d+\]|page\s+\d+/i],
    ["table", /\b(table|tabulate)\b/i, /\|.+\||\t/],
    ["summary", /\b(summarize|summary)\b/i, /\S/],
  ])
    if (pattern.test(q)) {
      let count = 1;
      if (label === "examples") {
        const m = q.match(/(\d+|two|three|four|five)\s+examples/i);
        if (m)
          count =
            Number(m[1]) ||
            { two: 2, three: 3, four: 4, five: 5 }[m[1].toLowerCase()] ||
            1;
      }
      list.push({ label, count, check });
    }
  return list;
}
export function audit(q, answer, visual) {
  return requests(q).map((x) => {
    const hits =
      x.label === "graph"
        ? Number(!!visual || /\b(?:data:image|<svg)\b/.test(answer))
        : (answer.match(x.check) || []).length;
    return { label: x.label, ok: hits >= x.count, count: x.count };
  });
}
export function stale(t, docs) {
  return (t.refs || [])
    .map((r) => {
      const d = docs.find((x) => x.name === r.name);
      if (!r.blob || r.public || d?.blob === r.blob) return null;
      if (!d) return r;
      const passage = (r.quote || r.text || "").trim();
      return passage && !(d.chunks || []).some((c) => c.text.includes(passage))
        ? r
        : null;
    })
    .filter(Boolean);
}
export function scopeCheck(claim, evidence) {
  const results = [];
  const years = (s) => s.match(/\b(?:19|20)\d{2}\b/g) || [];
  const countries = (s) =>
    s.match(
      /\b(?:United States|United Kingdom|Vietnam|Canada|California|New York|Japan|China|France|Germany|India|EU|US|worldwide|globally)\b/gi,
    ) || [];
  const groups = (s) =>
    s.match(
      /\b(?:adults|students|children|households|firms|workers|voters|patients|all people|everyone)\b/gi,
    ) || [];
  for (const [name, find] of [
    ["year", years],
    ["place", countries],
    ["population", groups],
  ]) {
    const a = find(claim),
      b = find(evidence).map((x) => x.toLowerCase());
    for (const v of a)
      if (!b.includes(v.toLowerCase()))
        results.push(
          "Check the " +
            name +
            " “" +
            v +
            "”. The selected evidence " +
            (b.length ? "names " + b.join(", ") : "does not identify it") +
            ".",
        );
  }
  return results;
}
export function causal(claim, ev) {
  if (
    /\b(cause[ds]?|causing|led to|results? in|drives?|produced|proves?)\b/i.test(
      claim,
    ) &&
    /\b(association|associated|correlat\w*|observational|survey|coincid\w*|linked)\b/i.test(
      ev,
    ) &&
    !/\b(randomly assigned|randomized experiment|causal identification)\b/i.test(
      ev,
    )
  )
    return "The claim uses causal wording. The passage describes an association. What separates this explanation from confounding or reverse causality?";
  return "";
}
export function premise(q) {
  if (
    /\b(?:why does|how can|how does|why would|how come|explain why) (?:a |the )?binding price ceiling (?:usually |always )?(?:cause[s]?|creat(?:e|es)|lead[s]? to|result[s]? in) (?:a |an? market )?surplus\b/i.test(
      q,
    ) &&
    !/\b(?:not|unless|rather than|instead of)\b/i.test(q)
  )
    return "Check the premise first. In the usual supply-and-demand model, a binding price ceiling is below equilibrium. Buyers want more than sellers offer, creating a shortage. A binding price floor can create a surplus.";
  return "";
}
export function differences(a, b) {
  const rows = (s) =>
    s
      .split(/\n+|(?<=[.!?])\s+(?=[A-Z])/)
      .map((s) => s.trim())
      .filter(Boolean);
  const old = rows(a),
    fresh = rows(b),
    seen = new Set(fresh);
  return {
    removed: old.filter((s) => !seen.has(s)),
    added: fresh.filter((s) => !old.includes(s)),
  };
}
export function revisionRows(a, b) {
  const left = a.split(/\n\s*\n/),
    right = b.split(/\n\s*\n/),
    used = new Set(),
    out = [];
  for (const v of right) {
    let best = -1,
      score = -1;
    left.forEach((s, i) => {
      const k = similarity(s, v) + (s === v ? 1 : 0);
      if (!used.has(i) && k > score) {
        best = i;
        score = k;
      }
    });
    if (score < 0.12) best = -1;
    if (best >= 0) used.add(best);
    out.push({ prior: best >= 0 ? left[best] : "", next: v });
  }
  left.forEach((s, i) => {
    if (!used.has(i)) out.push({ prior: s, next: "" });
  });
  return out;
}
export function outline(draft) {
  return draft
    .split(/\n\s*\n/)
    .filter((s) => s.trim())
    .map((p, i) => ({
      index: i + 1,
      text: p.trim(),
      lead: sentences(p)[0] || p,
      role: /\b(however|critics|objection|opponents)\b/i.test(p)
        ? "Counterargument"
        : /\b(in conclusion|ultimately|taken together)\b/i.test(p)
          ? "Conclusion"
          : /[“"]|\baccording to\b/i.test(p)
            ? "Evidence"
            : i === 0
              ? "Opening"
              : "Development",
    }));
}
export function bibliography(text) {
  const [body, refs] = text.split(
    /\n\s*(?:works cited|references|bibliography)\s*\n/i,
  );
  if (!refs)
    throw Error(
      "Include a References or Works Cited heading before the entries.",
    );
  const lines = refs.split(/\n/).filter((s) => s.trim()),
    cites = [
      ...body.matchAll(
        /\(([\p{Lu}][\p{L}'-]+)(?:\s+et al\.)?(?:,?\s+(?:\d{4}[a-z]?|p{1,2}\.?|\d+))[^)]*\)/gu,
      ),
    ].map((m) => m[1]);
  const found = (s) =>
    cites.some((c) => s.toLowerCase().startsWith(c.toLowerCase()));
  return [
    "Citations without a matching entry: " +
      (cites
        .filter(
          (c) =>
            !lines.some((l) => l.toLowerCase().startsWith(c.toLowerCase())),
        )
        .join(", ") || "none found"),
    "Entries without a matching parenthetical citation: " +
      (lines.filter((l) => !found(l)).join("\n") || "none found"),
  ].join("\n\n");
}
export function cite(style, author, title, publisher, year, url) {
  const fields = { author, title, publisher, year };
  const missing = Object.keys(fields).filter((k) => !fields[k]?.trim());
  if (missing.length)
    return (
      "Missing publication details: " +
      missing.join(", ") +
      ". Confirm them before using this entry."
    );
  return style === "APA"
    ? author +
        ". (" +
        year +
        "). " +
        title +
        ". " +
        publisher +
        "." +
        (url ? " " + url : "")
    : author +
        ". " +
        title +
        ". " +
        publisher +
        ", " +
        year +
        "." +
        (url ? " " + url + "." : "");
}
export function examPlan(names, end, minutes, start = new Date()) {
  const date = new Date(end + "T12:00:00");
  const now = new Date(start);
  now.setHours(12, 0, 0, 0);
  const days = Math.round((date - now) / 86400000);
  const topics = names
    .split(/\n|,/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (
    !topics.length ||
    !Number.isFinite(days) ||
    days < 1 ||
    days > 730 ||
    !(minutes > 0)
  )
    throw Error(
      "Choose future exam date, at least one chapter and your available daily minutes.",
    );
  return Array.from(
    {
      length: Math.min(
        days,
        topics.length + Math.min(3, Math.max(0, days - topics.length)),
      ),
    },
    (_, i, arr) => {
      const n = Math.min(days, topics.length + 3),
        d = new Date(now);
      d.setDate(d.getDate() + Math.floor((i * days) / n));
      const selected =
        days < topics.length
          ? topics.filter(
              (_, j) => Math.floor((j * days) / topics.length) === i,
            )
          : [topics[i] || "Mixed review and missed questions"];
      return (
        d.toLocaleDateString() +
        " · " +
        minutes +
        " min · " +
        selected.join(" and ")
      );
    },
  ).join("\n");
}
export function nextReview(card, correct, sure, now = Date.now()) {
  const old = card.interval || 0;
  const interval =
    correct && sure ? Math.min(120, Math.max(2, old * 2)) : correct ? 1 : 0.25;
  return { ...card, interval, due: now + interval * 86400000, correct, sure };
}
export function textRedactor(terms=""){
  const names=[...new Set(terms.normalize("NFC").split(/\r?\n/).map(s=>s.trim()).filter(Boolean))].sort((a,b)=>b.length-a.length);
  const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/\s+/g,"\\s+");
  const pattern=names.length?new RegExp("(?<![\\p{L}\\p{M}\\p{N}_])(?:"+names.map(escape).join("|")+")(?![\\p{L}\\p{M}\\p{N}_])","giu"):null;
  return value=>{
    let s=String(value).normalize("NFC").replace(/[\p{L}\p{M}\p{N}._%+'-]+@[\p{L}\p{M}\p{N}.-]+\.[\p{L}\p{M}]{2,}/gu,"[email]")
      .replace(/\b(?:N\d{8}|(?:student\s*(?:id|number)[:# ]+)[A-Za-z0-9-]{5,})\b/gi,"[student ID]");
    return pattern?s.replace(pattern,"[redacted]"):s;
  };
}
export const redact=(value,terms)=>textRedactor(terms)(value);
export function quizPack(questions) {
  const escape = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const items = questions
    .map(
      (q, i) =>
        "<fieldset><legend>" +
        escape(i + 1 + ". " + q.prompt) +
        "</legend>" +
        q.options
          .map(
            (o, j) =>
              '<label><input type="radio" name="q' +
              i +
              '" value="' +
              j +
              '"> ' +
              escape(o) +
              "</label>",
          )
          .join("") +
        "<output></output></fieldset>",
    )
    .join("");
  const keys = questions.map((q) => Number(q.correct));
  return (
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src ' +
    "'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'" +
    '"><title>TD Desk practice</title><style>body{max-width:48rem;margin:3rem auto;font:18px system-ui}fieldset{margin:1rem 0}label,output{display:block;padding:.35rem}</style><h1>Practice set</h1>' +
    items +
    '<button id="grade">Check my answers</button><output id="score"></output><script>document.querySelector("#grade").onclick=()=>{const k=' +
    JSON.stringify(keys) +
    ',f=document.querySelectorAll("fieldset");let score=0;f.forEach((e,i)=>{const c=e.querySelector("input:checked");const ok=c&&Number(c.value)===k[i];if(ok)score++;e.querySelector("output").textContent=ok?"Correct":"Correct answer: "+e.querySelectorAll("label")[k[i]].textContent});document.querySelector("#score").textContent=score+" of "+k.length+" correct"};</script>'
  );
}
