import {rerankPassages} from "./rerank.js";
import {studyWords} from "./study-search.js";
import {noteMatcher} from "./turn-context.js";
import {comparesFiles, requestedDocs} from "./source-coverage.js";
import {readDelimitedNumbers} from "./sheet-values.js";
import {pageOrder,pdfInfo,guessedLabel,readingOrder,continuedTables} from "./files6.js";
import {hash} from "./store6.js";
import {runReader, unpackOffice} from "./office.js";
import {sheetBlocks} from "./sheets.js";
import {localOCR,scanRevision} from "./ocr.js";
import {openPDF,renderPDFPage} from "./pdf.js";

// Each match keeps its original file and page for citations.
export function passages(text) {
  const clean = Array.from(text.replace(/\u00ad/gu,"").replace(/\s+/gu, " ").trim());
  const result = [];
  for (let start = 0; start < clean.length;) {
    let end = Math.min(start + 450, clean.length);
    if (end < clean.length) {
      for (let i = end - 1; i > start + 330; i--) {
        if (/\s/u.test(clean[i])) { end = i + 1; break; }
      }
    }
    const piece = clean.slice(start, end).join("").trim();
    if (piece) result.push(piece);
    if (end === clean.length) break;
    let next = end - 55;
    while (next < end && !/\s/u.test(clean[next])) next++;
    start = next < end ? next + 1 : end - 55;
  }
  return result;
}

async function pdfBlocks(file, signal, progress, forceOCR, language,previous,job,yieldToChat) {
  const {pdf,ops:pdfOps,close}=await openPDF(file,signal);
  const ocr=localOCR(signal,language,"page"),blocks=[],failed=[];
  const scans={}, old=previous?.scanCache||{};let ocrCount=0,empty=0,firstError="";
  try {
    const info=await pdfInfo(pdf);
    for(const pageNo of pageOrder(pdf.numPages,job?.range)){
      await yieldToChat();const priorPage=await job?.load("p"+pageNo);if(priorPage?.block && (priorPage.block.anchor!=="OCR" || priorPage.ocrRevision===scanRevision)){blocks.push(priorPage.block);if(priorPage.block.anchor==="OCR")ocrCount++;if(priorPage.label)info.labels[pageNo-1]=priorPage.label;Object.assign(scans,priorPage.scans||{});continue;}
      signal.throwIfAborted();
      const page=await pdf.getPage(pageNo);
      try {
        progress(file.name+" · reading PDF page "+pageNo+" of "+pdf.numPages);
        const content=await page.getTextContent();
        let text=readingOrder(content.items,page.getViewport({scale:1}).width);if(!info.labels[pageNo-1])info.labels[pageNo-1]=guessedLabel(content);
        let scan=forceOCR || !text;
        if (!scan && text.length<64) {
          const ops=await page.getOperatorList();
          const imageOps=[pdfOps.paintImageXObject,pdfOps.paintInlineImageXObject,pdfOps.paintImageMaskXObject,pdfOps.paintImageXObjectRepeat];
          scan=ops.fnArray.some(op=>imageOps.includes(op));
        }
        let recognized=false,risks=[];
        if(scan) {
          progress(file.name+" · recognizing text on page "+pageNo+" of "+pdf.numPages);
          try {
            const bitmap=document.createElement("canvas");let result="";
            try{
              await renderPDFPage(page,bitmap,2500,signal);
              const pixels=bitmap.getContext("2d").getImageData(0,0,bitmap.width,bitmap.height).data;
              const hash=await crypto.subtle.digest("SHA-256",pixels);
              const k=scanRevision+"-"+language+"-"+bitmap.width+"x"+bitmap.height+"-"+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
              const prior=scans[k]||old[k];if(prior){result=prior.text;risks=prior.risks||[];}else{result=await ocr.recognize(bitmap);risks=ocr.risks;}
              if(result)scans[k]={text:result,risks};
            }finally{bitmap.width=bitmap.height=1;}
            if(result) {
              if(forceOCR || !text || result.toLowerCase().includes(text.toLowerCase())) text=result;
              else if(!text.toLowerCase().includes(result.toLowerCase())) text+="\n"+result;
              recognized=true;ocrCount++;
            }
          } catch(err) {
            signal.throwIfAborted();failed.push(pageNo);if(!firstError) firstError=err.message;
          }
        }
        if(text){const block={page:pageNo,anchor:recognized?"OCR":"",text,risks:recognized?risks:[]};blocks.push(block);if(job)await job.save("p"+pageNo,{block,ocrRevision:scanRevision,label:info.labels[pageNo-1]||"",scans:recognized?Object.fromEntries(Object.entries(scans).slice(-1)):undefined});}else empty++;
      } finally {page.cleanup();}
    }
    if(!blocks.length) throw Error(firstError || "No readable words were found. You can attach a screenshot of the page in chat.");
    const notice=failed.length?"Text recognition failed on PDF page(s) "+failed.slice(0,10).join(", ")+(failed.length>10?" and others.":"."):"";
    return {kind:"pdf",pages:pdf.numPages,empty,ocrCount,notice,blocks:continuedTables(blocks.sort((a,b)=>a.page-b.page)),...info,scanCache:scans};
  } finally {ocr.close();await close();}
}

