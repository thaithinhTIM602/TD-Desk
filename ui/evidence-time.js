// A period in an abbreviation does not end a source claim in the middle of a time range.
export const sentenceGap=String.raw`(?<=[.!?])(?<!\bU\.[SKN]\.)(?<!\bH\.R\.)(?<!\b(?:e\.g|i\.e)\.)(?!(?<=[ap]\.m\.)\s+(?:to|through|until|and|or|on|in|at|with|for|from|except|local|eastern|central|mountain|pacific|atlantic|greenwich|british|japan|hong|new|utc|gmt|[ecmp][sd]?t|jst|hkt)\b)\s+`;
const zoneNames = {
  "et":"Eastern","eastern":"Eastern","eastern time":"Eastern","est":"Eastern standard","eastern standard time":"Eastern standard",
  "edt":"Eastern daylight","eastern daylight time":"Eastern daylight",
  "ct":"Central","central":"Central","central time":"Central","cst":"Central standard","cdt":"Central daylight",
  "pt":"Pacific","pacific":"Pacific","pacific time":"Pacific","pst":"Pacific standard","pdt":"Pacific daylight",
  "utc":"UTC","gmt":"UTC","jst":"Japan","japan standard time":"Japan","hkt":"Hong Kong","hong kong time":"Hong Kong",
};
const zones=Object.keys(zoneNames).sort((a,b)=>b.length-a.length).join("|");
const clock=new RegExp("\\b(?:(0?[1-9]|1[0-2])(?::([0-5]\\d))?\\s*([ap])\\.?m\\b\\.?|([01]\\d|2[0-3]):([0-5]\\d)(?=\\s*(?:"+zones+")\\b))(?:\\s+("+zones+")\\b)?","gi");
function timezoneFits(claim, source) {
  if(!claim)return true;
  if(!source)return false;
  return claim===source || source.startsWith(claim+" ");
}
export function timeFacts(text) {
  let last=0;
  const clocks=[], raw=String(text).replace(/[*_]/g,"");
  const rest=raw.replace(clock,(full,h,m,half,h24,m24,z,at)=>{
    let minute=h24!==undefined?Number(h24)*60+Number(m24):((Number(h)%12)+(half.toLowerCase()==="p"?12:0))*60+Number(m||0);
    let range=clocks.length>0 && /^(?:\s*(?:to|through|until|[-–—])\s*)$/i.test(raw.slice(last,at));
    const zone=z?zoneNames[z.toLowerCase()]:"";
    if(range && zone && !clocks.at(-1).zone)clocks.at(-1).zone=zone;
    clocks.push({minute,zone:zone||(range?clocks.at(-1)?.zone||"":""),range});
    last=at+full.length;
    return " clock ";
  });
  return {clocks,rest};
}
export function timesSupported(claim,source) {
  if(!claim.length)return true;
  // A quoted interval must keep the order and both endpoints of a source interval.
  let start=0;
  for(let i=0;i<claim.length;i++){
    const want=claim[i];let found=-1;
    for(let j=start;j<source.length;j++){
      const provided=source[j];
      if(want.range && (j!==start||!provided.range))break;
      if(want.minute===provided.minute && timezoneFits(want.zone,provided.zone)){found=j;break;}
    }
    if(found===-1)return false;
    start=found+1;
  }
  return true;
}
