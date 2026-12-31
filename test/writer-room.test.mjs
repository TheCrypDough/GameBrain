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
import {introducedWording,proposeWriting,seatsFor,writerChecks} from '../src/manuscript/writer-crew.mjs';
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
async function setup(t,failTurn=()=>false){
  const root=await realpath(await mkdtemp(join(tmpdir(),'gb-writing-')));
  const store=openStudio(':memory:'),{manuscript:book,missions}=store;
  const packets=[];
  const prose=[takes[0],takes[2],takes[3]];
  const backend={provider:'ollama',model:'room',async installedDigest(){return 'f'.repeat(64);},
    async complete({format,messages}){
      const input=JSON.parse(messages[1].content);
      assert.equal(JSON.stringify(messages).includes(secret),false);
      packets.push(input);
      if(failTurn(input,packets.length))throw Error('Deliberate stop.');
      const result=format.required.includes('order')?{
        focus:format.properties.focus.enum.at(-1),
        order:packets.length===2?input.orders[0]:input.orders.at(-1),
        reason:'Read the warning at the point of choice '+packets.length+'.',
        risk:'The turn may feel rushed.',question:'What should the keeper know?'
      }:format.required.includes('spoken')?{action:'Her neighbor waited.',spoken:'Still dark?',reply:'Not quite.',reason:'Let them disagree.'}:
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

async function stopped(ctx){
  const {endpoint,ref,json,invite,step}=ctx;
  const mission=await json(endpoint,await invite(JSON.stringify({...ref,writers:writers.slice(0,2)})));
  const path=endpoint+'&mission='+mission.id;
  let progress=await json(path,{intent:'approve',reviewed:mission.reviewed});
  for(let i=0;i<5&&!progress.failed;i++){
    await step();
    progress=await json(path);
  }
  assert.equal(progress.failed,true);
  assert.equal(progress.action,null);
  assert.doesNotMatch(JSON.stringify(progress),/Deliberate|writerContinue/u);
  assert.doesNotMatch(JSON.stringify(progress.replies),/Private paragraph/u);
  return {path,progress};
}
const again=({reviewed,retry})=>({intent:'continue',reviewed,requestId:retry.requestId,receipt:retry.receipt});

test('a stopped writer and later editor resume only their unfinished turns, under the same author instructions',async t=>{
  const ctx=await setup(t,(_input,n)=>[2,6].includes(n));
  const {p,other,json,send,endpoint,missions,packets,step,worker}=ctx;
  const {path,progress}=await stopped(ctx);
  assert.equal(progress.retry.seats.length,4);
  assert.equal(progress.retry.seats[0].name,'Prose Writer');
  const body=again(progress);
  for(const forged of [{receipt:'bad'},{reviewed:'old'},{requestId:undefined},{from:uuid()},{keep:'[]'}])
    assert.ok((await send(path,{...body,...forged})).status>=400);
  assert.equal((await send(path.replace(p,other),body)).status,404);
  const next=await json(path,body);
  assert.equal(next.action,'approve');
  assert.equal(next.from,progress.id);
  assert.equal(next.replies[0].kept,true);
  assert.equal((await json(path)).next,next.id);
  assert.equal((await json(path,body)).id,next.id);
  assert.equal((await send(path,{...body,requestId:uuid()})).status,409);
  assert.equal(missions.details(p,next.id).tasks.length,4);
  assert.equal(await worker.tick(),false);
  const middle=endpoint+'&mission='+next.id;
  await json(middle,{intent:'approve',reviewed:next.reviewed});
  for(let i=0;i<4;i++)await step();
  const later=await json(middle);
  assert.equal(later.retry.seats.length,1);
  assert.equal(later.retry.seats[0].part,'edit');
  assert.deepEqual(packets[1],packets[2]);
  assert.ok(!JSON.stringify(packets[3]).includes(takes[0]));
  const end=await json(middle,again(later));
  assert.equal(end.replies.filter(row=>row.kept).length,4);
  const last=endpoint+'&mission='+end.id;
  await json(last,{intent:'approve',reviewed:end.reviewed});
  await step();
  const done=await json(last);
  assert.equal(done.complete,true);
  assert.equal(done.replies.at(-1).words.passage,lead);
  assert.deepEqual(done.replies.slice(0,4).map(row=>row.words),later.replies.slice(0,4).map(row=>row.words));
  assert.deepEqual(packets[5],packets[6]);
  assert.equal((await json(path)).failed,true);
  assert.equal((await json(middle)).next,end.id);
  assert.equal((await send(last,{...body,reviewed:done.reviewed})).status,409);
  assert.equal(await worker.tick(),false);
});

test('automatic mode waits for an explicit continuation and reuses one prepared mission on repeat submit',async t=>{
  const ctx=await setup(t,(_input,n)=>n===1);
  const {p,missions,step,json,invite,ref,endpoint,packets,worker}=ctx;
  const selection=JSON.stringify({...ref,writers:writers.slice(0,2)});
  await json(endpoint,await invite(selection));
  const {workspace,agents}=missions.scope(p);
  missions.saveScope(p,{workspace,mode:'yolo',actions:['plan'],agentIds:agents});
  const initial=await json(endpoint,await invite(selection));
  assert.equal(initial.state,'ready');
  const path=endpoint+'&mission='+initial.id;
  await step();
  const earlier=await json(path);
  assert.equal(earlier.retry.mode,'yolo');
  assert.equal(await worker.tick(),false);
  const next=await json(path,again(earlier));
  assert.equal(next.state,'ready');
  assert.equal((await json(path,again(earlier))).id,next.id);
  await step();
  const status=await json(endpoint+'&mission='+next.id);
  assert.equal(status.replies[0].state,'completed');
  assert.equal(packets.length,2);
  assert.equal(status.replies.some(r=>r.kept),false);
});

test('a new project scope retires a retry even if no specialist finished',async t=>{
  const ctx=await setup(t,()=>true),{p,missions,send,json}=ctx;
  const {path,progress}=await stopped(ctx);
  assert.equal(progress.retry.seats.length,5);
  const {workspace,agents}=missions.scope(p);
  missions.saveScope(p,{workspace,mode:'yolo',actions:['plan'],agentIds:agents});
  assert.equal((await send(path,again(progress))).status,409);
  const old=await json(path);
  assert.equal(old.stale,true);
  assert.equal(old.retry,undefined);
});

test('a phone author recovers only the editor without closing their unsaved draft',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:44000},async t=>{
  const ctx=await setup(t,(_input,n)=>n===5);
  const {origin,key,home,ref,step,packets}=ctx;
  const {progress}=await stopped(ctx);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(7500);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(origin+home+'/drafts?with='+ref.second+'#writing-room='+progress.id);
  const q=field=>page.locator('[data-wr-'+field+']'),manual=page.locator('[name=body]');
  await q('continue').waitFor();
  assert.match(await q('explain').textContent(),/stopped/u);
  assert.match(await q('recovery').textContent(),/4 completed replies/u);
  assert.equal(await q('recovery').locator('.mw-route').count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await manual.fill('Still mine.');
  await q('continue').tap();
  await q('go').waitFor();
  const id=await q('history').inputValue();
  assert.notEqual(id,progress.id);
  assert.equal(await q('replies').locator('small').filter({hasText:'Kept'}).count(),4);
  await page.getByRole('button',{name:'Earlier discussion'}).tap();
  await page.getByRole('button',{name:'Open continuation'}).tap();
  await page.getByRole('button',{name:'Approve and ask the team'}).tap();
  await page.getByRole('button',{name:'Pause',exact:true}).waitFor();
  await step();
  await q('refresh').tap();
  await q('jump').waitFor();
  assert.equal(await q('history').inputValue(),id);
  assert.equal(packets.length,6);
  assert.equal(await manual.inputValue(),'Still mine.');
  assert.deepEqual(errors,[]);
});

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
function planned(ctx,medium='game'){
  const {book,p,base,first}=ctx;
  const story=book.outlines;
  const beat=(title,detail)=>({key:uuid(),title,detail,revision:null,needs:null});
  const steps=[beat('Watch the harbor',B),beat('The beacon',A),beat('Turn back',secret)];
  steps[1].needs=steps[0].key;
  steps[0].revision=first.id;
  const input={id:uuid(),parent:null,title:secret,medium,note:secret,steps,fork:false};
  const id=story.save(p,input),second='beat.'+steps[1].key;
  const url=base+'/manuscript/'+id;
  const ref={version:3,first:id,second,context:[],references:[],writers:writers.slice(0,2),direction,rule:null};
  return {input,id,second,ref,url,desk:url+'/drafts?with='+second,ask:url+'/writers?with='+second};
}

test('an outline edit stops an in-flight writer handoff and a stale chapter link rolls back',async t=>{
  const ctx=await setup(t),{send,json,book,p,other,step,packets,worker,approved,first}=ctx;
  const {id,second,ref,ask,input}=planned(ctx);
  const ct=book.continuity;
  const reference=ct.save(p,{id:uuid(),kind:'voice',name:'Keeper',guidance:'Very short words.',
    parent:null,anchor:null,follows:null,note:secret,medium:'film'});
  const {prior,review}=ct.desk(p,reference),pick=uuid();
  ct.decide(p,{id:pick,reference,prior,review,action:'use'});
  for(const change of [{context:['unknown']},{context:['setup']},{context:['previous','previous']},
    {references:[{pick,quote:false}]},{A:{start:0,end:1}},{version:1}])
    assert.ok((await send(ask,{selection:JSON.stringify({...ref,...change})})).status>=400);
  const selection=JSON.stringify(ref),{receipt,requestId,source}=await json(ask,{selection});
  assert.deepEqual(source.beat,{medium:'Game',focus:'The beacon\n'+A});
  const result=await json(ask,{selection,receipt,requestId});
  const status=ask+'&mission='+result.id;
  await json(status,{intent:'approve',reviewed:result.reviewed});
  await step();
  const revision=uuid();
  book.outlines.save(p,{...input,parent:id,id:revision,note:'Keep the secret.'});
  assert.equal((await json(status)).stale,true);
  assert.equal((await send(ask,{selection})).status,409);
  await worker.tick();
  assert.equal(packets.length,1);
  assert.equal(packets[0].beat.context,undefined);
  const save={chapter:uuid(),plan:uuid(),title:'Visible words',body:'Only the author chose this.',fork:false};
  assert.throws(()=>book.saveBeat(p,id,second,save));
  assert.throws(()=>book.open(p,save.chapter));
  assert.throws(()=>book.saveBeat(other,id,second,save));
  const fork={...save,fork:true};
  for(let i=0;i<2;i++)book.saveBeat(p,id,second,fork);
  assert.equal(book.outlines.open(p,save.plan).steps[1].revision,save.chapter);
  assert.equal(book.outlines.open(p,revision).steps[1].revision,null);
  assert.equal(book.open(p,first.id).accepted.id,approved);
});

test('a phone writer starts from a beat alone, asks five specialists, edits and links a first chapter',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:48000},async t=>{
  const ctx=await setup(t),{origin,book,p,base,key,step,packets,send}=ctx;
  const {id,desk,second}=planned(ctx,'film');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(origin+base+'/manuscript/outlines?plan='+id);
  const ui=selector=>page.locator(selector),q=field=>ui('[data-wr-'+field+']');
  await ui('[data-ol-list] button').nth(1).tap();
  assert.equal(await ui('[data-ol-write]').getAttribute('href'),desk);
  await page.goto(origin+desk);
  const body=ui('[name=body]');
  await body.fill('I held the lamp below the sill.');
  await ui('#writing-room>summary').tap();
  await ui('[data-beat-part][value=previous]').check();
  await q('preview').tap();
  await q('go').waitFor();
  assert.ok((await q('sources').textContent()).includes(A));
  assert.ok((await q('sources').textContent()).includes(B));
  assert.ok(!(await q('sources').textContent()).includes(secret));
  await q('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Approve and ask the team');
  const invitation=page.url(),link=await q('link').getAttribute('href');
  assert.ok((await (await send(link)).text()).includes('/drafts?with='+second+'#writing-room='));
  await q('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Pause');
  for(let i=0;i<5;i++)await step();
  await q('refresh').tap();
  const add=ui('[data-part=edit]').getByRole('button',{name:'Add passage to my draft',exact:true});
  await add.waitFor();
  assert.equal(packets.length,5);
  assert.ok(packets.every(x=>x.beat.medium==='Film'&&x.beat.context.length===1&&x.beat.context[0].text.includes(B)&&
    !JSON.stringify(x).includes('below the sill')));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await add.tap();
  assert.ok((await body.inputValue()).endsWith(lead));
  await ui('[data-beat-undo]').tap();
  assert.equal(await body.inputValue(),'I held the lamp below the sill.');
  await add.tap();
  await body.fill('I held the lamp below the sill.\n\n'+lead+'\n\n“Now,” I said.');
  const text=await body.inputValue();
  await ui('[data-beat-save] button[value=no]').tap();
  await ui('[data-beat-chapter]').waitFor();
  const [current]=book.outlines.shelf(p);
  const chapter=book.outlines.open(p,current.id).steps[1].revision;
  assert.equal(book.open(p,chapter).body,text);
  assert.equal(book.open(p,chapter).accepted,null);
  assert.equal(book.outlines.open(p,id).steps[1].revision,null);
  await page.goto('about:blank');
  await page.goto(invitation);
  await add.waitFor();
  await page.goto(origin+desk.replace(id,current.id));
  assert.equal(await body.inputValue(),text);
  assert.equal(await ui('[data-wr-history] option').count(),1);
  assert.deepEqual(errors,[]);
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
  const plan={beat:'A silver coin falls through the boards of the pier.'};
  const echo={passage:'A silver coin falls through the boards of the pier. She turns.'};
  assert.match(writerChecks(crew[1],{beat:{focus:A},plan},echo)[0],/planner/);
  assert.deepEqual(writerChecks(crew[1],{beat:{focus:plan.beat},plan},echo),[]);
  assert.ok(introducedWording({beat:{focus:A}},plan).includes('coin'));
  assert.ok(!introducedWording({beat:{focus:A},references:[{guide:'Her coin.'}]},plan).includes('coin'));
  assert.match(writerChecks(crew[2],{},result.data.writerPart)[0],/dialogue/u);
  const packet={alternatives:[{by:'First',passage:takes[0]},{by:'Second',passage:takes[1]}]};
  assert.deepEqual(writerChecks(crew.at(-2),packet,{quote1:'glove caught',quote2:'impossible'}),
    ['The quoted words for Second could not be matched to that passage.']);
  const comment={quote1:'glove caught',quote2:'Still dark?',voice:"Draft A says 'Walking away leaves the ferry lost, but saves the children.'"};
  assert.match(writerChecks(crew.at(-2),packet,comment)[0],/Check voice/u);
  const actual={...comment,voice:"First uses ‘Her glove caught’."};
  assert.deepEqual(writerChecks(crew.at(-2),packet,actual),[]);
  assert.match(writerChecks(crew.at(-2),packet,{...actual,quote1:'glove caug'})[0],/could not be matched/u);
  assert.match(writerChecks(crew.at(-2),packet,{...actual,plot:"Second says “Her glove caught”."})[0],/Second/u);
  assert.equal(writerChecks(crew.at(-1),packet,{passage:takes[0],anchor:'balloon'}).length,2);
});

test('a motive changes the clue and later payoff without rewriting any of the three or leaking a draft',async t=>{
  const {book,p,ref,approved,first,other,foreign,send,invite,json,endpoint,packets,step,worker}=await setup(t);
  const ct=book.continuity;
  const save=(kind,name,guidance,follows=null,overrides={})=>{
    const input={kind,name,guidance,follows,id:uuid(),medium:'book',note:secret,parent:null,anchor:null,...overrides};
    assert.equal(ct.save(p,input),input.id);
    assert.equal(ct.save(p,input),input.id);
    assert.throws(()=>ct.save(p,{...input,guidance:'Overwrite this.'}));
    return input.id;
  };
  const ready=(reference,action='use')=>{
    const {review,prior}=ct.desk(p,reference);
    return {id:uuid(),reference,prior,action,review};
  };
  const use=reference=>{
    const request=ready(reference);
    assert.equal(ct.decide(p,request),reference);
    assert.equal(ct.decide(p,request),reference);
    return request.id;
  };
  const anchor={revision:ref.first,approval:approved,...ref.A};
  const draft={kind:'voice',name:'Keeper',guidance:'Short phrases.',note:secret,follows:null,parent:null,id:uuid(),medium:'all',anchor};
  assert.throws(()=>ct.save(other,draft));
  assert.throws(()=>ct.save(p,{...draft,anchor:{...anchor,revision:foreign.id}}));
  assert.throws(()=>ct.save(p,{...draft,anchor:{...anchor,approval:null}}));
  const half=first.body.indexOf('🪁');
  assert.throws(()=>ct.save(p,{...draft,anchor:{...anchor,start:half,end:half+1}}));
  const firstGuide=save('motive','Keeper','Hide the signal.',null,{anchor});
  const motive=use(firstGuide);
  const nextGuide=save('motive','Keeper','Warn the ferry.',null,{parent:firstGuide,anchor});
  assert.throws(()=>ct.save(p,{...draft,parent:firstGuide}));
  const decision=ready(nextGuide);
  const seed=save('setup','Shutter','The shutter stays closed.',motive);
  const clue=use(seed);
  assert.ok(ct.desk(p,null).openSetups.some(x=>x.pick===clue));
  const payoff=save('payoff','Fog bank','The ferry almost misses the harbor.',clue);
  const later=use(payoff);
  assert.equal(ct.desk(p,null).openSetups.length,0);
  assert.deepEqual(ct.desk(p,nextGuide).effects.map(x=>x.id),[seed,payoff]);
  assert.throws(()=>ct.decide(p,decision),/affected/);
  assert.throws(()=>ct.save(p,{...draft,parent:nextGuide,follows:later,medium:'book'}),/depend on itself/);
  const film=use(save('voice','For the film','Read this aloud.',null,{medium:'film'}));
  assert.throws(()=>ct.save(p,{...draft,follows:film}));
  assert.throws(()=>ct.packet(p,[{pick:film,quote:false}]));
  assert.throws(()=>ct.packet(other,[{pick:motive,quote:true}]));
  assert.throws(()=>ct.desk(other,firstGuide));
  const refs=[{pick:motive,quote:true},{pick:clue,quote:false},{pick:later,quote:false}];
  const selection=JSON.stringify({...ref,A:null,version:2,references:refs});
  for(const bad of [[],[refs[0],refs[0]],[{pick:later,quote:true}],[{...refs[0],text:secret}],[{pick:film,quote:false}]]){
    const response=await send(endpoint,{selection:JSON.stringify({...ref,version:2,references:bad})});
    assert.ok(response.status>=400);
  }
  const preview=await json(endpoint,{selection});
  assert.deepEqual(preview.source.references[0],{topic:'Motivation',name:'Keeper',guide:'Hide the signal.',passage:A});
  assert.equal(preview.source.references[1].passage,undefined);
  assert.doesNotMatch(JSON.stringify(preview.source),/Private paragraph|Warn the ferry|Read this aloud/u);
  const ticket=await invite(selection);
  const mission=await json(endpoint,ticket);
  const status=endpoint+'&mission='+mission.id;
  await json(status,{intent:'approve',reviewed:mission.reviewed});
  await step();
  assert.deepEqual(packets[0].references,preview.source.references);
  assert.doesNotMatch(JSON.stringify(packets[0]),/Private paragraph|Warn the ferry/u);
  const renewed=use(nextGuide);
  const affected=ct.desk(p,seed);
  assert.match(affected.row.issue,/replaced/);
  assert.equal(affected.before.replacement.pick,renewed);
  assert.match(ct.desk(p,payoff).row.issue,/earlier reference/);
  assert.equal(ct.desk(p,firstGuide).row.guidance,'Hide the signal.');
  assert.deepEqual(ct.eligible(p).map(x=>x.pick),[renewed]);
  assert.equal((await send(endpoint,{selection})).status,409);
  const result=await json(status);
  assert.equal(result.stale,true);
  assert.deepEqual(result.source.references,preview.source.references);
  await worker.tick();
  assert.equal(packets.length,1);
  assert.equal(book.open(p,first.id).accepted.id,approved);
  const secondClue=use(save('setup','Shutter','The shutter rises.',renewed,{parent:seed}));
  assert.deepEqual(ct.desk(p,null).openSetups.map(x=>x.pick),[secondClue]);
  const end=save('payoff','Fog bank','The ferry turns in time.',secondClue,{parent:payoff});
  use(end);
  assert.equal(ct.desk(p,null).openSetups.length,0);
  assert.equal(ct.desk(p,payoff).history.length,2);
  book.decide(p,{id:uuid(),revision:first.id,prior:approved,action:'withdraw'});
  assert.deepEqual(ct.eligible(p),[]);
  assert.match(ct.desk(p,nextGuide).row.issue,/approval/);
  assert.match(ct.desk(p,end).row.issue,/earlier reference/);
  ct.decide(p,ready(nextGuide,'withdraw'));
  assert.equal(ct.desk(p,nextGuide).used,undefined);
  assert.equal(ct.desk(p,nextGuide).decisions.length,3);
});

test('starting with a first draft, try an edit on the second occurrence and reopen the original invitation',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:54000},async t=>{
  const {origin,store,key,step,book,packets,send}=await setup(t);
  const p=store.createProject({title:'Fog signal',creator:'Writer',description:'Original scene',media:'content'});
  const base='/studio/projects/'+p,body='Below the fog line, every boat was blind.\n\n'+A+'\n\n'+
    'A glove lay on the sill. It was still wet.\n\n'+A+'\n\nThe harbor fell quiet.';
  const first=book.save(p,{parent:null,id:uuid(),title:'The keeper',body});
  const home=base+'/manuscript/'+first.id;
  const start=body.lastIndexOf(A),end=start+A.length;
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6600);
  const ui=selector=>page.locator(selector),q=field=>ui('[data-wr-'+field+']');
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(origin+home);
  await ui('[data-body]').evaluate((el,range)=>{el.focus();el.setSelectionRange(...range)},[start,end]);
  await ui('[data-first-writers]').tap();
  await ui('.gb-coach').tap();
  const topics=ui('.gb-tutor select').first();
  await topics.selectOption({label:'Direct the writing room'});
  assert.equal(await ui('.gb-tutor h2').textContent(),'Select the passage');
  await page.keyboard.press('Escape');
  assert.equal(packets.length,0);
  await q('preview').waitFor();
  assert.equal(await q('text="A"').textContent(),A);
  assert.equal(await ui('[data-source="B"]').count(),0);
  const draft=ui('[name=body]');
  assert.equal(await draft.inputValue(),body);
  await q('aim').fill('Make the decision visible. End with a line of dialogue.');
  await q('preview').tap();
  await q('go').waitFor();
  assert.doesNotMatch(await q('sources').textContent(),/blind|still wet/u);
  assert.match(await q('sources').textContent(),/Line 7/u);
  await q('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Approve and ask the team');
  const url=page.url(),link=await q('link').getAttribute('href');
  assert.ok((await (await send(link)).text()).includes('/drafts?with=single#writing-room='));
  await q('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Pause');
  for(let i=0;i<5;i++)await step();
  await q('refresh').tap();
  const replace=ui('[data-part=edit] [data-wr-replace]');
  await replace.waitFor();
  assert.equal(packets.length,5);
  assert.ok(packets.every(packet=>packet.A===A&&!packet.B&&!/blind|still wet/.test(JSON.stringify(packet))));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await replace.tap();
  assert.equal(await draft.inputValue(),body.slice(0,start)+lead+body.slice(end));
  await ui('[data-revert]').tap();
  assert.equal(await draft.inputValue(),body);
  await draft.fill('My edit is private.');
  await replace.tap();
  assert.equal(await draft.inputValue(),'My edit is private.');
  assert.match(await q('added').textContent(),/draft has changed/);
  page.once('dialog',dialog=>dialog.accept());
  await page.goto('about:blank');
  await page.goto(url);
  await replace.waitFor();
  await ui('.mw-cut summary').tap();
  await ui('.mw-cut textarea').fill('For once, her hand was steady.');
  await ui('.mw-cut button').filter({hasText:'Try my variation in place'}).tap();
  const edited=body.slice(0,start)+lead.replace('A sliver of light escaped.','For once, her hand was steady.')+body.slice(end);
  assert.equal(await draft.inputValue(),edited);
  await ui('#your-draft [type=submit]').tap();
  await page.waitForURL(u=>!u.pathname.endsWith('/drafts'));
  const saved=book.open(p,page.url().split('/').at(-1));
  assert.equal(saved.version,2);
  assert.equal(saved.parent,first.id);
  assert.equal(saved.body,edited);
  assert.equal(saved.accepted,null);
  assert.equal(book.open(p,first.id).body,body);
  assert.deepEqual(errors,[]);
});

