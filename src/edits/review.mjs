import {reviewQuestions} from '../review-questions.mjs';
import { StudioError } from '../studio-fields.mjs';
import {activeLabel,labelWindows} from './labels.mjs';
import { modes } from './timeline.mjs';

// Only generated numbers and fixed labels enter the initial crew question.
export function editReview(saved,game){
  const {edit,version,id,title}=saved;
  const {fps,from,to,ranges,mic,micChannel,bed,screen}=edit.plan;
  const input=micChannel==='left'?'Left':'Right';
  // Prefer the first join across a cut. A continuous recording still has
  // a first change of track or sound, or just its opening frame.
  const {clips}=edit;
  const labels=labelWindows(edit).filter(row=>row.first!==null);
  const titleCue=labels[0]&&{start:labels[0].first,dest:labels[0].start};
  const at=clips.find((clip,i)=>i>0&&clip.start>clips[i-1].end)??titleCue??clips[1]??clips[0];
  const shown=activeLabel(labels,at.dest);
  const focus=`Check edit frame ${at.dest} · primary source frame ${at.start} · zero-based.`;
  const assembly=ranges.filter(r=>r.to>from&&r.from<to).slice(0,10)
    .map(r=>modes[r.kind]+' · '+Math.max(from,r.from)+'–'+Math.min(to,r.to));
  const shared=`Recording edit v${version} · ${fps} fps · Source frames ${from}–${to}, end excluded. `+
    `Keep ${edit.length} frames. ${edit.removed} removed. ${edit.risks.length} speech flags. `+
    (screen?'Two pictures. ':'Single picture. ')+(mic?'Separate microphone. ':'Primary sound. ')+(bed?'Music or ambience. ':'')+
    (shown?`On-screen label · ${shown.item.corner} · ${shown.end-shown.start} frames. `:'')+
    (micChannel?input+' in both channels. ':'Timing only. ')+
    `Media and words unseen. First changes in source frames\n${assembly.join('\n')||'None'}`;
  const review=reviewQuestions([shared,focus],{
    editor:shown?'Editor, propose a test for reading the label without losing the action.':
      'Editor, suggest one check here for '+(game?'action and feedback.':'meaning or continuity.'),
    'sound-effects-designer':'Sound Effects Designer, propose a listening test at the same frame, '+
      (micChannel?`including what could be lost from the ${micChannel==='left'?'right':'left'} channel.`:'including what could be lost.')
  });
  return {id,title,version,assembly:[focus,...assembly],...review,recording:true};
}

export function attachEdit(db,projectId,id,{brief=null,mission=null},created=true){
  if(!created){
    const prior=db.prepare('SELECT edit_id FROM recording_discussion WHERE brief_id=?').get(brief);
    if(prior?.edit_id!==id)throw new StudioError('Use a new post for another recording edit.',409);
    return;
  }
  if(id===undefined)return;
  if(!db.prepare('SELECT 1 FROM recording_edit WHERE project_id=? AND id=?').get(projectId,id))
    throw new StudioError('Open an edit from this project.',404);
  db.prepare('INSERT INTO recording_discussion VALUES (?,?,?)').run(brief,mission,id);
}
