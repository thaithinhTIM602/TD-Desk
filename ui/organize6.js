import {maxSharedHTMLBytes} from "./shared-import.js";
import {backupMissingCitations} from "./cited-files.js";
import {
  action,
  field,
  el,
  button,
  select,
  download,
  dataTable,
} from "./panel6.js";
import {
  sourceLabels,
  audit,
  stale,
  differences,
  similarity,
  passages,
  sentences,
} from "./text6.js";
import { footnotes, citeLocation } from "./files6.js";
import { useDoc } from "./study6.js";
import {
  snapshot,
  encryptBackup,
  decryptBackup,
  restoreBackup,
  importSnapshot,
} from "./store6.js";
import { renderVisual, validVisual } from "./concept-visual.js";
const A = (key, label, val = "") => field(key, label, "area", val),
  S = (key, label, options) => field(key, label, "select", "", options),
  D = S("name", "Source", (c) => c.docs.map((d) => d.name));
const chat = "Chat",
  source = "Source notes",
  project = "Projects",
  settings = "Offline & storage";
const ref = (d, page) => ({
  name: d.name,
  blob: d.blob,
  page,
  section: 1,
  anchor: "",
  text: "",
});
const textOf = (d) => (d.chunks || []).map((c) => c.text).join("\n");
function popup(c, fn) {
  c.dialog.close();
  return fn();
}
function requireSaved(c) {
  if (c.private()) throw Error("Open a saved chat for this action.");
}
function anchor(c) {
  if (!c.anchor) throw Error("Choose a reply first.");
  return c.anchor;
}
function offlinePDF() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 150] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const stream = "BT /F1 14 Tf 30 70 Td (Offline rehearsal 416) Tj ET";
  objects.push(
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  );
  let content = "%PDF-1.4\n",
    pos = [];
  objects.forEach((o, i) => {
    pos.push(content.length);
    content += i + 1 + " 0 obj\n" + o + "\nendobj\n";
  });
  const x = content.length;
  content +=
    "xref\n0 6\n0000000000 65535 f \n" +
    pos.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    x +
    "\n%%EOF";
  return new File([content], "flight-test.pdf", { type: "application/pdf" });
}
export function organizeActions() {
  const a = (g, k, t, f, run, detail) => action(k, t, g, f, run, detail);
  return [
    a(
      source,
      "navigation",
      "Open a chapter, printed page or footnote",
      [
        D,
        field("query", "Printed page, chapter title or footnote number"),
        S("type", "Look up", ["Printed page", "Chapter", "Footnote"]),
      ],
      async (c, v) => {
        const d = useDoc(c, v.name),
          q = v.query.trim().toLowerCase();
        if (!q)
          throw Error("Enter a page label, chapter name or footnote number.");
        if (v.type === "Printed page") {
          const i = citeLocation(d, q);
          if (!i)
            throw Error(
              "This file has no matching printed label. Re-index older files to extract page labels.",
            );
          c.box.append(
            button("Open printed " + q + " · PDF page " + i, () =>
              popup(c, () => c.openSource(ref(d, i))),
            ),
          );
          return;
        }
        if (v.type === "Chapter") {
          const rows = (d.toc || []).filter((r) =>
            r.name.toLowerCase().includes(q),
          );
          if (!rows.length) {
            for (const v of d.chunks.filter(
              (x) =>
                new RegExp("^(chapter|part|unit|section)\\b", "i").test(
                  x.text,
                ) && x.text.toLowerCase().includes(q),
            ))
              rows.push({ name: v.text.slice(0, 90), page: v.page });
          }
          if (!rows.length)
            return "No matching chapter heading in this edition.";
          for (const v of rows)
            c.box.append(
              button(v.name + " · " + v.page, () =>
                popup(c, () => c.openSource(ref(d, v.page))),
              ),
            );
          return;
        }
        const seen = new Set();
        for (const x of d.chunks) {
          if (seen.has(x.page + "|" + x.anchor)) continue;
          seen.add(x.page + "|" + x.anchor);
          const matches =
            x.anchor?.toLowerCase() === "footnote " + q
              ? [{ n: q, body: x.text }]
              : footnotes(x.text);
          for (const f of matches.filter((n) => n.n === q)) {
            c.box.append(
              el("p", f.body),
              button("Open original", () =>
                popup(c, () =>
                  c.openSource({
                    ...ref(d, x.page),
                    anchor: x.anchor,
                    text: f.body,
                  }),
                ),
              ),
            );
            return;
          }
        }
        if (d.kind === "pdf") {
          const { fileBlocks } = await import("./notes.js"),
            b = await c.blob(d.blob, c.signal);
          const { blocks } = await fileBlocks(
            new File([b], d.name),
            c.signal,
            () => {},
            false,
            "both",
            d,
          );
          for (const p of blocks) {
            const f = footnotes(p.text).find((n) => n.n === q);
            if (f) {
              c.box.append(
                el("p", f.body),
                button("Open on PDF page " + p.page, () =>
                  popup(c, () => c.openSource(ref(d, p.page))),
                ),
              );
              return;
            }
          }
        }
        return "The reader could not identify this footnote in the original.";
      },
    ),
    a(
      source,
      "edition",
      "Compare two editions of a reading",
      [D, S("other", "Revised source", (c) => c.docs.map((d) => d.name))],
      (c, v) => {
        if (v.name === v.other) throw Error("Choose two distinct readings.");
        const diff = differences(
          textOf(useDoc(c, v.name)),
          textOf(useDoc(c, v.other)),
        );
        return (
          "Removed or changed\n" +
          (diff.removed.join("\n") || "None") +
          "\n\nAdded or changed\n" +
          (diff.added.join("\n") || "None")
        );
      },
    ),
    a(
      source,
      "priority",
      "Read selected PDF pages first",
      [
        field("name", "PDF filename, including .pdf"),
        field("range", "Physical pages", "text", "3-5, 8"),
      ],
      async (c, v) => {
        if (
          !/^\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*$/.test(
            v.range.trim(),
          )
        )
          throw Error("Enter physical page numbers such as 3-5, 8.");
        await c.update("priority-pages", () => v);
        return "These pages will be read first on the next import. Use Resume an import to see completed pages while indexing.";
      },
    ),
    a(
      source,
      "resume-import",
      "Resume an import or read a completed page",
      [],
      async (c) => {
        const pending = (await c.get("pending")).items || [];
        if (!pending.length)
          return "There are no unfinished imports in this project.";
        for (const p of pending) {
          c.box.append(
            el("strong", p.name),
            button("Resume " + p.name, () => popup(c, () => c.resumeImport(p))),
          );
          const n = el("input");
          n.type = "number";
          n.value = "1";
          n.min = 1;
          n.setAttribute("aria-label", "Page number");
          const out = el("p");
          c.box.append(
            n,
            button("Read completed page", async () => {
              const v = await c.state.get(
                "i" + p.key + "-p" + n.value,
                c.journal.course,
                "cache",
              );
              out.textContent =
                v.result?.block?.text ||
                "This page has not been processed yet.";
            }),
            out,
          );
        }
      },
    ),
    a(
      chat,
      "evidence",
      "Inspect sentence sources and requested parts",
      [],
      (c) => {
        const t = anchor(c);
        for (const row of sourceLabels(t.answer, t.refs || [])) {
          c.box.append(el("small", row.kind), el("p", row.s));
          if (row.evidence)
            c.box.append(
              button(row.evidence.name || "Read evidence", () =>
                popup(c, () => c.openSource(row.evidence)),
              ),
            );
        }
        const checks = audit(t.question, t.answer, t.visual);
        if (checks.length)
          c.box.append(
            dataTable(
              ["Requested part", "Detected"],
              checks.map((r) => [r.label, r.ok ? "Yes" : "Review"]),
            ),
          );
        const changed = stale(t, c.docs);
        if (changed.length)
          c.box.append(
            el(
              "p",
              "Cited file changed: " + changed.map((r) => r.name).join(", "),
            ),
          );
      },
    ),
    a(chat, "branch", "Branch from this reply", [], (c) => {
      const t = anchor(c);
      return popup(c, () =>
        c.journal.copyFrom({
          title: "Branch · " + t.question.slice(0, 65),
          turns: structuredClone(c.turns.slice(0, c.turns.indexOf(t) + 1)),
        }),
      );
    }),
    a(
      chat,
      "aliases",
      "Teach TD Desk a subject nickname",
      [field("short", "Your shorthand"), field("full", "What you mean")],
      async (c, v) => {
        if (!v.short.trim() || !v.full.trim())
          throw Error("Enter a nickname and its meaning.");
        await c.update("aliases", (o) => ({
          ...o,
          [v.short.trim().slice(0, 80)]: v.full.trim().slice(0, 450),
        }));
        return v.short + " now refers to " + v.full + " in this project.";
      },
    ),
    a(chat, "figures", "Choose which earlier drawing you mean", [], (c) => {
      const figures = c.turns
        .map((v, i) => ({ v, i }))
        .filter((x) => validVisual(x.v.visual));
      if (!figures.length) return "There are no drawings yet in this chat.";
      for (const x of figures) {
        const n = el("div", null, "thumbnail6");
        renderVisual(n, x.v.visual);
        c.box.append(
          n,
          button(
            "Use drawing " + (x.i + 1) + " · " + x.v.question.slice(0, 50),
            () => popup(c, () => c.pointFigure(x.v, x.i)),
          ),
        );
      }
    }),
    a(
      chat,
      "structure",
      "Reuse the structure of an earlier answer",
      [field("topic", "New topic")],
      (c, v) => {
        const t = anchor(c),
          s = t.answer || "",
          heads = s.split("\n").filter((v) => /^\s*#{1,5}\s+/.test(v)).length,
          steps = s.split("\n").filter((v) => /^\s*\d+[.)]\s+/.test(v)).length,
          bullets = s.split("\n").filter((v) => /^\s*[*-]\s/.test(v)).length;
        return popup(c, () =>
          c.compose(
            "Explain " +
              v.topic +
              " using " +
              s.split(/\n\s*\n/).filter(Boolean).length +
              " paragraphs" +
              (heads ? ", " + heads + " headings" : "") +
              (steps ? ", " + steps + " numbered steps" : "") +
              (bullets ? ", " + bullets + " bullet points" : "") +
              ". Use fresh examples appropriate to the topic.",
          ),
        );
      },
    ),
    a(
      chat,
      "rules",
      "Set an instruction with an expiry",
      [
        S("scope", "Apply to", ["Next reply", "This chat", "This project"]),
        field("rule", "Instruction"),
      ],
      async (c, v) => {
        if (!v.rule.trim()) throw Error("Enter an instruction.");
        if (v.scope === "Next reply") c.session.once = v.rule;
        else if (v.scope === "This chat")
          await c.update("rules-" + c.journal.thread.split(":")[1], () => ({
            text: v.rule,
          }));
        else await c.update("expiry", () => ({ text: v.rule }));
        return "Instruction saved for " + v.scope.toLowerCase() + ".";
      },
    ),
    a(
      chat,
      "preferences",
      "Review corrections and preferences for a reply",
      [],
      async (c) => {
        const t = c.anchor,
          rec = await c.get("corrections"),
          items = rec.items || [];
        for (const x of items) {
          c.box.append(
            el("p", x.text + " · " + x.count + " occurrence(s)"),
            button(
              x.ok ? "Forget this preference" : "Remember in this project",
              async (b) => {
                await c.update("corrections", (o) => ({
                  items: (o.items || []).map((y) =>
                    y.text === x.text ? { ...y, ok: !x.ok } : y,
                  ),
                }));
                b.disabled = true;
              },
            ),
          );
        }
        const rows = t?.usedPrefs6 || [];
        for (const r of rows) {
          c.box.append(
            el("p", r),
            button("Re-answer without this preference", () =>
              popup(c, () => {
                c.session.skip = r;
                c.compose(t.question, true);
              }),
            ),
          );
        }
        if (!items.length && !rows.length)
          return "No corrections or recorded preferences for this reply.";
      },
    ),
    a(
      chat,
      "temporary",
      "Start a temporary chat",
      [],
      (c) => {
        return popup(c, () => c.journal.setPrivate());
      },
      "Closing this chat discards its messages. Local chat history and study records exclude the session.",
    ),
    a(
      chat,
      "glossary",
      "Build an English and Vietnamese glossary",
      [
        field("en", "English term"),
        field("vi", "Vietnamese term"),
        field("def", "Your definition"),
      ],
      async (c, v) => {
        let r = await c.get("bilingual");
        if (v.en && v.vi) {
          r = await c.update("bilingual", (o) => ({
            items: [
              ...(o.items || []).filter(
                (x) => x.en.toLowerCase() !== v.en.toLowerCase(),
              ),
              v,
            ],
          }));
        }
        return dataTable(
          ["English", "Tiếng Việt", "Meaning"],
          (r.items || []).map((i) => [i.en, i.vi, i.def]),
        );
      },
    ),
    a(
      chat,
      "templates",
      "Save and fill a reusable prompt",
      [
        field("name", "Name"),
        A("template", "Template (use {{topic}} or other named blanks)"),
      ],
      async (c, v) => {
        let o = await c.get("templates");
        if (v.name && v.template)
          o = await c.update("templates", (x) => ({
            ...x,
            [v.name]: v.template,
          }));
        for (const [n, t] of Object.entries(o)) {
          const p = el("fieldset");
          p.append(el("legend", n), el("p", t));
          const inputs = {};
          for (const m of t.matchAll(/\{\{([\w -]+)\}\}/g)) {
            if (inputs[m[1]]) continue;
            const l = el("label", m[1]);
            const i = el("input");
            l.append(i);
            p.append(l);
            inputs[m[1]] = i;
          }
          p.append(
            button("Use this prompt", () => {
              if (Object.values(inputs).some((i) => !i.value.trim()))
                throw Error("Fill every blank.");
              popup(c, () =>
                c.compose(
                  t.replace(/\{\{([\w -]+)\}\}/g, (_, k) => inputs[k].value),
                ),
              );
            }),
          );
          c.box.append(p);
        }
        if (!Object.keys(o).length)
          return "Enter a template name and text to save it.";
      },
    ),
    a(chat, "expand", "Expand a short answer in layers", [], async (c) => {
      const t = anchor(c);
      for (const type of ["Intuition", "Worked example", "Derivation"]) {
        const d = el("details"),
          s = el("summary", type),
          out = el("div");
        d.append(s, out);
        let loaded = false;
        d.ontoggle = async () => {
          if (!d.open || loaded) return;
          loaded = true;
          out.textContent = "Preparing…";
          try {
            out.textContent = await c.studyModel(
              "Expand only this layer: " + type,
              t.question + "\n" + t.answer,
              c.signal,
            );
          } catch (e) {
            out.textContent = e.message;
            loaded = false;
          }
        };
        c.box.append(d);
      }
    }),
    a(
      project,
      "board",
      "Pin a reply or reopen a bookmark",
      [field("label", "Bookmark name (blank shows board)")],
      async (c, v) => {
        requireSaved(c);
        let o = await c.get("board");
        if (v.label && c.anchor) {
          const item = {
            title: v.label,
            id: c.journal.thread,
            i: c.turns.indexOf(c.anchor),
          };
          o = await c.update("board", (o) => ({
            items: [
              ...(o.items || []).filter(
                (x) => x.id !== item.id || x.i !== item.i,
              ),
              item,
            ],
          }));
        }
        for (const x of o.items || [])
          c.box.append(
            button(x.title, () => popup(c, () => c.jump(x.id, x.i))),
          );
        if (!o.items?.length) return "No bookmarks yet.";
      },
    ),
    a(
      project,
      "lookup",
      "Search exact words across chats, files and drawings",
      [
        field("q", "Exact words or phrase"),
        S("kind", "Results", ["All", "Chats", "Sources", "Drawings"]),
        S("where", "Scope", ["Current project", "All projects"]),
      ],
      async (c, v) => {
        const k = {
          All: "",
          Chats: "chat",
          Sources: "source",
          Drawings: "diagram",
        }[v.kind];
        const rows = await c.raw(
          "/desk/lab/next/lookup?" +
            new URLSearchParams({
              q: v.q,
              kind: k,
              scope: v.where === "Current project" ? c.journal.course : "",
            }),
        );
        if (!rows.length) return "No saved matches.";
        for (const r of rows) {
          c.box.append(el("strong", r.Title), el("p", r.Text));
          if (r.Thread)
            c.box.append(
              button("Open " + r.Kind, () =>
                popup(c, () => c.jump(r.Thread, r.Turn)),
              ),
            );
          else if (r.Scope === c.journal.course)
            c.box.append(
              button("Open source", () =>
                popup(c, () =>
                  c.openSource({
                    name: r.Title,
                    blob: r.Blob,
                    page: r.Page,
                    anchor: r.Anchor,
                    text: r.Text,
                  }),
                ),
              ),
            );
        }
      },
    ),
    a(
      project,
      "project-template",
      "Start a project with these settings",
      [
        field("name", "New project name"),
        S("copy", "Include", [
          "Instructions only",
          "Instructions, templates and glossary",
        ]),
      ],
      async (c, v) => {
        requireSaved(c);
        if (!v.name.trim()) throw Error("Name the new project.");
        const scope = c.journal.course,
          it = await c.journal.projectAction("create", "", v.name);
        const dest = (await c.journal.projects()).find(
          (f) => f.id === it.id,
        )?.scope;
        if (!dest) throw Error("New project unavailable.");
        for (const key of v.copy === "Instructions only"
          ? ["expiry"]
          : ["expiry", "templates", "bilingual"]) {
          const value = await c.get(key, scope);
          await c.update(key, () => value, dest);
        }
        const uri = (sc) =>
          "/desk/lab/work/learning?" +
          new URLSearchParams({ course: sc, item: "project-rules" });
        const rule = await c.raw(uri(scope));
        if (rule.value) {
          const old = await c.raw(uri(dest));
          await c.raw(
            uri(dest),
            "PUT",
            JSON.stringify({ value: rule.value, version: old.version }),
          );
        }
        return "Project created: " + v.name;
      },
    ),
    a(
      project,
      "compare-chats",
      "Read two chats side by side",
      [],
      async (c) => {
        const rows = await c.journal.list();
        if (rows.length < 2) return "Save two conversations to compare them.";
        const choices = rows.map((r) => [r.id, r.title]);
        const columns = el("div", null, "columns6");
        for (const i of [0, 1]) {
          const box = el("div"),
            s = select("Conversation " + (i + 1), choices, choices[i][0]),
            out = el("div");
          async function show() {
            const id = s.n.value,
              chat = await c.journal.read(id);
            if (id !== s.n.value) return;
            out.replaceChildren();
            for (const t of chat.turns || []) {
              out.append(el("h4", t.question), el("p", t.answer));
            }
          }
          s.n.onchange = show;
          box.append(s.wrap, out);
          columns.append(box);
          await show();
        }
        c.box.append(columns);
      },
    ),
    a(
      project,
      "resume-note",
      "Leave a note for next time",
      [A("note", "Where I left off")],
      async (c, v) => {
        const rec = v.note
          ? await c.update("resume", () => ({
              text: v.note,
              date: new Date().toLocaleDateString(),
            }))
          : await c.get("resume");
        return rec.text
          ? rec.date + "\n" + rec.text
          : "This project has no resume note yet.";
      },
    ),
    a(
      project,
      "bulk",
      "Suggest which chats belong in a project",
      [
        S("folder", "Target project", (c) =>
          c.folders.filter((f) => !f.archived).map((f) => [f.id, f.name]),
        ),
        field("topic", "Topic or keywords"),
      ],
      async (c, v) => {
        requireSaved(c);
        const folder = c.folders.find((f) => f.id === v.folder);
        if (!folder) throw Error("Create a target project first.");
        const rows = (await c.journal.list()).filter(
          (r) => r.project !== folder.id,
        );
        const list = [];
        for (const r of rows) {
          let score = similarity(v.topic || folder.name, r.title);
          if (!score && list.length < 80) {
            const data = await c.journal.read(r.id);
            score = similarity(
              v.topic || folder.name,
              (data.turns || []).map((t) => t.question).join(" "),
            );
          }
          if (score > 0) list.push({ r, score });
        }
        if (!list.length) return "No related chats found.";
        const selected = [];
        for (const x of list.sort((a, b) => b.score - a.score)) {
          const n = el("input"),
            l = el("label", x.r.title);
          n.type = "checkbox";
          l.prepend(n);
          c.box.append(l);
          selected.push([n, x.r.id]);
        }
        c.box.append(
          button("Move selected chats", async (b) => {
            for (const [n, id] of selected)
              if (n.checked) {
                await c.journal.manage("move", id, folder.id);
                n.checked = false;
                n.disabled = true;
              }
            b.textContent = "Selected chats moved";
          }),
        );
      },
    ),
    a(
      project,
      "import-chat",
      "Import a shared conversation",
      [field("file", "TD Desk HTML file", "file", "", ".html")],
      async (c, v) => {
        requireSaved(c);
        if (!v.file || v.file.size > maxSharedHTMLBytes)
          throw Error("Choose a TD Desk HTML file up to 96 MiB. For a larger chat, share it in sections.");
        const data = importSnapshot(await v.file.text());
        for (const t of data.turns) if (!validVisual(t.visual)) delete t.visual;
        await popup(c, () => c.journal.copyFrom(data));
      },
    ),
    a(
      settings,
      "storage",
      "See disk use and reclaim a cache",
      [],
      async (c) => {
        const render = async () => {
          const rows = await c.raw("/desk/lab/next/storage");
          c.box.replaceChildren(
            dataTable(
              ["Content", "On disk", "Freed if all links here are removed"],
              rows.map((x) => [
                x.Name,
                (x.Bytes / 1e6).toFixed(1) + " MB",
                (x.Reclaim / 1e6).toFixed(1) + " MB",
              ]),
            ),
          );
          for (const g of ["Page and search cache", "Conversation cache"])
            c.box.append(
              button("Clear " + g.toLowerCase(), async () => {
                if (!confirm("Clear " + g + "? It can be rebuilt.")) return;
                await c.raw(
                  "/desk/lab/next/clean",
                  "POST",
                  JSON.stringify({ Group: g, Confirm: true }),
                );
                await render();
              }),
            );
        };
        await render();
      },
    ),
    a(
      settings,
      "offline",
      "Rehearse a fully offline study session",
      [],
      async (c) => {
        const air = (on) =>
          c.raw("/desk/lab/next/air", "POST", JSON.stringify({ on }));
        await air(true);
        try {
          const { fileBlocks } = await import("./notes.js");
          const d = await fileBlocks(
            offlinePDF(),
            c.signal,
            () => {},
            false,
            "both",
          );
          if (!d.blocks[0]?.text.includes("416"))
            throw Error("PDF reading failed.");
          c.box.append(el("p", "Local PDF opened."));
          const { chart } = await import("./visual6.js");
          const plot = el("div");
          chart(
            plot,
            [
              {
                name: "Check",
                pts: [
                  { x: 0, y: 1 },
                  { x: 2, y: 3 },
                ],
              },
            ],
            "x",
            "y",
          );
          if (!plot.querySelector("svg"))
            throw Error("Graph rendering failed.");
          c.box.append(plot);
          c.progress(
            "Testing text, picture reading and passage search on this Mac…",
          );
          const r = await c.raw("/desk/lab/trial", "POST", "{}", c.signal);
          if (!r.passed) throw Error("The local study checks did not finish.");
          return "Offline rehearsal passed. External requests from the TD Desk service were blocked during the rehearsal.";
        } finally {
          await air(false);
        }
      },
    ),
    a(
      settings,
      "backup",
      "Encrypt a project backup",
      [field("pass", "Backup passphrase (10+ characters)", "password")],
      async (c, v) => {
        requireSaved(c);
        const obj = await snapshot(c),
          b = await encryptBackup(obj, v.pass);
        await decryptBackup(b, v.pass);
        download("TD-project.tdbackup", b);
        return (
          "Encrypted backup verified: " +
          obj.chats.length +
          " chats, " +
          obj.notes.length +
          " notes, " +
          obj.blobs.length +
          " original files."
        );
      },
    ),
    a(
      settings,
      "restore",
      "Verify or restore an encrypted project",
      [
        field("file", "Encrypted project", "file", "", ".tdbackup"),
        field("pass", "Passphrase", "password"),
        S("mode", "Action", ["Verify only", "Restore as a new project"]),
      ],
      async (c, v) => {
        requireSaved(c);
        const obj = await decryptBackup(v.file, v.pass);
        const missing = backupMissingCitations(obj);
        const warning = missing.length ? " This older backup lacks the cited originals for " + missing.join(", ") + ". Re-add those files to open their citations." : "";
        if (v.mode === "Verify only")
          return (
            "Decrypted and verified " +
            obj.chats.length +
            " chats, " +
            obj.notes.length +
            " notes and " +
            obj.blobs.length +
            " original files." + warning
          );
        return "Restored as " + (await restoreBackup(c, obj)) + warning;
      },
    ),
    a(
      settings,
      "diagnose",
      "Diagnose lag without sharing chat content",
      [],
      async (c) => {
        const j = await c.raw("/desk/lab/work/timings");
        let rows = Array.isArray(j) ? j : j?.rows || j?.items || [];
        const numeric = rows.map((r) =>
          Object.fromEntries(
            Object.entries(r).filter(
              ([k, v]) =>
                typeof v === "number" &&
                Number.isFinite(v) &&
                /first|find|total|finish|retriev|ms|elapsed|duration/i.test(k),
            ),
          ),
        );
        const count = rows.length;
        const last = numeric.at(-1) || {};
        const parts = Number.isFinite(last.firstMs)
          ? [
              ["Finding passages", last.lookupMs || 0],
              [
                "Preparing the first word",
                Math.max(0, last.firstMs - (last.lookupMs || 0)),
              ],
              [
                "Generating the rest of the reply",
                Math.max(0, (last.totalMs || 0) - last.firstMs),
              ],
            ].sort((a, b) => b[1] - a[1])
          : [];
        const report = { edition: document.title, count, recent: numeric };
        c.box.append(
          el(
            "p",
            parts.length
              ? parts[0][0] +
                  " took the most time on the last measured reply (" +
                  (parts[0][1] / 1000).toFixed(1) +
                  " s)."
              : count
                ? "There is a total time but no first-word measurement for the latest entry."
                : "Send a few questions to collect local timings.",
          ),
          dataTable(
            ["Timing", "Latest observed value"],
            Object.entries(numeric.at(-1) || {}),
          ),
          button("Save content-free diagnostics", () =>
            download(
              "TD-diagnostics.json",
              JSON.stringify(report, null, 2),
              "application/json",
            ),
          ),
        );
      },
    ),
    a(
      settings,
      "recovery",
      "Open basic chat, prepare USB or repair model",
      [],
      (c) => {
        const link = el("a", "Open basic text chat");
        link.href = "/safe.html";
        link.target = "_self";
        c.box.append(
          link,
          el(
            "p",
            "For a complete offline copy, open Prepare Offline USB.command in the installer folder. Choose the destination drive and which installed models to copy.",
          ),
          el(
            "p",
            "Repair Model.command verifies each 4 MB chunk against a verified offline pack. It uses your USB copy first and downloads missing chunks when available.",
          ),
        );
      },
    ),
    a(
      settings,
      "budget",
      "Set a daily optional download budget",
      [field("mb", "Megabytes per day (0 means unlimited)", "number")],
      async (c, v) => {
        const n = Number(v.mb);
        if (v.mb === "") {
          const r = await c.get("download-budget", "device");
          return r.MB ? r.MB + " MB per day." : "Unlimited.";
        }
        if (!Number.isSafeInteger(n) || n < 0 || n > 100000)
          throw Error("Enter a whole number from 0 to 100000.");
        await c.update("download-budget", () => ({ MB: n }), "device");
        return n ? n + " MB per day on this Mac." : "Unlimited on this Mac.";
      },
    ),
    a(
      settings,
      "tune",
      "Compare model batch sizes on this Mac",
      [],
      async (c) => {
        const r = await c.raw("/desk/lab/next/tune", "POST", "{}", c.signal);
        c.box.append(
          dataTable(
            ["Microbatch", "Checks passed", "Prompt tokens/s", "Peak engine GB", "16K vision", "Result"],
            r.rows.map((x) => [
              x.Batch,
              x.Passed + "/" + x.Count,
              x.PromptTokensPerSecond ? x.PromptTokensPerSecond.toFixed(1) : "Unavailable",
              x.PeakEngineBytes ? (x.PeakEngineBytes / 1e9).toFixed(2) : "Unavailable",
              x.VisionPassed ? "Passed" : "Unverified",
              x.Error || (x.Eligible ? "Eligible" : "Checks did not pass"),
            ]),
          ),
        );
        return r.winner
          ? "16K context with microbatch " + r.winner + " will be used on the next launch."
          : "Neither configuration qualified. The launcher will use the 8K context.";
      },
    ),
    a(chat, "continue", "Continue an interrupted reply", [], async (c) => {
      const t = anchor(c);
      if (t.complete) throw Error("Choose an incomplete reply.");
      const parts = (t.answer || "").match(/[\s\S]*?[.!?](?=\s|$)/g) || [];
      const kept = parts.join("").trim();
      const more = await c.say(
        "Continue the supplied partial answer starting with its next sentence. Do not repeat any of the supplied text.",
        t.question + "\nCompleted portion:\n" + kept,
        c.signal,
      );
      if (!more.trim()) throw Error("No continuation received.");
      t.answer = (kept ? kept + "\n\n" : "") + more;
      t.complete = true;
      await popup(c, () => c.refreshTurn(t));
    }),
  ];
}
