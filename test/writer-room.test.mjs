import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {realpath,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {proposeWriting,seatsFor,writerChecks} from '../src/manuscript/writer-crew.mjs';
import {findSpecialist} from '../src/specialist-roster.mjs';

const secret='Private paragraph 🪁';
const A='The beacon blinks and the keeper looks away.';
const B='The keeper knows the blink means danger.';
const direction='Stay in her point of view. End before the ship turns.';
const rule='In this district light carries a warning.';
const writers=['prose-writer','dialogue-specialist','game-writer','screenwriter'];
const takes=[
  'Her glove caught in the shutter. She let the warning through.',
  'Her neighbor waited.\n\n“Still dark?”\n\n“Not quite.”',
  'Her hand hovers over the switch.',
  'An eyelid closes. The lantern opens.'
];
const critique={voice:'The exchange hides what she knows.',prose:'The key contrast is light against silence.',
  emotion:'The glove implicates her.',plot:'Keep the warning visible.',pacing:'End before the answer.'};
const lead='Her glove caught in the shutter.\n\nA sliver of light escaped.\n\n“Not quite.”';
const approval='Does she mean to let the light escape?';
async function setup(t){
  const root=await realpath(await mkdtemp(join(tmpdir(),'gb-writing-')));
  const store=openStudio(':memory:'),{manuscript:book,missions}=store;
  const packets=[];
  const prose=[takes[0],takes[2],takes[3]];
  const backend={provider:'ollama',model:'room',async installedDigest(){return 'f'.repeat(64);},
    async complete({format,messages}){
      const input=JSON.parse(messages[1].content);
      assert.equal(JSON.stringify(messages).includes(secret),false);
      packets.push(input);
      const result=format.required.includes('spoken')?{action:'Her neighbor waited.',spoken:'Still dark?',reply:'Not quite.',reason:'Let them disagree.'}:
        format.required.includes('beat')?{beat:'She looks away.',turn:'A warning escapes.',guard:'She cannot see the ship.'}:
        format.required.includes('voice')?{...critique,...Object.fromEntries(input.alternatives.map((row,i)=>['quote'+(i+1),row.passage]))}:
        format.required.includes('question')?{opening:'w1s1',ending:'w2s3',bridge:'A sliver of light escaped.',reason:'The image carries the cost.',question:approval}:
        {passage:prose.shift(),reason:'Make her decision visible.'};
      return {complete:true,message:{role:'assistant',content:JSON.stringify(result)}};
    }};
  const localText=createLocalTextRunner({backend,jobs:store.ollamaJobs});
  const runner=createProductionRunner({localText,openBot:{async listAgents(){return [];}}});
  const worker=createMissionWorker({missions,runner,interval:0});
  const key=uuid(),server=createStudioServer({runner,store,accessKey:key,prototypeWorkspace:root}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    await worker.stop();await runner.stop();store.close();
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const project=()=>store.createProject({title:secret,media:'content',creator:'Studio',description:secret});
  const p=project(),other=project(),base='/studio/projects/'+p;
  const save=(parent,text,owner=p)=>book.save(owner,{id:uuid(),parent,title:secret,body:secret+'\n'+A+'\n\n'+text+'\n'+secret});
  const first=save(null,A);
  const approved=uuid();
  book.decide(p,{id:approved,revision:first.id,action:'approve',prior:null});
  const second=save(first.id,B),foreign=save(null,B,other);
  const decision=store.projectDecisions.record(p,{id:uuid(),title:'Beacon',outcome:'accepted',direction:rule,rationale:secret});
  const entry=uuid();
  store.storyBible.save(p,{version:'0',action:'keep',requestId:entry,entry:'',decision,topic:'world',medium:'both',where:'project'});
  const pin=(row,text)=>({start:row.body.lastIndexOf(text),end:row.body.lastIndexOf(text)+text.length});
  const ref={version:1,first:first.id,second:second.id,A:pin(first,A),B:pin(second,B),writers,direction,rule:{id:entry,version:1}};
  const home=base+'/manuscript/'+first.id,endpoint=home+'/writers?with='+second.id;
  let cookie='';
  const send=(path,fields)=>fetch(origin+path,{redirect:'manual',headers:{cookie,origin,accept:'application/json'},
    ...(fields&&{method:'POST',body:new URLSearchParams(fields)})});
  assert.equal((await send(endpoint,{})).status,401);
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  const json=async(path,fields)=>{
    const response=await send(path,fields),result=await response.json();
    assert.equal(response.status,200,result.error);
    return result;
  };
  const invite=async selection=>{
    const {requestId,receipt,blocked}=await json(endpoint,{selection});
    assert.equal(blocked,'');
    return {selection,requestId,receipt};
  };
  const step=async()=>{for(let i=0;i<2;i++){assert.ok(await worker.tick());await runner.stop();}};
  return {store,book,missions,p,other,first,second,foreign,approved,ref,packets,origin,base,key,home,endpoint,json,send,invite,step,worker};
}

test('four writers work from the same plan, then the critic and editor compare only the selected material',async t=>{
  const {book,p,other,ref,missions,send,json,endpoint,approved,worker,packets,step,invite,base,foreign}=await setup(t);
  const selection=JSON.stringify(ref);
  const preview=await json(endpoint,{selection});
  assert.deepEqual(preview.source,{direction,A,B,rule:{title:'Beacon',direction:rule}});
  assert.equal(preview.seats.length,7);
  assert.equal(missions.scope(p),undefined);
  assert.equal((await send(endpoint.replace(p,other),{selection})).status,404);
  assert.equal((await send(endpoint.replace(ref.second,foreign.id),{selection:JSON.stringify({...ref,second:foreign.id})})).status,404);
  for(const bad of [{A:null,B:null},{A:{start:0,end:999}},{writers:[writers[0]]},{writers:[writers[0],writers[0]]},
    {writers:['producer','prose-writer']},{direction:'x'.repeat(401)},{rule:{...ref.rule,id:uuid()}},{extra:secret}])
    assert.ok((await send(endpoint,{selection:JSON.stringify({...ref,...bad})})).status>=400);
  const inputs=await invite(selection);
  assert.equal((await send(endpoint,{...inputs,selection:JSON.stringify({...ref,rule:null})})).status,409);
  const draft=await json(endpoint,inputs);
  assert.equal((await json(endpoint,inputs)).id,draft.id);
  assert.equal(draft.action,'approve');
  assert.equal(await worker.tick(),false);
  const status=endpoint+'&mission='+draft.id;
  const action=value=>json(status,{intent:value.action,reviewed:value.reviewed});
  const active=await action(draft),paused=await action(active);
  assert.equal(paused.action,'resume');
  assert.equal(await worker.tick(),false);
  await action(paused);
  for(let i=0;i<7;i++){
    await step();
    const progress=await json(status);
    assert.equal(progress.replies[i].state,'completed');
    assert.deepEqual(progress.replies[i].checks,[]);
    assert.equal(progress.replies.filter(r=>r.words).length,i+1);
  }
  const done=await json(status);
  assert.equal(done.complete,true);
  assert.equal(done.replies.at(-1).words.passage,lead);
  assert.equal(packets.length,7);
  for(const item of packets.slice(1,5)){
    assert.deepEqual(item,{...preview.source,plan:done.replies[0].words});
    for(const proposal of takes)assert.equal(JSON.stringify(item).includes(proposal),false);
  }
  assert.deepEqual(packets.at(-2).alternatives.map(a=>a.passage),takes);
  assert.deepEqual(packets.at(-1).critique,critique);
  assert.equal(book.open(p,ref.first).accepted.id,approved);
  assert.equal(book.open(p,ref.second).latest,ref.second);
  assert.ok((await (await send(base+'/missions/'+draft.id)).text()).includes('#writing-room='+draft.id));
  assert.equal((await send(status.replace(ref.second,ref.first))).status,400);
  assert.equal((await send(status.replace(ref.first,foreign.id))).status,404);
});
test('a retired story rule stops the handoff before another writer receives it',async t=>{
  const {ref,send,endpoint,invite,json,p,store,step,packets,worker}=await setup(t);
  const draft=await json(endpoint,await invite(JSON.stringify({...ref,A:null})));
  const status=endpoint+'&mission='+draft.id;
  await json(status,{intent:'approve',reviewed:draft.reviewed});
  await step();
  store.storyBible.save(p,{version:'1',action:'retire',entry:ref.rule.id,requestId:uuid()});
  assert.equal((await json(status)).stale,true);
  assert.equal((await send(endpoint,{selection:JSON.stringify(ref)})).status,409);
  await worker.tick();
  assert.equal(packets.length,1);
  assert.equal(packets[0].A,undefined);
  assert.equal((await json(status)).replies[0].words.beat,'She looks away.');
});
test('the room flags unsupported quotes, missing speech and identical edits without retrying a subscription',async()=>{
  const crew=seatsFor(writers.slice(0,2)),role=findSpecialist(writers[0]);
  let calls=0;
  const model={async installedDigest(){return 'one';},async complete(){
    calls++;
    return {complete:true,message:{role:'assistant',content:JSON.stringify({passage:takes[0],reason:'Try this.'})}};
  }};
  const result=await proposeWriting({id:role.id,packet:{A},role,craftAdvice:()=>'',model,connected:true,digest:'one'});
  assert.equal(calls,1);
  assert.match(writerChecks(crew[2],{},result.data.writerPart)[0],/dialogue/u);
  const packet={alternatives:[{by:'First',passage:takes[0]},{by:'Second',passage:takes[1]}]};
  assert.deepEqual(writerChecks(crew.at(-2),packet,{quote1:'glove caught',quote2:'impossible'}),
    ['The quoted words for Second could not be matched to that passage.']);
  assert.equal(writerChecks(crew.at(-1),packet,{passage:takes[0],anchor:'balloon'}).length,2);
});

test('a phone author chooses a changed passage, reads each reply, undoes the edit and saves a separate draft',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:52000},async t=>{
  const {origin,home,key,ref,step,book,p,approved,packets,base}=await setup(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(7000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  const comparison=home+'/drafts?with='+ref.second;
  await page.goto(origin+comparison);
  const ui=selector=>page.locator(selector),q=field=>ui('[data-wr-'+field+']');
  await ui('[data-change="next"]').tap();
  for(const side of ['A','B'])await ui('[data-source="'+side+'"] [data-team-excerpt]').tap();
  assert.equal(await q('text="A"').textContent(),A);
  assert.equal(await q('text="B"').textContent(),B);
  await q('aim').fill(direction);
  await q('rule').selectOption(ref.rule.id);
  const manual=ui('[name=body]');
  await manual.fill('My version.');
  await ui('summary').filter({hasText:'What do you want to keep'}).tap();
  await ui('[name=reason]').fill(secret);
  await q('preview').tap();
  await q('go').waitFor();
  assert.match(await q('sources').textContent(),/light carries a warning/u);
  assert.equal(await ui('[data-wr-replies] section').count(),5);
  assert.equal(await q('go').textContent(),'Prepare mission');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await q('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Approve and ask the team');
  assert.equal(packets.length,0);
  const link=await q('link').getAttribute('href');
  const mission=link.split('/').at(-1);
  assert.ok(link.startsWith(base+'/missions/'));
  await q('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Pause');
  for(let i=0;i<5;i++)await step();
  await q('refresh').tap();
  const last=ui('[data-part=edit] > button');
  await last.waitFor();
  assert.equal(await ui('[data-part=write] .mw-prose').count(),2);
  assert.equal(await ui('[data-part=edit] > .mw-prose').textContent(),lead);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await manual.inputValue(),'My version.');
  await last.tap();
  assert.equal(await manual.inputValue(),'My version.\n\n'+lead);
  await ui('[data-revert]').tap();
  assert.equal(await manual.inputValue(),'My version.');
  await ui('.mw-cut summary').tap();
  await ui('.mw-cut select').first().selectOption('1');
  await ui('.mw-cut textarea').fill('She let the warning through.');
  assert.match(await ui('.mw-cut .mw-check').textContent(),/Repeated wording/u);
  await ui('.mw-cut textarea').fill('For once, her hand was steady.');
  await ui('.mw-cut button').tap();
  assert.equal(await manual.inputValue(),'My version.\n\nShe let the warning through.\n\nFor once, her hand was steady.\n\n“Not quite.”');
  assert.equal(packets.length,5);
  await ui('[data-revert]').tap();
  await ui('[data-part=write] button').first().tap();
  await ui('[name=parent]').selectOption('');
  await ui('#your-draft [type=submit]').tap();
  await page.waitForURL(url=>!url.pathname.endsWith('/drafts'));
  const made=book.open(p,page.url().split('/').at(-1));
  assert.equal(made.body,'My version.\n\n'+takes[0]);
  assert.equal(book.open(p,ref.first).accepted.id,approved);
  await page.goto(origin+comparison+'#writing-room='+mission);
  await last.waitFor();
  assert.equal(await manual.inputValue(),'');
  assert.equal(await q('history').inputValue(),mission);
  assert.deepEqual(errors,[]);
});
