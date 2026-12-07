import {
  action,
  field,
  el,
  button,
  dataTable,
  download,
  fileImage,
  touchable,
} from "./panel6.js";
import { expr, evaluate } from "./math6.js";
import { scatterData } from "./files6.js";
import { ranked, passages } from "./text6.js";
import { renderVisual, validVisual } from "./concept-visual.js";
const svgNS = "http://www.w3.org/2000/svg";
const shape = (k, atts, txt) => {
  const s = document.createElementNS(svgNS, k);
  for (const [n, v] of Object.entries(atts)) s.setAttribute(n, v);
  if (txt != null) s.textContent = txt;
  return s;
};
const f = (n) => Number(n.toPrecision(5));
export function graphSeries(t) {
  return (t?.visual?.series || []).map((s) => ({
    name: s.name,
    pts: (s.points || []).map((p, i) => ({ x: p[0], y: p[1], row: i + 1 })),
  }));
}
export function chart(
  host,
  series,
  xlabel,
  ylabel,
  { log = false, points = false, description = "", select = null } = {},
) {
  const all = series
    .flatMap((s) => s.pts)
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!all.length) throw Error("No numeric points to graph.");
  if (log && all.some((p) => p.y <= 0))
    throw Error("A logarithmic axis requires positive y values.");
  const yy = (y) => (log ? Math.log10(y) : y);
  let minX = Math.min(...all.map((p) => p.x)),
    maxX = Math.max(...all.map((p) => p.x)),
    minY = Math.min(...all.map((p) => yy(p.y))),
    maxY = Math.max(...all.map((p) => yy(p.y)));
  if (minX === maxX) {
    minX--;
    maxX++;
  }
  if (minY === maxY) {
    minY--;
    maxY++;
  }
  const mapX = (x) => 62 + (460 * (x - minX)) / (maxX - minX),
    mapY = (y) => 224 - (190 * (yy(y) - minY)) / (maxY - minY);
  const g = shape("svg", {
    viewBox: "0 0 550 275",
    role: "img",
    "aria-label": description || ylabel + " versus " + xlabel,
  });
  const colors = ["#f3b480", "#81d5ce", "#cdadf7", "#f3de78"];
  g.append(
    shape("path", { d: "M62 26V224H525", stroke: "#a4b0ba", fill: "none" }),
  );
  for (let i = 0; i <= 4; i++) {
    const xx = minX + ((maxX - minX) * i) / 4,
      yt = minY + ((maxY - minY) * i) / 4,
      y = log ? 10 ** yt : yt;
    g.append(
      shape(
        "text",
        { x: mapX(xx), y: 242, "text-anchor": "middle", "font-size": 11 },
        f(xx),
      ),
      shape(
        "text",
        { x: 56, y: mapY(y) + 4, "text-anchor": "end", "font-size": 11 },
        f(y),
      ),
    );
  }
  g.append(
    shape("text", { x: 290, y: 266, "text-anchor": "middle" }, xlabel),
    shape(
      "text",
      { x: 8, y: 17, "font-size": 12 },
      ylabel + (log ? " · log scale" : ""),
    ),
  );
  const report = el("output");
  for (const [i, s] of series.entries()) {
    const color = colors[i % colors.length];
    if (!points)
      g.append(
        shape("polyline", {
          points: s.pts.map((p) => mapX(p.x) + "," + mapY(p.y)).join(" "),
          fill: "none",
          stroke: color,
          "stroke-width": 2.5,
        }),
      );
    for (const p of s.pts) {
      if (!points && s.pts.length > 18) continue;
      const dot = shape("circle", {
        cx: mapX(p.x),
        cy: mapY(p.y),
        r: points ? 5 : 3,
        fill: color,
        tabindex: "0",
        role: "button",
        "aria-label":
          (p.label || s.name) +
          " · " +
          xlabel +
          " " +
          f(p.x) +
          ", " +
          ylabel +
          " " +
          f(p.y),
      });
      const show = () => {
        report.textContent =
          (p.label || s.name) +
          " · " +
          xlabel +
          " " +
          f(p.x) +
          " · " +
          ylabel +
          " " +
          f(p.y);
        select?.(p);
      };
      dot.onclick = show;
      dot.onfocus = show;
      dot.onkeydown = (e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          show();
        }
      };
      g.append(dot);
    }
  }
  host.replaceChildren(
    g,
    el(
      "p",
      series
        .map((s, i) => ["●", "◆", "▲", "■"][i % 4] + " " + s.name)
        .join("     "),
    ),
    report,
  );
  return g;
}
export function graphTable(t) {
  const series = graphSeries(t);
  if (!series.length) throw Error("Select a quantitative graph first.");
  return dataTable(
    [
      "Series",
      t.visual.xLabel || "x",
      t.visual.yLabel || "y",
      "Slope from previous point",
    ],
    series.flatMap((s) =>
      s.pts.map((p, i) => [
        s.name,
        p.x,
        p.y,
        i && p.x !== s.pts[i - 1].x
          ? f((p.y - s.pts[i - 1].y) / (p.x - s.pts[i - 1].x))
          : "—",
      ]),
    ),
  );
}
export function graphsCSV(series) {
  const esc = (s) => '"' + String(s).replaceAll('"', '""') + '"';
  return [
    ["Series", "x", "y", "Source row"],
    ...series.flatMap((s) => s.pts.map((p) => [s.name, p.x, p.y, p.row ?? ""])),
  ]
    .map((r) =>
      r
        .map((v) =>
          typeof v === "number"
            ? v
            : esc(/^[=+@\t\r]/.test(String(v)) ? "'" + v : v),
        )
        .join(","),
    )
    .join("\r\n");
}
function controlsRange(box, title, min, max, v, step, update) {
  const label = el("label", title),
    input = el("input"),
    value = el("output");
  input.type = "range";
  Object.assign(input, { min, max, step, value: v });
  input.setAttribute("aria-label", title);
  label.append(input, value);
  box.append(label);
  input.oninput = () => {
    value.textContent = f(+input.value);
    update(+input.value);
  };
  return input;
}
const textarea = (k, l, v) => field(k, l, "area", v),
  sel = (k, l, o, v) => field(k, l, "select", v, o);
