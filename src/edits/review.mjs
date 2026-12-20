import { StudioError } from '../studio-fields.mjs';
import { modes } from './timeline.mjs';

// Only generated numbers and fixed labels enter the initial crew question.
export function editReview(saved,game){
  const {edit,version,id,title}=saved;
  const {fps,from,to,ranges,mic,bed,screen}=edit.plan;
  const assembly=ranges.filter(r=>r.to>from&&r.from<to).slice(0,10)
    .map(r=>modes[r.kind]+' · '+Math.max(from,r.from)+'–'+Math.min(to,r.to));
  const question=`Recording edit v${version} · ${fps} fps · Source frames ${from}–${to}, end excluded. `+
    `Keep ${edit.length} frames. ${edit.removed} removed. ${edit.risks.length} speech flags. `+
    (screen?'Two pictures. ':'Single picture. ')+(mic?'Separate microphone. ':'Primary sound. ')+(bed?'Music or ambience. ':'')+
    `Timing only. Media and words unseen. First changes in source frames\n${assembly.join('\n')||'None'}\n`+
    'Editor, identify a transition to check for '+(game?'action and feedback. ':'meaning or continuity. ')+
    'Sound Effects Designer, propose a listening test at the same frame, including what could be lost.';
  return {id,title,version,assembly,question,crew:['editor','sound-effects-designer'],recording:true};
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
