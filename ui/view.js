export function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}
// Convert single-dollar inline formulas; keep currency, escaped dollars and display blocks intact.
function currencyAwareMath(value) {
  let out = "",
    i = 0;
  while (i < value.length) {
    const at = value.indexOf("$", i);
    if (at < 0) return out + value.slice(i);
    out += value.slice(i, at);
    if (at > 0 && value[at - 1] === "\\") {
      out += "$";
      i = at + 1;
      continue;
    }
    if (value.startsWith("$$", at)) {
      const end = value.indexOf("$$", at + 2);
      if (end < 0) return out + value.slice(at);
      out += value.slice(at, end + 2);
      i = end + 2;
      continue;
    }
    let end = at + 1;
    while ((end = value.indexOf("$", end)) >= 0 && value[end - 1] === "\\")
      end++;
    if (end < 0) return out + value.slice(at);
    const inside = value.slice(at + 1, end);
    const formula =
      !value.startsWith("$$", end) &&
      inside.trim() === inside &&
      !inside.includes("\n") &&
      /\\[A-Za-z]+|[=^_<>]|(?:\d|\})\s*[+*/-]\s*(?:\d|[A-Za-z])|^[A-Za-z]$/.test(
        inside,
      );
    if (formula) {
      out += "\\(" + inside + "\\)";
      i = end + 1;
    } else {
      out += "$";
      i = at + 1;
    }
  }
  return out;
}
function inline(parent, value) {
  for (const piece of value.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g)) {
    if (piece.startsWith("`") && piece.endsWith("`") && piece.length > 2)
      parent.append(element("code", piece.slice(1, -1)));
    else if (piece.startsWith("**") && piece.endsWith("**") && piece.length > 4)
      parent.append(element("strong", currencyAwareMath(piece.slice(2, -2))));
    else parent.append(document.createTextNode(currencyAwareMath(piece)));
  }
}
function tableCells(line) {
  let s = line.trim();
  if (!s.includes("|")) return null;
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells = [];
  let cell = "",
    code = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\" && s[i + 1] === "|") {
      cell += "|";
      i++;
      continue;
    }
    if (ch === "`") code = !code;
    if (ch === "|" && !code) {
      cells.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}
function tableAt(lines, start) {
  const headers = tableCells(lines[start]),
    rule = tableCells(lines[start + 1] || "");
  if (
    !headers ||
    !rule ||
    headers.length !== rule.length ||
    !rule.every((s) => /^:?-{3,}:?$/.test(s))
  )
    return null;
  const table = element("table"),
    head = table.createTHead().insertRow(),
    body = table.createTBody();
  for (const h of headers) {
    const cell = element("th");
    cell.scope = "col";
    inline(cell, h);
    head.append(cell);
  }
  let end = start + 2;
  for (; end < lines.length; end++) {
    const cells = tableCells(lines[end]);
    if (!cells || cells.length !== headers.length) break;
    const row = body.insertRow();
    cells.forEach((s, i) => {
      const cell = row.insertCell();
      inline(cell, s);
      if (rule[i].endsWith(":"))
        cell.style.textAlign = rule[i].startsWith(":") ? "center" : "right";
    });
  }
  const wrap = element("div", null, "answer-table");
  wrap.append(table);
  return { wrap, end };
}
export function renderAnswer(parent, text, standalone = false) {
  parent.replaceChildren();
  const lines = String(text ?? "").split(/\r?\n/);
  let paragraph = [],
    list = null,
    code = null,
    lastNumber = 0,
    display = null;
  function flush() {
    if (paragraph.length) {
      const p = element("p");
      inline(p, paragraph.join("\n"));
      parent.append(p);
      paragraph = [];
    }
    list = null;
  }
  function codeBlock() {
    const pre = element("pre");
    pre.append(element("code", code.join("\n")));
    parent.append(pre);
    code = null;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      trimmed = line.trim();
    if (display) {
      paragraph.push(line);
      if (line.includes(display)) display = null;
      continue;
    }
    if (/^\s*`{3}/.test(line)) {
      if (code === null) {
        flush();
        code = [];
      } else codeBlock();
      continue;
    }
    if (code !== null) {
      code.push(line);
      continue;
    }
    if (!trimmed) {
      flush();
      continue;
    }
    if (trimmed === "$$" || trimmed === "\\[") {
      display = trimmed === "$$" ? "$$" : "\\]";
      paragraph.push(line);
      continue;
    }
    if (line.includes("|")) {
      const match = tableAt(lines, i);
      if (match) {
        flush();
        parent.append(match.wrap);
        i = match.end - 1;
        continue;
      }
    }
    const heading = /^#{1,6}\s+(.+)/.exec(line);
    if (heading) {
      flush();
      const h = element("h3");
      inline(h, heading[1]);
      parent.append(h);
      continue;
    }
    const item = /^\s*(?:([-*])|(\d{1,8})[.)])\s+(.+)$/.exec(line);
    if (item) {
      const type = item[2] ? "ol" : "ul",
        number = Number(item[2]);
      if (!list || list.localName !== type) {
        flush();
        list = element(type);
        parent.append(list);
        if (type === "ol") {
          list.start = number;
          lastNumber = number - 1;
        }
      }
      const li = element("li");
      if (type === "ol") {
        if (number !== 1 && number !== lastNumber + 1) li.value = number;
        lastNumber = li.hasAttribute("value") ? number : lastNumber + 1;
      }
      inline(li, item[3]);
      list.append(li);
      continue;
    }
    list = null;
    paragraph.push(line);
  }
  if (code !== null) codeBlock();
  flush();
  if (window.renderMathInElement)
    window.renderMathInElement(parent, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false },
      ],
      output: standalone ? "mathml" : "htmlAndMathml",
      throwOnError: false,
      trust: false,
      strict: "ignore",
      maxExpand: 400,
      maxSize: 20,
    });
}