test('a phone author links the second occurrence, keeps a draft and sends only chosen reference words',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:52000},async t=>{
  const {origin,home,key,ref,book,p,approved,packets,first}=await setup(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(6000);
  const ui=q=>page.locator(q),ct=k=>ui('[data-ct-'+k+']'),wr=k=>ui('[data-wr-'+k+']');
  const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(origin+home);
  await ui('[data-body]').evaluate((area,pin)=>{area.focus();area.setSelectionRange(pin.start,pin.end);},ref.A);
  await ct('pin').tap();
  assert.equal(await ct('sample').textContent(),A);
  assert.match(await ct('line').textContent(),/Line 4/);
  await ui('[name=name]').fill('The keeper');
  await ui('[name=guidance]').fill('Count in breaths instead of minutes.');
  await ui('[name=note]').fill('Do not share the rehearsal.');
  const leave=()=>page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
  assert.ok(await leave());
  await fits();
  await ct('save').tap();
  await ct('decide="use"').tap();
  await ct('decide="withdraw"').waitFor();
  assert.equal(await leave(),false);
  const original=new URL(page.url()).searchParams.get('ref');
  const previous=book.continuity.desk(p,original);
  assert.equal(previous.row.approval,approved);
  assert.equal(previous.row.start,first.body.lastIndexOf(A));
  const citation=await ui('.ct-main figcaption a').getAttribute('href');
  const back=page.url();
  await page.goto(origin+citation);
  assert.deepEqual(await ui('[data-body]').evaluate(el=>({start:el.selectionStart,end:el.selectionEnd})),ref.A);
  await page.goto(back);
  await ct('revise').locator('summary').first().tap();
  await ui('[name=guidance]').fill('Count with the falling rain.');
  await ct('save').tap();
  await ct('decide="use"').waitFor();
  assert.match(await ui('.ct-used').textContent(),/Count in breaths/);
  await ct('filter').selectOption('draft');
  assert.equal(await ct('list').locator('li:visible').count(),1);
  await ct('search').fill('not found');
  await ct('empty').waitFor();
  await ct('search').fill('');
  await fits();
  await page.goto(origin+home+'/drafts?with='+ref.second);
  await ui('[data-change="next"]').tap();
  await ui('[data-source="B"] [data-team-excerpt]').tap();
  await wr('desk').locator('summary').tap();
  assert.equal(await wr('ref').count(),1);
  assert.ok(await wr('quote').isDisabled());
  await wr('ref').check();
  await wr('quote').check();
  await wr('preview').tap();
  await wr('go').waitFor();
  const words=await wr('sources').textContent();
  assert.ok(words.includes(A)&&words.includes('Count in breaths'));
  assert.doesNotMatch(words,/falling rain|Do not share the rehearsal/);
  await fits();
  assert.equal(packets.length,0);
  assert.deepEqual(errors,[]);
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

const reviewOrder=id=>({version:4,first:id,second:'order',start:0,count:3,details:false,move:null,
  writers:['storyline-specialist','character-development-specialist','game-writer'],
  rule:null,direction:'When should the boat turn?',references:[]});

test('a reading cannot break a setup or change its invitation and a newer outline stops the next turn',async t=>{
  const ctx=await setup(t),{book,p,other,json,send,step,worker,packets}=ctx;
  const {id,input,url}=planned(ctx);
  const {allowedOrders,orderContribution}=await import('../src/manuscript/order-crew.mjs');
  const ref=reviewOrder(id),selection=JSON.stringify(ref),path=url+'/writers?with=order';
  const {receipt,requestId,source}=await json(path,{selection});
  assert.deepEqual(source.outline.beats.map(b=>b.after),[undefined,'A',undefined]);
  assert.deepEqual(new Set(allowedOrders(source)),new Set(['ABC','ACB','CAB']));
  const response={focus:'A',order:'BAC',reason:'Why',risk:'Cost',question:'Stay?'};
  assert.throws(()=>orderContribution(source,response));
  assert.throws(()=>orderContribution(source,{...response,focus:'Z',order:'ABC'}));
  assert.equal(orderContribution(source,{...response,order:'ABC'}).data.writerPart.focus,'A');
  assert.throws(()=>orderContribution({...source,readings:[{order:'CAB'}]},{...response,order:'ACB'}));
  const invite=await json(path,{selection:JSON.stringify({...ref,move:1})});
  assert.equal(invite.source.outline.move,'B');
  assert.deepEqual(allowedOrders(invite.source),['ABC','ACB']);
  assert.throws(()=>orderContribution(invite.source,{...response,order:'ABC'}));
  assert.throws(()=>orderContribution(invite.source,{...response,focus:'B',order:'CAB'}));
  const smaller=JSON.stringify({...ref,start:0,count:2,details:true});
  const subset=await json(path,{selection:smaller});
  assert.ok(subset.source.outline.beats[0].detail===B);
  assert.doesNotMatch(JSON.stringify(subset),/Turn back|Private paragraph/);
  assert.equal((await send(path,{receipt,requestId,selection:smaller})).status,409);
  for(const settings of [{move:-1},{move:3},{move:'1'},{count:9},{start:-1},{count:1},{details:'yes'},{start:2},{writers:['game-writer','game-writer']},
    {writers:['storyline-specialist','dialogue-specialist']},{note:secret},{version:3}]){
    assert.ok((await send(path,{selection:JSON.stringify({...ref,...settings})})).status>=400);
  }
  assert.equal((await send(path.replace(p,other),{selection})).status,404);
  const mission=await json(path,{selection,receipt,requestId});
  const link=path+'&mission='+mission.id;
  await json(link,{intent:'approve',reviewed:mission.reviewed});
  await step();
  book.outlines.save(p,{...input,id:uuid(),parent:id,note:'New reasons.'});
  assert.ok((await json(link)).stale);
  await worker.tick();
  assert.equal(packets.length,1);
  assert.equal((await send(path,{selection})).status,409);
});

test('read an outline independently, weigh disagreement and try an order on a phone without touching approvals',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:48000},async t=>{
  const ctx=await setup(t),{origin,book,p,base,key,step,packets,send,first,approved}=ctx;
  const {id,input}=planned(ctx);
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8500);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  const url=origin+base+'/manuscript/outlines?plan='+id;
  await page.goto(url);
  const ui=key=>page.locator('[data-wr-'+key+']'),ol=key=>page.locator('[data-ol-'+key+']');
  await page.locator('#writing-room>summary').tap();
  await ui('move').selectOption('0');
  await ui('start').selectOption('1');
  assert.equal(await ui('move').inputValue(),'');
  assert.equal(await ui('move').locator('[value="0"]').isDisabled(),true);
  await ui('start').selectOption('0');
  await ui('count').selectOption('3');
  await ui('aim').fill('Let us see the price of turning back.');
  await ui('preview').tap();
  await ui('go').waitFor();
  assert.equal(packets.length,0);
  assert.match(await ui('sources').textContent(),/Beacon|beacon/);
  assert.doesNotMatch(await ui('sources').textContent(),/Private paragraph|keeper knows/);
  await ui('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Approve and ask the team');
  const invitation=page.url(),link=await ui('link').getAttribute('href');
  assert.ok((await (await send(link)).text()).includes('/outlines?plan='+id+'#writing-room='));
  assert.equal(packets.length,0);
  await ui('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Pause');
  for(let i=0;i<5;i++)await step();
  await ui('refresh').tap();
  const suggestion=page.locator('[data-part=chair] [data-wr-order]');
  await suggestion.waitFor();
  assert.equal(packets.length,5);
  assert.deepEqual(packets[0],packets[3]);
  assert.ok(!packets[0].readings);
  assert.deepEqual(packets[0].orders,['Keep ABC','Move B after C · ACB','Move C before A · CAB']);
  assert.deepEqual(packets[4].orders,['Keep ABC','Move C before A · CAB']);
  assert.equal(packets[4].readings.length,4);
  assert.equal(new Set(packets[4].readings.map(row=>row.order)).size,2);
  for(const hidden of [id,p,first.id,secret,B,A])assert.ok(!JSON.stringify(packets).includes(hidden));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.equal(await page.locator('[data-part=chair] .ol-focus strong').textContent(),'Turn back');
  assert.doesNotMatch(await ui('replies').textContent(),/Private paragraph/);
  assert.equal(await suggestion.getAttribute('data-wr-order'),'CAB');
  const answers=page.locator('.ol-votes');
  assert.match(await answers.innerText(),/3 of 4 chose/);
  await answers.locator('button').nth(1).tap();
  assert.equal(await page.evaluate(()=>document.activeElement.querySelector('[data-wr-order]').dataset.wrOrder),'ABC');
  await suggestion.tap();
  assert.equal(await ol('title').inputValue(),'Turn back');
  assert.equal(await ol('link').isChecked(),true);
  await ol('down').tap();
  assert.equal(await ol('credit').isVisible(),false);
  await ol('undo').tap();
  assert.equal(await ol('credit').isVisible(),true);
  await page.locator('[data-wr-order=ABC]').first().tap();
  await suggestion.tap();
  assert.equal(await ol('detail').inputValue(),secret);
  await ol('undo').tap();
  assert.equal(await ol('title').inputValue(),'Watch the harbor');
  assert.equal(await ol('link').isChecked(),true);
  await ol('link').uncheck();
  await suggestion.tap();
  await ol('detail').fill('My own revised beat.');
  await page.locator('[data-wr-order=ABC]').first().tap();
  assert.equal(await ol('detail').inputValue(),'My own revised beat.');
  await ol('fork').tap();
  await page.waitForURL(next=>next.searchParams.get('plan')!==id);
  const alternative=book.outlines.open(p,new URL(page.url()).searchParams.get('plan'));
  assert.equal(alternative.parent,id);
  assert.equal(alternative.steps[0].detail,'My own revised beat.');
  assert.equal(alternative.steps[1].revision,first.id);
  assert.equal(book.outlines.reading(p,alternative.id).seat,4);
  const [original]=await Promise.all([page.waitForEvent('popup'),ol('discussion').tap()]);
  await original.waitForFunction(()=>document.activeElement.dataset.part==='chair');
  assert.equal(await original.locator('[data-part=chair] [data-wr-order]').getAttribute('data-wr-order'),'CAB');
  assert.equal(packets.length,5);
  await original.close();
  assert.deepEqual(book.outlines.open(p,id).steps,input.steps);
  assert.equal(book.open(p,first.id).accepted.id,approved);
  await page.goto(invitation);
  await suggestion.waitFor();
  assert.deepEqual(errors,[]);
});

