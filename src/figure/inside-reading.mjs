import {isDeepStrictEqual} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {auditionLine,deliverySettings,scriptHash} from '../voice-direction.mjs';
import {voiceSpecialist,isLocalVoice} from '../voice-runner.mjs';
import {cueNames,cueKeys} from './inside-voice.mjs';
import {revisionId} from './branch-rules.mjs';

const changed=()=>new StudioError('Reopen this table read from its original two-person scene.',409);
const titleFor=(who,key)=>who+' · '+cueNames[key];

// This is a local performance job. It has no permission to revise the
// scene, attach a take, export a build or ask a hosted service for audio.
export function createTableReads({db,write,authority,prior,create,insertTask,startReady,mission,tasks,repairResult}){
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

  function draft(p,request,validate){
    return write(()=>{
      const scope=authority(p,request,false);
      const lines=session(p,request);
      const previous=prior(p,request);
      if(previous)return previous;
      const id=create(p,{title:'Table read · '+request.meeting.talk.name,
        goal:'Record the first meeting, promise, refusal and return with both local voices. Listen before choosing what to use.'});
      for(const [i,{key,who,voiceTake}] of lines.entries()){
        const task={agentId:voiceSpecialist.id,specialist:voiceSpecialist.name,action:'render',
          instructions:titleFor(who,key)+' · '+voiceTake.name+' · '+voiceTake.delivery.pace+'\n'+voiceTake.script};
        const input={workspace:scope.workspace,voiceTake,voiceAudition:request};
        validate(task,input);
        insertTask(id,i+1,task,input);
      }
      if(scope.mode==='yolo')startReady(id,scope);
      return id;
    });
  }

  function exact(row,expected,input,request){
    if(!expected||row.agent_id!==voiceSpecialist.id||!isDeepStrictEqual(input.voiceAudition,request)||
      !isDeepStrictEqual(input.voiceTake,expected.voiceTake))throw changed();
  }
  function verify(p,request,claim,input){
    const lines=session(p,request);
    const first=tasks(claim.mission_id)[0];
    exact(claim,lines[claim.position-1],input,JSON.parse(first.input).voiceAudition);
  }
  function review(p,record,id){
    if(!revisionId(id))throw changed();
    const {state}=mission(p,id);
    const rows=tasks(id);
    const request=JSON.parse(rows[0]?.input??'null')?.voiceAudition;
    const target=request?.meeting;
    if(!target||record.take!==target.take||record.id!==target.scene||rows.length!==cueKeys.length)throw changed();
    const lines=session(p,request);
    const readings=rows.map((row,i)=>{
      const expected=lines[i];
      if(row.position!==i+1)throw changed();
      exact(row,expected,JSON.parse(row.input),request);
      const {key,who,voiceTake:take}=expected;
      const info={key,who,voice:take.name,pace:take.delivery.pace,line:take.script};
      if(row.run_state!=='completed')return {...info,state:row.run_state??'waiting'};
      const saved=repairResult(id,row.id,'voice');
      const {provider,name,model,id:voiceId}=take;
      if(!saved?.audio?.sha256||!isDeepStrictEqual(saved.voice,{provider,name,model,id:voiceId})||
        !isDeepStrictEqual(saved.delivery,take.delivery)||saved.scriptSha256!==scriptHash(take.script)||
        saved.title!==take.title||!Number.isSafeInteger(saved.playbackMs)||saved.playbackMs<=0)throw changed();
      return {...info,state:'completed',job:row.delivery_id,ms:saved.playbackMs};
    });
    return {id,state,readings,slot:target.slot,talk:target.talk};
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
