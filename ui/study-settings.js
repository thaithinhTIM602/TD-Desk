const node = id => document.getElementById(id);

export function studyControls(token) {
  const dialog=node("settings-dialog"), field=node("study-preference");
  let preferences="", available=false, defaultStyle=false, trial=null, loading=null;
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("td-learning-preferences") : null;
  async function call(path,body,signal) {
    const res=await fetch("/desk/lab/work/"+path,{method:body?"POST":"GET",body:body?JSON.stringify(body):undefined,
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},credentials:"omit",cache:"no-store",signal});
    if(!res.ok)throw Error((await res.text()).trim() || "Could not open this local setting.");
    return res.json();
  }
  function setStyle(value) {preferences=value.text;field.value=preferences;available=true;defaultStyle=value.default===true;}
  async function loadStyle() {loading ||= call("style").then(setStyle).finally(()=>{loading=null});return loading;}
  async function set(action,text) {
    const payload={action,text};
    if(action!=="append")payload.previous=preferences;
    const v=await call("style",payload);setStyle(v);channel?.postMessage("changed");return v.text;
  }
  async function saveStyle(action){
    try{await set(action,field.value);node("style-status").textContent="Saved on this Mac.";}
    catch(e){node("style-status").textContent=e.message;}
  }
  node("save-style").onclick=()=>saveStyle("set");
  node("reset-style").onclick=()=>saveStyle("reset");
  channel?.addEventListener("message",()=>{if(!dialog.open||field.value===preferences)loadStyle().catch(()=>{});});
  function showSpeed(v){
    const runtime=v.runtime||{}, result=v.result||{};
    node("speed-run").disabled=!runtime.supported || !!trial;
    node("speed-reset").disabled=!!trial || !(result.approved || runtime.active);
    node("speed-policy").textContent=(runtime.separateNotes?"Notes use a separate search engine.":"Chat and notes share memory.")+
      " The default chat can stay ready for 20 minutes on power and 5 minutes on battery.";
    let info=runtime.supported?(runtime.active?"Verified drafting is active.":"Standard generation is active."):"The installed engine supports standard generation.";
    if(result.reason){
      if(result.count)info+=" Last check: "+result.matched+"/"+result.count+" answer pairs matched and passed. Median finish: "+result.baselineSeconds.toFixed(2)+" s standard, "+result.draftSeconds.toFixed(2)+" s drafting. First words: "+result.firstBaseline.toFixed(2)+" s and "+result.firstDraft.toFixed(2)+" s. ";
      if(result.approved!==runtime.active)info+=" Reopen TD Desk to apply the saved choice.";
      else if(result.count && !result.approved)info+=" "+result.reason;
    }
    node("speed-result").textContent=info;
  }
  async function speed(action){
    if(trial)return;const c=new AbortController();trial=c;node("speed-run").disabled=true;node("speed-reset").disabled=true;
    node("speed-stop").hidden=action!=="test";node("speed-result").textContent=action==="test"?"Comparing answers, citations and writing speed on this Mac…":"Saving…";
    try{const v=await call("speed?action="+action,{},c.signal);trial=null;showSpeed(v);}
    catch(e){node("speed-result").textContent=c.signal.aborted?"Comparison stopped. The earlier selection is still saved.":e.message;node("speed-run").disabled=false;}
    finally{trial=null;node("speed-stop").hidden=true;}
  }
  node("speed-run").onclick=()=>speed("test");node("speed-reset").onclick=()=>speed("reset");node("speed-stop").onclick=()=>trial?.abort();
  dialog.addEventListener("close",()=>trial?.abort());
  node("open-settings").addEventListener("click",()=>{
    node("style-status").textContent="";
    loadStyle().catch(e=>{node("style-status").textContent=e.message});
    if(!trial)call("speed").then(showSpeed).catch(e=>{node("speed-result").textContent=e.message});
  });
  return {load:loadStyle, async remember(text){return set("append",text)}, get text(){return preferences},get ready(){return available},get defaultStyle(){return available && defaultStyle}};
}

