const names = [
  ["fdic", ["us","usa","united states","united states of america","america"]],
  ["eu-deposits", ["eu","european union"]],
  ["uk-deposits", ["uk","united kingdom","britain"]],
  ["canada-deposits", ["canada"]], ["singapore-deposits", ["singapore"]],
  ["hk-deposits", ["hong kong"]], ["india-deposits", ["india"]], ["japan-deposits", ["japan"]],
  ["vn-deposits", ["vietnam","viet nam"]], ["australia-deposits", ["australia"]],
  ["brazil-deposits", ["brazil","brasil"]], ["mexico-deposits", ["mexico"]],
  ["za-deposits", ["south africa"]]
];
const countries = new Map(names.flatMap(([id,aliases]) => aliases.map(name=>[name,id])));
const agencies = new Map([
  ["fdic","fdic"], ["fdic insurance","fdic"], ["sipc","sipc"], ["sipc protection","sipc"],
  ["cdic","canada-deposits"], ["dicgc","india-deposits"], ["ipab","mexico-deposits"],
  ["uk deposit protection","uk-deposits"], ["uk investment protection","uk-investments"],
  ["eu investor compensation","eu-investors"], ["eu deposit insurance","eu-deposits"]
]);
const pairTerms = "(?:deposit insurance|deposit protection|bank deposit insurance|ordinary deposit coverage|deposit insurance limits|deposit protection limits|deposit guarantee limits)";
const comparison = new RegExp("^(?:compare|contrast|what(?:'s| is) the difference (?:in|between)|how does) "+pairTerms+" (?:in|between) (.+?) (?:and|versus|vs|with|differ from(?: that in)?) (.+)$","u");
const singles = [
  new RegExp("^(?:what(?:'s| is)|explain|how does) (?:the )?(?:standard |ordinary |current )?"+pairTerms+"(?: (?:work|limit|cap))? (?:in|for) (.+)$","u"),
  /^(?:what(?:'s| is) (?:the )?|explain (?:the )?)(?:standard |ordinary |current )?(?:bank )?deposit (?:insurance|guarantee|protection) (?:limit|cap|ceiling) (?:in|for) (.+)$/u,
  /^how much (?:of (?:a|an ordinary|an eligible) (?:savings |bank )?deposit |money )?is (?:insured|protected|covered)(?: (?:by deposit insurance|at (?:a|one) (?:member |insured )?bank))? in (.+)$/u
];
function normalize(input) {
  return input.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/’/gu,"'")
    .replace(/\bu\.\s*s\.(?:\s*a\.)?/gu,"us").replace(/\bu\.\s*k\./gu,"uk")
    .replace(/^(?:please|can you|could you) +/u,"").replace(/[.!?]+$/u,"").replace(/\s+/gu," ").trim();
}
function key(text) {
  return text.replace(/^(?:the|in the|in) /u,"").trim();
}
// Match complete study questions. A balance, bank name, exchange rate, ownership
// category or historical date needs additional evidence and a different answer.
export function depositEvidence(question, items) {
  if (!Array.isArray(items) || typeof question!=="string" || question.length>220 || /[\r\n]/u.test(question)) return null;
  const q=normalize(question); let ids, marketLoss=false;
  const pair=q.match(comparison);
  if(pair) ids=pair.slice(1).map(name=>countries.get(key(name)));
  if(!ids){
    const named=q.match(/^(?:(?:compare|contrast|distinguish between|what(?:'s| is) the difference between) (.+?) (?:and|versus|vs|with) (.+)|how (?:does|do) (.+?) differ from (.+)|(.+?) (?:versus|vs) (.+))$/u);
    if(named) ids=named.slice(1).filter(Boolean).map(name=>agencies.get(key(name)));
  }
  if(!ids){
    const one=singles.map(regex=>q.match(regex)).find(Boolean);
    if(one) ids=[countries.get(key(one[1]))];
  }
  if(!ids && /^(?:does|will|would|can) sipc (?:insurance |protection )?(?:cover|reimburse|pay for|protect (?:me |investors )?(?:against|from)) (?:(?:a|the|my|ordinary) )?(?:drop (?:in|of) (?:a |the |my )?(?:stock price|share price|stock's price|stock market)|fall in (?:the )?stock market|investment losses (?:from|due to) falling prices|decline in market value|(?:ordinary )?market losses|falling share prices)$/u.test(q)){
    ids=["sipc"]; marketLoss=true;
  }
  if(!ids || ids.some(id=>!id) || new Set(ids).size!==ids.length) return null;
  const rows=ids.map(id=>items.find(row=>row.group==="study:"+id && row.details?.kind==="study note" && row.url?.startsWith("https://") && row.details.concepts?.[0]?.definition));
  if(rows.some(row=>!row))return null;
  const dates=new Set(rows.map(row=>String(row.date||"").match(/^\d{4}-\d{2}-\d{2}/u)?.[0]));
  if(dates.size!==1 || dates.has(undefined))return null;
  const lines=rows.map((row,i)=>row.details.concepts[0].definition+" ["+(i+1)+"]");
  if(marketLoss)lines[0]="No. "+lines[0];
  return {rows,answer:lines.join("\n\n")+"\n\nSource checked "+[...dates][0]+"."};
}

// Insurance can give people access to covered balances before the receivership has finished.
const continuityTerms=new Set(("a an the how why can could does do did would something someone some if when even though while although and or in at to from for of under on during after before all remain still " +
 "us american federal fdic government authorities state bank banks banking failed failing failure fails closed closing rescue resolution resolve system their its this that shareholders shareholder stockholders stockholder owners owner equity stock shares " +
 "household households family families individuals people clients customers customer depositors depositor they them their insured uninsured balances deposits deposit account accounts checking payment payments services pay paying bills rent wages groceries access get regain use money savings allow able using " +
 "keep keeps keeping ensure ensuring get gets protect protected protecting without saving save rescuing shield bail bailing out lose losing lost loss losses bearing bear absorb absorbed absorbing take absorbs first last line queue ranked ranks rank " +
 "what happens happened possible because comes come goes go first priority distribute distributed among paid payout proceeds claim claims creditors collect recover invest investment investments capital receive receives recoveries understand as assured " +
 "in one two three brief short clear simple sentence sentences explain tell me please briefly answer concise for example everyday english sources source cite references give reason sentence only is are it they could both happen so ahead behind whether instead").split(" "));
export function bankPaymentContinuity(question,items){
 const q=String(question||"").trim().toLowerCase().replace(/u\.s\.?/g,"us").replace(/['’]s\b/g,"").replace(/[?.!,;:]/g," ");
 if(!q || q.length>380 || /\d|\n/.test(q))return null;
 const words=q.match(/[\p{L}-]+/gu)||[];
 if(words.some(word=>!continuityTerms.has(word)))return null;
 const saver=/\b(?:depositors?|deposits?|customers?|account holders?|households?|famil(?:y|ies))\b/.test(q);
 const owner=/\b(?:shareholders?|stockholders?|bank owners?|equity)\b/.test(q);
 if(!saver||!owner||!/\b(?:banks?|banking|fdic|deposits?)\b/.test(q))return null;
 if(!/\b(?:access|pay(?:ing)?|protect(?:ing|ed)?|rank(?:ed|s)?|priority|first|last|paid|lose|loss(?:es)?)\b/.test(q))return null;
 const note=group=>items.find(r=>r.group==="study:"+group && r.details?.kind==="study note");
 const payment=note("fdic-access"),priority=note("receiver-priority");
 if(!payment||!priority)return null;
 const one=/\bone (?:short |clear |simple )?sentence\b/.test(q);
 if(/\buninsured\b/.test(q))return {rows:[payment,priority],answer:one?"The U.S. FDIC protects insured balances [1], while recovery on uninsured deposits depends on available assets and those depositors rank ahead of shareholders [2].":"In an ordinary U.S. bank failure, the FDIC protects insured balances [1]. Uninsured deposit claims rank ahead of shareholders, but recovery depends on what the failed bank’s assets can pay [2]."};
 const ranking=/\b(?:first|last|paid|rank(?:ed|s)?|priority)\b/.test(q);
 if(ranking)return {rows:[priority,payment],answer:one?"Shareholders are last in line for the proceeds of a failed U.S. bank, so their investment can be lost even when insured depositors regain access to their money [1][2].":"Shareholders receive whatever remains after higher-ranking claims, so they can lose their investment even when depositors are paid [1]. In the U.S., the FDIC can transfer or pay insured deposits while it continues resolving the failed bank [2]."};
 return {rows:[payment,priority],answer:one?"The U.S. FDIC can transfer or pay insured deposits so families can cover bills [1], while shareholders can lose their investment if the bank’s assets fall short [2].":"In a U.S. bank failure, the FDIC can transfer insured deposits to another bank or pay customers directly, giving them access to money for bills [1]. Shareholders have a claim on what remains and can lose their investment [2]."};
}
