// Use the learner's words to decide which earlier material belongs in a new question.
const stop = new Set(("a an the is was were be been being am are do does did have has had can could would should will shall " +
  "you your yours my me i we our they them their his her its please who whom whose what which when where why how " +
  "and or for to of in on as at by from with about into than that those these this it so if tell give show " +
  "explain describe define answer question consider considered greatest best most more less many much one ones detail details further again yes yeah nope " +
  "someone something thing things any also just only using use according note notes passage source file files " +
  "write short sentence example compare comparing between versus both different difference people case study lecture chapter class course example document report article material pdf").split(/\s+/));

function terms(text) {
  const words = String(text || "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return new Set(words.filter(w => w.length > 1 && !stop.has(w)).map(w =>
    w.length > 4 ? w.replace(/ies$/, "y").replace(/(?<!s)s$/, "") : w));
}

function overlaps(keys, text) {
  const words = terms(text);
  for (const key of keys) if (words.has(key)) return true;
  return false;
}

function overlappingTerms(keys, words, required) {
  let count = 0;
  for (const key of keys) if (words.has(key) && ++count >= required) return true;
  return false;
}

const historyTopics = new WeakMap();
function historyTerms(turn) {
  const question = originalQuestion(turn), title = turn.visual?.title || "";
  const cached = historyTopics.get(turn);
  if (cached && cached.question === question && cached.title === title) return cached.keys;
  const keys = terms(question + " " + title);
  historyTopics.set(turn, {question,title,keys});
  return keys;
}

