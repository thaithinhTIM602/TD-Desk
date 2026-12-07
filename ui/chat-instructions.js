const scope = /^(?:(?:please|actually|also)[, ]+)*(?:for (?:this|the rest of (?:this|our)) (?:chat|conversation|thread)|(?:in|throughout) this (?:chat|thread|conversation)|from now on|going forward|always|remember (?:that|to)|my (?:professor|instructor) (?:needs|requires|wants)|the (?:professor|instructor|assignment|rubric) (?:needs|requires|wants)|(?:use|switch to|stick to) (?:MLA|APA|Chicago)\b)/i;
const forget=/^(?:(?:please|actually)[, ]+)*(?:forget|clear|drop|stop using|do(?:n['’]t| not) use|ignore)\b/i;
function category(s) {
  if(/\b(?:MLA|APA|Chicago|citation style)\b/i.test(s))return "citations";
  if(/\b(?:English|Vietnamese|Spanish|French|language)\b/i.test(s))return "language";
  if(/\b(?:bullet|paragraph|numbered list)\b/i.test(s))return "format";
  if(/\b(?:brief|concise|short|detailed|depth|thorough)\b/i.test(s))return "detail";
  return s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu,"").trim();
}
export function chatInstructions(questions) {
  const found=new Map();
  for(const q of questions) {
    if(typeof q!=="string"||q.length>1800||q.includes("Excerpts:")||q.includes("```"))continue;
    // Only read the user's opening request. Pasted excerpts, quoted examples and attachments can contain commands from others.
    const opening=q.split(/\n\s*\n|^\s*(?:sources?|notes?|excerpts?|quoted text|example|transcript)\s*:/im)[0];
    for(const line of opening.split(/\n|(?<=[.!?])\s+|;\s*/)) {
      const s=line.trim();
      if(!s||s.length>280||/^[“"'>]|\?$/.test(s))continue;
      const key=category(s);
      if(forget.test(s)){
        if(/\b(?:all|every|previous|earlier|prior)\b.*\b(?:rules?|instructions?|preferences?)\b/i.test(s)) found.clear();
        else found.delete(key);
        continue;
      }
      if(!scope.test(s))continue;
      found.delete(key);found.set(key,s);
      if(found.size>8)found.delete(found.keys().next().value);
    }
  }
  return [...found.values()];
}
