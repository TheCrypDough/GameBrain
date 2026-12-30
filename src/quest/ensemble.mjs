import {StudioError} from '../studio-fields.mjs';
import {isLocalVoice} from '../voice-runner.mjs';
import {deliverySettings} from '../voice-direction.mjs';
import {revisionId} from '../figure/branch-rules.mjs';
import {voiceBatch} from '../figure/voice-batch.mjs';
import {questReading} from './voice-audition.mjs';
import {replies} from './replies.mjs';

const changed=()=>new StudioError('Reopen the cast from the same saved quest and check its lines.',409);
export function rolesFor(keys){
  if(!Array.isArray(keys)||!keys.length||keys.length>Object.keys(replies).length||new Set(keys).size!==keys.length||
    keys.some(k=>typeof k!=='string'||!Object.hasOwn(replies,k)))throw changed();
  return [...new Set(keys.map(k=>replies[k][0]))];
}

// Only cue keys, role choices and immutable identity go into the request.
// The local renderer receives the one line read from that saved version.
export function createEnsemble(tools){
  const {db}=tools;
  function session(p,{ensemble}){
    const {level,parts,keys}=ensemble;
    const roles=rolesFor(keys);
    if(!revisionId(level)||!parts||Object.keys(parts).length!==roles.length||!roles.every(r=>Object.hasOwn(parts,r)))throw changed();
    return keys.map(key=>{
      const {name:who,line:script,quest}=questReading(db,p,level+'.'+key,true);
      const {voice,delivery}=parts[quest.role]??{};
      if(!isLocalVoice(voice))throw changed();
      deliverySettings(delivery,voice.provider);
      const title=who+' · '+quest.title;
      return {key,who,voiceTake:{...voice,title:title.length<=100?title:who+' · '+key,script,delivery}};
    });
  }
  const describe=({ensemble:{keys}})=>({title:'Quest cast · '+keys.length+(keys.length===1?' reply':' replies'),
    goal:'Perform the selected lines with local voices. Compare the choices and listen to the characters together before saving.'});
  function recent(p,record){
    return db.prepare(`SELECT m.id,m.state,m.title FROM mission m JOIN mission_task t
      ON m.id=t.mission_id AND t.position=1 WHERE m.project_id=?
      AND t.input ->> '$.voiceAudition.ensemble.level'=? ORDER BY m.rowid DESC LIMIT 12`).all(p,record.id);
  }
  const batch=voiceBatch(tools,{session,describe,target:r=>r?.ensemble,changed,
    matches:(record,linked)=>record.id===linked.level});
  function review(p,record,id){
    const {linked,...read}=batch.review(p,record,id);
    return read;
  }
  return {...batch,review,recent};
}
