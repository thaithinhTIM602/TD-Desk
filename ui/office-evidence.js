import {historicPresident} from "./us-presidential-history.js";
import {officeCountries} from "./office-countries.js";

const tidy=s=>String(s||"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replaceAll("đ","d")
 .replace(/\bu\s*\.\s*(s|k|a|n)\.(?:\s*a\.)?/gu,"u$1").replace(/[’‘]/gu,"'").replace(/[^\p{L}\p{N}'-]+/gu," ").replace(/\s+/gu," ").trim();
const names=new Map(),display=new Map();
const languages=["en","vi"].map(lang=>new Intl.DisplayNames([lang],{type:"region"}));
function add(alias,entry){const n=tidy(alias).replace(/^the /u,"");if(n)names.set(n,entry);}
for(const [code,heading]of officeCountries){
 const entry={code,country:heading};
 display.set(code,entry);[code,heading,...languages.map(lang=>lang.of(code))].forEach(v=>add(v,entry));
}
// These names are searchable even when the snapshots contain no published entry.
for(const [code,country] of [["TW","TAIWAN"],["XK","KOSOVO"],["HK","HONG KONG"],["MO","MACAO"]]){
 const entry={code,country};display.set(code,entry);[code,country,...languages.map(lang=>lang.of(code))].forEach(v=>add(v,entry));
}
const otherNames={
 US:["USA","America","United States","Hoa Kỳ","Mỹ"],GB:["UK","U.K.","Britain","Great Britain","United Kingdom","Anh","Vương quốc Anh"],
 VN:["Vietnam","Viet Nam"],KR:["South Korea"],KP:["North Korea"],CD:["DR Congo","DRC","Congo Kinshasa"],
 CG:["Republic of the Congo","Congo Brazzaville"],TR:["Turkey"],CZ:["Czech Republic"],CI:["Ivory Coast","Cote d'Ivoire"],
 MM:["Burma"],RU:["Russia"],TZ:["Tanzania"],BO:["Bolivia"],NL:["Netherlands"],IR:["Iran"],LA:["Laos"],
 SY:["Syria"],VE:["Venezuela"],MD:["Moldova"],BN:["Brunei"],CV:["Cape Verde"],TL:["East Timor"],
 PS:["Palestine"],VA:["Vatican","Vatican City"],TW:[],AE:["UAE"],ZA:["South Africa"],NR:["Nauru"],FM:["Micronesia"]
};
for(const [c,variants]of Object.entries(otherNames)){const entry=display.get(c);if(entry)variants.forEach(v=>add(v,entry));}
const positions=new Map([
 ["head of state","state"],["head of government","government"],["president","president"],["prime minister","prime"],["pm","prime"],["chancellor","chancellor"],["premier","prime"],
 ["vice president","vice"],["vice-president","vice"],["foreign minister","foreign"],["minister for foreign affairs","foreign"],["minister of foreign affairs","foreign"],["secretary of state","secretary"],["king","king"],["queen","queen"],["emperor","emperor"],["monarch","monarch"],["ngoại trưởng","foreign"],["ngoai truong","foreign"],
 ["thu tuong","prime"],["tong thong","president"],["chu tich nuoc","president"],["bo truong ngoai giao","foreign"],["pho tong thong","vice"]
]);
const rolePattern=[...positions.keys()].sort((a,b)=>b.length-a.length).join("|");
const english=new RegExp("^(?:(?:who (?:is|was|serves as|currently serves as|is currently|currently is|holds the office of)|(?:tell me|name) who is|name) (?:the )?(?:current )?)?("+rolePattern+") (?:of|for|in) (?:the )?(.+)$","u");
const possessive=new RegExp("^(?:who (?:is|was|is currently|currently is) (?:the )?|name (?:the )?)?(?:the )?(.+?)(?:'s|s'| ) (?:current )?("+rolePattern+")$","u");
const adjective=new Map([["american","US"],["british","GB"],["japanese","JP"],["vietnamese","VN"],["canadian","CA"],["french","FR"],["german","DE"],["chinese","CN"],["indian","IN"],["russian","RU"]]);
const prefixEnglish=new RegExp("^(?:who (?:is|was|is currently) (?:the )?|name (?:the )?|the )?(?:current )?(.+?) ("+rolePattern+")$","u");
const vietnamese=new RegExp("^(?:ai (?:hien )?la (?:vi )?)?("+rolePattern+") (?:cua )?(.+?)(?: hien nay| bay gio)?(?: la ai)?$","u");
const schemes=new Map([["european commission","commission"],["eu commission","commission"],["european council","council"],["european parliament","parliament"],["eu parliament","parliament"],["eu council","council"]]);
export function officeQuery(question){
 if(typeof question!=="string"||question.length>170||question.includes("\n"))return null;
 const raw=question.trim().replace(/[.!?]+$/u,"").replace(/[.!?,;]?\s*(?:cite (?:the |your |an? )?sources?|with (?:a |the )?sources?|give me (?:a|the) source|answer (?:in one sentence|briefly)|just the name|please)$/iu,"").trim();
 let q=tidy(raw).replace(/^who's /u,"who is ").replace(/^(?:please |can you tell me )/u,"");const past=/^who was /u.test(q);const vi=/\b(?:thu tuong|tong thong|chu tich nuoc|bo truong ngoai giao|ngoai truong)\b/u.test(q);
 const months=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
 const longDate=/\s+(?:as of|on) (?:([a-z]+) (\d{1,2})(?:st|nd|rd|th)?|(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)) (\d{4})$/u.exec(q);
 if(longDate){
  const name=longDate[1]||longDate[4],month=months.indexOf(name.slice(0,3))+1;
  if(month && /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/u.test(name)){
   q=q.slice(0,longDate.index)+" on "+longDate[5]+"-"+String(month).padStart(2,"0")+"-"+(longDate[2]||longDate[3]).padStart(2,"0");
  }
 }
 let cutoff="";const date=/\s+(?:as of|on|in) (\d{4}-\d{2}-\d{2}|\d{4})$/u.exec(q);
 if(date){cutoff=date[1];q=q.slice(0,date.index).trim();}
 q=q.replace(/(?: (?:today|right now|at the moment|currently|hien nay|bay gio))+$/u,"").replace(/^(?:please|can you tell me) /u,"");
 if(/^who is (?:the )?(?:current )?(?:president|head) of (?:the )?(?:eu|european union)$/u.test(q))return {country:"",ambiguous:"eu",vi:false};
 const leads=/^who (?:leads|runs|is in charge of|holds power in|actually controls) (?:the )?(.+)$/u.exec(q);
 if(leads){
  const here=names.get(leads[1]);if(!here)return null;
  return {country:"",ambiguous:"lead",label:languages[0].of(here.code),vi:false};
 }
 const e=english.exec(q),v=vi&&vietnamese.exec(q),p=possessive.exec(q),a=prefixEnglish.exec(q);
 let role,place;
 if(v){role=positions.get(v[1]);place=v[2];}else if(e){role=positions.get(e[1]);place=e[2];}else if(p){role=positions.get(p[2]);place=p[1];}else if(a){role=positions.get(a[2]);place=a[1];}else return null;
 place=place.replace(/^the /u,"");
 if(role==="president"&&schemes.has(place))return {country:"EUROPEAN UNION",label:place,role:schemes.get(place),vi,cutoff,past};
 if(place==="congo"||place==="korea")return {country:"",ambiguous:place,vi};
 const country=names.get(place)||display.get(adjective.get(place));
 if(!country)return null;
 return {...country,label:languages[vi?1:0].of(country.code),role,vi,cutoff,past};
}
export async function officeState(question, getJSON) {
 const office=officeQuery(question);
 if(!office)return null;
 const officeRows=office.country ? await getJSON("/desk/studio/leadership?country="+encodeURIComponent(office.country)) : [];
 return {officeRows,items:[]};
}

const roleKind={secretary:"secretary of state",king:"king",queen:"queen",emperor:"emperor",monarch:"monarch",chancellor:"chancellor",state:"head of state",government:"head of government",president:"president",prime:"prime minister",vice:"vice president",foreign:"foreign minister",commission:"Commission president",council:"European Council president",parliament:"European Parliament president"};
const vRole={state:"nguyên thủ quốc gia",government:"người đứng đầu chính phủ",president:"chủ tịch nước hoặc tổng thống",prime:"thủ tướng",vice:"phó tổng thống",foreign:"bộ trưởng ngoại giao"};
const prefix=/^(?:Mr\.|Mrs\.|Ms\.|Monsieur|Madame|Don|Doña)\s+/u;
function asName(s){return s?.replace(prefix,"").replace(/\s+,/gu,",")||"";}
const nationalRegisters = new Map([
 ["office:us", ["UNITED STATES OF AMERICA", "USAGov", "https://www.usa.gov/presidents"]],
 ["office:uk", ["UNITED KINGDOM", "UK Cabinet Office", "https://www.gov.uk/government/ministers/prime-minister"]],
 ["office:ca", ["CANADA", "Office of the Prime Minister of Canada", "https://www.pm.gc.ca/en/about"]],
 ["office:eu", ["EUROPEAN UNION", "European Union", "https://european-union.europa.eu/institutions-law-budget/leadership/presidents_en"]],
 ["office:jp", ["JAPAN", "Government of Japan", "https://www.japan.go.jp/directory/index.html"]],
 ["office:vn", ["VIET NAM", "Government Office of Viet Nam", "https://thutuong.chinhphu.vn/tieu-su.htm"]]
]);
const rosterBase = "https://www.un.org/dgacm/sites/www.un.org.dgacm/files/Documents_Protocol/hspmfmlist.pdf#page=";
const rosterCountries = new Set(officeCountries.map(([,country])=>country));
function calendarDay(day) {
 if (typeof day!=="string" || !/^\d{4}-\d{2}-\d{2}$/u.test(day)) return false;
 const instant=Date.parse(day+"T00:00:00Z");
 return Number.isFinite(instant) && new Date(instant).toISOString().slice(0,10)===day;
}
function validRow(row,when,country) {
 const d=row?.details, day=row?.date, slots=d?.office?.slots;
 if (d?.kind!=="office register" || d.office?.country!==country || !calendarDay(day) || day>when.toISOString().slice(0,10)) return false;
 if (!slots || typeof slots!=="object" || Array.isArray(slots) ||
     !Object.values(slots).every(v=>v && typeof v==="object" && !Array.isArray(v) &&
       Object.values(v).every(text=>typeof text==="string"))) return false;
 if (row.group==="office:world") {
  if (!rosterCountries.has(country) || row.source!=="United Nations Protocol and Liaison Service" || d.published!==day ||
      typeof row.url!=="string" || !row.url.startsWith(rosterBase)) return false;
  const page=row.url.slice(rosterBase.length);
  return /^[1-9]\d{0,2}$/u.test(page) && Number(page)<=110;
 }
 const authority=nationalRegisters.get(row.group);
 if (!authority || authority[0]!==country || authority[1]!==row.source || authority[2]!==row.url) return false;
 const time=d.retrieved;
 return typeof time==="string" && time.slice(0,10)===day &&
     /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/u.test(time) &&
     Number.isFinite(Date.parse(time)) && new Date(Date.parse(time)).toISOString().slice(0,19)===time.slice(0,19) &&
     Date.parse(time)<=when.getTime();
}
export function officeEvidence(query,items,now=new Date()){
 if(!query)return null;
 const empty=answer=>({rows:[],answer});
 if(query.ambiguous){
  if(query.ambiguous==="lead")return empty("For "+query.label+", do you mean its head of state, its head of government, or who exercises power in practice?");
  const options={eu:"the European Commission, the European Council or the European Parliament",congo:"the Republic of the Congo or the Democratic Republic of the Congo",korea:"North Korea or South Korea"};
  return empty("Do you mean "+options[query.ambiguous]+"?");
 }
 const {country,role,vi,cutoff}=query;
 if(query.code==="US" && role==="president" && cutoff){
  const today=now.toISOString().slice(0,10);
  const live=Array.isArray(items)&&items.some(r=>r?.date===cutoff&&validRow(r,now,country)&&(r.details.office.slots.state?.name||r.details.office.slots.state?.sameAs));
  if(!live) {
   const previous=historicPresident(cutoff,today,vi);
   if(previous)return previous;
   if(/^\d{4}$/u.test(cutoff)&&cutoff>today.slice(0,4))return empty(vi?"Đó là một năm trong tương lai.":"That year is in the future. A historical register cannot verify who will hold office then.");
  }
 }
 if(query.past&&!cutoff)return empty("Which date should I check for "+query.label+"?");
 const key=role==="president"?"state":["prime","chancellor"].includes(role)?"government":role;
 let records=(Array.isArray(items)?items:[]).filter(r=>validRow(r,now,country));
 if(cutoff){
  const instant=Date.parse(cutoff+"T00:00:00Z");
  if(!/^\d{4}-\d\d-\d\d$/u.test(cutoff)||!Number.isFinite(instant)||new Date(instant).toISOString().slice(0,10)!==cutoff)return empty("Give the calendar date you want to check for "+query.label+" in YYYY-MM-DD format.");
  if(cutoff>now.toISOString().slice(0,10))return empty("That date is in the future. A current office register cannot verify who will hold office then.");
  records=records.filter(r=>r.date===cutoff);
 }
 records.sort((a,b)=>b.date.localeCompare(a.date)||Number(a.group==="office:world")-Number(b.group==="office:world")||String(b.details.retrieved||"").localeCompare(a.details.retrieved||""));
 const usExecutive=country==="UNITED STATES OF AMERICA"&&role==="government";
 const seatKey=usExecutive?"state":key;
 const monarchy={king:/\b(?:king|rey|roi|könig)\b/iu,queen:/\b(?:queen|reine|reina|königin)\b/iu,emperor:/\b(?:emperor|empereur|kaiser)\b/iu,monarch:/\b(?:king|queen|emperor|sultan|emir|pope|grand duke|rey|roi|reine|reina|könig|königin)\b/iu};
 const officeSlot=r=>{
  const slots=r.details.office.slots||{};
  if(role==="vice"&&!slots.vice||role==="secretary"){
   const label=role==="vice"?/\bvice[- ]president\b/iu:/^(?:secretary of state|secrétaire d’état)(?: of| for foreign|$)/iu;
   return Object.keys(slots).find(k=>label.test(slots[k].title||""))||"";
  }
  if(monarchy[role]){
   const entry=slots.state;
   // A consort may be included in a shared formal title. Check the named
   // incumbent first and only use an unambiguous title for the singular role.
   const words=entry?.name||"";
   const formal=entry?.title||"";
   const shared=/\b(?:and|et|und|y la)\b/iu.test(formal)&&/\b(?:queen|reine|reina|königin)\b/iu.test(formal);
   if(monarchy[role].test(words)||(!shared&&monarchy[role].test(formal)))return "state";
   if(shared&&(role==="monarch"||role==="king")&&/^(?:rey|king|roi)\b/iu.test(formal))return "state";
   return "";
  }
  return slots[seatKey]?seatKey:"";
 };
 const row=records.find(r=>officeSlot(r))||records[0];
 if(!row)return empty(vi?"Tôi chưa có hồ sơ xác nhận chức vụ này cho ngày được hỏi.":"I don’t have a verified office record for "+query.label+(cutoff?" on "+cutoff:"")+" on this Mac.");
 const slots=row.details.office.slots,seat=slots[officeSlot(row)]||{},effective=seat.sameAs?slots[seat.sameAs]:seat;
 const human=asName(effective?.name);
 const title=seat.title||effective?.title||"";
 const date=row.date,national=row.group!=="office:world";
 const credit=national?row.source:"The UN Protocol and Liaison Service";
 const recordDate=(national?"checked ":"dated ")+date;
 const name=query.code==="VA"&&!vi?"Holy See":query.label;
 const article=["US","GB","AE","NL","PH","BS","GM","MV","DO","CF","CD","CG","VA"].includes(query.code);
 const label=!vi&&article?"the "+name:name;
 const office=roleKind[role];
 let answer,extra=[];
 if(usExecutive&&human){
  answer=credit+" lists "+human+" as U.S. president in the record "+recordDate+" [1]. The U.S. president also serves as head of government [2].";
  extra=[{title:"The Executive Branch",source:"The White House",url:"https://www.whitehouse.gov/government/executive-branch/",text:"The President serves as both head of state and head of government in the United States.",group:"government-practice"}];
 }else if(human){
  const different=role==="president"&&!/\b(?:president|président|presidente|présidente)\b/iu.test(title) || role==="prime"&&!/\b(?:prime minist(?:er|re)|premier ministre|premier|primer ministr[oa]|première ministre|thủ tướng)\b/iu.test(title) || role==="chancellor"&&!/chancellor|kanzler/iu.test(title);
  const onlyTitle=/^(?:the )?(?:emperor|king|queen|sultan) of /iu.test(human);
  if(onlyTitle){
   answer=vi?credit+" chỉ ghi chức danh “"+human+"” cho "+label+" trong hồ sơ ngày "+date+" [1].":credit+" gives the title “"+human+"” for "+label+" in the record "+recordDate+" [1].";
  }else if(vi){
   const roleName=different?(title||vRole[key]):(vRole[role]||office);
   answer=credit+" ghi nhận "+human+" giữ chức "+roleName+(different&&title?"":" tại "+label)+(national?" khi kiểm tra ngày ":" trong danh sách ngày ")+date+" [1].";
  }else if(different){
   answer=credit+" lists "+human+(title?" as "+title:" in its "+roleKind[key]+" column for "+label)+" in the record "+recordDate+" [1].";
  }else if(!national&&["state","government","foreign"].includes(role)){
   answer=credit+" lists "+human+" in its "+office+" column for "+label+" in the record "+recordDate+" [1].";
  }else{
   answer=credit+" lists "+human+" as "+office+(country==="EUROPEAN UNION"?"":" of "+label)+" in the record "+recordDate+" [1].";
  }
 }else{
  const reason=seat.notice==="No Prime Minister"?(vi?"Nguồn ghi rõ không có chức thủ tướng riêng.":"The register lists no separate prime minister.") : seat.notice?(vi?"Mục này liệt kê nhiều quan chức.":"This field lists multiple officials."):(vi?"Không có tên được xác nhận trong mục này.":"This source has no verified name for that office.");
  const context=role==="government"&&seat.notice==="No Prime Minister"?(vi?" Mục này không nêu ai đảm nhiệm vai trò đứng đầu chính phủ.":" This entry gives no further name for the head-of-government role."):"";
  answer=reason+context+" "+(vi?"Hồ sơ của ":"The record for ")+label+(vi?" ghi ngày ":" is dated ")+date+" [1].";
 }
 if(!cutoff && now.getTime()-Date.parse(date+"T00:00:00Z")>(national?3:14)*86400000)answer+=vi?" Đây là lần xác nhận gần nhất được lưu trên máy.":" This is the latest confirmation saved on this Mac.";
 return {rows:[{...row,text:answer.split(" [1]")[0]+"."},...extra],answer};
}
