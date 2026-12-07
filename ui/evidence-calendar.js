import {resolveWall} from "./market-clock.js";

const months=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const monthName=String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?`;
const dayNumber=String.raw`\d{1,2}(?:st|nd|rd|th)?`;
export const dateText=String.raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|${monthName}\s+${dayNumber},?\s+\d{4}|${dayNumber}\s+${monthName},?\s+\d{4})`;
const cutoffPrefix=String.raw`\b(?:as[ -]of|as known (?:by|on)|(?:as )?known (?:by|on)|available (?:by|on)|information (?:by|on))\s+`;
const datesWithPrefix=new RegExp(String.raw`(?:${cutoffPrefix}|\b(?:on|during|for|dated|through|since|until|from)\s+)(${dateText})(?=\b|T\d)`,"gi");
const namedZones={
  utc:"UTC",gmt:"UTC",et:"America/New_York",eastern:"America/New_York","new york":"America/New_York",
  pt:"America/Los_Angeles",pacific:"America/Los_Angeles","los angeles":"America/Los_Angeles",est:"Etc/GMT+5",edt:"Etc/GMT+4",
  ct:"America/Chicago","central time":"America/Chicago",chicago:"America/Chicago",mt:"America/Denver",denver:"America/Denver",
  pst:"Etc/GMT+8",pdt:"Etc/GMT+7",jst:"Asia/Tokyo",tokyo:"Asia/Tokyo",hanoi:"Asia/Ho_Chi_Minh",london:"Europe/London",
  "hong kong":"Asia/Hong_Kong",singapore:"Asia/Singapore",sydney:"Australia/Sydney",seoul:"Asia/Seoul"
};
const isoTime=/^T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?\b/i;
const wallTime=/^[, ]*(?:at|by)\s+(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?:\s+(?:in\s+)?)?(UTC|GMT|EST|EDT|ET|PST|PDT|PT|CT|MT|JST|Eastern(?: Time)?|Pacific(?: Time)?|Central Time|New York(?: Time)?|Los Angeles(?: Time)?|Chicago(?: Time)?|Denver(?: Time)?|Tokyo(?: Time)?|Hanoi(?: Time)?|London(?: Time)?|Hong Kong(?: Time)?|Singapore(?: Time)?|Sydney(?: Time)?|Seoul(?: Time)?)?(?![\p{L}\p{N}:])/iu;
const badDay="That calendar date does not exist. Enter the intended month, day and year.";
const ambiguous="That date can be read in two ways. Spell out the month or use YYYY-MM-DD.";
const unknownTime="Give the cutoff time with a time zone or UTC offset so I can check which sources were available by then.";
function ymd(year,month,day){
 const d=new Date(Date.UTC(year,month-1,day));
 return year>=1000 && year<=9999 && d.getUTCFullYear()===year && d.getUTCMonth()===month-1 && d.getUTCDate()===day ? d.toISOString().slice(0,10) : "";
}
export function evidenceDay(raw){
 const parts=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(parts){const day=ymd(+parts[1],+parts[2],+parts[3]);return {day,issue:day?"":badDay};}
 const digits=raw.match(/^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$/);
 if(digits){
  const a=+digits[1],b=+digits[3];
  if(a>0 && b>0 && a<=12 && b<=12 && a!==b)return {day:"",issue:ambiguous};
  const day=ymd(+digits[4],a>12?b:a,a>12?a:b);return {day,issue:day?"":badDay};
 }
 const fields=raw.toLowerCase().replace(/[.,]/g,"").replace(/(\d)(?:st|nd|rd|th)\b/g,"$1").trim().split(/\s+/);
 if(fields.length!==3)return {day:"",issue:badDay};
 const firstName=/^[a-z]/.test(fields[0]),month=months.indexOf(fields[firstName?0:1].slice(0,3))+1;
 const day=ymd(Number(fields[2]),month,Number(fields[firstName?1:0]));
 return {day,issue:day?"":badDay};
}
function timeFor(day,tail){
 const iso=tail.match(isoTime);
 if(iso || /^T\d/i.test(tail)){
  if(!iso||!iso[5])return {issue:unknownTime};
  const offset=iso[5].replace(":","");
  if(+iso[1]>23||+iso[2]>59||+(iso[3]||0)>59||offset!=="Z"&&offset!=="z"&&(+offset.slice(1,3)>23||+offset.slice(3)>59))return {issue:"That clock time or UTC offset is invalid."};
  const ms=Date.parse(day+iso[0]);
  return Number.isFinite(ms)?{stamp:new Date(ms).toISOString(),length:iso[0].length}:{issue:unknownTime};
 }
 const wall=tail.match(wallTime);
 if(!wall)return {};
 const [,h,m="00",ap="",location=""]=wall;
 if(!location || !ap && !wall[0].includes(":"))return {issue:unknownTime};
 const ampm=ap.replace(/\./g,"").toLowerCase(),hour=Number(h);
 if(+m>59 || (ampm ? hour<1||hour>12 : hour>23))return {issue:"That clock time is invalid."};
 const zoneLabel=location.toLowerCase(), zone=namedZones[zoneLabel]||namedZones[zoneLabel.replace(/ time$/,"")];
 if(!zone)return {issue:unknownTime};
 const local=ampm ? hour%12+(ampm==="pm"?12:0) : hour;
 const times=resolveWall([...day.split("-").map(Number),local,+m],zone);
 if(times.length!==1)return {issue:times.length?"That local clock time occurs twice. Include a UTC offset to choose the occurrence.":"That local clock time was skipped when the clocks changed. Specify another time or an exact UTC instant."};
 return {stamp:new Date(times[0]).toISOString(),length:wall[0].length};
}
export function cutoffDate(question){
 const match=String(question||"").match(new RegExp(cutoffPrefix+"("+dateText+")(?=\\b|T\\d)","i"));
 if(!match)return null;
 const parsed=evidenceDay(match[1]), baseEnd=match.index+match[0].length;
 const clock=parsed.day?timeFor(parsed.day,question.slice(baseEnd)):{};
 return {...parsed,...clock,at:match.index,end:baseEnd+(clock.length||0)};
}
export function dateIssue(question){
 const cutoff=cutoffDate(question);if(cutoff?.issue)return cutoff.issue;
 for(const m of question.matchAll(datesWithPrefix)){const parsed=evidenceDay(m[1]);if(parsed.issue)return parsed.issue;}
 return "";
}