test('link an exact reading to a new order once, even after edits or a retry, without granting approval',async t=>{
  const ctx=await setup(t),{book,p,other,json,send,step,base,first,approved}=ctx;
  const {id,input,url}=planned(ctx);
  const selection=JSON.stringify(reviewOrder(id)),path=url+'/writers?with=order';
  const {receipt,requestId}=await json(path,{selection});
  const mission=await json(path,{selection,receipt,requestId});
  const link=path+'&mission='+mission.id;
  const write=base+'/manuscript/outlines';
  const post=(payload,where=write)=>send(where,{data:JSON.stringify(payload)});
  const [a,b,c]=input.steps;
  const reading={mission:mission.id,seat:0};
  const draft={...input,id:uuid(),parent:id,reading,steps:[{...c,detail:'Author revision.'},a,b]};
  assert.equal((await post(draft)).status,400);
  await json(link,{intent:'approve',reviewed:mission.reviewed});
  await step();
  const different=planned(ctx).id;
  const count=book.outlines.shelf(p).length;
  for(const change of [
    {steps:input.steps},{steps:[a,c,b]},{medium:'book'},{parent:different},{parent:null},
    {reading:null},{reading:{...reading,seat:3}},{reading:{...reading,seat:'0'}},
    {reading:{...reading,task:uuid()}},{reading:{...reading,mission:'unknown'}}
  ])assert.equal((await post({...draft,...change})).status,400);
  assert.equal((await post(draft,write.replace(p,other))).status,404);
  assert.equal(book.outlines.shelf(p).length,count);
  assert.equal((await post(draft)).status,200);
  assert.equal((await post(draft)).status,200);
  const {reading:unused,...plain}=draft;
  assert.equal((await post(plain)).status,409);
  assert.equal(book.outlines.shelf(p).length,count+1);
  const credit=book.outlines.reading(p,draft.id);
  assert.equal(credit.seat,0);
  assert.equal(credit.mission,mission.id);
  assert.equal(credit.reader,(await json(link)).replies[0].name);
  assert.equal(book.outlines.reading(other,draft.id),undefined);
  assert.equal(book.open(p,first.id).accepted.id,approved);
  const uncredited={...plain,id:uuid(),fork:true};
  assert.equal((await post(uncredited)).status,200);
  assert.equal(book.outlines.reading(p,uncredited.id),undefined);
  assert.equal((await post({...uncredited,reading})).status,409);
});

