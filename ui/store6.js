import {citedFiles,backupMissingCitations} from "./cited-files.js";
let service = null;
export function connectStore(c) {
  service = c;
}
export const hash = async (v) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        typeof v === "string" ? new TextEncoder().encode(v) : v,
      ),
    ),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
export function state6(raw) {
  const url = (item, scope, key) =>
    "/desk/lab/next/" + item + "?" + new URLSearchParams({ scope, key });
  async function get(k, scope, id = "record") {
    return (await raw(url(id, scope, k))).value || {};
  }
  async function change(k, scope, fn, kind = "record") {
    for (let i = 0; i < 6; i++) {
      const p = url(kind, scope, k),
        old = await raw(p),
        value = fn(old.value || {});
      try {
        return (
          await raw(p, "PUT", JSON.stringify({ value, version: old.version }))
        ).value;
      } catch (e) {
        if (!/another tab/.test(e.message) || i === 5) throw e;
      }
    }
  }
  return { get, change };
}
export async function prepareImport(file, scope, force, lang, signal) {
  if (!service || service.private()) return null;
  const raw = service.raw;
  const { id } = await raw("/desk/lab/blob", "POST", file, signal);
  const digest = await hash(id + "|" + lang + "|" + force + "|pdf6.1");
  const state = service.state;
  await state.change("pending", scope, (o) => ({
    items: [
      ...(o.items || []).filter((v) => v.id !== id || v.name !== file.name),
      { id, name: file.name, type: file.type || "", force, lang, key: digest },
    ],
  }));
  const reading = await state.get("priority-pages", scope);
  const cache = (k) => "i" + digest + "-" + k;
  return {
    id,
    range:
      reading.name && reading.name !== file.name ? "" : reading.range || "",
    load: async (k) => (await state.get(cache(k), scope, "cache")).result,
    save: (k, result) =>
      state.change(cache(k), scope, () => ({ result }), "cache"),
    done: () =>
      state.change("pending", scope, (o) => ({
        items: (o.items || []).filter(
          (v) => v.id !== id || v.name !== file.name,
        ),
      })),
  };
}
export async function previewPage(doc, n, page, canvas, signal, render) {
  if (!service || service.private()) {
    await render(page, canvas, 1050, signal);
    return;
  }
  const scope = service.journal.course,
    key = "pdf-" + doc.blob + "-" + n;
  try {
    const rec = await service.state.get(key, scope, "cache");
    if (rec.src) {
      const img = new Image();
      img.src = rec.src;
      await img.decode();
      signal.throwIfAborted();
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d").drawImage(img, 0, 0);
      return;
    }
  } catch (e) {
    signal.throwIfAborted();
  }
  await render(page, canvas, 1050, signal);
  const src = canvas.toDataURL("image/webp", 0.8);
  if (src.length < 2500000)
    service.state.change(key, scope, () => ({ src }), "cache").catch(() => {});
}
export {importSnapshot} from "./shared-import.js";
export function bytes64(data) {
  let str = "";
  const arr = new Uint8Array(data);
  for (let i = 0; i < arr.length; i += 24000)
    str += String.fromCharCode(...arr.subarray(i, i + 24000));
  return btoa(str);
}
export const from64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function keyFor(p, salt) {
  if (p.length < 10)
    throw Error("Use a backup passphrase of at least 10 characters.");
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(p),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function encryptBackup(obj, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12)),
    k = await keyFor(password, salt);
  const head = new TextEncoder().encode("TD6BACK1"),
    buf = new TextEncoder().encode(JSON.stringify(obj));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: head },
    k,
    buf,
  );
  return new Blob([head, salt, iv, cipher], {
    type: "application/octet-stream",
  });
}
export async function decryptBackup(blob, password) {
  if (!blob || blob.size > 500 * 1024 * 1024)
    throw Error("Choose a TD backup under 500 MB.");
  const buf = new Uint8Array(await blob.arrayBuffer());
  if (new TextDecoder().decode(buf.slice(0, 8)) !== "TD6BACK1")
    throw Error("Unsupported backup.");
  const key = await keyFor(password, buf.slice(8, 24));
  let plain;
  try {
    plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: buf.slice(24, 36),
        additionalData: buf.slice(0, 8),
      },
      key,
      buf.slice(36),
    );
  } catch {
    throw Error("Wrong passphrase or the backup was changed.");
  }
  const obj = JSON.parse(new TextDecoder().decode(plain));
  if (
    obj.format !== 1 ||
    !Array.isArray(obj.chats) ||
    !Array.isArray(obj.notes) ||
    !Array.isArray(obj.blobs) ||
    !Array.isArray(obj.records) ||
    !obj.id?.match(/^[a-f0-9-]{36}$/)
  )
    throw Error("Incomplete project backup.");
  for (const item of obj.blobs)
    if (
      !/^[a-f0-9]{64}$/.test(item.id) ||
      (await hash(from64(item.data))) !== item.id
    )
      throw Error("An original file failed its backup integrity check.");
  if (obj.citationFiles === 1 && backupMissingCitations(obj).length) throw Error("This backup is missing a cited original file.");
  return obj;
}
export const projectRecords = [
  "board",
  "aliases",
  "expiry",
  "corrections",
  "templates",
  "bilingual",
  "cast",
  "lectures",
  "cards",
  "drafts",
  "resume",
  "priority-pages",
];
export async function snapshot(c) {
  const scope = c.journal.course, project = c.journal.project || "";
  const proj = await c.raw("/desk/lab/projects/" + scope),
    history = (await c.journal.list()).filter(
      (row) => (row.project || "") === project,
    );
  const chats = [];
  for (const row of history) {
    const chat=await c.journal.read(row.id);
    for(const t of chat.turns||[])if(t.resume){delete t.resume;if(!t.complete)t.stage="interrupted";}
    chats.push(chat);
  }
  const records = [];
  for (const key of projectRecords)
    records.push([key, await c.get(key, scope)]);
  const legacy = [];
  for (const key of [
    "project-rules",
    "coverage",
    "missed",
    "scan-confirmations",
  ]) {
    const p =
      "/desk/lab/work/learning?" +
      new URLSearchParams({ course: scope, item: key });
    legacy.push([key, (await c.raw(p)).value]);
  }
  const notes = [];
  const ids = (await c.raw("/desk/notes?course=" + scope)).ids || [];
  for (const id of ids)
    notes.push(await c.raw("/desk/notes/" + id + "?course=" + scope));
  const keys = new Set();
  for (const d of [
    ...notes,
    ...chats.flatMap(chat => citedFiles(chat.turns)),
    ...(proj.sources || []),
    ...(records.find((x) => x[0] === "lectures")?.[1]?.items || []),
  ])
    if (d.blob) keys.add(d.blob);
  const blobs = [];
  let total = 0;
  for (const id of keys) {
    let b;
    try { b = await c.blob(id); } catch {
      const ref = chats.flatMap(chat => citedFiles(chat.turns)).find(doc => doc.blob === id);
      throw Error("Backup stopped because the original file could not be read" + (ref ? ": " + ref.name : ".") + " Re-add the same file and try again.");
    }
    total += b.size;
    if (total > 250 * 1024 * 1024)
      throw Error(
        "This project exceeds the 250 MB original-file backup limit.",
      );
    blobs.push({ id, data: bytes64(await b.arrayBuffer()) });
  }
  return {
    format: 1,
    citationFiles: 1,
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    title:
      c.folders.find((f) => f.id === project)?.name || proj.title,
    proj,
    notes,
    chats,
    records,
    legacy,
    blobs,
  };
}
export async function restoreBackup(c, v) {
  const run = () => restoreProject(c, v);
  return globalThis.navigator?.locks ? navigator.locks.request("td-project-restore-" + v.id, run) : run();
}
async function restoreProject(c, v) {
  const restoreKey = "restore-" + v.id;
  let job = await c.get(restoreKey, "device");
  const existing = job.folder && (await c.journal.projects()).find(f => f.id === job.folder);
  if (job.done && existing)
    throw Error("This backup was already restored as " + existing.name + ".");
  if (!existing) {
    const item = await c.journal.projectAction(
      "restore",
      v.id,
      "Restored · " + Array.from(v.title || "Project").slice(0, 55).join(""),
    );
    const f = (await c.journal.projects()).find((f) => f.id === item.id);
    if (!f) throw Error("Could not create the restore project.");
    job = await c.update(
      restoreKey,
      prior => prior.folder === f.id ? prior : ({ scope: f.scope, folder: f.id, name: f.name }),
      "device",
    );
  }
  const { scope, folder } = job;
  for (const item of v.blobs) {
    const saved = await c.raw(
      "/desk/lab/blob",
      "POST",
      new Blob([from64(item.data)]),
    );
    if (saved.id !== item.id) throw Error("Could not restore original file.");
  }
  for (const n of v.notes)
    await c.raw("/desk/notes?course=" + scope + "&expectedBlob=", "POST", JSON.stringify(n));
  const original = await c.raw("/desk/lab/projects/" + scope);
  await c.raw(
    "/desk/lab/projects/" + scope,
    "PUT",
    JSON.stringify({
      ...v.proj,
      id: scope,
      title: job.name,
      version: original.version,
    }),
  );
  for (const [k, o] of v.records)
    if (projectRecords.includes(k)) await c.update(k, () => o || {}, scope);
  for (const [k, val] of v.legacy || []) {
    if (
      !val ||
      !["project-rules", "coverage", "missed", "scan-confirmations"].includes(k)
    )
      continue;
    const uri =
      "/desk/lab/work/learning?" +
      new URLSearchParams({ course: scope, item: k });
    const old = await c.raw(uri);
    await c.raw(
      uri,
      "PUT",
      JSON.stringify({ value: val, version: old.version }),
    );
  }
  for (const chat of v.chats) {
    const id = (await hash(v.id + "|" + chat.id)).slice(0, 32),
      uri =
        "/desk/lab/work/thread?" +
        new URLSearchParams({ course: scope, id, scope: "desk" });
    let existingChat;
    try {
      existingChat = await c.raw(uri);
    } catch (e) { if (e.status !== 404) throw e; }
    if (!existingChat)
      await c.raw(
        uri,
        "PUT",
        JSON.stringify({
          ...chat,
          version: 0,
          project: folder,
          writer: id,
          edit: Date.now() * 1000,
        }),
      );
    if (chat.named && !existingChat?.named)
      await c.raw(uri + "&action=rename", "POST", JSON.stringify({title:chat.title}));
  }
  await c.update(restoreKey, () => ({ ...job, done: true }), "device");
  return job.name;
}
