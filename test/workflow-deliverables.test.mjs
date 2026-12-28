import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {findSpecialist,specialistConsultant} from '../src/specialist-roster.mjs';
import {roleSkill} from '../src/role-skills.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {produceContribution,fieldList,readContribution,workShape} from '../src/workspace/contribution.mjs';

const fingerprint='b'.repeat(64);
const respond=data=>({complete:true,message:{role:'assistant',content:JSON.stringify(data)}});
const fixture=(answer)=>({provider:'ollama',model:'test',installedDigest:async()=>fingerprint,complete:answer});
const textFor=id=>({
  name:'Rook',persona:'Keep the lost parcel hidden.',canon:'Knows the landing time but not the sender.',
  greeting:'Still waiting for that parcel?',fallback:'Ask at the counter.',return:'You kept your word.',
  draft:'Use a stamped ticket as a record.',reason:'The stamp is visible at a distance.',
  check:'Ask again after leaving the counter.',handoff:'Give the receiver a different reply for a broken promise.'
})[id]??'Proposal for '+id+'.';

async function exercise(t,{key='characters',ordered=false,live=false,replace=false,brief,limit=2}={}){
  const root=await mkdtemp(join(tmpdir(),'gb-workflow-'));
  const s=openStudio(':memory:');
  const p=s.createProject({media:key==='board'?'film':'game',title:'Private title',creator:'Studio',description:'Hidden context'});
  const packets=[];
  const configured=live?createOllamaBackend({model:process.env.GAMEBRAIN_TEST_IDEA_OPENBOT}):fixture(async({messages,format})=>{
    const packet=JSON.parse(messages[1].content);
    packets.push(packet);
    const data=Object.fromEntries(format.required.map((id,i)=>[id,packet.crew?
      ['Propose one motive for the clerk.','Write a response grounded in that motive.'][i]:textFor(id)]));
    return respond(data);
  });
  const backend=live?createOpenBotTextBackend({backend:configured,scratchRoot:join(root,'agent'),
    executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):configured;
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:s.ollamaJobs,backend})});
  const worker=createMissionWorker({missions:s.missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();s.close();await rm(root,{recursive:true,force:true,maxRetries:3});});
  const scopeId=s.missions.saveScope(p,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const {lead,goal,test,jobs}=workflows.get(key);
  const plan={key,lead,goal,test,brief:brief??'A station clerk promised to hold a parcel until midnight. A stranger wants it.',
    jobs:structuredClone(jobs.slice(0,limit))};
  if(replace)plan.jobs[0][1]='Propose an alternate cost for this promise.';
  const saved=s.workflows.save(p,{plan,request:randomUUID(),parent:null});
  const subject='workflow.'+saved.id;
  s.workflows.decide(p,saved.id,{base:null,state:'continue',result:'Private evidence',revisionId:null});
  const draft=studioWorkReview(s,p,subject);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:draft.crew,...(ordered&&{handoffLead:lead}),studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  const record=()=>s.workflows.details(p,saved.id).threads[0].tasks;
  assert.equal(await worker.tick(),false);
  assert.ok(record().every(r=>!r.contribution));
  const m=s.missions.details(p,mission);
  assert.ok(m.tasks.every(j=>j.action==='plan'));
  s.missions.authorize(p,mission,'mission',m.reviewKey);
  for(const task of m.tasks){
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    await runner.stop();
    const current=s.missions.details(p,mission).tasks.find(j=>j.id===task.id);
    assert.equal(current.run_state,'completed',current.last_error??current.answer);
  }
  const results=record();
  for(const r of results.slice(ordered?1:0)){
    assert.ok(r.contribution,r.specialist+' missing a delivery');
    assert.ok(r.answer.includes(r.contribution.fields.check));
    if(live)t.diagnostic(r.specialist+' · '+r.answer);
  }
  assert.doesNotMatch(JSON.stringify(packets),/Private evidence|Private title|Hidden context/);
  return {s,p,plan,mission,saved,packets,results,draft};
}

test('independent specialists receive only shared facts and their assigned question, with a separate usable draft',async t=>{
  const {packets,results,plan}=await exercise(t);
  assert.equal(packets.length,2);
  assert.deepEqual(results.map(r=>r.contribution.shape),['character','lines']);
  for(const [i,packet] of packets.entries()){
    assert.match(packet.brief,/station clerk/);
    assert.ok(packet.assignment.includes(plan.jobs[i][1]));
    assert.doesNotMatch(JSON.stringify(packet),/Project title|versionId|sourcePost/);
    assert.ok(!JSON.stringify(packet).includes(plan.jobs[1-i][1]));
    assert.ok(!packet.handoff);
  }
});

