import {voiceBatch} from './voice-batch.mjs';
import {StudioError} from '../studio-fields.mjs';
import {auditionLine,deliverySettings} from '../voice-direction.mjs';
import {isLocalVoice} from '../voice-runner.mjs';
import {cueNames,cueKeys} from './inside-voice.mjs';
import {revisionId} from './branch-rules.mjs';

const changed=()=>new StudioError('Reopen this table read from its original two-person scene.',409);
const titleFor=(who,key)=>who+' · '+cueNames[key];

// This is a local performance job. It has no permission to revise the
// scene, attach a take, export a build or ask a hosted service for audio.
export function createTableReads(tools){
  const {db}=tools;
  function session(p,request){
    const {scene,take,slot,talk,partner,player}=request.meeting;
    if(!revisionId(scene)||!revisionId(take)||!['a','b'].includes(slot)||
      !db.prepare(`SELECT 1 FROM performance_scene s JOIN figure_take t ON t.id=s.take
        WHERE t.project_id=? AND s.id=? AND t.id=? AND s.partner IS NOT NULL`).get(p,scene,take))throw changed();
    return cueKeys.map(key=>{
      const guest=key!=='choice';
      const {voice,delivery}=guest?partner:player;
      if(!isLocalVoice(voice))throw changed();
      deliverySettings(delivery,voice.provider);
      const who=guest?talk.name:'You';
      const script=auditionLine(talk[key]);
      return {key,who,voiceTake:{...voice,title:titleFor(who,key),script,delivery}};
    });
  }

  const describe=request=>({title:'Table read · '+request.meeting.talk.name,
    goal:'Record the first meeting, promise, refusal and return with both local voices. Listen before choosing what to use.'});
  const {draft,verify,review:open}=voiceBatch(tools,{session,describe,target:r=>r?.meeting,changed});
  function review(p,record,id){
    const {linked,...info}=open(p,record,id);
    return {...info,slot:linked.slot,talk:linked.talk};
  }
  function recent(p,record){
    return db.prepare(`SELECT m.id,m.state,m.title,
      t.input ->> '$.voiceAudition.meeting.partner.voice.name' partner,
      t.input ->> '$.voiceAudition.meeting.player.voice.name' player FROM mission m JOIN mission_task t
      ON m.id=t.mission_id AND t.position=1 WHERE m.project_id=?
      AND t.input ->> '$.voiceAudition.meeting.scene'=? AND t.input ->> '$.voiceAudition.meeting.take'=?
      ORDER BY m.rowid DESC LIMIT 12`).all(p,record.id,record.take);
  }
  return {draft,verify,review,recent};
}