function longArc(ctx){
  const {book,p,base,first}=ctx;
  const steps=Array.from({length:16},(_,i)=>({key:uuid(),title:'Private passage '+(i+1),detail:secret,revision:null,needs:null}));
  steps[0].title='Mara promises to bring both boats home';
  steps[0].revision=first.id;
  steps[5].title='Mara learns the keeper sank the second boat';
  steps[5].needs=steps[0].key;
  steps[11].title='The player can give the keeper the only working radio';
  steps[13].needs=steps[5].key;
  steps[15].title='The port asks who should lead the search';
  const input={id:uuid(),parent:null,title:'The second boat',medium:'game',note:secret,steps,fork:false};
  const id=book.outlines.save(p,input);
  const ref={...reviewOrder(id),count:4,positions:[0,5,11,15],move:1,
    direction:'When should the player find out what the keeper did? What does the radio choice cost after Skip?'};
  return {steps,input,id,ref,path:base+'/manuscript/'+id+'/writers?with=order'};
}

test('a distant reveal can cross a chapter boundary without leaking a hidden setup or claiming the wrong order',async t=>{
  const ctx=await setup(t);
  const {book,p,base,first,approved,send,json,step,packets}=ctx;
  const {steps,input,id,ref,path}=longArc(ctx);
  const selection=JSON.stringify(ref);
  const {receipt,requestId,source}=await json(path,{selection});
  assert.deepEqual(source.outline.beats.map(b=>b.number),[1,6,12,16]);
  assert.deepEqual(source.outline.choices,['ABCD','ACBD']);
  assert.doesNotMatch(JSON.stringify(source),/Private|paragraph/u);
  for(const change of [{positions:[0,5,5,15]},{positions:[0,9,5,15]},{positions:[1,5,11,15]},{positions:[0,5,8,16]},
    {positions:[0,5,11,'15']},{positions:[0,5,11,15.5]},{positions:[0,5,15]},{positions:null},{move:null},{start:-1}])
    assert.equal((await send(path,{selection:JSON.stringify({...ref,...change})})).status,400);
  const otherSelection=JSON.stringify({...ref,positions:[0,5,10,15]});
  assert.equal((await send(path,{selection:otherSelection,receipt,requestId})).status,409);
  const mission=await json(path,{selection,receipt,requestId});
  const link=path+'&mission='+mission.id;
  await json(link,{intent:'approve',reviewed:mission.reviewed});
  for(let i=0;i<4;i++)await step();
  const answer=await json(link);
  assert.ok(answer.complete);
  assert.equal(packets[0].orders.length,2);
  assert.match(packets[0].orders[0],/at beat 6, before “The player.+ · ABCD$/u);
  assert.match(packets[0].orders[1],/from beat 6 to 12, after “The player.+ · ACBD$/u);
  assert.equal(packets.at(-1).readings.length,3);
  assert.doesNotMatch(JSON.stringify(packets),/Private|paragraph/u);
  const moved=steps.slice();
  moved.splice(11,0,...moved.splice(5,1));
  const draft={...input,id:uuid(),parent:id,fork:true,steps:moved,reading:{mission:mission.id,seat:3}};
  const post=items=>send(base+'/manuscript/outlines',{data:JSON.stringify({...draft,steps:items})});
  assert.equal((await post(steps)).status,400);
  const wrong=moved.slice();
  [wrong[7],wrong[8]]=[wrong[8],wrong[7]];
  assert.equal((await post(wrong)).status,400);
  assert.equal((await post(moved)).status,200);
  assert.equal(book.outlines.reading(p,draft.id).count,16);
  assert.deepEqual(book.outlines.open(p,draft.id).steps,moved);
  assert.deepEqual(book.outlines.open(p,id).steps,steps);
  assert.equal(book.open(p,first.id).accepted.id,approved);
});