test('an ordered mission preserves the saved assignment above lead advice and passes the exact prior draft',async t=>{
  const {packets,results,plan}=await exercise(t,{ordered:true});
  assert.deepEqual(results.map(r=>r.contribution?.shape),[undefined,'character','lines']);
  assert.equal(packets.length,3);
  assert.equal(packets[1].receiver,'Dialogue Specialist');
  assert.equal(packets[2].receiver,'Creator');
  assert.match(packets[2].handoff.assignment,/response/);
  assert.equal(packets[2].handoff.previous.text,results[1].answer);
  assert.ok(packets[2].assignment.includes(plan.jobs[1][1]));
});

test('rewriting a job leaves its form open to the creator’s actual request',async t=>{
  const {results}=await exercise(t,{replace:true});
  assert.deepEqual(results.map(r=>r.contribution.shape),['piece','lines']);
});

test('missing, partial, misattributed or tool-requesting replies cannot become contributions',async()=>{
  const role=findSpecialist('npc-writer'),skill=roleSkill(role.id).pin;
  const input={approved:{shape:'character',role:role.id,ask:'Write a character.',shared:'A station.'},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:true};
  let calls=0;
  const values=Object.fromEntries(fieldList('character').map(([id])=>[id,textFor(id)]));
  for(const bad of [{...respond(values),truncated:true},respond({...values,test:'x'}),respond({...values,name:' '}),
      respond({...values,check:'I tested the level.'}),respond({...values,canon:values.name}),respond({}),
      {complete:true,message:{role:'assistant',content:JSON.stringify(values),tool_calls:[{}]}}]){
    calls=0;
    await assert.rejects(produceContribution({...input,model:fixture(async()=>{calls++;return bad;})}));
    assert.equal(calls,1);
  }
  const model=fixture(async()=>respond(values));
  await assert.rejects(produceContribution({...input,model,skill:{...skill,version:'wrong'}}));
  await assert.rejects(produceContribution({...input,model,digest:'new'}));
  const good=await produceContribution({...input,model});
  const row={state:'completed',answer:good.answer,result:JSON.stringify(good.data),shape:'character'};
  assert.deepEqual(readContribution(row),good.data.contribution);
  for(const changed of [{answer:'substitute'},{shape:'lines'},{state:'queued'},{result:'bad'}]){
    assert.equal(readContribution({...row,...changed}),null);
  }
});

test('every handoff can use a bounded contribution form',()=>{
  for(const w of workflows.values()){
    for(const [id] of w.jobs){
      const shape=workShape(w.key,id,true);
      const max=fieldList(shape).reduce((n,[,label,size])=>n+size+label.length+4,0);
      assert.ok(max<1600);
    }
  }
});
async function visit(t,s,p,id){
  const {chromium}=await import('playwright-core');
  const key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,
    runner:{validateTask(){},localTextConfigured:true}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},acceptDownloads:true});
  page.setDefaultTimeout(5000);
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/studio/projects/'+p+'/workspace/'+id);
  return {page,errors};
}

test('a creator keeps a draft decision through refresh and exports only the selected contribution',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,saved}=await exercise(t,{ordered:true});
  const {page,errors}=await visit(t,s,p,saved.id);
  const rows=page.locator('[data-delivery]');
  assert.equal(await rows.count(),2);
  await rows.last().getByRole('checkbox').check();
  const field=page.locator('[name=result]');
  await field.fill('My private note.');
  const held=Promise.withResolvers();
  const release=Promise.withResolvers();
  await page.route(page.url(),async route=>{
    held.resolve();
    await release.promise;
    await route.continue();
  },{times:1});
  await page.locator('[data-reload]').click();
  await held.promise;
  const box=rows.last().getByRole('checkbox');
  await rows.last().locator('a').first().focus();
  await page.keyboard.press('Tab');
  assert.ok(await box.evaluate(el=>el===document.activeElement));
  release.resolve();
  await page.getByText(/Replies updated/).waitFor();
  assert.ok(await box.evaluate(el=>el===document.activeElement));
  assert.equal(await field.inputValue(),'My private note.');
  assert.ok(await rows.last().getByRole('checkbox').isChecked());
  await rows.last().locator('[data-append]').click();
  assert.match(await field.inputValue(),/^My private note\.\n\nDialogue Specialist · proposal/);
  assert.equal(s.workflows.open(p,saved.id).latest.result,'Private evidence');
  for(const format of ['text','json']){
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-export='+format+']').click()]);
    const source=await readFile(await download.path(),'utf8');
    assert.match(source,/You kept your word/);
    assert.doesNotMatch(source,/Private evidence|Hidden context|My private note|Rook|NPC Writer|station clerk|\/studio\/|\.sqlite/);
    if(format==='json'){
      const file=JSON.parse(source);
      assert.equal(file.status,'proposed');
      assert.equal(file.contributions.length,1);
    }
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

if(process.env.GAMEBRAIN_TEST_IDEA_OPENBOT){
  test('OpenBot and an installed local model deliver a private NPC profile and playable dialogue', {timeout:480000},
    t=>exercise(t,{ordered:true,live:true}));
}
