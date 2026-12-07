import {marketRules} from "./graph-plans.js";
import {poses} from "./stick-plans.js";
import {chapterAnswer,clarifiedConversion,clarify,coversAll,fmt,rateAt,referenceStep,sourceOrder,verifiedMath} from "./learning-core.js";
import {practiceRequest,originalQuizRequest,localQuiz,modelQuiz,retryWithExamples,quizText,revisions,revisionText} from "./learning-practice.js";
import {guardScans,quoteFor} from "./learning-sources.js";
import {validVisual,renderVisual,visualTranscript} from "./concept-visual.js";
const $=id=>document.getElementById(id);
export function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function button(s,action){const el=node("button",s);el.type="button";el.onclick=action;return el;}
function label(s,control){const el=node("label",s);control.setAttribute("aria-label",s);el.append(control);return el;}
function select(values,current){const el=node("select");for(const v of values)el.add(new Option(v||"Automatic",v));el.value=current||"";return el;}
const defaults=[
 {prompt:"A rate goes from 4% to 5%. Give the difference in percentage points as a number only.",expected:"1"},
 {prompt:"A source says the bus ran late. How many minutes late? If missing, reply UNKNOWN.",expected:"UNKNOWN"},
 {prompt:"The bookstore owes Linh $19 because it processed a return twice. Who owes the money? Reply with the single word bookstore or Linh.",expected:"bookstore"},
 {prompt:"The lab pays $6 per hour for 20 weeks. We do not know the hours per week. Can you determine the total pay? Reply YES or NO.",expected:"NO"},
 {prompt:"Chiều đi từ SFO đến SGN. Chiều về từ SGN đến SFO. Give only the three-letter return destination.",expected:"SFO"}
];
const clean=s=>String(s||"").trim();
const norm=s=>clean(s).toLowerCase().replace(/[.!]$/,"").trim();
export function learningTools({journal,docs,turns,raw,api,request,streamAnswer,change,answer,writingStyle,signalModel,openSource,tell,busy,rebind}){
 let scope="",rules={},confirmations={},loaded=null,benchRun=null;
 const path=(k,c)=>"/desk/lab/work/learning?"+new URLSearchParams({item:k,course:c||""});
 const get=(k,c)=>raw(path(k,c));
 async function put(k,c,update){for(let i=0;i<4;i++){const prior=await get(k,c);const value=update(prior.value);
  try{return (await raw(path(k,c),"PUT",JSON.stringify({version:prior.version,value}))).value;}catch(e){if(!/another tab/.test(e.message)||i===3)throw e;}
 }}
 async function load(force=false){
  const c=journal.course;if(!c)return;
  if(scope===c&&!force)return;if(loaded?.c===c)return loaded.job;
  const flight={c};loaded=flight;flight.job=Promise.all([get("project-rules",c),get("scan-confirmations",c)]).then(([a,b])=>{if(journal.course===c){scope=c;rules=a.value||{};confirmations=b.value||{};}}).finally(()=>{if(loaded===flight)loaded=null;});return flight.job;
 }
 async function confirm(k,v){const c=journal.course;const result=await put("scan-confirmations",c,x=>({...x,[k]:v}));if(c===journal.course)confirmations=result;}
 function grabRefs(refs){return guardScans(refs,confirmations);}
 function priority(q,list){return sourceOrder(q,rules,list);}
 function hint(q,history,refs=[]){
  const pinned=[...history].reverse().find(t=>t.problemPin);
  const step=referenceStep(q,history);
  const preferred=priority(q,docs.filter(d=>refs.some(r=>r.name===d.name)));
  return [preferred?"The learner prefers "+JSON.stringify(preferred)+" for this task. Lead with its interpretation. If other notes disagree, report that disagreement separately.":"",rules.instructions?"Instructions for this project: "+rules.instructions:"",pinned?"Pinned original problem and learner assumptions: "+pinned.question.slice(0,1400)+"\n"+String(pinned.assumptions||"").slice(0,700):"",step,
   refs.length?"For sources that disagree, identify both by name and explain the difference. Never guess a word or number marked as uncertain in a scan.":""].filter(Boolean).join("\n");
 }
 async function generate(system,prompt,schema,signal){
  const res=await api("/v1/chat/completions",{model:signalModel(),messages:[{role:"system",content:system},{role:"user",content:prompt}],temperature:0.15,max_tokens:2400,stream:false,chat_template_kwargs:{enable_thinking:false},response_format:{type:"json_schema",json_schema:{name:"learning_activity",strict:true,schema}}},signal);
  const content=res.choices?.[0]?.message?.content;try{return JSON.parse(content);}catch{throw Object.assign(Error("The local model returned an incomplete activity. Try a shorter passage."),{name:"QuizFormatError"});}
 }
 function saved(q,a,kind,refs,data){answer(q,a,kind,refs);Object.assign(turns.at(-1),data);}
 async function handle(q,selected,img,signal,sourceDocs,skill=null){
  if(img||selected)return false;
  const previous=turns.at(-1), math=!skill&&(clarifiedConversion(q,previous)||verifiedMath(q));
  if(math){saved(q,math,"Checked calculation",[],{});return true;}
  const question=!skill&&clarify(q);if(question&&previous?.engine!=="Clarification"){saved(q,question,"Clarification",[],{});return true;}
  const writing=skill ? (skill.id==="writing" ? skill.body : "") : q.match(/^(?:please\s+)?(?:review|revise|edit|rewrite)(?: my| this| the)?(?: writing| paragraph| draft| essay| text| passage)?(?: sentence[- ]by[- ]sentence)?\s*[:\n]\s*([\s\S]+)/i)?.[1];
  if(writing){tell("Reviewing each sentence on this Mac…");const edits=await revisions(writing,generate,signal,await writingStyle(q));signal.throwIfAborted();saved(q,revisionText(edits),"Writing review",[],{edits});return true;}
  if(skill ? skill.id==="quiz" : practiceRequest(q)){
   const missed=journal.private?[]:(await get("missed",journal.course)).value||[];let quiz;
   if(sourceDocs.length){const active=sourceDocs.map(d=>({...d,chunks:grabRefs(d.chunks.map(c=>({...c,blob:d.blob,scanKnown:d.vectorScheme===2}))).map(c=>({...c,risks:c.risks?.filter(w=>!confirmations[[d.blob,c.page||c.anchor||"",w.token,w.box?.join(",")||""].join("|")])}))}));const covered=journal.private?[]:(await get("coverage",journal.course)).value||[];quiz=localQuiz(active,missed,Date.now(),q,covered);if(!quiz)throw Error("The selected files need more readable text for a source-based quiz.");}
   else{if(originalQuizRequest(q))throw Error("Select the file with your original questions and answer key to start this quiz.");const focused=/miss|again|mistake/i.test(q)?missed.slice(-5).map(x=>x.topic+" · previous question: "+(x.question||"")).join("\n"):"";tell("Writing five practice questions…");quiz=await modelQuiz(q+(focused?"\nUse fresh examples on these prior misses:\n"+focused:""),generate,signal);}
   if(!quiz.bank && sourceDocs.length&&missed.length&&/miss|mistake|try again|practice again/i.test(q)){
    tell("Writing fresh examples from the missed passages…");await retryWithExamples(quiz,missed,generate,signal);
   }
   signal.throwIfAborted();saved(q,quizText(quiz),"Practice",[],{quiz});return true;
  }
  if(sourceDocs.length&&(skill ? skill.id==="overview" : coversAll(q)&&/\b(?:overview|map|cover|summari[sz]e|outline|review|summar[yies]+|walk|section.by.section)\b/i.test(q))){
   const result=chapterAnswer(sourceDocs.map(d=>({...d,chunks:grabRefs(d.chunks.map(c=>({...c,blob:d.blob,scanKnown:d.vectorScheme===2})))})),q);
   if(result){saved(q,result.answer,"Chapter overview",result.refs,{});return true;}
  }
  return false;
 }
 function drawQuiz(host,t){
  const q=t.quiz,project=journal.course,thread=journal.thread;host.replaceChildren();const i=q.index,x=q.items[i],chosen=q.choices[i],answered=Number.isInteger(chosen);
  if(q.done){const score=q.items.filter((x,j)=>x.correct===q.choices[j]).length;host.append(node("strong",score+" of "+q.items.length+" correct."),button("Practice missed concepts",()=>{$("prompt").value="Practice my mistakes using fresh questions";$("prompt").dispatchEvent(new Event("input"));$("composer").requestSubmit();}));if(q.total>q.covered)host.append(button(q.bank?"Practice more questions":"Cover more sections",()=>{$("prompt").value=q.bank?t.question:"Make a whole chapter quiz on more sections";$("prompt").dispatchEvent(new Event("input"));$("composer").requestSubmit();}));return;}
  host.append(node("small","Question "+(i+1)+" of "+q.items.length+(q.bank?" · Source question "+x.questionNumber+(x.difficulty?" · "+x.difficulty:""):q.total?" · "+q.covered+" of "+q.total+" source sections in this round":"")),node("p",x.prompt));
  if(x.support)host.append(button("Open "+x.support.label+" · PDF p. "+x.support.page,()=>openSource(x.support)));
  x.options.forEach((s,n)=>{const b=button(s,async()=>{
   if(Number.isInteger(q.choices[i])||thread!==journal.thread)return;q.choices[i]=n;t.answer=quizText(q);change();drawQuiz(host,t);
   if(journal.private)return;
   try{await put("missed",project,old=>{const rows=(old||[]).filter(r=>r.id!==x.id);if(n!==x.correct)rows.push({id:x.id,term:x.term,topic:x.topic,question:x.prompt});return rows.slice(-120);});}catch(e){tell(e.message);}
  });b.disabled=answered;b.className="quiz-choice";if(answered&&n===x.correct)b.classList.add("correct");host.append(b);});
  if(answered){host.append(node("p",(chosen===x.correct?"Correct. ":"The answer is "+x.options[x.correct]+". ")+x.why));if(x.ref)host.append(button("Read the passage",()=>openSource(x.ref)));
   const next=button(i+1===q.items.length?"Finish round":"Next question",()=>{if(thread!==journal.thread)return;if(i+1===q.items.length)q.done=true;else q.index++;if(!journal.private&&q.done&&q.total)put("coverage",project,old=>[...new Set([...(old||[]),...q.items.map(v=>v.sectionID).filter(Boolean)])].slice(-2400)).catch(e=>tell(e.message));t.answer=quizText(q);change();drawQuiz(host,t);host.querySelector("button:not(:disabled)")?.focus();});host.append(next);next.focus({preventScroll:true});}
 }
 function drawEdits(host,t){host.replaceChildren();const rows=t.edits;
  rows.forEach((x,j)=>{const block=node("div",undefined,"revision-row");block.append(node("strong","Sentence "+(j+1)),node("p",x.original.trim()));
   if(x.proposed!==x.original.trim()){block.append(node("p",x.proposed,"proposal"),node("small",x.reason));
    for(const [name,id] of [["Accept","accept"],["Keep original","keep"]]){const b=button(name,()=>{x.choice=id;t.answer=revisionText(rows);change();drawEdits(host,t);});b.setAttribute("aria-pressed",String(x.choice===id));block.append(b);}
   }else block.append(node("small",x.reason||"Kept as written."));host.append(block);
  });const final=node("textarea");final.readOnly=true;final.value=revisionText(rows);host.append(label("Your revised text",final));
 }
 function visualEditor(host,t,article){
  const v=t.visual,isDialogue=v.layout==="dialogue",parts=isDialogue?v.lines:v.panels;
  const picker=select(parts.map((_,i)=>"Panel "+(i+1)),"Panel 1");const text=node("textarea");text.maxLength=isDialogue?340:450;
  const pose=select(poses,"stand"),actor=select([],"");let index=0;
  const loadPanel=()=>{const p=parts[index];text.value=isDialogue?p.text:p.caption;actor.replaceChildren();
   const actors=isDialogue?[v.left,v.right]:p.actors.map(a=>a.name);actors.forEach((a,i)=>actor.add(new Option(a,String(i))));
   actor.value=isDialogue&&p.speaker==="right"?"1":"0";loadPose();};
  const loadPose=()=>{const j=Number(actor.value),p=parts[index],side=j?"right":"left";pose.value=isDialogue?(p.poses?.[side]||(p.speaker===side?["wave","point","offer"][index%3]:index%2?"stand":"think")):p.actors[j].pose;};
  picker.onchange=()=>{index=picker.selectedIndex;loadPanel();};actor.onchange=loadPose;loadPanel();
  host.append(label("Panel",picker),label(isDialogue?"Speech bubble":"Caption",text),label("Character",actor),label("Pose",pose),button("Save panel",()=>{
   const p=parts[index],j=Number(actor.value);if(!text.value.trim())return;
   if(isDialogue){p.text=text.value.trim();p.poses={...p.poses,[j?"right":"left"]:pose.value};}else{p.caption=text.value.trim();p.actors[j].pose=pose.value;}
   renderVisual(article.querySelector(".body"),v);t.answer=visualTranscript(v);change();tell("Panel "+(index+1)+" saved.");
  }));
 }
 function controls(article,t){
  if(!article||!t.complete||article.querySelector(".turn-tools53"))return;
  const body=article.querySelector(".body");
  if(t.quiz||t.edits){const host=node("div",undefined,"learning-activity");body.replaceChildren(host);if(t.quiz)drawQuiz(host,t);else drawEdits(host,t);}
  if(t.refs?.length&&!t.quiz&&!t.edits&&!t.visual){
   const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode()){const el=walker.currentNode;if(!el.parentElement.closest("button,a,pre,code,textarea,svg")&&/\[\d+\]/.test(el.data))nodes.push(el);}
   for(const txt of nodes){const frag=document.createDocumentFragment();let pos=0;for(const m of txt.data.matchAll(/\[(\d+)\]/g)){const ref=t.refs[Number(m[1])-1];if(!ref?.blob||ref.public)continue;
     frag.append(txt.data.slice(pos,m.index));const b=button(m[0],e=>{e.stopPropagation();openSource({...ref,quote:ref.quote||quoteFor(ref,t.question+" "+txt.data)});});b.className="inline-citation";b.title="Read "+ref.name;b.setAttribute("aria-label","Read citation "+m[1]+" in "+ref.name);frag.append(b);pos=m.index+m[0].length;}
    if(pos){frag.append(txt.data.slice(pos));txt.replaceWith(frag);}
   }
  }
  const tools=node("details",undefined,"turn-tools53");tools.append(node("summary","Work with this answer"));article.append(tools);
  const pin=button(t.problemPin?"Unpin problem":"Pin original problem",()=>{
   for(const other of turns)if(other!==t)delete other.problemPin;t.problemPin=!t.problemPin;
   document.querySelectorAll("[data-pin-problem]").forEach(b=>{b.textContent="Pin original problem";});
   pin.textContent=t.problemPin?"Unpin problem":"Pin original problem";assumptions.hidden=!t.problemPin;change();
  });pin.dataset.pinProblem="";tools.append(pin);
  const input=node("textarea");input.maxLength=700;input.value=t.assumptions||"";input.onchange=()=>{t.assumptions=input.value;change();};
  const assumptions=label("Assumptions for follow-ups",input);assumptions.hidden=!t.problemPin;tools.append(assumptions);
  if(["stick","dialogue"].includes(t.visual?.layout)){const box=node("details");box.append(node("summary","Edit drawing"));tools.before(box);box.className="visual-edit";visualEditor(box,t,article);}
  const m=t.visual?.layout==="graph"&&t.visual.title==="Market equilibrium"&&marketRules(t.question);
  if(m){const wrap=node("div",undefined,"market-slider"),slider=node("input"),out=node("output");
   slider.type="range";slider.min="0";slider.max=String(Math.max(m.p*2,m.p+1));slider.step=String(m.p/100);slider.value=t.marketPrice??m.p;
   function draw(save){let p=Number(slider.value),a=rateAt(m,p);
    const base=t.visual;const graph={...base,series:[...base.series,{name:"Selected price",points:[[0,p],[Math.max(m.qty,a.s,a.d),p]]}],marks:[...base.marks,{name:"Qd",x:a.d,y:p},{name:"Qs",x:a.s,y:p}]};
    if(validVisual(graph)){renderVisual(body,graph);rebind(article,{...t,visual:graph},turns.indexOf(t));}
    out.textContent="Price "+fmt(p)+" · Qd "+fmt(a.d)+" · Qs "+fmt(a.s)+" · "+a.label+(a.gap>1e-7?" "+fmt(a.gap):"");
    if(save){t.marketPrice=p;t.marketReadout=out.textContent;change();}
   }slider.oninput=()=>draw(true);wrap.append(label("Explore market prices",slider),out);tools.before(wrap);draw(false);
  }
 }
 function showProject(){
  const c=journal.course;const box=$("project-rules53");box.replaceChildren();const input=node("textarea");input.maxLength=1500;input.value=rules.instructions||"";box.append(label("Instructions for this project",input));
  const fields={};for(const [k,name] of [["general","General questions"],["exam","Exam and quiz questions"],["writing","Essays and rubrics"]]){
   const s=select(["",...docs.map(d=>d.name)],rules.priorities?.[k]);fields[k]=s;box.append(label(name+" · preferred file",s));
  }
  const status=node("p");box.append(button("Save project settings",async()=>{if(journal.course!==c)return;try{
   const saved=await put("project-rules",c,()=>({instructions:input.value.trim(),priorities:Object.fromEntries(Object.entries(fields).map(([k,s])=>[k,s.value]))}));if(journal.course===c){rules=saved;status.textContent="Saved for this project.";}
  }catch(e){status.textContent=e.message;}}),status);
 }
 async function benchUI(){const box=$("release-tests53");if(benchRun)return;const record=(await get("release-tests")).value||{};box.replaceChildren();
  const edit=node("div");const results=node("div"),status=node("p");const controls=node("div",undefined,"share-actions");
  function row(v={}){const line=node("div",undefined,"test-row");const p=node("textarea");p.value=v.prompt||"";p.maxLength=2000;const e=node("input");e.value=v.expected||"";e.maxLength=240;line.append(label("Prompt",p),label("Exact expected answer",e),button("Remove",()=>line.remove()));edit.append(line);}
  (record.cases||defaults).forEach(row);
  const cases=()=>Array.from(edit.children,x=>({prompt:x.querySelector("textarea").value.trim(),expected:x.querySelector("input").value.trim()})).filter(x=>x.prompt&&x.expected).slice(0,12);
  const show=r=>{results.replaceChildren();if(!r)return;results.append(node("p","TD Desk "+r.version+" · "+(r.model||"default model")+" · "+new Date(r.date).toLocaleString()));
   for(const s of r.rows){const d=node("details");d.append(node("summary",(s.pass?"Passed":"Review")+" · "+s.prompt.slice(0,65)),node("p","Expected: "+s.expected+"\nReply: "+s.output+"\nFirst text "+(s.first/1000).toFixed(2)+" s · finish "+(s.total/1000).toFixed(2)+" s"));results.append(d);}
  };show(record.runs?.at(-1));const previous=button("Previous run",()=>show(record.runs?.at(-2)));previous.hidden=(record.runs||[]).length<2;const stop=button("Stop test",()=>benchRun?.abort());stop.hidden=true;
  const run=button("Run my tests",async()=>{
   if(benchRun||busy())return;const suite=cases();if(!suite.length){status.textContent="Enter a prompt and its expected answer.";return;}
   const controller=new AbortController();benchRun=controller;stop.hidden=false;run.disabled=true;const rows=[];
   try{for(const x of suite){status.textContent="Testing "+(rows.length+1)+" of "+suite.length+"…";const start=performance.now();let first=null,output="";
    const resp=await request("/v1/chat/completions",{model:signalModel(),messages:[{role:"user",content:x.prompt}],temperature:0,seed:42,stream:true,max_tokens:240,chat_template_kwargs:{enable_thinking:false}},controller.signal);
    const finish=await streamAnswer(resp,ch=>{output+=ch;if(first===null&&output.trim())first=performance.now()-start;});
    rows.push({...x,output,first:first??0,total:performance.now()-start,pass:finish!=="length"&&norm(output)===norm(x.expected)});}
    const item={version:"6.8.5",model:signalModel(),date:new Date().toISOString(),rows};
    const data=await put("release-tests","",old=>({cases:suite,runs:[...(old?.runs||[]),item].slice(-4)}));record.runs=data.runs;previous.hidden=data.runs.length<2;show(item);status.textContent=rows.filter(s=>s.pass).length+" of "+rows.length+" answers matched.";
   }catch(e){status.textContent=controller.signal.aborted?"Test stopped.":e.message;}finally{run.disabled=false;stop.hidden=true;benchRun=null;}
  });
  controls.append(button("Add prompt",()=>{if(edit.children.length<12)row();}),button("Save prompts",async()=>{try{await put("release-tests","",old=>({...old,cases:cases()}));status.textContent="Saved on this Mac.";}catch(e){status.textContent=e.message;}}),run,stop,previous);box.append(edit,controls,status,results);
 }
 $("project-options53").ontoggle=async e=>{if(e.target.open){try{await load(true);showProject();}catch(err){$("project-rules53").textContent=err.message;}}};
 $("personal-tests53").ontoggle=async e=>{if(e.target.open)try{await benchUI();}catch(err){$("release-tests53").textContent=err.message;}};
 journal.events.addEventListener("scope",()=>{scope="";rules={};confirmations={};$("project-options53").open=false;});
 let activityAt=0;const active=()=>{if(document.hidden||!journal.ready||Date.now()-activityAt<55000)return;activityAt=Date.now();raw("/desk/lab/work/learning-active","POST","{}").catch(()=>{});};
 for(const e of ["pointerdown","keydown","wheel"])window.addEventListener(e,active,{passive:true});
 return {load,handle,hint,controls,priority,grabRefs,confirm,confirmed:k=>confirmations[k]};
}
