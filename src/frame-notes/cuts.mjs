import {changedRanges,clockAt,sourceAt} from '../edits/timeline.mjs';
import {StudioError} from '../studio-fields.mjs';
import {reviewClock} from './notes.mjs';

export function otherCuts(edits,p,view){
  if(!view.pass||!view.source.edit)return [];
  const pinned=new Set(edits.pins(p).map(v=>v.id));
  return edits.history(p,view.source.edit.id).filter(v=>v.print_id!==view.file.id&&pinned.has(v.print_id))
    .map(v=>({movie:v.print_id,version:v.version,id:v.id}));
}

function renderClock(saved){
  const {frames,fps,width,height}=saved.receipt;
  if(saved.edit.length!==frames||saved.edit.plan.fps!==fps)
    throw new StudioError('This render has a different frame clock. Check the saved edit.',409);
  return reviewClock({frames,width,height,fps,duration:frames/fps});
}

// The anchor belongs to the original pass. Only the primary source clock
// crosses cuts. A removed moment can have a join, never a substitute mark.
function locate(before,after,frame){
  const source=sourceAt(before,frame);
  if(source===null)throw new StudioError('Check the original review frame.',409);
  const hit=clockAt(after,source);
  let join=null,change=null;
  if(hit===null){
    const clips=after.clips,i=clips.findIndex(c=>c.start>source);
    if(i>0)join={first:clips[i-1].end,last:clips[i].start-1,frame:clips[i].dest};
  }else{
    change=changedRanges(before,after).find(r=>source>=r.from&&source<r.to)?.kind??null;
  }
  return {source,frame:hit,join,change};
}

export async function compareCut(p,movie,review,{store,query,response,libraryFiles,check}){
  const book=store.frameNotes,edits=store.library.edits;
  const view=book.open(p,movie,review);
  const slot=query.get('at');
  const note=/^(0|[1-9]\d?)$/.test(slot)&&view.pass.notes[Number(slot)];
  const other=otherCuts(edits,p,view).find(c=>c.movie===query.get('compare'));
  if(!note||!other)throw new StudioError('Choose a saved note and another pinned render of this edit.',404);
  const before=edits.open(p,view.source.edit.id),after=edits.open(p,other.id);
  const clock=renderClock(after);
  if(before.family!==after.family||before.edit.plan.main!==after.edit.plan.main||
      renderClock(before).fps!==clock.fps)
    throw new StudioError('Check two versions of the same recording and frame rate.',409);
  const result=locate(before.edit,after.edit,note.frame);
  for(const file of [view.file,after.output]){
    await libraryFiles.verify(file);
    check();
  }
  for(const file of [view.file,after.output]){
    if(book.file(p,file.id).sha256!==file.sha256)throw new StudioError('Reopen the original render.',409);
  }
  response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
  // Edit recordings compares one version with its direct parent. A distant
  // revision could otherwise lead to a preference on the wrong pair.
  const later=after.parent===before.id?after:before.parent===after.id?before:null;
  const reviewEdit=later&&result.change?later.id:undefined;
  response.end(JSON.stringify({...result,version:other.version,clock,asset:after.output.asset_id,reviewEdit}));
}
