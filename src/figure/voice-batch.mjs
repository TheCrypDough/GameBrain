import {isDeepStrictEqual} from 'node:util';
import {scriptHash} from '../voice-direction.mjs';
import {voiceSpecialist} from '../voice-runner.mjs';
import {revisionId} from './branch-rules.mjs';

// A batch is a private series of local render tasks. Both interactive
// and linear readings recheck the exact scene, text and voice on claim
// and again when the author listens or keeps a take.
export function voiceBatch({write,authority,prior,create,insertTask,startReady,mission,tasks,repairResult},
  {session,describe,target,changed,matches=(a,b)=>a.take===b.take&&a.id===b.scene}){
  function draft(p,request,validate){
    return write(()=>{
      const scope=authority(p,request,false);
      const lines=session(p,request);
      const previous=prior(p,request);
      if(previous)return previous;
      const id=create(p,describe(request));
      for(const [i,{voiceTake}] of lines.entries()){
        const task={agentId:voiceSpecialist.id,specialist:voiceSpecialist.name,action:'render',
          instructions:voiceTake.title+' · '+voiceTake.name+' · '+voiceTake.delivery.pace+'\n'+voiceTake.script};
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
  function review(p,record,id,history){
    if(!revisionId(id))throw changed();
    const {state}=mission(p,id);
    const rows=tasks(id);
    const request=JSON.parse(rows[0]?.input??'null')?.voiceAudition;
    const linked=target(request);
    if(!linked||!matches(record,linked))throw changed();
    const lines=session(p,request,history);
    if(rows.length!==lines.length)throw changed();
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
    return {id,state,readings,linked};
  }
  return {draft,verify,review,session};
}
