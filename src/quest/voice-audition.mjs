import {StudioError} from '../studio-fields.mjs';
import {auditionLine} from '../voice-direction.mjs';
import {priceHint,replies,response,singleLine} from './replies.mjs';

// Derive a single line from an immutable take. A mission never follows the
// latest save or uses a character's displayed name as its identity.
export function questReading(db,project,questCue){
  const bad=()=>new StudioError('Open a saved reply and choose its speaker again.',409);
  const fields=typeof questCue==='string'?questCue.split('.'):[];
  const [id,cue]=fields;
  if(fields.length!==2||!Object.hasOwn(replies,cue))throw bad();
  const row=db.prepare(`SELECT settings,version FROM level_take WHERE project_id=? AND id=? AND genre='quest'`).get(project,id);
  if(!row)throw bad();
  const d=JSON.parse(row.settings);
  if(!singleLine(d,cue))throw new StudioError(priceHint,409);
  const {role,words}=response(d,cue);
  const name=d[role],line=auditionLine(words);
  if(!name||name.length>80)throw bad();
  return {name,line,questCue,quest:{
    cue,role,title:replies[cue][1],version:row.version,
    link:'/studio/projects/'+project+'/levels/'+id+'#reply/'+cue
  }};
}