test('a phone writer follows a long arc, keeps unshared chapters in order and saves a linked trial',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:49000},async t=>{
  const ctx=await setup(t),{origin,book,p,base,key,step,packets}=ctx;
  const {id,steps,ref}=longArc(ctx);
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(origin+base+'/manuscript/outlines?plan='+id);
  const ui=key=>page.locator('[data-wr-'+key+']'),ol=key=>page.locator('[data-ol-'+key+']');
  const anchor=value=>ui('anchors').locator('[value="'+value+'"]');
  await page.locator('#writing-room>summary').tap();
  await ui('span').selectOption('arc');
  assert.equal(await ui('focus').inputValue(),'5');
  assert.ok(await anchor(13).isChecked());
  assert.ok(await anchor(0).isChecked());
  await ui('clear-arc').tap();
  assert.equal(await anchor(13).isChecked(),false);
  assert.ok(await ui('preview').isDisabled());
  assert.ok(await anchor(5).isDisabled());
  await ui('connect').tap();
  assert.ok(await anchor(13).isChecked());
  await anchor(13).uncheck();
  await ui('search').fill('RADIO');
  assert.equal(await ui('anchors').locator('label:visible').count(),1);
  await anchor(11).check();
  await ui('search').fill('16');
  await anchor(15).check();
  await ui('search').fill('');
  assert.match(await ui('effects').innerText(),/After 16 · Keep 6 before 14/u);
  assert.match(await ui('effects').innerText(),/After 12 · Available to readers/u);
  await ui('aim').fill(ref.direction);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await ui('preview').tap();
  await ui('go').waitFor();
  assert.match(await ui('sources').innerText(),/Beat 12 · C/u);
  assert.doesNotMatch(await ui('sources').innerText(),/Private|paragraph|Beat 14/u);
  assert.equal(packets.length,0);
  await ui('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Approve and ask the team');
  await ui('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Pause');
  for(let i=0;i<5;i++)await step();
  await ui('refresh').tap();
  const chair=page.locator('[data-part=chair]');
  const use=chair.locator('[data-wr-order=ACBD]');
  await use.waitFor();
  assert.match(await chair.innerText(),/from beat 6 to 12, after/u);
  assert.deepEqual(await chair.locator('li').evaluateAll(rows=>rows.map(x=>x.value)),[1,11,12,16]);
  assert.match(await chair.locator('li').nth(2).innerText(),/Beat 12 · B · Mara.*was 6/u);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await use.tap();
  assert.equal(await ol('title').inputValue(),steps[5].title);
  assert.match(await ol('current').textContent(),/Beat 12 of 16/u);
  await ol('undo').tap();
  assert.equal(await ol('credit').isVisible(),false);
  await ol('down').tap();
  await use.tap();
  assert.equal(await ol('credit').isVisible(),false);
  await ol('undo').tap();
  await use.tap();
  await ol('fork').tap();
  await page.waitForURL(next=>next.searchParams.get('plan')!==id);
  const alternative=book.outlines.open(p,new URL(page.url()).searchParams.get('plan'));
  assert.deepEqual(alternative.steps.slice(5,11),steps.slice(6,12));
  assert.deepEqual(alternative.steps[11],steps[5]);
  assert.equal(book.outlines.reading(p,alternative.id).count,16);
  assert.equal(packets.length,5);
  assert.deepEqual(errors,[]);
});

