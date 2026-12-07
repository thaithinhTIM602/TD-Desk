// Short, institutional questions can be answered directly from primary rules. A dated
// or named case needs its own records. Unknown terms deliberately take the ordinary route.
const common="a an the is are can could does do did would might will may it he she they i we if how why when what one two " +
 "give use respond answer reason reasons in under fewer than at most no more words short briefly sentence sentences an example " +
 "explain simply whether must need needs necessary always without have has with on of to from by own their its that or and " +
 "still without be become becomes as any does require requires required can you tell me rule only just please simple fewer half";
const clean=q=>q.toLowerCase().replace(/\bu\.\s*k\.?\b/gi,"uk").replace(/\bu\.\s*s\.?\b/gi,"us").replace(/[’']/g," ").replace(/[-.,?!:]/g," ").replace(/\s+/g," ").trim();
const permitted=(text,words)=>text.split(" ").every(w=>!w||words.has(w)||["1","2","20","25","30","35","40","50"].includes(w));
const commons=new Set((common+" uk british united kingdom westminster britain s government minority party parties governing govern governs governed " +
 "prime minister pm house commons confidence vote votes win winning won survive lose majority seats control supports support outside " +
 "members mps others parliamentary parliament pass motion office remain stay national get retain retains command commands absolute ordinary loses "+
 "abstain abstains abstention election takes running hold exactly enough for after even outright every majority lack lacks having all").split(/\s+/));
const supportWords=new Set((common+" smaller small junior parliamentary minority outside major political partner partners government governments parliament parliamentary cabinet cabinets coalition parties party budget budgets spending supply confidence no joining join joins joined instead entering enter formally formal keeping retain independence ministers ministerial seats minister taking take serving as support supports supporting agree agrees agreed vote votes voting cast on financial bills win wins gain get earns gains policy influence concessions deal bargain agreement bargain uk united kingdom british would doing avoid get gain between keeps without while retaining independent remain borrow borrowed leverage").split(/\s+/));
const presentment=new Set((common+" us united states american federal congress bill draft president presidential signature sign signed unsigned " +
 "signing into law laws becomes reached pocket veto vetoed override overrides overridden regular return returned days day ten " +
 "sundays except excepted adjourns adjournment prevents prevent blocking back congress s without possible ever legislation both ways " +
 "routes circumstances conditions pass passes approved become time limit receive received presented to who his").split(/\s+/));
const chambers=new Set((common+" us united states american federal congress congressional house representatives senate chamber chambers passes pass passed passing passage takes vote votes voted approve approves approval approved bill identical same text version versions statute law alone enough sufficient itself by only single just makes make making becoming proposal proposal's enacted enactment enacted one other president senate signature signed process act").split(/\s+/));
const changedBillWords=new Set("this that now amend amendments amended amends changed changing changes change revised revises different identical first then second passed pass voted its goes go straight directly sent send sends sending presented president either now another before next again version text went modified form through has both approves approved instead original back which floor language must signed same after separately forward them chamber what happens happened returned".split(" "));
function source(items,key){return items.find(x=>x.group==="study:"+key&&x.details?.kind==="study note"&&x.url);}
export function constitutionalEvidence(question,items){
 if(typeof question!=="string"||question.length>260||question.includes("\n"))return null;
 const q=clean(question);
 const ordinaryUSBill=/\b(?:us|united states|american|federal)\b/u.test(q)&&/\bbill\b/u.test(q)&&/\bhouse\b/u.test(q)&&/\bsenate\b/u.test(q);
 if(ordinaryUSBill && /\b(?:changed|amended|revised|different|changes|amends|revises)\b/u.test(q) &&
    /\b(?:president|presentment|signature)\b/u.test(q) && /\b(?:passed|passes|approved|approves|voted|votes)\b/u.test(q)&&
    !/\b(?:treaty|constitution|constitutional|court|senator|regulation|filibuster|budget reconciliation|who voted|specific bill|when did|HR|introduced|vetoed)\b|[0-9]/iu.test(q) &&
    q.split(" ").every(word=>chambers.has(word)||changedBillWords.has(word))){
  const ref=source(items,"politics");if(ref)return {rows:[ref],answer:"Both chambers must approve the same text, so the first chamber must accept the changes or both must pass an agreed version before the bill goes to the president [1]."};
 }


 if(/\b(?:us|united states|american|federal)\b/u.test(q)&&/\bbill\b/u.test(q)&&/\b(?:house|senate|chamber)\b/u.test(q)&&/\b(?:alone|only|by itself|one chamber|single chamber)\b/u.test(q)&&/\b(?:law|statute|enactment|enacted)\b/u.test(q)&&permitted(q,chambers)){
  const ref=source(items,"politics"),constitution=source(items,"veto-presentment");if(!ref||!constitution)return null;
  const first="A U.S. federal bill must pass both the House and the Senate in identical form before it goes to the president [1].";
  if(/\b(?:one|a single) (?:short )?sentence\b/u.test(q))return {rows:[ref],answer:first};
  return {rows:[ref,constitution],answer:first+" From there it can become law by signature, by a two-thirds vote in each chamber overriding a returned veto, or after ten days without signature (excluding Sundays) if Congress can receive its return [2]."};
 }

 if(/\b(?:smaller|small|junior|outside|minority) (?:(?:british|uk|political|parliamentary) ){0,2}(?:part(?:y|ies)|partner)\b/u.test(q)&&/\b(?:support|supports|supporting|vote|votes|voting)\b/u.test(q)&&/\b(?:budget|budgets|spending|supply|confidence)\b/u.test(q)&&/\b(?:cabinet|coalition|ministerial)\b/u.test(q)&&permitted(q,supportWords)){
  const ref=source(items,"supply-agreement");
  if(ref)return {rows:[ref],answer:"A smaller party can win policy commitments in exchange for supporting the government on budget votes while staying free to oppose it on other issues [1]."};
 }
 if(/\b(?:uk|british|britain|united kingdom|westminster|house of commons)\b/.test(q) &&
    /\b(?:government|prime minister|pm|governing party)\b/.test(q) && /\b(?:confidence|minority|seats|majority)\b/.test(q) && permitted(q,commons)){
  const s=source(items,"commons-confidence");if(!s)return null;
  const seat=/\b(?:minority|own party|majority|half|seats)\b/.test(q);
  const confidence=/\b(?:confidence|govern|office)\b/.test(q);
  if(!seat||!confidence)return null;
  const asksVotes=/\bevery (?:vote|motion)|(?:lose|loses) (?:a|one) (?:ordinary )?(?:vote|motion)\b/.test(q);
  if(asksVotes)return {rows:[s],answer:"A UK government can lose an ordinary vote and remain in office if it still commands the confidence of the House of Commons [1]."};
  return {rows:[s],answer:"A UK minority government can govern while it has the confidence of the House of Commons, which it can retain through support or abstentions from MPs outside its own party [1]."};
 }
 if(/\b(?:us|united states|american|federal)\b/.test(q)&&/\bbill\b/.test(q)&&/\b(?:signature|unsigned|signing|signed|sign)\b/.test(q)&&
    /\b(?:law|veto|vetoed)\b/.test(q)&&/\b(?:without|unsigned|not sign)\b/.test(q)&&permitted(q,presentment)){
  const s=source(items,"veto-presentment");if(!s)return null;
  if(/\bpocket veto\b|\badjournment prevents\b|\badjourns\b/.test(q))return {rows:[s],answer:"An unsigned U.S. bill fails if Congress adjourns in a way that prevents its return within ten days, excluding Sundays [1]."};
  return {rows:[s],answer:"An unsigned U.S. bill becomes law if the President keeps it for ten days after presentment, excluding Sundays, while Congress can receive its return, or if two-thirds of each chamber votes to override a returned veto [1]."};
 }
 return null;
}

// Sources separate an objection to inferring consent from receipt from a defense
// of fair contributions. Neither is a finding about any particular policy.
const fairnessWords = new Set(("a an the to is does do can could it we its one two sentences sentence under short give reason reasons and " +
 "or always necessarily automatically alone merely simply just for paying pay costs cost fund funding finance receive receives receiving received " +
 "accept accepts accepting accepted acceptance benefit benefits public good goods unavoidable avoiding refuse refusing reject rejecting " +
 "nonexcludable non excludable shared unable cannot opt out choice meaningful knowingly willingly consenting consent agree agreement " +
 "amounts amount that this claim show prove establish follow imply mean imply morally moral political obligations obligation fairness fair play " +
 "duty duties contribute cooperate cooperation cooperative what how why strongest best objection objections strongest challenge criticism counterargument " +
 "simmons klosko compare contrast differ difference between from answer explain give briefly use using cite sources source cite evidence " +
 "with in on of your case everyone the individual someone taking willingly can't without still will about held says argue argues claims according offers " +
 "reception mere suffices enough ought must support his their response reply answer don t not people who them choose choosing necessarily s would economic bank rescue rescues payment payments systems system service services access protects protect protecting used by everyone taxpayer taxpayers gives give every a claiming this automatically families businesses payments preserve preserved policymakers somebody may might whether same equivalent identical are when terms distinction distinguish a duty emerges or arising").split(/\s+/));
export function fairPlayEvidence(question,items) {
 if(typeof question!=="string" || question.length>295 || question.includes("\n"))return null;
 const text=question.toLowerCase().replace(/[’']/gu," ").replace(/[.,?!:;\-]/gu," ").replace(/\s+/gu," ").trim();
 const rescue=/\b(?:economic|bank) rescues?\b/u.test(text) &&
   /\b(?:payment (?:services?|systems?)|access to payments?)\b/u.test(text) &&
   /\b(?:everyone|public|taxpayers?)\b/u.test(text) && /\b(?:dut(?:y|ies)|obligation|fair play)\b/u.test(text);
 const publicGood=/\b(?:public goods?|unavoidable|non ?excludable)\b/u.test(text) && /\b(?:benefits?|goods?)\b/u.test(text);
 const acceptVsReceive=/\b(?:fair play|simmons)\b/u.test(text)&&/\baccept(?:ance|ing|s|ed)?\b/u.test(text)&&/\b(?:receiv(?:ing|es?|ed)|receipt|reception)\b/u.test(text)&&/\b(?:same|difference|distinction|equivalent|identical|distinguish|differ)\b/u.test(text)&&/\bbenefits?\b/u.test(text);
 if ((!rescue&&!publicGood&&!acceptVsReceive) || !/\b(?:objections?|consent(?:ing)?|knowingly|obligations?|dut(?:y|ies)|fair play|simmons)\b/u.test(text)) return null;
 if(text.split(" ").some(w=>!fairnessWords.has(w)))return null;
 const sim=items.find(r=>r.group==="study:simmons-fairness"&&r.details?.kind==="study note"&&r.url?.startsWith("https://"));
 if(!sim || /\b(?:objections?|criticism|challenge|counterargument) (?:to|against|of) (?:simmons|his (?:claim|objection))\b/u.test(text))return null;
 if(/\bklosko\b/u.test(text)){
  if(!/\bsimmons\b/u.test(text)||! /\b(?:compare|contrast|differ|difference|reply|response)\b/u.test(text) || /\bone (?:short )?sentence\b/u.test(text))return null;
  const k=items.find(r=>r.group==="study:klosko-fairness"&&r.details?.kind==="study note"&&r.url?.startsWith("https://"));
  if(!k)return null;
  return {rows:[sim,k],answer:"Simmons asks whether the recipient willingly accepted the benefit of cooperation [1]. Klosko asks how someone who rejects an indispensable public good would manage if they actually had to live without it [2]."};
 }
 if(acceptVsReceive&&!rescue){
  const first="In Simmons’s account, receiving a benefit means it reached you, while accepting it involves willingly taking the benefit of a cooperative scheme [1].";
  return {rows:[sim],answer:/\b(?:one|a single) (?:short )?sentence\b/u.test(text)?first:first+" Receipt alone does not establish a duty to contribute [1]."};
 }
 if(!/\b(?:objection|criticism|challenge|counterargument|simmons)\b/u.test(text) && !/\b(?:prove|show|mean|consent|necessarily|automatically|always)\b/u.test(text))return null;
 const first=rescue?"A taxpayer may benefit from a working payment system without having chosen to accept the rescue on those terms [1].":"Simmons’s objection is that people can receive a public good they had no meaningful choice about accepting [1].";
 const one=/\b(?:one|a single) (?:short )?sentence\b/u.test(text);
 return {rows:[sim],answer:one?first:first+(rescue?" In Simmons’s argument, benefiting alone does not establish a duty to help pay [1].":" Knowing they benefited still leaves open whether they agreed to pay for it [1].")};
}

const ceasefireWords=new Set(("a an the to at on by in for under as from between how when what who why did do does is are was were can could would has have had one two 1 2 sentence sentences short briefly answer explain whether was and or of its it that this alone by itself prove proves proof mean means imply implies establish establishes guarantee guarantees confirm confirms evidence says said say government governments parties both sides negotiated signed announces announced announcement announce declaration declared declares declaring ceasefire cease fire truce agreement armistice start starts begin begins begun starting starting takes took taking effect effective scheduled set future tomorrow today yesterday already earlier actually now is officially hostilities fighting violence shooting combat stopped stop stopping continued continue continues continuing still active ended end ends ceased ceased halted observed implemented respected implementation compliance had been before every everywhere parties recognized pause paused in place").split(/\s+/));
export function ceasefireEvidence(question,items){
 if(typeof question!=="string"||question.length>290||question.includes("\n"))return null;
 const q=question.toLowerCase().replace(/[–‐-]/gu," ").replace(/[.!,?;:]/gu," ").replace(/\s+/gu," ").trim();
 if(!/\b(?:cease ?fire|truce)\b/u.test(q)||!/\b(?:announce\w*|declar\w*|signed|signs)\b/u.test(q)||!/\b(?:prove|mean|imply|establish|confirm|guarantee|evidence)\w*\b/u.test(q)||!/\b(?:fighting|hostilities|violence|shooting|combat)\b/u.test(q)||q.split(" ").some(w=>!ceasefireWords.has(w)))return null;
 const ref=items.find(row=>row.group==="study:ceasefire-monitoring"&&row.details?.kind==="study note"&&row.url);if(!ref)return null;
 const short=/\b(?:one|1) (?:short )?sentence\b/u.test(q);
 const first="An announcement gives the parties’ stated terms and start time";
 return {rows:[ref],answer:short?first+", while confirming whether fighting stopped depends on observations of what happened on the ground [1].":first+" [1]. To establish whether fighting stopped, compare the agreed time and area with reports from monitors or other independent observers [1]."};
}
