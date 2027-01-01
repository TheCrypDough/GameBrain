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
import {roleSkill} from '../src/role-skills.mjs';
import {studioLead} from '../src/lead-review.mjs';

async function conversation(t,answers=[]){
  const workspace=await realpath(await mkdtemp(join(tmpdir(),'gb-review-')));
  const studio=openStudio(':memory:'),{missions}=studio;
  const packets=[],systems=[];
  const backend={provider:'ollama',model:'fixture',async installedDigest(){return '9'.repeat(64);},
    async complete({messages}){
      const packet=JSON.parse(messages[1].content);
      packets.push(packet);
      systems.push(messages[0].content);
      let content=answers.shift()??'Try one change in pass '+packets.length+'.';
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
  const validate=(task,input)=>runner.validateTask(task,input);
  const draft=options=>missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),...options},validate);
  async function finish(id){
    for(let i=0;i<16&&await worker.tick();i++)await runner.stop();
    const {tasks}=missions.details(p,id);
    for(const task of tasks)assert.equal(task.run_state,'completed',task.last_error??task.answer);
    return tasks;
  }
  return {studio,p,missions,scopeId,packets,systems,validate,draft,finish};
}

test('take questions pin a private mark and turn independent advice into different replay checks',async t=>{
  const answers=['wardrobe','variant','reverse'].map(test=>JSON.stringify({test,reason:'This could hide the gesture.'}));
  const {studio:s,p,packets,draft,finish}=await conversation(t,answers);
  const source=randomUUID(),board=randomUUID(),shot=randomUUID();
  const {assetId}=s.library.save(null,{title:'Unsent take',label:'Night'},{
    id:source,kind:'video',filename:'private.mp4',size:444,preview:'video/mp4',sha256:'7'.repeat(64)});
  s.library.pin(p,assetId,source);
  s.storyboards.create(p,{requestId:board,title:'Private dock',intent:'A rescue.',format:'landscape'});
  s.storyboards.update(p,board,'add',shot,{expected:'1',title:'One',picture:'Boat in fog.'});
  const row=await s.takes.log(p,{board,version:2,shot},{request:randomUUID(),stage:'test',reference:'',file:source,
    delta:'Hold the light.',start:'1',end:'2'},()=>{},()=>{});
  const fix=s.takes.review(p,row.id,{request:randomUUID(),expected:'0',mark:'0.375',decision:'fix',note:'Private fix.'});
  const subject='slate.'+fix.review_id;
  const review=studioWorkReview(s,p,subject);
  const turn=draft({roleIds:review.crew,reviewDraft:review,studioWork:subject,question:review.question});
  const tasks=await finish(turn);
  assert.equal(tasks.length,3);
  for(const [i,role] of review.crew.entries()){
    assert.equal(packets[i].missionGoal,review.parts.asks[role]);
    assert.equal(packets[i].sourcePost.text,review.parts.shared);
    assert.deepEqual(packets[i].project,{media:'film'});
    assert.match(tasks[i].answer,/^0\.375 s into the take/u);
    assert.match(tasks[i].answer,[/cuff/u,/variant/u,/shoulder/u][i]);
  }
  const text=JSON.stringify(packets);
  for(const secret of [row.id,source,fix.review_id,board,'Private fix','Hold the light','Unsent take','Boat in fog','Hidden Beacon'])
    assert.ok(!text.includes(secret),secret);
  assert.equal(s.storyboards.get(p,board).version,2);
});

test('specialists get their own review question and the planner sees the complete exchange through a later proposal',async t=>{
  const {studio,p,missions,scopeId,packets,systems,validate,draft:ask,finish}=await conversation(t);
  const roles=['store-copywriter','concept-artist'];
  const assignments=roles.map((roleId,i)=>({number:i+1,roleId,agentId:specialistConsultant.id,
    actions:['plan'],name:['Store Copywriter','Concept Artist'][i]}));
  const file={id:randomUUID(),filename:'private.png',kind:'image',size:100,sha256:'8'.repeat(64),preview:'image/png'};
  const {assetId}=studio.library.save(null,{title:'Hidden Beacon',label:'The finale'},file);
  studio.library.pin(p,assetId,file.id);
  const trial=studio.coverTrials.save(p,{id:randomUUID(),format:'wide',pick:1,note:'The finale is obvious',
    cards:['Hidden message','Unknown man'].map(title=>({title,version:file.id,sha256:file.sha256,point:null}))});
  const subject='covers.'+trial.id,review=studioWorkReview(studio,p,subject);
  const draft=options=>ask({roleIds:roles,studioWork:subject,reviewDraft:review,question:review.question,...options});
  const initial=draft({teamPlan:true,assignments,focus:'Choose a fair test.'});
  const [writer,artist,lead]=await finish(initial);
  for(const [i,role] of roles.entries()){
    assert.equal(packets[i].missionGoal,review.parts.asks[role]);
    assert.equal(packets[i].sourcePost.text,review.parts.shared);
    assert.deepEqual(packets[i].project,{media:'film'});
  }
  assert.doesNotMatch(systems[0],/play mode/i);
  assert.doesNotMatch(systems[1],/front and side study|begin with “What”/i);
  assert.match(systems[0],/title/i);
  assert.match(systems[1],/crop/i);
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
  assert.ok(systems.at(-1).includes(roleSkill('store-copywriter').steps[0]));
  assert.doesNotMatch(JSON.stringify([packets,step]),/Hidden Beacon|finale|play the bell|private.png|hidden message|unknown man/i);
});

