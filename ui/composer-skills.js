const skills = [
  { id: "quiz", label: "Quiz from my files", hint: "Practice one question at a time." },
  { id: "overview", label: "Chapter overview", hint: "Outline the sections in your notes." },
  { id: "humanize", label: "Humanize in my style", hint: "Turn your draft into a clearer version in your voice." },
  { id: "writing", label: "Review my writing", hint: "Paste a paragraph for sentence edits." },
];

export function parseSkill(value) {
  const head = /^\s*@([a-z]+)(?=$|[\s:])(?:[\s:])?/i.exec(value);
  const skill = head && skills.find(item => item.id === head[1].toLowerCase());
  return skill ? { id: skill.id, body: value.slice(head[0].length).trim() } : null;
}

// An exact phrase can narrow a file-based shortcut to one file or a group of passages.
export function skillSources(files, phrase) {
  const fold = text => String(text || "").normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
  const term = fold(phrase);
  if (!term) return files;
  const byName = files.filter(file => fold(file.name).includes(term));
  if (byName.length) return byName;
  return files.map(file => ({
    ...file,
    chunks: file.chunks.filter(chunk => fold(chunk.anchor + " " + chunk.text).includes(term)),
  })).filter(file => file.chunks.length);
}

function queryAt(input) {
  const end = input.selectionStart;
  if (end !== input.selectionEnd) return null;
  const match = /(?:^|\s)@([\p{L}\p{N}_-]*)$/u.exec(input.value.slice(0, end));
  if (!match) return null;
  // Reject email addresses and handles followed by a domain or punctuation.
  const rest = input.value.slice(end);
  const tail = /^[\p{L}\p{N}_-]*/u.exec(rest)[0];
  if (rest.length > tail.length && !/^[\s:]/.test(rest.slice(tail.length))) return null;
  return { term: match[1].toLowerCase(), start: end - match[1].length - 1, end: end + tail.length };
}

export function installSkillPicker(openChat) {
  const input = document.getElementById("prompt");
  const trigger = document.getElementById("choose-skill");
  const list = document.getElementById("skill-options");
  let matches = [], active = 0, range = null;

  function close() {
    list.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    matches = [];
    range = null;
  }

  function highlight(index) {
    active = (index + matches.length) % matches.length;
    Array.from(list.children).forEach((row, i) => row.setAttribute("aria-selected", String(active === i)));
    input.setAttribute("aria-activedescendant", list.children[active].id);
  }

  function open(at) {
    const term = at?.term || "";
    matches = skills.filter(skill => skill.id.startsWith(term) || skill.label.toLowerCase().split(" ").some(word => word.startsWith(term)));
    if (!matches.length) return close();
    range = at;
    list.replaceChildren(...matches.map(skill => {
      const row = document.createElement("div");
      row.id = "skill-option-" + skill.id;
      row.setAttribute("role", "option");
      for (const [tag, text] of [["code", "@" + skill.id], ["span", skill.label], ["small", skill.hint]]) {
        const part = document.createElement(tag);
        part.textContent = text;
        row.append(part);
      }
      row.addEventListener("mousedown", e => e.preventDefault());
      row.addEventListener("click", () => choose(skill));
      return row;
    }));
    list.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    highlight(0);
  }

  function choose(skill) {
    const previous = input.value;
    let body = previous;
    if (range) {
      const left = body.slice(0, range.start);
      const right = body.slice(range.end);
      body = left.replace(/[ \t]+$/, left.trimEnd() ? " " : "") + (left.endsWith(" ") ? right.replace(/^[ \t]+/, "") : right);
    }
    const existing = parseSkill(body);
    if (existing) body = existing.body;
    const prefix = "@" + skill.id + " ";
    input.value = prefix + body.trimStart();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    close();
  }

  input.addEventListener("input", e => {
    if (e.isComposing || document.activeElement !== input) return close();
    const at = queryAt(input);
    if (at) open(at); else close();
  });
  input.addEventListener("click", () => {
    if (!list.hidden) { const at = queryAt(input); if (at) open(at); else close(); }
  });
  input.addEventListener("blur", () => close());
  trigger.addEventListener("mousedown", e => e.preventDefault());
  trigger.addEventListener("click", () => {
    if (!list.hidden) { close(); input.focus(); return; }
    input.focus();
    const at = queryAt(input);
    open(at ? { ...at, term: "" } : null);
  });
  document.addEventListener("pointerdown", e => {
    if (!list.contains(e.target) && e.target !== trigger && e.target !== input) close();
  });
  document.getElementById("composer").addEventListener("submit", close);
  document.querySelectorAll("[data-learning-skill]").forEach(button => {
    button.addEventListener("click", () => {
      document.getElementById("settings-dialog").close();
      openChat();
      close();
      choose(skills.find(skill => skill.id === button.dataset.learningSkill));
    });
  });

  return function handleKey(e) {
    if (list.hidden || e.isComposing || e.keyCode === 229) return false;
    if (e.key === "Escape") { close(); e.preventDefault(); return true; }
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) { close(); return false; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      highlight(active + (e.key === "ArrowDown" ? 1 : -1));
      return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      choose(matches[active]);
      return true;
    }
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) close();
    return false;
  };
}
