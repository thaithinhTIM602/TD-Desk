import {validIllustration} from "./local-illustration.js";
// Read the selected transcript as data. Older HTML copies contain only rendered text.
export const maxSharedHTMLBytes = 96 * 1024 * 1024;
const bad = () => Error("This shared conversation is incomplete or damaged. Export it again from the original chat.");
function legacyText(node) {
  const text = n => {
    if (n.nodeType === 3) return n.textContent;
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|SVG)$/i.test(n.tagName)) return "";
    if (n.tagName === "BR") return "\n";
    const tex = n.matches(".katex") && n.querySelector("annotation[encoding='application/x-tex']");
    if (tex) return "$" + tex.textContent + "$";
    if (n.tagName === "PRE") return "\n\n```\n" + n.textContent + "\n```\n\n";
    if (n.tagName === "CODE") return "`" + n.textContent + "`";
    const body = Array.from(n.childNodes, text).join("");
    if (n.tagName === "LI") {
      const ol = n.parentElement;
      return (ol?.tagName === "OL" ? ol.start + Array.from(ol.children).indexOf(n) + ". " : "• ") + body.trim() + "\n";
    }
    if (n.tagName === "TR") return Array.from(n.cells, cell=>text(cell).trim()).join(" | ") + "\n";
    return /^(P|DIV|OL|UL|TABLE|BLOCKQUOTE|H[1-6])$/.test(n.tagName) ? "\n\n" + body + "\n\n" : body;
  };
  return text(node).replace(/\n{3,}/g,"\n\n").trim();
}
function legacyTurn(sections) {
  const answer=sections.at(-1), question=sections.length>1?sections[0]:null;
  if (!answer) throw bad();
  const headings = [...answer.children];
  const first = headings.find(el=>el.tagName==="H2");
  const parts=[], review=[], shareRefs=[];
  let group="answer", heading="";
  for (const child of headings) {
    if(child===first)continue;
    if(child.tagName==="H2") {heading=child.textContent.trim();group=heading==="Second opinion"?"review":"source";continue;}
    const str=legacyText(child);
    if(!str)continue;
    if(group==="source" && child.tagName==="BLOCKQUOTE"){
      const match=heading.match(/^(.*) · (?:p\. (\d+)|(.*))$/s);
      shareRefs.push({name:match?.[1]||heading,page:match?.[2]?Number(match[2]):undefined,anchor:match?.[3],text:str});
    } else if(group==="review") review.push(str);
    else if(group==="answer") parts.push(str);
  }
  const chosen=question?.querySelector("blockquote")?.textContent?.match(/^Selected (.*?) · ([\s\S]*)$/);
  return {question:question?.querySelector("p")?.textContent||"",figureOnly:!question,answer:parts.join("\n\n"),
    complete:!(/incomplete/i.test(first?.textContent||"")),shareRefs,
    selection:chosen?{kind:"source",label:chosen[1],text:chosen[2]}:null,
    review:review.length?{answer:review.join("\n\n")}:null};
}
export function importSnapshot(html) {
  const doc = new DOMParser().parseFromString(html,"text/html");
  const version=doc.querySelector('meta[name="td-snapshot-version"]')?.content;
  if(!version && !doc.querySelector("header small")?.textContent.includes("TD Desk"))throw Error("Choose a TD Desk shared HTML conversation.");
  if(version && !["1","2"].includes(version))throw Error("This shared file uses a newer format. Update TD Desk to open it.");
  const rows=[...doc.querySelectorAll("body > article")];
  if(!rows.length)throw Error("The file contains no shared exchanges.");
  if(rows.length>25000)throw Error("This file exceeds the 25,000-turn chat limit. Export fewer exchanges at a time.");
  const turns=rows.map(row=>{
    let rec, visual;
    try {
      const payload=row.querySelector(":scope > template[data-td-turn]");
      rec=version==="2"?JSON.parse(payload.content.textContent):legacyTurn([...row.children].filter(n=>n.tagName==="SECTION"));
      const drawing=row.querySelector(":scope > template[data-td-figure]");
      if(drawing)visual=JSON.parse(drawing.content.textContent);
    }catch{throw bad();}
    if(!rec || typeof rec.question!=="string" || typeof rec.answer!=="string" || typeof rec.complete!=="boolean" ||
        !Array.isArray(rec.shareRefs) || rec.shareRefs.some(r=>!r || typeof r.name!=="string" || typeof r.text!=="string"))throw bad();
    const question=rec.figureOnly?"Shared drawing":rec.question;
    const turn={question,content:question,answer:rec.answer,engine:"Shared chat",complete:rec.complete,
      refs:rec.shareRefs.map(r=>({name:r.name,text:r.text,sharedExcerpt:true,
        ...(Number.isSafeInteger(r.page)&&r.page>0?{page:r.page}:{}),...(typeof r.anchor==="string"?{anchor:r.anchor}:{})}))};
    if(!turn.complete)turn.stage="interrupted";
    if(visual?.layout==="illustration"&&!validIllustration(visual))throw bad();
    if(visual)turn.visual=visual;
    if(!rec.figureOnly&&rec.selection && typeof rec.selection.label==="string" && typeof rec.selection.text==="string")
      turn.selection={kind:rec.selection.kind==="source"?"source":"quote",label:rec.selection.label,text:rec.selection.text};
    if(!rec.figureOnly&&typeof rec.review?.answer==="string")turn.review={answer:rec.review.answer,model:typeof rec.review.model==="string"?rec.review.model:"Shared review",
        ...(typeof rec.review.complete==="boolean"?{complete:rec.review.complete}:{})};
    return turn;
  });
  return {title:doc.querySelector("h1")?.textContent?.slice(0,95)||"Imported conversation",turns};
}
