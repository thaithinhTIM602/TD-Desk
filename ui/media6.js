import { action, field, el, button, download } from "./panel6.js";
import { alignSlides } from "./files6.js";
import { renderVisual, validVisual } from "./concept-visual.js";
const language = field("lang", "Spoken language", "select", "auto", [
  ["auto", "Detect"],
  ["en", "English"],
  ["vi", "Vietnamese"],
]);
function mediaPick(c, b) {
  const u = URL.createObjectURL(b),
    a = el("audio");
  a.controls = true;
  a.src = u;
  c.signal.addEventListener(
    "abort",
    () => {
      a.pause();
      URL.revokeObjectURL(u);
    },
    { once: true },
  );
  return a;
}
async function transcript(c, blob, lang) {
  if (!blob?.size) throw Error("Choose or record audio first.");
  if (c.private())
    throw Error("Open a saved chat to import audio into this project.");
  const status = await c.raw("/desk/lab/status");
  if (!status.speech)
    throw Error(
      "Run Download Lecture Model.command once while online, then reopen TD Desk. Transcription runs on this Mac.",
    );
  const b = await c.raw("/desk/lab/blob", "POST", blob, c.signal);
  const result = await c.raw(
    "/desk/lab/transcribe",
    "POST",
    JSON.stringify({ blob: b.id, language: lang }),
    c.signal,
  );
  return { ...result, blob: b.id };
}
function poseFilm(v, sec) {
  const pages = [];
  if (!validVisual(v))
    throw Error("Select a stick drawing or character conversation first.");
  const host = el("div");
  renderVisual(host, v);
  const panels = host.querySelectorAll(".drawing-panels > div");
  for (const node of panels) {
    const frame = node.cloneNode(true);
    frame.querySelectorAll("button").forEach((b) => b.remove());
    pages.push(frame.outerHTML);
  }
  if (!pages.length)
    throw Error("Select a stick comic or character conversation first.");
  return (
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src ' +
    "'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'" +
    '"><title>TD Desk flipbook</title><style>body{font:21px system-ui;background:#efeadf;color:#171b1c;max-width:48rem;margin:2rem auto}article{padding:2rem}svg{display:block;max-width:26rem;max-height:35vh}button,input{font:inherit}article[hidden]{display:none}</style><h1>Stick-figure flipbook</h1>' +
    pages
      .map((p, i) => "<article " + (i ? "hidden" : "") + ">" + p + "</article>")
      .join("") +
    '<button id="play">Pause</button> <label>Seconds per panel <input id="delay" type="number" min=".5" max="20" step=".5" value="' +
    sec +
    '"></label><script>const frames=[...document.querySelectorAll("article")];let i=0,timer;function run(){clearInterval(timer);timer=setInterval(()=>{frames[i].hidden=true;i=(i+1)%frames.length;frames[i].hidden=false},1000*Math.max(.5,Math.min(20,Number(delay.value)||3)))}play.onclick=()=>{if(timer){clearInterval(timer);timer=null;play.textContent="Play"}else{run();play.textContent="Pause"}};delay.onchange=()=>{if(timer)run()};run();</script>'
  );
}
export function mediaActions() {
  return [
    action(
      "lecture",
      "Listen to the moment a slide was explained",
      "Source notes",
      [
        field("recording", "Lecture recording", "file", "", "audio/*,video/*"),
        language,
        field("chunk", "Find a phrase in the transcript"),
      ],
      async (c, v) => {
        const slides = c.docs
          .filter((d) => d.kind === "slides")
          .flatMap((d) =>
            d.chunks.map((x) => ({ ...x, anchor: d.name + " · " + x.anchor })),
          );
        const speech = await transcript(c, v.recording, v.lang);
        const aud = mediaPick(c, v.recording);
        c.box.append(aud);
        const jump = (a, n) =>
          button(a, () => {
            aud.currentTime = n;
            return aud.play();
          });
        for (const m of alignSlides(slides, speech.segments)) {
          c.box.append(
            m.match
              ? jump(
                  m.slide + " · " + Math.round(m.match.start) + " s",
                  m.match.start,
                )
              : el("p", m.slide + " · no close spoken match"),
          );
        }
        for (const s of speech.segments.filter(
          (s) =>
            !v.chunk || s.text.toLowerCase().includes(v.chunk.toLowerCase()),
        ))
          c.box.append(jump(Math.floor(s.start) + " s · " + s.text, s.start));
        await c.update("lectures", (o) => ({
          items: [
            ...(o.items || []).filter((i) => i.blob !== speech.blob),
            {
              ...speech,
              name: v.recording.name,
              kind: v.recording.type || "audio/mpeg",
              slides: alignSlides(slides, speech.segments),
            },
          ].slice(-20),
        }));
      },
    ),
    action(
      "replay",
      "Reopen a saved lecture",
      "Source notes",
      [],
      async (c) => {
        const saved = (await c.get("lectures")).items || [];
        for (const item of saved) {
          c.box.append(
            button(item.name, async () => {
              const b = await c.blob(item.blob);
              const audio = mediaPick(c, b);
              c.box.append(audio);
              for (const x of item.slides || [])
                if (x.match)
                  c.box.append(
                    button(x.slide, () => {
                      audio.currentTime = x.match.start;
                      return audio.play();
                    }),
                  );
            }),
          );
        }
        if (!saved.length) return "No lectures saved in this project.";
      },
    ),
    action(
      "dictate",
      "Dictate an offline question",
      "Chat",
      [
        language,
        field(
          "file",
          "Use an audio file instead (optional)",
          "file",
          "",
          "audio/*",
        ),
      ],
      async (c, v) => {
        async function decode(blob) {
          c.progress("Transcribing on this Mac…");
          const result = await transcript(c, blob, v.lang);
          const inp = el("textarea");
          inp.value = result.segments.map((x) => x.text.trim()).join(" ");
          inp.setAttribute("aria-label", "Edit your transcript");
          c.box.append(
            inp,
            button("Use in composer", () => c.compose(inp.value)),
          );
          c.progress("");
        }
        if (v.file) {
          await decode(v.file);
          return;
        }
        const status = await c.raw("/desk/lab/status");
        if (!status.speech)
          throw Error(
            "Download the optional lecture model on Wi-Fi and reopen TD Desk first.",
          );
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
          throw Error("Use an audio file in this browser.");
        let stream = null,
          rec = null,
          parts = [];
        const stop = () => {
          if (rec?.state === "recording") rec.stop();
          stream?.getTracks().forEach((t) => t.stop());
        };
        c.signal.addEventListener("abort", stop, { once: true });
        c.box.append(
          button("Start microphone", async (b) => {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (c.signal.aborted) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            rec = new MediaRecorder(stream);
            rec.ondataavailable = (e) => {
              if (e.data.size) parts.push(e.data);
            };
            rec.onstop = async () => {
              if (!c.signal.aborted)
                try {
                  await decode(new Blob(parts, { type: rec.mimeType }));
                } catch (e) {
                  c.progress(e.message);
                }
            };
            rec.start();
            b.disabled = true;
          }),
          button("Stop and transcribe", stop),
        );
      },
    ),
    action(
      "cast",
      "Save recurring stick characters",
      "Moon · graphs and drawings",
      [
        field("left", "First character", "text", "Alex"),
        field("right", "Second character", "text", "Jordan"),
        field("traits", "Appearance, roles or gestures", "area", ""),
      ],
      async (c, v) => {
        if (!v.left.trim() || !v.right.trim() || v.left === v.right)
          throw Error("Choose two different names.");
        await c.update("cast", () => v);
        return (
          "Saved " +
          v.left +
          " and " +
          v.right +
          " for later comics in this project."
        );
      },
    ),
    action(
      "flipbook",
      "Export an animated comic",
      "Moon · graphs and drawings",
      [field("sec", "Seconds per panel", "number", "3")],
      (c, v) => {
        const turn = c.anchor?.visual
          ? c.anchor
          : [...c.turns]
              .reverse()
              .find((t) => t.visual?.layout === "dialogue" || t.visual?.panels);
        if (!turn || !validVisual(turn.visual))
          throw Error("Select a comic first.");
        download(
          "TD-stick-flipbook.html",
          poseFilm(turn.visual, Math.min(20, Math.max(0.5, +v.sec || 3))),
          "text/html",
        );
        return "Open the downloaded flipbook offline. Play, pause or change its pace.";
      },
    ),
  ];
}
