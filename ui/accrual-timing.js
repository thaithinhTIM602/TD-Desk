// A completed service and a single full payment supply the dates for this worked
// example. Deposits, discounts, partial performance and tax questions need more information.
const months="January|February|March|April|May|June|July|August|September|October|November|December";
const amount="(?:[$€£¥](?:0|[1-9]\\d{0,2}(?:,\\d{3})+|[1-9]\\d*)(?:\\.\\d{1,2})?)";
const subject="(?:a|the|an) (?:contractor|consultant|business|company|firm|freelancer|tutor|agency|designer|mechanic|accountant)";
const fulfilled="(?:earned ("+amount+") (?:for (?:the |its )?(?:work|services?|project)(?: completed| provided| performed)? )?(?:in|during) ("+months+")|(?:completed|provided|performed) (?:a |the |its )?("+amount+") (?:job|project|service|of (?:work|services)) (?:in|during) ("+months+"))";
const received="(?:received|collected|got) (?:the |its |full )?(?:cash|payment|money|full payment) (?:in|during) ("+months+")";
const orderA=new RegExp("^"+subject+" "+fulfilled+"[, ]+(?:and |but |then |and then )?(?:(?:it|they) )?"+received+"$","iu");
const orderB=new RegExp("^"+subject+" "+received+"[, ]+(?:and |but |then |and then )?(?:(?:it|they) )?"+fulfilled+"$","iu");
const tasks=/^(?:explain (?:in (?:one|a single) (?:short )?sentence )?how (?:the|its) timing differs|when (?:is|was|should|does) (?:the |it )?(?:revenue|company|business) (?:be |recognize |record )?(?:recorded|recogniz(?:ed|e)|revenue)(?: and (?:when (?:is|was) )?(?:the )?cash (?:received|collected))?|(?:in )?which months? (?:show|record|include)s? (?:the )?revenue and (?:the )?cash(?: (?:receipt|payment))?|when (?:should (?:it|the company) recognize|did it earn) (?:the )?revenue(?: and (?:when did it )?(?:receive|collect) (?:the )?cash)?)$/iu;
const title=s=>s[0].toUpperCase()+s.slice(1).toLowerCase();
export function accrualTiming(question,items) {
 if(typeof question!=="string" || question.length>330 || !Array.isArray(items))return null;
 const q=question.trim().replace(/[?!]$/u,"").replace(/\.$/u,"");
 const pieces=q.split(/\.\s+(?=[\p{L}])/u);
 if(pieces.length!==2 || !tasks.test(pieces[1]))return null;
 const first=orderA.exec(pieces[0]),second=first ? null : orderB.exec(pieces[0]);
 if(!first&&!second)return null;
 const value=first ? first[1]||first[3] : second[2]||second[4];
 const earned=title(first ? first[2]||first[4] : second[3]||second[5]);
 const cash=title(first ? first[5] : second[1]);
 const row=items.find(r=>r.group==="study:revenue-control"&&r.details?.kind==="study note"&&r.url?.startsWith("https://"));
 if(!row)return null;
 const answer=earned===cash ? "Under accrual accounting, both the "+value+" of revenue and the cash receipt belong in "+earned+" [1]." :
  "Under accrual accounting, record "+value+" of revenue in "+earned+" when the service was provided and the cash receipt in "+cash+" [1].";
 return {rows:[row],answer};
}
