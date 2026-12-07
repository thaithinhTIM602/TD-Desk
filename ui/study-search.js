// Rank bundled study passages by the distinctiveness of their words in this collection.
// Current reports never enter this index. Their publication and capture dates are handled separately.
const stop=new Set(("a an the at to with and or in on for of its it is are be been by that this these those has have had " +
  "you your yours i he she they them us we as when why can could would want wants what which does do did how there their " +
  "where who than then some all still may might even so will was were one two explain should tell me could means " +
  "mean necessarily itself also if whenever show give saying question some another other both really get gets when " +
  "after before time using use according keep concise short from example our very during versus around first about please carefully briefly basically actually simply conclusion conclusions wording paragraph paragraphs answer answers").split(" "));
// Inflections common in the publisher material; keep terms such as 'deficit' and 'debt' distinct.
const equivalents=[
 ["freeze","frozen","freezing","freezes","froze"],["stockholder","stockholders","shareholder","shareholders"],
 ["claim","claims","claimant","claimants"],["fail","failure","failures","failed","fails"],["distribute","distributes","distributed","distribution","distributions"],
 ["borrow","borrowing","borrowed","borrows"],["lend","lending","lent","lends"],["loan","loans"],
 ["buy","bought","buys","purchasing"],["sell","sells","selling","sold"],["sale","sales"],
 ["receive","receives","received","recipient"],["withdraw","withdraws","withdrawing","withdrawal","withdrawals"],
 ["invest","invested","investment","investments"],["investor","investors"],["share","shares"],
 ["pay","paying","paid","pays","payment","payments"],["disburse","disbursed","disbursement","disbursements"],
 ["spend","spent","spends","spending","expenditure","expenditures"],["loss","lose","lost","loses","losses"],
 ["authorize","authorized","authorization","authorizing","authorised","authorisation"],
 ["appropriate","appropriation","appropriations","appropriated"],["approve","approves","approved","approval"],
 ["regulate","regulations","regulation","regulatory"],["issue","issues","issuance","issued","issuing"],
 ["list","lists","listed","listing","listings"],["hold","holds","holding"],["deposit","deposits","deposited"],
 ["domestic","domestically","homegrown"],["produce","production","produces","producing","produced"],
 ["producer","producers"],["specialize","specialise","specialization","specialisation","specializing"],
 ["forego","forgo","forgone","foregone","sacrifice","sacrifices","sacrificed"],
 ["rise","rose","rises","rising"],["fall","fell","falls","falling"],["close","closes","closed","closing"],
 ["enact","enacted","enactment"],["effective","effectiveness"],["trade","trades","trading","traded"],
 ["enforce","enforced","enforceable","enforcement"],["insure","insurance","insured"],
 ["eligible","eligibility"],["clear","clearing","cleared"],["settle","settles","settled","settlement","settlements"],
 ["treat","treats","treating","treatment"],["consumer","consumers"],["compensate","compensated","compensation"],
 ["begin","begins","begun","began","beginning"],["liability","liabilities"],["own","owned","owns","ownership"],
 ["weight","weights","weighted","weighting","influence"],["repurchase","repurchases","repurchased","buyback","buybacks"],
 ["select","selection","selected"],["revise","revised","revises","revision","revisions"],
 ["contribute","contributed","contribution","contributions"],["apply","applies","applied","applying","application"]
];
const dictionary=new Map(equivalents.flatMap(list=>list.map(word=>[word,list[0]])));
const scalar = value=>String(value||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
  .replace(/u\.\s*s\.(?:a\.)?/g," us ").replace(/[’']s\b/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
export function studyWords(value){
  const values=scalar(value).split(" ").filter(w=>w.length>1&&!stop.has(w));
  return new Set(values.map(w=>dictionary.get(w)||
    (w.length>5&&w.endsWith("ies")?w.slice(0,-3)+"y":
    w.length>4&&w.endsWith("s")&&!/(?:ss|us|is)$/.test(w)?w.slice(0,-1):w)));
}
// Preserve useful subject distinctions that a word-by-word index would miss.
const concepts=[
 ["sector exposure tariff announcement",/^(?=[\s\S]*\b(?:industry|industries|sectors?)\b)(?=[\s\S]*\b(?:tariffs?|import dut(?:y|ies))\b)(?=[\s\S]*\b(?:react\w*|respond\w*|response|different\w*|expos\w*|impact\w*)\b)/iu],
 ["exchange rate pass-through",/^(?=.*\b(?:retail|stores?|shoppers?|prices?|laptops?|consumers?)\b)(?=.*\b(?:imports?|imported|foreign[- ]made|foreign[- ]priced)\b)(?=.*\b(?:depreciat\w*|appreciat\w*|currenc\w*|exchange rates?)\b)/i],
 ["bank liquidity",/^(?=.*\b(?:bank|lender)\b)(?=.*\b(?:withdraw\w*|customers? want (?:their )?money back)\b)(?=.*\b(?:loan\w*|mortgage\w*)\b)/i],
 ["stock split",/\b(?:each|every) (?:old|existing|outstanding) (?:share|stock).{0,38}\b(?:new|additional) shares?\b/i],
 ["buyback",/\b(?:bought|buys?|buying) back\b/i],
 ["tarp",/\b(?:bank bailout|bailout (?:ceiling|program)|troubled asset relief program)\b/i],
 ["opportunity cost",/\b(?:forgone (?:output|production)|what (?:it|they|each country) gives? up|cost in (?:terms of )?(?:the )?other good)\b/i],
 ["secondary market",/\b(?:previously issued (?:stock|shares|securities)|(?:someone else|another investor)['’]s shares|(?:existing|outstanding) shares (?:on|through) an exchange)\b/i],
 ["survivorship bias",/\b(?:only|just) (?:the )?(?:companies|stocks|firms) (?:that |which )?(?:remain|still exist|survived|are still|did not fail)\b/i],
 ["price weighted",/\b(?:dow jones|the dow)\b/i],
 ["cash flow",/\bcash (?:generated by|from) (?:operations|operating activities)\b/i],
 ["accounts receivable",/\b(?:unpaid (?:customer )?invoices|customers? (?:who )?(?:haven['’]t|ha(?:ve|s) not|had not) (?:yet )?paid|sales? on credit)\b/i]
];
function tagged(value){
  const found=studyWords(value);
  for(const [text,pattern] of concepts)if(pattern.test(value))for(const token of studyWords(text))found.add(token);
  return found;
}
// Deposit and investment protection are jurisdiction-specific. A rule for a different
// country needs a reason to appear, even when policy texts share generic financial words.
const protectionRegions=new Map([
 ["fdic",/\b(?:us|usa|united states|american|fdic)\b/u],["sipc",/\b(?:us|usa|united states|american|sipc)\b/u],
 ["eu",/\b(?:eu|european union|european)\b/u],["uk",/\b(?:uk|united kingdom|british|britain|fscs)\b/u],
 ["canada",/\b(?:canada|canadian|cdic)\b/u],["singapore",/\b(?:singapore|singaporean|sdic)\b/u],
 ["hk",/\b(?:hong kong|hkd|dps)\b/u],["india",/\b(?:india|indian|dicgc|lakh)\b/u],
 ["japan",/\b(?:japan|japanese|yen)\b/u],["vn",/\b(?:vietnam|viet nam|vietnamese|vnd|dong)\b/u],
 ["australia",/\b(?:australia|australian|apra)\b/u],["brazil",/\b(?:brazil|brasil|brazilian|fgc)\b/u],
 ["mexico",/\b(?:mexico|mexican|ipab|udis?)\b/u],["za",/\b(?:south africa|south african|codi)\b/u]
]);
function protectionMatch(group,question){
  const key=group.match(/^study:(fdic|sipc|[a-z]+-(?:deposits|investments|investors))$/u)?.[1];
  const jurisdiction=key&&protectionRegions.get(key.split("-")[0]);
  if(!jurisdiction||jurisdiction.test(question)||/\b(?:worldwide|internationally|around the world|different countries|across countries|which countries)\b/u.test(question))return 1;
  return /\b(?:deposit insurance|deposit protection|investor protection|brokerage protection|deposit guarantee)\b/u.test(question) ? .6 : .24;
}
const cached=new Map();
function indexed(row) {
  const key=row.group+"\n"+row.url;
  const cards=row.details?.concepts||[];
  const signature=row.title+"\n"+row.text+"\n"+(row.details?.tags||[]).join("\t")+"\n"+cards.map(c=>c.definition+" "+(c.example||"")).join("\n");
  const prior=cached.get(key);
  if(prior?.signature===signature)return prior;
  const phrases=[...new Set((row.details?.tags||[]).map(scalar).filter(Boolean))];
  const title=tagged(row.title),body=tagged(row.text),tags=tagged(phrases.join(" "));
  const definitions=tagged(cards.map(c=>c.definition).join(" ")), examples=cards.map(c=>({text:c.example,terms:c.example?tagged(c.example):new Set()})).filter(c=>c.text);
  const rec={signature,title,body,tags,phrases,definitions,examples,vocabulary:new Set([...title,...body,...tags,...definitions])};
  if(cached.size>=512)cached.delete(cached.keys().next().value);
  cached.set(key,rec);return rec;
}
export function outsideStudyTopic(question){
  if(/\b(?:sources?|evidence|research|according to|use (?:the|my) notes|banks?|banking|government|politic\w*|public policy|trade policy|tariffs?|financial|finance|business|currenc\w+|bonds?|shares?|markets?|econom\w+|company|corporate|earnings|accounting|statutes?|legislation)\b/i.test(question))return false;
  const everyday=/\b(?:remove|clean|wash)\b[^.!?]{0,75}\b(?:stain|spilled|spill)\b|\b(?:fix|repair|adjust)\b[^.!?]{0,40}\b(?:bicycle|bike|washing machine|plumbing|dryer|faucet)\b/i.test(question);
  return everyday || /\b(?:translate|dịch)\b/i.test(question) ||
    /\b(?:title|name|plot|idea|write|draft|compose|help)\b[^.!?\n]{0,90}\b(?:fantasy (?:novel|story)|birthday (?:card|text|message)|bedtime story)\b/i.test(question) ||
    /\b(?:write|draft|compose) (?:me )?(?:an? |a couple of )?(?:(?:polite|casual|friendly|quick|short) )*(?:text|message|email|note)\b/i.test(question);
}
export function findStudyReadings(question,items) {
  if(outsideStudyTopic(question))return [];
  const q=tagged(question);
  if(!q.size)return [];
  const clean=" "+scalar(question)+" ";
  // "House" and "president" occur throughout federal legislation. A source
  // about a presidential residence needs an actual building or residence cue.
  const residence=/\b(?:white house|executive mansion|presidential (?:residence|home)|first occupant|presidents? (?:ever )?liv(?:ed|e)|(?:washington|adams) (?:ever )?(?:live|lived|reside|resided|move|moved))\b/iu.test(question);
  const full=items.filter(r=>r.group?.startsWith("study:")&&r.url&&r.text&&(r.group!=="study:first-white-house"||residence)).map(row=>({row,index:indexed(row)}));
  if(!full.length)return [];
  const frequency=new Map();
  for(const {index} of full)for(const w of q)if(index.vocabulary.has(w))frequency.set(w,(frequency.get(w)||0)+1);
  const weight=w=>Math.log(1+(full.length+1)/((frequency.get(w)||0)+.5));
  const scored=[];
  for(const {row,index} of full){
    const matches=[...q].filter(w=>index.vocabulary.has(w));
    const phrases=index.phrases.filter(s=>clean.includes(" "+s+" ")&&studyWords(s).size);
    const exact=phrases.map(s=>[...studyWords(s)].reduce((n,w)=>n+weight(w),0)*(s.includes(" ")?2.5:1.0)).sort((a,b)=>b-a);
    const dominant=matches.some(w=>weight(w)>=2.1&&(index.title.has(w)||index.tags.has(w)));
    const focus=matches.filter(w=>weight(w)>=2);
    if(!(exact[0]>=3 || matches.length>=2 && (dominant || focus.length>=2)))continue;
    let score=(exact[0]||0)+.3*(exact[1]||0);
    for(const w of matches)score+=weight(w)*((index.title.has(w)?2.6:0)+(index.tags.has(w)?1.5:0)+(index.body.has(w)?1:0)+(index.definitions.has(w)?.55:0));
    const distinct=matches.filter(w=>weight(w)>2.3).length;
    score*=1+Math.min(5,distinct)*.055;
    scored.push({row,index,score:score*protectionMatch(row.group,clean)});
  }
  scored.sort((a,b)=>b.score-a.score||a.row.title.localeCompare(b.row.title));
  const minimum=Math.max(7,(scored[0]?.score||0)*.41);
  const wantsExample=/\b(?:example|illustrat(?:e|ion)|real[- ]life|show me how|walk me through)\b/i.test(question);
  return scored.filter(x=>x.score>=minimum).slice(0,3).map(({row,index})=>{
    if(!wantsExample || !index.examples.length)return row;
    const ranked=index.examples.map(item=>({item,score:[...q].reduce((sum,w)=>sum+(item.terms.has(w)?weight(w):0),0)})).sort((a,b)=>b.score-a.score);
    const example=ranked[0];
    // An example authored for the app must keep its own attribution when shown alongside the source summary.
    if(example.score<4 || row.text.includes(example.item.text))return row;
    return {...row,text:row.text+"\nStudy illustration from TD Desk: "+example.item.text};
  });
}
