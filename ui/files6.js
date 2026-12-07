import { similarity, words } from "./text6.js";
export function pageOrder(n, range) {
  const prior = [];
  for (const part of String(range || "").split(",")) {
    const m = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!m) continue;
    for (let k = Math.max(1, +m[1]); k <= Math.min(n, +(m[2] || m[1])); k++)
      prior.push(k);
  }
  return [
    ...new Set([...prior, ...Array.from({ length: n }, (_, i) => i + 1)]),
  ];
}
// Some PDFs repeat a page label as vertically stacked glyphs in a narrow
// margin. Preserve that label as a unit instead of inserting its letters into
// neighboring sentences, options, or numbers.
export function readingOrder(items,width){
 const runs=new Map();
 for(const it of items){
  const t=String(it.str||"").replace(/\s+/gu,""),x=it.transform?.[4];
  if(!t || !/^[\p{Lu}\d./-]{1,3}$/u.test(t) || !(x<width*.045 || x>width*.955) || !it.fontName)continue;
  const k=it.fontName+"|"+Math.round(x/2),list=runs.get(k)||[];list.push(it);runs.set(k,list);
 }
 const marked=new Set(),labels=[];
 for(const group of runs.values()){
  if(group.length<5 || new Set(group.map(t=>Math.round(t.transform[5]))).size<5)continue;
  const value=group.map(it=>it.str.replace(/\s+/gu,"")).join("");
  const copies=items.filter(it=>it.fontName===group[0].fontName && it.str?.trim()===value);
  if(!copies.length)continue;
  for(const item of [...group,...copies])marked.add(item);
  for(let i=0;i<=copies.length;i++)labels.push(value);
 }
 const body=pageTextOrder(marked.size?items.filter(i=>!marked.has(i)):items,width);
 return labels.length?[body,...labels].join("\n"):body;
}
// PDF text runs carry the baseline and size of subscripts and superscripts.
// Attach adjoining digits to their own symbol before grouping the row.
function inlineScripts(items) {
 const out=[],digits=["₀₁₂₃₄₅₆₇₈₉","⁰¹²³⁴⁵⁶⁷⁸⁹"];
 for(const item of items){
  const token=String(item.str||"").trim();if(!token)continue;
  const prev=out.at(-1),height=item.height||Math.abs(item.transform[3]);
  if(prev && /^\d{1,3}$/u.test(token) && /[\p{L}\p{N})]$/u.test(prev.str.trimEnd())){
   const base=prev.height||Math.abs(prev.transform[3]);
   const dy=item.transform[5]-prev.transform[5],gap=item.transform[4]-(prev.transform[4]+prev.width);
   if(base>0 && height>=base*.48 && height<=base*.88 && Math.abs(dy)>=base*.08 && Math.abs(dy)<=base*.72 && gap>=-base*.15 && gap<=base*.15){
    const script=[...token].map(d=>digits[Number(dy>0)][Number(d)]).join("");
    out[out.length-1]={...prev,str:prev.str.trimEnd()+script,width:item.transform[4]+item.width-prev.transform[4]};continue;
   }
  }
  out.push(item);
 }
 return out;
}
function pageTextOrder(items, width) {
  const lines = [];
  for (const it of inlineScripts(items)) {
    const x = it.transform[4],
      y = it.transform[5],
      height = Math.abs(it.height || it.transform[3] || 10),
      right = x + (it.width || 0);
    let l = lines.find(
      (v) =>
        Math.abs(v.y - y) < Math.max(2, Math.min(v.h, height) * 0.38) &&
        x < v.right + width * 0.07 &&
        right > v.left - width * 0.07,
    );
    if (!l) {
      l = { left: x, right, y, h: height, items: [] };
      lines.push(l);
    }
    l.left = Math.min(l.left, x);
    l.right = Math.max(l.right, right);
    l.items.push({ x, right, s: it.str });
  }
  for (const l of lines) {
    const row = l.items.sort((a, b) => a.x - b.x);
    l.text = row
      .map(
        (v, i) =>
          (i && v.x - row[i - 1].right > Math.max(14, l.h * 1.55)
            ? "   "
            : i
              ? " "
              : "") + v.s,
      )
      .join("")
      .trim();
  }
  const bands = [];
  for (const l of lines) {
    let r = bands.find((b) => Math.abs(b.y - l.y) < Math.max(2, l.h * 0.32));
    if (!r) {
      r = { y: l.y, parts: [] };
      bands.push(r);
    }
    r.parts.push(l);
  }
  const numeric = bands.filter(
    (b) =>
      b.parts.length >= 2 &&
      b.parts
        .slice(1)
        .some((x) => /^(?:[$€£]?[-+]?\d[\d,.% ]*|[-–])$/.test(x.text.trim())),
  );
  if (numeric.length >= 2 && numeric.length >= bands.length * 0.35)
    return bands
      .sort((a, b) => b.y - a.y)
      .map((b) =>
        b.parts
          .sort((a, b) => a.left - b.left)
          .map((x) => x.text)
          .join("   "),
      )
      .join("\n");
  const left = lines.filter(
    (l) => l.right <= width * 0.55 && l.left < width * 0.37,
  );
  const right = lines.filter((l) => l.left >= width * 0.48);
  const cols =
    left.length >= 2 &&
    right.length >= 2 &&
    left.some((a) => right.some((b) => Math.abs(b.y - a.y) < a.h * 1.8));
  const order = (arr) =>
    arr
      .slice()
      .sort((a, b) => (Math.abs(b.y - a.y) < 2 ? a.left - b.left : b.y - a.y));
  if (!cols)
    return order(lines)
      .map((l) => l.text)
      .join("\n");
  const full = lines.filter((l) => !left.includes(l) && !right.includes(l));
  const out = [];
  let upper = Infinity;
  for (const edge of [...order(full), { y: -Infinity }]) {
    for (const col of [left, right])
      out.push(
        ...order(col.filter((l) => l.y < upper && l.y >= edge.y)).map(
          (l) => l.text,
        ),
      );
    if (edge.text) out.push(edge.text);
    upper = edge.y;
  }
  return out.join("\n");
}
export function continuedTables(blocks) {
  let prior = null;
  return blocks.map((b) => {
    const lines = b.text.split("\n"),
      found = lines.findIndex(
        (l) =>
          /\s\|\s|\t| {3,}/.test(l) && /[A-Za-z]/.test(l) && l.length < 250,
      );
    const head = found >= 0 ? lines[found].trim() : null;
    const rows = lines.filter(
      (l) =>
        /\d/.test(l) &&
        (/\||\t| {2,}/.test(l) ||
          /^\S+(?:\s+[-+]?[\d,.%]+){2,}$/.test(l.trim())),
    );
    if (
      prior &&
      rows.length &&
      b.page === prior.page + 1 &&
      (head === prior.head || (!head && rows.length >= 2))
    ) {
      if (head === prior.head) lines.splice(found, 1);
      b = {
        ...b,
        text:
          "Table continued from p. " +
          prior.start +
          " · " +
          prior.head +
          "\n" +
          lines.join("\n"),
        tableHeader: prior.head,
      };
      prior.page = b.page;
    } else
      prior =
        head && rows.length ? { head, page: b.page, start: b.page } : null;
    return b;
  });
}
export function footnotes(text) {
  const map = new Map();
  for (const m of text.matchAll(
    /(?:^|\n)\s*(?:Footnote\s+|\[)(\d{1,3})(?:\]|[.:])?\s+([^\n]+)/gi,
  ))
    map.set(m[1], m[2]);
  for (const m of text.matchAll(/(?:^|\n)(\d{1,2})[.)]\s+([A-Z][^\n]{10,})/g))
    if (new RegExp("\\[" + m[1] + "\\]|[\\p{L}][⁰¹²³⁴⁵⁶⁷⁸⁹]", "u").test(text))
      map.set(m[1], m[2]);
  return [...map].map(([n, body]) => ({ n, body }));
}
export async function pdfInfo(pdf) {
  const labels = await pdf.getPageLabels?.().catch(() => null);
  const nodes = await pdf.getOutline?.().catch(() => null);
  const toc = [];
  async function walk(list) {
    for (const n of list || []) {
      let dest =
        typeof n.dest === "string"
          ? await pdf.getDestination(n.dest).catch(() => null)
          : n.dest;
      if (Array.isArray(dest)) {
        const idx = Number.isInteger(dest[0])
          ? dest[0]
          : await pdf.getPageIndex(dest[0]).catch(() => -1);
        if (idx >= 0) toc.push({ name: n.title, page: idx + 1 });
      }
      if (toc.length < 400) await walk(n.items);
    }
  }
  await walk(nodes);
  return { labels: labels || [], toc };
}
export function guessedLabel(content) {
  const n = content.items
    .filter((x) => x.str?.trim())
    .filter((x) =>
      /^(?:page\s+)?(?:[ivxlcdm]{1,7}|\d{1,4})$/i.test(x.str.trim()),
    );
  if (!n.length) return "";
  const ys = content.items
    .filter((x) => x.transform)
    .map((x) => x.transform[5]);
  const top = Math.max(...ys),
    bottom = Math.min(...ys);
  const v = n.find(
    (x) =>
      Math.abs(x.transform[5] - bottom) < 3 ||
      Math.abs(x.transform[5] - top) < 3,
  );
  return v?.str.trim().replace(/^page\s+/i, "") || "";
}
export function precedents(sheets, worksheet, ref) {
  const aliases = new Map(sheets.map((s) => [s.name.toLowerCase(), s]));
  const out = [],
    seen = new Set();
  const expand = (start, end) => {
    if (!end) return [start];
    const point = (x) => {
      const m = x.match(/^([A-Z]+)(\d+)$/);
      return [
        [...m[1]].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0),
        +m[2],
      ];
    };
    const [a, r] = point(start),
      [b, q] = point(end);
    if ((Math.abs(a - b) + 1) * (Math.abs(r - q) + 1) > 200)
      throw Error("Choose a formula range with at most 200 cells at a time.");
    const list = [];
    for (let i = Math.min(r, q); i <= Math.max(r, q); i++)
      for (let c = Math.min(a, b); c <= Math.max(a, b); c++) {
        let j = c,
          n = "";
        while (j) {
          j--;
          n = String.fromCharCode(65 + (j % 26)) + n;
          j = Math.floor(j / 26);
        }
        list.push(n + i);
      }
    return list;
  };
  function visit(sheet, cell, depth) {
    const name = sheet + "!" + cell;
    const s = aliases.get(sheet.toLowerCase());
    const row = s?.cells.find((c) => c.ref === cell);
    out.push(
      "  ".repeat(depth) +
        name +
        " = " +
        (row?.display || "(blank)") +
        (row?.formula ? "  " + row.formula : ""),
    );
    if (seen.has(name) || depth > 9 || !row?.formula || out.length >= 250)
      return;
    seen.add(name);
    for (const m of row.formula
      .replace(/"[^"]*"/g, "")
      .matchAll(
        /(?:(?:'((?:[^']|'')+)'|([A-Za-z_][A-Za-z0-9_.]*))!)?\$?([A-Z]{1,3})\$?([1-9]\d*)(?::\$?([A-Z]{1,3})\$?([1-9]\d*))?(?![A-Za-z0-9_(])/g,
      )) {
      const target = m[1]?.replaceAll("''", "'") || m[2] || sheet;
      for (const p of expand(m[3] + m[4], m[5] ? m[5] + m[6] : null)) {
        if (out.length >= 250) break;
        visit(target, p, depth + 1);
      }
    }
  }
  if (
    !aliases.has(worksheet.toLowerCase()) ||
    !/^[A-Z]{1,3}[1-9]\d*$/.test(ref)
  )
    throw Error("Choose a worksheet and cell address.");
  visit(worksheet, ref, 0);
  return out.join("\n");
}
export function rowTotals(sheet, col) {
  const column = col.trim().toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(column))
    throw Error("Enter one column, for example B.");
  const cells = sheet.cells.filter(
    (c) => c.ref.match(/^[A-Z]+/)?.[0] === column,
  );
  if (!cells.some((c) => Number.isFinite(c.n) || c.issue))
    throw Error("No numeric cells in this column.");
  const subtotal = (label, rows) => {
    const errors = rows.filter((c) => c.issue);
    if (errors.length)
      return (
        label +
        " total unavailable. Check " +
        errors
          .slice(0, 6)
          .map((c) => c.ref)
          .join(", ") +
        (errors.length > 6 ? " and " + (errors.length - 6) + " more" : "") +
        " for errors or formulas without a saved result."
      );
    const values = rows.filter((c) => Number.isFinite(c.n));
    let sum = 0,
      adjust = 0;
    for (const { n } of values) {
      const t = sum + n;
      adjust += Math.abs(sum) >= Math.abs(n) ? sum - t + n : n - t + sum;
      sum = t;
    }
    const value = sum + adjust;
    if (!Number.isFinite(value))
      return label + " total exceeds the calculator’s number range.";
    const output = Number(value.toPrecision(15));
    if (label === "Hidden/filtered contribution")
      return label + ": " + output + " (" + values.length + " rows).";
    return (
      label +
      " " +
      values.length +
      (label === "All" ? " numeric rows: " : " rows: ") +
      output +
      "."
    );
  };
  return [
    subtotal("All", cells),
    subtotal(
      "Visible",
      cells.filter((c) => !c.hidden),
    ),
    subtotal(
      "Hidden/filtered contribution",
      cells.filter((c) => c.hidden),
    ),
  ].join("\n");
}
export function scatterData(sheet, x, y) {
  const cols = new Map();
  for (const c of sheet.cells) {
    const m = c.ref.match(/^([A-Z]+)(\d+)$/);
    if (!m) continue;
    if (!cols.has(m[2])) cols.set(m[2], {});
    cols.get(m[2])[m[1]] = c;
  }
  return [...cols.entries()]
    .filter(([, r]) => Number.isFinite(r[x]?.n) && Number.isFinite(r[y]?.n))
    .map(([row, r]) => ({
      x: r[x].n,
      y: r[y].n,
      row,
      label: sheet.name + " row " + row,
    }));
}
export function alignSlides(slides, segments) {
  return slides.map((slide) => {
    const scored = segments
      .map((v) => ({ v, score: similarity(slide.text, v.text) }))
      .sort((a, b) => b.score - a.score);
    return {
      slide: slide.anchor || slide.name || "Slide",
      match: scored[0]?.score > 0.1 ? scored[0].v : null,
    };
  });
}
export function citeLocation(doc, printed) {
  const i = (doc.labels || []).findIndex(
    (label) =>
      String(label).trim().toLowerCase() ===
      String(printed).trim().toLowerCase(),
  );
  return i < 0 ? null : i + 1;
}