test('a drawing marks the picture and gives neither specialist evidence of a sound',async t=>{
  const {studio,p,packets,systems,draft,finish}=await conversation(t);
  const file={id:randomUUID(),filename:'private.mp4',kind:'video',size:150,sha256:'4'.repeat(64),preview:'video/mp4'};
  const {assetId}=studio.library.save(null,{title:'Hidden Beacon',label:'The finale'},file);
  studio.library.pin(p,assetId,file.id);
  const note={id:'abc',frame:44,resolved:false,category:'audio',text:'Move the bell.',
    marks:[{kind:'circle',points:[{x:.7,y:.45},{x:.9,y:.55}]}]};
  const pass=studio.frameNotes.save(p,file.id,{parent:null,digest:file.sha256,clock:{fps:24,frames:72,duration:3,width:640,height:360},notes:[note]});
  const subject='notes.'+pass.id,review=studioWorkReview(studio,p,subject);
  const tasks=await finish(draft({studioWork:subject,reviewDraft:review,roleIds:review.crew,question:review.question}));
  assert.equal(tasks.length,2);
  for(const [i,role] of review.crew.entries()){
    assert.deepEqual(JSON.parse(tasks[i].input).specialistSkill,roleSkill(role).pin);
    assert.equal(packets[i].sourcePost.text,review.parts.shared);
    assert.match(packets[i].missionGoal,/Replay cue button at review frame 44/);
    assert.match(packets[i].sourcePost.text,/Frame 44/);
    assert.match(packets[i].sourcePost.text,/picture.*middle right/i);
    assert.equal(packets[i].missionGoal,review.parts.asks[role]);
    assert.doesNotMatch(systems[i],/midrange tick|earshot|earlier placements|spatial position/i);
    assert.match(systems[i],/no media/i);
  }
  assert.match(packets[0].missionGoal,/ask what visible change/);
  assert.match(packets[1].missionGoal,/if any/);
  assert.match(systems[1],/early.*late/i);
  assert.doesNotMatch(JSON.stringify([systems,packets]),/Hidden Beacon|finale|bell|private.mp4/i);
});

test('timing advice separates a requested delay from a measured edit and respects the original task',async t=>{
  const {studio,p,missions,packets,systems,scopeId,finish}=await conversation(t);
  const early={id:randomUUID(),title:'Lighthouse reply',outcome:'accepted',
    direction:'Let the glass chime answer five frames after the flash.',rationale:'Make the response sound deliberate.'};
  const revised={...early,id:randomUUID(),direction:'Let the glass chime answer seven frames after the flash.'};
  const ask=(role,message)=>missions.consultations.ask(p,role,{scopeId,id:randomUUID(),message}).missionId;
  const question='What is the delay and how should I check it?';
  studio.postBrief(p,{id:randomUUID(),brief:'Decide how late to play the chime when the lamps flash.'});
  studio.projectDecisions.record(p,early);
  const a=ask('editor',question);
  studio.projectDecisions.record(p,{...revised,supersedes:early.id});
  const b=ask('sound-effects-designer',question);
  const c=ask('editor','The light arrives at edit frame 44. Which frame should carry the sound?');
  const d=ask('npc-writer','Suggest one line for a lighthouse keeper.');
  for(const id of [a,b,c,d])await finish(id);
  assert.deepEqual(packets.map(task=>task.projectDecisions[0]),[early,revised,revised,revised]);
  for(const prompt of systems.slice(0,3)){
    assert.match(prompt,/timing target/i);
    assert.match(prompt,/relative/i);
    assert.doesNotMatch(prompt,/zero-based|give both timeline frames/i);
    assert.match(prompt,/same timeline/i);
    assert.doesNotMatch(prompt,/lighthouse|five frames|seven frames|frame 44/i);
  }
  assert.doesNotMatch(systems[3],/timing target/i);
  assert.equal(packets[2].question,'The light arrives at edit frame 44. Which frame should carry the sound?');
});

test('a proposed interval is not a position, even after another answer invented a frame',async t=>{
  const {studio,p,missions,packets,systems,scopeId,finish}=await conversation(t,[
    'The lamp flashes at frame 0. The chime sounds at frame 5.',
    'Check the chime starts five frames after the first flash on the same timeline.'
  ]);
  studio.projectDecisions.record(p,{id:randomUUID(),title:'Sound',outcome:'accepted',
    direction:'Place the chime five frames after the flash.',rationale:'Keep the echo.'});
  const {missionId}=missions.consultations.ask(p,'sound-effects-designer',
    {scopeId,id:randomUUID(),message:'How can I check that timing?'});
  const [task]=await finish(missionId);
  assert.equal(packets.length,2);
  assert.deepEqual(packets[1],packets[0]);
  assert.match(systems[1],/only the interval/i);
  assert.doesNotMatch(systems[1],/lamp flashes/i);
  assert.match(task.answer,/five frames after/i);
  assert.doesNotMatch(task.answer,/frame 0/);
});

test('both specialists can pick a different check while the approved interval stays verbatim',async t=>{
  const {studio,p,missions,scopeId,finish,systems}=await conversation(t,[
    '{"method":"markers"}','{"method":"step"}'
  ]);
  const direction='Start the bells four frames after the door swings open.';
  studio.projectDecisions.record(p,{id:randomUUID(),title:'Door',outcome:'accepted',direction,rationale:'Signal the draft.'});
  studio.postBrief(p,{id:randomUUID(),brief:'Make the door feel heavy.'});
  for(const [role,method] of [['editor','Mark'],['sound-effects-designer','Step']]){
    const {missionId}=missions.consultations.ask(p,role,
      {scopeId,id:randomUUID(),message:'Give me the approved frame count and one quick check.'});
    const [task]=await finish(missionId);
    assert.ok(task.answer.startsWith(direction+' '+method));
    assert.match(task.answer,/waveform/);
    assert.doesNotMatch(systems.at(-1),/zero-based|give both timeline frames|four frames/i);
  }
});
