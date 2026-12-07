import {repairObjectTurns} from "./editable-scene.js";
import {repairedFoodTurns} from "./plated-food.js";
import {maxSharedHTMLBytes} from "./shared-import.js";
import { renderAnswer } from "./view.js";
import { sharePicker } from "./share-select.js";
import {
  renderVisual,
  validVisual,
  visualTranscript,
} from "./concept-visual.js";
const $ = (id) => document.getElementById(id);
const make = (tag, value) => {
  const el = document.createElement(tag);
  if (value) el.textContent = value;
  return el;
};
const paperCSS =
  ".answer-table{overflow-x:auto}table{border-collapse:collapse;margin:12px 0}th,td{border:1px solid #afbcbd;padding:.45em .7em;text-align:left}pre{white-space:pre-wrap}math[display=block]{margin:.8em 0} :root{color-scheme:light}*{box-sizing:border-box}body{max-width:810px;padding:36px clamp(16px,5vw,48px);margin:auto;font:17px/1.58 system-ui,sans-serif;color:#253443;background:#fffdf8;overflow-wrap:anywhere}header{border-bottom:2px solid #294950;margin-bottom:32px}header small,h2{font:650 13px system-ui;letter-spacing:.045em;color:#446268}h1,h3{font:normal 2.2rem/1.15 Georgia,serif}h3{font-size:1.6rem}section{margin:28px 0}article{border-bottom:1px solid #d6d7ce;margin:0 0 28px}p{white-space:pre-wrap}figure{margin:10px 0 24px}.drawing-panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(235px,100%),1fr));gap:10px}svg{width:100%;height:auto;display:block}.local-picture img{max-width:100%;height:auto;display:block}.plot-legend{display:flex;gap:1rem;flex-wrap:wrap}.plot-legend i{display:inline-block;width:20px;margin-right:6px}.visual-items li{margin:10px 0}.visual-items p{margin:2px 0}.visual-track{display:block;position:relative;height:10px;background:#e4e6da}.visual-track span{position:absolute;top:0;bottom:0;background:#4c8588}.step-number{margin-right:10px}.bar-value{margin-left:10px}footer{color:#667;font-size:13px}";
