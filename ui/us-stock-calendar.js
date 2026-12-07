import {dateText, evidenceDay} from "./evidence-calendar.js";

// NYSE full-day equity closures. Early closing sessions still have a trade date.
const equityClosures = {
  2026: ["01-01","01-19","02-16","04-03","05-25","06-19","07-03","09-07","11-26","12-25"],
  2027: ["01-01","01-18","02-15","03-26","05-31","06-18","07-05","09-06","11-25","12-24"]
};
const confirmedClosures2026 = new Set([...equityClosures[2026],"10-12","11-11"]);
const special2026 = new Map([["04-03","good-friday"],["07-03","july"],["10-12","october"],["11-11","november"]]);
const fullClosures2027 = new Set(["01-01","01-18","02-15","05-31","07-05","09-06","11-25"]);
const limited2027 = new Set(["03-26","06-18","10-11","11-11","12-24"]);
const dayNames=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
const fmt=new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"long",month:"long",day:"numeric",year:"numeric"});
const usMarket=/\b(?:u\.?s\.?(?:a\.?)?|united states|american|nyse|nasdaq)(?!\w)/i;
const stock=/\b(?:stocks?|shares?|equit(?:y|ies))\b/i;
const settlement=/\b(?:settle(?:[ds]|ments?)?|settling)\b/i;
const qualify=/\b(?:bonds?|treasur\w*|futures?|options?|mutual|funds?|overseas|foreign|canad\w*|crypt\w*|withdraw\w*|deposits?|margin|short[- ]sale|ex[- ]dividend|fees?|tax\w*|custom|extended settlement|negotiated|same[- ]day settlement|fail(?:ed|ure|s)?|T\s*\+\s*[023])\b/i;
const simpleWords=new Set(("a an the if i me my it its we our they this that does do did is was are were will " +
 "would could can when what which day date on for at as of business regular ordinary normal standard listed " +
 "trade trades trading date assigned confirmed execution executed fill fills filled order orders placed place submit submitted " +
 "stock stocks share shares equity equities buy buys buying bought sell sells selling sold sale purchase purchased " +
 "settle settles settled settlement settling scheduled supposed likely happen take overnight to after and then " +
 "in how long please tell show give calculate expected expect money from received receive payment close market " +
 "next should set count assuming with holiday help exchange cash means hours session regular way").split(" "));
const needsAssignment=/\b(?:placed?|placing|submi(?:t|tted)|order entry|enter(?:ed|ing)? (?:an? |the |my )?order|at night|overnight|after hours|23\/5|night session|23x5)\b/i;
const explicitlyAssigned=/\b(?:assigned|confirmed|printed|reported) trade date\b|\btrade date (?:of|is|was|on)\b/i;
function utcDate(day){return new Date(day+"T00:00:00Z");}
function weekends(d){const n=d.getUTCDay();return n===0||n===6;}
function iso(d){return d.toISOString().slice(0,10);}
function fullDay(d){return fmt.format(d);}
function yearKey(y){return y===2026?"dtc-calendar-2026":"nscc-calendar-2027";}
function datedRows(items){
 const rows=[];
 function cite(key){
  const r=items.find(x=>x.group==="study:"+key);
  if(!r)return "";
  if(!rows.includes(r))rows.push(r);
  return "["+(rows.indexOf(r)+1)+"]";
 }
 return {rows,cite};
}