export function preferenceRequest(question){
  const q=question.trim();
  if(/^(?:what are my (?:learning |teaching )?preferences|how do i like to learn|show (?:me )?my learning preferences)[?!.]*$/i.test(q))return {show:true};
  const lead=/^(?:(?:please\s+)?(?:can|could) you\s+)?(?:please\s+)?(?:remember\s+|from now on[, ]+)(.{4,700})[?!.]*$/iu.exec(q);
  if(!lead)return null;
  let text=lead[1].trim();
  if (/^(?:please\s+)?(?:can|could) you /i.test(q))text=text.replace(/\?$/, "").trim();
  const labelled=/^(?:(?:my|this)\s+)?(?:learning |teaching |writing )?preference\s*:\s*(.{4,600})$/iu.exec(text);
  if(labelled)text=labelled[1].trim();
  else {
    text=text.replace(/^that\s+/i,"");
    const personal=/^i (?:prefer\b|learn best\b|like (?:(?:it )?when\b|examples\b|to learn\b|my (?:answers|explanations|quizzes)\b))/i;
    const instruction=/^(?:to\s+)?(?:please\s+)?(?:show (?:me )?(?:your |the )?(?:math|steps|formula|units|an example)|explain (?:the |things|it|math)|define (?:new |unfamiliar )?terms|use (?:examples|plain |simple |short |real |everyday )|keep (?:my |the |your )?(?:answers|voice|wording)|quiz me|ask (?:me |one )|start with (?:the |a )|teach me)\b/i;
    if(!personal.test(text)&&!instruction.test(text))return null;
    text=text.replace(/^to\s+/i,"");
  }
  return text.length>=4 && text.length<=600 ? {text} : null;
}