function traceArc(ctx,source=null,medium='game'){
  const {input,steps,ref}=longArc(ctx);
  const {book,p,base}=ctx;
  const row={id:uuid(),actor:'Mara',fact:'The keeper deliberately sank a boat.',decision:steps[11].key,
    character:steps[5].key,audience:steps[5].key,skip:'hidden',goal:'both',
    cue:'The keeper’s confession plays on the radio.',source};
  const hidden={...row,id:uuid(),actor:'Private author',fact:secret,source:null};
  const id=book.outlines.save(p,{...input,id:uuid(),parent:input.id,medium,knowledge:[hidden,row]});
  return {row,hidden,steps,id,path:base+'/manuscript/'+id+'/writers?with=order',
    ref:{...ref,first:id,knowledge:{id:row.id,cue:false}}};
}

test('a private fact goes only by invitation with its exact reveals and optional cue',async t=>{
  const ctx=await setup(t);
  const {book,p,first,approved,json,send,step,packets}=ctx;
  const {row,path,ref}=traceArc(ctx);
  const select=data=>({selection:JSON.stringify(data)});
  const selection=select(ref);
  const {receipt,requestId,source}=await json(path,selection);
  const {actor,fact,timing,decision,outcomes}=source.outline.knowledge;
  assert.deepEqual([actor,fact,decision],[row.actor,row.fact,'C']);
  assert.deepEqual(timing,{character:'After B',audience:'After B',skip:'Stays hidden'});
  assert.deepEqual(outcomes,{ABCD:'At beat 12 · Watch · Both know · Skip · Only the character knows',
    ACBD:'At beat 11 · Watch · Neither knows · Skip · Neither knows'});
  const cue={...ref,knowledge:{id:row.id,cue:true}};
  assert.equal((await json(path,select(cue))).source.outline.knowledge.cue,row.cue);
  assert.equal((await send(path,{...select(cue),requestId,receipt})).status,409);
  for(const edit of [{knowledge:null},{knowledge:{id:row.id}},{knowledge:{...ref.knowledge,extra:1}},
    {knowledge:{id:uuid(),cue:false}},{positions:[0,1,11,15]},{positions:[0,5,10,15]},{positions:undefined}])
    assert.equal((await send(path,select({...ref,...edit}))).status,400);
  const film=traceArc(ctx,null,'film');
  const note=(await json(film.path,select(film.ref))).source.outline.knowledge;
  assert.ok(!JSON.stringify(note).toLowerCase().includes('skip'));
  assert.equal((await send(film.path,select({...film.ref,knowledge:{...film.ref.knowledge,cue:true}}))).status,400);
  const {id,reviewed}=await json(path,{...selection,requestId,receipt});
  const read=path+'&mission='+id;
  await json(read,{intent:'approve',reviewed});
  for(let i=0;i<4;i++)await step();
  const result=await json(read);
  assert.equal(result.complete,true);
  assert.equal(packets.at(-1).readings.length,3);
  for(const answer of packets){
    assert.deepEqual(answer.outline.knowledge,source.outline.knowledge);
    for(const text of [row.cue,row.id,secret,'Private'])assert.ok(!JSON.stringify(answer).includes(text));
  }
  assert.equal(book.open(p,first.id).accepted.id,approved);
});