// A short trailing asterisk is a common spelling correction in chat.
export function shortCorrection(value) {
  const q = value.trim();
  return /^[\p{L}\p{M}][\p{L}\p{M}'’ -]{0,60}\*$/u.test(q) ||
    /^(?:(?:oh[, ]+)?no[, ]+)?(?:actually[, ]+(?:it(?:['’]s| is)|I meant|call (?:them|it|him|her)|the (?:date|time|exam|deadline))|(?:I mean|I meant|correction)[,: ]+)\b/iu.test(q);
}

// A direct opt-out applies to this turn, including automatic lookup. Ignore
// quoted dialogue when deciding whether the writer gave an instruction.
export function excludesSources(question) {
  let text = String(question || "").replace(/“([^”]*)”|"([^"\n]*)"/gu,(whole,a,b)=>/\.(?:pdf|docx?|txt|md|csv|ods|pptx|xlsx?)$/iu.test(a||b||"") ? (a||b) : " ").replace(/[’‘]/g,"'");
  // "Without the file Draft.pdf" excludes one file. A general opt-out such as
  // "without my notes" continues to cover all project files.
  text=text.replace(/\b(?:without(?: using)?|(?:do not|don't|never) (?:use|cite|consult)|ignore|exclude|skip|leave out)\s+(?:the|my|this|that|selected|uploaded)\s+(?:file|reading|document)\s+(?=[^,;?!\n]{1,85}\.(?:pdf|docx?|txt|md|csv|ods|pptx|xlsx?)\b)/giu,"omit named ");
  text=text.replace(/\b(?:do not|don't|never) (?:use|cite|consult) (?:(?:any|all)(?: of)? )?(?:my |the |these )?(?:notes|files|readings) (?:except(?: for)?|other than)\s+(?=[^,;?!\n]{1,85}\.(?:pdf|docx?|txt|md|csv|ods|pptx|xlsx?)\b)/giu,"use named ");
  return /\b(?:without\s+(?:(?:using|consulting|refer(?:ring)? to|citing|searching|looking (?:at|in|through)|relying on)\s+)?|(?:do not|don['’]?t|never)\s+(?:use|consult|refer to|cite|search|rely on|look (?:at|in|through))\s+|(?:ignore|exclude|skip|leave out)\s+)(?:(?:any|the|my|our|these|those|all|saved|attached|uploaded|selected|outside|external|project|course|class)\s+){0,4}(?:notes?|files?|sources?|excerpts?|readings?|documents?|slides?|references?|passages?)\b|\b(?:from (?:your )?general knowledge only|(?:use|using) (?:only )?(?:your )?general knowledge (?:alone|only))\b/i.test(text);
}

export function mentionsSources(q, docs) {
  if (excludesSources(q)) return false;
  if(/\b(?:which|what) (?:of (?:my|the) )?(?:local |uploaded |course )?(?:passage|reading|file|document)\b/iu.test(q))return true;
  if (/\b(?:my|our|your|attached|uploaded|selected|saved|provided|these|those|this|the|both|each|all)\s+(?:(?:course|class|lecture|source|two|saved|uploaded|selected)\s+){0,2}(?:notes?|sources?|readings?|passages?|files?|documents?|slides?|articles?|papers?|chapters?|spreadsheets?|worksheet|textbook|handout|report|rubric)\b|\b(?:file|source|reading|passage)\s*#?\s*\d+\b|\b(?:cite|summari[sz]e|review|compare)\s+(?:all\s+)?(?:sources|notes|files|readings)\b/i.test(q)) return true;
  const query = q.toLowerCase();
  return docs.some(d => {
    const name = d.name.toLowerCase();
    if (name && query.includes(name)) return true;
    if (!/\b(?:summari[sz]e|review|compare|contrast|critique|quote|extract|according to)\b/i.test(q)) return false;
    const stem = name.replace(/\.[\w]{1,8}$/, "").trim();
    const words = value => " " + value.replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
    return stem.length >= 4 && terms(stem).size > 0 && words(query).includes(words(stem));
  });
}

// A pasted translation or message already supplies its own material. Read the
// instruction before the delimiter so references mentioned inside the body do
// not send an unrelated assignment or email through the note search.
export function pastedTransform(question) {
  const match=/^([^:\n：]{4,230})[:\n：]\s*(\S[\s\S]*)$/u.exec(String(question).trim());
  if(!match)return false;
  const lead=match[1].replace(/^(?:(?:hey|ok(?:ay)?)[, ]+)?(?:(?:can|could|would) (?:you|u)\s+)?(?:please\s+)?/iu,"");
  if(!/^(?:translate\b|dịch\b|(?:draft|write|compose)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:(?:professional|short|concise|polite|brief|formal|friendly)\s+)*(?:e-?mail|message|reply)\b)/iu.test(lead))return false;
  return !/\b(?:files?|notes?|sources?|readings?|attached|uploaded|previous|earlier|last (?:reply|message|answer)|said above|fact[- ]?check|verify|look up|research|based on|according to)\b/iu.test(lead);
}

const indexedTopics = new WeakMap();
function topicWords(record, text) {
  const found = indexedTopics.get(record);
  if (found?.text === text) return found.keys;
  const keys = terms(text);
  indexedTopics.set(record, {text,keys});
  return keys;
}

export function noteMatcher(q) {
  const keys = terms(q);
  return (chunk, doc, similarity = null) => {
    if (!keys.size) return false;
    const words = topicWords(chunk, (chunk.anchor || "") + " " + chunk.text);
    const title = topicWords(doc, doc.name);
    let hits = 0;
    for (const key of keys) {
      if (title.has(key)) return true;
      if (words.has(key)) hits++;
    }
    if (hits >= 2 || (keys.size === 1 && hits === 1)) return true;
    // Automatic search requires stronger evidence when no topic word matches.
    return similarity !== null && similarity >= (hits ? 0.82 : 0.86);
  };
}

const newTopic = /\b(?:new (?:topic|subject)|switch (?:topics?|subjects?)|unrelated question)\b/i;
function dependsOnHistory(q) {
  if (newTopic.test(q)) return false;
  if (shortCorrection(q) || /^(?:(?:are |r )?(?:you|u) (?:sure|certain)|wdym|what do you mean|can you explain why|double[- ]check (?:this|that|it)|give me real numbers)[?!.]*$/iu.test(q.trim())) return true;
  // A second clause can refer to a subject introduced in the first clause.
  const opening = q.split(/\s+and\s+(?=(?:what|why|which|where|who|how|is|does|did)\b)|[?;]|,\s*(?=(?:is|does|was|could) (?:it|that)\b)/i)[0].trim();
  q = opening || q;
  // “What about inflation?” is commonly a new topic, while “What about it?”
  // and “How about another example?” are genuine continuations. Treat an
  // explicitly named subject as standalone so an old source cannot leak in.
  const about=/^(?:what|how) about\s+(.+?)[?!.]*$/iu.exec(q.trim());
  if(about){
    const subject=about[1].trim();
    const refersBack=/^(?:it|him|her|them|this|that|these|those|one|ones|another|more|same|the (?:same|other|first|second) one|his|her|its|their)\b/iu.test(subject);
    const requestsChange=/^(?:add|adding|change|changing|remove|removing|rewrite|rewriting|rephrase|rephrasing|summari[sz]e|summari[sz]ing|explain|explaining|draw|drawing|graph|graphing)\b/iu.test(subject);
    if(!refersBack && !requestsChange && terms(subject).size)return false;
  }
  if (/^(?:more|another|go on|same as before|which one|the (?:first|second|other) one|tại sao vậy|giải thích lại|ví dụ khác)\b/iu.test(q)) return true;
  // A possessive can refer to the named subject of this very question.
  // Keep genuine references such as "Did he use his left foot?" in context.
  if (/\b(?:his|her|its|their)\b/i.test(q) &&
      !/\b(?:previous|earlier|above|again|you mentioned|he|she|they|him|them|that one)\b/i.test(q)) {
    const lead = q.replace(/^(?:(?:please|just)\s+)?(?:(?:why|how|when|where)\s+)?(?:is|was|were|are|do|does|did|can|could|will|would|should|has|have)\s+/i, "");
    if (lead !== q && /^(?:\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*|(?:the|a|an)\s+[\p{L}'’-]+)\s+/u.test(lead) && !/^(?:he|she|they|it|this|that|you|we|I)\b/i.test(lead)) return false;
  }
  return /^(?:and|but|so what about|what about|how about|instead|then|also|now (?:add|change|remove)|add|change|remove|again|continue|go on|why\s*[?!.]*$)\b/i.test(q.trim()) ||
    /\b(?:it|its|he|him|his|she|her|they|them|their|that one|this one|that answer|earlier|before|previous|again|you (?:said|mentioned|wrote)|we discussed|the above|the other|(?:that|this|those|these) (?:number|example|passage|graph|point|step|answer)s?)\b/i.test(q) ||
    /^(?:repeat|rephrase|rewrite|expand|simplify|shorter|longer|why so|how so|who else|what else|why is that|why is this)\b/i.test(q.trim());
}

const questionStart = /^(?:(?:please|just|now)\s+)*(?:who|what|where|when|which|why|how|can|could|is|are|do|does|did|tell|show|explain|define|describe|draw|illustrate|compare|list|give|write|summari[sz]e|translate|calculate|solve|name)\b/i;

function topicQuestion(text) {
  const prompt = text.trim();
  const rest = prompt.replace(/^(?:(?:and|but|also|so|now|then|ok(?:ay)?|wait|by the way)[,\s]+)+/i, "");
  return questionStart.test(rest) ? rest : prompt;
}

function standalone(q) {
  if (typeof q !== "string" || !q.trim()) return false;
  q = topicQuestion(q);
  const topic = terms(q);
  if (!topic.size || dependsOnHistory(q)) return false;
  return questionStart.test(q) ||
    newTopic.test(q) || /[?？]\s*$/u.test(q) || topic.size >= 2;
}

function limitedToSources(turn) {
  if (turn.refs?.length || mentionsSources(originalQuestion(turn), [])) return true;
  // Older chats sometimes saved a source refusal without linking a passage.
  return /\b(?:(?:the|these|those|provided|supplied|available|selected|your)\s+(?:(?:provided|supplied|selected|available)\s+)?(?:excerpts?|passages?)|(?:excerpts?|passages?)\s+you (?:gave|provided|shared))\b/i.test(turn.answer || "");
}

export function relevantHistory(history, q, followup = null, generalAnswer = false) {
  const done = history.filter(t => t.complete);
  if (!done.length || !q) return done;
  const last = done.at(-1);
  if (newTopic.test(q)) return [];
  let subject = q, earlier = done, tail = [];
  const request = q.replace(/\bagain\b/ig,"").trim();
  if (followup || !standalone(request)) {
    let index = followup?.anchor ? done.indexOf(followup.anchor) : done.length - 1;
    if (index < 0) index = done.length - 1;
    while (index > 0 && !standalone(originalQuestion(done[index]))) index--;
    subject = originalQuestion(done[index]);
    earlier = done.slice(0,index);
    tail = done.slice(index);
  }
  const keys = terms(topicQuestion(subject));
  // A standalone question that happens to share one broad word with an older
  // turn is normally a new request, not a continuation. This is especially
  // important for prompts such as an old soccer example followed by a direct
  // question about a soccer player. Keep one-word subjects, but require two
  // matching topic words when the current question names more than one.
  const required = Math.min(2, keys.size);
  const related = required ? earlier.filter(t => overlappingTerms(keys, historyTerms(t), required) &&
    !(generalAnswer && !tail.length && limitedToSources(t))) : [];
  // A user may refer to a name introduced in the last answer for the first time.
  if (!tail.length && earlier.at(-1) === last && !related.includes(last) && !last.refs?.length && !(generalAnswer && limitedToSources(last)) && !/\b(?:excerpts?|passages?)\b/i.test(last.answer)) {
    const proper = new Set();
    for (const match of (String(q)+" "+String(last.answer)).matchAll(/\b\p{Lu}[\p{L}'’-]{3,}\b/gu))
      for (const key of terms(match[0])) proper.add(key);
    const names = [...keys].filter(k => k.length >= 4 && proper.has(k));
    if (overlaps(names,last.answer)) related.push(last);
  }
  return [...related, ...tail];
}

export function originalQuestion(turn) {
  if (typeof turn.question === "string") return turn.question;
  const old = Array.isArray(turn.content) ? turn.content.find(p => p.type === "text")?.text : turn.content;
  if (typeof old !== "string") return "";
  const prefix = /^(?:Use the excerpts below|Answer the question and explain the reasoning|Answer the user's question directly\. These related notes)/;
  if (!prefix.test(old)) return old;
  const boundary = old.lastIndexOf("\n\nQuestion: ");
  return boundary < 0 ? "" : old.slice(boundary + 12);
}

export function originalContent(turn) {
  const question = originalQuestion(turn);
  if (!Array.isArray(turn.content)) return question;
  return [{type:"text",text:question}, ...turn.content.filter(p => p.type === "image_url")];
}

// A bare request for citations can use the public shelf when this project has
// no selected readings. A named or explicitly personal source keeps its scope.
export function generalSourceRequest(q) {
  if(typeof q!=="string" || /\b(?:my|our|these|those|uploaded|attached|selected|provided|assigned|course|class|lecture|previous|above|earlier)\s+(?:(?:two|three|course|class|lecture|project|local|saved|provided|uploaded)\s+){0,2}(?:files?|readings?|notes?|sources?|documents?|papers?|articles?|passages?|excerpts?|handouts?|textbooks?)\b|\b(?:my|our) (?:professor|instructor)|\b(?:source|file|reading|passage)\s*#?\s*\d|\.(?:pdf|docx?|txt|pptx?)\b/iu.test(q)) return false;
  return /\b(?:use|using|cite|citing|include|give|provide|show|link|consult|with|based on|according to)\s+(?:(?:the|a|an|your|some|relevant|reliable|public|original|official|primary|authoritative|credible|supporting|available|saved|published|checked)\s+){0,4}(?:sources?|references?|citations?|evidence)\b|\b(?:source|citation)[- ]backed\b/iu.test(q);
}