export function olderScan(doc){
  if(doc.kind!=="pdf" || !doc.ocrCount || !doc.blob)return false;
  const keys=Object.keys(doc.scanCache || {});
  return !keys.length || keys.some(k=>!k.startsWith(scanRevision+"-"));
}

export async function fileBlocks(file, signal, progress, forceOCR, language,previous=null,job=null,yieldToChat=async()=>{}) {
  const ext=file.name.toLowerCase().split(".").pop();
  if (ext==="pdf") return pdfBlocks(file,signal,progress,forceOCR,language,previous,job,yieldToChat);
  if (["doc","docx","pptx"].includes(ext)) return unpackOffice(file,ext,signal);
  if (["xlsx","xls","xlsm","ods","csv","tsv"].includes(ext)) {
    const sheets=readDelimitedNumbers(file.name,await runReader("/sheet-reader.js",file,signal));
    return {kind:"workbook",sheets,blocks:sheetBlocks(sheets)};
  }
  if (["png","jpg","jpeg","webp"].includes(ext)) {
    const ocr=localOCR(signal,language);
    try {
      progress("Recognizing text in "+file.name);
      const text=await ocr.recognize(file);
      if(!text) throw Error("No words were recognized. Use Attach image in the chat to ask about the picture.");
      return {kind:"image",ocrCount:1,blocks:[{anchor:"Image text (OCR)",text,risks:ocr.risks}]};
    } finally { ocr.close(); }
  }
  if (!["txt","md"].includes(ext)) throw Error("Choose a supported file type. Export Pages or Numbers documents as Word or Excel first.");
  return {kind:"text",blocks:[{text:await file.text()}]};
}

async function vectors(inputs, api, signal) {
  const response = await api("/v1/embeddings", {model: "td-notes", input: inputs}, signal);
  const data = response.data?.slice().sort((a, b) => a.index - b.index);
  if (!data || data.length !== inputs.length) throw Error("The local search model returned an incomplete index. Try adding the file again.");
  return data.map((item, i) => {
    const v = item.embedding;
    if (item.index !== i || !Array.isArray(v) || v.length !== 1024 || v.some(n => !Number.isFinite(n))) throw Error("The local search model returned an invalid vector.");
    const norm = Math.hypot(...v);
    if (!norm) throw Error("The local search model returned an empty vector.");
    return Float32Array.from(v, n => n / norm);
  });
}

