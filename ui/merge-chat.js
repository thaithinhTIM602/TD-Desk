const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const unique=items=>[...new Map(items.map(item=>[JSON.stringify(item),item])).values()];
export function fromRecord(record) {
  const turns=(record.turns||[]).map((t,i)=>({...t,turnID:t.turnID||"legacy-"+i}));
  return {draft:record.draft||"",queuedFollowup:record.queuedFollowup||"",picture:record.picture||null,
    turns,settings:record.settings||{},title:record.title||"",recovered:record.recovered||[]};
}
function mergeTurns(base,local,remote) {
  if(equal(base,local))return remote;
  if(equal(base,remote)||equal(local,remote))return local;
  const original=new Map(base.map(t=>[t.turnID,t]));
  const byID=new Map(remote.map(t=>[t.turnID,t]));
  for(const t of local){
    const before=original.get(t.turnID), other=byID.get(t.turnID);
    if(equal(t,before))continue;
    if(!other||equal(other,before)||equal(other,t)){byID.set(t.turnID,t);continue;}
    // A streaming turn is one immutable request. Delayed snapshots must
    // neither overwrite its final answer nor create a duplicate visible turn.
    if(t.question===other.question && (t.resume||other.resume)){
      let best;
      if(!t.resume||!other.resume)best=t.resume?other:t;
      else if(!!t.resume.request!==!!other.resume.request)best=t.resume.request?t:other;
      else best=(t.answer||"").length>(other.answer||"").length?t:other;
      byID.set(t.turnID,best);continue;
    }
    // Concurrent edits to different turn fields compose. Keep both answers if both modified the same content.
    const merged={...other};
    let collision=false;
    for(const [k,v] of Object.entries(t))if(!equal(v,before?.[k])){
      if(!equal(other[k],before?.[k])&&!equal(other[k],v))collision=true;
      merged[k]=v;
    }
    if(collision){const id=crypto.randomUUID();byID.set(id,{...t,turnID:id});}else byID.set(t.turnID,merged);
  }
  const present=new Set(local.map(row=>row.turnID));
  for(const t of base)if(!present.has(t.turnID)&&equal(byID.get(t.turnID),t))byID.delete(t.turnID);
  return [...byID.values()];
}
export function mergeChat(base,local,remote) {
  if(!base||!remote||base===remote)return local;
  const merged={...remote,turns:mergeTurns(base.turns,local.turns,remote.turns)};
  const alternatives=remote.recovered.filter(x=>!base.recovered.some(b=>equal(b,x))||local.recovered.some(b=>equal(b,x)));
  alternatives.push(...local.recovered.filter(x=>!base.recovered.some(b=>equal(b,x))));
  let clash=false;
  for(const k of ["draft","queuedFollowup","picture","title"]){
    if(equal(local[k],base[k]))continue;
    if(k!=="title"&&remote[k]&&!equal(remote[k],local[k])&&!equal(remote[k],base[k]))clash=true;
    merged[k]=local[k];
  }
  if(clash)alternatives.push({draft:remote.draft,queuedFollowup:remote.queuedFollowup,picture:remote.picture});
  merged.recovered=unique(alternatives);
  merged.settings={...remote.settings};
  for(const [k,v] of Object.entries(local.settings))if(!equal(v,base.settings[k]))merged.settings[k]=v;
  return merged;
}
