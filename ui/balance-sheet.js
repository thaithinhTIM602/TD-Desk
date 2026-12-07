// A recognized loan loss and new ordinary borrowing are separate balance-sheet entries.
const money = String.raw`[$£€¥]\s*(?:\d{1,3}(?:,\d{3})+|\d{1,12})(?:\.\d{1,6})?(?:\s+(?:thousand|million|billion))?(?![\d.]\d|[a-z])`;
const lossPatterns=[
  String.raw`\b(?:loses?|lost)\s+(${money})\s+(?:on|from)\s+(?:a |its |the )?(?:bad |impaired |commercial )?loans?\b`,
  String.raw`\b(?:writes? down|wrote down|marks? down)\s+(?:a |its |the )?(?:bad |impaired )?loan\s+by\s+(${money})`,
  String.raw`\b(?:a |recognizes? a |takes? a )?loan loss\s+of\s+(${money})`,
  String.raw`\b(?:recognizes?|recognized|takes?|took|suffers?|suffered)\s+(?:a |an )?(${money})\s+(?:loan loss|loss on (?:a |an |its )?(?:bad |impaired )?loan)\b`
].map(pattern=>new RegExp(pattern,"i"));
const borrowPatterns=[
  String.raw`\b(?:borrows?|borrowed)\s+(${money})`,
  String.raw`\b(?:takes? out|took out|receives?|received)\s+(?:a |an )?(${money})\s+(?:(?:new|secured|cash) )?loan\b`
].map(pattern=>new RegExp(pattern,"i"));
const words=new Set(("a an the this its it their they i we us u s bank banking commercial company firm business lender " +
  "recognizes recognize recognized takes take took suffers suffered loses lose lost borrowed borrow borrows borrowing " +
  "bad impaired loans loan loss losses write writes wrote down mark marks then on from by of after subsequently before and " +
  "receives receive received new secured ordinary cash debt financing money out against pledged collateral as with " +
  "has have does do did is was will would how what much happens happened change changed doing so to equity " +
  "restore restored recover recovered replaces replace capital owners shareholders book assets liabilities balance sheet " +
  "why explain using use in one two 1 2 single short brief sentence sentences give answer question at all " +
  "assume other items unchanged all else equal holding everything constant simple simplified please if").split(" "));
