import { textRedactor } from "./text6.js";
import { marketRules } from "./graph-plans.js";
import { rateAt } from "./learning-core.js";
const el = (n, s) => {
  const a = document.createElement(n);
  if (s) a.textContent = s;
  return a;
};
export function sharePicker(parent, chat, onchange) {
  parent.replaceChildren();
  const selections = [];
  function option(text, on = true) {
    const l = el("label"),
      c = el("input");
    c.type = "checkbox";
    c.checked = on;
    c.onchange = onchange;
    l.append(c, document.createTextNode(text));
    return { l, c };
  }
  const only = option("Share drawings only", false);
  if (chat.turns.some((t) => t.visual)) parent.append(only.l);
  for (const [i, t] of chat.turns.entries()) {
    const main = option(i + 1 + ". " + t.question.slice(0, 90));
    const row = el("div");
    row.append(main.l);
    let fig = null;
    if (t.visual) {
      fig = option("Include drawing " + (i + 1));
      row.append(fig.l);
    }
    let refs = null;
    if (t.refs?.length || t.selection?.kind === "source") {
      refs = option("Include selected source excerpts for this reply", false);
      row.append(refs.l);
    }
    parent.append(row);
    selections.push({ main: main.c, fig: fig?.c, refs: refs?.c, t });
  }
  const mask = option("Redact emails, student IDs and names", false),
    names = el("textarea");
  names.placeholder = "Names to hide, one per line";
  names.setAttribute("aria-label", "Names to redact");
  names.disabled = true;
  mask.c.onchange = () => {
    names.disabled = !mask.c.checked;
    onchange();
  };
  names.oninput = onchange;
  parent.append(mask.l, names);
  const pixelNote=el("small","Text redaction covers the conversation. Any words drawn inside a picture stay visible.");
  if(selections.some(x=>x.t.visual?.layout==="illustration"))parent.append(pixelNote);
  pixelNote.hidden=true;mask.c.addEventListener("change",sync);
  function sync() {
    pixelNote.hidden=!(mask.c.checked && selections.some(x=>x.main.checked && x.fig?.checked && x.t.visual?.layout==="illustration"));
    for (const x of selections) {
      if (x.fig) x.fig.disabled = !x.main.checked;
      if (x.refs) x.refs.disabled = !x.main.checked || only.c.checked;
    }
  }
  only.c.addEventListener("change", sync);
  for (const x of selections)x.fig?.addEventListener("change",sync);
  for (const x of selections) x.main.addEventListener("change", sync);
  sync();
  const selectedRows = () =>
    selections.filter(
      (x) => x.main.checked && (!only.c.checked || x.fig?.checked),
    );
  const heading = () =>
    only.c.checked
      ? "Shared drawings"
      : selections.every((x) => x.main.checked)
        ? chat.title
        : "Selected conversation";
  function selected() {
    const redact = textRedactor(mask.c.checked ? names.value : "");
    function clean(value, key = "") {
      if (!mask.c.checked) return value;
      if (Array.isArray(value)) return value.map((item) => clean(item, key));
      if (value && typeof value === "object")
        return Object.fromEntries(
          Object.entries(value).map(([field, item]) => [
            field,
            clean(item, field),
          ]),
        );
      if (
        typeof value !== "string" ||
        [
          "layout",
          "png",
          "shape",
          "kind",
          "color",
          "scale",
          "pose",
          "prop",
          "motion",
          "facing",
          "speaker",
        ].includes(key)
      )
        return value;
      return redact(value);
    }
    const title = heading();
    const turns = selectedRows().map(({ t, fig, refs }) => {
      const drawing = !!(fig?.checked && t.visual),
        figureOnly = only.c.checked;
      const includeRefs = !!refs?.checked && !figureOnly;
      const out = {
        question: figureOnly ? "" : t.question,
        answer: figureOnly
          ? ""
          : t.visual && !drawing
            ? "Drawing omitted from this copy."
            : t.answer,
        complete: t.complete,
        figureOnly,
        shareRefs: includeRefs
          ? (t.refs || []).map((r) => ({
              name: r.name,
              page: r.page,
              anchor: r.anchor,
              text: r.rawText || r.text,
            }))
          : [],
      };
      if (
        !figureOnly &&
        t.selection &&
        (t.selection.kind !== "source" || includeRefs)
      )
        out.selection = { kind: t.selection.kind, label: t.selection.label, text: t.selection.text };
      if (!figureOnly && t.review?.answer)
        out.review = { answer: t.review.answer, model: t.review.model, complete: t.review.complete };
      if (drawing) {
        out.visual = t.visual;
        if (Number.isFinite(t.marketPrice)) {
          const m = marketRules(t.question),
            p = t.marketPrice;
          if (m) {
            const a = rateAt(m, p);
            out.visual = {
              ...t.visual,
              series: [
                ...t.visual.series,
                {
                  name: "Selected price",
                  points: [
                    [0, p],
                    [Math.max(m.qty, a.d, a.s), p],
                  ],
                },
              ],
              marks: [
                ...t.visual.marks,
                { name: "Qd", x: a.d, y: p },
                { name: "Qs", x: a.s, y: p },
              ],
              takeaway: t.marketReadout || t.visual.takeaway,
            };
          }
        }
      }
      return out;
    });
    return clean({ title, turns });
  }
  selected.title = () =>
    mask.c.checked ? textRedactor(names.value)(heading()) : heading();
  selected.hasTurns = () => selectedRows().length > 0;
  return selected;
}
