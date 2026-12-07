export const el = (tag, txt, cls) => {
  const n = document.createElement(tag);
  if (txt != null) n.textContent = txt;
  if (cls) n.className = cls;
  return n;
};
export function button(text, fn) {
  const n = el("button", text);
  n.type = "button";
  n.onclick = async () => {
    try {
      await fn(n);
    } catch (e) {
      const status =
        n.closest("dialog")?.querySelector("[role=status]") ||
        document.getElementById("status");
      if (status) status.textContent = e.message;
    }
  };
  return n;
}
export const field = (
  key,
  label,
  type = "text",
  value = "",
  options = null,
) => ({ key, label, type, value, options });
export function download(name, body, type) {
  const blob =
    body instanceof Blob
      ? body
      : new Blob([body], { type: type || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob),
    a = el("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
export function statusCard(main, text) {
  const p = el("p", text);
  main.append(p);
  return p;
}
export const printable = (name, body) => {
  const w = window.open("", "_blank");
  if (!w) throw Error("Allow this local tab to open its print preview.");
  const d = w.document;
  d.title = name;
  d.body.replaceChildren();
  for (const [tag, line] of body)
    d.body.append(Object.assign(d.createElement(tag), { textContent: line }));
  w.focus();
  w.print();
};
export function select(label, choices, value) {
  const wrap = el("label", label),
    n = el("select");
  for (const v of choices) {
    const [id, t] = Array.isArray(v) ? v : [v, v];
    n.add(new Option(t, id));
  }
  if (value != null && [...n.options].some((o) => o.value === String(value)))
    n.value = value;
  n.setAttribute("aria-label", label);
  wrap.append(n);
  return { wrap, n };
}
export function panel6(tools, ctx) {
  const d = el("dialog", null, "tools6");
  d.id = "tools6";
  d.setAttribute("aria-labelledby", "tools-title6");
  const bar = el("header"),
    title = el("h2", "Study tools");
  title.id = "tools-title6";
  bar.append(
    title,
    button("Close", () => d.close()),
  );
  const nav = el("div", null, "tool-nav6"),
    filter = el("input");
  filter.type = "search";
  filter.placeholder = "Find a learning tool";
  filter.setAttribute("aria-label", "Find a learning tool");
  const cats = select(
    "Area",
    ["All", ...new Set(tools.map((t) => t.group))],
    "All",
  );
  const choices = el("select");
  choices.setAttribute("aria-label", "Tool");
  nav.append(filter, cats.wrap, choices);
  const form = el("form"),
    body = el("div", null, "tool-result6"),
    status = el("p");
  status.setAttribute("role", "status");
  d.append(bar, nav, form, status, body);
  document.body.append(d);
  let active = null,
    values = {},
    ticket = 0,
    controller = null,
    anchor = null,
    projectAtOpen = "",
    catalog = tools;
  const evaluate = (v) => (typeof v === "function" ? v(ctx, anchor) : v);
  function reset() {
    controller?.abort();
    controller = null;
    ticket++;
    form.replaceChildren();
    body.replaceChildren();
    status.textContent = "";
    values = {};
  }
  function setup(key) {
    reset();
    active = tools.find((t) => t.key === key);
    if (!active) return;
    choices.value = key;
    title.textContent = active.title;
    const caption = el("p", active.detail || "");
    if (caption.textContent) form.append(caption);
    for (const f of active.fields || []) {
      let n, l;
      if (f.type === "select") {
        const s = select(f.label, evaluate(f.options) || [], evaluate(f.value));
        n = s.n;
        l = s.wrap;
      } else {
        l = el("label", f.label);
        n = el(f.type === "area" ? "textarea" : "input");
        if (f.type !== "area") n.type = f.type;
        n.setAttribute("aria-label", f.label);
        if (f.type === "file") {
          if (f.options) n.accept = f.options;
        } else n.value = evaluate(f.value) ?? "";
        if (f.type === "area") n.rows = 4;
        l.append(n);
      }
      values[f.key] = n;
      form.append(l);
    }
    const go = el("button", active.go || "Run");
    go.type = "submit";
    form.append(go);
    if (active.auto) form.requestSubmit();
  }
  function options(id) {
    const q = filter.value.toLowerCase();
    catalog = tools.filter(
      (t) =>
        (cats.n.value === "All" || t.group === cats.n.value) &&
        [t.title, t.detail, t.key].join(" ").toLowerCase().includes(q),
    );
    choices.replaceChildren();
    for (const t of catalog) choices.add(new Option(t.title, t.key));
    setup(catalog.some((t) => t.key === id) ? id : catalog[0]?.key);
  }
  cats.n.onchange = () => options();
  filter.oninput = () => options();
  choices.onchange = () => setup(choices.value);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!active) return;
    controller?.abort();
    controller = new AbortController();
    const local = ++ticket,
      signal = controller.signal;
    const v = Object.fromEntries(
      Object.entries(values).map(([k, n]) => [
        k,
        n.type === "file" ? n.files[0] : n.value,
      ]),
    );
    const box = el("div");
    body.replaceChildren(box);
    status.textContent = "Working on this Mac…";
    try {
      const result = await active.run(
        {
          ...ctx,
          anchor,
          box,
          signal,
          dialog: d,
          open,
          progress: (s) => {
            if (local === ticket) status.textContent = s;
          },
        },
        v,
      );
      if (local !== ticket) return;
      if (result != null) {
        if (typeof result === "string") box.append(el("div", result, "pre6"));
        else if (result instanceof Node) box.append(result);
      }
      status.textContent = "";
    } catch (err) {
      if (local === ticket)
        status.textContent = signal.aborted ? "Stopped." : err.message;
    }
  };
  function open(key, turn = null, group = null) {
    anchor = turn || ctx.turns.at(-1) || null;
    projectAtOpen = ctx.journal.course;
    filter.value = "";
    cats.n.value = group || tools.find((t) => t.key === key)?.group || "All";
    if (!d.open) d.showModal();
    options(key);
  }
  d.onclose = () => {
    reset();
    anchor = null;
  };
  ctx.journal.events.addEventListener("scope", () => {
    if (d.open && projectAtOpen !== ctx.journal.course) d.close();
  });
  return { open, dialog: d };
}
export const action = (
  key,
  title,
  group,
  fields,
  run,
  detail = "",
  auto = false,
) => ({ key, title, group, fields, run, detail, auto });
export function touchable(canvas, cb) {
  function point(e) {
    let b = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - b.left) * canvas.width) / b.width,
      y: ((e.clientY - b.top) * canvas.height) / b.height,
    };
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    cb("start", point(e));
  };
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) cb("move", point(e));
  };
  canvas.onpointerup = (e) => {
    cb("end", point(e));
    if (canvas.hasPointerCapture(e.pointerId))
      canvas.releasePointerCapture(e.pointerId);
  };
}
export function dataTable(head, rows) {
  const t = el("table"),
    th = el("tr");
  for (const h of head) th.append(el("th", h));
  t.append(th);
  for (const row of rows) {
    const tr = el("tr");
    for (const c of row) tr.append(el("td", c));
    t.append(tr);
  }
  return t;
}
export async function fileImage(file) {
  if (!file) throw Error("Choose an image first.");
  const url = URL.createObjectURL(file),
    i = new Image();
  try {
    i.src = url;
    await i.decode();
    return i;
  } finally {
    URL.revokeObjectURL(url);
  }
}
