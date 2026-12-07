import {currencyCodes} from "./cross-rate.js";
import {answerShape,separateInquiry} from "./response-style.js";
import {editMeaningChange,clearerConcession,preservesRequirement} from "./edit-meaning.js";
import {scopedInstruction,draftRange,sentenceRanges,countWords} from "./draft-tools.js";
import {originalQuestion} from "./turn-context.js";
const opening = /^(?:(?:hey[, ]+)?(?:(?:can|could|would) (?:you|u)\s+)?(?:please\s+)?(?:help me\s+)?(?:to\s+)?)(?:(?:rewrite|rephrase|reword|paraphrase|simplify|polish|humanize|humanise|revise|edit)\b|improve\s+(?:(?:(?:the\s+)?(?:wording|grammar|flow|clarity|style)\s+(?:in|of)\s+)(?:this|that)(?:\s+(?:paragraph|sentence|draft|email|essay|passage|message|text|answer|reply|response|writing))?|(?:the\s+)?clarity\s+here|(?:(?:this|that|my|the)\s+(?:paragraph|sentence|draft|email|essay|passage|message|text|answer|reply|response|writing)))\b|clean up\s+(?:(?:this|that|my|the)\s+(?:paragraph|sentence|draft|email|essay|passage|message|text|answer|reply|response|writing))\b|(?:fix|correct)\s+(?:the\s+)?(?:grammar|wording|flow|clarity|punctuation)\s+(?:in|of)\s+(?:this|that|my|the)(?:\s+(?:paragraph|sentence|draft|email|essay|passage|message|text|answer|reply|response|writing))?\b|(?:make|put|say|write|word|phrase|express|explain)\s+(?:(?:this|that)(?: (?:paragraph|sentence|draft|email|essay|passage|message|text|answer|reply))?|it|my (?:draft|paragraph|writing)|the (?:paragraph|above|following))\s+(?:(?:sound|read)\s+)?(?:a (?:little|bit)\s+)?(?:easier|simpler|clearer|less (?:wordy|robotic|AI(?:[- ]generated)?)|more human|flow better|read better|sound smoother|more (?:like me|natural|readable|concise|understandable|formal|professional|simply|clearly|plainly)|natural|human|understandable|shorter|like me|in (?:my|plain|simple|everyday|simpler|clearer)(?:\s+(?:words|terms|language|english|voice|style))?)\b)/iu;
const research = /\b(?:fact[- ]?check|verify|corroborate|look up|research|check (?:the |my |its )?(?:facts?|sources?|accuracy|claims?|citations?))\b|\b(?:add|find|supply|provide|include)\s+(?:new\s+|supporting\s+)?(?:sources?|citations?|evidence|references?)\b|\b(?:use|using|from|against|based on|according to|backed by|supported by|with)\s+(?:only\s+)?(?:(?:my|the|these|those|your|provided|attached|uploaded|saved|supporting|original)\s+)*(?:notes|readings?|files?|sources?|slides?|citations?|evidence|references?)\b/iu;
// Check the instruction, separately from the pasted passage. A negated source
// request can share a sentence with a positive request to verify something else.
function wantsResearch(instruction) {
  const mentioned = new RegExp(research.source, "giu");
  for (const match of instruction.matchAll(mentioned)) {
    const before = instruction.slice(0,match.index);
    if (!/\b(?:without|avoid|skip|never|do not|don['’]?t|no need to)(?:\s+(?:also|ever|actually|please|even|to))*\s*$/iu.test(before)) return true;
  }
  return false;
}

export function sourceEditMode(instruction){
 const request=String(instruction||"");
 const pattern=/\b(?:integrate|incorporate|apply|address|work in|build on)\b.{0,90}\b(?:feedback|comments?|notes?|readings?|sources?|evidence|rubric)\b|\b(?:add|include|supply)\s+(?:new |supporting )?(?:evidence|citations?|sources?|examples? from)\b/giu;
 for(const match of request.matchAll(pattern)){
  if(!/\b(?:without|never|skip|avoid|no need to|do not|don['’]?t|don['’]?t want (?:you|it) to)\s*$/iu.test(request.slice(0,match.index)))return "integrate";
 }
 return "verify";
}
export function editWithMissingNotes(plan,canRead){
 if(canRead || !plan?.grounded || !plan.text)return false;
 const instruction=String(plan.instruction||"");
 if(!/\b(?:my|the|these|those|attached|uploaded|saved|course|class)\s+(?:lecture\s+)?(?:notes?|files?|slides?|readings?|rubric|feedback)\b/iu.test(instruction))return false;
 return !/\b(?:only if|only (?:use|from)|(?:using|use) only|based (?:only|solely)|exclusively|unless|do not rewrite|don't rewrite)\b/iu.test(instruction);
}

const review = /\b(?:sentence[- ]by[- ]sentence|line[- ]by[- ]line|track (?:my |the )?changes|give (?:me )?feedback|critique)\b/iu;
const voice = /\b(?:humani[sz]e|(?:my|own) (?:own )?(?:style|words|voice)|like me)\b/iu;
const target = /^(?:\s+(?:(?:this|that|it|the|my|these|following|above|below|previous|last|your|pasted|selected|earlier|original|answer|reply|response|prompt|question|sentence|paragraph|passage|draft|text|writing|essay|email|message|version)s?))*\s*/iu;
const instructions = /^(?:(?:in|as|for|with|using|into|so|but|to|and|while|without|more|less|easier|clearer|shorter|please|again|naturally|more naturally|simply|[.?!])\b|[.?!]$)/iu;

function splitInstruction(value) {
  const match = opening.exec(value);
  if (!match) return null;
  const after = value.slice(match[0].length);
  const separator = /\s*[:：\n]\s*|[.?！!]\s+(?=[“"\p{Lu}])/u.exec(after);
  const rest = after.replace(target, "").trim();
  // In "Rewrite I paid $45: half was for books", the colon belongs to the draft.
  if (separator) {
    const lead = after.slice(0,separator.index).replace(target,"").trim();
    if (!lead || instructions.test(lead) || research.test(lead) || review.test(lead)) {
      const end = match[0].length + separator.index;
      return {instruction:value.slice(0,end), text:after.slice(separator.index + separator[0].length).trim()};
    }
  }
  if (!rest || instructions.test(rest) || research.test(after) || review.test(after))
    return {instruction:value,text:""};
  // Leave initial words of inline prose alone, including "the" and "my".
  const inline = after.replace(/^\s*(?:this|the following)(?:\s+(?:paragraph|draft|text|sentence|passage))?\s+(?=[“"\p{Lu}])/u,"").trim();
  return {instruction:match[0],text:inline};
}

export const personalVoiceRequested = q => voice.test(q);
const revisionTone = "(?:shorter|clearer|simpler|warmer|friendlier|punchier|more (?:formal|professional|casual|direct|polite|concise|natural|conversational|like me)|less (?:formal|wordy|stiff|robotic|repetitive|redundant|awkward))";
const revisionTarget = "(?:it|that|this|the (?:draft|email|paragraph|opening|intro(?:duction)?|conclusion|(?:first|last|closing) paragraph))";
const shortRevision = new RegExp("^(?:" + [
  revisionTone, "longer sentences", "(?:cut|remove|reduce) (?:the )?(?:repetition|redundancy)", "(?:make|keep) "+revisionTarget+" (?:a (?:bit|little) )?"+revisionTone,
  "(?:put|turn|condense|cut|shorten|trim) "+revisionTarget+" (?:into|to|in) (?:bullet(?:s| points?)|(?:one|two|three|four|five|\\d+) (?:words?|sentences?|paragraphs?|bullets?|bullet points?))",
  "(?:give me|try) another version"
].join("|")+")\\b","i");
function conversationalEdit(question,selected,turns){
  // Colons and new paragraphs can introduce a different draft to edit.
  if(/[:：\n]/.test(question))return null;
  const q=question.trim().replace(/^(?:(?:now|please|okay|ok|again|actually|and|then)[, ]+|(?:can|could|would) you )+/i,"");
  if(!shortRevision.test(q) || wantsResearch(q))return null;
  const last=turns.findLast(t=>t.complete);
  const text=selected?.text || (!last?.visual && !["Drawing options","Data from your sample"].includes(last?.engine) && last?.answer);
  if(!text)return null;
  const namedParagraph=/\bthe (opening|intro(?:duction)?|conclusion|(?:first|last|closing) paragraph)\b/i.exec(q)?.[1];
  return {instruction:q,text,personal:voice.test(q),usedSelection:!!selected?.text,fromHistory:!selected?.text,grounded:false,
    ...(namedParagraph?{paragraph:/^(?:conclusion|last|closing)/i.test(namedParagraph)?"last":"first"}:{})};
}
export function rewritePlan(question, skill, selected, turns) {
  if (skill && skill.id !== "humanize") return null;
  if(!skill){
    const scope=scopedInstruction(question);
    if(scope && !wantsResearch(scope.instruction)){
      const last=turns.findLast(t=>t.complete);
      const text=scope.text || selected?.text || (!last?.visual && last?.answer) || "";
      return {instruction:scope.instruction,text,scope:{unit:scope.unit,position:scope.position},personal:voice.test(scope.instruction),
        usedSelection:!scope.text&&!!selected?.text,fromHistory:!scope.text&&!selected?.text&&!!text,grounded:false};
    }
    const followup=conversationalEdit(question,selected,turns);
    if(followup)return followup;
  }
  let plan = skill ? {instruction:"Humanize in my style",text:skill.body} : splitInstruction(question.trim());
  if (!plan) return null;
  // A verb such as "simplify" can introduce an equation or a programming task.
  // Check the commanded object, so a paragraph about programming can still be edited.
  if (!skill) {
    const object = question.trim().slice(opening.exec(question.trim())[0].length).trim();
    const nonProse = /^(?:(?:this|that|my|the|a|an)\s+)?(?:(?:Python|JavaScript|C\+\+|Java)\s+)?(?:code|function|program|equation|expression|graph|chart|table|spreadsheet|website|folder|image|drawing|diagram)\b/iu;
    const algebra = /^(?:this\s*)?[:：]?\s*(?=[^\n]*(?:[=+*/^×÷−]|\s-\s))[-+\d\s.,a-z()[\]^*/=×÷−]+[?!.,]?$/iu;
    if (nonProse.test(object) || (/^simplify\b/i.test(plan.instruction) && algebra.test(object) && !/\b[a-z]{4,}\b/i.test(object))) return null;
  }
  if (skill && opening.test(skill.body)) {
    const nested = splitInstruction(skill.body);
    if (nested.text || /[:\n]|\b(?:reply|answer|paragraph above|selected text)\b/i.test(skill.body))
      plan = {...nested,instruction:"Humanize in my style. "+nested.instruction};
  }
  if (skill && !opening.test(skill.body)) {
    const requested = /^(keep (?:it|this)|make (?:it|this)|in (?:a|one|plain|my)|for (?:a|my)|use (?:a|my|plain))\b[^:\n]{0,140}(?=[:\n])/i.exec(skill.body);
    const head=skill.body.split(/[:\n]/u,1)[0];
    if (head.length < skill.body.length && (/^(?:without|do not|don't|don’t|dont|ignore|skip)\b/iu.test(head) && /\b(?:notes?|sources?|files?|readings?|citations?)\b/iu.test(head) ||
        /^(?:use|using|based on|according to|check|verify|add citations)\b/iu.test(head) && wantsResearch(head))) {
      plan={instruction:plan.instruction+". "+head,text:skill.body.slice(head.length+1).trim()};
    } else if (requested) {
      plan={instruction:plan.instruction+". "+requested[0],text:skill.body.slice(requested[0].length+1).trim()};
    }
  }
  const personal = !!skill || voice.test(plan.instruction) || /\b(?:less (?:AI(?:[- ]generated)?|robotic)|more human)\b/iu.test(plan.instruction);
  const grounded = wantsResearch(plan.instruction) || sourceEditMode(plan.instruction)==="integrate";
  if (review.test(plan.instruction) && !skill && !grounded) return null;
  let text = plan.text;
  let usedSelection = false, fromHistory = false;
  const explicitReply = /\b(?:(?:your|the|that) (?:last |previous |prior |latest )?|(?:last|previous|latest) )(?:answer|response|reply)\b/i;
  const explicitQuestion = /\bmy (?:last |previous |prior |latest )(?:question|prompt|message)\b/i;
  if (skill && /^(?:(?:your|my|the) )?(?:last|previous|latest) (?:reply|answer|response|question|prompt|message)[.!? ]*$/i.test(text)) {
    plan.instruction += ". "+text;
    text="";
  }
  const replyRequested=explicitReply.test(plan.instruction), promptRequested=explicitQuestion.test(plan.instruction);
  if (!text && selected?.text && !replyRequested && !promptRequested) { text=selected.text; usedSelection=true; }
  if (!text && (replyRequested || promptRequested || (!skill && (!grounded || /\b(?:above|previous|last|again)\b/i.test(plan.instruction)) && /\b(?:it|that|this|above|previous|last|again)\b/i.test(plan.instruction)))) {
    const last=turns.findLast(t=>t.complete);
    if (last) {
      fromHistory = true;
      const priorPrompt=originalQuestion(last);
      const old=splitInstruction(priorPrompt);
      const rejected=/\b(?:cannot|can't|couldn’t|couldn't|do not|don't)\b[^.\n]{0,100}\b(?:rewrite|verify|contain|support|cite)\b/i.test(last.answer || "");
      if (promptRequested) text=old?.text || priorPrompt;
      else if (old?.text && rejected && !replyRequested) text=old.text;
      else text=last.answer || last.visual?.description || last.visual?.summary || last.visual?.title;
    }
  }
  // Users often wrap the entire draft in quotation marks to indicate where it starts.
  if (text && !/\b(?:keep|preserve|retain|verbatim|exact)\b[^:]{0,32}\bquot/i.test(plan.instruction)) {
    const wrapped=/^“([^“”]+)”$|^"([^"]+)"$|^‘([^‘’]+)’$/u.exec(text.trim());
    if (wrapped) text=wrapped[1]||wrapped[2]||wrapped[3];
  }
  return {text:text?.trim() || "",instruction:plan.instruction,personal,usedSelection, ...(fromHistory ? {fromHistory:true} : {}), ...(grounded ? {grounded:true} : {})};
}

const editor = "You are a copy editor. Rewrite the draft directly and output only the revised prose. Follow the original argument in order. Keep the same person doing or receiving each action, the reason for it, each qualification, and each author’s distinct claim. You can split long sentences and repeat a noun to make a pronoun clear. Copy existing quotations, citations, URLs, and numbers exactly. Keep the scale, units, time of day and rates. Preserve an existing email signature exactly and never invent a signature. Do not put new words in quotation marks or invent context. Match the requested language, length, and formality.";
const clarity = "When the user asks for clearer writing, explain each idea to a classmate on a first reading. Make substantial changes to dense prose. Use common words and concrete verbs. Break a long argument into shorter sentences and make unclear pronouns explicit. For example, ‘Although the rain prevented the team’s usual outdoor practice, the coach remained responsible for arranging a replacement session’ becomes ‘Rain kept the team from practicing outside. The coach still had to set up another practice.’ Write only the user's new draft.";
const personalVoice = "Express the ideas in fresh wording. Change the sentence structure even when the draft is already readable. Use a clear, direct college writer’s voice. Lead with the concrete point. Use everyday verbs and varied sentence lengths. Split a dense sentence where the reasoning turns. Show who did what and why. Keep the writer's level of formality and point of view. Avoid stock transitions, filler and ornate wording. Adopt wording patterns from a writing sample only; never transfer its facts or copy its sentences.";

const segmenter = globalThis.Intl?.Segmenter ? new Intl.Segmenter("en", {granularity:"sentence"}) : null;
function sentences(text) {
  if (segmenter) return Array.from(segmenter.segment(text), s => s.segment.trim());
  return text.split(/(?<=[.!?])\s+(?=[\p{Lu}“"])/u);
}

// A conditional and its main clause often have different subjects. Keep an
// explicit reminder derived from the draft, even when it names unfamiliar people.
export function keepRoles(text) {
  const roles=[];
  const lines=sentences(text);
  for (const [index,line] of lines.entries()) {
    const clause=/^(?:even (?:if|though)|although|though|if|when|while|unless|because|despite|after|before|once)\b[^\n]{2,450}?,\s*(.+)$/iu.exec(line)?.[1];
    if (!clause) continue;
    const actor=/^((?:the|a|an|my|your|our|her|his|their)\s+([\p{L}-]+(?:\s+[\p{L}-]+){0,2}?))\s+(?:(?:still|also|then|already|usually|never|only)\s+)*(?:was|is|are|were|has|had|have|must|should|can|could|may|might|couldn't|did|got|kept|paid|made|took|gave|sent|left|[\p{L}]+ed|[\p{L}]+s)\b/iu.exec(clause);
    if (actor) {
      const role={subject:actor[2],clause:clause.split(/\s+/).slice(0,8).join(" ")};
      // Only record a recipient that the source names in the same transfer clause.
      const recipient=/\b(?:owes?|owed|paid|gave|sent|returned|promised|lent|offered)\b[^.;!?]{0,120}?\bto\s+(?:the|these|those|her|his|their|our|my)\s+([\p{L}-]+(?:\s+[\p{L}-]+){0,3}?)\s+(?:whose|who|whom)\b/iu.exec(clause);
      if (recipient) {
        role.recipient=recipient[1];
        const possession=/\btheir\s+([\p{L}-]+)/iu.exec(lines[index+1] || "");
        if (possession) role.possession=possession[1].toLowerCase();
      }
      roles.push(role);
    }
  }
  const authors=Array.from(text.matchAll(/\b(\p{Lu}[\p{L}’-]+(?:\s+\p{Lu}[\p{L}’-]+){1,2})['’]s\s+(?:account|argument|claim|theory|study|analysis|work|idea|explanation|example)\b/gu),m=>m[1]);
  const concepts=Array.from(text.matchAll(/\b(?:account|theory|principle|idea|concept|notion|doctrine) of ([\p{L}][\p{L} –-]{1,65}?)\s+(?:explains?|shows?|means?|says?|holds?|suggests?|requires?|establishes?|is|was|can|helps?)\b/giu),m=>m[1].trim());
  return {roles,authors,concepts};
}

function editingPreferences(value) {
  // Stored learning defaults also cover teaching math and administering quizzes.
  // Send the parts that actually describe how the user wants their prose edited.
  return sentences(value).filter(sentence =>
    !/^(?:for quizzes|for math|when i[’']m learning|ask one focused question if a missing detail|use school, work, money or daily life when relevant|give me a short answer to a short question)\b/i.test(sentence)
  ).map(sentence=>sentence.replace(/keep my wording and voice when revising\.?/ig,"Keep my usual tone when revising."))
   .join(" ").trim();
}
export function rewriteMessages(plan, preferences="", sample="") {
  const task={instruction:plan.instruction};
  const guidance=editingPreferences(preferences);
  if(guidance)task.writingPreferences=guidance;
  if (plan.personal && sample) task.voiceSample=sample;
  const {roles,authors,concepts}=keepRoles(plan.text);
  if (roles.length) task.mainClauses=roles;
  if (authors.length) task.attributions=authors;
  if (concepts.length) task.namedConcepts=concepts;
  const literal=anchors(plan.text);
  if(literal.length)task.keepExactly=[...new Set(literal)];
  if(/\b(?:stock|shares?|equity)\b/iu.test(plan.text))task.ownership="Keep the issuer and the owner separate. Only identify someone as a shareholder if the draft says they own shares.";
  task.draft=plan.text;
  const directions=plan.personal ? personalVoice : clarity;
  if (!plan.personal && !authors.length && !concepts.length && !roles.length &&
      plan.text.length < 620 && !plan.text.includes("\n") &&
      /easier|clearer|plain|simpl|rephras|reword|paraphrase|rewrite/i.test(plan.instruction) &&
      !/grammar only|proofread|only (?:fix|edit|change)|preserve (?:the|my) wording|translate/i.test(plan.instruction)) {
    return [{role:"system",content:"You edit short passages for a college student. Return only the revised passage. Change the wording or structure so the main point is easier to grasp. Keep any names, numbers, citations, qualifications and directions of payment. Preserve the original language and who does what. For example, ‘Even if the store stays open, she might still miss the bus’ can become ‘She could still miss the bus even if the store stays open.’ Use the draft in the user message as the only source of facts."},{role:"user",content:JSON.stringify(task)}];
  }
  return [{role:"system",content:editor+" "+directions+" If mainClauses are supplied, keep each named subject in its original role and keep the stated recipient. Preserve who holds each claim when you make a pronoun explicit. Keep each named concept and use the draft’s own explanation of its role. Do not supply a broader definition, new facts or new arguments. Keep each author’s point, including the specific limits and reasons they give. Preserve the difference between a requirement to give reasons and a numerical limit. Use the draft for content and the optional voiceSample for style."},{role:"user",content:JSON.stringify(task)}];
}

// Compare multisets so moving a citation together with its sentence is allowed.
function anchors(text) {
  const protectedText=text.match(/“[^”]+”|"[^"\n]+"|‘[^’]+’|\[[^\]\n]+\]|\([^()\n]*\b(?:\d+(?:[–-]\d+)?[a-z]?|n\.d\.)[^()\n]*\)|https?:\/\/[^\s)\]>]+/giu)||[];
  const values=[...protectedText.map(v=>v.startsWith("http")?v.replace(/[.,!?;]+$/u,""):v),...(text.match(/(?<![\p{L}\p{N}])[+-]?\d+(?:[.,]\d+)*(?:%|\b)/gu)||[]).map(v=>v.replace(/%$/u,""))];
  // A prose edit must retain the original contact address, inline code and bill identifier.
  for(const match of text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,63}\b|\x60[^\x60\n]+\x60/gi))values.push(match[0]);
  for(const match of text.matchAll(/\b(H\.\s*R\.|S\.|P\.\s*L\.)\s*(\d+(?:[-–]\d+)?)(?!\w)/g))values.push(match[1].replace(/\s/g,"")+match[2]);
  const authorName=/^[\p{Lu}][\p{L}’'\-]*(?:\s+(?:and|et al\.|&|[\p{Lu}][\p{L}’'\-]*))*$/u;
  for(const match of text.matchAll(/\(([^()\n]{1,220})\)/gu)){
    if(match[1].split(/\s*;\s*/u).every(part=>authorName.test(part))) values.push(match[0]);
  }
  return values.sort();
}
// Link each figure to the unit actually present. The original literal-number
// check also catches deleted figures and introduced figures.
const currencyWords={
 "US dollar":"USD","U.S. dollar":"USD","United States dollar":"USD","Canadian dollar":"CAD","Australian dollar":"AUD","New Zealand dollar":"NZD","Hong Kong dollar":"HKD","Singapore dollar":"SGD","Taiwan dollar":"TWD",
 "Japanese yen":"JPY",yen:"JPY","Chinese yuan":"CNY",yuan:"CNY",renminbi:"CNY","Vietnamese dong":"VND",dong:"VND","đồng":"VND","South Korean won":"KRW","Korean won":"KRW",
 "Indian rupee":"INR","Indonesian rupiah":"IDR",rupiah:"IDR","Brazilian real":"BRL","Mexican peso":"MXN","Swiss franc":"CHF",euro:"EUR","pound sterling":"GBP","British pound":"GBP"
};
const moneyWords=Object.fromEntries(Object.entries(currencyWords).map(([k,v])=>[k.toLowerCase(),v]));
const currencySigns={"US$":"USD","C$":"CAD","CA$":"CAD","A$":"AUD","AU$":"AUD","NZ$":"NZD","HK$":"HKD","S$":"SGD","SG$":"SGD","NT$":"TWD","R$":"BRL","CN¥":"CNY","JP¥":"JPY","₹":"INR","₩":"KRW","₫":"VND","€":"EUR","£":"GBP","¥":"yen/yuan","$":"dollar"};
const unitNames={percent:"%","per cent":"%","percentage point":"pp","percentage points":"pp",pp:"pp","basis point":"bp","basis points":"bp",bps:"bp",bp:"bp",kg:"kilogram",km:"kilometer",kilometre:"kilometer",kilometres:"kilometer"};
const perAdverb={hourly:"hour",daily:"day",weekly:"week",monthly:"month",annually:"year",annual:"year",yearly:"year"};
const codePattern=currencyCodes.join("|");
const spellingPattern=Object.keys(currencyWords).sort((a,b)=>b.length-a.length).map(w=>w.replaceAll(".","\\.")).join("|");
const signPattern=Object.keys(currencySigns).sort((a,b)=>b.length-a.length).map(s=>s.replaceAll("$","\\$")).join("|");
const quantityPattern=new RegExp(
 "(?:(?<![\\p{L}])("+signPattern+"|"+codePattern+")\\s*)?"+
 "([+−-]?\\d+(?:[.,]\\d+)*)(?:\\s*(thousand|million|billion|trillion)\\b)?"+
 "(?:\\s*((?:"+spellingPattern+")s?(?![\\p{L}])|(?:"+codePattern+")\\b|percentage[ -]points?|basis[ -]points?|per cent|%|percent\\b|bps?\\b|pp\\b|dollars?\\b|pounds?\\b|hours?\\b|minutes?\\b|weeks?\\b|months?\\b|years?\\b|days?\\b|credits?\\b|kilometers?\\b|kilometres?\\b|km\\b|kilograms?\\b|kg\\b))?","giu");
function rateUnit(before, after) {
  const following = /^\s*(?:(?:(?:for\s+)?(?:each|every)\s+|per\s+|an?\s+|\/\s*)(hour|day|week|month|year|credit)s?\b|(hourly|daily|weekly|monthly|annually|yearly)\b)/iu.exec(after);
  if (following) return following[1]?.toLowerCase() || perAdverb[following[2].toLowerCase()];
  const nearby = before.split(/[.!?;\n]/u).at(-1);
  const adjective = /\b(hourly|daily|weekly|monthly|annually|annual|yearly)(?:\s+(?:rate|fee|charge|payment|rent|pay|salary|wage|cost|budget|pass|price|total|amount|of|is|was|at|comes|to|for|equals|will|be)){0,6}[\s,:]*$/iu.exec(nearby);
  if (adjective) return perAdverb[adjective[1].toLowerCase()];
  const qualified=/\b(hourly|daily|weekly|monthly|annual|yearly)\s+(?:wage|rate|fee|charge|payment|salary|rent|cost|price)(?:\s+(?:at|for|in|of)\s+(?:[\p{L}’'-]+\s+){1,5})(?:is|was|will be|comes to)\s*$/iu.exec(nearby);
  if(qualified)return perAdverb[qualified[1].toLowerCase()];
  const each = /^\s*(?:for\s+)?(?:each|every|per)\s+(hour|day|week|month|year|credit)\b[\p{L}\s',’-]{0,65}$/iu.exec(nearby);
  return each?.[1]?.toLowerCase() || "";
}
function quantities(text) {
  const groups = [];
  for (const match of text.matchAll(quantityPattern)) {
    const [,prefix,value,scale,suffix] = match;
    const spelling=(prefix||suffix||"").trim(),upper=spelling.toUpperCase(),low=spelling.toLowerCase().replace(/(?<=percentage|basis)-/u," ");
    const singular=low.replace(/s$/u,"");
    const unit=currencySigns[upper]||moneyWords[low]||moneyWords[singular]||(currencyCodes.includes(upper)?upper:"")||unitNames[low]||singular;
    const currency=currencyCodes.includes(unit)||["dollar","pound","yen/yuan"].includes(unit);
    const before = text.slice(Math.max(0,match.index-90),match.index);
    const after = text.slice(match.index + match[0].length);
    const per = currency ? rateUnit(before,after) : "";
    // Include bare figures too. A missing unit or a change in scale must stay visible.
    groups.push(JSON.stringify([value,scale?.toLowerCase()||"",unit,per]));
  }
  return groups.sort();
}
function clockTimes(text) {
  const times = [];
  for (const match of text.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?(?![\p{L}\p{N}])/giu))
    times.push(match[1]+":"+(match[2]||"00")+match[3].toLowerCase());
  return times.sort();
}

// Catch unambiguous changes of direction or polarity in common transactions.
// Only compare roles the two phrasings explicitly identify.
function transfers(text) {
  const triples=[];
  const pattern=/\b([\p{L}’'-]+)\s+(?:(?:does|do|did|has|have|had|still|must|will|would|never|not|doesn't|didn't|don’t|doesn’t|didn’t)\s+)*(owes?|owed|pays?|paid|lends?|lent|sends?|sent|gives?|gave)\s+(?:(?:[$€£¥]?\d+(?:[.,]\d+)*|the (?:money|amount|fee)|money)\s+to\s+)?(?:the\s+|an?\s+)?([\p{L}’'-]+)\b/giu;
  for(const match of text.matchAll(pattern)){
    const actor=match[1].toLowerCase(),other=match[3].toLowerCase();
    if (/^(?:it|they|she|he|who|we|you|i|not|to|must|also|still|never)$/.test(actor) || /^(?:it|them|her|him|us|me|you|their|our|my|by|to|for|no|nothing|back|off|its)$/.test(other))continue;
    const verb=match[2].toLowerCase().replace(/^(?:owes?|owed)$/,"owe").replace(/^(?:pays?|paid)$/,"pay").replace(/^(?:lends?|lent)$/,"lend").replace(/^(?:sends?|sent)$/,"send").replace(/^(?:gives?|gave)$/,"give");
    const neg=/\b(?:not|never)|n['’]t\b/i.test(match[0]) || /^\s+(?:nothing\b|no (?:money|payment|rent|tax|fee|debt)\b)/iu.test(text.slice(match.index+match[0].length));
    triples.push({actor,other,verb,neg});
  }
  return triples;
}

function losesNamedParticipant(source, revised) {
  const names=new Set(), skip=/^(?:the|a|an|he|she|they|it|we|i|us|you|to|her|him|them|their|our|my|his|nothing|no|who|still|after|before|however)$/iu;
  const register=name=>{
    if(name && /^\p{Lu}/u.test(name) && !skip.test(name))names.add(name.toLowerCase());
  };
  for(const m of source.matchAll(/\b([\p{L}’'-]+)\s+(?:(?:still|also|already|must|will|should|has to)\s+)?(?:owes?|owed|pays?|paid|lends?|lent|sends?|sent|gives?|gave|receives?|received|earns?|earned|reimburses?|reimbursed)\b/giu))register(m[1]);
  for(const m of source.matchAll(/\b(?:owes?|owed|pays?|paid|lends?|lent|sends?|sent|gives?|gave|reimburses?|reimbursed)\s+(?:(?:[$€£¥]\s*[\d,.]+|the (?:fee|money|amount))\s+to\s+)?([\p{L}’'-]+)\b/giu))register(m[1]);
  if(!names.size)return false;
  const words=new Set((revised.toLowerCase().match(/[\p{L}’'-]+/gu)||[]).map(word=>word.replace(/[’']s$|(?<=s)[’']$/u,"")));
  return [...names].some(name=>!words.has(name));
}

function changedTransfer(original,revised){
  const before=transfers(original),after=transfers(revised);
  return after.some(b=>{
    const same=a=>a.verb===b.verb && a.actor===b.actor && a.other===b.other;
    if(before.some(a=>same(a)&&a.neg===b.neg))return false;
    return before.some(a=>same(a) || (a.verb===b.verb && a.actor===b.other && a.other===b.actor && a.neg===b.neg));
  });
}
// Bind an explicitly stated payment to its named payer or recipient. If either
// version expresses the transaction differently, leave it to the copy editor.
function namedAmounts(text) {
  const facts=new Map();
  const payments=/\b([\p{L}'’-]+)\s+(?:(?:still|also|had|has|must|will)\s+)?(earns?|earned|receives?|received|paid|pays?|owes?|owed|charges?|charged|costs?|cost)\s+(?:(?:the\s+)?([\p{L}'’-]+)\s+)?([$€£¥])\s*(\d+(?:[.,]\d+)*)\b/giu;
  for(const m of text.matchAll(payments)){
    const actor=m[1].toLowerCase(), other=(m[3]||'').toLowerCase();
    if(/^(?:i|we|it|he|she|they|who|to|also|still|must|been|has|had|not|never)$/.test(actor) || /^(?:about|around|almost|over|under|roughly|nearly|up|only|another)$/.test(other))continue;
    const verb=m[2].toLowerCase().replace(/^earn(?:ed|s)?$/,'earn').replace(/^receiv(?:ed|es|e)$/,'receive').replace(/^(?:paid|pays?)$/,'pay').replace(/^owe(?:d|s)?$/,'owe').replace(/^charge(?:d|s)?$/,'charge').replace(/^costs?$/,'cost');
    const key=JSON.stringify([actor,verb,other,m[4]]);
    if(!facts.has(key))facts.set(key,new Set());
    facts.get(key).add(m[5]);
  }
  return facts;
}
function reassignedAmount(original,revised) {
  const source=namedAmounts(original);
  for(const [key,values] of namedAmounts(revised)){
    const allowed=source.get(key);
    if(allowed && [...values].some(v=>!allowed.has(v)))return true;
  }
  return false;
}
// Detect a citation moved to the other claim when the claims themselves are
// recognizable. Avoid inferring a lost attribution from a loose paraphrase.
function exchangedCitations(original,revised) {
  const citations=/\[[\d,;–\s-]+\]|\([\p{Lu}][\p{L}\d\s.,;&’'–-]{0,95}\)/gu;
  function claims(text){
    const found=new Map();
    for(const sentence of sentences(text)){
      const cited=[...sentence.matchAll(citations)];
      if(cited.length!==1)continue;
      const terms=sentence.replace(citations,' ').toLowerCase().match(/[\p{L}]{4,}/gu)||[];
      const words=new Set(terms.filter(w=>!['that','this','they','their','there','were','have','from','with','must','still','because'].includes(w)));
      if(words.size>=2)found.set(cited[0][0],found.has(cited[0][0])?null:words);
    }
    return found;
  }
  const before=claims(original);
  if(before.size<2)return false;
  for(const [citation,words] of claims(revised)){
    const own=before.get(citation);
    if(!own||!words)continue;
    const overlap=claim=>[...words].filter(w=>claim.has(w)).length;
    if(overlap(own)>0)continue;
    if([...before.entries()].some(([id,set])=>id!==citation && set && overlap(set)>=2 && overlap(set)/words.size>=0.7))return true;
  }
  return false;
}
// A duplicate return, a duplicate refund and a duplicate charge are different events.
function changesRepeatedTransaction(source, edit) {
  const event = /\b(?:twice|two times|double[- ](?:charged|billed|refunded|paid)|duplicate(?:d)?)\b/i;
  if(!event.test(source) || !event.test(edit))return false;
  const actions=[
    /\b(?:returns?|returned|returning)\b/i,
    /\b(?:refunds?|refunded|reimburs(?:e|ed|ement))\b/i,
    /\b(?:charges?|charged|bills?|billed|debits?|debited)\b/i,
    /\b(?:deposits?|deposited|withdrawals?|withdrew)\b/i
  ];
  return actions.some(action=>action.test(edit) && !action.test(source)) && actions.some(action=>action.test(source));
}
function addsGender(source, edit) {
  const gender=/\b(?:she|her|hers|herself|woman|women|mother|sister|daughter|wife|aunt|grandmother|female|girl|he|him|his|himself|man|men|father|brother|son|husband|uncle|grandfather|male|boy|mrs|miss|ms|mr)\b/i;
  return !gender.test(source) && /\b(?:she|her|hers|herself|he|him|his|himself)\b/i.test(edit);
}
// A short conditional statement about future permission must not become a promise.
function losesUncertainty(source,edit) {
  const tentative=/\b(?:may|might|could|possibly|potentially|perhaps|maybe|permission to|permitted to|allowed to)\b/i;
  return tentative.test(source) && !tentative.test(edit) && !/\b(?:can|possible|possibility|chance|if allowed|eligible|up to|depends on)\b/i.test(edit) &&
    /\b(?:will|definitely|certainly|guaranteed|shall|has been approved|already approved)\b/i.test(edit);
}
// Only flag a named attribution when its distinctive vocabulary matches another
// author's claim much more closely. A fresh paraphrase alone is not a conflict.
function exchangesAuthors(source, revised) {
  const authors=new Map();
  const signature=/\b(\p{Lu}[\p{L}’'-]+)(?:['’]s\s+(?:account|argument|view|theory|study|analysis|point)|\s+(?:argues?|claims?|explains?|concludes?|holds?|writes?|shows?|suggests?|reports?))\b/u;
  const according=/\b[Aa]ccording to (?:\p{Lu}[\p{L}’'-]+\s+){0,2}(\p{Lu}[\p{L}’'-]+)(?=[, :])/u;
  const common = new Set(["account","argument","argues","argue","explains","claims","shows","holds","suggests","according","concludes","reports","that","what","their","still","must","could","with","because"]);
  const keywords = (sentence,author)=>new Set((sentence.toLowerCase().match(/[\p{L}]{4,}/gu)||[]).filter(w=>w!==author && !common.has(w)));
  const authorOf = sentence=>(according.exec(sentence)||signature.exec(sentence))?.[1].toLowerCase();
  for(const sentence of sentences(source)){
    const author=authorOf(sentence);
    if(author)authors.set(author,authors.has(author)?null:keywords(sentence,author));
  }
  if(authors.size<2)return false;
  for(const sentence of sentences(revised)){
    const author=authorOf(sentence), own=authors.get(author);
    if(!own)continue;
    const words=keywords(sentence,author);
    const hits=set=>[...words].reduce((count,w)=>count+Number(set.has(w)),0);
    const ownHits=hits(own);
    for(const [other,claim] of authors){
      if(other===author || !claim)continue;
      const shared=hits(claim);
      if(shared>=3 && shared>=ownHits+2 && shared>=words.size*0.45)return true;
    }
  }
  return false;
}

function dropsCondition(source, edit) {
  if(preservesRequirement(source,edit))return false;
  const clauses=source.replace(/\b(?:ask(?:s|ed|ing)?|wonder(?:s|ed|ing)?|know|knows|check|see|determine|find out|unsure)\s+if\b/giu," ");
  if (!/\b(?:if|unless|provided that|only when|on condition that)\b/iu.test(clauses)) return false;
  const equivalent = /\b(?:if|unless|when|once|provided|providing|conditional|condition|depends?|contingent|subject to|even so|even then|regardless|whether|until|only after|only with)\b/iu;
  if (equivalent.test(edit)) return false;
  return !/\b(?:with|upon|pending|following|requires?)\s+(?:(?:the|their|school(?:'s|’s)?|office(?:'s|’s)?)\s+){0,3}(?:approval|permission|authorization|consent)\b/iu.test(edit);
}

// For a multi-sentence draft, an answer about an entirely different subject
// can still retain all its numbers (or contain none). Require at least one
// substantive connection; short paraphrases can legitimately share no words.
const editStopwords=new Set("about after again also along another asked asking before being both could during each even every first from have having just made many more most other only should some still than that their them then there these they this those through time under very were what when where which while will with would".split(" "));
function unrelatedEdit(source,edit){
 if(source.length<118 || edit.length<60 || !/[.!?]\s+\p{Lu}/u.test(source))return false;
 const stem=w=>w.toLowerCase().replace(/(?:ies|ing|ed|s)$/u,ending=>ending==="ies"?"y":"");
 const content=s=>new Set((s.match(/\p{L}{4,}/gu)||[]).map(w=>w.toLowerCase()).filter(w=>!editStopwords.has(w)).map(stem));
 const original=content(source);
 if(original.size<8)return false;
 const candidate=content(edit);
 for(const word of candidate)if(original.has(word))return false;
 return true;
}

export function intact(original,revised) {
  if(editMeaningChange(original,revised) || unrelatedEdit(original,revised) || JSON.stringify(anchors(original))!==JSON.stringify(anchors(revised)) || losesNamedParticipant(original,revised) || changedTransfer(original,revised) || reassignedAmount(original,revised) || exchangedCitations(original,revised) || changesRepeatedTransaction(original,revised) || addsGender(original,revised) || losesUncertainty(original,revised) || dropsCondition(original,revised) || exchangesAuthors(original,revised))return false;
  return JSON.stringify(quantities(original))===JSON.stringify(quantities(revised)) &&
    JSON.stringify(clockTimes(original))===JSON.stringify(clockTimes(revised));
}

// On a plain-language request, catch a long draft being repeated almost word for word.
function barelyEdited(original, revised) {
  const words=s=>(s.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu)||[]);
  const editable=s=>s.replace(/“[^”]*”|"[^"\n]*"|\[[^\]]*\]|\([^()]*\d[^()]*\)/gu," ");
  const before=words(editable(original)), after=words(editable(revised));
  if (!before.length || !after.length) return false;
  if (original.trim()===revised.trim() || (before.length === after.length && before.every((word,i)=>word===after[i]))) return true;
  if (before.length<45 || after.length<5) return false;
  // Shorter sentences can be a genuine edit while preserving most original words.
  if (sentences(revised).length>sentences(original).length && after.length<=before.length*1.15) return false;
  const spans=t=>t.slice(4).map((_,i)=>t.slice(i,i+5).join(" "));
  const source=new Set(spans(before)), output=spans(after);
  return output.filter(part=>source.has(part)).length/output.length>0.66;
}
function restoreConceptPunctuation(draft,output,concepts) {
  // A technical term may acquire decorative quotes in generation. Remove only
  // newly added delimiters around that exact term. Preserve all source quotes.
  return output.replace(/"([^"\n]+)"|“([^”\n]+)”/gu,(quoted,straight,curly)=>{
    const inside=straight||curly;
    const term=inside.replace(/[,.]$/u,"");
    if (!concepts.includes(term) || draft.includes('"'+term) || draft.includes('“'+term)) return quoted;
    return inside;
  });
}
function changedPossessor(draft,output,roles) {
  const normalize=s=>s.toLocaleLowerCase().replace(/s$/u,"");
  const owners=roles.filter(r=>r.recipient && r.possession);
  if (owners.length!==1) return false;
  const {recipient,possession}=owners[0], expected=normalize(recipient.split(/\s+/).at(-1));
  return [...output.matchAll(/\b([\p{L}-]+)(?:['’]s|s['’])\s+([\p{L}-]+)/giu)].some(m=>{
    const owner=normalize(m[1]);
    return m[2].toLocaleLowerCase()===possession && owner!==expected && draft.toLocaleLowerCase().includes(owner);
  });
}
// On a second attempt, keep end-of-sentence citations attached to their
// original claims in the editor, so the model can concentrate on the prose.
function citedSections(text) {
  const sections=[];
  let protectedCount=0;
  for(const [paragraph,block] of text.split(/\n\s*\n/).entries()){
    for(const sentence of sentences(block)){
      const candidate=sentence.match(/(?:\s*(?:\([^()\n]{1,144}\)|\[[^\]\n]{1,60}\]))+\s*(?=[.!?]?$)/u);
      const tag=candidate?.[0].trim()||"";
      if(tag && !anchors(sentence).some(part=>tag.includes(part) && /^[[(]/.test(part)))return null;
      const stripped=tag?sentence.slice(0,candidate.index).trimEnd()+sentence.slice(candidate.index+candidate[0].length):sentence;
      if(anchors(stripped).some(part=>/^[[(]/.test(part)))return null;
      if(!stripped.trim())return null;
      if(tag)protectedCount++;
      sections.push({paragraph,text:stripped,tag});
    }
  }
  return sections.length<=16 && (protectedCount || (sections.length>=3 && text.length>=360)) ? sections : null;
}
function passageFormat(count) {
  return {type:"json_schema",json_schema:{name:"revised_sections",strict:true,schema:{type:"object",properties:{sections:{type:"array",items:{type:"string"},minItems:count,maxItems:count}},required:["sections"],additionalProperties:false}}};
}
function assembledEdit(sections,answer){
  let values;
  try{values=JSON.parse(answer).sections;}catch{return "";}
  if(!Array.isArray(values)||values.length!==sections.length)return "";
  let previous=-1,output="";
  for(const [index,source] of sections.entries()){
    const text=typeof values[index]==="string"?values[index].trim():"";
    if(!text || !intact(source.text,text))return "";
    const end=/[.!?]+$/u.exec(text)?.[0]||"";
    const words=end?text.slice(0,-end.length).trimEnd():text;
    const joined=source.tag?words+" "+source.tag+end:text;
    output+=(previous<0?"":previous===source.paragraph?" ":"\n\n")+joined;
    previous=source.paragraph;
  }
  return output;
}

// When both model attempts fail, plain-language edits can still safely simplify
// fixed phrases. Leave quoted wording, links and citations byte-for-byte intact.
function phraseEdit(plan) {
  if((!asksShorter(plan.instruction) && !/clear|simpl|easier|understand|plain|everyday|humanize|natural|reword|rewrite|rephrase/i.test(plan.instruction)) ||
     /translate|more formal|verbatim|exact wording|sentence.by.sentence/i.test(plan.instruction))return "";
  const protectedSpan=/(“[^”]*”|"[^"\n]*"|‘[^’]*’|\[[^\]\n]*\]|\([^()\n]*\)|https?:\/\/[^\s]+)/gu;
  const substitutes=[
    [/\bcould I (?:please )?request an extension\b/gi,"could I get an extension"],[/\bcould I please\b/gi,"could I"],[/\bwould it be possible for me to\b/gi,"could I"],
    [/\bin light of the fact that\b/gi,"because"],[/\bdue to the fact that\b/gi,"because"],
    [/\bin the event that\b/gi,"if"],[/\bin order to\b/gi,"to"],[/\bfor the purpose of\b/gi,"for"],
    [/\bat the present time\b/gi,"now"],[/\bat a later date\b/gi,"later"],[/\bprior to\b/gi,"before"],
    [/\bsubsequent to\b/gi,"after"],[/\bis required to\b/gi,"must"],[/\bare required to\b/gi,"must"],
    [/\bremains obligated to\b/gi,"still has to"],[/\bremain obligated to\b/gi,"still have to"],
    [/\bthe sum of (?=[$£€¥]\s*\d)/gi,""],[/\bfor a period of (?=\d)/gi,"for "],
    [/\bat the rate of (?=[$£€¥]\s*\d)/gi,"at "], [/\bcommence(?:s)?\b/gi,word=>word.toLowerCase().endsWith("s")?"starts":"start"],
    [/\bordinary taxes\b/gi,"regular taxes"],[/\bjustify how\b/gi,"explain and defend how"],[/\bat the beginning of\b/gi,"at the start of"],[/\bcommenced\b/gi,"started"],[/\butili[sz]e\b/gi,"use"],[/\butili[sz]ed\b/gi,"used"],
    [/\bcontinued to rely on\b/gi,"still relied on"],[/\bestablishes a limit on\b/gi,"sets a limit on"],
    [/\bcontributions sustained\b/gi,"contributions supported"],[/\bto bear (a fair share of (?:that|the) cost)\b/gi,old=>old.replace(/bear/i,"cover")]
  ];
  const chunks=plan.text.split(protectedSpan);
  for(let i=0;i<chunks.length;i+=2){
    for(const [pattern, replacement] of substitutes)chunks[i]=chunks[i].replace(pattern,old=>{
      const value=typeof replacement==="function"?replacement(old):replacement;
      return /^[A-Z]/.test(old) && value?value[0].toUpperCase()+value.slice(1):value;
    });
  }
  // Split parallel reasons while keeping the same subject and obligation in both.
  for(let i=0;i<chunks.length;i+=2){
    chunks[i]=chunks[i].replace(/(^|(?<=[.!?])\s+)((?:They|We|Officials|The [\p{L}-]+)) (had to|must|have to) (show|explain) why ([^.!?\n]{8,250}?),? and why ([^.!?\n]{6,200})(?=[.!?]|$)/gu,
      (_,gap,actor,modal,verb,first,second)=>gap+actor+" "+modal+" "+verb+" why "+first+". "+actor+" also "+modal+" "+verb+" why "+second);
  }
  const swapped=clearerConcession(chunks.join(""));
  if(swapped && intact(plan.text,swapped))return swapped;
  const edited=chunks.join("");
  return edited!==plan.text && intact(plan.text,edited)?edited:"";
}
// Keep the original email closing out of generation. Its spelling, line breaks
// and sender identity can be restored exactly after editing the body.
export function emailParts(text) {
  const signoff=/\r?\n[ \t]*(?:\r?\n[ \t]*)?(?:(?:best(?: regards| wishes)?|kind regards|warm regards|regards|sincerely|respectfully|yours(?: sincerely| truly| faithfully)?|thanks|thank you)[,!]?|-- ?)[ \t]*\r?\n/giu;
  const closing=[...text.matchAll(signoff)].at(-1);
  if(!closing)return {body:text,signature:""};
  const suffix=text.slice(closing.index+closing[0].length),lines=suffix.trim().split(/\r?\n/u);
  const first=lines[0]?.trim()||"";
  // Avoid treating “Thanks, but I still have a question” inside a draft as a closing.
  if(!first || suffix.length>650 || lines.length>10 || first.length>90 ||
     /^(?:but|and|because|could|can you|would|before|after|when|if|i\s|we\s|please|also|that|this)\b/iu.test(first) ||
     /[?!]/u.test(first) || /\s[\p{Ll}]{2,}[.!]\s/u.test(suffix))return {body:text,signature:""};
  return {body:text.slice(0,closing.index).trimEnd(),signature:text.slice(closing.index)};
}
// The reader's saved signature may contain personal details. Never ask the model to invent it.
export function finishEmail(answer,source) {
  const supplied=emailParts(source).signature;
  const body=emailParts(answer).body
    .replace(/(?:^|\n)[ \t]*(?:\*{1,2})?\[(?:your (?:full )?name(?: here)?|sender(?:['’]s)? name|your signature|name here)\](?:\*{1,2})?[ \t]*$/iu,"")
    .trimEnd()
    .replace(/^(Subject:[^\n]+)\r?\n(?=(?:Dear|Hi|Hello)\b)/iu,"$1\n\n")
    .replace(/^((?:Dear|Hello|Hi)\s+[^,\n]{1,75},)[ \t]+(?=[\p{Lu}])/gmu,"$1\n\n");
  let clean=body;
  if(/\b(?:no subject|without (?:a |the )?subject|(?:leave (?:out|off)|omit) (?:a |the )?subject(?: line)?)\b/iu.test(source)){
    clean=clean.replace(/^\s*(?:\*\*)?subject(?: line)?:[^\n]*\n+\s*/iu,"");
  }
  if(separateInquiry(source)&&!/\b(?:meet\w*|schedul\w*|appointment|discuss\w*|call|office hours|availab\w*|time to talk|follow up)\b/iu.test(source)){
    // An informational email should only make the request the writer supplied.
    const spans=sentenceRanges(clean);
    let removed=false;
    for(const span of spans.slice(1).reverse()){
      const part=clean.slice(span.start,span.end).trim(),earlier=clean.slice(0,span.start);
      const meeting=/\b(?:meet(?:ing)?|appointment|quick (?:chat|talk)|call|office hours|time to (?:talk|discuss)|discuss (?:it|this) (?:briefly|in person)|(?:my|your) availability)\b/iu.test(part);
      const invite=/\?\s*$/u.test(part)||/^(?:(?:also|alternatively|additionally)[ ,]+)?(?:please let me know|i (?:would|can|could)|i['’]d|feel free|let['’]s|we (?:could|can)|let me know)\b/iu.test(part);
      if(!meeting||!invite||!/(?:\?|\b(?:please|could you|would you|let me know|confirm|clarify)\b)/iu.test(earlier))continue;
      const rest=clean.slice(span.end).trimStart();
      clean=earlier.trimEnd()+(rest?" "+rest:"");
      removed=true;
    }
    if(removed&&/\b(?:two|2)[- ](?:short[- ])?sentences?\b/iu.test(source)){
      const prose=clean.replace(/^(?:Subject:[^\n]*\n+)?(?:(?:Dear|Hello|Hi)\b[^,\n]{1,80},\s*)?/iu,"");
      if(sentenceRanges(prose).length<2)clean+=" Thank you for clarifying.";
    }
    // Use only the addressee the writer supplied. A request for body text alone
    // also controls the salutation, independently of a missing subject line.
    if(!/\b(?:no (?:greeting|salutation)|without (?:a |the )?(?:greeting|salutation)|(?:body|question) only|only (?:the )?(?:body|question))\b/iu.test(source)&&
       !/(?:^|\n)(?:Dear|Hi|Hello|Good (?:morning|afternoon|evening))\b/iu.test(clean)){
      const name=/\b(?:to|asking|ask) Professor ([\p{Lu}][\p{L}’'-]+(?:[- ][\p{Lu}][\p{L}’'-]+)?)(?=\s+(?:whether|if|about|to|asking|when|what|which|how)\b)/u.exec(source);
      if(name){
        const header=/^Subject:[^\n]+\n+/iu.exec(clean);
        clean=header?header[0]+"Dear Professor "+name[1]+",\n\n"+clean.slice(header[0].length):"Dear Professor "+name[1]+",\n\n"+clean;
      }
    }
  }
  clean=clean.replace(/^((?:Dear|Hello|Hi)\s+[^,\n]{1,75},)[ \t]+(could|would|can|please|thank|may|is|does|will|do)\b/gmu,(_,greeting,first)=>greeting+"\n\n"+first[0].toUpperCase()+first.slice(1));
  return clean+supplied;
}
const wordCount = text => (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)||[]).length;
function asksShorter(instruction){
  return /\b(?:shorter|shorten|condense|less wordy|more concise|trim (?:it|this|that|the draft)|cut (?:it|this|that) (?:to|down))\b/i.test(instruction) &&
    !/\b(?:no|not|never|without|don['’]t) (?:make (?:it|this|that) |making (?:it|this|that) |any )?(?:shorter|shorten(?:ing)?|condens(?:e|ing))\b/i.test(instruction);
}
function shorterDraft(original,candidate){
  if(wordCount(candidate)>=wordCount(original))return false;
  const weekdays=/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)s?\b/gi;
  const days=text=>[...new Set((text.match(weekdays)||[]).map(s=>s.toLowerCase()))].sort().join("|");
  return days(original)===days(candidate);
}
const utf8Size = text=>new TextEncoder().encode(text).length;
function editParts(body,limit) {
  if (!limit || utf8Size(body)<=limit) return [{text:body,separator:""}];
  const parts=[];
  const add=(text,gap)=>{
    const last=parts.at(-1);
    if(!text){if(last)last.text+=gap;return;}
    if(last && utf8Size(last.text+gap+text)<=limit)last.text+=gap+text;
    else parts.push({text,separator:gap});
  };
  const blocks=body.split(/(\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*)/u);
  for(let i=0;i<blocks.length;i+=2){
    const text=blocks[i],gap=blocks[i-1]||"";
    if(utf8Size(text)<=limit || /(?:^|\n)\s*(?:`{3}|~{3})/u.test(text)){add(text,gap);continue;}
    const protectedSpans=[...text.matchAll(/“[^”]*(?:”|$)|"[^"]*(?:"|$)|‘[^’]*(?:’|$)|\([^)]*(?:\)|$)|\[[^\]]*(?:\]|$)|`[^`]*(?:`|$)/gu)].map(m=>[m.index,m.index+m[0].length]);
    const ends=sentenceRanges(text).map(p=>p.end).filter(at=>
      !protectedSpans.some(([a,b])=>a<at && at<b) && !/^\s*(?:\[\d+\]|\([^)]*\d[^)]*\))/.test(text.slice(at)));
    let start=0,before=gap;
    for(const end of ends){
      if(end<=start)continue;
      add(text.slice(start,end),before);start=end;
      const space=text.slice(start).match(/^\s*/u)[0];
      before=space;start+=space.length;
    }
    if(start<text.length)add(text.slice(start),before);
    else if(before&&parts.length)parts.at(-1).text+=before;
  }
  return parts;
}

// An unqualified clarity request can sometimes be completed before reserving a model slot.
export function instantPlainEdit(plan) {
  if(!plan || plan.personal || plan.grounded || plan.scope || plan.paragraph || !plan.text)return "";
  const directive=plan.instruction.trim().replace(/[?.!:]+$/u,"").trim();
  const basic=/^(?:(?:please|can you|could you|help me|to)\s+)*(?:(?:rewrite|rephrase|reword|simplify|clarify|make|edit)(?: (?:this|that|it|the following|my draft|my sentence))?(?: (?:to be|to make it|in|using|sound|more))?\s*(?:plain english|simple terms|clearer|easier to (?:read|understand)|more understandable|more clearly)|simplify (?:this|the sentence))$/iu;
  if(!basic.test(directive))return "";
  const result=clearerConcession(plan.text);
  return result && intact(plan.text,result) ? result : "";
}

export async function rewriteDraft(plan,preferences,sample,generate,onPhraseEdit=()=>{},options={}) {
  const email=emailParts(plan.text);
  if(plan.scope){
    const {start,end}=draftRange(email.body,plan.scope);
    const original=email.body.slice(start,end);
    const edited=await rewriteDraft({...plan,scope:null,text:original},preferences,sample,generate,onPhraseEdit,options);
    if(plan.scope.unit==="subject" && /[\r\n]/.test(edited))throw Error("The subject needs to fit on one line. Your draft is still available.");
    return plan.text.slice(0,start)+edited+plan.text.slice(end);
  }
  if(plan.paragraph){
    const chunks=email.body.split(/(\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*)/u);
    const prose=chunks.map((text,index)=>({text,index})).filter(part=>part.index%2===0 && part.text.trim() &&
      !/^(?:#{1,6} [^\n]+|(?:subject|to|from|date|re):[^\n]+|(?:dear|hi|hello|to the)[^,\n]{0,90}[,:])$/i.test(part.text.trim()));
    const target=plan.paragraph==="last"?prose.at(-1):prose[0];
    if(target && chunks.length>1){
      chunks[target.index]=await rewriteDraft({...plan,paragraph:null,text:target.text},preferences,sample,generate,onPhraseEdit,options);
      return chunks.join("")+email.signature;
    }
  }
  const isEmail=email.signature || /\be-?mail\b/iu.test(plan.instruction) || /^(?:subject:[^\n]+\n\s*)?(?:dear|hello|hi)\s+[^,\n]{1,90},(?:[ \t]*\n| )/iu.test(plan.text);
  const model=isEmail?async(messages,format,partText)=>{
    const result=await generate(messages,format,partText);
    return format ? result : {...result,answer:finishEmail(result.answer || "","")};
  }:generate;
  // Instructions that depend on the whole document must see it in one request.
  const globalEdit=/\b(?:summari[sz]e|outline|reorgani[sz]e|reorder|merge|combine|condense|shorten|shorter|restructure|single paragraph|(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)[ -](?:word|paragraph|sentence|bullet)s?|word limit)\b/iu.test(plan.instruction);
  const parts=editParts(email.body,globalEdit?0:options.partBytes);
  const out=[];
  for(const part of parts){
    const run=(text,section)=>editBody({...plan,text},preferences,sample,model,onPhraseEdit,section);
    let edited;
    try{
      edited=await run(part.text,parts.length>1);
    } catch(error){
      if(error?.name!=="DraftLengthError" || globalEdit || utf8Size(part.text)<300)throw error;
      const smaller=editParts(part.text,Math.max(140,Math.floor(utf8Size(part.text)/2)));
      if(smaller.length<2)throw error;
      const result=[];
      for(const item of smaller)result.push(item.separator+await run(item.text,true));
      edited=result.join("");
      if(edited===part.text&&parts.length===1)throw error;
    }
    out.push(part.separator+edited);
  }
  const body=out.join("");
  if(parts.length>1 && body===email.body)throw Error("The model returned the same wording for the entire draft. Your original is still in the box.");
  return body+email.signature;
}
async function editBody(plan,preferences,sample,generate,onPhraseEdit,keepUnchangedSection=false) {
  const messages=rewriteMessages(plan,preferences,sample);
  const {roles,authors,concepts}=keepRoles(plan.text);
  const shorten=asksShorter(plan.instruction);
  const hardWordLimit=answerShape(plan.instruction,{writing:true}).wordLimit;
  const fitsLimit=text=>hardWordLimit===null || countWords(text)<=hardWordLimit;
  if(shorten){
    const target=hardWordLimit??Math.max(1,Math.floor(wordCount(plan.text)*.72));
    messages[0]={role:"system",content:"Condense the draft in the user's message. Return the revised draft alone in its original language. Cut repetition and courtesy padding. Combine sentences when they express the same request. The draft should use at most "+target+" words where possible. An explicit limit in the user's instruction takes precedence. Keep the message, the speaker and recipient, dates, times, quantities, conditions, quotations and citations. Keep any greeting brief. Do not add a name, signature, reason or commentary."+ (plan.personal?" Match the voice sample's tone.":"")};
  }
  let hint="";
  for (let attempt=0;attempt<2;attempt++) {
    const sections=attempt===1?citedSections(plan.text):null;
    let prompt=hint?[{role:"system",content:messages[0].content+" "+hint},messages[1]]:messages;
    if(sections){
      const assignment={request:plan.instruction,sections:sections.map(s=>s.text)};
      const guidance=editingPreferences(preferences);
      if(guidance)assignment.writingPreferences=guidance;
      if(plan.personal && sample)assignment.voiceSample=sample;
      prompt=[{role:"system",content:"Rewrite each section in clear, natural language. Keep its meaning, people, money, conditions and figures. A first editor copied the original. Give each section a genuinely new turn of phrase, with the same claim. Return one revised passage per section in its original position. Replace dense constructions with direct verbs. The editor will restore any original citations to each passage. Keep conditionals conditional. Never add a signature. "+(plan.personal?personalVoice:clarity)}, {role:"user",content:JSON.stringify(assignment)}];
    }
    const generated=await generate(prompt,sections?passageFormat(sections.length):null,plan.text);
    const finish=generated.finish,answer=sections?assembledEdit(sections,generated.answer):generated.answer;
    if (finish==="length") throw Object.assign(Error("This edit hit the local model’s length limit. Your draft is still in the box."),{name:"DraftLengthError"});
    const clean=restoreConceptPunctuation(plan.text,answer?.trim() || "",concepts);
    const wordList=new Set((clean || "").toLocaleLowerCase().match(/[\p{L}-]+/gu) || []);
    const missing=roles.filter(r=>!r.subject.toLocaleLowerCase().split(/\s+/).every(term=>wordList.has(term)));
    const uncredited=authors.filter(name=>!wordList.has(name.split(/\s+/).at(-1).toLocaleLowerCase()));
    const omitted=concepts.filter(term=>!(clean||"").toLocaleLowerCase().includes(term.toLocaleLowerCase()));
    const switched=changedPossessor(plan.text,clean,roles);
    const faithful=clean && !missing.length && !uncredited.length && !omitted.length && !switched && intact(plan.text,clean);
    if (faithful && !fitsLimit(clean)) {
      hint="The last version used "+countWords(clean)+" words. Rewrite from the original in no more than "+hardWordLimit+" words, keeping its facts and citations.";
      continue;
    }
    if (faithful) {
      if(shorten){
        if(shorterDraft(plan.text,clean))return clean;
        if(attempt===0){
          hint="The last version did not meet the shortening request. Consolidate the existing ideas into fewer words, preserve the named days and facts, and omit filler.";
          continue;
        }
        const local=phraseEdit(plan);
        if(local && fitsLimit(local) && shorterDraft(plan.text,local)){onPhraseEdit();return local;}
        throw Error("The model couldn’t shorten this draft while keeping its details. Your original is in the message box.");
      }
      const clarityEdit = !/\b(?:only (?:fix|correct)|proofread|punctuation|grammar|verbatim|if (?:needed|necessary))\b/iu.test(plan.instruction) &&
        /rewrite|reword|paraphrase|rephrase|revis|repetiti|redundan|awkward|more direct|friendlier|warmer|easier|clear|plain|simpl|understand|humani[sz]e|human|natural|less (?:AI|robotic)|like me/iu.test(plan.instruction);
      if (!clarityEdit || !barelyEdited(plan.text,clean)) return clean;
      if (attempt===1) { const local=phraseEdit(plan); if(local){onPhraseEdit();return local;} if(keepUnchangedSection && clean===plan.text)return plan.text; throw Error("The model returned essentially the same wording twice. You can edit the original or ask for a specific change."); }
      hint="Your last edit repeated the dense sentences. Write a fresh plain-language paragraph. Split longer sentences, make it clear who acts and why, and explain abstract phrases in ordinary words. Keep the subject of the main clause explicit.";
      continue;
    }
    const omittedLiterals=anchors(plan.text).filter(v=>!anchors(clean).includes(v));
    hint=["Revise from the original. Copy original quotations, citations, URLs and numbers literally. Preserve each quantity’s unit, payer, recipient, and the exact reason for the transaction. Never infer a person’s gender from a name. Keep uncertainties conditional. Do not add quotation marks.",
      omittedLiterals.length?"Restore these exact strings in their original claims: "+JSON.stringify([...new Set(omittedLiterals)])+".":"",
      editMeaningChange(plan.text,clean),
      ...missing.map(r=>"The main clause says “"+r.clause+"”. Name "+r.subject+" as its subject in the rewrite."),
      ...uncredited.map(name=>"Keep the original attribution to "+name+"."),
      ...omitted.map(term=>"Keep the named concept "+term+" and explain it plainly."),
      switched?"Recheck who gave or owed what to whom, and who held the right or item mentioned in the next sentence.":""].join(" ");
  }
  const local=phraseEdit(plan);
  if(local && fitsLimit(local) && (!shorten || shorterDraft(plan.text,local))){onPhraseEdit();return local;}
  if(hardWordLimit!==null)throw Error("The edit could not preserve the draft’s details within "+hardWordLimit+" words. Your original is still in the message box.");
  throw Error("The model could not keep all the original details in this edit. Your original draft is still in the box.");
}

export function installVoiceSample(api) {
  const box=document.getElementById("voice-sample");
  const save=document.getElementById("save-voice-sample");
  const status=document.getElementById("voice-sample-status");
  let original=null;
  const read=async signal=>(await api("/desk/studio/writing-profile",null,signal)).sample || "";
  document.getElementById("open-settings").addEventListener("click",async()=>{
    if (original!==null && box.value!==original && !(box.dataset.conflict && !box.value)) return;
    save.disabled=true;
    try { original=await read(); box.value=original; delete box.dataset.conflict; save.disabled=false; status.textContent=""; }
    catch (e) { status.textContent=e.message; }
  });
  save.addEventListener("click",async()=>{
    save.disabled=true;
    try {
      const result=await api("/desk/studio/settings",{sample:box.value,previousSample:original});
      original=result.sample; delete box.dataset.conflict; status.textContent=original?"Writing sample saved on this Mac.":"Writing sample removed.";
    } catch(e) {
      const latest=await read().catch(()=>null);
      if (latest!==null && latest!==original) {
        original=latest;
        status.textContent="The saved sample changed in another window. Your draft is here. Save again to use it, or clear the box and reopen Settings to load the saved sample.";
        box.dataset.conflict="true";
      } else status.textContent=e.message;
    }
    finally { save.disabled=false; }
  });
  return read;
}
