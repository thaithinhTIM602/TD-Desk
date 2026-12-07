const checkedThrough = "2026-12-04";
const archive = {
 title:"U.S. presidential terms in the National Archives",
 source:"U.S. National Archives and Records Administration",
 url:"https://www.archives.gov/research/census/presidents",
 group:"study:us-presidential-terms"
};
const house = {
 title:"Numbered U.S. presidencies and the Congresses that overlapped them",
 source:"Historian of the U.S. House of Representatives",
 url:"https://history.house.gov/Institution/Presidents-Coinciding/Presidents-Coinciding/",
 group:"study:us-presidency-order"
};
// Source dates include transition days. An open term can only be confirmed
// through the most recent check, even after a long period offline.
const terms = [
 ["George Washington", "1789-04-30", "1797-03-04"],
 ["John Adams", "1797-03-04", "1801-03-04"],
 ["Thomas Jefferson", "1801-03-04", "1809-03-04"],
 ["James Madison", "1809-03-04", "1817-03-04"],
 ["James Monroe", "1817-03-04", "1825-03-04"],
 ["John Quincy Adams", "1825-03-04", "1829-03-04"],
 ["Andrew Jackson", "1829-03-04", "1837-03-04"],
 ["Martin Van Buren", "1837-03-04", "1841-03-04"],
 ["William Henry Harrison", "1841-03-04", "1841-04-04"],
 ["John Tyler", "1841-04-06", "1845-03-04"],
 ["James K. Polk", "1845-03-04", "1849-03-04"],
 ["Zachary Taylor", "1849-03-04", "1850-07-09"],
 ["Millard Fillmore", "1850-07-10", "1853-03-04"],
 ["Franklin Pierce", "1853-03-04", "1857-03-04"],
 ["James Buchanan", "1857-03-04", "1861-03-04"],
 ["Abraham Lincoln", "1861-03-04", "1865-04-15"],
 ["Andrew Johnson", "1865-04-15", "1869-03-04"],
 ["Ulysses S. Grant", "1869-03-04", "1877-03-04"],
 ["Rutherford B. Hayes", "1877-03-04", "1881-03-04"],
 ["James A. Garfield", "1881-03-04", "1881-09-19"],
 ["Chester A. Arthur", "1881-09-20", "1885-03-04"],
 ["Grover Cleveland", "1885-03-04", "1889-03-04"],
 ["Benjamin Harrison", "1889-03-04", "1893-03-04"],
 ["Grover Cleveland", "1893-03-04", "1897-03-04"],
 ["William McKinley", "1897-03-04", "1901-09-14"],
 ["Theodore Roosevelt", "1901-09-14", "1909-03-04"],
 ["William Howard Taft", "1909-03-04", "1913-03-04"],
 ["Woodrow Wilson", "1913-03-04", "1921-03-04"],
 ["Warren G. Harding", "1921-03-04", "1923-08-02"],
 ["Calvin Coolidge", "1923-08-02", "1929-03-04"],
 ["Herbert Hoover", "1929-03-04", "1933-03-04"],
 ["Franklin D. Roosevelt", "1933-03-04", "1945-04-12"],
 ["Harry S. Truman", "1945-04-12", "1953-01-20"],
 ["Dwight D. Eisenhower", "1953-01-20", "1961-01-20"],
 ["John F. Kennedy", "1961-01-20", "1963-11-22"],
 ["Lyndon B. Johnson", "1963-11-22", "1969-01-20"],
 ["Richard Nixon", "1969-01-20", "1974-08-09"],
 ["Gerald R. Ford", "1974-08-09", "1977-01-20"],
 ["Jimmy Carter", "1977-01-20", "1981-01-20"],
 ["Ronald Reagan", "1981-01-20", "1989-01-20"],
 ["George H. W. Bush", "1989-01-20", "1993-01-20"],
 ["Bill Clinton", "1993-01-20", "2001-01-20"],
 ["George W. Bush", "2001-01-20", "2009-01-20"],
 ["Barack Obama", "2009-01-20", "2017-01-20"],
 ["Donald Trump", "2017-01-20", "2021-01-20"],
 ["Joe Biden", "2021-01-20", "2025-01-20"],
 ["Donald Trump", "2025-01-20", ""]
];
function record(source,answer) { return {rows:[{...source,text:answer.replace(/\s*\[1\]/gu,"")}],answer}; }
const ordinalWords = ["","first","second","third","fourth","fifth","sixth","seventh","eighth","ninth","tenth","eleventh","twelfth","thirteenth","fourteenth","fifteenth","sixteenth","seventeenth","eighteenth","nineteenth","twentieth"];
function suffix(n) {return n%100>=11 && n%100<=13?"th":({1:"st",2:"nd",3:"rd"}[n%10]||"th");}
function indexFrom(text) {
 const q=text.toLowerCase();
 const n=Number.parseInt(q,10);
 if (Number.isInteger(n)) return q===String(n)+suffix(n)?n:0;
 const small=ordinalWords.indexOf(q);
 if (small>0) return small;
 for(const [prefix,whole,tens] of [["twenty","twentieth",20],["thirty","thirtieth",30],["forty","fortieth",40]]){
  if(q===whole)return tens;
  if(q.startsWith(prefix+" ")||q.startsWith(prefix+"-")){
   const part=ordinalWords.indexOf(q.slice(prefix.length+1));
   if(part>=1&&part<=9)return tens+part;
  }
 }
 return 0;
}
export function numberedPresidency(question) {
 if(typeof question!=="string"||question.length>150||question.includes("\n"))return null;
 const q=question.trim().replace(/[.!?]+$/u,"").replace(/\bu\.?\s*s\.?(?:\s*a\.?)?\s*(?=\s|$)/giu,"US").replace(/\s+/gu," ");
 const prefix="(?:(?:who|what) (?:was|is)(?: the)?|name(?: the)?|who served as(?: the)?) ";
 const number="([a-z0-9]+(?:[- ](?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth))?)";
 const place="(?:united states(?: of america)?|us|american)";
 const a=new RegExp("^"+prefix+number+" "+place+" president$","iu").exec(q);
 const b=new RegExp("^"+prefix+number+" president (?:of|in) (?:the )?"+place+"$","iu").exec(q);
 const n=indexFrom((a||b)?.[1]||"");
 if(n<1||n>terms.length)return null;
 if(n===1)return record({...archive,title:"George Washington’s first inauguration",url:"https://www.archives.gov/milestone-documents/president-george-washingtons-first-inaugural-speech",group:"study:first-president"},"George Washington was the first U.S. president under the Constitution. He took office on April 30, 1789 [1].");
 const [name,start,end]=terms[n-1];
 const years=end?start.slice(0,4)+" to "+end.slice(0,4):"beginning in "+start.slice(0,4);
 return record(house,name+" was the "+n+suffix(n)+" U.S. president ("+years+") [1].");
}
export function historicPresident(date,today,vi=false) {
 const byYear=/^\d{4}$/u.test(date);
 if(!byYear&&!/^\d{4}-\d{2}-\d{2}$/u.test(date))return null;
 if(!byYear){
  const ms=Date.parse(date+"T00:00:00Z");
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)return null;
 }
 const from=byYear?date+"-01-01":date, through=byYear?date+"-12-31":date;
 const asOf=today<checkedThrough?today:checkedThrough;
 if(from>asOf)return null;
 const endDate=through<asOf?through:asOf;
 const listed=terms.filter(([,first,last])=>first<=endDate && (last||asOf)>=from);
 const datePart=byYear&&endDate<through?(vi?date+" (tính đến "+endDate+")":date+" through "+endDate):date;
 if(endDate<terms[0][1]){
  return record(archive,vi?"Danh sách tổng thống Hoa Kỳ theo Hiến pháp bắt đầu với George Washington vào ngày 1789-04-30 [1].":"The National Archives list of U.S. presidents under the Constitution begins with George Washington on 1789-04-30 [1].");
 }
 if(!listed.length){
  // The archive gives separate end and start dates for some 19th-century successions.
  const before=terms.filter(([,first])=>first<from).at(-1);
  const after=terms.find(([,first])=>first>from);
  if(!before?.[2]||!after)return null;
  return record(archive,vi?"Hồ sơ ghi ngày kết thúc của "+before[0]+" là "+before[2]+" và ngày bắt đầu của "+after[0]+" là "+after[1]+". Hồ sơ không nêu tên ai cho ngày "+date+" [1].":"The Archives list "+before[0]+" through "+before[2]+" and "+after[0]+" from "+after[1]+". Their table leaves "+date+" unspecified [1].");
 }
 const names=listed.map(row=>row[0]);
 const sequence=new Intl.ListFormat(vi?"vi":"en",{style:"long",type:"conjunction"}).format(names);
 let answer;
 if(vi){
  answer=names.length===1?sequence+" giữ chức tổng thống Hoa Kỳ "+(byYear?"trong năm ":"vào ngày ")+datePart+" [1].":"Theo thứ tự, "+sequence+" giữ chức tổng thống Hoa Kỳ "+(byYear?"trong năm ":"vào ngày ")+datePart+" [1].";
 }else if(names.length===1){
  answer=sequence+" served as U.S. president "+(byYear?"in ":"on ")+datePart+" [1].";
 }else{
  answer=byYear?"The U.S. presidents who served in "+datePart+" were "+sequence+", in that order [1].":date+" was a transition day. The National Archives list "+sequence+" for that date, in that order [1].";
 }
 return record(archive,answer);
}

