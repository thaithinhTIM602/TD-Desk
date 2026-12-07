export async function courseSources(raw,course,fn) {
 const path="/desk/lab/projects/"+course;
 for(let tries=0;tries<5;tries++){
  const p=await raw(path);if(!fn(p))return p;
  try{return await raw(path,"PUT",JSON.stringify(p))}catch(e){if(!e.message.includes("changed in another tab")||tries===4)throw e}
 }
}
export async function registerFile(raw,course,doc,expected){
 await courseSources(raw,course,p=>{
  p.sources??=[];
  const same=p.sources.filter(s=>s.name===doc.name);
  if(same.length===1&&same[0].blob===doc.blob)return false;
  if(expected!==undefined&&same.length&&same.at(-1).blob!==expected)throw Error("The project file changed in another tab. Reopen Source notes before replacing it.");
  p.sources=p.sources.filter(s=>s.name!==doc.name);
  p.sources.push({id:crypto.randomUUID(),name:doc.name,blob:doc.blob,type:doc.type||"application/octet-stream",kind:doc.kind,
    blocks:doc.chunks.map(c=>({page:c.page||0,loc:c.page?"PDF p. "+c.page:c.anchor||"Passage "+c.section,text:c.text}))});return true
 });
}
export async function withCourseFiles(raw,course,notes) {
 const p=await raw("/desk/lab/projects/"+course);const newest=new Map();
 for(const s of p.sources||[])newest.set(s.name,s);
 const items=[...notes];
 for(const s of newest.values()){
  if(!s.blocks?.length||items.some(d=>d.blob===s.blob&&d.name===s.name))continue;
  const older=items.findIndex(d=>d.name===s.name);const prior=older>=0?items.splice(older,1)[0]:null;
  items.push({id:s.id,projectSource:true,priorIndex:prior?{id:prior.id,blob:prior.blob||""}:null,name:s.name,blob:s.blob,type:s.type,kind:s.kind,
   pages:Math.max(0,...s.blocks.map(b=>b.page||0)),chunks:s.blocks.map((b,i)=>({page:b.page||null,anchor:b.loc,section:i+1,text:b.text}))});
 }
 return items;
}