export async function indexFile(file, api, signal, progress, forceOCR=false, language="both",previous=null,yieldToChat=async()=>{},job=null) {
  progress("Opening "+file.name+"…");
  const {blocks,...info}=await fileBlocks(file,signal,progress,forceOCR,language,previous,job,yieldToChat);
  signal.throwIfAborted();
  const chunks=[];
  for(const block of blocks) {
    for(const piece of passages(block.text)) {
      chunks.push({page:block.page??null,section:chunks.length+1,anchor:block.anchor||"",text:piece,risks:(block.risks||[]).filter(w=>piece.includes(w.token))});
    }
  }
  if(!chunks.length) throw Error("No readable text or populated cells were found in this file.");
  const vectorInput=(c,kind,scheme)=>(c.anchor&&kind!=="pdf"&&(kind!=="slides"||scheme!==2)?c.anchor+" · ":"")+c.text;
  const prior=new Map((previous?.chunks||[]).filter(c=>c.vector?.length===1024).map(c=>[vectorInput(c,previous.kind,previous.vectorScheme),c.vector]));
  const pending=[];let reused=0;
  for(const c of chunks){const v=prior.get(vectorInput(c,info.kind,2));if(v){c.vector=v;reused++;}else pending.push(c);}
  let keywordFallback=false;
  for(let i=0;i<pending.length;i+=8){
    await yieldToChat();signal.throwIfAborted();
    progress(file.name+" · "+(reused+i)+" of "+chunks.length+" passages indexed · "+reused+" reused");
    const batch=pending.slice(i,i+8),input=batch.map(c=>vectorInput(c,info.kind,2)),key=job?"v"+(await hash("bge-m3-q8_0|"+JSON.stringify(input))).slice(0,24):"";
    const cached=job?await job.load(key):null;let embeddings;
    if(cached?.length===batch.length && cached.every(v=>Array.isArray(v) && v.length===1024 && v.every(Number.isFinite))){
      embeddings=cached.map(v=>Float32Array.from(v));
    }else{
      try{embeddings=await vectors(input,api,signal);}
      catch(error){
        signal.throwIfAborted();
        if(error?.status===401 || error?.status===403)throw error;
        keywordFallback=true;
        break;
      }
      if(job)await job.save(key,embeddings.map(v=>Array.from(v)));
    }
    batch.forEach((c,j)=>{c.vector=embeddings[j]});
  }
  return {name:file.name,pages:0,empty:0,...info,vectorScheme:2,keywordFallback,reused,chunks};
}

// Request only the local glossary. Its definitions help locate passages in a
// student's files. The cited text always comes verbatim from those files.
const glossaries=new WeakMap();
const cleanLabel=s=>String(s||"").normalize("NFKC").toLowerCase().replace(/[-‐‑–—]/gu," ").replace(/[^\p{L}\p{N}]+/gu," ").trim();
async function conceptHint(query,api,signal) {
  if(typeof api!=="function")return "";
  let entries=glossaries.get(api);
  if(!entries){
    try{
      const result=await api("/desk/studio/study-terms",null,signal);
      entries=Array.isArray(result)?result.filter(c=>typeof c.term==="string"&&typeof c.definition==="string").map(c=>({names:[c.term,...(c.aliases||[])].map(cleanLabel),definition:c.definition})):[];
      glossaries.set(api,entries);
    }catch(error){
      if(signal?.aborted||error?.status===401||error?.status===403)throw error;
      return "";
    }
  }
  const full=" "+cleanLabel(query)+" ";
  const hints=entries.map(row=>({row,length:Math.max(0,...row.names.map(name=>name.length>=5 && full.includes(" "+name+" ") ? name.length : 0))})).filter(hit=>hit.length>0);
  hints.sort((a,b)=>b.length-a.length);
  return hints.slice(0,2).map(hit=>hit.row.definition).join(" ").slice(0,440);
}

