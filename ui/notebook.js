import {readDelimitedNumbers} from "./sheet-values.js";
// Existing notes retain their text and citations across embedding-model changes.
function pack(vector) {
  const bytes = new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength);
  return btoa(String.fromCharCode(...bytes));
}
function unpack(value) {
  const raw = atob(value);
  if (raw.length === 384 * 4) return null;
  if (raw.length !== 1024 * 4) throw Error("This saved note has an incomplete search index.");
  return new Float32Array(Uint8Array.from(raw, character => character.charCodeAt(0)).buffer);
}
export async function storeNote(doc, api, signal) {
  const chunks = doc.chunks.map(c => ({...c, vector: doc.keywordFallback && !c.vector ? null : pack(c.vector)}));
  const result = await api("/desk/notes", {...doc, chunks}, signal);
  if (!/^[a-f0-9]{64}$/.test(result.id)) throw Error("The notebook could not confirm this save.");
  return {...doc, id: result.id};
}
export async function restoreNotes(api) {
  const {ids} = await api("/desk/notes");
  const docs = [];
  let failed = 0;
  for (const id of ids) {
    try {
      const note = await api("/desk/notes/" + id);
      if(note.sheets)readDelimitedNumbers(note.name,note.sheets);
      for (const c of note.chunks) c.vector = note.keywordFallback && c.vector==null ? null : unpack(c.vector);
      if (note.chunks.some(c => c.vector === null)) note.keywordFallback = true;
      docs.push({...note, id});
    } catch { failed++; }
  }
  docs.sort((a,b) => a.name.localeCompare(b.name));
  return {docs, failed};
}
