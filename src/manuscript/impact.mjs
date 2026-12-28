import {context,occurrences} from './occurrences.mjs';
import {StudioError} from '../studio-fields.mjs';

export function affectedWork(book,p,chapter){
  if(!chapter?.accepted||chapter.accepted.revision!==chapter.id&&chapter.id!==chapter.latest)return null;
  const work=book.workFromApproval(p,chapter.accepted.id);
  return work.passages.length?work:null;
}

function matches(body,text,at){
  if(!text)throw new StudioError('Choose a nonempty passage.');
  const positions=occurrences(body,text);
  const index=at===null?0:positions.indexOf(at);
  if(index<0)throw new StudioError('Choose a match in this draft.');
  if(!positions.length)return null;
  const start=positions[index];
  return {index,total:positions.length,previous:positions[index-1],next:positions[index+1],
    excerpt:context(body,start,start+text.length)};
}

export function reviewImpact(book,p,revision,query,offset){
  const selected=query.has('start')&&query.has('end');
  if(!query.has('source')||query.size!==1+2*Number(selected)+Number(query.has('at'))||
    query.getAll('source').length!==1||query.has('at')&&!selected)
    throw new StudioError('Open a selection from the source review.');
  const chapter=book.open(p,revision);
  if(!chapter.accepted||chapter.accepted.id!==query.get('source'))
    throw new StudioError('The approval changed. Reopen the chapter.',409);
  const work=affectedWork(book,p,chapter);
  if(!work)throw new StudioError('Reopen the current draft to see which adaptations it affects.',409);
  const {passages}=work;
  const start=selected?offset(query.get('start')):null,end=selected?offset(query.get('end')):null;
  const index=selected?passages.findIndex(item=>item.start===start&&item.end===end):0;
  const group=passages[index];
  if(!group)throw new StudioError('Choose a selection used by a film or game.');
  const withdraw=chapter.id===chapter.accepted.revision;
  if(withdraw&&query.has('at'))throw new StudioError('Open an approved selection.');
  const source=withdraw?chapter:book.open(p,chapter.accepted.revision);
  const excerpt=context(source.body,group.start,group.end);
  const match=withdraw?null:matches(chapter.body,excerpt.text,query.has('at')?offset(query.get('at')):null);
  return {revision,title:chapter.title,version:chapter.version,approval:chapter.accepted,withdraw,
    work,index,excerpt,match};
}
