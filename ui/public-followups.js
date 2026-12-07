import {officeQuery} from "./office-evidence.js";
import {annualQuery} from "./annual-evidence.js";

const government="Government office registers",annual="World Development Indicators";
const roleWords={secretary:"secretary of state",monarch:"monarch",king:"king",queen:"queen",emperor:"emperor",state:"head of state",government:"head of government",foreign:"foreign minister",president:"president",prime:"prime minister",vice:"vice president",chancellor:"chancellor"};
const viWords={state:"nguyên thủ quốc gia",government:"người đứng đầu chính phủ",foreign:"bộ trưởng ngoại giao",president:"chủ tịch nước",prime:"thủ tướng",vice:"phó tổng thống"};
const measureWords={output:"nominal GDP in current US dollars","per-person":"GDP per capita in current US dollars","per-person-ppp":"GDP per capita at PPP",labour:"annual modeled unemployment rate",external:"current account balance as a percentage of GDP"};
const measuresByName=[
 ["per-person-ppp",/^(?:PPP|purchasing power parity|GDP per (?:capita|person) (?:at|in) PPP)$/i],
 ["per-person",/^(?:GDP per (?:capita|person)|nominal GDP per capita)$/i],
 ["output",/^(?:nominal GDP|total GDP|GDP in (?:USD|US dollars))$/i],
 ["labour",/^(?:(?:annual|modeled|modelled) )?unemployment(?: rate)?$/i],
 ["external",/^(?:the )?current account(?: balance)?(?: as a (?:share|percentage) of GDP)?$/i]
];
const positions=/^(?:(?:the|its|their) )?(head of state|head of government|foreign minister|prime minister|vice president|president|chancellor|secretary of state|king|queen|emperor|monarch)$/i;
const prefix=/^(?:(?:and |but )?(?:what|how) about|(?:do |show |give (?:me )?)?(?:the )?same (?:one )?(?:for|in)|what (?:was|is) it (?:in|for)|and|còn|instead (?:for|in))\s+|^(?=(?:in |for |during )?(?:17|18|19|20)\d\d(?:[ -]|$))/iu;
const region=new Intl.DisplayNames(["en"],{type:"region"});
const extra={WORLD:"the world",XM:"the euro area",EU:"the European Union",Z7:"Europe and Central Asia",Z4:"East Asia and Pacific",ZJ:"Latin America and the Caribbean",ZG:"Sub-Saharan Africa","8S":"South Asia",XU:"North America",OE:"OECD members","1A":"Arab World",XP:"middle income economies","WDI-XD":"high income","WDI-XM":"low income","WDI-XN":"lower middle income","WDI-XT":"upper middle income"};
const normalize=s=>s.toLowerCase().replace(/^the /u,"").replace(/[-&]/g," ").replace(/\s+/g," ").trim();
function exactLocation(text){
 const office=officeQuery("Who is the head of state of "+text+"?");
 if(office?.code)return office.label;
 return Object.values(extra).find(n=>normalize(n)===normalize(text))||"";
}
function locations(text){
 const single=exactLocation(text);
 if(single)return [single];
 const trimmed=text.split(/\s+(?:and|or|versus|vs\.?)\s+|\s*,\s*/iu);
 if(trimmed.length<2||trimmed.length>4||/\bor\b/i.test(text))return [];
 const names=trimmed.map(exactLocation);
 return names.every(Boolean)?[...new Set(names)]:[];
}
const label=id=>extra[id]||region.of(id);
export function publicFollowup(question,last,now=new Date()){
 if(!last||![government,annual].includes(last.kind)||typeof last.question!=="string"||typeof question!=="string"||question.length>125||question.includes("\n"))return "";
 const q=question.trim().replace(/[?!.]+$/u,"").trim();
 if(!prefix.test(q))return "";
 let value=q.replace(prefix,"").replace(/[, ]+(?:instead|please)$/i,"").replace(/^(?:in|for|during) /i,"").trim();
 let year="";
 const date=/(?:^|\s+(?:in |for |during |as of )?)((?:17|18|19|20)\d\d(?:-\d\d-\d\d)?)$/u.exec(value);
 if(date){year=date[1];value=value.slice(0,date.index).trim().replace(/[,]$/u,"");}
 if(/\b(?:file|essay|paper|slides?|lecture|notes?|draft|email|quote|source|forecast)\b/i.test(value))return "";
 if(last.kind===government){
  const prior=officeQuery(last.question);if(!prior?.code||prior.past&&!prior.cutoff)return "";
  const role=positions.exec(value);
  const changed=role?[]:value?locations(value):[];
  if(changed.length>1||value&&!role&&!changed.length||!value&&!year)return "";
  const place=changed[0]||prior.label,position=role?role[1].toLowerCase():roleWords[prior.role];
  if(!position)return "";
  const day=year||prior.cutoff;
  const useVI=(prior.vi||/^còn\s/iu.test(q))&&!role&&!day&&viWords[prior.role];
  const wording=useVI?viWords[prior.role]+" "+place+" là ai?":"Who "+(day?"was":"is")+" the "+position+" of "+place+(day?" as of "+day:"")+"?";
  return officeQuery(wording)?wording:"";
 }
 const prior=annualQuery(last.question,now);if(!prior||prior.problem||prior.other)return "";
 const changedMeasure=measuresByName.find(([,pattern])=>pattern.test(value));
 const changed=changedMeasure?[]:value?locations(value):[];
 if(value&&!changedMeasure&&!changed.length||!value&&!year||year&&year.length!==4)return "";
 const names=changed.length?changed:prior.countries.map(label);
 let requested=changedMeasure?[changedMeasure[0]]:prior.measures;
 if(changedMeasure?.[0]==="per-person-ppp"&&prior.measures.length===1&&prior.measures[0]==="output"&&/^(?:PPP|purchasing power parity)$/i.test(value)){
  return "What was total GDP at purchasing power parity in "+names.join(" and ")+(year?" in "+year:"")+"?";
 }
 const years=year?[year]:prior.years;
 const cutoff=prior.cutoff?.stamp||prior.cutoff?.day;
 const pair=prior.gap&&names.length===2&&requested.length===1;
 const temporal=prior.movement&&years.length===2;
 const head=temporal?(prior.percentChange?"What was the percentage change in ":"What was the change in "):pair?"What was the numerical difference in ":"Compare ";
 const time=temporal?" from "+years[0]+" to "+years[1]:years.length?" in "+years.join(" and "):"";
 const scale=prior.scale&&!requested.every(m=>m==="labour"||m==="external")?" in "+prior.scale+"s":"";
 const wording=head+requested.map(m=>measureWords[m]).join(" and ")+" for "+names.join(" and ")+time+scale+(prior.independent?" using the latest available for each":"")+(cutoff?" as of "+cutoff:"")+(prior.exact?". Give the exact amount.":".");
 const next=annualQuery(wording,now);return next&&!next.problem&&sameSet(next.measures,requested)&&next.countries.length===names.length?wording:"";
}
function sameSet(a,b){return a.length===b.length&&a.every(val=>b.includes(val));}