const queryVectors=new Map();
// File text is indexed once per loaded passage. Weak keys release the index when a project closes.
// These labels join established study terminology to everyday wording. They are
// used only for finding a passage; the label never becomes source evidence.
// A similar topic is insufficient for an exact fact. A museum paragraph cannot
// supply a humidity reading simply because it names the right gallery.
const specificFacts=[
 [/\b(?:phone|telephone|contact) (?:number|extension)\b|\bwhat (?:phone|telephone|number) (?:can|should) (?:i|we) (?:call|dial)\b/iu,/\b(?:phone|telephone|call|dial|extension|mobile|ext\.)\b/i],
 [/\b(?:lock (?:code|combination)|combination (?:for|of|on) (?:the |a )?lock|access code|passcode)\b/iu,/\b(?:combination|access code|passcode|entry code|pin number)\b/i],
 [/\b(?:humidity|relative humidity)\b/iu,/\b(?:humid\w*|moisture in the air)\b/i],
 [/\b(?:how old|what age|age (?:was|of))\b/iu,/\b(?:aged?|age[d]?|years? old|born|birthday|at (?:the age of )?\d{1,3})\b/i],
 [/\b(?:goals?|score)\b(?=[\s\S]*\b(?:soccer|football|match|halftime|scor(?:ed|e) (?:in|during|after|today|yesterday)))|\b(?:soccer|football|halftime)\b(?=[\s\S]*\b(?:goals?|scor\w*))\b/iu,/\b(?:football|soccer|goals?|halftime|half[- ]time|penalt(?:y|ies)|extra time|nil)\b/i],
 [/\bISBN\b/iu,/\bISBN\b|\b97[89][\d-]{10,15}\b/i],
 [/\b(?:passport (?:number|details)|travel document number)\b/iu,/\b(?:passport|travel document)\b/i],
];
function requiredFact(query){
 if(/\b(?:why|analogy|compare|hypothetical|how (?:could|would)|interview questions)\b/iu.test(query))return null;
 return specificFacts.find(([ask])=>ask.test(query))?.[1]||null;
}
const locateExample=/^(?:which (?:local |of (?:these|the) )?(?:institutions?|examples?|scenarios?|projects?|polic(?:y|ies)|files?|passages?|readings?|stud(?:y|ies)|business(?:es)?|activit(?:y|ies)|firms?|compan(?:y|ies)|bod(?:y|ies)|governments?|elections?)\b|where (?:does|do|did|was|were)\b|where (?:in (?:the |my )?(?:notes|files|readings)|can i find (?:a |an |the )?(?:passage|reading|example|ingredients)))\b/iu;