export function requestsOneSentence(question) {
  const request = String(question)
    .split(/\n\s*(?:```|>|(?:notes?|passage|excerpts?|source(?: text)?)\s*:)/i, 1)[0]
    .replace(/“[^”]*”|"[^"\n]*"|`[^`\n]*`/g, "").trim();
  const unit = /\b(?:(?:in|with) (?:just |only |exactly )?(?:one|a single|1) (?:short |brief )?sentence|(?:one|single|1)[- ]sentence (?:answer|reply|summary|explanation)|(?:one|a single|1) (?:short |brief )?sentence only|(?:one|a single|1) (?:short |brief )?sentence(?= (?:on|about|for)\b))\b/i.exec(request);
  if (!unit) return false;
  const before = request.slice(0, unit.index);
  const after = request.slice(unit.index + unit[0].length).trim();
  const clause = before.split(/[.!?\n]/).at(-1);
  if (/\b(?:each|every|per)\s+\w/i.test(clause) ||
      /\b(?:do not|don['’]t|never|avoid|cannot|can['’]t)\s+(?:[\w'-]+\s+){0,4}$/i.test(before) ||
      /\b(?:each|per)\b|\b(?:then|followed by|afterward)\b|\b(?:also|separately) (?:give|explain|list|show|write)\b/i.test(after)) return false;
  if (/^[.!?]*$/.test(after)) return true;
  if (/^(?:please[, ]+)?$/i.test(clause.trim()) && /^[,:]/.test(after)) return true;
  return /\b(?:give(?: me| us)?|write|provide|draft|want|need) (?:a |an |a short )?$/i.test(clause) && /^(?:of|on|about|to|for)\b/i.test(after);
}
export function oneChoiceRequest(question) {
  const instruction=question.split(/\n\s*\n|\n\s*(?:excerpts?|passage|sources?)\s*:/iu,1)[0].replace(/“[^”]*”|"[^"\n]*"|\x60[^\x60]*\x60/gu,"");
  if(/\b(?:compare|alternatives?|runner.up|other (?:choices?|candidates?|options?)|each|rank them|pros and cons)\b/iu.test(instruction))return false;
  return /\b(?:give|pick|choose|name|select|return|answer with)\s+(?:me\s+)?(?:(?:only|just|exactly)\s+)?(?:one|a single|1)\s+(?:name|person|player|candidate|choice|option|example)\b/iu.test(instruction);
}
export function singleChoiceAnswer(text,question) {
  if(!oneChoiceRequest(question))return text;
  const tail=/(?:\n\s*\n|(?<=[.!?])\s+)(?:[*_]{0,2}(?:note|caveat)\s*:\s*)?(?:some|others?|other (?:fans|experts|people))\s+(?:may\s+|would\s+|could\s+|might\s+)?(?:argue|choose|pick|prefer|favor|nominate)\b|(?:\n\s*\n|(?<=[.!?])\s+)(?:other (?:candidates?|contenders?|choices?) (?:include|are)|(?:while|although) some (?:argue|prefer))\b/iu.exec(text);
  if(!tail)return text;
  const first=text.slice(0,tail.index).trimEnd();
  if(!first || /\b(?:reason|why)\b/iu.test(question) && !/\b(?:because|reason|since|for (?:his|her|its|their)|thanks to)\b/iu.test(first) && first.split(/\s+/u).length<9)return text;
  return first;
}
export function personalizedPrompt(system,style,question,structured){
  const parts=[system];
  if(style)parts.push("Local communication preferences. Apply them when relevant. The current request controls language, format, length and level of detail. "+(structured?"Use them only for the wording inside the required drawing format. ":"")+style);
  if(!structured && /\bquiz me\b|\btest me\b|đố (?:mình|tôi)/iu.test(question))parts.push("For a quiz, start with question 1 and wait for the learner's answer. Default to five questions. On each later turn give immediate feedback and one next question. Follow an explicit alternative length.");
  if(!structured){
    if(oneChoiceRequest(question))parts.push("Give the single requested choice. If asked, give one concrete reason for it and end the reply there.");
    if(/\b(?:translate|translation)\b|dịch sang/iu.test(question) && /vietnamese|tiếng việt/iu.test(question) &&
       /\b(?:my|our) parents\b|mom and dad|mum and dad|ba m[aá]/iu.test(question))
      parts.push("For a family translation addressed to Tim's parents use Ba má, unless he requests another form. Keep the original speaker, names, dates, airport codes, outbound/return directions, and checkboxes.");
    if(/\b(?:email|e-mail)\b/iu.test(question) && /\b(?:draft|write|reply|revise|edit|respond|professional|professor)\b/iu.test(question))
      parts.push("For a school or work email use a professional tone. Preserve any supplied signature exactly. If none is in the draft, finish with the body of the message. Keep uncertain details out of the draft.");
    if(/\b(?:python|colab|jupyter)\b|\binput\s*\(/iu.test(question) && /\b(?:example|explain|why|beginner|walk me through|input|print|how)\b/iu.test(question))
      parts.push("For a beginner coding question, distinguish the code to type, the input the user enters and the output they should see. When appropriate, trace one small example using the user's numbers.");
    if(/\b(?:live|right now|still available|current price|today.s price|check my (?:email|inbox|calendar)|send (?:it|this) to my (?:email|calendar))\b/iu.test(question))
      parts.push("Answer from the data actually available on this Mac. Identify the date of a saved figure. Claim a live lookup or an external action only when this turn includes its result.");
  }
  return parts.filter(Boolean).join("\n");
}
export function streamText(node,visible=()=>{}) {
  let buffered="",frame=0,lastBreak=false;
  function flush(){if(frame)cancelAnimationFrame(frame);frame=0;if(buffered){for(const part of buffered.match(/[^\n]+|\n/g)||[]){
     node.appendData(part);
     if(part==="\n"&&lastBreak){const fresh=document.createTextNode("");node.after(fresh);node=fresh;lastBreak=false;}else{lastBreak=part==="\n";}
   }if(buffered.trim())visible();buffered=""}}
  return {append(s){buffered+=s;if(!frame)frame=requestAnimationFrame(flush)},flush};
}