const options = (c) =>
  c.docs.filter((d) => d.sheets?.length).map((d) => d.name);
function sheetOf(c, v) {
  const d = c.docs.find((d) => d.name === v.book);
  const s =
    d?.sheets?.find((x) => x.name === v.sheet) ||
    (!v.sheet ? d?.sheets?.[0] : null);
  if (!s) throw Error("Select an imported workbook and a valid sheet name.");
  return s;
}
export const sheetFields = [
  sel("book", "Workbook", options),
  field("sheet", "Worksheet (blank uses first)"),
];
export const getSheet = sheetOf;
const readPoints = (s) =>
  s
    .trim()
    .split(/\n/)
    .map((row, i) => {
      const v = row.split(/[,\s]+/).map(Number);
      if (v.length !== 2 || v.some((n) => !Number.isFinite(n)))
        throw Error("Enter one x,y pair per line.");
      return { x: v[0], y: v[1], row: i + 1 };
    });
export function visualActions() {
  const group = "Moon · graphs and drawings",
    a = (k, t, fields, run, detail) => action(k, t, group, fields, run, detail);
  return [
    a(
      "sketch",
      "Check my graph sketch",
      [
        sel("curve", "Expected curve", [
          "Demand y = 10 − x",
          "Supply y = x",
          "Both curves",
        ]),
        field("x", "Your horizontal axis", "text", "Quantity"),
        field("y", "Your vertical axis", "text", "Price"),
      ],
      (c, v) => {
        const canvas = el("canvas");
        canvas.width = 500;
        canvas.height = 350;
        canvas.setAttribute(
          "aria-label",
          "Sketch curves on axes from zero to ten",
        );
        const g = canvas.getContext("2d");
        const marks = [],
          msg = el("output");
        const map = (p) => ({
          x: ((p.x - 45) * 10) / 420,
          y: ((310 - p.y) * 10) / 270,
        });
        const base = () => {
          g.fillStyle = "#faf6ec";
          g.fillRect(0, 0, 500, 350);
          g.strokeStyle = "#354047";
          g.beginPath();
          g.moveTo(45, 40);
          g.lineTo(45, 310);
          g.lineTo(465, 310);
          g.stroke();
          g.fillStyle = "#252c31";
          g.font = "13px sans-serif";
          g.fillText(v.x, 210, 345);
          g.fillText(v.y, 5, 20);
          g.fillText("0", 30, 325);
          g.fillText("10", 455, 325);
          g.fillText("10", 20, 44);
        };
        base();
        c.box.append(
          el(
            "p",
            "Draw each curve in one stroke. Both curves cross at (5, 5).",
          ),
          canvas,
          msg,
        );
        touchable(canvas, (k, p) => {
          if (k === "start") {
            marks.push([]);
            g.beginPath();
            g.moveTo(p.x, p.y);
            g.strokeStyle = marks.length === 1 ? "#286585" : "#ab6433";
            g.lineWidth = 3;
          }
          marks.at(-1)?.push(map(p));
          if (k === "move") {
            g.lineTo(p.x, p.y);
            g.stroke();
          }
        });
        c.box.append(
          button("Check and overlay", () => {
            const targets =
              v.curve === "Both curves"
                ? [-1, 1]
                : [v.curve.startsWith("Demand") ? -1 : 1];
            if (marks.filter((m) => m.length > 2).length < targets.length)
              throw Error("Draw one complete stroke per curve.");
            const notes = [];
            const used = new Set();
            for (const s of targets) {
              let best = null;
              for (const [i, p] of marks.entries()) {
                if (used.has(i) || p.length < 3) continue;
                const err =
                  p.reduce(
                    (a, q) => a + Math.abs(q.y - (s < 0 ? 10 - q.x : q.x)),
                    0,
                  ) / p.length;
                if (!best || err < best.err) best = { i, p, err };
              }
              if (!best) continue;
              used.add(best.i);
              const xs = best.p.map((q) => q.x);
              const span = Math.max(...xs) - Math.min(...xs);
              const center = best.p.filter((q) => Math.abs(q.x - 5) < 0.7);
              const nearCross = center.some((q) => Math.abs(q.y - 5) < 1);
              notes.push(
                (s < 0 ? "Demand" : "Supply") +
                  ": " +
                  (best.err < 0.85
                    ? "close to the expected line"
                    : "check slope or intercept") +
                  "; " +
                  (span > 7
                    ? "covers both ends"
                    : "extend nearer the intercepts") +
                  (targets.length > 1
                    ? nearCross
                      ? "; passes near (5, 5)"
                      : "; check the intersection"
                    : ""),
              );
              g.setLineDash([7, 5]);
              g.strokeStyle = s < 0 ? "#af3d32" : "#168951";
              g.beginPath();
              g.moveTo(45, s < 0 ? 40 : 310);
              g.lineTo(465, s < 0 ? 310 : 40);
              g.stroke();
              g.setLineDash([]);
            }
            notes.push(
              /quantity/i.test(v.x) && /price/i.test(v.y)
                ? "Axes correctly labeled."
                : "For this market put quantity horizontally and price vertically.",
            );
            msg.textContent = notes.join("\n");
          }),
          button("Clear sketch", () => {
            marks.length = 0;
            msg.textContent = "";
            base();
          }),
        );
      },
    ),
    a("shift", "Shift demand or move along it", [], (c) => {
      const host = el("div"),
        status = el("output");
      const state = { d: 0, p: 20 };
      function draw() {
        const demand = (i) =>
          Array.from({ length: 6 }, (_, k) => ({
            x: 100 + i - 2 * k * 10,
            y: k * 10,
          }));
        const eqP = (80 + state.d) / 4,
          eqQ = 20 + 2 * eqP;
        chart(
          host,
          [
            { name: "Original demand", pts: demand(0) },
            { name: "Shifted demand", pts: demand(state.d) },
            {
              name: "Supply",
              pts: Array.from({ length: 6 }, (_, i) => ({
                x: 20 + 2 * i * 10,
                y: i * 10,
              })),
            },
            {
              name: "Price",
              pts: [
                { x: 0, y: state.p },
                { x: Math.max(100 + state.d, 120), y: state.p },
              ],
            },
          ],
          "Quantity",
          "Price",
        );
        status.textContent =
          "At price " +
          state.p +
          ", quantity demanded is " +
          (100 + state.d - 2 * state.p) +
          ". Equilibrium: price " +
          eqP +
          ", quantity " +
          eqQ +
          ".";
      }
      const shift = controlsRange(
        c.box,
        "Demand shift (quantity at every price)",
        -20,
        30,
        0,
        1,
        (v) => {
          state.d = v;
          draw();
        },
      );
      controlsRange(c.box, "Move along demand (price)", 0, 45, 20, 1, (v) => {
        state.p = v;
        draw();
      });
      c.box.append(host, status);
      draw();
      let x0 = 0,
        initial = 0;
      host.onpointerdown = (e) => {
        x0 = e.clientX;
        initial = state.d;
        host.setPointerCapture(e.pointerId);
      };
      host.onpointermove = (e) => {
        if (host.hasPointerCapture(e.pointerId)) {
          shift.value = Math.round(initial + (e.clientX - x0) / 6);
          shift.oninput();
        }
      };
    }),
    a(
      "tangent",
      "Bring two points together",
      [
        field("expr", "Function of x", "text", "x^2"),
        field("x", "Fixed x", "number", "2"),
      ],
      (c, v) => {
        const t = expr(v.expr),
          x = +v.x,
          b = el("div"),
          out = el("output");
        function draw(h) {
          const p = evaluate(t, x),
            q = evaluate(t, x + h),
            m = (q - p) / h;
          if (!Number.isFinite(m))
            throw Error("The function is undefined here.");
          const sample = Array.from({ length: 101 }, (_, i) => {
            const a = x - 2 + i * 0.05;
            return { x: a, y: evaluate(t, a) };
          }).filter((p) => Number.isFinite(p.y));
          chart(
            b,
            [
              { name: "Function", pts: sample },
              {
                name: "Secant",
                pts: [
                  { x: x - 2, y: p - 2 * m },
                  { x: x + 3, y: p + 3 * m },
                ],
              },
              {
                name: "Two points",
                pts: [
                  { x, y: p },
                  { x: x + h, y: q },
                ],
              },
            ],
            "x",
            "y",
          );
          out.textContent = "Separation " + f(h) + " · slope " + f(m);
        }
        const slider = controlsRange(
          c.box,
          "Distance between points",
          0.01,
          2,
          1,
          0.01,
          draw,
        );
        c.box.append(
          button("Animate", () => {
            let h = +slider.value;
            if (h <= 0.011) h = 1;
            const timer = setInterval(() => {
              if (!c.dialog.open || !slider.isConnected || h <= 0.011) {
                clearInterval(timer);
                return;
              }
              h = Math.max(0.01, h * 0.9);
              slider.value = h;
              slider.oninput();
            }, 80);
          }),
          b,
          out,
        );
        draw(1);
      },
    ),
    a(
      "scatter",
      "Plot worksheet columns",
      [
        ...sheetFields,
        field("x", "X column", "text", "A"),
        field("y", "Y column", "text", "B"),
      ],
      (c, v) => {
        const s = sheetOf(c, v),
          rows = scatterData(s, v.x.toUpperCase(), v.y.toUpperCase());
        chart(c.box, [{ name: s.name, pts: rows }], v.x, v.y, { points: true });
      },
    ),
    a(
      "scale",
      "Compare linear and log axes",
      [textarea("points", "x,y pairs", "1,10\n2,100\n3,1000")],
      (c, v) => {
        const series = [{ name: "Your data", pts: readPoints(v.points) }],
          box = el("div"),
          msg = el("p");
        const draw = (log) => {
          chart(box, series, "x", "y", { log });
          msg.textContent = log
            ? "Equal vertical distances represent equal ratios."
            : "Equal vertical distances represent equal differences.";
        };
        c.box.append(
          button("Linear", () => draw(false)),
          button("Logarithmic", () => draw(true)),
          box,
          msg,
        );
        draw(false);
      },
    ),
    a(
      "causalmap",
      "Trace evidence on a concept map",
      [
        textarea(
          "links",
          "One cause → effect per line",
          "Higher demand → Higher equilibrium price",
        ),
      ],
      (c, v) => {
        const refs = passages(c.docs);
        for (const l of v.links.split("\n").filter(Boolean)) {
          const parts = l.split(/→|->/);
          if (parts.length !== 2)
            throw Error("Use cause → effect for each line.");
          const line = el("p");
          line.append(
            el("span", parts[0]),
            button(" → ", () => {
              const hits = ranked(l, refs, 3);
              const box = el("div");
              box.append(
                el(
                  "p",
                  hits.length
                    ? "Candidate evidence. Open it to judge support for this arrow."
                    : "Import notes to attach evidence.",
                ),
              );
              for (const r of hits)
                box.append(
                  button(r.name + " · " + (r.page || r.section), () =>
                    c.openSource(r),
                  ),
                  el("p", r.text),
                );
              line.nextElementSibling?.classList.contains("map-evidence6") &&
                line.nextElementSibling.remove();
              box.className = "map-evidence6";
              line.after(box);
            }),
            el("span", parts[1]),
          );
          c.box.append(line);
        }
      },
    ),
    a(
      "timeline",
      "Plot a timeline with uncertain dates",
      [
        textarea(
          "events",
          "Start year, end year, event. Use ? for an unknown date.",
          "2019,2021,Field study\n2020,2020,Survey\n?,?,Undated notes",
        ),
      ],
      (c, v) => {
        const rows = v.events
          .split("\n")
          .filter(Boolean)
          .map((l) => {
            const [a, b, ...n] = l.split(",");
            return {
              a: a === "?" ? null : Number(a),
              b: b === "?" ? null : Number(b),
              n: n.join(",").trim(),
            };
          });
        if (
          rows.some(
            (r) =>
              !r.n ||
              (r.a !== null && !Number.isFinite(r.a)) ||
              (r.b !== null && !Number.isFinite(r.b)) ||
              (r.a != null && r.b != null && r.b < r.a),
          )
        )
          throw Error("Check names and date order.");
        const years = rows.flatMap((r) => [r.a, r.b]).filter(Number.isFinite);
        const lo = Math.min(...years),
          hi = Math.max(...years),
          x = (n) => 165 + (260 * (n - lo)) / (hi - lo || 1);
        const g = shape("svg", {
          viewBox: "0 0 560 " + (36 + rows.length * 34),
          role: "img",
          "aria-label": "Event ranges",
        });
        rows.forEach((r, i) => {
          const y = 37 + i * 34;
          g.append(shape("text", { x: 0, y, "font-size": 13 }, r.n));
          if (r.a == null && r.b == null) {
            g.append(shape("text", { x: 170, y }, "Date unknown"));
            return;
          }
          const a = x(r.a ?? lo),
            b = x(r.b ?? hi);
          g.append(
            shape("line", {
              x1: a,
              x2: b || a,
              y1: y - 3,
              y2: y - 3,
              stroke: "#83cfc5",
              "stroke-width": 6,
              "stroke-dasharray": r.a == null || r.b == null ? "4 3" : "",
            }),
            shape("circle", { cx: a, cy: y - 3, r: 3, fill: "#efb181" }),
            shape(
              "text",
              { x: 437, y, "font-size": 12 },
              (r.a ?? "?") + " – " + (r.b ?? "?"),
            ),
          );
        });
        c.box.append(g);
      },
    ),
    a(
      "calibrate",
      "Read approximate points from a chart image",
      [
        field("image", "Chart image", "file", "", "image/*"),
        field("x1", "Left anchor x", "number", "0"),
        field("y1", "Bottom anchor y", "number", "0"),
        field("x2", "Right anchor x", "number", "100"),
        field("y2", "Top anchor y", "number", "100"),
      ],
      async (c, v) => {
        const image = await fileImage(v.image),
          canvas = el("canvas");
        canvas.width = Math.min(image.width, 900);
        canvas.height = (canvas.width * image.height) / image.width;
        const g = canvas.getContext("2d");
        g.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pts = [],
          r = el("output");
        r.textContent =
          "Click the bottom-left known coordinate, the top-right known coordinate, then a data point. Use linear axes.";
        c.box.append(canvas, r);
        touchable(canvas, (k, p) => {
          if (k !== "start") return;
          pts.push(p);
          g.fillStyle = "#e95f46";
          g.fillRect(p.x - 3, p.y - 3, 6, 6);
          if (pts.length >= 3) {
            const [a, b] = pts;
            if (Math.abs(a.x - b.x) < 3 || Math.abs(a.y - b.y) < 3) {
              pts.length = 0;
              r.textContent =
                "The reference points need distinct x and y positions.";
              return;
            }
            r.textContent +=
              "\nApproximate x = " +
              f(+v.x1 + ((p.x - a.x) / (b.x - a.x)) * (v.x2 - v.x1)) +
              ", y = " +
              f(+v.y1 + ((p.y - a.y) / (b.y - a.y)) * (v.y2 - v.y1));
          } else
            r.textContent =
              pts.length === 1
                ? "Select the top-right known coordinate."
                : "Now select data points.";
        });
      },
    ),
    a(
      "graph-table",
      "Read graph points and slopes by keyboard",
      [],
      (c) => graphTable(c.anchor),
      null,
    ),
    a("csv", "Export plotted numbers as CSV", [], (c) => {
      const s = graphSeries(c.anchor);
      if (!s.length) throw Error("Open a chat with a numeric graph.");
      download("TD-graph.csv", graphsCSV(s), "text/csv");
      return "CSV prepared.";
    }),
  ];
}
