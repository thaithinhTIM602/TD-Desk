// Convert a time supplied by the learner. The chosen date determines the actual UTC
// offset at each location, including skipped and repeated local times at a clock change.
const zones = [
  [
    "America/New_York",
    "New York",
    /\b(?:eastern(?: time)?|new york(?: time)?|jersey city|ET)\b/gi,
  ],
  ["Etc/GMT+5", "EST (fixed UTC−5)", /\bEST\b/g],
  ["Etc/GMT+4", "EDT (fixed UTC−4)", /\bEDT\b/g],
  [
    "America/Los_Angeles",
    "Los Angeles",
    /\b(?:pacific(?: time)?|los angeles|san jos[eé],? (?:california|ca)|california(?: time)?|PT)\b/gi,
  ],
  ["America/Denver","Denver",/\b(?:denver|mountain time)\b/gi],
  ["America/Chicago", "Chicago", /\b(?:chicago|central time)\b/gi],
  ["America/Toronto", "Toronto", /\b(?:toronto(?: time)?)\b/gi],
  ["America/Mexico_City", "Mexico City", /\b(?:mexico city(?: time)?)\b/gi],
  ["America/Sao_Paulo", "São Paulo", /\b(?:S[aã]o Paulo|Bras[ií]lia time)\b/gi],
  [
    "Europe/London",
    "London",
    /\b(?:london(?: time)?|UK time|british time)\b/gi,
  ],
  ["Europe/Paris", "Paris", /\b(?:paris(?: time)?|france time)\b/gi],
  [
    "Europe/Berlin",
    "Berlin",
    /\b(?:berlin(?: time)?|germany time|frankfurt(?: time)?)\b/gi,
  ],
  [
    "Asia/Shanghai",
    "mainland China",
    /\b(?:shanghai(?: time)?|shenzhen(?: time)?|beijing(?: time)?|china standard time|china time)\b/gi,
  ],
  [
    "Asia/Seoul",
    "Seoul",
    /\b(?:seoul(?: time)?|korea(?:n)? (?:standard )?time|KST)\b/gi,
  ],
  ["Asia/Taipei", "Taipei", /\b(?:taipei(?: time)?|taiwan time)\b/gi],
  [
    "Asia/Jakarta",
    "Jakarta",
    /\b(?:jakarta(?: time)?|western indonesian time|WIB)\b/gi,
  ],
  [
    "Asia/Riyadh",
    "Riyadh",
    /\b(?:riyadh(?: time)?|saudi (?:arabia[n]? )?time)\b/gi,
  ],
  ["Africa/Lagos", "Lagos", /\b(?:lagos(?: time)?|west africa time|WAT)\b/gi],
  [
    "Asia/Ho_Chi_Minh",
    "Vietnam",
    /\b(?:viet ?nam(?:ese)?(?: time)?|ho chi minh(?: city)?|hanoi|ICT)\b/gi,
  ],
  [
    "Asia/Tokyo",
    "Tokyo",
    /\b(?:tokyo(?: time)?|japan(?:ese)?(?: time)?|JST)\b/gi,
  ],
  ["Asia/Hong_Kong", "Hong Kong", /\b(?:hong kong(?: time)?|HKT)\b/gi],
  ["Asia/Singapore", "Singapore", /\b(?:singapore(?: time)?|SGT)\b/gi],
  [
    "Asia/Kolkata",
    "India",
    /\b(?:mumbai|kolkata|india(?:n)?(?: standard)? time)\b/gi,
  ],
  ["Australia/Sydney", "Sydney", /\b(?:sydney(?: time)?)\b/gi],
  ["Pacific/Honolulu", "Hawaii", /\b(?:honolulu|hawaii(?: time)?|HST)\b/gi],
  ["Europe/Lisbon","Lisbon",/\b(?:lisbon|lisboa)\b/gi],
  ["Europe/Zurich","Zurich",/\bz[uü]rich\b/gi],
  ["Asia/Dubai","Dubai",/\b(?:dubai|abu dhabi)\b/gi],
  ["Africa/Johannesburg","Johannesburg",/\b(?:johannesburg|cape town)\b/gi],
  ["Asia/Bangkok","Bangkok",/\bbangkok\b/gi],
  ["Pacific/Auckland","Auckland",/\bauckland\b/gi],
  ["UTC", "UTC", /\b(?:UTC|GMT)\b/g],
];
const dates = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const months="(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
function givenDates(q) {
  const found=[];
  for(const m of q.matchAll(/\b((?:19|20)\d\d)-(\d\d)-(\d\d)\b/g))found.push({parts:m.slice(1).map(Number),at:m.index,end:m.index+m[0].length});
  const month = text=>dates.indexOf(text.slice(0,3).toLowerCase())+1;
  const year="((?:19|20)\\d{2})\\b",day="(\\d{1,2})(?:st|nd|rd|th)?";
  for(const m of q.matchAll(new RegExp("\\b"+months+"\\.?\\s+"+day+"[,]?\\s+"+year,"gi")))found.push({parts:[+m[3],month(m[1]),+m[2]],at:m.index,end:m.index+m[0].length});
  for(const m of q.matchAll(new RegExp("\\b"+day+"\\s+"+months+"\\.?[,]?\\s+"+year,"gi")))found.push({parts:[+m[3],month(m[2]),+m[1]],at:m.index,end:m.index+m[0].length});
  return found;
}
const formatters = new Map();
function wall(ms, id) {
  if(id.startsWith("offset:"))return wall(ms+Number(id.slice(7))*60000,"UTC");
  let fmt = formatters.get(id);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: id,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(id, fmt);
  }
  const obj = Object.fromEntries(
    fmt
      .formatToParts(ms)
      .filter((x) => x.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  );
  return [obj.year, obj.month, obj.day, obj.hour, obj.minute];
}
const stamp = ([year, month, day, hour, minute]) =>
  Date.UTC(year, month - 1, day, hour, minute);
