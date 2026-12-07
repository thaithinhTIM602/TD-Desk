import { action, field, el, button, dataTable } from "./panel6.js";
import {
  outline,
  similarity,
  ranked,
  passages,
  locator,
  sentences,
  revisionRows,
  bibliography,
  cite,
} from "./text6.js";
const draft = field("draft", "Draft", "area", (c, t) => t?.answer || "");
export function paged(draft, font, pt, line, margin) {
  const win = window.open("", "_blank");
  if (!win) throw Error("Allow the local print-preview window.");
  const d = win.document;
  d.title = "TD Desk · paper preview";
  const style = d.createElement("style");
  style.textContent =
    "@page{size:letter;margin:0}html,body{margin:0}body{background:#e5e4df}.page{font-family:" +
    font +
    ";font-size:" +
    pt +
    "pt;line-height:" +
    line +
    ";width:8.5in;height:11in;box-sizing:border-box;padding:" +
    margin +
    "in;background:white;color:#171717;margin:10px auto;break-after:page;overflow:hidden}.page p{margin:0 0 .45em}.inside{height:100%;overflow:hidden}nav{position:sticky;top:0;padding:8px;background:#17222b;color:white;font:15px system-ui}@media print{nav{display:none}.page{margin:0}.page:last-child{break-after:auto}}";
  d.head.append(style);
  const bar = d.createElement("nav"),
    print = d.createElement("button"),
    count = d.createElement("span");
  print.textContent = "Print";
  print.onclick = () => win.print();
  bar.append(count, print);
  d.body.append(bar);
  let pages = 0,
    inner;
  function fresh() {
    const page = d.createElement("section");
    page.className = "page";
    inner = d.createElement("div");
    inner.className = "inside";
    page.append(inner);
    d.body.append(page);
    pages++;
  }
  fresh();
  for (const para of draft.split(/\n/)) {
    let p = d.createElement("p");
    inner.append(p);
    let used = [];
    for (const word of para.split(/\s+/)) {
      used.push(word);
      p.textContent = used.join(" ") || "\u00a0";
      if (inner.scrollHeight > inner.clientHeight + 1) {
        used.pop();
        p.textContent = used.join(" ");
        if (!used.length) p.remove();
        fresh();
        p = d.createElement("p");
        inner.append(p);
        used = [word];
        p.textContent = word;
      }
    }
  }
  count.textContent =
    pages + " page" + (pages === 1 ? "" : "s") + " · US Letter ";
  return pages;
}
function draftReview(c, v) {
  const rows = revisionRows(v.old, v.new);
  const buf = el("textarea");
  buf.setAttribute("aria-label", "Restored draft");
  const list = el("div");
  const keep = rows.map(() => false);
  function refresh() {
    buf.value = rows
      .map((r, i) => (keep[i] ? r.prior : r.next))
      .filter(Boolean)
      .join("\n\n");
  }
  rows.forEach((r, i) => {
    if (r.prior === r.next) return;
    const d = el("details"),
      cb = el("input");
    cb.type = "checkbox";
    const label = el("label", "Restore earlier paragraph");
    label.append(cb);
    cb.onchange = () => {
      keep[i] = cb.checked;
      refresh();
    };
    d.append(
      el("summary", "Paragraph " + (i + 1)),
      el("p", "Earlier: " + (r.prior || "(added)")),
      el("p", "Later: " + (r.next || "(removed)")),
      label,
    );
    list.append(d);
  });
  refresh();
  c.box.append(
    list,
    buf,
    button("Save this version", async () => {
      await c.update("drafts", (o) => ({
        items: [
          ...(o.items || []),
          { date: Date.now(), text: buf.value },
        ].slice(-12),
      }));
    }),
  );
}
export function writingActions() {
  const a = (k, t, f, run) => action(k, t, "Earth · writing", f, run);
  return [
    a("outline", "Reverse-outline a draft", [draft], async (c, v) => {
      if (!v.draft.trim()) throw Error("Paste a draft first.");
      const rows = outline(v.draft);
      c.box.append(
        dataTable(
          ["¶", "Likely role", "Opening sentence"],
          rows.map((r) => [r.index, r.role, r.lead]),
        ),
      );
      return await c.say(
        "Give one short sentence per numbered paragraph describing its actual rhetorical job and central contribution. Refer to its number. Never rewrite the author's draft.",
        JSON.stringify(rows.map((r) => [r.index, r.text])).slice(0, 17000),
        c.signal,
      );
    }),
    a(
      "thesis",
      "Find paragraphs drifting from the thesis",
      [field("thesis", "Thesis"), draft],
      async (c, v) => {
        if (!v.thesis.trim()) throw Error("Enter the thesis.");
        return c.studyModel(
          "For each paragraph identify its role in supporting the supplied thesis. Quote the opening words of any paragraph whose connection is weak, explain the precise gap, and suggest a bridge.",
          v,
          c.signal,
        );
      },
    ),
    a(
      "gap",
      "Connect a quotation to the claim",
      [
        field("claim", "Your claim"),
        field("quote", "Quotation or evidence", "area"),
      ],
      (c, v) =>
        c.studyModel(
          "What reasoning is needed to get from this quote to the claim? Explain the missing warrant in plain English and say whether the evidence actually suffices.",
          v,
          c.signal,
        ),
    ),
    a(
      "counter",
      "Find the strongest counterargument",
      [field("thesis", "Your claim")],
      async (c, v) => {
        if (!c.docs.length) throw Error("Import the assigned readings first.");
        return c.studyModel(
          "Use only the attached readings. Find the strongest fair counterargument to this thesis, quote its supporting sentence verbatim with a numbered source, and name what the claim would need to address. If missing, say so.",
          v,
          c.signal,
        );
      },
    ),
    a(
      "lockwrite",
      "Rewrite with protected passages",
      [
        draft,
        field("locked", "Exact passages to keep, one per line", "area"),
        field(
          "goal",
          "Revision instruction",
          "text",
          "Make the wording clearer.",
        ),
      ],
      async (c, v) => {
        const locks = v.locked.split("\n").filter((s) => s.length);
        if (locks.some((s) => !v.draft.includes(s)))
          throw Error(
            "Each protected passage must occur exactly in the draft.",
          );
        if (!locks.length) throw Error("Enter at least one protected passage.");
        let body = v.draft;
        const key = crypto.randomUUID();
        locks.forEach((s, i) => {
          body = body.split(s).join("⟦" + key + "-" + i + "⟧");
        });
        let out = await c.say(
          "Revise according to the instruction. Copy every placeholder between ⟦ and ⟧ exactly, in the original order, with no additions. Return just the draft.",
          v.goal + "\n\n" + body,
          c.signal,
        );
        const pat = /⟦[^⟧]+⟧/g;
        if (JSON.stringify(body.match(pat)) !== JSON.stringify(out.match(pat)))
          throw Error(
            "The proposed edit changed a locked passage. The original is intact.",
          );
        locks.forEach((s, i) => {
          out = out.split("⟦" + key + "-" + i + "⟧").join(s);
        });
        return out;
      },
    ),
    a(
      "versions",
      "Compare and restore paragraphs",
      [
        field("old", "Earlier draft", "area"),
        field("new", "Later draft", "area", (c, t) => t?.answer || ""),
      ],
      async (c, v) => {
        const histories = await c.get("drafts");
        if (!v.old && histories.items?.length)
          v.old = histories.items.at(-1).text;
        if (!v.old || !v.new)
          throw Error(
            "Paste both drafts, or save a first draft from the writing tools.",
          );
        draftReview(c, v);
      },
    ),
    a(
      "save-draft",
      "Save a named draft version",
      [field("name", "Version name"), draft],
      async (c, v) => {
        if (!v.draft.trim()) throw Error("Paste a draft.");
        const state = await c.update("drafts", (o) => ({
          items: [
            ...(o.items || []),
            { name: v.name || "Draft", date: Date.now(), text: v.draft },
          ].slice(-12),
        }));
        return state.items
          .map((x) => new Date(x.date).toLocaleString() + " · " + x.name)
          .join("\n");
      },
    ),
    a(
      "pages",
      "Preview actual printed pages",
      [
        draft,
        field("font", "Typeface", "select", "Times New Roman", [
          "Times New Roman",
          "Georgia",
          "Arial",
        ]),
        field("pt", "Point size", "number", "12"),
        field("line", "Line spacing", "number", "2"),
        field("margin", "Margins in inches", "number", "1"),
      ],
      (_, v) => {
        if (
          !v.draft.trim() ||
          !(
            v.pt >= 8 &&
            v.pt <= 24 &&
            v.line >= 1 &&
            v.line <= 3 &&
            v.margin >= 0.25 &&
            v.margin <= 2
          )
        )
          throw Error("Enter a draft and valid page settings.");
        return (
          paged(v.draft, v.font, +v.pt, +v.line, +v.margin) +
          " pages in the print preview."
        );
      },
    ),
    a(
      "cite",
      "Format a confirmed book citation",
      [
        field("style", "Style", "select", "MLA", ["MLA", "APA"]),
        ...["author", "title", "publisher", "year", "url"].map((k) =>
          field(
            k,
            k === "url" ? "URL (optional)" : k[0].toUpperCase() + k.slice(1),
          ),
        ),
      ],
      (_, v) => cite(v.style, v.author, v.title, v.publisher, v.year, v.url),
    ),
    a("bib", "Audit references against in-text citations", [draft], (_, v) =>
      bibliography(v.draft),
    ),
    a("voice", "Read a draft aloud sentence by sentence", [draft], (c, v) => {
      if (!window.speechSynthesis)
        throw Error("Local speech is unavailable in this browser.");
      const s = window.speechSynthesis,
        container = el("div"),
        select = el("select");
      select.setAttribute("aria-label", "Installed offline voice");
      const load = () => {
        const old = select.value;
        select.replaceChildren();
        for (const voice of s.getVoices().filter((x) => x.localService))
          select.add(
            new Option(voice.name + " · " + voice.lang, voice.voiceURI),
          );
        if ([...select.options].some((o) => o.value === old))
          select.value = old;
      };
      load();
      s.addEventListener("voiceschanged", load, { signal: c.signal });
      const lines = sentences(v.draft),
        spans = lines.map((l) => el("span", l + " "));
      container.append(...spans);
      let playback = 0;
      function stop() {
        playback++;
        s.cancel();
        spans.forEach((n) => n.classList.remove("spoken6"));
      }
      c.signal.addEventListener("abort", stop, { once: true });
      c.box.append(
        select,
        button("Read aloud", () => {
          stop();
          const id = playback,
            voice = s
              .getVoices()
              .find((v) => v.localService && v.voiceURI === select.value);
          if (!voice)
            throw Error(
              "Install an offline voice in macOS Spoken Content, then reopen this tool.",
            );
          function next(i) {
            if (id !== playback || !lines[i] || !container.isConnected) return;
            const u = new SpeechSynthesisUtterance(lines[i]);
            u.voice = voice;
            spans.forEach((n, j) => n.classList.toggle("spoken6", i === j));
            u.onend = () => next(i + 1);
            s.speak(u);
          }
          next(0);
        }),
        button("Stop", stop),
        container,
      );
    }),
  ];
}
