import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {borrowedHour} from '../src/story-lab/borrowed-hour.mjs';
import {trace,readScene} from '../src/story-lab/rehearsal.mjs';
import {matchCue} from '../src/manuscript/preview.mjs';

const secret='NEVER SENT';
const passage='Mara sees two boats. Winding the tide clock will bring her father home on the missing ferry. A school boat will vanish in its place. Walking away leaves the ferry lost, but saves the children.';
const direction='Keep both costs visible before the choice. Preserve Mara and the two boats.';
const outcomes={leftValue:'The ferry brings her father home. The school boat vanishes.',
  rightValue:'The school boat arrives safely. Her father’s ferry stays lost.'};
const values={...borrowedHour,reason:'Mara leaves her father at sea to let the children return.',
  check:'If you missed the first ferry, could you tell why the other boat disappeared?'};
const model=process.env.GAMEBRAIN_TEST_ADAPT_OPENBOT;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

async function setup(t,{live=false,invalid=false}={}){
  const root=await realpath(await mkdtemp(join(tmpdir(),'gb-passage-')));
  const source=join(root,'studio');
  await mkdir(source);
  const store=openStudio(join(source,'studio.sqlite'));
  const {manuscript:book,missions}=store;
  const requests=[];
  const local=live?createOllamaBackend({model}):{provider:'ollama',model:'crew',async installedDigest(){return 'e'.repeat(64)},
    async complete({format}){
      const fields=Object.fromEntries(format.required.map(k=>[k,values[k]]));
      if(invalid&&fields.left)fields.right=fields.left;
      return {complete:true,message:{role:'assistant',content:JSON.stringify(fields)}};
    }
  };
  const observe={...local,async complete(args){
    const reply=await local.complete(args);
    requests.push({packet:JSON.parse(args.messages[1].content),system:args.messages[0].content,reply:reply.message.content});
    return reply;
  }};
  const backend=live?createOpenBotTextBackend({backend:observe,scratchRoot:root,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):observe;
  const localText=createLocalTextRunner({backend,jobs:store.ollamaJobs});
  const runner=createProductionRunner({localText,openBot:{async listAgents(){return []}}});
  const worker=createMissionWorker({missions,runner,interval:0});
  const key=uuid(),server=createStudioServer({runner,store,accessKey:key,prototypeWorkspace:root}).listen(0,'127.0.0.1');
  await once(server,'listening');
  let stopped=false;
  async function stop(){
    if(stopped)return;
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    await worker.stop();
    await runner.stop();
    store.close();
    stopped=true;
  }
  t.after(async()=>{
    await stop();
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const project=()=>store.createProject({title:secret,media:'content',creator:'Studio',description:secret});
  const p=project(),other=project(),base='/studio/projects/'+p;
  const body=secret+'\n\n'+passage+'\n\n'+secret+'\n\n'+passage;
  const revision=book.save(p,{id:uuid(),title:secret,parent:null,body}).id;
  const decision=uuid();
  book.decide(p,{id:decision,revision,action:'approve',prior:null});
  const start=body.lastIndexOf(passage);
  const pin={decision,start,end:start+passage.length};
  const home=base+'/manuscript/'+revision,endpoint=home+'/crew';
  let cookie='';
  const send=(path,fields,site=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:site,accept:'application/json'},...(fields&&{method:'POST',body:new URLSearchParams(fields)})});
  assert.equal((await send(endpoint,{})).status,401);
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  const json=async(path,fields)=>{
    const result=await send(path,fields);
    const data=await result.json();
    assert.equal(result.status,200,data.error);
    return data;
  };
  const ask={...pin,requestId:uuid(),scopeId:'',mode:'mission',direction,receipt:missions.sceneCrew.roster(p).receipt};
  const step=async()=>{assert.ok(await worker.tick());await runner.stop()};
  const action=(review,intent=review.action)=>json(endpoint+'?mission='+review.id,{intent,reviewed:review.reviewed});
  return {store,book,missions,p,other,requests,origin,key,worker,runner,base,home,endpoint,json,ask,step,action,revision,pin,send,source,stop,root};
}

test('only the selected occurrence reaches all six crew members and the author keeps the final decision',
  {timeout:300000},async t=>{
  const {store,book,missions,p,other,requests,worker,base,home,endpoint,json,ask,step,action,revision,pin,send}=await setup(t,{live:!!model});
  const details=id=>missions.details(p,id);
  assert.equal((await send(endpoint,ask,'http://elsewhere.invalid')).status,403);
  assert.equal((await send(endpoint.replace(p,other),ask)).status,404);
  assert.equal((await send(endpoint,{...ask,body:'Other text'})).status,400);
  assert.equal((await send(endpoint,{...ask,receipt:'old'})).status,409);
  assert.equal(missions.scope(p),undefined);
  const draft=await json(endpoint,ask);
  const path=endpoint+'?mission='+draft.id;
  assert.equal(draft.action,'approve');
  assert.equal((await json(endpoint,ask)).id,draft.id);
  assert.equal((await send(endpoint,{...ask,start:ask.start+1})).status,409);
  assert.equal((await send(path.replace(p,other))).status,404);
  assert.equal((await send(path,{intent:'approve',reviewed:'stale'})).status,409);
  assert.equal((await send(path,{intent:'resume',reviewed:draft.reviewed})).status,409);
  assert.equal(missions.list(p).length,1);
  const rows=details(draft.id).tasks;
  assert.equal(rows.length,6);
  assert.equal(new Set(rows.map(t=>t.specialist)).size,6);
  assert.ok(rows.every(row=>JSON.parse(row.input).specialistSkill));
  assert.equal(await worker.tick(),false);
  assert.equal(requests.length,0);
  const running=await action(draft);
  assert.equal(running.action,'pause');
  const paused=await action(running);
  assert.equal(paused.action,'resume');
  assert.equal(await worker.tick(),false);
  await action(paused);
  for(let i=0;i<12&&!details(draft.id).complete;i++){
    await step();
    const current=details(draft.id);
    if(current.tasks.some(task=>task.last_error))assert.fail(JSON.stringify(current.tasks.map(r=>[r.specialist,r.last_error])));
  }
  assert.ok(details(draft.id).complete);
  const completed=await json(path);
  assert.deepEqual(completed.pin,pin);
  assert.equal(completed.action,null);
  assert.deepEqual(completed.replies.map(r=>r.name),rows.map(r=>r.specialist));
  assert.ok(completed.replies.every(r=>r.body));
  assert.equal(book.takes(p,revision).length,0);
  assert.equal(store.catalog().length,0);
  assert.ok(!JSON.stringify(requests).includes(secret));
  assert.ok(!JSON.stringify(requests).includes(revision));
  const prior=[];
  for(const [index,{packet,system,reply}] of requests.entries()){
    assert.equal(packet.passage,passage);
    assert.equal(packet.direction,direction);
    assert.deepEqual(Object.keys(packet).sort(),['direction','handoffs','passage']);
    assert.ok(system.includes('GameBrain'));
    assert.equal(packet.handoffs.length,prior.length);
    for(const [i,{from,...part}] of packet.handoffs.entries()){
      assert.equal(from,JSON.parse(rows[i].input).specialistWork.roleId);
      assert.deepEqual(part,prior[i]);
    }
    if(requests[index+1]?.packet.handoffs.length===packet.handoffs.length)continue;
    prior.push(Object.fromEntries(Object.entries(JSON.parse(reply)).map(([k,v])=>[k,v.trim().replace(/\s+/gu,' ')])));
  }
  assert.equal(prior.length,6);
  const {fields,reason,check}=completed.proposal;
  if(model){
    assert.ok(details(draft.id).tasks.every(row=>row.model_provider==='OpenBot transport / Ollama'));
    t.diagnostic(JSON.stringify({fields,reason,check}));
    assert.match(fields.actor,/Mara/iu);
    assert.match(fields.left,/\b(?:wind|turn|set)\b.*\bclock\b/iu);
    assert.match(fields.right,/\b(?:walk|leave|away)\b/iu);
    assert.match(fields.leftValue,/school (?:boat|ship)/iu);
    assert.match(fields.rightValue,/\b(?:children|kids|school)\b/iu);
    assert.doesNotMatch(fields.leftLater,/both (?:boats|ships) (?:vanish|disappear)/iu);
  }else for(const [key,value] of Object.entries(fields))assert.equal(value,values[key]);
  const sceneId=uuid();
  assert.equal((await json(home+'/adapt',{...pin,...fields,id:sceneId})).location,base+'/story-lab/'+sceneId);
  const take=store.storyLab.open(p,sceneId);
  assert.equal(take.scene.prose,passage);
  assert.equal(take.scene.reminder,fields.reminder);
  assert.equal(take.passage.start,pin.start);
  assert.equal(take.reviews.length,0);
  for(const path of ['left','right']){
    const skip=trace(take.scene,'skip',path);
    assert.equal(skip.value,fields[path+'Value']);
    assert.equal(skip.paid,fields[path+'Later']);
    assert.equal(skip.paid,trace(take.scene,'play',path).paid);
    if(path===fields.film)assert.equal(skip.paid,trace(take.scene,'film').paid);
  }
  assert.equal(book.open(p,revision).accepted.id,pin.decision);
  assert.equal(book.open(p,revision).history.length,1);
  assert.ok((await (await send(base+'/missions/'+draft.id)).text()).includes(home+'?crew='+draft.id));
});

test('fixed author outcomes stay exact in the crew, both choices, Skip and the film', {timeout:300000},async t=>{
  const {store,missions,p,ask,send,endpoint,json,step,requests,home,pin}=await setup(t,{live:!!model});
  for(const invalid of [{leftValue:'one'},{leftValue:'same',rightValue:'Same'},{...outcomes,rightValue:'a'.repeat(101)}]){
    assert.equal((await send(endpoint,{...ask,...invalid})).status,400);
    assert.equal(missions.scope(p),undefined);
  }
  const post={...ask,...outcomes,mode:'yolo'};
  const draft=await json(endpoint,post);
  assert.deepEqual(draft.kept,outcomes);
  assert.equal((await send(endpoint,{...post,leftValue:'Changed at the last moment.'})).status,409);
  for(let i=0;i<12&&!missions.details(p,draft.id).complete;i++)await step();
  const done=await json(endpoint+'?mission='+draft.id);
  assert.ok(done.proposal,JSON.stringify(missions.details(p,draft.id).tasks.map(r=>r.last_error)));
  assert.ok(!done.replies[0].body.includes(outcomes.leftValue));
  for(const {packet} of requests){
    assert.deepEqual(packet.authorOutcomes,outcomes);
    assert.ok(!packet.handoffs.some(h=>h.leftValue||h.rightValue));
  }
  if(model)t.diagnostic(JSON.stringify(done.proposal));
  const {fields}=done.proposal;
  const id=uuid();
  await json(home+'/adapt',{...pin,...fields,id});
  const scene=store.storyLab.open(p,id).scene;
  for(const route of ['left','right']){
    const expected=outcomes[route+'Value'];
    assert.equal(fields[route+'Value'],expected);
    assert.equal(trace(scene,'skip',route).value,expected);
    assert.equal(trace(scene,'play',route).value,expected);
    if(route===fields.film)assert.equal(trace(scene,'film').value,expected);
  }
});

test('a changed chapter decision stops the next crew assignment even if the same revision is reapproved',async t=>{
  for(const early of [true,false]){
    const {book,p,missions,endpoint,ask,json,pin,step,requests,worker,send,revision}=await setup(t);
    const a=await json(endpoint,{...ask,mode:early?'mission':'yolo'});
    if(!early){
      assert.equal(a.state,'ready');
      await step();
      await step();
      assert.equal(requests.length,1);
    }
    const withdraw=uuid();
    book.decide(p,{revision,id:withdraw,prior:pin.decision,action:'withdraw'});
    book.decide(p,{revision,id:uuid(),prior:withdraw,action:'approve'});
    if(early){
      assert.equal((await send(endpoint+'?mission='+a.id,{intent:'approve',reviewed:a.reviewed})).status,409);
      assert.throws(()=>missions.authorize(p,a.id,'mission',a.reviewed),{status:409});
    }else{
      await worker.tick();
      await worker.tick();
      assert.equal(requests.length,1);
    }
    const review=await json(endpoint+'?mission='+a.id);
    assert.ok(review.stale);
    assert.ok(!review.proposal);
    assert.equal((await send(endpoint,{...ask,requestId:uuid()})).status,409);
  }
});

test('a stopped and relocated studio retains the exact crew, outcomes and passage without another request',async t=>{
  const {p,ask,endpoint,json,step,requests,stop,root,source,revision}=await setup(t);
  const first=await json(endpoint,{...ask,...outcomes,mode:'yolo'});
  for(let i=0;i<12;i++)await step();
  const original=await json(endpoint+'?mission='+first.id);
  assert.ok(original.proposal);
  await stop();
  const saved=join(root,'archive'),target=join(root,'other device');
  await backupStudio(source,saved);
  await restoreStudioBackup(saved,target);
  const recovered=openStudio(join(target,'studio.sqlite'));
  try{
    const {missions}=recovered;
    const details=missions.details(p,first.id);
    const current=missions.sceneCrew.status(p,details,revision);
    assert.deepEqual(current.kept,outcomes);
    assert.deepEqual(current.pin,original.pin);
    assert.deepEqual(current.proposal,original.proposal);
    assert.deepEqual(current.replies.map(r=>r.body),original.replies.map(r=>r.body));
    assert.equal(recovered.manuscript.takes(p,revision).length,0);
    assert.equal(requests.length,6);
  }finally{recovered.close()}
});

test('a broken handoff cannot be turned into a playable suggestion',async t=>{
  const {p,missions,requests,endpoint,ask,step,json}=await setup(t,{invalid:true});
  const issue=await json(endpoint,{...ask,mode:'yolo'});
  for(let i=0;i<8;i++)await step();
  assert.equal(requests.length,5);
  const current=await json(endpoint+'?mission='+issue.id);
  assert.equal(current.proposal,undefined);
  assert.equal(current.replies.filter(r=>r.body).length,3);
  assert.equal(missions.details(p,issue.id).tasks[3].run_state,'failed');
});

test('comparison follows the new film edit and asks again if a chosen action changed',()=>{
  const first=borrowedHour;
  const other={...first,reveal:33,handoff:98,reaction:91,film:'left',leftValue:'A different harbor'};
  const cue={mode:'film',stage:'payoff',branch:first.film,skipped:false};
  const end=matchCue(other,first,cue);
  assert.equal(end.branch,'left');
  assert.equal(end.frame,189);
  assert.equal(end.value,other.leftValue);
  assert.equal(readScene(other,end).line,other.leftLater);
  const play={...cue,mode:'play',skipped:true};
  const direct=matchCue(other,first,play);
  assert.equal(direct.branch,'right');
  assert.equal(direct.skipped,true);
  assert.equal(direct.value,other.rightValue);
  assert.equal(direct.frame,189);
  const changed={...other,right:'Stay with the children'};
  const held=matchCue(changed,first,play);
  assert.equal(held.frame,changed.handoff);
  assert.equal(held.branch,null);
  assert.equal(held.value,null);
  assert.ok(readScene(changed,held).control);
  assert.equal(readScene(changed,held).line,changed.reminder);
  assert.equal(matchCue(other,first,{...play,stage:'reveal',skipped:false}).frame,33);
  assert.equal(matchCue(other,first,{...play,stage:'reaction'}).frame,98);
});

test('the author can audition a scene, switch at the same cue, skip, and return without a save', {skip:!chrome,timeout:65000},async t=>{
  const {origin,key,p,home,step,missions,book,pin,requests,revision}=await setup(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},reducedMotion:'reduce'});
  const errors=[],external=[],heavy=[];
  page.on('request',request=>{
    if(!request.url().startsWith(origin+'/'))external.push(request.url());
    if(request.url().includes('vendor/three'))heavy.push(request.url());
  });
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(5500);
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+home+'#adapt');
  const el=s=>page.locator(s),btn=name=>page.getByRole('button',{name,exact:true});
  await el('[data-next]').click();
  assert.equal(await el('[data-excerpt]').textContent(),passage);
  await el('[data-crew]>summary').click();
  await el('[data-crew-mode]').selectOption('yolo');
  await el('[data-ask-crew]').click();
  await btn('Pause crew').waitFor();
  const draft=missions.list(p)[0];
  for(let i=0;i<12&&!missions.details(p,draft.id).complete;i++)await step();
  await btn('Fill empty fields').waitFor();
  const title='The glass tide',myLine='The brass minute hand will not move. The harbor is keeping an hour of its own.',
    myLater='At dawn only one wake remains. Her father is still lost.';
  for(const [field,v] of Object.entries({title,line:myLine,rightLater:myLater})){
    await el('[data-adapt] [name='+field+']').fill(v);
  }
  const audition=btn('Try the crew’s scene');
  assert.ok(await audition.count(),'Offer a rehearsal before filling any fields');
  await audition.focus();
  await page.keyboard.press('Enter');
  const dialog=page.getByRole('dialog');
  await dialog.waitFor();
  await btn('Watch film').waitFor();
  assert.ok(await dialog.evaluate(node=>node.contains(document.activeElement)));
  assert.equal(await dialog.locator('[data-line]').innerText(),values.opening);
  assert.ok(!(await dialog.innerText()).includes(secret));
  assert.equal(await el('[name=opening]').inputValue(),'');
  await btn('Watch film').click();
  await btn('Next beat').click();
  assert.equal(await dialog.locator('[data-line]').innerText(),values.line);
  await btn('With my lines').click();
  assert.equal(await dialog.locator('[data-line]').innerText(),myLine);
  await btn('Continue').waitFor();
  assert.equal(await dialog.locator('h2').innerText(),title);
  await btn('Crew proposal').click();
  assert.equal(await dialog.locator('[data-line]').innerText(),values.line);
  await btn('Play the scene').click();
  await btn('Skip opening').click();
  assert.equal(await dialog.locator('[data-line]').innerText(),values.reminder);
  assert.ok(await dialog.locator('[data-control]').isVisible());
  for(const width of [320,375,1280]){
    await page.setViewportSize({width,height:812});
    assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth&&d.getBoundingClientRect().right<=innerWidth+0.5));
  }
  await btn(values.right).click();
  await btn('Next beat').click();
  assert.equal(await dialog.locator('[data-line]').innerText(),values.rightLater);
  await btn('With my lines').click();
  assert.equal(await dialog.locator('[data-line]').innerText(),myLater);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.ok(await audition.evaluate(node=>document.activeElement===node));
  assert.equal(await el('[name=opening]').inputValue(),'');
  assert.equal(await el('[name=line]').inputValue(),myLine);
  assert.equal(book.takes(p,revision).length,0);
  assert.equal(requests.length,6);
  await page.route('**/crew?mission=*',route=>route.abort(),{times:1});
  await audition.click();
  await page.locator('[data-crew-message]').filter({hasText:'Could not confirm'}).waitFor();
  assert.equal(await dialog.count(),0);
  assert.equal(await el('[name=line]').inputValue(),myLine);
  await audition.click();
  await btn('Watch film').click();
  await btn('Use this line').focus();
  await btn('Continue').waitFor();
  assert.equal(await dialog.locator('[data-line]').innerText(),values.opening);
  await btn('Use this line').click();
  await btn('Undo fill').waitFor();
  assert.equal(await el('[name=opening]').inputValue(),values.opening);
  assert.equal(await el('[name=clue]').inputValue(),'');
  assert.equal(await el('[name=line]').inputValue(),myLine);
  assert.equal(book.takes(p,revision).length,0);
  await btn('Undo fill').click();
  assert.equal(await el('[name=opening]').inputValue(),'');
  await btn('Fill empty fields').click();
  await btn('Undo fill').waitFor();
  await el('[name=right]').fill(values.left);
  await btn('Preview my scene').click();
  assert.match(await dialog.locator('[data-preview-status]').filter({hasText:'distinct choices'}).innerText(),/distinct choices/u);
  assert.ok(!(await dialog.locator('[data-stage]').isVisible()));
  await btn('Close').click();
  await el('[name=right]').fill(values.right);
  await btn('Preview my scene').click();
  await dialog.waitFor();
  await btn('Watch film').waitFor();
  assert.equal(await dialog.locator('h2').innerText(),title);
  assert.equal(await btn('Crew proposal').count(),0);
  await btn('Play the scene').click();
  await btn('Skip opening').click();
  await btn(values.left).click();
  await btn('Next beat').click();
  assert.equal(await dialog.locator('[data-line]').innerText(),values.leftLater);
  await btn('Edit this cue').click();
  await dialog.waitFor({state:'hidden'});
  assert.ok(await el('[name=leftLater]').evaluate(node=>document.activeElement===node));
  assert.equal(book.takes(p,revision).length,0);
  assert.equal(await el('[name=leftLater]').inputValue(),values.leftLater);
  // A second device can withdraw the approval with a preview already open.
  await el('[name=opening]').fill('');
  await audition.click();
  await btn('Use this line').waitFor();
  book.decide(p,{revision,id:uuid(),prior:pin.decision,action:'withdraw'});
  await btn('Use this line').click();
  await audition.waitFor({state:'hidden'});
  assert.equal(await el('[name=opening]').inputValue(),'');
  assert.equal(await dialog.count(),0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  assert.deepEqual(heavy,[]);
  assert.equal(requests.length,6);
});

