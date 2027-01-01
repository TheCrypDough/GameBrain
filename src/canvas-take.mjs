import {standaloneBrief,canvasBrief} from './canvas-brief.mjs';
import {StudioError} from './studio-fields.mjs';
import {stageSetup} from './figure/pitch.mjs';
import {stageTime} from './figure/stage.mjs';
import {levelKind} from './levels/kinds.mjs';
import {levelSetup} from './levels/pitch.mjs';

// The browser supplies only a passage and a position. Rebuild the settings
// locally under the request lock. Store no prose, offsets into text or media.
export function openingTake(db,p,key){
  const match=typeof key==='string'&&key.length<=80&&/^([a-f0-9-]{36}\.\d{1,7}\.\d{1,7})\/(film|game)\/([a-z0-9]+)$/u.exec(key);
  if(!match)throw new StudioError('Reopen the rehearsal from the current brief.');
  const [,token,type,position]=match;
  const text=canvasBrief({latestStandaloneBrief:project=>standaloneBrief(db,project)},p,token);
  if(type==='game'){
    if(!levelKind(position))throw new StudioError('Choose a starter level.');
    return {type,...levelSetup(position,text)};
  }
  const {plan,a,b}=stageSetup(text),frame=Number(position);
  if(!Number.isInteger(frame)||frame<0||String(frame)!==position||frame>=stageTime(plan).frames)
    throw new StudioError('Choose a frame in this rehearsal.');
  return {type,frame,plan,a,b};
}

// Ask only after verifying every quoted task, including its original project.
export function replyTake(db,p,id){
  const row=db.prepare(`SELECT t.input ->> '$.canvasQuestion.openingTake' AS settings
    FROM mission_task t JOIN mission m ON m.id=t.mission_id
    WHERE m.project_id=? AND m.id=? AND t.position=1 AND t.input ->> '$.reviewOnly'=1`).get(p,id);
  return row?.settings?JSON.parse(row.settings):null;
}