export function resolveWall(parts, id) {
  const guess = stamp(parts);
  const offsets = new Set(
    [-86400000, 0, 86400000].map(
      (dx) => stamp(wall(guess + dx, id)) - (guess + dx),
    ),
  );
  return [...offsets]
    .map((offset) => guess - offset)
    .filter((ms) => wall(ms, id).every((x, i) => x === parts[i]))
    .sort((a, b) => a - b);
}
const displayClocks=new Map();
function formatLocal(ms, zone) {
  if(zone.startsWith("offset:")){
    const minutes=Number(zone.slice(7)),abs=Math.abs(minutes);
    const label="GMT"+(minutes<0?"−":"+")+Math.floor(abs/60)+(abs%60?":"+String(abs%60).padStart(2,"0"):"");
    return formatLocal(ms+minutes*60000,"UTC").replace(/GMT(?:[+-]0)?$|UTC$/u,label);
  }
  if (!displayClocks.has(zone)) displayClocks.set(zone,new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "long",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "shortOffset",
  }));
  return displayClocks.get(zone).format(ms);
}
export function marketClock(q) {
  if (
    !/\b(?:what time|when is that|convert|local time|time in|equivalent time|when it is|when it[’']s)\b/i.test(
      q,
    ) ||
    !/\b(?:in|to|for|and)\b/i.test(q) ||
    /\b(?:what (?:else|happens)|actually (?:open|trading)|confirm (?:launch|whether)|how long|compare returns|is (?:it|the (?:exchange|market)) (?:open|closed)|can (?:I|we) trade|what (?:can|could) (?:I|we) trade|why|holiday schedule|settle(?:s|ment)?)\b/i.test(
      q,
    )
  )
    return null;
  const zoneMatches=[], offsets=[];
  for(const m of q.matchAll(/\b(?:UTC|GMT)\s*([+−-])\s*(\d{1,2})(?::?(\d{2}))?(?![\w:])/gi)){
    const h=Number(m[2]),minute=Number(m[3]||0);
    if(h>14 || minute>=60 || h===14&&minute>0)return "Give a UTC offset between UTC−14:00 and UTC+14:00, with minutes from 00 to 59.";
    const value=(m[1]==="+"?1:-1)*(60*h+minute);
    const z={id:"offset:"+value,label:"UTC"+(value<0?"−":"+")+String(h).padStart(2,"0")+":"+String(minute).padStart(2,"0"),start:m.index,end:m.index+m[0].length};
    zoneMatches.push(z);offsets.push(z);
  }
  for (const [id, label, re] of zones){
    for (const m of q.matchAll(re)){
      if(offsets.some(z=>z.start<=m.index&&m.index<z.end))continue;
      const city=/^hanoi$/i.test(m[0])?"Hanoi, Vietnam":/^ho chi minh/i.test(m[0])?"Ho Chi Minh City, Vietnam":/^jersey city/i.test(m[0])?"Jersey City":/^mumbai$/i.test(m[0])?"Mumbai, India":label;
      zoneMatches.push({id,label:city,start:m.index,end:m.index+m[0].length});
    }
  }
  zoneMatches.sort((a,b)=>a.start-b.start);
  if (zoneMatches.length && /\b(?:CST|IST|BST|AST)\b/.test(q))return "Which city do you mean by that time-zone abbreviation? Use a city such as Chicago, Shanghai, London or Mumbai.";
  const writtenOffsets=[...q.matchAll(/\b(?:UTC|GMT)\s*[+−-]/gi)];
  if(writtenOffsets.some(mark=>!offsets.some(z=>z.start===mark.index)))return "Give the UTC offset in hours and minutes, for example UTC+05:30.";
  if (zoneMatches.length < 2) return null;
  if (/\b\d{1,4}\/\d{1,2}\/\d{1,4}\b/.test(q))return "Write the date as YYYY-MM-DD or spell out the month so the day and month are clear.";
  const times = [
    ...q.matchAll(
      /\b(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)(?!\w)|\b([01]?\d|2[0-3]):([0-5]\d)\b|\b(noon|midnight)\b/gi,
    ),
  ];
  const clockTimes=times.filter(m=>!offsets.some(z=>m.index>=z.start && m.index<z.end));
  if (clockTimes.length !== 1) return null;
  const t = clockTimes[0];
  let h = t[1] ? +t[1] : +t[4],
    minute = +(t[2] || t[5] || 0);
  if (t[6]) h = t[6].toLowerCase()==="noon" ? 12 : 0;
  if (t[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (t[3][0].toLowerCase() === "p" ? 12 : 0);
  }
  const mentions=givenDates(q);
  if(mentions.length>1)return "Which one date should I convert? Send one local date and time per request.";
  const mention=mentions[0], requested=mention?.parts;
  function gap(from,to) {
    let value=q.slice(from,to);
    if(mention && mention.at>=from && mention.end<=to){
      value=q.slice(from,mention.at)+" "+q.slice(mention.end,to);
      value=value.replace(/\b(?:on|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/gi," ");
    }
    return value.replace(/[,()]/gu," ").trim();
  }
  const after=zoneMatches.find(z=>z.start>=t.index+t[0].length && /^(?:in|at|from)?$/i.test(gap(t.index+t[0].length,z.start)));
  const before=zoneMatches.filter(z=>z.end<=t.index && /^(?:at|is|time at)?$/i.test(gap(z.end,t.index))).at(-1);
  const originBefore = before && /\b(?:from|when (?:it is|it['’]s))\s*$/i.test(q.slice(0,before.start));
  const source=originBefore ? before : after || before;
  if(!source)return null;
  const targets=[...new Map(zoneMatches.filter(z=>z!==source).map(z=>[z.id+"/"+z.label,z])).values()];
  if(!requested && targets.every(z=>z.id===source.id))
    return "Both places follow the same time zone, so the local clock time is the same in each.";
  if (!requested)
    return (
      "What date is the " +
      source.label +
      " time for? The offset between the two locations can change during the year."
    );
  const [year, month, day] = requested,
    calendar = new Date(Date.UTC(year, month - 1, day));
  if (
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() !== month - 1 ||
    calendar.getUTCDate() !== day
  )
    return "That calendar date doesn’t exist. Check the month and day of the session.";
  const statedWeekday=q.match(/\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/i);
  if(statedWeekday && ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"][calendar.getUTCDay()]!==statedWeekday[1].toLowerCase())
    return "The weekday and calendar date disagree. Which date did you mean?";
  const found = resolveWall([...requested, h, minute], source.id);
  if (!found.length)
    return (
      "That local time does not occur in " +
      source.label +
      " on the given date because the clock moves forward."
    );
  const lines = found.map(
    (ms) =>
      formatLocal(ms, source.id) +
      " in " +
      source.label +
      " is " +
      targets.map(z=>formatLocal(ms,z.id)+" in "+z.label).join(" and ") +
      ".",
  );
  return (
    (lines.length > 1
      ? "The clock repeats that local time. The two possible conversions are below.\n\n"
      : "") + lines.join("\n\n")
  );
}