test('retiring the source stops further readings without losing the exact fact or exposing the source',async t=>{
  const ctx=await setup(t),{book,p,json,send,step,packets}=ctx;
  const ct=book.continuity;
  const reference=ct.save(p,{id:uuid(),kind:'setup',name:'Private reference',medium:'game',guidance:secret,
    parent:null,follows:null,note:secret,anchor:null});
  function decide(action){
    const {review,prior}=ct.desk(p,reference);
    const id=uuid();
    ct.decide(p,{id,reference,review,prior,action});
    return id;
  }
  const pick=decide('use');
  const {row,path,ref}=traceArc(ctx,pick);
  const selection=JSON.stringify(ref);
  const {requestId,receipt}=await json(path,{selection});
  const {id,reviewed}=await json(path,{selection,requestId,receipt});
  const link=path+'&mission='+id;
  await json(link,{intent:'approve',reviewed});
  await step();
  decide('withdraw');
  assert.equal((await send(path,{selection})).status,409);
  const before=await json(link);
  assert.ok(before.stale);
  assert.equal(before.source.outline.knowledge.fact,row.fact);
  assert.ok(before.replies[0].words);
  for(const text of [reference,pick,secret,'Private reference'])assert.ok(!JSON.stringify(packets).includes(text));
  assert.equal(packets.length,1);
});

