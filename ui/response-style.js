import {editMeaningChange} from "./edit-meaning.js";
const quantities={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
const nwords="(?:[1-9]\\d?|one|two|three|four|five|six|seven|eight|nine|ten)";
const bulletCount=new RegExp("\\b("+nwords+")[ -](?:bullet(?:ed)?(?: points?)?|bullets|key points)\\b","i");
const sentenceCount=new RegExp("\\b("+nwords+")(?:(?:\\s*(?:to|[-–])\\s*)("+nwords+"))?[ -](?:(?:short|brief|concise|clear|complete|simple|plain|full|polished)[ -]){0,2}sentences?\\b","i");
const amount=value=>quantities[value.toLowerCase()]||Number(value);
const extended=/\b(?:in depth|in detail|full (?:derivation|explanation|analysis)|step[- ]by[- ]step (?:lesson|tutorial)|comprehensive|detailed (?:walkthrough|explanation|essay)|walk me through|long[- ]form)\b/i;
const concise=/\b(?:tl\s*;?\s*dr|bottom line|give me the gist|in a nutshell|keep (?:it|this|the answer) (?:short|brief|concise)|briefly|quick (?:answer|summary)|short version|to the point|be concise)\b/i;
const onlyAnswer=/\b(?:just (?:give me )?the (?:answer|result|number)|answer only|number only|without (?:an? )?(?:explanation|working)|no (?:explanation|preamble))\b/i;
const smallNumbers = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tensNumbers = ["twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];
const wordNumber="(?:[1-9]\\d{0,2},\\d{3}|[1-9]\\d{0,3}|(?:"+tensNumbers.join("|")+")(?:[ -](?:"+smallNumbers.slice(0,9).join("|")+"))?|"+smallNumbers.join("|")+")";
const prefixLimit = new RegExp("\\b(at most|at maximum|no more than|not more than|no longer than|up to|under|below|fewer than|less than|within|(?:do not|don't|don’t|never) exceed|limit (?:it |this |the (?:reply|answer|draft) )?to|max(?:imum)?(?: of)?|exactly)\\s+("+wordNumber+")[- ]words?\\b","giu");
const trailingLimit = new RegExp("\\b("+wordNumber+")[- ]words? (?:(?:absolute |hard )?(?:limit|cap|maximum)|max\\b|or (?:less|fewer|under)|at most)\\b","giu");
const rangeLimit = new RegExp("\\b(?:between\\s+)?("+wordNumber+")\\s*(?:[-–]|to|and)\\s*("+wordNumber+")[- ]words?\\b","giu");
function wordNumberValue(text) {
 if(/^\d/u.test(text))return Number(text.replaceAll(",",""));
 const [first,second]=text.toLowerCase().split(/[ -]/u);
 const tens=tensNumbers.indexOf(first);
 return tens<0?smallNumbers.indexOf(first)+1:(tens+2)*10+(second?smallNumbers.indexOf(second)+1:0);
}
function appliesToReply(head,match) {
 const before=head.slice(0,match.index),after=head.slice(match.index+match[0].length);
 if(/^(?:\s+|,\s*)(?:per|each|apiece|for each|for every|in each|on each)\b/iu.test(after))return false;
 return !/\b(?:do not|don't|don’t|never)\s+(?:cap(?: (?:it|this))?(?: at)?|keep(?: (?:it|this))?|use|write|stay|make(?: (?:it|this))?|limit(?: (?:it|this))?(?: to)?)?\s*$/iu.test(before);
}
function wordBudget(head) {
 const constraints=[];
 for(const match of head.matchAll(prefixLimit)){
  if(!appliesToReply(head,match))continue;
  const n=wordNumberValue(match[2]);
  const exact=match[1].toLowerCase()==="exactly";
  const exclusive=/^(?:under|below|fewer than|less than)$/iu.test(match[1]);
  constraints.push({lower:exact?n:0,upper:n-(exclusive?1:0)});
 }
 for(const match of head.matchAll(trailingLimit)){
  if(appliesToReply(head,match))constraints.push({lower:0,upper:wordNumberValue(match[1])});
 }
 for(const match of head.matchAll(rangeLimit)){
  if(!appliesToReply(head,match)||/\band\b/iu.test(match[0])&&!/^between\b/iu.test(match[0]))continue;
  const lower=wordNumberValue(match[1]),upper=wordNumberValue(match[2]);
  if(lower<=upper)constraints.push({lower,upper});
 }
 if(!constraints.length)return null;
 const lower=Math.max(...constraints.map(r=>r.lower)),upper=Math.min(...constraints.map(r=>r.upper));
 if(upper<1||lower>upper)return null;
 return {lower,upper};
}
export function requestInstruction(question){
  const prose=String(question||"").split(/\n\s*(?:\n|[-*•] |\d+[.)] |\x60{3}|>|(?:notes?|draft|passage|excerpt|source)\s*:)/i,1)[0];
  // A short directive may precede a colon. In writing tasks the quoted/pasted draft is data.
  return prose.replace(/“[^”]*”|"[^"\n]*"|\x60[^\x60\n]*\x60/g,"").replace(/\b(?:draft|paragraph|passage|notes?|rewrite this|translate this|edit this)\s*[:：][\s\S]*/i,"").trim();
}
export function answerShape(question,{writing=false,thinking=false,evidence=false}={}){
  const head=requestInstruction(question);
  const bullet=bulletCount.exec(head),sentence=sentenceCount.exec(head),wordCap=wordBudget(head);
  const detail=extended.test(head);
  const brief=concise.test(head) && !/\b(?:don['’]t|do not|never) (?:keep (?:it|this) short|be concise|give (?:me )?(?:just )?the gist)\b/i.test(head);
  const only=onlyAnswer.test(head)&&! /\b(?:don't|do not) (?:give (?:me )?)?just\b/i.test(head);
  const oneReason=/\b(?:one (?:reason|example) is enough|give (?:just |only )?one reason|only one reason|one short reason)\b/i.test(head);
  const multi=/\b(?:list (?:all|every)|overview|breakdown|weigh|advantages and disadvantages|pros and cons|several examples|research|critique|essay|report|outline|counterargument|each (?:country|market|case)|all the steps)\b/i.test(head);
  const shortQuestion=!writing && !detail && !multi && head.length<260 && (head.match(/\?/g)||[]).length<=1;
  const normal=writing||detail||thinking?1600:shortQuestion?(evidence?480:360):evidence?1200:1000;
  const guides=[];
  let limit=normal,wordLimit=null;
  if(wordCap){
    wordLimit=wordCap.upper;
    const extent=wordCap.lower===wordLimit?"exactly "+wordLimit:wordCap.lower?wordCap.lower+" to "+wordLimit:"at most "+wordLimit;
    guides.push("Use "+extent+" words. Preserve any essential qualification.");
    limit=Math.min(3000,Math.max(112,Math.ceil(wordLimit*2.5)+64));
  }
  if(bullet && amount(bullet[1])<=20){
    guides.push("Use exactly "+amount(bullet[1])+" bullet points, beginning with the first bullet. Omit an introduction and closing recap unless requested.");
    if(!wordCap&&!detail)limit=Math.min(limit,Math.max(220,110*amount(bullet[1])));
  }
  if(sentence && !/\b(?:each|per|then|followed by)\b/i.test(head.slice(sentence.index)) && !/\b(?:don't|do not|never) (?:limit|use|write)\b/i.test(head)){
    const lo=amount(sentence[1]),hi=sentence[2]?amount(sentence[2]):lo;
    if(hi>=lo && hi<=20){
      guides.push(lo===hi?"Use "+lo+" sentence"+(lo===1?"":"s")+".":"Use "+lo+" to "+hi+" sentences.");
      if(!wordCap&&!detail)limit=Math.min(limit,Math.max(192,hi*100));
    }
  }
  if(only){guides.push("Give the requested result directly, including any needed unit or source. Skip introductory and closing remarks.");if(!detail&&!bullet&&!wordCap&&!sentence)limit=Math.min(limit,240);}
  else if(brief && !detail){guides.push("Give the gist in one short paragraph of one or two complete sentences. Start directly with the answer. Put any essential qualification in that paragraph. Omit headings and an extra example unless the user asks for them.");limit=Math.min(limit,bullet||wordCap||sentence?limit:240);}
  if(oneReason&&!detail&&!bullet) {
    guides.push("Answer directly and give the one reason or example requested. Keep any essential qualification and citation in the same short paragraph.");
    if(!wordCap&&!sentence)limit=Math.min(limit,220);
  }
  if(detail){guides.push("Provide the full explanation requested. Keep the steps concrete.");}
  else if(!guides.length && !writing){guides.push("Lead with the answer. For a simple question, a few sentences are enough. Add detail only when it changes the answer.");}
  if(thinking)limit=Math.max(limit,640); // Hidden reasoning and visible words share the engine's token allowance.
  const singleParagraph=(brief||oneReason)&&!detail&&!writing&&!thinking&&!evidence&&!only&&!bullet&&!sentence&&!wordCap &&
    !/\b(?:and|then|also|compare|example|steps|list|code|table|chart|calculat\w*|risks?|exception|caveat|source|quote|news|today|latest)\b|[\n:\x60]/i.test(head);
  if(singleParagraph)guides.push("One or two sentences, about 35 to 55 words total. Include the main mechanism if it fits.");
  return {guide:guides.join(" "),limit,wordLimit,singleParagraph,compact:only||brief||oneReason||!!wordCap||!!bullet||!!sentence};
}
export function finishShortAnswer(text,question){
  // A generated trivia question after a finished factual answer often introduces
  // an unrequested, unsupported detail. Preserve quizzes and explicit requests.
  if(!/\b(?:quiz|trivia|fun fact|did you know|follow[- ]?up question|ask me|interesting fact|questions? for|interview|icebreaker)\b/iu.test(question) && !/\x60{3}/u.test(text)){
    const extra=/\n[ \t]*\n(?:(?:\*\*)?(?:Did you know(?: that)?\b[^\n]{2,460}\?|Fun fact\s*[:：][^\n]{2,460})(?:\*\*)?)\s*$/iu.exec(text);
    if(extra&&text.slice(0,extra.index).trim())text=text.slice(0,extra.index).trimEnd();
  }
  if(!answerShape(question).compact || /\x60{3}/.test(text))return text;
  const parts=text.split(/\n[ \t]*\n/);
  if(parts.length>1 && /^(?:(?:would you like me to|let me know if you(?:'d|’d| would) like|if you(?:'d|’d| would) like,? i can)\b)[^\n]{0,220}[.?!]$/i.test(parts.at(-1).trim()))parts.pop();
  return parts.join("\n\n").trimEnd();
}
const complex=/\b(?:trade[- ]?offs?|strongest (?:counterargument|objection)|weigh (?:the |both )?(?:options|risks|costs)|under what conditions|what would have to be true|stress[- ]test|evaluate (?:whether|the evidence)|what (?:changes|would (?:change|happen)) if|counterfactual|reconcile (?:these |the |two |conflicting )*(?:figures|estimates|claims|forecasts|numbers)|which assumption (?:matters|drives)|rank .{1,80}(?:criteria|constraints)|diagnose (?:why|the discrepancy)|does (?:the|this) conclusion (?:still )?follow|sensitivity analysis|opportunity cost of choosing|compare .{1,90}(?:versus|with|and) .{0,90}(?:risks?|costs?|benefits?))\b/i;
export function deliberate(question,writing,definition){
  const head=requestInstruction(question);
  if(/\b(?:don['’]t overthink|no deep reasoning|skip (?:the )?deep thinking|answer without (?:deep )?thinking)\b/i.test(head))return false;
  if(/\b(?:think (?:carefully|it through|through (?:the|this)|step by step)|reason (?:through|step by step)|check (?:your|the) assumptions|(?:double[- ]?)?check (?:my|these|the) (?:steps|work|calculations)|multi[- ]step (?:math|calculation)|compare and contrast|double[- ]check (?:the|my|your) (?:logic|math)|show (?:your|the) (?:work|reasoning))\b/i.test(head))return true;
  if(definition)return false;
  const task=writing?head.split(/[:：\n]/,1)[0]:head;
  const evidenceReasoning=/\b(?:what (?:evidence|observation|comparison) would (?:establish|distinguish|identify|show)|is .{1,65} enough to (?:infer|establish|conclude|rule out)|given .{1,70} can (?:I|we) (?:identify|infer|conclude)|does (?:that|this) (?:by itself |alone )?prove .{1,82}(?:caused|responsible)|what (?:other )?explanation could account for)\b/i.test(task);
  return complex.test(task) || !writing && evidenceReasoning || !writing && /\b(?:calculate|compound(?:ed)?|bond|yield|derivative|differentiate|discount rate|present value|purchasing power|real wage|inflation|elasticity|exchange rate|probability|calculus)\b/i.test(task);
}
const transitionTopic="(?:a |an |the )?(?:paragraph|section|discussion|example|point|passage|argument) (?:about|on|of|that|explaining|describing|showing|introducing) ";
const topicTransition=new RegExp("\\b(?:transition|bridge|link(?:ing)? sentence)\\b.{0,45}?(?:(?:from|linking|connecting) "+transitionTopic+".+? (?:to|with|and) "+transitionTopic+"|between "+transitionTopic+".+? and "+transitionTopic+")","i");
// These prompts supply both ends of a transition or ask about a general writing habit.
function standaloneProse(q){
  if(typeof q!=="string" || q.length>550 || /[\n:]/.test(q))return false;
  if(!/^(?:(?:please|can you|could you|help me)\s+)*(?:draft|write|compose)\b/i.test(q))return false;
  if(/\b(?:according to|based on|drawing on|as of|cite|citing|verify|fact[- ]check|references?|sources?|citations?|quot(?:e|es|ing|ations?)|data|statistics?|figures|evidence from|readings? by|provided|attached|selected|uploaded|earlier|above|following|previous|these|those|my|our|their papers?|today|recent\w*|currently|latest|yesterday|last (?:week|year|month|quarter)|this (?:week|year|month|quarter)|reported|studies show|(?:the|both) (?:two )?(?:readings?|authors?|studies|documents?|papers?)\b)|\b(?:19|20)\d{2}\b|[“”"]/i.test(q))return false;
  if(topicTransition.test(q))return true;
  // An author, title or publication specified for comparison calls for evidence.
  if(/\b(?:by|according to|in the work of|in)\s+(?:[A-Z][\p{L}’'-]+(?:\s+(?:and|&|[A-Z][\p{L}’'-]+))*)\b/u.test(q) || /\b\p{Lu}[\p{L}-]+['’]s (?:argument|reading|paper|account|claim)\b/u.test(q))return false;
  return /\b(?:sentences?|paragraph|explanation)\b.{0,25}\b(?:about|explaining|on) (?:why|how) (?:a|an|any|students?|readers?|writers?)\b/i.test(q) &&
    /\b(?:student|reader|writer)s?\b/i.test(q) && /\b(?:compar(?:e|es|ing)|organiz\w*|revis\w*|edit\w*|summari[sz]\w*|outline\w*)\b/i.test(q) &&
    /\b(?:arguments?|readings?|paragraphs?|drafts?|ideas?|sentences?|structure|claims?)\b/i.test(q);
}

// Asking someone for information supplies the email's purpose. The answer to
// the question belongs to the recipient, and is unnecessary for drafting it.
export function separateInquiry(q){
 if(typeof q!=="string"||q.length>650||q.includes("\n"))return false;
 const match=/^(?:(?:please|can you|could you|help me)\s+)*(?:write|draft|compose|create)\b[^.!?:\n]{0,75}\b(?:e-?mail|message|letter)\b[^.!?:\n]{0,105}?\b(?:asking|to ask|to confirm|inquiring)\b[^.!?:\n]{0,65}?\b(?:if|whether|when|where|how|what|which)\b/iu.exec(q);
 if(!match)return false;
 if(/\b(?:according to|based on|draw(?:ing)? on|after (?:reviewing|reading|checking)|in the attached|using (?:my|our|the|these) (?:attached |saved |course )?(?:notes|sources?|syllabus|papers?|readings?|news|data|report|rubric)|cite the|include a quotation|referenc(?:e|ing) (?:my|our|the)|support (?:it|the email) with|as we discussed|as (?:in|above)|in reply to|in response to)\b/iu.test(q))return false;
 if(/(?:[.!?]\s+|\band (?:also )?)(?:please )?(?:cite|verify|find|look up|research|source|add (?:a |the )?citations?|include (?:the|a|an|some) (?:latest|current|direct quote|citations?|statistics?|sources?)|summari[sz]e)\b/iu.test(q))return false;
 return true;
}
function courseInquiry(question) {
 if(typeof question!=="string"||question.length>345||!separateInquiry(question))return null;
 const q=question.trim().replace(/[.!?]+$/gu,"")
  .replace(/(?:[.,;!?]\s*|\s+)(?:(?:please )?keep it (?:short|simple|brief|concise)(?: and )?)?(?:(?:please )?(?:leave (?:off|out)|omit) (?:my |the |a )?signature|(?:with)?out (?:my |the |a )?signature|no signature)$/iu,"")
  .replace(/[.,;!?]\s*(?:please )?keep it (?:short|simple|brief|concise)$/iu,"").trim();
 const lead=/^(?:(?:please|can you|could you|help me)\s+)*(?:draft|write|compose)\s+(?:me\s+)?(?:an?\s+)?((?:(?:brief|short|polite|simple|professional|formal|one[- ]sentence|two[- ]sentence|1[- ]sentence|2[- ]sentence)\s+)*)e-?mail\s+(?:(?:asking|to ask) (?:my|the|a|an) (professor|instructor|teacher|advisor|adviser)|to (?:my|the|a|an) (professor|instructor|teacher|advisor|adviser) (?:to ask|asking))\s+(?:if|whether)\s+(the (?:study guide|exam|final|quiz|assignment|problem set|practice exam|review session|study session|midterm))\s+(includes?|covers?|will (?:include|cover))\s+([^.!?;:\n]{2,85})$/iu.exec(q);
 if(!lead)return null;
 const topic=lead[6].trim();
 if(/\b(?:and (?:add|also|make|say|include (?:a|the)|tell|give|use|mention|ask)|with (?:a section|a citation|an explanation)|no signature|in (?:my style|vietnamese|french|spanish|german|chinese|japanese|korean|italian|portuguese|arabic)|translate|using|sign it|word limit)\b/iu.test(topic))return null;
 const role=lead[2]||lead[3],greeting=/^professor$/iu.test(role)?"Dear Professor,":"Hello,";
 const two=/\b(?:two|2)[- ]sentence\b/iu.test(lead[1]);
 return greeting+"\n\nCould you let me know whether "+lead[4]+" "+lead[5]+" "+topic+"?"+(two?" Thank you for clarifying.":"");
}

export function selfContainedWriting(q){
  if(separateInquiry(q))return true;
  if(suppliedThesis(q)||standaloneProse(q))return true;
  if(/\b(?:today|currently|latest|recent|news|as of|real[- ]time|sources?|notes?|evidence|citations?|facts?|study|market|inflation|prices?|policy|law|regulation|file|research|verify)\b/i.test(q))return false;
  return /^(?:(?:please|can you|could you|help me)\s+)*(?:draft|write|compose)\b[^:\n]{0,60}\b(?:email|e-mail|message|letter)\b/i.test(q);
}

// An ordinary meeting request already supplies the action and the date.
// Preserve both and leave out assumptions about the class, the sender and its purpose.
export function schedulingDraft(question) {
  const inquiry=courseInquiry(question);
  if(inquiry)return inquiry;
  if(typeof question!=="string" || question.includes("\n") || question.length>270)return null;
  const q=question.trim().replace(/’/g,"'").replace(/[.!?]+$/,"")
    .replace(/[.,;]?\s+(?:please )?(?:leave (?:off|out) (?:the |a |my )?signature|without (?:a |my )?signature|no signature)$/i,"");
  const normalized=q.replace(/\b(e-?mail) (?:to ask|asking) (my|a|the) (professor|instructor|teacher|advisor|supervisor|manager)\b/i,"$1 to $2 $3 asking");
  const head=normalized.match(/^(?:(?:please|can you|could you|help me)\s+)*(?:write|draft|compose)\s+(?:me\s+)?(?:an?\s+)?((?:(?:short|brief|polite|concise|professional|one[- ]sentence|two[- ]sentence|1[- ]sentence|2[- ]sentence)\s+)*)e-?mail\s+to\s+(?:my|a|the)\s+(professor|instructor|teacher|advisor|supervisor|manager)\s+(?:to ask|asking)\s+(.+)$/i);
  if(!head)return null;
  const request=head[3].replace(/[.!?]+$/,"");
  const when="(?:(?:before|by|on|this|next) (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|tomorrow|today|this week|next week)";
  const meeting=request.match(new RegExp("^(?:for (?:a |an )?(brief |short )?meeting|(?:if|whether) (?:we (?:can|could)|I (?:can|could|may)) (?:meet(?: briefly)?|have (?:a |an )?(?:brief |short )?meeting))(?: ("+when+"))?$","i"));
  const week="(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)";
  const office=request.match(new RegExp("^(?:if|whether) I (?:can|could|may) (?:attend|come to|stop by|join) (?:your |their |the )?(?:("+week+")(?:'s)? office hours|office hours(?: (on "+week+"|this "+week+"|next "+week+"|tomorrow|today))?)$","i"));
  if (!meeting&&!office)return null;
  let body;
  if(meeting){
    const short=/\b(?:brief|short|briefly)\b/i.test(request)?"brief ":"";
    body="Would you have time for a "+short+"meeting"+(meeting[2]?" "+meeting[2]:"")+"?";
  }else{
    const date=office[1]?" on "+office[1]:office[2]?" "+office[2]:"";
    body="May I attend your office hours"+date+"?";
  }
  if(!/\b(?:one|1)[- ]sentence/i.test(head[1]))body+=meeting?" Please let me know what time would work for you.":" Thank you for your time.";
  return (head[2].toLowerCase()==="professor"?"Hello Professor,":"Hello,")+"\n\n"+body;
}

// A one-sentence draft may already contain the complete claim. Use its wording as
// a fallback only when a generated sentence reverses the claim or makes it stronger.
export function suppliedThesis(question){
  const q=String(question||"").trim();
  if(q.length>650 || /[\n:;]/u.test(q) || /\b(?:sources?|research|citations?|evidence|(?:give|include|add|provide|use|with) (?:an? |two |three )?examples?|statistics?|counterargument|verify|fact[- ]?check|latest|as of|according to|in (?:my|our|the) (?:notes|file|reading)|translate|in (?:Spanish|Vietnamese|French|German|Chinese|Japanese|Italian|Portuguese|Korean|Arabic))\b/iu.test(q))return "";
  const match=/^(?:(?:please|can you|could you|help me)\s+)*(?:write|compose|draft) (?:me )?(?:(?:one|1|a single|a) (?:clear |concise |short )?sentence|(?:a |an? )?(?:one|single|1)[- ]sentence (?:thesis|argument|claim|statement))\b[^.?!]{0,100}?\b(?:arguing|stating|saying|making the (?:point|argument)|expressing the (?:idea|view)) that (.+?)[.!]?$/iu.exec(q);
  if(!match || /[?!.]\s+\p{Lu}|\b(?:also|and) (?:give me|include|cite)|, (?:please|using|without|with an example)\b/u.test(match[1]))return "";
  const claim=match[1].trim().replace(/[.!]+$/u,"");
  return claim.length>=14 && claim.length<=390 ? claim : "";
}
// A plain request to turn a complete proposition into one sentence needs no model
// pass. Requests for a new argument, style change, evidence or a fragment still
// go through the ordinary writing workflow.
export function sentenceFromClaim(question){
 const text=String(question||"").trim(),claim=suppliedThesis(text);
 if(!claim)return null;
 const heading=text.slice(0,text.toLowerCase().lastIndexOf(claim.toLowerCase())).trim();
 const form=/^(?:(?:please|can you|could you|help me)\s+)*(?:write|draft|compose) (?:me )?(?:(?:one|1|a single|a) (?:clear |concise |short )?sentence|(?:a |an )?(?:one|single|1)[- ]sentence (?:thesis|argument|claim|statement))(?: for (?:my |a |an |the )?(?:(?:policy|politics|political science|economics|business|finance|academic|research|class|college) )?(?:paper|essay|memo|report|assignment|presentation))? (?:arguing|stating|saying|making the (?:argument|point)|expressing the (?:idea|view)) that$/iu;
 if(!form.test(heading)||/^[“"'‘]|["”]|\b(?:somehow|something like|fill in|your own|use my|in your words|make it|keep it|write it|only use|explain why|insert|add a|sound more|try to|for example|under \d+ words)\b|\.\.\.|[{}<>]/iu.test(claim))return null;
 const words=claim.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)||[];
 if(words.length<5||words.length>45||/\b(?:and|or|but|because|although|while|when|if|to|than|such as|without|which|that)$/iu.test(claim))return null;
 const finite=/\b(?:is|are|was|were|has|have|had|can|could|will|would|shall|should|may|might|must|do|does|did|helps?|helped|makes?|made|allows?|allowed|creates?|created|increases?|increased|reduces?|reduced|depends?|affects?|affected|protects?|protected|changes?|changed|improves?|improved|supports?|supported|limits?|requires?|matters?|faces?|causes?|caused|remains?|raises?|raised|need(?:s|ed)?|costs?|leads?|led|pays?|paid|fell|grew|rose)\b/iu.exec(claim);
 if(!finite||!claim.slice(0,finite.index).trim()||!claim.slice(finite.index+finite[0].length).trim())return null;
 if(/^whether\b/iu.test(claim))return null;
 if(/^(?:if|although|because|when|while|since|unless|until|once|even (?:if|though))\b/iu.test(claim)&&!/,\s*\p{L}/u.test(claim))return null;
 return claim.replace(/^\p{Ll}/u,ch=>ch.toUpperCase())+".";
}
export function preserveRequestedClaim(question,answer){
  const claim=suppliedThesis(question);
  if(!claim || !answer || !editMeaningChange(claim,answer))return answer;
  return claim.replace(/^\p{Ll}/u,ch=>ch.toUpperCase())+".";
}
