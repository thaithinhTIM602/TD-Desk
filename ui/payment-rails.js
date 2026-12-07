function note(items,slug){
 return items.find(row=>row.group==="study:"+slug&&row.details?.kind==="study note"&&row.url);
}
const exchange=/\b(?:stock|securities|equity) (?:exchange|exchanges|market|markets)|\b(?:nasdaq|nyse|stock orders?|stock trad(?:e|es|ing)|exchange[- ]traded)\b/iu;
const payments=/\b(?:bank (?:payment|transfer|wire)s?|banking system|wire transfers?|payment (?:rail|network|service|system|settlement)s?|instant payments?|fednow|fedwire|TIPS instant|TARGET Instant Payment Settlement)\b/iu;
const outOfScope=/\b(?:fees?|costs?|prices?|pricing|fraud|sanctions?|refunds?|chargebacks?|translat\w*|rewrit\w*|summari[sz]\w*|news|announc\w*|histor\w*|forecast\w*|forecast|limits?|deadline|cutoffs?|financial statements?|how many|who (?:runs|owns|operates|invented)|tax|bank holidays? (?:in|on)|open an account|sign up|enrol\w*|enroll\w*|eligible countries)\b/iu;
const schedule=/\b(?:matching|match|matched|settle|settles|settled|settlement|sessions?|24[ /-]?7|23[/-]5|hours?|overnight|round the clock|around the clock|weekends?|same time|at the same time|late[- ]night|timetables?)\b/iu;
export function paymentEvidence(q,items){
 if(typeof q!=="string"||q.length>370||q.includes("\n")||!payments.test(q)||!schedule.test(q)||outOfScope.test(q)||/\b(?:my account|my payment|sent my|received my|how (?:much|long)|cutoff on|right now|has .*arrived|chargeback|refund|yesterday|exchange rate|price target|by [\d:]|at [\d:])\b/iu.test(q))return null;
 const now=note(items,"fednow-hours"),wire=note(items,"fedwire-finality"),tips=note(items,"tips-instant");
 if(exchange.test(q)&&/\b(?:same|mean|means|imply|implies|change|changes|changing|because|automatically|also|linked|difference|even though|independent|affect|affects|guarantee)\b/iu.test(q)){
  if(/\b(?:euro area|eurozone|European Union|\bEU\b|TIPS)\b/iu.test(q)&&!/(?:US|U\.S\.|FedNow|NYSE|Nasdaq)/u.test(q)){
   const market=note(items,"settlement-eu");if(!tips||!market)return null;
   return {rows:[market,tips],answer:"A stock market’s trading session determines when orders can match, while securities settlement follows the market’s own cycle [1]. TIPS settles eligible instant payments in central bank money around the clock [2]."};
  }
  if(/\b(?:Japan|China|Viet ?Nam|Korea|UK|Canada|Brazil|India|Australia|Singapore|Hong Kong|Africa|Mexico|Taiwan)\b/iu.test(q))return null;
  const market=note(items,"settlement");if(!now||!market)return null;
  if(/\bfedwire\b/i.test(q)&&wire)return {rows:[market,wire],answer:"An exchange match executes a securities trade, and settlement follows that market’s cycle [1]. Fedwire Funds settles participating institutions’ transfers under its own operating schedule [2]."};
  return {rows:[market,now],answer:"An exchange match executes a trade, and most U.S. stock trades settle the next business day [1]. Bank transfers follow their own system’s schedule, such as FedNow’s round-the-clock service [2]."};
 }
 if(now&&wire&&/\bFedNow\b/iu.test(q)&&/\bFedwire\b/iu.test(q)&&/\b(?:both|compare|difference|same|always|hours|24[ /-]?7)\b/iu.test(q)){
  return {rows:[now,wire],answer:"FedNow accepts eligible instant payments around the clock, including weekends and holidays [1]. Fedwire Funds settles individual transfers in real time during its own operating hours [2]."};
 }
 if(tips&&/\b(?:TIPS|TARGET Instant Payment Settlement)\b/iu.test(q)&&/\b(?:instant payments?|payment (?:service|system|settlement)|central bank money|eurosystem|euro area|eurozone|TARGET Instant Payment Settlement)\b/iu.test(q)&&/\b(?:ever close|weekends?|holidays?|24[ /-]?7|every day|hours?|overnight|round the clock|real[- ]time|finality|irrevocable)\b/iu.test(q))return {rows:[tips],answer:"TIPS provides final, real-time settlement in central bank money for eligible instant payments, around the clock every day [1]."};
 if(now&&/\bFedNow\b/i.test(q)&&/\b(?:weekends?|holidays?|24[ /-]?7|every day|hours?|overnight)\b/i.test(q))return {rows:[now],answer:"FedNow operates around the clock every day, including weekends and holidays. Access depends on participating financial institutions [1]."};
 return null;
}
