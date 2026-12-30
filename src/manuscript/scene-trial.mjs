import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

// Follow a cited selection in both directions. A sibling that happens to
// share the same parent, a different medium or a past selection stays out.
export function trialRows(trace,group){
  const {entries,proposal,chapters}=trace;
  if(chapters.get(group.revision)?.decision!==group.decision)return [];
  const eligible=new Map(),down=new Set(),up=new Set();
  const cited=new Set(group.links.map(r=>r.id));
  for(const r of entries){
    if(!r.active||!['all','game'].includes(r.scope)||r.parent&&!eligible.has(r.parent))continue;
    eligible.set(r.id,r);
    if(cited.has(r.id)){
      up.add(r.id);
      down.add(r.id);
    }else if(down.has(r.parent))down.add(r.id);
  }
  if(!down.size)return [];
  for(const id of up){
    const parent=eligible.get(id).parent;
    if(parent)up.add(parent);
  }
  const choices=[...eligible.values()].filter(r=>down.has(r.id)||up.has(r.id));
  if(proposal?.available&&!proposal.moved&&choices[0]===entries[0])choices.unshift(proposal);
  return choices.map(({id,pick,topic,label,medium,name,version,guide})=>({
    id,pick,topic,label,medium,name,version,guide,proposal:id===proposal?.id
  }));
}

export function sceneTrial(book,p,take,ref){
  const trace=book.trace(p,ref);
  const group=trace.passages.find(g=>g.takes.some(t=>t.id===take&&t.current));
  const rows=group?trialRows(trace,group):[];
  if(!rows.length)throw new StudioError('Open the current linked take from Continuity.',409);
  const receipt=createHash('sha256').update(JSON.stringify([p,take,ref,rows])).digest('hex');
  return {ref,receipt,rows};
}
