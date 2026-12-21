import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {realpath,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';

test('specialists get their own review question and the planner sees the complete exchange through a later proposal',async t=>{
  const workspace=await realpath(await mkdtemp(join(tmpdir(),'gb-review-')));
  const studio=openStudio(':memory:'),{missions}=studio;
  const packets=[];
  const roles=['store-copywriter','concept-artist'];
  const assignments=roles.map((roleId,i)=>({number:i+1,roleId,agentId:specialistConsultant.id,
    actions:['plan'],name:['Store Copywriter','Concept Artist'][i]}));
  const backend={provider:'ollama',model:'fixture',async installedDigest(){return '9'.repeat(64);},
    async complete({messages}){
      const packet=JSON.parse(messages[1].content);
      packets.push(packet);
      let content='Try one change in pass '+packets.length+'.';
      if(packet.assignments){
        const options=packet.assignments.slice(0,2).map(a=>({
          title:'Test with '+a.name,goal:'Check one thing.',tradeoff:'One variable changes.',
          tasks:[{assignment:a.number,action:'plan',instructions:'Plan the test for '+a.name+'.'}]
        }));
        content=JSON.stringify({recommendation:1,rationale:'Use the shorter test.',options});
      }
      return {complete:true,message:{role:'assistant',content}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:studio.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await runner.stop();studio.close();await rm(workspace,{recursive:true,force:true,maxRetries:3});});
  const p=studio.createProject({title:'Hidden Beacon',description:'The finale',media:'film',creator:'Sound crew'});
  studio.projectDecisions.record(p,{id:randomUUID(),title:'Unseen',direction:'Play the bell.',rationale:'The finale',outcome:'accepted'});
  const scopeId=missions.saveScope(p,{workspace,mode:'yolo',actions:['plan'],agentIds:[studioLead.id,specialistConsultant.id]});
  const file={id:randomUUID(),filename:'private.png',kind:'image',size:100,sha256:'8'.repeat(64),preview:'image/png'};
  const {assetId}=studio.library.save(null,{title:'Hidden Beacon',label:'The finale'},file);
  studio.library.pin(p,assetId,file.id);
  const trial=studio.coverTrials.save(p,{id:randomUUID(),format:'wide',pick:1,note:'The finale is obvious',
    cards:['Hidden message','Unknown man'].map(title=>({title,version:file.id,sha256:file.sha256,point:null}))});
  const subject='covers.'+trial.id,review=studioWorkReview(studio,p,subject);
  const validate=(task,input)=>runner.validateTask(task,input);
  const draft=options=>missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),roleIds:roles,
    studioWork:subject,reviewDraft:review,question:review.question,...options},validate);
  async function finish(id){
    for(let i=0;i<16&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,id);
    for(const task of tasks)assert.equal(task.run_state,'completed',task.last_error??task.answer);
    return tasks;
  }
  const initial=draft({teamPlan:true,assignments,focus:'Choose a fair test.'});
  const [writer,artist,lead]=await finish(initial);
  for(const [i,role] of roles.entries()){
    assert.equal(packets[i].missionGoal,review.parts.asks[role]);
    assert.equal(packets[i].sourcePost.text,review.parts.shared);
    assert.deepEqual(packets[i].project,{media:'film'});
  }
  const combined=packets[2].canvasReply;
  assert.equal(combined.question,review.question);
  assert.deepEqual(combined.replies.map(r=>r.text),[writer.answer,artist.answer]);
  const chosen=missions.draftProposal(p,initial,lead.id,'0',validate);
  const proposed=missions.details(p,chosen);
  assert.equal(proposed.state,'draft');
  const [step]=proposed.tasks.map(task=>JSON.parse(task.input));
  assert.deepEqual(step.specialistWork.project,{media:'film'});
  assert.deepEqual(step.specialistGuides,[]);
  assert.equal(step.projectDecisions,undefined);
  const follow=draft({studioWork:undefined,reviewDraft:undefined,postId:artist.id,roleIds:['editor'],question:'What would you try first?'});
  const [reply]=await finish(follow);
  assert.equal(packets[3].sourcePost.text,artist.answer);
  assert.equal(packets[3].sourcePost.precedingQuestion,review.question);
  assert.equal(packets[3].missionGoal,'What would you try first?');
  for(const [postId,teamPlan] of [[writer.id,true],[reply.id,false]]){
    const later=missions.draftCanvasReplyPlan(p,{postId,teamPlan,requestId:randomUUID(),scopeId,assignments,
      focus:'Give me two small tests.'},validate);
    await finish(later);
    const plan=packets.at(-1).canvasReply;
    if(teamPlan)assert.deepEqual(plan.replies,combined.replies);
    else assert.ok(JSON.stringify(plan).includes(reply.answer));
  }
  const custom=review.question+'\nKeep the exact wording on the sign.';
  await finish(draft({question:custom,roleIds:['store-copywriter']}));
  assert.equal(packets.at(-1).missionGoal,custom);
  assert.doesNotMatch(JSON.stringify([packets,step]),/Hidden Beacon|finale|play the bell|private.png|hidden message|unknown man/i);
});
