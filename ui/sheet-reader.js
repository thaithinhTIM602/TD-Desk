/* global XLSX, fflate */
importScripts("/vendor/office/xlsx.full.min.js", "/vendor/office/fflate-umd.js");
const numericText = /^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i;
self.onmessage = async ({data:file}) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = file.name.split(".").pop().toLowerCase();
    const delimited = ext === "csv" || ext === "tsv";
    if (["xlsx","xlsm","ods"].includes(ext)) {
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw Error("Save an unlocked copy of this workbook and add it again.");
      let expanded=0;
      fflate.unzipSync(bytes,{filter(entry) {
        expanded+=entry.originalSize;
        if(expanded>256*1024*1024) throw Error("This workbook expands beyond the import limit. Save the worksheets you need in a smaller workbook.");
        return false;
      }});
    } else if (ext === "xls" && !(bytes[0] === 0xd0 && bytes[1] === 0xcf) && bytes[0] !== 0x09) {
      throw Error("This file is not a binary XLS workbook. Save a fresh XLSX copy and add it again.");
    }
    let input = bytes;
    if (delimited) {
      const encoding = bytes[0]===0xff && bytes[1]===0xfe ? "utf-16le" : bytes[0]===0xfe && bytes[1]===0xff ? "utf-16be" : "utf-8";
      input = new TextDecoder(encoding).decode(bytes);
    }
    const workbook = XLSX.read(input, {type:delimited ? "string" : "array", raw:true,
      cellFormula:!delimited, cellStyles:true, cellNF:true, cellText:true, cellHTML:false, sheetStubs:true,
      ...(ext === "tsv" ? {FS:"\t"} : {})});
    const sheets = workbook.SheetNames.map((name,i) => {
      const ws=workbook.Sheets[name], entries=[];
      for (const [ref,data] of Object.entries(ws)) {
        if (!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(ref) || !data || (data.t === "z" && !data.f) || (data.v == null && !data.f)) continue;
        const entry = {ref,display:""};
        if(ws["!rows"]?.[XLSX.utils.decode_cell(ref).r]?.hidden)entry.hidden=true;
        if (data.f && !delimited) entry.formula="="+data.f;
        if (data.t === "e") { entry.issue="error";entry.display=data.w || "Cell error"; }
        else if (entry.formula && (data.t === "z" || data.v == null)) { entry.issue="uncached";entry.display="No saved result"; }
        else {
          entry.display=String(data.w ?? data.v ?? "");
          if (data.t === "n" && Number.isFinite(data.v) && !XLSX.SSF.is_date(data.z || "General")) entry.n=data.v;
          if (delimited && numericText.test(entry.display.trim()) && Number.isFinite(Number(entry.display))) entry.n=Number(entry.display);
        }
        if (entry.display || entry.formula) entries.push({entry,pos:XLSX.utils.decode_cell(ref)});
      }
      entries.sort((a,b) => a.pos.r-b.pos.r || a.pos.c-b.pos.c);
      return {name,hidden:Boolean(workbook.Workbook?.Sheets?.[i]?.Hidden),cells:entries.map(e=>e.entry)};
    });
    self.postMessage({value:sheets});
  } catch (err) { self.postMessage({error:err.message || "Could not open this workbook."}); }
};