test('choose a single fact, compare each proposal after Skip and try it on a phone without losing a draft',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:49000},async t=>{
  const ctx=await setup(t),{origin,book,p,base,key,step,packets}=ctx;
  const {id,row}=traceArc(ctx);
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(origin+base+'/manuscript/outlines?plan='+id);
  const ui=key=>page.locator('[data-wr-'+key+']'),kn=key=>page.locator('[data-kn-'+key+']');
  const anchor=value=>ui('anchors').locator('[value="'+value+'"]');
  await kn('desk').locator('summary').tap();
  await kn('pick').selectOption('1');
  await kn('ask').tap();
  assert.equal(await ui('span').inputValue(),'arc');
  assert.equal(await ui('fact').inputValue(),row.id);
  assert.ok(await anchor(5).isDisabled()&&await anchor(11).isDisabled());
  assert.match(await ui('meaning').innerText(),/Skip · Only the character knows/);
  assert.equal(await ui('cue').isChecked(),false);
  await ui('cue').check();
  await ui('preview').tap();
  await ui('go').waitFor();
  assert.ok((await ui('sources').innerText()).includes(row.cue));
  await ui('adjust').tap();
  await ui('fact').selectOption('');
  assert.equal(await ui('cue').isChecked(),false);
  assert.equal(await ui('cue-label').isVisible(),false);
  await ui('fact').selectOption(row.id);
  assert.equal(await ui('cue').isChecked(),false);
  await ui('aim').fill('Should the player learn the truth before choosing? What if they skip the scene?');
  await ui('preview').tap();
  await ui('go').waitFor();
  assert.doesNotMatch(await ui('sources').innerText(),/confession|Private/);
  assert.match(await ui('sources').innerText(),/Before B · Both should know/);
  assert.equal(packets.length,0);
  await ui('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Approve and ask the team');
  await ui('go').tap();
  await page.waitForFunction(()=>document.querySelector('[data-wr-go]').textContent==='Pause');
  for(let i=0;i<5;i++)await step();
  await ui('refresh').tap();
  const chair=page.locator('[data-part=chair]');
  const trial=chair.locator('[data-wr-order=BA]');
  await trial.waitFor();
  const compare=chair.locator('.ol-reveal-check');
  assert.match(await compare.innerText(),/Saved · At beat 12 · Watch · Both know/);
  assert.match(await compare.innerText(),/This order · At beat 11 · Watch · Neither knows/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await kn('fact').fill('Try a different reason.');
  await trial.tap();
  assert.match(await chair.innerText(),/fact has changed/);
  assert.equal(await kn('fact').inputValue(),'Try a different reason.');
  await kn('fact').fill(row.fact);
  await trial.tap();
  assert.equal(await kn('pick').inputValue(),'1');
  assert.match(await kn('result').innerText(),/Watch · Neither knows/);
  assert.ok(await kn('ask').isHidden());
  await page.locator('[data-ol-undo]').tap();
  assert.match(await kn('result').innerText(),/Watch · Both know/);
  assert.ok(await kn('ask').isVisible());
  assert.deepEqual(book.outlines.open(p,id).knowledge[1],row);
  assert.equal(packets.length,5);
  assert.deepEqual(errors,[]);
});