test('a phone can approve a reading, keep typed lines, undo suggestions and return to the original passage',
  {skip:!chrome,timeout:50000},async t=>{
  const {origin,key,p,home,step,missions,store,pin,requests,revision,book}=await setup(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(7000);
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+home+'#adapt');
  const el=s=>page.locator(s),btn=name=>page.getByRole('button',{name,exact:true});
  for(let i=0;i<3;i++)await el('[data-next]').tap();
  assert.equal(await el('[data-excerpt]').textContent(),passage);
  await el('[data-crew]>summary').tap();
  await el('[data-direction]').fill(direction);
  await el('[data-adapt] [name=title]').fill('My own title');
  await el('.ms-kept summary').tap();
  await el('[data-keep-a]').fill(outcomes.leftValue);
  await el('[data-ask-crew]').tap();
  assert.equal(missions.list(p).length,0);
  assert.ok(await el('[data-keep-b]').evaluate(el=>el===document.activeElement));
  await el('[data-keep-b]').fill(outcomes.rightValue);
  await el('[data-previous]').tap();
  assert.equal(await el('[data-direction]').inputValue(),'');
  assert.equal(await el('[data-keep-a]').inputValue(),'');
  await el('[data-next]').tap();
  assert.equal(await el('[data-direction]').inputValue(),direction);
  assert.equal(await el('[data-keep-b]').inputValue(),outcomes.rightValue);
  await el('[data-ask-crew]').tap();
  await btn('Approve the six assignments').waitFor();
  assert.equal(requests.length,0);
  const [mission]=missions.list(p);
  assert.equal(mission.state,'draft');
  assert.ok((await el('[data-crew-kept]').innerText()).includes(outcomes.rightValue));
  await el('[data-previous]').tap();
  assert.ok(await btn('Approve the six assignments').isDisabled());
  await btn('Return to passage').tap();
  assert.equal(Number(await el('[data-adapt] [name=start]').inputValue()),pin.start);
  await btn('Approve the six assignments').tap();
  await btn('Pause crew').waitFor();
  for(let i=0;i<12;i++)await step();
  await btn('Fill empty fields').waitFor();
  assert.ok((await el('[data-crew-destinations]').innerText()).includes('Ollama · crew'));
  assert.equal(await el('[data-crew-quote]').textContent(),passage);
  assert.ok((await el('[data-crew-paths]').innerText()).includes(outcomes.leftValue));
  assert.ok((await el('[data-crew-paths]').innerText()).includes(outcomes.rightValue));
  await el('[data-crew-turns] details summary').first().tap();
  assert.ok((await el('[data-crew-turns]').innerText()).includes(values.want));
  for(const width of [320,375,1280]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.setViewportSize({width:320,height:812});
  await btn('Fill empty fields').tap();
  await btn('Undo fill').waitFor();
  assert.equal(await el('[name=title]').inputValue(),'My own title');
  assert.equal(await el('[name=reminder]').inputValue(),values.reminder);
  assert.equal(await el('[name=leftLater]').inputValue(),outcomes.leftValue);
  assert.ok(await el('[name=film][value=right]').isChecked());
  await btn('Undo fill').tap();
  assert.equal(await el('[name=title]').inputValue(),'My own title');
  assert.equal(await el('[name=reminder]').inputValue(),'');
  assert.equal(await el('[name=film]:checked').count(),0);
  await btn('Fill empty fields').tap();
  await btn('Undo fill').waitFor();
  assert.equal(await el('[name=leftValue]').inputValue(),outcomes.leftValue);
  // Only optional fields are empty. Review the fill before saving.
  await el('[name=rightValue]').fill('');
  await el('[name=reminder]').fill('');
  const fetching=Promise.withResolvers(),release=Promise.withResolvers();
  await page.route('**/crew?mission=*',async route=>{
    fetching.resolve();
    await release.promise;
    await route.continue();
  },{times:1});
  await btn('Fill empty fields').tap();
  await fetching.promise;
  const save=btn('Watch and play this scene');
  try{
    assert.ok(await save.isDisabled(),'wait for the requested fill before allowing save');
    await el('[data-adapt]').evaluate(form=>form.requestSubmit());
    assert.equal(store.manuscript.takes(p,revision).length,0);
    assert.equal(await el('[data-manuscript]').getAttribute('aria-busy'),null);
  }finally{release.resolve()}
  await btn('Undo fill').waitFor();
  assert.ok(await save.isEnabled());
  assert.equal(await el('[name=rightValue]').inputValue(),outcomes.rightValue);
  await el('[name=reminder]').fill('Look for the other boat.');
  assert.equal(await btn('Undo fill').count(),0);
  await btn('Watch and play this scene').tap();
  await page.waitForURL('**/story-lab/*');
  const take=store.storyLab.open(p,page.url().split('/').at(-1));
  assert.equal(take.passage.start,pin.start);
  assert.equal(take.scene.title,'My own title');
  assert.equal(take.scene.reminder,'Look for the other boat.');
  assert.equal(take.scene.rightValue,outcomes.rightValue);
  for(const path of ['left','right'])assert.equal(trace(take.scene,'skip',path).paid,outcomes[path+'Value']);
  await page.goto(origin+home+'?crew='+mission.id+'#adapt');
  await btn('Fill empty fields').waitFor();
  assert.equal(await el('[name=title]').inputValue(),'');
  assert.equal(Number(await el('[data-adapt] [name=start]').inputValue()),pin.start);
  book.decide(p,{revision,id:uuid(),prior:pin.decision,action:'withdraw'});
  await btn('Fill empty fields').tap();
  await btn('Fill empty fields').waitFor({state:'hidden'});
  assert.equal(await el('[name=leftValue]').inputValue(),'');
  assert.equal(await el('[name=title]').inputValue(),'');
  assert.match(await el('[data-crew-message]').innerText(),/passage, permissions or evidence changed/iu);
  assert.deepEqual(errors,[]);
  assert.equal(requests.length,6);
});
