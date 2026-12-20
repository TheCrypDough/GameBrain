import { StudioError } from '../studio-fields.mjs';
import { roles } from './plan.mjs';

// Select only structural facts for the question. User-authored directions,
// titles, filenames, image data and identifiers stay on the private page.
export function referenceReview(set,game) {
  const assembly=set.items.map(({index,role,tag,file,proxy,start,end})=>
    `${index}. ${roles[role][0]}${file?.pinned?(tag?' '+tag:''):' missing'}${proxy?'*':''}${start!==null?' '+start+'–'+end+'f':''}`);
  const focus=game?'Asset Librarian, trace dependencies and propose one test in gameplay.':
    'Continuity Editor, suggest one test for screen direction and identity through the cut.';
  const question=`Shot references v${set.version} · ${set.frames} frames at ${set.fps} fps · ${set.issues.length} open checks. `+
    'Order only. Files and permissions unseen. * replaces stand-in.\n'+assembly.join('\n')+'\n'+focus+
    ' Asset Rights Specialist, which permissions and credits need checking?';
  return {id:set.id,title:set.title,version:set.version,assembly,question,
    crew:[game?'asset-librarian':'continuity-editor','asset-rights-specialist']};
}
export function attachReference(db,projectId,set,{brief=null,mission=null},created=true) {
  if(!created){
    const prior=db.prepare('SELECT set_id FROM reference_discussion WHERE brief_id=?').get(brief);
    if(prior?.set_id!==set)throw new StudioError('Use a new post for another reference set.',409);
    return;
  }
  if(set===undefined)return;
  if(!db.prepare('SELECT 1 FROM shot_reference WHERE project_id=? AND id=?').get(projectId,set))
    throw new StudioError('Open a reference set from this project.',404);
  db.prepare('INSERT INTO reference_discussion VALUES (?,?,?)').run(brief,mission,set);
}