// Public records date some 19th-century successions differently. These replies
// identify the National Archives dates and distinguish nonconsecutive presidencies.
const historicName=s=>s.toLowerCase().normalize("NFKD").replace(/[.’']/gu,"").replace(/\s+/gu," ").trim();
const fullNames=new Map(),lastNames=new Map();
for(const [name,started] of terms){
 const full=historicName(name),last=full.split(" ").at(-1);
 if(!fullNames.has(full))fullNames.set(full,{name,starts:[]});
 fullNames.get(full).starts.push(started);
 if(!lastNames.has(last))lastNames.set(last,new Set());
 lastNames.get(last).add(full);
}
function resolveNames(raw) {
 const key=historicName(raw).replace(/^president /u,"");
 if(fullNames.has(key))return [fullNames.get(key)];
 // "John Kennedy" has one match, while "George Bush" has two.
 const words=key.split(" ");
 let possible=lastNames.get(words.at(-1));
 if(!possible)return [];
 if(words.length===1)return [...possible].map(n=>fullNames.get(n));
 if(words.length===2)return [...possible].filter(n=>n.startsWith(words[0]+" ")).map(n=>fullNames.get(n));
 return [];
}
const officeSubject="(?:(?:the )?(?:first )?(?:(?:us|american|united states) )?president(?: of (?:the )?(?:united states(?: of america)?|us))?|(?:the )?(?:us |american )?presidency)";
const namePart="([a-z]+(?: [a-z]+){0,4}?)";
const startPatterns=[
  "^when (?:did|does) "+namePart+" (?:first |originally )?(?:take office(?: as "+officeSubject+")?|become "+officeSubject+"|(?:start|begin) (?:serving )?as "+officeSubject+"|(?:start|begin) (?:his|their) (?:first )?presidency)$",
  "^(?:in )?what (?:year|date) did "+namePart+" (?:first |originally )?(?:take office(?: as "+officeSubject+")?|become "+officeSubject+"|(?:start|begin) (?:serving )?as "+officeSubject+")$",
 ].map(p=>new RegExp(p,"u"));
function namedStart(q) {
 for(const p of startPatterns){const m=p.exec(q);if(m)return m[1];}
 // A specifically identified mistaken date is a premise, not a second record.
 const correction=/^i (?:thought|heard|read) (?:george )?washington (?:started as president|took office|became president) (?:on |in )?(?:[a-z]+ )?\d{1,4}(?: \d{4})? (?:what (?:is|was) the (?:actual |correct )?(?:date|year) (?:he|washington) (?:began|started)(?: serving)? (?:as |in office as )?(?:the )?(?:first )?(?:us |american )?president|when did he (?:actually )?(?:become president|take office))$/u;
 return correction.test(q)?"george washington":"";
}
export function presidentialFirsts(question,items) {
 if(typeof question!=="string"||question.length>245||question.includes("\n")||!/\b(?:president|presidency|office|white house)\b/iu.test(question))return null;
 const q=historicName(question).replace(/\bu\s*s(?:\s*a)?\b/gu,"us").replace(/[,?!:]/gu," ").replace(/\s+/gu," ").trim();
 const dateQuery=namedStart(q);
 if(dateQuery){
  const match=resolveNames(dateQuery);
  if(!match.length)return null;
  if(match.length>1){
   return record(archive,"Which president do you mean? The National Archives list "+new Intl.ListFormat("en",{type:"conjunction",style:"long"}).format(match.map(x=>x.name+" ("+x.starts[0].slice(0,4)+")"))+" [1].");
  }
  const row=match[0];
  if(/\b(?:the )?first (?:us |american |united states )?president\b/u.test(q)&&row.name!=="George Washington")return null;
  const date=s=>new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}).format(new Date(s+"T00:00:00Z"));
  if(row.starts.length>1&&!/\b(?:first|originally)\b/u.test(q)){
   return record(archive,"The National Archives list two separate presidencies for "+row.name+", beginning "+row.starts.map(date).join(" and ")+" [1].");
  }
  const phrasing=["Zachary Taylor","Rutherford B. Hayes","Calvin Coolidge"].includes(row.name)?"The National Archives list "+date(row.starts[0])+" as the beginning of "+row.name+"’s presidency":row.name+" first took office as U.S. president on "+date(row.starts[0]);
  return record(archive,phrasing+" [1].");
 }
 const whiteHouse=/^(?:(?:who|which (?:us |american )?president) (?:was the first (?:us |american )?president to |first )(?:live|reside) in (?:the )?white house|who was the first (?:president|resident|occupant) (?:in|of) (?:the )?white house|(?:did|was) (?:president )?(?:george washington|washington|john adams) (?:ever (?:live|reside) in|(?:the )?first (?:president )?to (?:live|reside) in|live in) (?:the )?white house|when did (?:president )?john adams (?:first )?(?:move into|move in to|take up residence in) (?:the )?white house)$/u;
 if(!whiteHouse.test(q))return null;
 const ref=items.find(r=>r.group==="study:first-white-house"&&r.details?.kind==="study note"&&r.url);
 if(!ref)return null;
 if(/^(?:did|was) (?:president )?(?:george )?washington\b/u.test(q))return record(ref,"No. George Washington chose the site and lived in New York and Philadelphia during his presidency. John Adams was the first president to move into the White House, on November 1, 1800 [1].");
 return record(ref,"John Adams was the first president to live in the White House. He moved in on November 1, 1800 [1].");
}