const find=(q,patterns)=>patterns.map(p=>p.exec(q)).find(Boolean);
function facts(text) {
  const parts=text.toLowerCase().trim().split(/\s+(?=thousand\b|million\b|billion\b)/);
  const amt=parts[0].replace(/\s|,/g,""),[whole,dec=""]=amt.slice(1).split(".");
  const scale={thousand:1000n,million:1000000n,billion:1000000000n}[parts[1]]||1n;
  return {unit:amt[0],value:(BigInt(whole)*1000000n+BigInt(dec.padEnd(6,"0")))*scale,
    text:text.trim().replace(/^([$£€¥])\s+/,"$1").replace(/\s+/g," ")};
}
const amountRegex=()=>new RegExp(money,"gi");
function formatted(value,unit) {
  const whole=value/1000000n,frac=(value%1000000n).toString().padStart(6,"0").replace(/0+$/,"");
  return unit+whole.toLocaleString("en-US")+(frac?"."+frac:"");
}
// A bank can be a lender or a borrower. Only answer a single receipt whose role is explicit.
function singleReceipt(q,original,items){
 if(!/\bbank\b/.test(q)||!/\b(?:entry|entries|liabilit(?:y|ies)|balance[- ]sheet|equity|bookkeeping|debit|credit)\b/.test(q))return null;
 const borrow=/\b(?:a|the|my|our) (?:commercial )?bank (?:borrows?|borrowed|takes? out|took out|receives? (?:a |an )?loan of)\b/.test(q);
 const deposit=/\b(?:a|the) (?:customer|depositor) (?:deposits?|deposited)\b/.test(q)||
  /\b(?:a|the) bank receives? (?:a[n]? )?(?:cash |customer )?deposit\b/.test(q);
 if(borrow===deposit)return null;
 const numbers=[...original.matchAll(amountRegex())];
 if(numbers.length!==1)return null;
 const amount=facts(numbers[0][0]);if(amount.value<=0n)return null;
 const vocabulary=new Set(("a an in on of at the my our from another commercial central its bank banks banking customer depositor deposits deposited receives receive deposit " +
  "borrows borrow borrowed borrowing lender cash money funds loan out took takes secured unsecured by " +
  "balance sheet balance-sheet liability liabilities equity matching bookkeeping entry entries debit credit asset assets " +
  "how what does did it create creates make makes record records increases increase changes change with which is are " +
  "give explain one single short brief sentence please and to both happens matching corresponding go goes ordinary if " +
  "account accounts use for answer new").split(" "));
 const words=q.replace(amountRegex()," ").replace(/[-.,:?!“”"'’]/g," ").trim().split(/\s+/);
 if(words.some(w=>w&&!vocabulary.has(w)))return null;
 const r=items.find(x=>x.group==="study:borrowed-funds"&&x.url);
 if(!r)return null;
 const text=borrow?"borrowings owed to the lender":"customer deposits owed to the depositor";
 if(/\b(?:debit|credit|bookkeeping)\b/.test(q))return {rows:[r],answer:"Debit cash and credit "+text+" by "+amount.text+" each [1]."};
 return {rows:[r],answer:"Cash and "+text+" each rise by "+amount.text+", leaving the bank’s equity unchanged [1]."};
}

export function bankEquityEvidence(question,items){
  if(typeof question!=="string"||question.length>410||question.includes("\n"))return null;
  const q=question.toLowerCase().replace(/[’‘]/g,"'").replace(/\bu\.s\./g,"us");
  const receipt=singleReceipt(q,question,items);
  if(receipt)return receipt;
  if(!/\b(?:equity|capital)\b/.test(q) || !/\b(?:borrow\w*|takes? out|took out|receiv\w*)\b/.test(q) ||
    !/\b(?:loan|loans)\b/.test(q) || !/\b(?:loss|lost|loses?|writes? down|wrote down|marks? down)\b/.test(q))return null;
  const corpus=q.replace(amountRegex()," ").replace(/[,.?!:']/g," ").split(/\s+/);
  if(corpus.some(w=>w&&!words.has(w)))return null;
  const sheet=items.find(r=>r.group==="study:bank-equity"&&r.details?.kind==="study note"&&r.url);
  if(!sheet)return null;
  const all=[...question.matchAll(amountRegex())],lossMatch=find(question,lossPatterns),loanMatch=find(question,borrowPatterns);
  const terse=/\b(?:one|single|1) (?:short |brief )?sentence\b/i.test(question);
  if(!all.length){
    if(!/\b(?:borrow\w* (?:new )?(?:cash|money)|new borrowing)\b/.test(q)||
       !/\b(?:equity|capital) (?:lost (?:on|from)|loss)|\bloan loss\b|\bloss on (?:a |the )?(?:bad )?loan\b/.test(q))return null;
    return {rows:[sheet],answer:"Borrowing adds equal amounts of cash and debt, so the equity lost on the loan stays lost [1]."};
  }
  if(all.length!==2 || !lossMatch || !loanMatch || q.includes("before") ||
     (question.match(/\b(?:borrows?|borrowed|takes? out|took out|receives?|received)\b/gi)||[]).length!==1) return null;
  const loss=facts(lossMatch[1]),loan=facts(loanMatch[1]);
  if(loan.unit!==loss.unit || loss.value===0n || loan.value===0n)return null;
  const equity="Equity fell by "+loss.text;
  if(terse) return {rows:[sheet],answer:equity+" because the loan loss reduced assets, while borrowing "+loan.text+" increased cash and debt equally [1]."};
  const diff=loan.value-loss.value;
  const assets=diff===0n?"total assets end where they started":"total assets end "+formatted(diff>0n?diff:-diff,loan.unit)+(diff>0n?" higher":" lower");
  return {rows:[sheet],answer:equity+". The write-down reduced assets by "+loss.text+". Borrowing "+loan.text+" added equal amounts of cash and debt, so "+assets+" and equity stays "+loss.text+" below its starting level [1]."};
}
