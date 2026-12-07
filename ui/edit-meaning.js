// Checks are deliberately narrow. Evaluate an explicit claim about the same
// participant and action on both sides of a rewrite, even after sentences move.
const actors = {
  depositor:"depositors?|savers?", shareholder:"shareholders?|stockholders?",
  borrower:"borrowers?", lender:"lenders?", creditor:"creditors?", taxpayer:"taxpayers?",
  bank:"banks?", student:"students?", school:"schools?", employee:"employees?|workers?",
  buyer:"buyers?|purchasers?", seller:"sellers?", regulator:"regulators?", government:"governments?"
};
const action = {
  lose:"los(?:e|es|t)|bear(?:s)? (?:the |a |some )?loss(?:es)?|absorb(?:s)? (?:the |a |some )?loss(?:es)?",
  recover:"recover(?:s|ed)?|recoup(?:s|ed)?|get(?:s)? (?:their|the|its) money back|be repaid",
  pay:"pay(?:s)?|paid", receive:"receiv(?:e|es|ed)", repay:"repay(?:s)?|repaid",
  protect:"protect(?:s|ed)?|be protected", approve:"approv(?:e|es|ed)"
};
const actorNames=Object.entries(actors).map(([name,forms])=>[name,new RegExp("^(?:"+forms+")$","i")]);
const actionNames=Object.entries(action).map(([name,forms])=>[name,new RegExp("^(?:"+forms+")$","i")]);
const modal="may|might|could|can|will|would|must|shall|should|did|does|do|were|was|are|is|have to|has to";
const words="(?:(?:still|also|then|ultimately|even|always|definitely|possibly|never|not|fully|eventually)\\s+)*";
const roleAction=new RegExp("\\b("+Object.values(actors).join("|")+")\\s+"+words+"(?:("+modal+")\\s+)?("+words+")("+Object.values(action).join("|")+")\\b","giu");
function claims(text) {
  const out=new Map();
  const expanded=text.toLowerCase().replace(/[’']/gu,"'").replace(/\bwon't\b/gu,"will not").replace(/\bcan't\b|\bcannot\b/gu,"can not").replace(/n['’]t\b/gu," not");
  for (const m of expanded.matchAll(roleAction)) {
    const actor=actorNames.find(([,re])=>re.test(m[1]))?.[0], verb=actionNames.find(([,re])=>re.test(m[4]))?.[0];
    if(!actor||!verb)continue;
    const key=actor+"/"+verb, marker=m[2]||"";
    const degree=/^(?:may|might|could|can)$/i.test(marker)?"possible":
      /^(?:will|shall)$/i.test(marker)?"will":
      /^(?:must|have to|has to)$/i.test(marker)?"required":marker==="should"?"advice":marker==="would"?"conditional":"stated";
    const negative=/\b(?:never|not)\b/.test(m[0]);
    const val=degree+"/"+negative;
    const previous=out.get(key);
    out.set(key,previous===undefined||previous===val?val:"ambiguous");
  }
  return out;
}
const necessary=/\b(?:only (?:if|when|after|once|with)|only on condition|is (?:a )?(?:prerequisite|necessary condition)|(?:depends|is conditional|is contingent) (?:on|upon)|requires?|required (?:before|for|to)|(?:must|has to|have to) .{1,70} (?:before|in order to)|to (?:receive|get|qualify for|obtain) .{1,85}, .{1,55}(?:must|ha[sv]e? to|needs? to))\b/iu;
export const preservesRequirement=(source,edit)=>necessary.test(source) && necessary.test(edit);
const positiveIf=/\bif\b[^.!?]{1,160},\s*(?:then\s+)?[^.!?]{0,80}\b(?:will|shall|guarantees?|automatically|always)\b|\b(?:will|shall|always|automatically)\b[^.!?]{0,90}\bif\b/iu;
const proposed=/\b(?:draft|propos(?:e[sd]?|al)|planned|scheduled|announced plans?)\b/i;
const inForce=/\b(?:is|was|are|were) (?:already |now )?(?:in (?:force|effect)|legally binding|live)|\b(?:has|have|had) (?:already )?(?:taken effect|gone live|become law)|\b(?:took effect|became law|went live)\b/i;
function affirmativeEffect(text) {
  return text.split(/[,;.!?\n]|\bbut\b/iu).some(clause=>inForce.test(clause) &&
    !/\b(?:no|not|never|before|if|whether|when|unless|until|once|verify|determine|show|establish|evidence)\b/i.test(clause));
}
// Only compare explicit roles for the same stated number. Two clauses can move
// in a copyedit without changing a fact; ambiguous repeated values are left alone.
const motionTokens={rise:"rose|risen|rise|rises|grew|grown|grows?|increas(?:e|es|ed)|climb(?:s|ed)?",fall:"fell|fallen|falls?|shrank|shrunk|drop(?:s|ped)?|declin(?:e|es|ed)|decreas(?:e|es|ed)"};
const movePattern=new RegExp("\\b("+motionTokens.rise+"|"+motionTokens.fall+")\\s+(?:(?:slightly|sharply|gradually|steadily)\\s+)?(from|to|by)\\s+(?:[A-Z]{3}\\s+|[$€£¥])?([+−-]?\\d+(?:[.,]\\d+)*)","giu");
const goesUp=new RegExp("^(?:"+motionTokens.rise+")$","iu");
function movements(text){
 const map=new Map();
 const add=(value,tag)=>{const old=map.get(value);map.set(value,old&&old!==tag?"ambiguous":tag);};
 for(const m of text.matchAll(movePattern)){
  const polarity=goesUp.test(m[1])?"rise":"fall";
  add(m[3],polarity+"/"+m[2].toLowerCase());
  if(m[2].toLowerCase()==="from"){
   const tail=text.slice(m.index+m[0].length).match(/^(?:%|\s+(?:percentage points?|percent|basis points?|bps|million|billion|trillion))?\s+to\s+(?:[A-Z]{3}\s+|[$€£¥])?([+−-]?\d+(?:[.,]\d+)*)/iu);
   if(tail)add(tail[1],polarity+"/to");
  }
 }
 return map;
}
function measureKinds(text){
 const out=new Map();
 for(const m of text.matchAll(/\b(real|nominal|annual|quarterly|monthly)\s+(GDP|gross domestic product|interest rates?|wages?|returns?|inflation(?: rate)?|income|earnings|sales|revenue|output|growth)\b/giu)){
  const key=m[2].toLowerCase().replace("gross domestic product","gdp").replace(/s$/u,"");
  const dimension=/^(?:real|nominal)$/iu.test(m[1])?"price basis":"frequency";
  const id=key+"|"+dimension,val=m[1].toLowerCase(),old=out.get(id);
  out.set(id,old&&old!==val?"ambiguous":val);
 }
 return out;
}
function conflictingPair(original,revised){
 for(const [key,v] of original){const next=revised.get(key);if(next&&v!=="ambiguous"&&next!=="ambiguous"&&v!==next)return true;}
 return false;
}
// An issuer's share price can fall regardless of whether a particular customer owns shares.
const humanRole=/\b(?:customers?|depositors?|account holders?|famil(?:y|ies)|households?|borrowers?|taxpayers?|employees?|workers?|students?|pensioners?)\b/iu;
const issuerShares=/\b(?:shares?|stock|equity) (?:in|of) (?:an? |the |their |his |her |our |my )?(?:banks?|compan(?:y|ies)|firms?|employers?|business(?:es)?)\b|\b(?:bank|company|firm|employer|business)(?:['’]s)? (?:share prices?|stock prices?|stock|shares?|equity)\b/iu;
const claimedShares=/\b(?:their|his|her|my|our|your|customer['’]s|customers['’]|depositor['’]s|depositors['’]|family['’]s|account holder['’]s|employee['’]s) (?:own |remaining |ordinary |common |bank |company |employer |listed |equity )*(?:shares?|stock(?:holdings)?|equity stake)\b/iu;
const existingOwnership=/\b(?:shareholders?|stockholders?|stock ownership|stock options?|equity stakes?|equity holdings?|employee shares?)\b|\b(?:own(?:s|ed|ing)?|hold(?:s|ing)?|held|buy(?:s|ing)?|bought|sold|selling|inherited) (?:[\p{L}’'-]+ ){0,5}(?:shares?|stock)\b|\b(?:shares?|stock) (?:(?:is|are|was|were|had been|have been) )?(?:owned|held|bought|inherited) by\b/iu;
function inventsShareholder(before,after){
 return humanRole.test(before) && issuerShares.test(before) && claimedShares.test(after) &&
   !claimedShares.test(before) && !existingOwnership.test(before);
}
export function editMeaningChange(before,after) {
  if(inventsShareholder(before,after))return "The draft identifies the issuer of the shares. Leave ownership open unless the original says who holds them.";
  if(/\d/u.test(before)&&conflictingPair(movements(before),movements(after)))return "Keep the direction, starting value, ending value and size of each change.";
  if(conflictingPair(measureKinds(before),measureKinds(after)))return "Keep the original economic measure and its reporting frequency.";
  if(necessary.test(before)&&!necessary.test(after)&&positiveIf.test(after))
    return "Keep the requirement. Meeting a necessary condition alone does not guarantee the outcome.";
  if(proposed.test(before)&&!affirmativeEffect(before)&&affirmativeEffect(after))
    return "A proposal or scheduled action cannot become an event that has already happened.";
  const original=claims(before), revised=claims(after);
  for(const [key,x] of original){
    const y=revised.get(key);
    if(!y||x==="ambiguous"||y==="ambiguous"||x===y)continue;
    const [oldForce,oldNo]=x.split("/"),[newForce,newNo]=y.split("/");
    if(oldNo!==newNo || oldForce!==newForce)
      return "Keep the original level of certainty and negation for what the "+key.split("/")[0]+" does.";
  }
  return "";
}
// This reversible change puts the main point first when a model echoes a short
// concessive sentence. Leave quotes, citations and complicated punctuation alone.
export function clearerConcession(text) {
  if(text.length>420 || /[\n;:“”"()[\]{}]/u.test(text))return "";
  const m=text.trim().match(/^(even if|even though|although)\s+([^,.!?]{3,180}),\s*([^,.!?]{4,200})([.!]?)$/iu);
  if(!m)return "";
  const subordinate=m[2].replace(/^(The|A|An|We|They|He|She|It|Our|My|Their|This|That)\b/u,word=>word.toLowerCase());
  let main=m[3].replace(/^\p{Ll}/u,ch=>ch.toUpperCase());
  main=main.replace(/\b(lose|loses|lost) (their|his|her|my|our) investment\b/gu,(_m,verb,who)=>verb+" the money "+({their:"they",his:"he",her:"she",my:"I",our:"we"})[who]+" invested");
  const join=m[1].toLowerCase()==="although"?"even though":m[1].toLowerCase();
  return main+" "+join+" "+subordinate+(m[4]||".");
}