function transcript(chat) {
  const blocks = [chat.title || "TD Desk conversation"];
  for (const t of chat.turns || []) {
    if (t.figureOnly) blocks.push(visualTranscript(t.visual));
    else
      blocks.push(
        "You\n" +
          (t.question || "") +
          (t.selection
            ? "\nSelected " + t.selection.label + ": " + t.selection.text
            : ""),
        "TD Desk" +
          (t.complete ? "" : " (incomplete)") +
          "\n" +
          (validVisual(t.visual) ? visualTranscript(t.visual) : t.answer || ""),
      );
    for (const r of t.shareRefs || [])
      blocks.push(
        "Source: " +
          r.name +
          (r.page ? " · p. " + r.page : " · " + (r.anchor || "")) +
          "\n" +
          (r.rawText || r.text),
      );
    if (!t.figureOnly && t.review?.answer)
      blocks.push("Second opinion\n" + t.review.answer);
  }
  return blocks.join("\n\n");
}
function snapshotFile(chat) {
  const doc = document.implementation.createHTMLDocument(
    chat.title || "TD Desk conversation",
  );
  doc.documentElement.lang = "en";
  const marker = make("meta");
  marker.name = "td-snapshot-version";
  marker.content = "2";
  doc.head.append(marker);
  const charset = make("meta");
  charset.setAttribute("charset", "utf-8");
  doc.head.prepend(charset);
  const policy = make("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content =
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";
  doc.head.prepend(policy);
  const viewport = make("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  doc.head.append(viewport, make("style", paperCSS));
  const head = make("header");
  head.append(
    make("small", "TD Desk · Shared conversation"),
    make("h1", chat.title || "Conversation"),
  );
  doc.body.append(head);
  for (const t of chat.turns || []) {
    const turn = make("article"),
      question = make("section");
    // Preserve the selected, already redacted text for opening this copy on another Mac.
    const content = make("template");
    content.setAttribute("data-td-turn", "");
    const {question: prompt, answer: reply, complete, figureOnly, selection, review, shareRefs} = t;
    content.content.append(doc.createTextNode(JSON.stringify({question:prompt, answer:reply, complete:!!complete, figureOnly, selection, review, shareRefs})));
    turn.append(content);
    question.append(make("h2", "You"), make("p", t.question || ""));
    if (t.selection)
      question.append(
        make(
          "blockquote",
          "Selected " + t.selection.label + " · " + t.selection.text,
        ),
      );
    const answer = make("section");
    answer.append(
      make("h2", "TD Desk" + (t.complete ? "" : " · Incomplete reply")),
    );
    if (validVisual(t.visual)) {
      const payload = make("template");
      payload.setAttribute("data-td-figure", "");
      payload.content.append(doc.createTextNode(JSON.stringify(t.visual)));
      turn.append(payload);
      const view = make("div");
      renderVisual(view, t.visual);
      view.querySelectorAll("button,.sketch-format-note").forEach((b) => b.remove());
      answer.append(view);
    } else {
      const body = make("div");
      renderAnswer(body, t.answer || "", true);
      answer.append(body);
    }
    if (!t.figureOnly && t.review?.answer) {
      const body = make("div");
      renderAnswer(body, t.review.answer, true);
      answer.append(make("h2", "Second opinion"), body);
    }
    for (const r of t.shareRefs || [])
      answer.append(
        make(
          "h2",
          r.name + (r.page ? " · p. " + r.page : " · " + (r.anchor || "")),
        ),
        make("blockquote", r.rawText || r.text),
      );
    if (!t.figureOnly) turn.append(question);
    turn.append(answer);
    doc.body.append(turn);
  }
  const stem =
    (chat.title || "Conversation")
      .replace(/[^\p{L}\p{N} ._-]/gu, "")
      .trim()
      .slice(0, 75) || "Conversation";
  return new File(
    ["<!doctype html>\n", doc.documentElement.outerHTML],
    stem + ".html",
    { type: "text/html" },
  );
}
export function mountShare(journal) {
  const dialog = $("share-dialog"),
    status = $("share-status"),
    preview = $("share-preview");
  let select = null,
    chat = null,
    file = null;
  function selected() {
    return (chat ??= select());
  }
  function shareFile() {
    file ??= snapshotFile(selected());
    if (file.size > maxSharedHTMLBytes)
      status.textContent = "This copy opens in a browser. To import it into TD Desk, select fewer exchanges and export again (96 MiB per file).";
    return file;
  }
  function update() {
    file = chat = null;
    const hasTurns = select.hasTurns();
    for (const id of ["download-share", "copy-share", "native-share"])
      $(id).disabled = !hasTurns;
    const read = $("share-text");
    read.value = "";
    read.hidden = true;
    $("share-title").textContent = select.title();
    if (preview.open)
      $("share-preview-text").textContent = transcript(selected());
    status.textContent = "";
  }
  async function open(id) {
    try {
      const previous = await journal.read(id);
      if (!previous?.turns?.length)
        throw Error("Send a message before sharing this chat.");
      preview.open = false;
      select = sharePicker($("share-options53"), {...previous,turns:repairObjectTurns(repairedFoodTurns(previous.turns))}, update);
      const probe = new File([""], "Conversation.html", { type: "text/html" });
      $("native-share").hidden = !navigator.canShare?.({ files: [probe] });
      update();
      dialog.showModal();
    } catch (e) {
      $("status").textContent = e.message;
    }
  }
  preview.ontoggle = () => {
    if (preview.open && select)
      $("share-preview-text").textContent = transcript(selected());
    else $("share-preview-text").textContent = "";
  };
  $("download-share").onclick = () => {
    const f = shareFile(),
      url = URL.createObjectURL(f),
      link = make("a");
    link.href = url;
    link.download = f.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status.textContent = "Your chat copy is ready in Downloads.";
  };
  $("copy-share").onclick = async () => {
    const text = transcript(selected());
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Chat text copied.";
    } catch {
      const t = $("share-text");
      t.hidden = false;
      t.value = text;
      t.select();
      status.textContent = "Press Command-C to copy the selected text.";
    }
  };
  $("native-share").onclick = async () => {
    try {
      await navigator.share({ files: [shareFile()], title: selected().title });
    } catch (e) {
      if (e.name !== "AbortError")
        status.textContent = "Use Download HTML to share the file.";
    }
  };
  $("close-share").onclick = () => dialog.close();
  dialog.onclose = () => {
    file = chat = select = null;
    preview.open = false;
    $("share-preview-text").textContent = "";
    $("share-options53").replaceChildren();
    $("share-text").value = "";
    $("share-text").hidden = true;
  };
  $("share-current").onclick = () => open(journal.thread);
  return open;
}
