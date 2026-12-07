// Include the particular revision cited by each turn, even after a chat changes projects.
export function citedFiles(turns) {
  const files = new Map();
  const add = ref => {
    if (!ref || ref.public || !ref.name || !/^[a-f0-9]{64}$/.test(ref.blob || "")) return;
    const key = ref.blob + "|" + ref.name;
    if (!files.has(key)) files.set(key, {name:ref.name, blob:ref.blob, type:ref.type, kind:ref.kind||(/\.(?:png|jpe?g|webp|gif|tiff?|heic)$/i.test(ref.name)?"image":undefined), chunks:[]});
    const doc = files.get(key);
    if (ref.text && !doc.chunks.some(c => c.text === ref.text && c.page === ref.page && c.anchor === ref.anchor)) doc.chunks.push(ref);
  };
  for (const t of turns || []) {
    for (const r of t.refs || []) add(r);
    for (const item of t.quiz?.items || []) add(item.ref);
    add(t.selection?.ref);
  }
  return [...files.values()];
}
export function backupMissingCitations(archive) {
  const originals = new Set(archive.blobs.map(row => row.id));
  return [...new Set(archive.chats.flatMap(chat => citedFiles(chat.turns)).filter(file => !originals.has(file.blob)).map(file => file.name))];
}
