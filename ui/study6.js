import {
  action,
  field,
  el,
  button,
  dataTable,
  download,
  printable,
} from "./panel6.js";
import {
  firstWrong,
  roots,
  domain,
  derivative,
  weighted,
  dimensions,
  fraction,
  rangeCalc,
  expr,
} from "./math6.js";
import {
  ranked,
  passages,
  locator,
  sentences,
  similarity,
  scopeCheck,
  causal,
  examPlan,
  nextReview,
  quizPack,
} from "./text6.js";
import { localQuiz, modelQuiz } from "./learning-practice.js";
import { getSheet, sheetFields } from "./visual6.js";
import { precedents, rowTotals } from "./files6.js";
const A = (k, l, v) => field(k, l, "area", v),
  N = (k, l, v) => field(k, l, "number", v);
const topic = field(
  "topic",
  "Topic or question",
  "text",
  (c, t) => t?.question || "",
);
const fileRef = (c) => c.docs.map((x) => x.name);
export const useDoc = (c, name) => {
  const d = c.docs.find((x) => x.name === name);
  if (!d) throw Error("Add a source in this project first.");
  return d;
};
export async function makeQuiz(c, topic) {
  const refs = c.safeDocs ? c.safeDocs() : c.docs;
  const local = localQuiz(refs, [], Date.now(), topic, []);
  if (local?.items?.length === 5) return local.items;
  const m = await modelQuiz(
    topic || "Concepts from the selected reading",
    async (s, p, fmt) =>
      c.json(
        s,
        p +
          (refs.length
            ? "\nUse these passages:\n" +
              ranked(topic, passages(refs))
                .map((r) => r.text)
                .join("\n")
            : ""),
        fmt,
        c.signal,
      ),
    c.signal,
  );
  return m.items;
}
async function getDue(c, scope) {
  const rec = await c.get("cards", scope);
  return (rec.cards || [])
    .filter((x) => !x.due || x.due <= Date.now())
    .sort((a, b) => (a.due || 0) - (b.due || 0));
}
async function saveCard(c, q, choice, sure, scope) {
  if (c.private()) return;
  const k = q.id || q.prompt;
  await c.update(
    "cards",
    (o) => {
      const cards = o.cards || [];
      const old = cards.find((x) => x.key === k) || {};
      const val = nextReview(
        { ...old, key: k, q, project: scope },
        choice === q.correct,
        sure,
      );
      return { cards: [...cards.filter((x) => x.key !== k), val].slice(-1500) };
    },
    scope,
  );
}
export function playQuiz(
  c,
  items,
  { timed = 0, scope = c.journal.course } = {},
) {
  if (!items.length) throw Error("No questions are due in this project.");
  const start = Date.now();
  const choices = [],
    sure = [];
  let i = 0,
    locked = false;
  const root = el("div"),
    timer = el("output");
  c.box.append(timer, root);
  let alarm = null;
  function finish() {
    if (alarm) clearInterval(alarm);
    locked = true;
    root.replaceChildren(el("h3", "Round complete"));
    let score = 0;
    items.forEach((q, n) => {
      if (choices[n] === q.correct) score++;
      const p = el(
        "p",
        n +
          1 +
          ". " +
          q.prompt +
          "\n" +
          (choices[n] === undefined
            ? "Unanswered"
            : choices[n] === q.correct
              ? "Correct"
              : "Review") +
          " · " +
          q.options[q.correct] +
          "\n" +
          q.why,
      );
      root.append(p);
    });
    timer.textContent = score + " of " + items.length + " correct.";
  }
  function draw() {
    const q = items[i];
    root.replaceChildren(
      el("p", "Question " + (i + 1) + " of " + items.length),
      el("h3", q.prompt),
    );
    const conf = el("label", "Confidence "),
      s = el("select");
    s.setAttribute("aria-label", "Confidence");
    s.add(new Option("Sure", "sure"));
    s.add(new Option("Guess", "guess"));
    conf.append(s);
    root.append(conf);
    const group = el("div"),
      msg = el("output");
    root.append(group, msg);
    for (const [j, opt] of q.options.entries()) {
      const b = button(opt, async () => {
        if (locked || choices[i] !== undefined) return;
        choices[i] = j;
        sure[i] = s.value === "sure";
        group.querySelectorAll("button").forEach((n) => (n.disabled = true));
        s.disabled = true;
        await saveCard(c, q, j, sure[i], scope);
        if (timed) {
          if (++i >= items.length) finish();
          else draw();
          return;
        }
        msg.textContent =
          (j === q.correct
            ? "Correct. "
            : "The answer is " + q.options[q.correct] + ". ") + q.why;
        const next = button(
          i + 1 === items.length ? "Finish" : "Next question",
          () => {
            if (++i === items.length) finish();
            else draw();
          },
        );
        root.append(next);
        next.focus();
      });
      group.append(b);
    }
    if (!timed) {
      const hints = button("Show a hint", async () => {
        const h = await c.say(
          "Give one short conceptual hint for this multiple choice question. Do not reveal any choice, answer or key.",
          q.prompt,
          c.signal,
        );
        msg.textContent = h;
      });
      root.append(hints);
    }
  }
  draw();
  if (timed) {
    alarm = setInterval(() => {
      if (!c.dialog.open || !root.isConnected) {
        clearInterval(alarm);
        return;
      }
      const left = Math.max(0, timed - Math.floor((Date.now() - start) / 1000));
      timer.textContent =
        "Time remaining " +
        Math.floor(left / 60) +
        ":" +
        String(left % 60).padStart(2, "0");
      if (!left) finish();
    }, 250);
  }
}
export function studyActions() {
  const math = "Earth · check my work",
    learn = "Earth · practice",
    a = (k, t, f, r, g = math, d = "") => action(k, t, g, f, r, d);
  return [
    a(
      "firstwrong",
      "Find my first wrong step",
      [
        A("steps", "Your steps, one per line", "2x + 4 = 10\n2x = 6\nx = 4"),
        field("image", "Optional photo of your work", "file", "", "image/*"),
      ],
      async (c, v) => {
        let text = v.steps;
        if (v.image) {
          text = await c.transcribeMath(v.image, c.signal);
          const edit = el("textarea");
          edit.value = text;
          edit.setAttribute("aria-label", "Confirm your transcribed steps");
          const out = el("output");
          c.box.append(
            el(
              "p",
              "Compare with your photo and correct any symbols before checking.",
            ),
            edit,
            button("Check confirmed steps", () => {
              out.textContent = firstWrong(edit.value);
            }),
            out,
          );
          return;
        }
        return firstWrong(text);
      },
    ),
    a(
      "equationphoto",
      "Confirm a photographed equation",
      [field("photo", "Equation image", "file", "", "image/*")],
      async (c, v) => {
        if (!v.photo) throw Error("Choose a photo.");
        const text = await c.transcribeMath(v.photo, c.signal);
        const edit = el("textarea");
        edit.value = text;
        edit.setAttribute("aria-label", "Confirmed expression");
        const out = el("div", null, "pre6");
        c.box.append(
          el(
            "p",
            "Confirm subscripts, powers and fractions against the original.",
          ),
          edit,
          button("Solve confirmed expression", async () => {
            try {
              out.textContent = fraction(edit.value);
            } catch {
              out.textContent = await c.say(
                "Solve the user-confirmed expression step by step. Explain the domain and verify candidates.",
                edit.value,
                c.signal,
              );
            }
          }),
          out,
        );
      },
    ),
    a(
      "exact",
      "Calculate an exact fraction",
      [field("expr", "Arithmetic expression", "text", "1/3 + 1/6")],
      (_, v) => fraction(v.expr),
    ),
    a(
      "weighted",
      "Compare weighted and unweighted means",
      [A("r", "Value, group size per line", "80, 10\n90, 30")],
      (_, v) => weighted(v.r),
    ),
    a(
      "units",
      "Track units through a calculation",
      [field("q", "Quantity and units", "text", "18 USD / hours * 3 hours")],
      (_, v) => dimensions(v.q),
    ),
    a(
      "domain",
      "Find domain restrictions",
      [field("q", "Expression of x", "text", "ln(x-1)")],
      (_, v) => domain(v.q),
    ),
    a(
      "roots",
      "Test candidate solutions",
      [
        field("eq", "Original equation", "text", "sqrt(x+2)=x"),
        field("sol", "Candidates, comma separated", "text", "-1, 2"),
      ],
      (_, v) => {
        const xs = v.sol.split(",").map((s) => s.trim());
        return roots(v.eq, xs);
      },
    ),
    a(
      "derivative",
      "Verify a derivative",
      [
        field("expr", "Function of x", "text", "ln(x^2+1)"),
        field("at", "Sample x values", "text", "-1,1,2"),
      ],
      (_, v) => derivative(v.expr, v.at.split(",").map(Number)),
    ),
    a(
      "range",
      "Calculate a verified range",
      [
        field("expr", "Linear or quadratic function of x", "text", "5*x"),
        N("lo", "Lowest x", "80"),
        N("hi", "Highest x", "100"),
      ],
      (_, v) => rangeCalc(v.expr, v.lo, v.hi),
    ),
    a(
      "formula",
      "Trace an Excel formula",
      [...sheetFields, field("cell", "Starting cell", "text", "C2")],
      (c, v) =>
        precedents(
          useDoc(c, v.book).sheets,
          getSheet(c, v).name,
          v.cell.toUpperCase(),
        ),
      "Source notes",
    ),
    a(
      "hidden",
      "Compare visible and hidden spreadsheet rows",
      [...sheetFields, field("col", "Column", "text", "B")],
      (c, v) => rowTotals(getSheet(c, v), v.col),
      "Source notes",
    ),
    a(
      "scope",
      "Check the population, place and year",
      [
        A("claim", "Claim", (c, t) => t?.answer?.slice(0, 750) || ""),
        A("ev", "Evidence", (c, t) => t?.refs?.[0]?.text || ""),
      ],
      (_, v) => {
        if (!v.ev.trim()) throw Error("Paste the evidence.");
        return (
          scopeCheck(v.claim, v.ev).join("\n") ||
          "No explicit scope mismatch found by the named-place, year and population checks."
        );
      },
    ),
    a(
      "causality",
      "Check causal wording",
      [
        A(
          "claim",
          "Claim",
          "The survey proves that one factor causes the other.",
        ),
        A("ev", "Passage", (c, t) => t?.refs?.[0]?.text || ""),
      ],
      async (c, v) => {
        if (!v.ev.trim()) throw Error("Paste the evidence.");
        return (
          causal(v.claim, v.ev) ||
          (await c.say(
            "Assess whether the passage establishes causation. Quote its design details and identify what is missing.",
            JSON.stringify(v),
            c.signal,
          ))
        );
      },
    ),
    a(
      "due",
      "Practice questions due for review",
      [
        field(
          "scope",
          "Project",
          "select",
          (c) => c.journal.course,
          (c) => [
            [c.journal.course, "Current project"],
            ...(c.folders || [])
              .filter((f) => f.scope !== c.journal.course)
              .map((f) => [f.scope, f.name]),
          ],
        ),
        topic,
      ],
      async (c, v) => {
        let due = (await getDue(c, v.scope)).slice(0, 5).map((x) => x.q);
        if (due.length < 5) {
          const docs =
            v.scope === c.journal.course ? c.docs : await c.docsFor(v.scope);
          const more = await makeQuiz(
            { ...c, docs, safeDocs: () => docs },
            v.topic,
          );
          for (const q of more)
            if (due.length < 5 && !due.some((x) => x.id === q.id)) due.push(q);
        }
        playQuiz(c, due, { scope: v.scope });
      },
      learn,
    ),
    a(
      "study-round",
      "Five questions with confidence",
      [topic],
      async (c, v) => playQuiz(c, await makeQuiz(c, v.topic)),
      learn,
    ),
    a(
      "mock",
      "Start a timed five-question exam",
      [topic, N("time", "Minutes", "8")],
      async (c, v) => {
        if (!(v.time > 0 && v.time <= 180)) throw Error("Use 1–180 minutes.");
        playQuiz(c, await makeQuiz(c, v.topic), {
          timed: Math.round(+v.time * 60),
        });
      },
      learn,
    ),
    a(
      "hints",
      "Reveal one hint at a time",
      [topic],
      async (c, v) => {
        const result = await c.json(
          "Write a progressively more specific hint, governing rule, then a complete worked step. Treat supplied notes as evidence.",
          v.topic +
            "\n" +
            ranked(v.topic, passages(c.docs), 3)
              .map((r) => r.text)
              .join("\n"),
          {
            type: "object",
            required: ["nudge", "rule", "step"],
            additionalProperties: false,
            properties: {
              nudge: { type: "string" },
              rule: { type: "string" },
              step: { type: "string" },
            },
          },
          c.signal,
        );
        for (const [i, k] of ["nudge", "rule", "step"].entries()) {
          const details = el("details"),
            heading = el(
              "summary",
              ["First nudge", "Relevant rule", "Worked step"][i],
            );
          details.append(heading, el("p", result[k]));
          c.box.append(details);
        }
      },
      learn,
    ),
    a(
      "teachback",
      "Check how I explained it",
      [topic, A("mine", "Explain it in your own words", "")],
      async (c, v) => {
        if (!v.mine.trim()) throw Error("Enter your explanation.");
        return c.studyModel(
          "Compare the learner's explanation against the selected passages. Identify what is right, the single missing or wrong piece, and one test question. Distinguish unverified details.",
          v,
          c.signal,
        );
      },
      learn,
    ),
    a(
      "distractors",
      "Why was each choice tempting?",
      [
        A("question", "Question and answer choices", ""),
        field("key", "Correct choice"),
      ],
      (c, v) =>
        c.studyModel(
          "For each choice give the misconception that makes it tempting and the precise distinction from the given answer. If the given key conflicts with evidence, flag it.",
          v,
          c.signal,
        ),
      learn,
    ),
    a(
      "cloze",
      "Practice exact wording from a passage",
      [
        A(
          "source",
          "Original passage",
          (c, t) => t?.refs?.[0]?.text || c.docs[0]?.chunks[0]?.text || "",
        ),
        field("term", "Term to hide"),
      ],
      (c, v) => {
        if (!v.term.trim() || !v.source.includes(v.term))
          throw Error("Enter a term exactly as it appears in the passage.");
        const inp = el("input");
        inp.setAttribute("aria-label", "Missing term");
        const out = el("output");
        c.box.append(
          el("p", v.source.split(v.term).join("_____")),
          inp,
          button(
            "Check",
            () =>
              (out.textContent =
                inp.value.trim().toLowerCase() === v.term.trim().toLowerCase()
                  ? "Correct."
                  : "The source uses “" + v.term + "”."),
          ),
          out,
        );
      },
      learn,
    ),
    a(
      "cases",
      "Compare cases differing in one assumption",
      [topic],
      (c, v) =>
        c.studyModel(
          "Teach this with two nearly identical cases. Keep all facts constant except one named assumption. Ask the learner to predict each result, then explain why that single change matters.",
          v,
          c.signal,
        ),
      learn,
    ),
    a(
      "transfer",
      "Try it in another setting",
      [topic, field("where", "New setting", "text", "At work")],
      (c, v) =>
        c.studyModel(
          "Create a concrete transfer problem in the requested new setting. State the problem before revealing the solution and identify where the analogy breaks down.",
          v,
          c.signal,
        ),
      learn,
    ),
    a(
      "examplan",
      "Plan backward from an exam",
      [
        field("end", "Exam date", "date"),
        N("minutes", "Minutes available each day", "25"),
        A("chapters", "Chapters or topics, one per line", (c) =>
          c.docs.map((d) => d.name).join("\n"),
        ),
      ],
      (_, v) => examPlan(v.chapters, v.end, +v.minutes),
      learn,
    ),
    a(
      "paperquiz",
      "Print a practice set and separate answer key",
      [topic],
      async (c, v) => {
        const q = await makeQuiz(c, v.topic);
        c.box.append(
          button("Print questions", () =>
            printable(
              "TD Desk practice",
              q.flatMap((x, i) => [
                ["h3", i + 1 + ". " + x.prompt],
                ...x.options.map((s) => ["p", s]),
              ]),
            ),
          ),
          button("Print answer key", () =>
            printable(
              "TD Desk answer key",
              q.map((x, i) => [
                "p",
                i + 1 + ". " + x.options[x.correct] + " · " + x.why,
              ]),
            ),
          ),
        );
      },
      learn,
    ),
    a(
      "sharequiz",
      "Share a self-grading offline quiz",
      [topic],
      async (c, v) => {
        const q = await makeQuiz(c, v.topic);
        download("TD-practice.html", quizPack(q), "text/html");
        return "The quiz is ready. Answers and grading stay in the recipient’s browser.";
      },
      learn,
    ),
  ];
}
