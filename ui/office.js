// Imported Office markup is read as data. Only plain text is passed to the notebook.
function descendants(node, localName) {
  return Array.from(node.getElementsByTagNameNS("*", localName));
}
function attribute(node, localName) {
  return Array.from(node.attributes).find(a => a.localName === localName)?.value;
}
function xml(bytes) {
  if (!bytes) throw Error("An expected part of the Office document is missing.");
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" :
    bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  const parsed = new DOMParser().parseFromString(new TextDecoder(utf16).decode(bytes), "application/xml");
  if (descendants(parsed,"parsererror").length) throw Error("One of the document's XML parts could not be read.");
  return parsed;
}
function childPath(base, target) {
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")) return "";
  const resolved = new URL(target, "https://package.invalid/" + base);
  if (resolved.origin !== "https://package.invalid") return "";
  return decodeURIComponent(resolved.pathname.slice(1));
}
function insideDeleted(node) {
  for (let parent = node.parentNode; parent; parent = parent.parentNode) {
    if (parent.localName === "del" || parent.localName === "moveFrom") return true;
  }
  return false;
}
function wordParagraph(p) {
  const fragments = [];
  for (const n of p.getElementsByTagName("*")) {
    if (insideDeleted(n)) continue;
    if (n.localName === "t") fragments.push(n.textContent);
    if (n.localName === "tab" || n.localName === "br" || n.localName === "cr") fragments.push(" ");
  }
  return fragments.join("").trim();
}
function plainParagraphs(text) {
  return text.split(/[\r\n]+/u).map(p => p.trim()).filter(Boolean)
    .map((text,i) => ({anchor:"Paragraph " + (i+1), text}));
}
function wordBlocks(files) {
  const body = descendants(xml(files["word/document.xml"]), "body")[0];
  if (!body) throw Error("No Word document body was found.");
  const blocks = [];
  let paragraph = 0, table = 0;
  function walk(parent) {
    for (const child of parent.children) {
      if (child.localName === "del" || child.localName === "moveFrom") continue;
      if (child.localName === "p") {
        const text = wordParagraph(child);
        if (text) blocks.push({anchor:"Paragraph " + (++paragraph), text});
      } else if (child.localName === "tbl") {
        table++;
        let row = 0;
        for (const tr of descendants(child,"tr").filter(tr => tr.parentElement === child)) {
          const cells = Array.from(tr.children).filter(e => e.localName === "tc")
            .map(tc => descendants(tc,"p").map(wordParagraph).filter(Boolean).join(" "));
          row++;
          if (cells.some(Boolean)) blocks.push({anchor:"Table " + table + ", row " + row, text:cells.join(" | ")});
        }
      } else { walk(child); }
    }
  }
  walk(body);
  for (const [part,tag,label] of [["footnotes","footnote","Footnote"],["endnotes","endnote","Endnote"]]) {
    const raw = files["word/"+part+".xml"];
    if (!raw) continue;
    for (const el of descendants(xml(raw),tag)) {
      const id = attribute(el,"id");
      if (attribute(el,"type") || id == null || Number(id) < 0) continue;
      const text = descendants(el,"p").map(wordParagraph).filter(Boolean).join(" ");
      if (text) blocks.push({anchor:label+" "+id,text});
    }
  }
  return {kind:"word",blocks};
}
function slides(files) {
  const doc = xml(files["ppt/presentation.xml"]);
  const rels = xml(files["ppt/_rels/presentation.xml.rels"]);
  const targets = new Map(descendants(rels,"Relationship").filter(r => r.getAttribute("TargetMode") !== "External")
    .map(r => [r.getAttribute("Id"),childPath("ppt/presentation.xml",r.getAttribute("Target"))]));
  const order = descendants(doc,"sldId");
  const blocks = [];
  for (const [i, slide] of order.entries()) {
    const rel = Array.from(slide.attributes).find(a => a.localName === "id" && /relationships/.test(a.namespaceURI || ""));
    const slideXML = xml(files[targets.get(rel?.value)]);
    const paragraphs = descendants(slideXML,"p").map(p => descendants(p,"t").map(t => t.textContent).join("")).filter(s=>s.trim());
    if (paragraphs.length) blocks.push({anchor:"Slide "+(i+1),text:paragraphs.join("\n")});
    const slidePath=targets.get(rel?.value)||"",relPath=slidePath.replace(/([^/]+)$/,"_rels/$1.rels");
    if(files[relPath]){const nr=descendants(xml(files[relPath]),"Relationship").find(x=>x.getAttribute("TargetMode")!=="External"&&x.getAttribute("Type")?.endsWith("/notesSlide"));const target=nr&&childPath(slidePath,nr.getAttribute("Target"));if(target&&files[target]){const shapes=descendants(xml(files[target]),"sp");const note=shapes.filter(x=>!["sldNum","sldImg","hdr","ftr","dt"].includes(descendants(x,"ph")[0]?.getAttribute("type"))).flatMap(x=>descendants(x,"p").map(p=>descendants(p,"t").map(t=>t.textContent).join(""))).filter(Boolean);if(note.length)blocks.push({anchor:"Slide "+(i+1)+" · presenter notes",text:note.join("\n")});}}
  }
  return {kind:"slides",count:order.length,blocks};
}
export async function unpackOffice(file, ext, signal) {
  if (ext === "doc") {
    const text = await runReader("/vendor/office/word-reader.js", file, signal);
    return {kind:"word",blocks:plainParagraphs(text)};
  }
  const {unzipSync} = await import("/vendor/office/fflate.mjs");
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw Error("Save an unlocked DOCX or PPTX copy in Office, then add it again.");
  const patterns = ext === "docx" ? /^word\/(document|footnotes|endnotes)\.xml$/ :
    /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/[^/]+\.xml|slides\/_rels\/[^/]+\.rels|notesSlides\/[^/]+\.xml)$/;
  let inflated = 0;
  const files = unzipSync(bytes,{filter(entry) {
    if (!patterns.test(entry.name)) return false;
    inflated += entry.originalSize;
    if (inflated > 96 * 1024 * 1024) throw Error("This document is too large to unpack in one go. Split it into smaller files.");
    return true;
  }});
  return ext === "docx" ? wordBlocks(files) : slides(files);
}
export function runReader(url, file, signal) {
  return new Promise((resolve,reject) => {
    signal.throwIfAborted();
    const worker = new Worker(url);
    const finish = (error, value) => {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
      if (error) reject(error); else resolve(value);
    };
    const cancel = () => finish(signal.reason || new DOMException("Stopped","AbortError"));
    signal.addEventListener("abort",cancel,{once:true});
    worker.onerror = e => finish(Error(e.message || "The file reader could not start."));
    worker.onmessage = event => event.data.error ? finish(Error(event.data.error)) : finish(null,event.data.value);
    worker.postMessage(file);
  });
}
