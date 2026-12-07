import {comparesFiles} from "./source-coverage.js";
import {searchNotes} from "./notes.js";
import {followSources} from "./follow-ups.js";

const cacheLimit=24;
function sameDocs(a,b){return a.length===b.length && a.every((d,i)=>d===b[i]);}
export function currentRef(ref,docs) {
  if (!ref?.blob || ref.public) return null;
  const doc=docs.find(d=>d.blob===ref.blob && d.name===ref.name);
  if (!doc) return null;
  const matches=c=>c&&(c.page||0)===(ref.page||0) && (c.anchor||"")===(ref.anchor||"") &&
    (c.text===(ref.rawText||ref.text) || (ref.original && c.text.includes(ref.text)));
  const index = Number(ref.section)-1;
  if (matches(doc.chunks[index])) return {...ref};
  const moved = doc.chunks.findIndex(matches);
  return moved < 0 ? null : {...ref,section:doc.chunks[moved].section || moved+1};
}
export function explicitReference(q) {
  return /^(?:(?:okay|ok|wait|so)[, ]+)?(?:explain (?:it|this|that|(?:step|source|part)\s*\d+)|(?:why|how) (?:this|that) (?:one|step|number)|where did (?:the )?[-+]?\d+(?:\.\d+)?(?: units?)? come from|show (?:me )?(?:the (?:steps|math)|source\s*\d+)|give me real numbers|what do you mean|wdym|why is that true)[?!. ]*$/i.test(q.trim());
}
export function passageCache() {
  let revision="", set=[], entries=new Map();
  return {
    async find(q,docs,api,signal,{stamp,context,selection,clock,originalQuestion,detachPrevious=false,allFiles=false,automatic=false}){
      if(revision!==stamp || !sameDocs(set,docs)){
        entries.clear();set=docs.slice();revision=stamp;
      }
      const prior=context?.last?.refs || [];
      const broad=docs.length>1&&(allFiles||(!automatic&&comparesFiles(originalQuestion||q)));
      const key=(broad?"all:":automatic?"auto:":"top:")+q;
      const canReuse=!broad&&stamp && context?.last?.sourceRevision===stamp && !detachPrevious && (explicitReference(originalQuestion) || selection?.shortAsk);
      if(canReuse && prior.length && prior.length<=5) {
        const live=prior.map(ref=>currentRef(ref,docs));
        if(live.every(Boolean)){
          clock.used("reused");
          return followSources(live,context,docs);
        }
      }
      const cached=stamp&&entries.get(key);
      let ranked;
      if(cached){clock.used("reused");ranked=cached;}
      else{
        clock.used("searched");
        ranked=await searchNotes(broad?(originalQuestion||q):q,docs,api,signal,broad,automatic);
        signal.throwIfAborted();
        if(stamp && revision===stamp && sameDocs(set,docs)){
          if(entries.size>=cacheLimit)entries.delete(entries.keys().next().value);
          entries.set(key,ranked);
        }
      }
      return (broad?ranked:followSources(ranked,detachPrevious?null:context,docs)).map(r=>({...r}));
    }
  };
}