export function usStockCalendar(question,items){
 const q=question.replace(/regular[- ]way/gi,"regular way");
 if(usMarket.test(q)&&stock.test(q)&&/\b(?:clearing|settlement)\b/iu.test(q)&&/\b(?:federal |bank |market )?holidays?\b/iu.test(q)&&
    /\b(?:can|could|ever|always|necessarily|sometimes|different|same)\b/iu.test(q)&&
    !/\d|\b(?:today|yesterday|this week|next|last|my|all|every|list|which holidays|Canadian|Japan|European|early close|Good Friday|Independence Day|Christmas|Thanksgiving|new year|Veterans Day|Columbus Day|Juneteenth)\b/iu.test(q)){
  const {rows,cite}=datedRows(items),ex=cite("nyse-core"),clearing=cite("nscc-2026-october");
  if(ex&&clearing)return {rows,answer:"The U.S. trading and settlement calendars can differ. For example, the NYSE trading calendar and the NSCC notice show that stocks traded on October 12, 2026, while settlement resumed October 13 "+ex+clearing+"."};
 }
 if(!usMarket.test(q)||!stock.test(q)||!settlement.test(q)||qualify.test(q))return null;
 const occurrences=[...q.matchAll(new RegExp("\\b("+dateText+")\\b","gi"))];
 const {rows,cite}=datedRows(items);
 const sec=cite("settlement");
 if(!sec)return null;
 const assignment=needsAssignment.test(q)&&!explicitlyAssigned.test(q);
 if(!occurrences.length&&!assignment)return null;
 if(occurrences.length>1)return null;
 let rest=q.replace(/\b(?:u\.?s\.?(?:a\.?)?|united states|american|nyse|nasdaq)(?!\w)/gi," ");
 if(occurrences.length)rest=rest.replace(occurrences[0][0]," ");
 rest=rest.replace(/\b(?:after[- ]hours|23\/5|23x5|trade[- ]date|a\.m\.|p\.m\.)/ig,m=>m.toLowerCase().includes("trade")?"trade date":" ")
   .replace(/\b\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?(?!\w)|ET\b)|\b(?:eastern(?: time)?|[Ee][DS]?T)\b/ig," ")
   .replace(/\b(?:sun|mon|tues?|wed(?:nes)?|thur?s?|fri|sat(?:ur)?)(?:day)?\b/ig," ");
 if(rest.toLowerCase().replace(/[^a-z0-9\s]/g," ").split(/\s+/).some(w=>w&&!simpleWords.has(w)))return null;
 if(assignment)return {rows,answer:"Use the trade date on the execution confirmation. Placing an order, including overnight, does not establish a fill or its trade date. For most U.S. stocks, start from that assigned date and count one settlement business day "+sec+"."};
 if(!occurrences.length)return null;
 const result=evidenceDay(occurrences[0][0]);
 if(result.issue)return {rows:[],answer:result.issue};
 const trade=utcDate(result.day), startYear=trade.getUTCFullYear();
 if(!equityClosures[startYear])return {rows,answer:"Most U.S. stock trades use T+1 "+sec+". I don’t have a verified clearing calendar for "+startYear+" to give the scheduled date."};
 const givenWeekday=q.toLowerCase().match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
 if(givenWeekday&&dayNames[trade.getUTCDay()]!==givenWeekday[1])return {rows:[],answer:"The weekday and date disagree. "+fullDay(trade)+" is the calendar date you entered. Which should I use?"};
 if(weekends(trade)||equityClosures[startYear].includes(result.day.slice(5))){
  const exchange=cite("nyse-core");if(!exchange)return null;
  return {rows,answer:fullDay(trade)+" falls outside the regular U.S. stock trading calendar "+exchange+". Check the assigned trade date on the fill confirmation, then count one settlement business day "+sec+"."};
 }
 const calendar=cite(yearKey(startYear));if(!calendar)return null;
 const scheduleRefs=[calendar],extra=[];
 const add=(list,c)=>{if(c&&!list.includes(c))list.push(c);};
 const tradeSpecial=startYear===2026&&special2026.get(result.day.slice(5));
 if(tradeSpecial)add(extra,cite("nscc-2026-"+tradeSpecial));
 const next=utcDate(result.day);
 while(true){
  next.setUTCDate(next.getUTCDate()+1);
  const day=iso(next), year=next.getUTCFullYear(), md=day.slice(5);
  if(!equityClosures[year])return {rows,answer:"Most U.S. stocks settle one business day after the assigned trade date "+sec+". The next date crosses into "+year+", outside the saved clearing schedule."};
  const ref=cite(yearKey(year));if(!ref)return null;add(scheduleRefs,ref);
  if(weekends(next))continue;
  if(year===2027&&limited2027.has(md)){
   return {rows,answer:"The next possible settlement date is "+fullDay(next)+". The 2027 clearing schedule flags that day for a separate service notice "+ref+". I can confirm T+1 "+sec+", but this schedule alone cannot establish the exact settlement date."};
  }
  if(year===2026&&confirmedClosures2026.has(md)){
   if(special2026.has(md))add(extra,cite("nscc-2026-"+special2026.get(md)));
   continue;
  }
  if(year===2027&&fullClosures2027.has(md))continue;
  break;
 }
 return {rows,answer:"Scheduled settlement is "+fullDay(next)+". With "+fullDay(trade)+" as the assigned trade date, a regular U.S. stock trade settles one settlement business day later "+[sec,...scheduleRefs,...extra].join(" ")+"."};
}
