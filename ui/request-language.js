// Keep the words shown in chat intact. Only the intent and drawing parsers use this copy.
const courtesy = /^(?:(?:hey|hi|please|kindly|now|okay|ok|actually|also|then)[\s,]+|(?:can|could|would|will) (?:you|u)\s+|help me (?:to )?|(?:i(?:'d|’d| would) (?:like|love)|i (?:want|need)) (?:you to |to )?)+/i;
export const withoutCourtesy = raw => String(raw||"").trim().replace(courtesy,"");
const illustration = /^(?:(?:draw|sketch|paint|make|show|create|generate|give|render|build|produce|design)\s+(?:(?:me|us)\s+)?)?(?:(?:a|an|the|some)\s+)?(?:(?:simple|quick|little|cartoon|line[- ]art|colou?r|detailed|realistic|photo[- ]?realistic|lifelike|watercolou?r|oil|pencil|charcoal|3d|studio|black and white)\s+)*(?:image|picture|pic|drawing|illustration|sketch|portrait|cartoon|painting|photo(?:graph)?|rendering)\s+(?:of|showing|depicting)\s+(.+)$/is;
const drawVerb = /^(?:draw|redraw|sketch|illustrate|paint|depict|doodle|visuali[sz]e|plot|graph)\b/i;
export function pictureCommand(raw) {
  const text = withoutCourtesy(raw);
  const subject = illustration.exec(text);
  if (subject) return "Draw " + subject[1].replace(/[, ]+please[.!?]*$/i, "");
  return drawVerb.test(text) ? text : raw;
}

const writingForm = /\b(?:e-?mails?|letters?|messages?|notes?|posts?|blurbs?|replies|reply|memos?|paragraphs?|essays?|introductions?|intros?|openings?|conclusions?|outlines?|bullet points?|summar(?:y|ies)|sentences?|stories|story|poems?|captions?|thes(?:is|es)|cover letters?|prompts?|speeches|speech|scripts?|dialogue|arguments?|headlines?|drafts?|wording|prose|writing)\b/i;
const visualDeliverable = /^(?:(?:me|us|out|up|a|an|the|this|that|some|short|simple|detailed)\s+)*(?:pictures?|images?|illustrations?|drawings?|cartoons?|comics?|storyboards?|visuals?|diagrams?|graphs?|charts?|maps?)\b/i;
export function writingRequest(raw) {
  const text = withoutCourtesy(raw);
  if(/^(?:(?:an?|some|one|two|three|five|\d+)\s+)?(?:(?:short|brief|formal|informal|professional|polite|rough|quick|detailed)\s+)*(?:e-?mail|outline|summary|poem|haiku|paragraphs?|essay|memo|cover letter|draft|thesis statement|bullet points?)\b(?:\s+(?:to|for|about|on|of|explaining|asking|in|from|arguing|based)|[.!?:]|$)/i.test(text))return true;
  if (/^(?:brainstorm|proofread|summari[sz]e|translate|paraphrase|rephrase|rewrite|reword|critique)\b/i.test(text)) return true;
  if (/^(?:give (?:me )?feedback|review|comment|suggest (?:edits|improvements))\b/i.test(text))
    return /\b(?:draft|intro(?:duction)?|essay|paragraph|writing|argument|wording|text|email|paper|letter|tone)\b/i.test(text);
  if (/^(?:turn|convert|put|condense|expand|develop|organize|organise)\b/i.test(text)) {
    for(const match of text.matchAll(/\b(?:into|as|in|to)\s+/gi)){
      const medium=text.slice(match.index+match[0].length).split(/\b(?:of|about|for|with|from|that|using|to|in)\b|[.,!?:\n]/i,1)[0].trim();
      if(medium.split(/\s+/).length<=7 && !visualDeliverable.test(medium) && (writingForm.test(medium)||/\b(?:bullets?|words?)\b/i.test(medium)))return true;
    }
    return false;
  }
  const command = /^(write|draft|compose|respond|reply|outline|create|make|give|generate|suggest)\b[\s,:-]*/i.exec(text);
  if (!command) {
    return /^(?:draw|sketch) (?:up |out )?(?:a |an |the )?(?:conclusions?|comparisons?|parallels?|inferences?|outline of (?:my|the) (?:essay|paper|argument))\b/i.test(text);
  }
  const object = text.slice(command[0].length);
  if (visualDeliverable.test(object)) return false;
  if (/^give$/i.test(command[1]) && /\b(?:latest|newest|recent|from|BBC|NPR|UN News|today['’]s|yesterday['’]s|this week['’]s)\b/i.test(object) &&
      /\b(?:headlines?|news|notices?|press releases?|bulletins?)\b/i.test(object) &&
      !/\b(?:original|fictional|alternate|alternative|suggested|creative|make up|made[- ]up|draft|rewrite|summary|summaries|roundup|analysis|memo|outline|caption|my own|suggestions?|for (?:my|our|an?) (?:essay|article|blog|newsletter|post|paper|story)|in (?:my|the) style)\b/i.test(object)) return false;
  if (/^(?:write|draft|compose|respond|reply|outline)$/i.test(command[1])) return true;
  return writingForm.test(object.split(/[.!?:\n]/,1)[0].slice(0,100)) &&
    !/^(?:it|them|the (?:image|drawing|scene))\s+(?:show|include|look|say)/i.test(object);
}

// In Moon's automatic setting, a conversational question can still get a text reply.
export function asksForProse(raw){
  const q=withoutCourtesy(raw);
  if(/\b(?:visually|visuali[sz]e|with (?:a |an )?(?:drawing|example graph|picture|diagram|chart)|as (?:a |an )?(?:drawing|picture|diagram|chart)|what .*look(?:s)? like)\b/i.test(q))return false;
  return /^(?:who|what|when|where|why|how|explain|define|tell me (?:why|how|what|about)|is there|are there|does|did)\b/i.test(q);
}

export function draftingEmail(raw) {
  const q=withoutCourtesy(raw);
  return (/^(?:(?:a|an) )?(?:(?:short|brief|formal|professional|polite|rough) )*(?:e-?mail|reply) (?:asking|to|for)\b/i.test(q) || /^(?:write|draft|compose|create|make|generate|give)\b[^.!?:\n]{0,50}?\b(?:e-?mail|reply (?:to|for))\b/i.test(q)) &&
    !/^(?:write|draft|compose|create|make|generate|give)\b[^.!?:\n]{0,40}\b(?:outline|essay|paragraph|poem|story|report|explanation|guide|script|program)\b[^.!?:\n]{0,24}\b(?:of|for|about|on|that)\b/i.test(q);
}

export function onlySuppliedFacts(instruction) {
  return /\b(?:only|solely) (?:use |using |rely on |include )?(?:(?:on|the|these|my|provided|supplied|following|pasted|bullet) )*(?:details|facts|notes|points|information|material)\b|\bstick to (?:the |these |my )?(?:supplied |pasted )?(?:facts|notes|details|points)\b/i.test(instruction);
}

// When the notes already contain complete sentences, a request to use only those
// facts and put them in paragraphs needs no inferred dates, audience or purpose.
export function paragraphsFromNotes(question) {
  const lines=String(question||"").trim().split(/\r?\n/);
  const marker=/^\s*(?:[-*•]|\d+[.)])\s+(.+?)\s*$/u;
  const first=lines.findIndex(line=>marker.test(line));
  if(first<1)return "";
  const request=lines.slice(0,first).join(" ").trim();
  if(!onlySuppliedFacts(request) || !writingRequest(request) ||
     !/\b(?:paragraphs?|memo|first draft|prose)\b/i.test(request))return "";
  // Defer creative, mixed-source and multi-part assignments to the writing model.
  if(/\b(?:translat\w*|in (?:my|a different|another) (?:voice|style|language)|(?:in|into) (?:Spanish|Vietnamese|French|German|English)|essay|email|letter|counterargument|recommendations?|analy[sz]\w*|persua\w*|critique|word limit|\d+ words|my sources|uploaded|attached|file|slides|readings|citations?|title it|include a heading|use headings)\b/i.test(request))return "";
  const notes=lines.slice(first).filter(line=>line.trim()).map(line=>marker.exec(line)?.[1]);
  if(notes.length<2 || notes.length>24 || notes.some(note=>!note || !/^\p{Lu}/u.test(note) || !/[.!?][”’"')]*$/u.test(note)))return "";
  const amount=/\b(a single|a|one|two|three|four|five|\d+)[ -]paragraphs?\b/i.exec(request)?.[1].toLowerCase();
  const named={"a single":1,a:1,one:1,two:2,three:3,four:4,five:5};
  const count=amount?(named[amount]||Number(amount)):Math.min(2,notes.length);
  if(!Number.isSafeInteger(count)||count<1||count>notes.length)return "";
  const paragraphs=[];
  for(let i=0;i<count;i++){
    const from=Math.ceil(i*notes.length/count),to=Math.ceil((i+1)*notes.length/count);
    paragraphs.push(notes.slice(from,to).join(" "));
  }
  return paragraphs.join("\n\n");
}

export {deliberate as needsDeliberation} from "./response-style.js";