const notebookSubjects=[
 ["liquid funds",/\b(?:liquidity|bank run|liquid assets|deposit withdrawals?|cash on hand|depositors? (?:withdraw|demand))\b/iu],
 ["credit loss",/\b(?:write[- ]?(?:off|down)|writes? down|bad (?:loan|mortgage|debt)|loan loss|nonperforming (?:loan|asset))\b/iu],
 ["cash distribution",/\b(?:dividends?|distribution to shareholders?|total return|dividend[- ]inclusive)\b|\bpositive return\b[^.?!]{0,40}\b(?:lower|declin\w*|fall\w*)\b/iu],
 ["fixed debt",/\b(?:bonds?|debt securit(?:y|ies)|fixed[- ]income|fixed coupon|market yields?)\b/iu],
 ["order price",/\b(?:limit order|buy limit|order book|limit price|buyer['’]s maximum|buy order with a ceiling)\b/iu],
 ["settlement",/\b(?:settlement|delivery of (?:shares?|stock|securities)|received the securities|delivery (?:versus|against) payment|clearing holiday)\b/iu],
 ["currency debt",/\bforeign (?:debt|liabilit(?:y|ies)|supplier|currency borrowing)|currency mismatch|exchange[- ]rate risk\b/iu],
 ["duty bloc",/\b(?:free[- ]trade area|common external tariff|tariffs? on imports from outsiders|rules? of origin|evidence of origin)\b/iu],
 ["quantity duty",/\b(?:tariff[- ]rate quota|import quantity threshold|higher tariff above|(?:low|lower) (?:border )?duty on the first)\b/iu],
 ["next alternative",/\b(?:opportunity cost|next[- ]best (?:use|option|alternative)|giv(?:e|es|ing) up|trade[- ]off in (?:output|production))\b/iu],
 ["price anchor",/\b(?:currency board|currency peg|fixed exchange|anchor currency|fixed conversion rate)\b/iu],
 ["trade gap",/\b(?:trade deficit|merchandise (?:deficit|trade)|exports? and imports? of merchandise|import[s]? more than)\b/iu],
 ["shared stock",/\b(?:common[- ](?:pool|resource)|rivalry and weak exclusion|open[- ]access fishery|overfishing|limited stocks|exhaustible resource)\b/iu],
 ["shared benefit",/\b(?:non[- ]?(?:rival|excludab)\w*|public good|nonpayers|noncontributors|exclude nonpayers)\b/iu],
 ["hidden risk",/\b(?:adverse selection|hidden risk|privately know|before (?:purchasing|buying) insurance|select into coverage)\b/iu],
 ["postcontract behavior",/\b(?:moral hazard|after (?:a contract|a policy) is signed|after (?:insuring|obtaining coverage)|cannot (?:directly )?monitor|after (?:taking out|obtaining) insurance)\b/iu],
 ["counterfactual trend",/\b(?:difference[- ]in[- ]differences|parallel trends?|pre[- ]policy trend|pre[- ]existing trends?|treatment and control groups?)\b/iu],
 ["sample selection",/\b(?:sample selection|selection (?:bias|into a survey)|absent from the sample|voluntary online survey|unrepresentative sample)\b/iu],
 ["confidence of parliament",/\b(?:confidence votes?|(?:parliamentary|legislative) majority|minority government|support on confidence|no[- ]confidence)\b/iu],
 ["veto override",/\b(?:override (?:an? |the )?(?:executive|presidential|gubernatorial|veto)|veto(?:es|ed)? (?:the|a) (?:bill|law)|veto(?:es|ed)? (?:the )?\w+ bill|veto override)\b/iu],
 ["territorial power",/\b(?:federalism|constitutionally protected power|reserve[sd]? (?:to|powers?)|powers? (?:reserved|devolved)|subnational government)\b/iu],
 ["plurality",/\b(?:plurality|first[- ]past[- ]the[- ]post|highest vote total|most votes in each district)\b/iu],
 ["agency rules",/\b(?:delegated rulemaking|notice[- ]and[- ]comment|comments from the public|rulemaking authority|administrative rulemaking)\b/iu],
 ["coalition",/\b(?:coalition|common cabinet|share executive posts|ministerial positions|coalition government)\b/iu],
 ["accrual",/\b(?:accrual|when (?:income|revenue) is (?:earned|recognized)|recognizes? revenue|cash is (?:collected|received)|invoic(?:e|es|ed))\b/iu],
 ["fixed expense",/\b(?:fixed (?:operating )?(?:cost|expense)|rent stays the same|variable (?:cost|expense)|costs? that (?:stays?|remains?) (?:fixed|constant))\b/iu],
 ["net current assets",/\b(?:working capital|current assets|current liabilities|near[- ]term liabilities)\b/iu],
 ["inventory method",/\b(?:first[- ]in[- ]first[- ]out|fifo|oldest (?:units|inventory)|inventory (?:method|valuation))\b/iu],
 ["asset depreciation",/\b(?:depreciation|non[- ]?cash expense|useful life|spreads? (?:the|its) cost over)\b/iu],
 ["ownership dilution",/\b(?:dilut(?:e|es|ed|ion)|smaller (?:ownership )?(?:percentage|proportion)|ownership stake|issues? new ordinary shares?)\b/iu],
];
function sharesSubject(entry,rules){
  for(const [label,pattern] of rules){
    entry.subjects??=new Map();
    if(!entry.subjects.has(label))entry.subjects.set(label,pattern.test(entry.text));
    if(entry.subjects.get(label))return true;
  }
  return false;
}
const topicalNoise=new Set("ask asking help find finding make thing only passage passages which scenario scenarios example examples describes describe description identifies identify illustrates illustrate shows show demonstrates notes note readings reviewing according comparing number dates case cases does how company firm where reading specifically whether classroom works happened".split(" "));

const wordIndex=new WeakMap();
function indexedWords(chunk) {
  let item=wordIndex.get(chunk);
  if(!item || item.input!==chunk.text || item.anchor!==chunk.anchor){
    const text=(chunk.text+" "+(chunk.anchor||"")).toLocaleLowerCase();
    item={input:chunk.text,anchor:chunk.anchor,text,tokens:terms(text),words:studyWords(text)};
    wordIndex.set(chunk,item);
  }
  return item;
}
const terms=s=>new Set(s.toLocaleLowerCase().match(/[\p{L}\p{N}]+(?:[-.][\p{L}\p{N}]+)*/gu)||[]);
// Separate a learner's subject from the words used to ask for a file.
const searchPreamble = new Set(("a an the an my our your this that these those all both each are was were been " +
  "does did do for about according based with from into using use only read says say tells tell show give what " +
  "which where when who why how can could would should please file files notes note class source sources " +
  "uploaded saved selected attached provided project course docs document documents describe explain " +
  "mention mentions contain contains cover covers discuss discusses report reports compare contrast between document documents both similarities differences summarize summarise").split(/\s+/u));
function noteSubject(query,docs) {
  let subject=query.toLocaleLowerCase();
  for(const doc of docs)if(doc.name)subject=subject.replaceAll(doc.name.toLocaleLowerCase()," ");
  const clean=subject.replace(/^(?:(?:according to|from|using|use only|based on) (?:my |the |our )?(?:uploaded |course |class )?(?:notes|readings|files|slides|documents)|(?:where|which (?:local )?(?:file|note|reading|passage|scenario|company|example)) (?:can i find|does|do|did|is|are|shows?|illustrates?|describes?|demonstrates?|explains?|mentions?|identifies?|challenges?))[, :]+/iu,"")
    .replace(/\s+(?:according to|from|in) (?:my |the |our )?(?:course |class )?(?:notes|readings|files|slides|documents)[?!. ]*$/iu,"").replace(/^\s*[,;:]+\s*|^\s+|\s+$/gu,"");
  return clean || subject.trim() || query;
}
function subjectWords(query, docs) {
  const subject=noteSubject(query,docs);
  return [...terms(subject)].filter(w=>!searchPreamble.has(w) && (w.length>1 || /\d/u.test(w)));
}
const asksForOverview = q=>/\b(?:overview|summary|summari[sz]e|outline|main (?:points?|ideas?)|key takeaways?|what(?:'s| is| are) (?:in|inside))\b/iu.test(q) &&
  !/\b(?:about|regarding|specifically|on the subject of)\s+\S/iu.test(q);
function vectorSimilarity(query, passage) {
  let value=0;
  const length=query.length;
  for(let i=0;i<length;i++)value+=query[i]*passage[i];
  return value;
}
function termMatches(terms,tokens) {
  let count=0;
  for(const term of terms)if(tokens.has(term))count++;
  return count;
}
export async function searchNotes(query,docs,api,signal,allFiles=false,automatic=false) {
  signal?.throwIfAborted();
  const broad=docs.length>1 && (allFiles||(!automatic&&comparesFiles(query)));
  if(broad)docs=requestedDocs(query,docs);
  const leaders=new Map(), alternatives=new Map();
  const moneyQuestion=/\b(?:amounts?|dollars?|yen|euros?|pounds?|pesos?|prices?|budgets?|how much (?:money|cash|funding))\b/iu.test(query);
  const percentageQuestion=/\b(?:percentages?|percent|basis points?)\b|%/iu.test(query);
  const count=docs.reduce((n,doc)=>n+doc.chunks.length,0);
  if(!count)return [];
  const key=Array.from(query).slice(0,430).join("");
  const subject=Array.from(noteSubject(query,docs)).slice(0,430).join("");
  const seeksExample=locateExample.test(query.trim());
  const fact=requiredFact(query);
  const matches=automatic&&!seeksExample?noteMatcher(query):null;
  const single=count===1?docs.find(d=>d.chunks.length):null;
  const needsVector=count>1 || (matches && single && !matches(single.chunks[0],single));
  let querySet=null;
  if(needsVector&&docs.some(d=>d.chunks.some(c=>c.vector?.length===1024))){
    const cacheKey=key+"\n"+subject;
    querySet=queryVectors.get(cacheKey);
    if(!querySet){
      try {
        const hint=await conceptHint(subject,api,signal);
        const queries=[key];
        if(subject && cleanLabel(subject)!==cleanLabel(key))queries.push(subject);
        if(hint)queries.push(subject+" "+hint);
        querySet=await vectors(queries,api,signal);
        if(queryVectors.size>=48)queryVectors.delete(queryVectors.keys().next().value);
        queryVectors.set(cacheKey,querySet);
      } catch(error) {
        if(signal?.aborted || error?.status===401 || error?.status===403)throw error;
      }
    }
  }
  const words=subjectWords(query,docs);
  const queryWords=[...studyWords(subject)].filter(w=>!topicalNoise.has(w));
  const topics=notebookSubjects.filter(([,pattern])=>pattern.test(subject));
  const overview=asksForOverview(query);
  const generic=!words.length || overview;
  const literal=[...new Set([...(query.matchAll(/["“]([^"”]{2,90})["”]/gu))].map(m=>m[1].toLocaleLowerCase()))];
  const ids=words.filter(t=>/\d/.test(t));
  const top=[];
  let scanned=0,deadline=performance.now()+14;
  for(const doc of docs) for(const chunk of doc.chunks){
    if(++scanned % 96===0 && performance.now()>=deadline){
      // A large, newly opened notebook must remain scrollable and cancellable.
      await new Promise(done=>setTimeout(done,0));
      signal?.throwIfAborted();
      deadline=performance.now()+14;
    }
    const indexed=indexedWords(chunk);
    const {text,tokens}=indexed;
    if(fact && !fact.test(text))continue;
    const topical=sharesSubject(indexed,topics);
    const wordHits=termMatches(queryWords,indexed.words);
    let similarity=null;
    if(querySet && chunk.vector?.length===1024){
      for(const v of querySet){const sim=vectorSimilarity(v,chunk.vector);if(similarity===null || sim>similarity)similarity=sim;}
    }
    const hits=termMatches(words,tokens);
    const hasLiteral=literal.some(phrase=>text.includes(phrase));
    if(!generic && !topical && !hasLiteral && !(seeksExample && similarity!==null)){
      if(matches && !matches(chunk,doc,similarity) && !(similarity>=.785 && wordHits>=2))continue;
      if(similarity===null && !hits && !wordHits)continue;
    }
    let score=0;
    if(similarity!==null)score=similarity;
    else if(hits)score=.62+.35*hits/Math.max(1,words.length);
    let exact=termMatches(ids,tokens);
    for(const phrase of literal)if(text.includes(phrase))exact++;
    if(topical)score+=.12;
    if(queryWords.length)score+=.05*wordHits/queryWords.length;
    score=score+(words.length ? .08*hits/words.length:0)+.35*exact;
    // A page that only introduces the subject cannot supply the requested amount.
    // Boost numbers with units, avoiding page numbers and years in headings.
    if(moneyQuestion && /(?:[$€£¥]\s*\d|\b\d[\d,.]*\s*(?:(?:thousand|million|billion)\s+)?(?:dollars?|euros?|pesos?|pounds?|yen)\b)/iu.test(text))score+=.09;
    if(percentageQuestion && /\d[\d,.]*\s*(?:%|percent|basis points?)/iu.test(text))score+=.09;

    if(!broad && top.length===20 && score<=top[19].score)continue;
    const anchor=chunk.anchor||"";
    const duplicate=top.findIndex(r=>r.name===doc.name && r.page===chunk.page && r.text===chunk.text && r.anchor===anchor);
    if(duplicate>=0){
      if(top[duplicate].score>=score)continue;
      top.splice(duplicate,1);
    }
    const item={name:doc.name,page:chunk.page,section:chunk.section,anchor,scanKnown:doc.vectorScheme===2,risks:chunk.risks||[],text:chunk.text,score,blob:doc.blob||""};
    if(broad){
      const previous=leaders.get(doc.name);
      if(!previous || score>previous.score){
        if(previous && previous.text!==item.text)alternatives.set(doc.name,previous);
        leaders.set(doc.name,item);
      }else if(previous.text!==item.text && score>(alternatives.get(doc.name)?.score ?? -Infinity))alternatives.set(doc.name,item);
    }
    const pos=top.findIndex(r=>score>r.score);
    if(pos<0)top.push(item);else top.splice(pos,0,item);
    if(top.length>20)top.pop();
  }
  if(!broad)return rerankPassages(key,top,api,signal,false);
  const primary=[...leaders.values()].sort((a,b)=>b.score-a.score);
  // Keep one passage per file first. A second nearby passage can carry the
  // result when the highest-ranked page only describes a proposal.
  const extra=[...alternatives.values()].filter(r=>r.score>=leaders.get(r.name).score-.12).sort((a,b)=>b.score-a.score);
  const ordered=primary.concat(extra);
  for(const hit of top)if(!ordered.some(r=>r.name===hit.name && r.section===hit.section))ordered.push(hit);
  return rerankPassages(key,ordered,api,signal,true);
}

export function locationOf(source) {
  if(source.page) return source.name+" · PDF p. "+source.page+(source.anchor==="OCR"?" (OCR)":"");
  return source.name+" · "+(source.anchor || "passage "+source.section);
}
