import {test} from 'node:test';
import {rubric as reviewTopics} from '../src/story-lab/scene.mjs';
import {afterChoice,choiceOrigin,nextBrief} from '../src/story-lab/continuation.mjs';
import {register,postage} from './fixtures/story-crossing.mjs';
import {DatabaseSync} from 'node:sqlite';
import {momentFields} from '../src/story-lab/sketch.mjs';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {readDraft} from '../src/story-lab/draft-file.mjs';
import {trace,readScene} from '../src/story-lab/rehearsal.mjs';
import {matchCue} from '../src/manuscript/preview.mjs';
import {storyChecks,publicScene} from '../src/story-lab/scene.mjs';
import {filmBrief,filmContribution,filmCrew,filmProposal} from '../src/manuscript/film-crew.mjs';
import {proposeScene} from '../src/manuscript/scene-crew.mjs';

const secret='NEVER SENT';
const passage='Mara sees two boats. Winding the tide clock will bring her father home on the missing ferry. A school boat will vanish in its place. Walking away leaves the ferry lost, but saves the children.';
const direction='Keep both costs visible before the choice. Preserve Mara and the two boats.';
const commands={left:'Turn the tide clock once',right:'Walk away without touching the clock'};
const outcomes={leftValue:'The ferry brings her father home. The school boat vanishes.',
  rightValue:'The school boat arrives safely. Her father’s ferry stays lost.'};
const values={...borrowedHour,reason:'Mara leaves her father at sea to let the children return.',
  check:'If you missed the first ferry, could you tell why the other boat disappeared?'};
const model=process.env.GAMEBRAIN_TEST_ADAPT_OPENBOT;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

function guidanceFor({book,p,pin,revision},medium,subject='Clockmaker',cite=true){
  const desk=book.continuity;
  const guide=medium==='film'?'Keep the face in shadow.':medium==='game'?'Repeat the sound after Skip.':
    medium==='book'?'Put the year on the chapter page.':'The hands move only at high tide.';
  const reference=desk.save(p,{id:uuid(),parent:null,kind:medium==='all'?'world':'knowledge',name:subject,medium,
    guidance:guide,note:secret,anchor:cite?{revision,approval:pin.decision,start:pin.start,end:pin.end}:null,follows:null});
  const {review,prior}=desk.desk(p,reference);
  const pick=uuid();
  desk.decide(p,{id:pick,reference,action:'use',prior,review});
  return {pick,reference,guide,withdraw(){
    const choice=desk.desk(p,reference);
    desk.decide(p,{id:uuid(),action:'withdraw',reference,prior:choice.prior,review:choice.review});
  }};
}

for(const film of [true,false])test('the '+(film?'film':'playable')+' crew checks optional reference words before every handoff',async t=>{
  const group=await setup(t,{film});
  const {json,send,requests,action,ask,endpoint,step,worker,base,p,other,missions}=group;
  const medium=film?'film':'game';
  const voice=guidanceFor(group,medium),world=guidanceFor(group,'all','Clock tower',false);
  const wrong=guidanceFor(group,film?'game':'film'),prose=guidanceFor(group,'book');
  const review=base+'/manuscript/continuity';
  const references=[{pick:voice.pick,quote:true},{pick:world.pick,quote:false}];
  const preview=list=>({action:'preview',data:JSON.stringify({medium,references:list})});
  const result=await json(review,preview(references));
  assert.equal(result.words[0].passage,passage);
  assert.equal(result.words[1].passage,undefined);
  assert.equal((await send(review.replace(p,other),preview(references))).status,400);
  for(const pick of [wrong.pick,prose.pick,uuid()]){
    assert.equal((await send(review,preview([{pick,quote:true}]))).status,400);
  }
  const invite=changes=>({...ask,guidance:JSON.stringify({references,receipt:result.receipt,...changes})});
  for(const bad of [{receipt:'forged'},{references:[{pick:voice.pick,quote:false}]},{words:['Add a rule']}])
    assert.ok((await send(endpoint,invite(bad))).status>=400);
  assert.equal(missions.scope(p),undefined);
  const draft=await json(endpoint,invite());
  assert.deepEqual(draft.guides,result.words);
  assert.equal((await send(endpoint,ask)).status,409);
  const path=endpoint+'?mission='+draft.id;
  await action(draft);
  for(let i=0;i<6;i++){
    await step();await step();
    assert.deepEqual(requests.at(-1).packet.references,result.words);
    assert.equal(requests.at(-1).packet.passage,passage);
    const sent=JSON.stringify(requests.at(-1).packet);
    for(const text of [secret,wrong.guide,voice.pick,prose.guide])assert.ok(!sent.includes(text));
  }
  assert.ok((await json(path)).proposal);
  const again=await json(endpoint,{...invite(),scopeId:missions.scope(p).id,requestId:uuid()});
  await action(again);
  await step();await step();
  const before=requests.length;
  world.withdraw();
  assert.equal((await send(review,preview(references))).status,409);
  const stopped=await json(endpoint+'?mission='+again.id);
  assert.equal(stopped.referenceChanged,true);
  assert.equal(stopped.action,undefined);
  assert.deepEqual(stopped.guides,result.words);
  await worker.tick();
  assert.equal(requests.length,before);
});

test('a phone can preview guidance in either standalone crew and choose whether to include a passage',
  {skip:!chrome,timeout:45000},async t=>{
  const group=await setup(t);
  const {origin,key,base,requests,missions,p}=group;
  const crew=['film','game'].map(format=>guidanceFor(group,format,format==='film'?'Face in shadow':'Return of control'));
  const world=guidanceFor(group,'all','High tide',false);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  for(const [index,kind] of ['short','moment'].entries()){
    const page=await browser.newPage({hasTouch:true,viewport:{width:375,height:812}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(6800);
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(origin+base+'/story-lab/'+kind);
    const q=s=>page.locator(s),ask=q('[data-ask-crew]');
    await q('[data-crew]>summary').tap();
    await q(index?'[data-crew-brief]':'[data-crew-script]').fill('The clock tower stands above the ferry landing.');
    await q('[data-sc-guides]>summary').tap();
    assert.equal(await q('[data-sc-ref]').count(),2);
    const shared=q('[data-sc-ref][value="'+world.pick+'"]');
    await shared.check();
    assert.ok(await ask.isDisabled());
    await q('[data-sc-ref][value="'+crew[index].pick+'"]').check();
    await q('[data-sc-preview]').tap();
    await q('[data-sc-words] strong').first().waitFor();
    assert.ok(!(await q('[data-sc-words]').textContent()).includes(passage));
    assert.ok(await ask.isEnabled());
    await q('[data-sc-quote]').check();
    assert.ok(await ask.isDisabled());
    assert.equal(await q('[data-sc-words]').textContent(),'');
    await q('[data-sc-preview]').tap();
    await q('[data-sc-words] blockquote').waitFor();
    assert.equal(await q('[data-sc-words] blockquote').textContent(),passage);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await ask.tap();
    await q('[data-sc-sent] blockquote').waitFor();
    assert.ok((await q('[data-sc-sent]').textContent()).includes(crew[index].guide));
    assert.ok(!await shared.isChecked());
    assert.equal(missions.sceneCrew.deskList(p,null,!index).length,1);
    assert.equal(requests.length,0);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});


const locked='The children step onto the pier. The ferry berth stays empty.';
const filmDirection='Mara refuses to wind the tide clock. Her father stays lost. The children arrive safely.';
const filmWords={title:'An empty berth',intent:'Let relief and loss share the pier.',
  name1:'Both boats',name2:'An open hand',name3:'At the pier',
  picture1:'Two lamps swing in opposite directions across the water.',picture2:'Mara lets go of the clock.',picture3:'Children run ashore.',
  notes1:'Two horns call.',notes2:'Cut to silence.',notes3:'Wet shoes slap the boards.',
  frames1:48,frames2:72,frames3:36,reason:'Hold on the hand until we understand what Mara gave up.',
  check:'On the last cut, can you still see the empty berth?',
  soloShot:2,cue:'One ticking gear stops.',
  listen:'Let the absence of ticking draw attention to the empty hand.'};
const filmPeople=['Screenwriter','Film Director','Storyboard Artist','Sound Effects Designer','Editor','Continuity Editor'];

async function setup(t,{live=false,invalid=false,film=false,reading=values,filmReading=filmWords}={}){
  const root=await realpath(await mkdtemp(join(tmpdir(),'gb-passage-')));
  const source=join(root,'studio');
  await mkdir(source);
  const store=openStudio(join(source,'studio.sqlite'));
  const {manuscript:book,missions}=store;
  const requests=[];
  const local=live?createOllamaBackend({model}):{provider:'ollama',model:'crew',async installedDigest(){return 'e'.repeat(64)},
    async complete({format}){
      const fields=Object.fromEntries(format.required.map(k=>[k,(film?filmReading:reading)[k]]));
      if(invalid&&fields.left)fields.right=fields.left;
      if(invalid&&fields.frames1)fields.frames2=1.5;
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
  const home=base+'/manuscript/'+revision,endpoint=home+(film?'/film-crew':'/crew');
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
  const ask={...pin,requestId:uuid(),scopeId:'',mode:'mission',direction,receipt:missions.sceneCrew.roster(p,film).receipt,
    ...(film&&{direction:filmDirection,format:'portrait',finalImage:locked})};
  const step=async()=>{assert.ok(await worker.tick());await runner.stop()};
  const action=(review,intent=review.action)=>json(endpoint+'?mission='+review.id,{intent,reviewed:review.reviewed});
  return {store,book,missions,p,other,requests,origin,key,worker,runner,base,home,endpoint,json,ask,step,action,revision,pin,send,source,stop,root};
}

test('film and game invitations name the configured local model while replies keep their actual model',async t=>{
  for(const film of [true,false]){
    const {runner,send,base,home,endpoint,json,ask,action,step,requests}=await setup(t,{film});
    const html=await (await send(home+(film?'?format=film':''))).text();
    assert.match(html,/data-crew-model>Local default now · Ollama · crew</u);
    assert.doesNotMatch(html,/class="ms-assignments" open/u);
    const actor=await (await send(base+'/team/screenwriter')).text();
    assert.match(actor,/id="specialist-model">Local default now · Ollama · crew/u);
    const draft=await json(endpoint,ask);
    assert.ok(draft.replies.every(r=>r.usesDefault&&r.route==='Local default now · Ollama · crew'));
    assert.equal(requests.length,0);
    await action(draft);
    await step();await step();
    assert.equal(requests.length,1);
    runner.configuredLocalModel={provider:'openbot-omarchy',model:'new default'};
    const review=await json(endpoint+'?mission='+draft.id);
    assert.equal(review.replies[0].route,'Ollama · crew');
    assert.equal(review.replies[0].usesDefault,false);
    assert.ok(review.replies.slice(1).every(r=>r.usesDefault&&r.route==='Local default now · OpenBot / Omarchy · new default'));
    assert.equal(requests.length,1);
  }
});

test('the film crew hands an exact final image to six roles and brings a timed proposal back without saving it',
  {timeout:320000},async t=>{
  const {store,book,missions,p,other,requests,worker,base,home,endpoint,json,ask,step,action,revision,pin,send}=await setup(t,{live:!!model,film:true});
  assert.equal((await send(endpoint.replace(p,other),ask)).status,404);
  assert.equal((await send(endpoint,{...ask,format:'square'})).status,400);
  assert.equal((await send(endpoint,{...ask,finalImage:'x'.repeat(381)})).status,400);
  assert.equal((await send(endpoint,{...ask,rightValue:'later'})).status,400);
  assert.equal((await send(endpoint,{...ask,receipt:missions.sceneCrew.roster(p).receipt})).status,409);
  assert.equal(missions.scope(p),undefined);
  const draft=await json(endpoint,ask);
  assert.equal(draft.action,'approve');
  assert.equal((await json(endpoint,ask)).id,draft.id);
  assert.equal((await send(endpoint,{...ask,format:'landscape'})).status,409);
  assert.equal((await send(endpoint,{...ask,finalImage:''})).status,409);
  const path=endpoint+'?mission='+draft.id,otherPath=home+'/crew?mission='+draft.id;
  for(const path of [otherPath,endpoint.replace(p,other)+'?mission='+draft.id]){
    assert.equal((await send(path)).status,404);
    assert.equal((await send(path,{intent:'approve',reviewed:draft.reviewed})).status,404);
  }
  assert.equal(await worker.tick(),false);
  assert.deepEqual(draft.replies.map(r=>r.name),filmPeople);
  assert.equal(draft.format,'portrait');
  assert.ok((await (await send(base+'/missions/'+draft.id)).text()).includes('?filmCrew='+draft.id+'#adapt'));
  assert.equal(missions.sceneCrew.list(p,pin.decision).length,0);
  assert.equal(missions.sceneCrew.list(p,pin.decision,true).length,1);
  const active=await action(draft);
  assert.equal(active.action,'pause');
  const paused=await action(active);
  assert.equal(paused.action,'resume');
  assert.equal(await worker.tick(),false);
  await action(paused);
  for(let i=0;i<6;i++){
    await step();
    await step();
    const details=missions.details(p,draft.id);
    if(details.tasks.some(row=>row.last_error))assert.fail(JSON.stringify(details.tasks.map(r=>[r.specialist,r.last_error])));
    assert.ok(JSON.parse(details.tasks[i].input).specialistSkill);
    if(i!==5)assert.equal((await json(path)).proposal,undefined);
  }
  const completed=await json(path);
  assert.ok(completed.proposal);
  assert.deepEqual(completed.pin,pin);
  assert.deepEqual(completed.kept,{picture3:locked});
  assert.equal(book.takes(p,revision).length,0);
  assert.equal(store.chapterFilms.list(p,revision).length,0);
  assert.ok(!JSON.stringify(requests).includes(secret));
  assert.ok(!JSON.stringify(requests).includes(revision));
  const prior=[];
  for(const [index,{packet,reply}] of requests.entries()){
    assert.equal(packet.passage,passage);
    assert.equal(packet.direction,filmDirection);
    assert.equal(packet.format,'portrait');
    assert.equal(packet.finalImage,locked);
    assert.deepEqual(packet.handoffs.map(({from,...part})=>part),prior);
    if(requests[index+1]?.packet.handoffs.length===packet.handoffs.length)continue;
    prior.push(Object.fromEntries(Object.entries(JSON.parse(reply)).map(([k,v])=>[k,typeof v==='string'?v.trim().replace(/\s+/gu,' '):v])));
  }
  assert.equal(prior.length,6);
  assert.ok(!Object.hasOwn(prior[2],'picture3'));
  const {fields,reason,check}=completed.proposal;
  assert.equal(fields.picture3,locked);
  assert.equal(fields.left,undefined);
  assert.equal(fields.right,undefined);
  assert.ok(reason&&check);
  if(model){
    t.diagnostic(JSON.stringify({fields,reason,check}));
    assert.ok(missions.details(p,draft.id).tasks.every(row=>row.model_provider==='OpenBot transport / Ollama'));
    assert.match(fields.picture1+' '+fields.picture2,/clock|Mara/iu);
  }else{
    for(const [k,value] of Object.entries(fields))assert.equal(value,k==='picture3'?locked:String(filmWords[k]));
  }
  const id=uuid();
  assert.equal((await json(home+'/film',{...pin,...fields,id,format:completed.format})).location,base+'/content/storyboards/'+id+'#film-timing');
  const board=store.storyboards.get(p,id,1);
  assert.equal(board.shots[2].picture,locked);
  assert.equal(board.format,'portrait');
  assert.deepEqual(store.chapterFilms.origin(p,id,1).frames,[1,2,3].map(i=>Number(fields['frames'+i])));
  assert.equal(book.open(p,revision).accepted.id,pin.decision);
  assert.deepEqual(store.catalog(),[]);
  book.decide(p,{id:uuid(),action:'withdraw',prior:pin.decision,revision});
  assert.equal((await json(path)).stale,true);
  assert.equal((await json(path)).proposal,undefined);
});

test('a proposed sound pass stays separate from the first cues and previous film receipts still validate',()=>{
  const part={check:filmWords.check};
  const old=filmContribution('continuity-editor',part);
  assert.equal(old.answer,'Screening check · '+part.check);
  assert.deepEqual(old.data.scenePart,part);
  assert.throws(()=>filmContribution('continuity-editor',part,undefined,true));
  const newPart={...part,soloShot:filmWords.soloShot,cue:filmWords.cue,listen:filmWords.listen};
  assert.throws(()=>filmContribution('continuity-editor',newPart));
  for(const bad of [{soloShot:0},{soloShot:'2'},{soloShot:4},{soloShot:1.5},
    {cue:'x'.repeat(241)},{listen:42},{cue:'wrong\u0000direction'},{notes1:'Changed'}]){
    assert.throws(()=>filmContribution('continuity-editor',{...newPart,...bad},undefined,true));
  }
  const prior=filmCrew.slice(0,5).map(({fields})=>Object.fromEntries(fields.map(k=>[k,filmWords[k]])));
  const packet={role:{id:'continuity-editor',name:'Continuity Editor'},craftAdvice:s=>s,passage,direction:filmDirection,
    notes:prior,format:'landscape'};
  const original=filmBrief(packet);
  assert.deepEqual(original.accept(part),old);
  assert.equal(original.packet.cueSheet,undefined);
  const check=filmBrief({...packet,compareSound:true});
  assert.deepEqual(check.packet.cueSheet.map(s=>[s.firstFrame,s.lastFrame]),[[0,47],[48,119],[120,155]]);
  assert.deepEqual(check.packet.cueSheet.map(s=>s.picture),[filmWords.picture1,filmWords.picture2,filmWords.picture3]);
  assert.deepEqual(check.packet.cueSheet.map(s=>s.sound),[filmWords.notes1,filmWords.notes2,filmWords.notes3]);
  assert.deepEqual(check.accept(newPart).data.scenePart,newPart);
  const take=filmProposal([...prior,newPart],'portrait');
  assert.equal(take.fields.notes1,filmWords.notes1);
  assert.equal(take.fields.soloShot,undefined);
  assert.equal(take.fields.listen,undefined);
  assert.deepEqual(take.sound.other,{notes1:'Silence.',notes2:newPart.cue,notes3:'Silence.'});
  const same=prior.map((part,i)=>i===3?take.sound.other:part);
  assert.equal(filmProposal([...same,newPart],'portrait').sound,undefined);
});

test('the last image belongs to the author and malformed film notes cannot become directions',async t=>{
  const {json,endpoint,ask,step,requests}=await setup(t,{film:true});
  const locked={picture3:'An open gate.\nNo one enters.'};
  const shots={picture1:'A pier.',picture2:'A lamp.'};
  for(const invalid of [{picture3:'An empty gate.'},{picture2:'An unfinished…'},{picture1:'The ferry arrives,'},
    {picture1:'A camera follows the boat as '.repeat(9)},{picture2:'\u0000'},{picture1:'One","extra":"hidden'}]){
    assert.throws(()=>filmContribution('storyboard-artist',{...shots,...invalid},locked));
  }
  assert.deepEqual(filmContribution('storyboard-artist',shots,locked).data.scenePart,shots);
  const draft=await json(endpoint,{...ask,mode:'yolo',finalImage:locked.picture3.replace('\n','\r\n')});
  assert.deepEqual(draft.kept,locked);
  for(let i=0;i<12;i++)await step();
  const done=await json(endpoint+'?mission='+draft.id);
  assert.equal(done.proposal.fields.picture3,locked.picture3);
  assert.ok(requests.every(r=>r.packet.finalImage===locked.picture3));
});

test('film timing must be whole frames and a broken handoff never reaches editorial review',async t=>{
  const {worker,runner,requests,endpoint,json,ask,step,store,p,revision}=await setup(t,{film:true,invalid:true});
  const draft=await json(endpoint,{...ask,mode:'yolo',finalImage:''});
  for(let i=0;i<10;i++)await step();
  const result=await json(endpoint+'?mission='+draft.id);
  assert.equal(result.replies[4].state,'failed',JSON.stringify(result.replies.map(r=>r.state)));
  assert.equal(requests.length,6);
  await worker.tick();
  await runner.stop();
  assert.equal(requests.length,6);
  assert.equal(result.proposal,undefined);
  assert.equal(result.replies.filter(r=>r.body).length,4);
  assert.equal(requests.at(-1).packet.finalImage,undefined);
  assert.equal(requests.at(-1).packet.handoffs[2].picture3,filmWords.picture3);
  assert.equal(store.chapterFilms.list(p,revision).length,0);
});

test('a standalone film invitation is private to its desk and hands only a reviewed brief to the six specialists',
  {timeout:320000},async t=>{
  const {store,missions,other:p,p:outside,requests,json,send,step,worker}=await setup(t,{film:true,live:!!model});
  const base='/studio/projects/'+p,short=base+'/story-lab/short',endpoint=short+'/crew',scene=base+'/story-lab/moment/crew';
  const brief='A paper moon hangs from a single thread. Its shadow keeps rising.';
  const finalImage='The shadow waits at the window. The paper moon lies on the floor.';
  const draft={brief,finalImage,format:'portrait',direction:'A child cuts the thread. Hold the shadow still at the window.',
    receipt:missions.sceneCrew.roster(p,true,true).receipt,requestId:uuid(),scopeId:'',mode:'mission'};
  for(const extra of [{after:uuid()},{approach:'develop'},{left:'Stop'},{start:'0'},{format:''},{brief:'  '},{finalImage:'x'.repeat(381)}])
    assert.equal((await send(endpoint,{...draft,...extra})).status,400);
  for(const receipt of [missions.sceneCrew.roster(p,true).receipt,missions.sceneCrew.roster(p,false,true).receipt])
    assert.equal((await send(endpoint,{...draft,receipt})).status,409);
  assert.equal(missions.scope(p),undefined);
  const review=await json(endpoint,draft);
  const path=endpoint+'?mission='+review.id;
  assert.equal((await json(endpoint,draft)).id,review.id);
  assert.equal((await send(endpoint,{...draft,brief:brief+' Again.'})).status,409);
  assert.equal((await send(endpoint,{...draft,format:'landscape'})).status,409);
  assert.equal(review.action,'approve');
  assert.deepEqual(review.replies.map(r=>r.name),filmPeople);
  assert.ok((await (await send(base+'/missions/'+review.id)).text()).includes(short+'?crew='+review.id+'#film-crew'));
  assert.equal(missions.sceneCrew.deskList(p).length,0);
  assert.deepEqual(missions.sceneCrew.deskList(p,null,true).map(r=>r.id),[review.id]);
  const game=await json(scene,{brief,direction:'',requestId:uuid(),mode:'mission',scopeId:review.scopeId,
    receipt:missions.sceneCrew.roster(p,false,true).receipt});
  assert.equal((await send(short+'?crew='+game.id)).status,404);
  for(const wrong of [path.replace(p,outside),scene+'?mission='+review.id,endpoint+'?mission='+game.id]){
    assert.equal((await send(wrong)).status,404);
    assert.equal((await send(wrong,{intent:'approve',reviewed:review.reviewed})).status,404);
  }
  assert.equal(await worker.tick(),false);
  const active=await json(path,{intent:'approve',reviewed:review.reviewed});
  assert.equal(active.action,'pause');
  for(let i=0;i<12;i++)await step();
  const completed=await json(path);
  assert.ok(completed.proposal,JSON.stringify(missions.details(p,review.id).tasks.map(t=>t.last_error)));
  assert.equal(completed.proposal.fields.picture3,finalImage);
  assert.deepEqual([...new Set(requests.map(r=>r.packet.handoffs.length))],[0,1,2,3,4,5]);
  for(const {packet} of requests){
    const {cueSheet,...rest}=packet;
    assert.deepEqual(rest,{handoffs:packet.handoffs,direction:draft.direction,passage:brief,format:'portrait',finalImage});
    const position=packet.handoffs.length;
    if(position===3||position===5){
      assert.deepEqual(cueSheet.map(s=>s.picture),[packet.handoffs[2].picture1,packet.handoffs[2].picture2,finalImage]);
      if(position===3)assert.deepEqual(cueSheet.map(s=>Object.keys(s)),Array(3).fill(['shot','picture']));
      else assert.equal(cueSheet[1].firstFrame,packet.handoffs[4].frames1);
    }else assert.equal(cueSheet,undefined);
  }
  assert.ok(!JSON.stringify(requests).includes(secret));
  assert.deepEqual(store.storyboards.list(p),[]);
  assert.equal(missions.details(p,game.id).state,'draft');
});

test('the film crew receives only selected script lines and stops if the author changes production drafts',
  {timeout:320000},async t=>{
  const {store,missions,other:p,requests,json,send,step}=await setup(t,{film:true,live:!!model});
  const short='/studio/projects/'+p+'/story-lab/short',endpoint=short+'/crew';
  const scripts=store.screenplays;
  const scene={key:uuid(),heading:'EXT. CLOCK PIER - DUSK',notes:secret,source:null,
    body:'The clockmaker sets her watch on the rail.\nTwo launches pass.\n'+secret};
  const version=scripts.save(p,{id:uuid(),parent:null,fork:false,title:secret,scenes:[scene]});
  const review=scripts.decide(p,{id:uuid(),revision:version,prior:null,action:'use'});
  const next=scripts.save(p,{id:uuid(),parent:version,fork:false,title:secret,scenes:[{...scene,body:secret}]});
  const path=['script',review,scene.key,0,scene.body.indexOf(secret)-1].join('.');
  const brief=scripts.film(p,path).brief;
  const invite={path,brief,direction:'Show both boats.',requestId:uuid(),scopeId:'',mode:'mission',format:'portrait',
    finalImage:'A clock floats on the river.',receipt:missions.sceneCrew.roster(p,true,true).receipt};
  assert.equal((await send(endpoint,{...invite,brief:secret})).status,409);
  assert.equal(missions.scope(p),undefined);
  const draft=await json(endpoint,invite),run=endpoint+'?mission='+draft.id;
  assert.equal(draft.path,path);
  assert.deepEqual(draft.replies.map(x=>x.name),filmPeople);
  await json(run,{intent:'approve',reviewed:draft.reviewed});
  for(let i=0;i<12;i++)await step();
  const answer=await json(run);
  assert.ok(answer.proposal);
  assert.equal(answer.proposal.fields.picture3,invite.finalImage);
  assert.deepEqual([...new Set(requests.map(r=>r.packet.handoffs.length))],[0,1,2,3,4,5]);
  for(const {packet} of requests){
    assert.equal(packet.passage,brief);
    assert.ok(!JSON.stringify(packet).includes(secret));
  }
  const copy=await json(endpoint,{...invite,requestId:uuid(),scopeId:missions.scope(p).id});
  const second=endpoint+'?mission='+copy.id;
  await json(second,{intent:'approve',reviewed:copy.reviewed});
  await step();await step();
  const count=requests.length;
  scripts.decide(p,{id:uuid(),revision:next,prior:review,action:'use'});
  assert.equal((await json(second)).stale,true);
  assert.equal((await send(short+'?path='+path)).status,409);
  const earlier=await (await send(short+'?crew='+draft.id)).text();
  assert.ok(earlier.includes('Earlier choice'));
  assert.ok(earlier.includes('disabled>Save storyboard'));
  await step();
  assert.equal(requests.length,count);
  assert.equal(missions.details(p,copy.id).tasks[1].run_state,'failed');
});

async function choiceForFilm(t,live=false){
  const {lanternScene}=await import('../src/moon/lantern.mjs');
  const ctx=await setup(t,{film:true,live}),{other:p,store,missions}=ctx;
  const lab=store.storyLab;
  const take=lab.save(p,{id:uuid(),parent:null,fact:null,scene:{...lanternScene,secret}});
  const decide=prior=>lab.review(p,take.id,{id:uuid(),prior,decision:'approve',note:secret,
    answers:Object.fromEntries(Object.keys(reviewTopics).map(k=>[k,'holds']))}).reviews[0].id;
  const review=decide(null),base='/studio/projects/'+p+'/story-lab';
  const path=take.id+'.'+review+'.right',url=base+'/short?path='+path,endpoint=base+'/short/crew';
  const {filmChoice}=await import('../src/story-lab/film-choice.mjs');
  const {brief,last,direction}=filmChoice(lab.open,p,path);
  const invite={path,brief,direction,requestId:uuid(),scopeId:'',mode:'mission',format:'landscape',
    receipt:missions.sceneCrew.roster(p,true,true).receipt,finalImage:last};
  return {...ctx,lab,take,review,owner:p,foreign:ctx.p,decide,base,path,url,endpoint,invite};
}

test('film a choice binds the exact path to its permission and cuts off dispatch after a new review',async t=>{
  const {json,send,url,base,owner,foreign,invite,take,requests,missions,review,endpoint,decide,step,store,path,
    stop,source,root}=await choiceForFilm(t);
  assert.equal((await send(url.replace(owner,foreign))).status,404);
  assert.equal((await send(url+'.left')).status,400);
  assert.equal((await send(url.replace(review,uuid()))).status,409);
  assert.equal((await send(endpoint.replace(owner,foreign),invite)).status,404);
  for(const diff of [{brief:secret},{finalImage:secret},{path:path.replace('right','left')},{path:''}]){
    assert.ok((await send(endpoint,{...invite,...diff})).status>=400);
  }
  const mission=await json(endpoint,invite);
  assert.equal((await json(endpoint,invite)).id,mission.id);
  assert.equal(mission.path,path);
  const other=missions.sceneCrew.deskList(owner,null,true);
  assert.ok(!other.some(r=>r.id===mission.id));
  const original=base+'/short?crew='+mission.id;
  assert.ok((await (await send(original)).text()).includes('data-choice-source'));
  const run=endpoint+'?mission='+mission.id;
  await json(run,{intent:'approve',reviewed:mission.reviewed});
  await step();await step();
  assert.equal(requests.length,1);
  const {moonBoard}=await import('../src/moon/study.mjs');
  const data={...moonBoard,id:uuid()},save=base+'/short';
  const board=await json(save,{...data,path});
  assert.deepEqual(await json(save,{...data,path}),board);
  assert.equal((await send(save,data)).status,409);
  assert.equal((await send(save,{...data,path:path.replace('right','left')})).status,409);
  assert.equal(store.chapterFilms.forTake(owner,take.id).length,1);
  decide(review);
  assert.equal((await json(run)).stale,true);
  assert.equal((await send(url)).status,409);
  assert.equal((await send(save,{...data,id:uuid(),path})).status,409);
  assert.equal(store.chapterFilms.origin(owner,data.id,1).choice.current,false);
  assert.ok((await (await send(board.location)).text()).includes('Earlier approval'));
  await step();
  assert.equal(requests.length,1);
  assert.equal(missions.details(owner,mission.id).tasks[1].run_state,'failed');
  await stop();
  const archive=join(root,'paths'),target=join(root,'relocated');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,target);
  const moved=openStudio(join(target,'studio.sqlite'));
  try{
    assert.deepEqual(moved.chapterFilms.origin(owner,data.id,1).choice,
      {take:take.id,version:take.version,arm:'right',current:false});
    assert.equal(moved.chapterFilms.forTake(owner,take.id)[0].review,review);
    assert.equal(moved.chapterFilms.forTake(foreign,take.id).length,0);
  }finally{moved.close()}
});

test('film a choice on a phone with a local first cut or just the selected branch for six film specialists',
  {skip:!chrome,timeout:360000},async t=>{
  const {base,store,requests,step,origin,key,take,lab,review,owner,invite}=await choiceForFilm(t,!!model);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(8300);
  const errors=[],q=s=>page.locator(s),field=k=>q('[name='+k+']');
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  const start=origin+base+'/'+take.id+'#film-a-choice',scene=take.scene;
  await page.goto(start);
  await q('[data-film-arm=left]').tap();
  await q('[data-short-monitor] [data-shot-line]').waitFor();
  assert.equal(await q('[data-short-monitor] [data-shot-line]').textContent(),scene.opening);
  assert.equal(await field('picture1').inputValue(),'');
  await q('[data-short-monitor]').waitFor();
  await q('[data-choice-start]').tap();
  assert.equal(await field('picture1').inputValue(),scene.opening);
  assert.equal(await field('picture3').inputValue(),scene.leftLater);
  assert.equal(await field('frames1').inputValue(),String(scene.handoff));
  await field('picture2').fill('The hands meet in the doorway.');
  await q('.gb-coach').tap();
  assert.match(await q('.gb-moment strong').textContent(),/Shot 2 · Timeline F\d+ · 1 of \d+ frames at 24 fps/);
  await q('.gb-moment button').tap();
  assert.equal(await q('.gb-specialist select').inputValue(),'@editor');
  assert.doesNotMatch(await q('.gb-specialist textarea').inputValue(),/doorway/);
  await page.keyboard.press('Escape');
  await q('[data-choice-start]').tap();
  assert.equal(await field('picture2').inputValue(),'The hands meet in the doorway.');
  await q('[data-short-form] [type=submit]').tap();
  await q('[data-choice-origin]').waitFor();
  assert.equal(requests.length,0);
  await q('[data-choice-origin]').tap();
  await q('[data-film-arm=right]').tap();
  await q('[data-short-monitor]').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await q('[data-choice-invite]').tap();
  assert.equal(await q('[data-crew-script]').inputValue(),invite.brief);
  assert.ok(await q('[data-final-image]').evaluate(f=>f.readOnly));
  assert.equal(await q('[data-final-image]').inputValue(),scene.rightLater);
  await q('[data-ask-crew]').tap();
  await q('[data-crew-control]').waitFor();
  assert.equal(requests.length,0);
  await q('[data-crew-control]').tap();
  await page.getByRole('button',{name:'Pause crew'}).waitFor();
  for(let i=0;i<12;i++)await step();
  await q('[data-crew-preview]').waitFor();
  assert.deepEqual([...new Set(requests.map(r=>r.packet.handoffs.length))],[0,1,2,3,4,5]);
  for(const {packet} of requests){
    assert.equal(packet.passage,invite.brief);
    assert.equal(packet.finalImage,scene.rightLater);
  }
  const prompts=JSON.stringify(requests.map(({packet,system})=>({packet,system})));
  for(const omitted of [secret,scene.leftLater,scene.prose,scene.clue,take.id,review])assert.ok(!prompts.includes(omitted));
  const keptAction=scene.right+'\n'+scene.rightReply;
  assert.ok((await q('[data-crew-paths]').textContent()).includes(keptAction));
  await q('[data-crew-return]').selectOption('original');
  await q('[data-crew-preview]').tap();
  await q('dialog[open] [data-cut="1"]').tap();
  assert.equal(await q('dialog[open] [data-shot-line]').textContent(),keptAction);
  assert.equal(await q('dialog[open] [data-reel-role]').textContent(),'Approved action and reaction');
  await page.keyboard.press('Escape');
  assert.equal(requests.at(-1).packet.handoffs.length,5);
  await q('[data-crew-use]').tap();
  await page.waitForFunction(()=>document.querySelector('[name=picture3]').value);
  assert.equal(await field('picture3').inputValue(),scene.rightLater);
  await q('[data-short-form] [type=submit]').tap();
  await q('[data-choice-origin]').waitFor();
  const linked=store.chapterFilms.forTake(owner,take.id)[0];
  assert.equal(store.storyboards.get(owner,linked.board,1).shots[1].picture,keptAction);
  assert.deepEqual(store.chapterFilms.forTake(owner,take.id).map(r=>r.arm),['right','left']);
  assert.deepEqual(lab.approved(owner,take.id,review).scene,scene);
  assert.deepEqual(errors,[]);
});

test('from a filmed choice the six film specialists get one reviewed path with a fixed final picture',
  {skip:!chrome,timeout:360000},async t=>{
  const {lanternScene}=await import('../src/moon/lantern.mjs');
  const {moonBoard}=await import('../src/moon/study.mjs');
  const {store,missions,other:p,requests,step,origin,key}=await setup(t,{film:true,live:!!model});
  const lab=store.storyLab;
  const take=lab.save(p,{id:uuid(),parent:null,fact:null,scene:{...lanternScene,secret}});
  const review=uuid();
  lab.review(p,take.id,{id:review,prior:null,decision:'approve',note:secret,
    answers:Object.fromEntries(Object.keys(reviewTopics).map(k=>[k,'holds']))});
  // A synthetic checked receipt suffices. This desk has no need to
  // fetch the opening video, and the crew has no access to it.
  const board=store.chapterFilms.saveShort(p,{...moonBoard,id:uuid()});
  const reels=store.chapterReels,job=reels.plan(p,board,['card','card','card']);
  const film=reels.save(p,board,job,
    {id:uuid(),kind:'video',preview:'video/mp4',filename:'print.mp4',sha256:'2'.repeat(64),size:2000},
    {version:1,status:'verified',closed:true,elapsed:60,budget:100000,runtime:'Chromium 140',
      stamp:job.stamp,frames:job.plan.frames,fps:24,bytes:2000});
  const query=new URLSearchParams({board,version:film.versionId,review,frame:164,direct:'B'});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(15000);
  const errors=[],q=s=>page.locator(s),field=k=>q('[name='+k+']');
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+'/studio/projects/'+p+'/story-lab/'+take.id+'/cut?'+query);
  await q('[data-short-monitor]').waitFor();
  await field('notes2').fill(secret);
  await field('intent').fill('Draft '+secret);
  await q('[data-crew]>summary').tap();
  await q('[data-crew-copy-opening]').tap();
  const scene=take.scene;
  const brief=scene.right+'\n\n'+scene.rightReply;
  assert.equal(await q('[data-crew-script]').inputValue(),brief);
  const direction=await q('[data-direction]').inputValue();
  assert.ok(direction.includes(scene.rightValue));
  assert.equal(await q('[data-final-image]').inputValue(),scene.rightLater);
  assert.equal(missions.scope(p),undefined);
  assert.equal(requests.length,0);
  await q('[data-ask-crew]').tap();
  const approve=q('[data-crew-control]');
  await approve.waitFor();
  assert.equal(requests.length,0);
  assert.equal(await q('[data-crew-quote]').textContent(),brief);
  await approve.tap();
  await page.getByRole('button',{name:'Pause crew'}).waitFor();
  for(let i=0;i<12;i++)await step();
  await q('[data-crew-preview]').waitFor();
  assert.deepEqual([...new Set(requests.map(r=>r.packet.handoffs.length))],[0,1,2,3,4,5]);
  for(const {packet} of requests){
    assert.equal(packet.passage,brief);
    assert.equal(packet.direction,direction);
    assert.equal(packet.finalImage,scene.rightLater);
    assert.equal(packet.format,'portrait');
  }
  const prompts=JSON.stringify(requests.map(({packet,system})=>({packet,system})));
  for(const omitted of [secret,scene.left,scene.leftLater,scene.prose,board,film.versionId,review])assert.ok(!prompts.includes(omitted));
  await q('[data-crew-preview]').tap();
  await q('dialog[open] [data-cut="2"]').tap();
  assert.equal(await q('dialog[open] [data-shot-line]').textContent(),scene.rightLater);
  await page.keyboard.press('Escape');
  await q('[data-crew-use]').tap();
  await page.waitForFunction(()=>document.querySelector('[name=notes1]').value);
  assert.equal(await field('intent').inputValue(),'Draft '+secret);
  assert.equal(await field('notes2').inputValue(),secret);
  assert.equal(await field('picture1').inputValue(),scene.right);
  assert.equal(await field('picture3').inputValue(),scene.rightLater);
  assert.equal(await field('frames1').inputValue(),'30');
  assert.equal(await field('frames3').inputValue(),'84');
  assert.equal(lab.approved(p,take.id,review).version,1);
  assert.equal(store.storyboards.list(p).length,1);
  assert.deepEqual(errors,[]);
});

test('from two pictures a phone can compare a film crew take, keep the reveal and save an independent board',
  {skip:!chrome,timeout:75000},async t=>{
  const {origin,key,other:p,store,step,missions,requests}=await setup(t,{film:true,filmReading:{...filmWords,frames1:88,frames2:60}});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:375,height:812}});
  const desk=await context.newPage(),errors=[];
  context.setDefaultTimeout(6500);
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  const base='/studio/projects/'+p,story=base+'/story-lab';
  await context.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await desk.goto(origin+story+'/moment#opening');
  const look=k=>desk.locator('[data-look-'+k+']');
  const opening='Mara watches two boats.',clue='She lets go of the clock.';
  await look('first').fill(opening);
  await look('last').fill(clue);
  await look('delay').fill('48');
  await look('with-cut').check();
  await look('keep').tap();
  const opened=context.waitForEvent('page');
  await desk.locator('[data-cue-film]').tap();
  const page=await opened,q=s=>page.locator(s),field=k=>q('[name='+k+']');
  await q('[data-short-monitor]').waitFor();
  assert.equal(await field('frames1').inputValue(),'48');
  assert.equal(await field('frames2').inputValue(),'72');
  await field('title').fill('My private cut');
  await field('notes3').fill(secret);
  await field('format').selectOption('portrait');
  await q('[data-crew] > summary').tap();
  const script=q('[data-crew-script]'),ask=q('[data-ask-crew]');
  assert.equal(await script.inputValue(),'');
  assert.ok(await ask.isDisabled());
  await q('[data-crew-copy-opening]').tap();
  assert.equal(await script.inputValue(),opening+'\n\n'+clue);
  await q('[data-direction]').fill(filmDirection);
  await q('[data-final-image]').fill(locked);
  await field('picture2').fill('The hand stays open.');
  assert.equal(await script.inputValue(),opening+'\n\n'+clue);
  await ask.tap();
  const control=q('[data-crew-control]');
  await control.waitFor();
  assert.equal(requests.length,0);
  assert.equal(await q('[data-crew-quote]').textContent(),opening+'\n\n'+clue);
  await field('format').selectOption('landscape');
  assert.ok(await control.isDisabled());
  await q('[data-crew-restore]').tap();
  assert.equal(await field('format').inputValue(),'portrait');
  await control.tap();
  await page.getByRole('button',{name:'Pause crew'}).waitFor();
  for(let i=0;i<12;i++)await step();
  await q('[data-crew-preview]').waitFor();
  assert.equal(requests.length,6);
  assert.ok(!/The hand stays open|My private cut|NEVER SENT/u.test(JSON.stringify(requests)));
  await q('[data-crew-preview]').tap();
  const preview=q('dialog[open]');
  await preview.locator('[data-cut="1"]').tap();
  assert.equal(await preview.locator('[data-scrub]').inputValue(),'88');
  assert.equal(await preview.locator('[data-shot-sound]').textContent(),'↳ '+filmWords.notes2);
  await preview.locator('[data-switch-sound]').tap();
  assert.equal(await preview.locator('[data-scrub]').inputValue(),'88');
  assert.equal(await preview.locator('[data-shot-sound]').textContent(),'↳ '+filmWords.cue);
  assert.equal(await preview.locator('[data-sound-owner]').textContent(),'Continuity Editor');
  await preview.locator('[data-version=mine]').tap();
  assert.equal(await preview.locator('[data-scrub]').inputValue(),'48');
  assert.equal(await preview.locator('[data-shot-line]').textContent(),'The hand stays open.');
  await preview.locator('[data-cut="2"]').tap();
  assert.equal(await preview.locator('[data-sound-owner]').textContent(),'Your sound direction');
  assert.equal(await preview.locator('[data-shot-sound]').textContent(),'↳ '+secret);
  assert.equal(await preview.locator('[data-use-sound]').isVisible(),false);
  await preview.locator('[data-cut="1"]').tap();
  await preview.locator('[data-use-sound]').tap();
  await page.waitForFunction(()=>document.activeElement.name==='notes2');
  assert.equal(await field('notes2').inputValue(),filmWords.cue);
  assert.equal(await field('notes1').inputValue(),'');
  assert.equal(await field('picture3').inputValue(),'');
  await q('[data-crew-undo]').tap();
  assert.equal(await field('notes2').inputValue(),'');
  assert.equal(await q('[data-crew-listen]').inputValue(),'alternate');
  await q('[data-crew-preview]').tap();
  await preview.waitFor();
  await page.keyboard.press('Escape');
  await q('[data-crew-use]').tap();
  await page.waitForFunction(()=>document.querySelector('[name=picture3]').value);
  assert.equal(await field('picture3').inputValue(),locked);
  assert.equal(await field('notes3').inputValue(),secret);
  assert.equal(await field('notes2').inputValue(),filmWords.cue);
  assert.equal(await field('notes1').inputValue(),'Silence.');
  assert.equal(await field('frames1').inputValue(),'48');
  assert.equal(await field('frames2').inputValue(),'72');
  assert.equal(await field('frames3').inputValue(),'36');
  await q('[data-crew-undo]').tap();
  assert.equal(await field('picture3').inputValue(),'');
  await q('[data-crew-use]').tap();
  await page.waitForFunction(()=>document.querySelector('[name=picture3]').value);
  const [mission]=missions.list(p);
  const again=await context.newPage();
  await again.goto(origin+story+'/short?crew='+mission.id+'#film-crew');
  await again.locator('[data-crew-use]').waitFor();
  assert.equal(await again.locator('[name=picture1]').inputValue(),'');
  assert.equal(await again.locator('[name=format]').inputValue(),'portrait');
  await again.locator('[data-crew-again]').tap();
  assert.equal(await again.locator('[data-final-image]').inputValue(),locked);
  assert.ok(await again.locator('[data-ask-crew]').isEnabled());
  await again.close();
  await q('[data-crew-again]').tap();
  await script.fill('An unsent take.');
  await q('[data-crew-id]').tap();
  await q('[data-crew-use]').waitFor();
  await q('[data-crew-again]').tap();
  assert.equal(await script.inputValue(),'An unsent take.');
  for(const width of [320,375,1180]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const save=q('[data-short-form] button[type=submit]'),id=await field('id').inputValue();
  const dialog=page.waitForEvent('dialog');
  const tap=save.tap();
  const warning=await dialog;
  assert.match(warning.message(),/unsent crew brief/);
  await warning.dismiss();
  await tap;
  assert.deepEqual(store.storyboards.list(p),[]);
  await script.fill('');
  await q('[data-direction]').fill('');
  await q('[data-final-image]').fill('');
  await save.tap();
  await page.waitForURL(u=>u.pathname===base+'/content/storyboards/'+id+'/1');
  assert.deepEqual(store.chapterFilms.origin(p,id,1).frames,[48,72,36]);
  const board=store.storyboards.get(p,id,1);
  assert.deepEqual(board.shots.map(s=>s.picture),[opening,'The hand stays open.',locked]);
  assert.equal(board.title,'My private cut');
  assert.equal(requests.length,6);
  assert.deepEqual(errors,[]);
});

test('film-only crew on a phone keeps author edits, scrubs both timings and recovers the discussion', {skip:!chrome,timeout:75000},async t=>{
  const {origin,key,p,home,step,missions,store,pin,requests,revision,book}=await setup(t,{film:true});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({hasTouch:true,viewport:{width:375,height:812}});
  const page=await context.newPage();
  const failures=[];
  page.on('pageerror',err=>failures.push(err.message));
  page.setDefaultTimeout(8000);
  const el=s=>page.locator(s),field=k=>el('[data-adapt] [name='+k+']');
  const fits=async width=>{
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      [...document.querySelectorAll('dialog[open], [data-film-player]')].every(s=>s.scrollWidth<=s.clientWidth)));
  };
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+home+'?format=film#adapt');
  for(let i=0;i<3;i++)await el('[data-next]').tap();
  await field('format').selectOption('portrait');
  await el('[data-crew]>summary').tap();
  assert.equal(await el('[data-keep-a]').count(),0);
  await el('[data-direction]').fill(filmDirection);
  await el('[data-final-image]').fill(locked);
  await el('[data-previous]').tap();
  assert.equal(await el('[data-final-image]').inputValue(),'');
  await el('[data-next]').tap();
  assert.equal(await el('[data-final-image]').inputValue(),locked);
  await field('title').fill('My cut');
  await field('picture2').fill('An open palm. Nothing moves.');
  await field('frames1').fill('24');
  await field('frames3').fill('4');
  await field('name2').fill('My shot');
  await field('name2').fill('Turn');
  await el('[data-ask-crew]').tap();
  await el('[data-crew-control]').waitFor();
  assert.equal(requests.length,0);
  assert.match(await el('[data-crew-kept]').textContent(),/last picture/);
  await field('format').selectOption('landscape');
  assert.equal(await el('[data-crew-control]').isDisabled(),true);
  await el('[data-crew-restore]').tap();
  assert.equal(await field('format').inputValue(),'portrait');
  await el('[data-crew-control]').tap();
  await page.getByRole('button',{name:'Pause crew'}).waitFor();
  for(let i=0;i<12;i++)await step();
  await el('[data-crew-preview]').waitFor();
  assert.equal(requests.length,6);
  assert.ok(!JSON.stringify(requests).includes('open palm'));
  assert.equal(await el('[data-crew-quote]').textContent(),passage);
  assert.ok((await el('[data-crew-paths]').textContent()).includes(locked));
  assert.equal(await el('[data-crew-why]').textContent(),filmWords.reason);
  await el('[data-crew-listen]').selectOption('alternate');
  assert.ok((await el('[data-crew-paths]').textContent()).includes(filmWords.cue));
  await el('[data-crew-listen]').selectOption('original');
  assert.ok((await el('[data-crew-paths]').textContent()).includes(filmWords.notes3));
  await el('[data-crew-preview]').tap();
  await el('[data-cut="2"]').tap();
  for(let i=0;i<7;i++)await el('[data-step="1"]').tap();
  assert.equal(await el('[data-scrub]').inputValue(),'127');
  assert.equal(await el('[data-reel-role]').textContent(),'Your last picture');
  assert.equal(await el('[data-shot-line]').textContent(),locked);
  await el('[data-version=mine]').tap();
  assert.equal(await el('[data-scrub]').getAttribute('aria-valuetext'),'Frame 99, shot 3, offset 3');
  await el('[data-cut="1"]').tap();
  assert.equal(await el('[data-shot-line]').textContent(),'An open palm. Nothing moves.');
  assert.equal(await el('[data-use-shot]').isVisible(),false);
  for(const width of [320,375,1280])await fits(width);
  await el('[data-version=crew]').tap();
  assert.equal(await el('[data-shot-line]').textContent(),filmWords.picture2);
  await el('[data-cut="0"]').tap();
  // Start one frame before the cut. A keyboard reader or a finger held
  // over the command must keep the same target through release.
  const frozen=await page.evaluate(async()=>{
    const get=s=>document.querySelector(s);
    const play=get('[data-film-play]'),slider=get('[data-scrub]'),result=[];
    const settle=()=>new Promise(resolve=>setTimeout(resolve,140));
    for(const [target,input] of [['[data-edit-shot]','keyboard'],['[data-use-shot]','pointer']]){
      slider.value='47';
      slider.dispatchEvent(new Event('input'));
      play.click();
      if(input==='keyboard')get(target).focus();
      else get(target).dispatchEvent(new PointerEvent('pointerdown'));
      await settle();
      result.push([play.textContent,slider.value]);
    }
    return result;
  });
  assert.deepEqual(frozen,[['Play','47'],['Play','47']]);
  await el('[data-use-shot]').tap();
  await page.waitForFunction(()=>document.activeElement.name==='picture1');
  assert.equal(await field('picture1').inputValue(),filmWords.picture1);
  await el('[data-crew-undo]').tap();
  assert.equal(await field('picture1').inputValue(),'');
  await el('[data-crew-use]').tap();
  await page.waitForFunction(()=>document.querySelector('[name=picture3]').value);
  assert.equal(await field('title').inputValue(),'My cut');
  assert.equal(await field('name1').inputValue(),filmWords.name1);
  assert.equal(await field('name2').inputValue(),'Turn');
  assert.equal(await field('frames1').inputValue(),'24');
  assert.equal(await field('picture3').inputValue(),locked);
  assert.match(await el('[data-film-total]').textContent(),/^100 frames/);
  await el('[data-crew-undo]').tap();
  assert.equal(await field('name1').inputValue(),'Opening');
  assert.equal(await field('frames3').inputValue(),'4');
  assert.equal(await field('picture2').inputValue(),'An open palm. Nothing moves.');
  assert.deepEqual(store.chapterFilms.list(p,revision),[]);
  const [mission]=missions.list(p);
  const restored=await context.newPage();
  restored.setDefaultTimeout(7000);
  await restored.goto(origin+home+'?filmCrew='+mission.id+'#adapt');
  await restored.locator('[data-crew-use]').waitFor();
  assert.equal(await restored.locator('[data-adapt] [name=start]').inputValue(),String(pin.start));
  assert.equal(await restored.locator('[data-adapt] [name=format]').inputValue(),'portrait');
  assert.equal(await restored.locator('[name=picture2]').inputValue(),'');
  await restored.close();
  await el('[data-crew-literal]').uncheck();
  await el('[data-crew-use]').tap();
  await page.waitForFunction(()=>document.querySelector('[name=picture3]').value);
  assert.equal(await field('name1').inputValue(),'Opening');
  await el('[data-adapt] button[type=submit]').tap();
  await el('[data-saved-film][open]').waitFor();
  const [saved]=store.chapterFilms.list(p,revision);
  const board=store.storyboards.get(p,saved.id,1);
  assert.equal(board.title,'My cut');
  assert.equal(board.shots[1].picture,'An open palm. Nothing moves.');
  assert.equal(board.shots[2].picture,locked);
  assert.deepEqual(store.chapterFilms.origin(p,saved.id,1).frames,[24,72,4]);
  assert.equal(requests.length,6);
  assert.equal(book.takes(p,revision).length,0);
  assert.deepEqual(failures,[]);
});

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

test('a path field name cannot reach a rehearsal caption or trigger another subscription request',async()=>{
  const model={calls:0,bad:'Look again at Paths.left.outcome.',async installedDigest(){return 'verified'},async complete(){
    this.calls++;
    return {complete:true,message:{role:'assistant',content:JSON.stringify({
      opening:'Two boats at dusk.',clue:this.calls===1?this.bad:'One boat for another.'
    })}};
  }};
  const request={role:{id:'film-director',name:'Film Director'},craftAdvice:m=>m,model,digest:'verified',
    direction,passage,kept:outcomes,rehearsal:true,notes:[{title:'A trade',actor:'Mara',want:'Bring her father home.'}]};
  for(const bad of [model.bad,'Use authorActions.left here.','{"Two boats on the tide."}',
    '{"I" step on the ferry.}','Left later, feeling both warmth and cold.',"Her father','outcomes':{'leftValue':'boat gone."]){
    model.bad=bad;
    model.calls=0;
    await assert.rejects(proposeScene({...request,connected:true}),/complete proposal/u);
    assert.equal(model.calls,1);
  }
  model.calls=0;
  assert.equal((await proposeScene(request)).data.scenePart.clue,'One boat for another.');
  assert.equal(model.calls,2);
});

function rehearsalDesk({store,missions}){
  const p=store.exploreIdea({requestId:uuid(),brief:passage+'\n\n'+secret+' · only the author can read this.'});
  const base='/studio/projects/'+p,desk=base+'/story-lab/moment',endpoint=desk+'/crew';
  const ask={brief:passage,requestId:uuid(),scopeId:'',mode:'mission',direction,
    receipt:missions.sceneCrew.roster(p,false,true).receipt};
  return {p,base,desk,endpoint,ask};
}

function adaptScript(context,linked=true){
  const {store:{screenplays,storyLab},p,pin,base}=context;
  const scene={heading:'EXT. TIDE CLOCK - DAY',body:passage+'\n\n'+secret,notes:secret,source:linked?pin:null,key:uuid()};
  const revision=screenplays.save(p,{id:uuid(),parent:null,fork:false,title:'Borrowed time',scenes:[scene]});
  const decision=screenplays.decide(p,{id:uuid(),revision,prior:null,action:'use'});
  const path=['script',decision,scene.key,0,passage.length].join('.');
  const desk=base+'/story-lab/moment';
  const url=desk+'?path='+path,brief=scene.heading+'\n'+passage;
  const withdraw=()=>screenplays.decide(p,{id:uuid(),revision,prior:decision,action:'withdraw'});
  return {screenplays,storyLab,scene,revision,decision,path,desk,url,brief,withdraw};
}

test('standalone script adaptations keep the first decision through revisions and never include the script link in play',async t=>{
  const context=await setup(t),{p,other,send,base}=context;
  const {storyLab,screenplays,path,revision,scene,decision,withdraw,url}=adaptScript(context,false);
  assert.equal((await send(url.replace(p,other))).status,409);
  const draft={id:uuid(),fact:null,parent:null,path,scene:borrowedHour};
  const take=storyLab.save(p,draft);
  assert.equal(take.passage,null);
  assert.equal(take.status,'draft');
  assert.equal(storyLab.save(p,draft).id,take.id);
  for(const attempt of [{path:undefined},{path:path.replace('.0.','.1.')},{id:uuid(),path:uuid()},
    {id:uuid(),after:uuid()},{id:uuid(),passage:context.pin}])assert.throws(()=>storyLab.save(p,{...draft,...attempt}));
  assert.throws(()=>storyLab.save(other,{...draft,id:uuid()}));
  assert.equal(storyLab.scriptOrigin(other,take),null);
  const next=storyLab.save(p,{id:uuid(),parent:take.id,scene:{...borrowedHour,title:'Another version'},fact:null});
  const [saved]=screenplays.open(p,revision).plays;
  assert.equal(saved.story,take.id);
  assert.equal(saved.id,next.id);
  assert.equal(storyLab.scriptOrigin(p,next).key,scene.key);
  const words=JSON.stringify(publicScene(next.scene));
  for(const token of [decision,scene.key,scene.heading,path])assert.ok(!words.includes(token));
  assert.ok((await (await send(base+'/story-lab/'+next.id)).text()).includes('Adapted from screenplay'));
  const reviewed=storyLab.review(p,next.id,{id:uuid(),prior:null,decision:'approve',note:'',
    answers:Object.fromEntries(Object.keys(reviewTopics).map(k=>[k,'holds']))});
  withdraw();
  assert.equal(storyLab.scriptOrigin(p,next).current,false);
  assert.equal(storyLab.approved(p,next.id,reviewed.reviews[0].id).id,next.id);
  assert.equal((await send(url)).status,409);
  assert.throws(()=>storyLab.save(p,{...draft,id:uuid()}));
});

test('make screenplay lines playable with six specialists, skip, choose, save and return to the original words',
  {skip:!chrome,timeout:model?340000:50000},async t=>{
  const context=await setup(t,{live:!!model});
  const {origin,key,p,pin,requests,missions,step,json,base,send}=context;
  const {path,scene,desk,brief,revision,withdraw,storyLab}=adaptScript(context);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  const q=css=>page.locator(css);
  const start=origin+base+'/manuscript/screenplays?script='+revision+'#scene-'+scene.key+'.0.'+passage.length;
  await page.goto(start);
  const launch=q('[data-sc-play]');
  await launch.waitFor();
  assert.ok((await launch.getAttribute('href')).endsWith(path));
  await page.goto(origin+await launch.getAttribute('href'));
  assert.equal(await q('[data-reference]').inputValue(),passage);
  assert.equal(await q('[data-lines] [name=path]').inputValue(),path);
  assert.equal(await q('[data-target] option[value=crew]').count(),0);
  await q('[data-crew] > summary').tap();
  assert.equal(await q('[data-crew-brief]').inputValue(),brief);
  assert.ok(await q('[data-crew-brief]').evaluate(field=>field.readOnly));
  assert.ok(await q('[data-crew-develop]').isChecked());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await q('[data-direction]').fill(direction);
  await q('[data-ask-crew]').tap();
  await q('[data-crew-control]:visible').waitFor();
  assert.equal(requests.length,0);
  const [mission]=missions.list(p);
  assert.equal(mission.state,'draft');
  assert.ok(!missions.sceneCrew.deskList(p).some(x=>x.id===mission.id));
  await q('[data-crew-control]').tap();
  await q('[data-crew-control]').filter({hasText:'Pause'}).waitFor();
  for(let i=0;i<12&&!missions.details(p,mission.id).complete;i++)await step();
  await q('[data-crew-preview]').waitFor();
  const endpoint=desk+'/crew?mission='+mission.id;
  const result=await json(endpoint);
  assert.equal(result.path,path);
  assert.equal(result.replies.filter(r=>r.body&&r.route).length,6);
  for(const {packet} of requests){
    assert.equal(packet.passage,brief);
    assert.ok(!JSON.stringify(packet).includes(secret));
    assert.ok(!JSON.stringify(packet).includes(pin.decision));
  }
  await q('[data-crew-skip]').tap();
  const stage=q('[data-viewer=cards]');
  await stage.locator('[data-choice=left]').waitFor();
  await stage.locator('[data-choice=right]').tap();
  await stage.locator('[data-next-beat]').tap();
  assert.ok((await stage.locator('[data-line]').textContent()).trim());
  await q('[data-close]').tap();
  await q('[data-crew-use]').tap();
  await q('[data-crew-undo]').waitFor();
  const id=await q('[data-lines] [name=id]').inputValue();
  await q('[data-lines] button[type=submit]').tap();
  await q('[data-script-origin] a').waitFor();
  assert.equal(page.url(),origin+base+'/story-lab/'+id);
  const take=storyLab.open(p,id);
  assert.equal(take.passage.start,pin.start);
  assert.equal(take.status,'draft');
  await q('[data-script-origin] a').tap();
  await q('[data-sc-games] summary').tap();
  assert.equal(page.url(),start);
  assert.ok((await q('[data-sc-games] a').getAttribute('href')).endsWith(id));
  const saved=desk+'?crew='+mission.id;
  assert.ok((await (await send(saved)).text()).includes('data-from-script'));
  withdraw();
  assert.ok((await json(endpoint)).stale);
  assert.ok((await (await send(saved)).text()).includes('production choice changed'));
  assert.deepEqual(errors,[]);
});

test('a first idea can invite six specialists on a reviewed excerpt without approving a chapter',
  {timeout:300000},async t=>{
  const context=await setup(t,{live:!!model});
  const {store,book,missions,send,json,step,requests,worker}=context;
  const {p,base,desk,endpoint,ask}=rehearsalDesk(context);
  assert.equal((await send(endpoint,ask,'https://unrelated.invalid')).status,403);
  assert.equal((await send(endpoint,context.ask)).status,400);
  assert.equal((await send(context.endpoint,ask)).status,400);
  assert.equal((await send(endpoint,{...ask,receipt:missions.sceneCrew.roster(p).receipt})).status,409);
  for(const bad of [{decision:uuid()},{start:'1'},{body:'wrong'},{format:'portrait'},{brief:' '},{brief:'a'.repeat(1101)},
    {brief:'invalid\u0000text'},{leftValue:'A'},{leftValue:'Now',rightValue:'now'},
    {left:'Wait'},{left:'Wait',right:'ｗａｉｔ'},{...commands,right:'A'.repeat(61)},{...commands,left:'Wait\nhere'}])
    assert.equal((await send(endpoint,{...ask,...bad})).status,400);
  assert.equal((await send(context.endpoint,{...context.ask,...commands})).status,400);
  assert.equal(missions.scope(p),undefined);
  const review=await json(endpoint,ask);
  assert.equal(review.action,'approve');
  assert.equal(review.brief,passage);
  assert.equal(review.pin,undefined);
  assert.equal(review.replies.length,6);
  assert.equal((await json(endpoint,ask)).id,review.id);
  assert.equal((await send(endpoint,{...ask,brief:'Changed.'})).status,409);
  assert.equal((await send(endpoint,{...ask,...commands})).status,409);
  const url=endpoint+'?mission='+review.id;
  assert.equal((await send(url.replace(p,context.other))).status,404);
  assert.equal((await send(context.endpoint.replace(context.p,p)+'?mission='+review.id)).status,404);
  assert.equal((await send(url,{intent:'approve',reviewed:'old'})).status,409);
  assert.equal(await worker.tick(),false);
  assert.equal(requests.length,0);
  const running=await json(url,{intent:'approve',reviewed:review.reviewed});
  const paused=await json(url,{intent:'pause',reviewed:running.reviewed});
  assert.equal(await worker.tick(),false);
  await json(url,{intent:'resume',reviewed:paused.reviewed});
  for(let i=0;i<12&&!missions.details(p,review.id).complete;i++)await step();
  const completed=await json(url),detail=missions.details(p,review.id);
  assert.ok(detail.complete);
  assert.ok(detail.deskScene);
  assert.equal(detail.chapterSource,undefined);
  assert.ok(detail.tasks.every(t=>JSON.parse(t.input).specialistSkill));
  assert.equal(completed.brief,passage);
  assert.ok(completed.replies.every(row=>row.body&&row.route));
  assert.ok(completed.proposal);
  assert.ok(!JSON.stringify(requests).includes(secret));
  assert.ok(!JSON.stringify(requests).includes(p));
  assert.deepEqual([...new Set(requests.map(r=>r.packet.handoffs.length))],[0,1,2,3,4,5]);
  for(const {packet} of requests){
    assert.deepEqual(Object.keys(packet).sort(),['direction','handoffs','passage',...(packet.handoffs.length?['paths']:[])]);
    verifyPaths(packet,completed.proposal.fields);
    assert.equal(packet.passage,passage);
    assert.equal(packet.direction,direction);
  }
  if(model){
    assert.ok(detail.tasks.every(t=>t.model_provider==='OpenBot transport / Ollama'));
    t.diagnostic(JSON.stringify(completed.proposal));
  }
  assert.ok((await (await send(base+'/missions/'+review.id)).text()).includes(desk+'?crew='+review.id));
  assert.equal(store.studioIdea(p).direction,null);
  assert.equal(store.storyLab.list(p).length,0);
  assert.equal(book.list(p).length,0);
  assert.equal(store.catalog().length,0);
});

function verifyPaths(packet,fields,labels){
  assert.ok(!('rehearsal' in packet));
  assert.deepEqual(packet.authorActions,labels);
  if(!packet.handoffs.length)return assert.equal(packet.paths,undefined);
  const ready=labels||packet.handoffs.some(h=>h.from==='gameplay-designer');
  assert.deepEqual(packet.paths,{
    left:{...(ready&&{action:fields.left}),outcome:fields.leftValue},
    right:{...(ready&&{action:fields.right}),outcome:fields.rightValue}
  });
}

test('a creator can keep the written actions and world changes through six assignments and still edit the rehearsal',
  {skip:!chrome,timeout:model?300000:35000},async t=>{
  const context=await setup(t,{live:!!model});
  const {origin,key,missions,requests,step,store}=context,{p,desk}=rehearsalDesk(context);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(6500);
  const q=s=>page.locator(s),field=k=>q('[data-lines] [name='+k+']');
  const opening='Mara sees the last ferry and the school boat.';
  const clue='The tide clock can return only one of them.';
  const posts=[],errors=[];
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.postData());});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+desk);
  await q('[data-fixed-turn] summary').tap();
  const copy=q('[data-prepare-pairs]');
  await q('[data-fixed-actions]').check();
  assert.ok(await copy.isDisabled());
  for(const [k,value] of Object.entries({opening,clue,left:commands.left,right:commands.left,leftLater:secret}))
    await field(k).fill(value);
  assert.ok(await copy.isDisabled());
  await field('right').fill(commands.right);
  assert.ok(await copy.isEnabled());
  await copy.tap();
  assert.equal(await q('[data-command-a]').inputValue(),commands.left);
  assert.equal(await q('[data-keep-a]').inputValue(),'');
  await q('[data-fixed-outcomes]').check();
  assert.ok(await copy.isDisabled());
  await q('[data-edit-outcomes]').tap();
  assert.ok(await field('leftValue').evaluate(el=>el===document.activeElement));
  for(const [k,value] of Object.entries(outcomes))await field(k).fill(value);
  assert.ok(await copy.isEnabled());
  await q('[data-fixed-actions]').uncheck();
  page.once('dialog',d=>d.accept());
  await copy.tap();
  assert.equal(await q('[data-command-a]').inputValue(),'');
  assert.equal(await q('[data-keep-b]').inputValue(),outcomes.rightValue);
  await q('[data-fixed-actions]').check();
  page.once('dialog',d=>d.dismiss());
  await copy.tap();
  assert.equal(await q('[data-command-b]').inputValue(),'');
  page.once('dialog',d=>d.accept());
  await copy.tap();
  assert.equal(await q('[data-crew-brief]').inputValue(),opening+'\n\n'+clue);
  await field('leftValue').fill('This later edit stays here.');
  assert.equal(await q('[data-keep-a]').inputValue(),outcomes.leftValue);
  assert.equal(await q('[data-keep-b]').inputValue(),outcomes.rightValue);
  assert.equal(await q('[data-command-a]').inputValue(),commands.left);
  assert.equal(await q('[data-command-b]').inputValue(),commands.right);
  assert.ok(await page.evaluate(()=>innerWidth>=document.documentElement.scrollWidth));
  assert.deepEqual(posts,[]);
  assert.equal(missions.scope(p),undefined);
  await q('[data-ask-crew]').tap();
  await q('[data-crew-control]:visible').waitFor();
  const [mission]=missions.list(p);
  assert.equal(mission.state,'draft');
  assert.equal(requests.length,0);
  await q('[data-crew-control]').tap();
  await q('[data-crew-control]').filter({hasText:'Pause'}).waitFor();
  for(let i=0;i<12&&!missions.details(p,mission.id).complete;i++)await step();
  const ready=await context.json(desk+'/crew?mission='+mission.id);
  assert.equal(ready.replies.filter(r=>r.body&&r.route).length,6);
  assert.ok(ready.proposal);
  for(const {packet} of requests){
    assert.deepEqual(packet.authorActions,commands);
    assert.deepEqual(packet.authorOutcomes,outcomes);
    assert.equal(packet.passage,opening+'\n\n'+clue);
    assert.ok(!JSON.stringify(packet).includes(secret));
    assert.ok(!JSON.stringify(packet).includes('This later edit stays here.'));
  }
  for(const [k,value] of Object.entries({...commands,...outcomes}))assert.equal(ready.proposal.fields[k],value);
  const {fields}=ready.proposal,stage=q('[data-viewer=cards]');
  const own='The mooring line goes taut. The clock stops.';
  const reaction=path=>q('[data-reaction='+path+']');
  const right=reaction('right'),left=reaction('left');
  await q('[data-version=scene]').tap();
  await right.locator('summary').tap();
  assert.equal(await right.locator('textarea').inputValue(),fields.rightReply);
  await right.locator('textarea').fill(own);
  assert.ok(await page.evaluate(()=>innerWidth>=document.documentElement.scrollWidth));
  await q('[data-version=outcomes]').tap();
  assert.equal(await q('[data-reaction]').count(),0);
  await q('[data-version=scene]').tap();
  await q('[data-crew-skip]').tap();
  await stage.locator('[data-choice=right]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),own);
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),outcomes.rightValue);
  await q('[data-close]').tap();
  await q('[data-crew-use]').tap();
  await q('[data-crew-undo]').waitFor();
  assert.equal(await field('rightReply').inputValue(),own);
  assert.equal(await field('leftReply').inputValue(),fields.leftReply);
  assert.equal(await field('line').inputValue(),fields.line);
  assert.equal(await field('leftLater').inputValue(),secret);
  await q('[data-crew-undo]').tap();
  assert.equal(await field('rightReply').inputValue(),'');
  await right.locator('summary').tap();
  await right.getByRole('button',{name:'Restore crew reaction'}).tap();
  assert.equal(await right.locator('textarea').inputValue(),fields.rightReply);
  await right.getByRole('button',{name:'Use action B'}).tap();
  assert.equal(await right.locator('textarea').inputValue(),'');
  await q('[data-crew-skip]').tap();
  await stage.locator('[data-choice=right]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),commands.right);
  await q('[data-close]').tap();
  await field('rightLater').fill('A bell rings on the school boat.');
  const warnings=[];
  page.once('dialog',dialog=>{warnings.push(dialog.message());return dialog.dismiss()});
  await q('[data-lines] button[type=submit]').tap();
  assert.match(warnings[0],/reaction edits in Full scene/);
  await left.locator('summary').tap();
  await left.locator('textarea').fill(own);
  await q('[data-crew-again]').tap();
  assert.ok((await q('[data-crew-copies]').textContent()).includes(own));
  assert.match(await q('[data-crew-copies]').textContent(),/Repeat action B/);
  assert.ok(!posts.join('').includes(own));
  assert.deepEqual((await context.json(desk+'/crew?mission='+mission.id)).proposal,ready.proposal);
  assert.deepEqual(store.storyLab.list(p),[]);
  assert.deepEqual(errors,[]);
});

test('the desk crew keeps unsent notes out of other briefs and warns before losing them',
  {skip:!chrome,timeout:45000},async t=>{
  const context=await setup(t);
  const {origin,key,missions,requests}=context,{p,desk}=rehearsalDesk(context);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  const q=selector=>page.locator(selector),brief=q('[data-crew-brief]');
  const dirty=()=>page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true})));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  await page.goto(origin+desk);
  await q('[data-try=play]:enabled').waitFor();
  await q('[data-crew] summary').first().click();
  assert.ok(!await dirty());
  await brief.fill('A different scene');
  assert.ok(await dirty());
  await q('[data-direction]').fill('Only for scene one');
  await q('.ms-kept summary').click();
  await q('[data-command-a]').fill(commands.left);
  await q('[data-command-b]').fill(commands.right);
  await q('[data-keep-a]').fill('Blue');
  await q('[data-keep-b]').fill('Gold');
  await q('.ms-kept summary').click();
  await q('[data-reading] summary').click();
  await q('[data-target]').selectOption('crew');
  await q('[data-reference]').evaluate((el,n)=>el.setSelectionRange(0,n),passage.length);
  const dialogs=[];
  page.once('dialog',dialog=>{dialogs.push(dialog.message());return dialog.dismiss()});
  await q('[data-use]').click();
  assert.equal(await brief.inputValue(),'A different scene');
  assert.equal(await q('[data-keep-b]').inputValue(),'Gold');
  page.once('dialog',dialog=>{dialogs.push(dialog.message());return dialog.accept()});
  await q('[data-use]').click();
  assert.equal(dialogs.length,2);
  assert.match(dialogs[0],/direction and outcomes/u);
  assert.equal(await brief.inputValue(),passage);
  for(const key of ['direction','keep-a','keep-b','command-a','command-b'])assert.equal(await q('[data-'+key+']').inputValue(),'');
  assert.ok(await dirty());
  await q('[data-ask-crew]').click();
  await q('[data-crew-control]').waitFor();
  assert.ok(!await dirty());
  const [mission]=missions.list(p);
  assert.ok(!JSON.stringify(missions.details(p,mission.id)).includes('Only for scene one'));
  await q('[data-crew-again]').click();
  assert.ok(!await dirty());
  await q('[data-direction]').fill('This time keep the children in frame.');
  await q('[data-crew-id]').click();
  await q('[data-crew-control]').waitFor();
  assert.ok(await dirty());
  await page.getByRole('button',{name:'Return to my unsent brief'}).click();
  assert.equal(await q('[data-direction]').inputValue(),'This time keep the children in frame.');
  assert.equal(requests.length,0);
});

test('play with my opening uses today’s two lines and timing without sending edits back to the six specialists',
  {skip:!chrome,timeout:model?300000:60000},async t=>{
  const context=await setup(t,{live:!!model});
  const {origin,key,missions,step,requests,book}=context;
  const {p,desk}=rehearsalDesk(context);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(9000);
  const q=s=>page.locator(s),field=k=>q('[data-lines] [name='+k+']'),look=k=>q('[data-look-'+k+']');
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  page.on('request',req=>{if(req.method()==='POST')posts.push(req.postData())});
  const first='The last ferry came home empty.',last='My father’s voice was calling from the hold.';
  const brief=first+'\n\n'+last;
  const edit='The ferry arrived with a note on the deck.',clue='The note was signed in my father’s hand.';
  await page.goto(origin+desk+'#opening');
  assert.ok(await q('[data-cue-prepare]').isHidden());
  await look('first').fill(first);
  await look('last').fill(last);
  await look('delay').fill('127');
  await look('with-cut').check();
  await look('keep').tap();
  await q('.fm-extra summary').filter({hasText:'Title, dialogue'}).tap();
  await field('want').fill(secret);
  await q('[data-cue-brief]').tap();
  const draft=q('[data-crew-brief]'),aim=q('[data-direction]');
  assert.ok(await draft.evaluate(el=>el===document.activeElement));
  assert.equal(await draft.inputValue(),brief);
  assert.match(await aim.inputValue(),/different costs/u);
  const guidance=await aim.inputValue();
  const develop=q('[data-crew-develop]');
  assert.ok(await develop.isChecked());
  await develop.uncheck();
  await q('[data-crew-mode]').selectOption('yolo');
  await aim.fill('Let the player choose at the pier.');
  await q('[data-cue-brief]').tap();
  assert.equal(await aim.inputValue(),'Let the player choose at the pier.');
  assert.ok(!await develop.isChecked());
  assert.equal(await q('[data-crew-mode]').inputValue(),'yolo');
  assert.deepEqual(posts,[]);
  await q('[data-crew-mode]').selectOption('mission');
  await draft.fill('Unsent alternate idea');
  page.once('dialog',d=>d.dismiss());
  await q('[data-cue-brief]').tap();
  assert.equal(await draft.inputValue(),'Unsent alternate idea');
  assert.equal(await aim.inputValue(),'Let the player choose at the pier.');
  page.once('dialog',d=>d.accept());
  await q('[data-cue-brief]').tap();
  assert.equal(await draft.inputValue(),brief);
  assert.equal(await aim.inputValue(),guidance);
  assert.ok(await develop.isChecked());
  assert.deepEqual(posts,[]);
  assert.equal(requests.length,0);
  assert.equal(missions.scope(p),undefined);
  await q('[data-ask-crew]').tap();
  await q('[data-crew-control]:visible').waitFor();
  assert.equal(await q('[data-crew-quote]').textContent(),brief);
  const [mission]=missions.list(p);
  assert.equal(mission.state,'draft');
  assert.equal(requests.length,0);
  await q('[data-crew-control]').tap();
  await q('[data-crew-control]').filter({hasText:'Pause'}).waitFor();
  for(let i=0;i<12&&!missions.details(p,mission.id).complete;i++)await step();
  await q('[data-crew-preview]').waitFor();
  const result=await context.json(desk+'/crew?mission='+mission.id),proposed=result.proposal.fields;
  assert.equal(result.approach,'develop');
  assert.ok(await q('[data-crew-approach]').isVisible());
  assert.match(requests[0].system,/Invent two incompatible actions/u);
  assert.doesNotMatch(requests[0].system,/Do not invent results/u);
  if(model)t.diagnostic(JSON.stringify(proposed));
  assert.equal(result.replies.filter(r=>r.body&&r.route).length,6);
  assert.deepEqual([...new Set(requests.map(r=>r.packet.handoffs.length))],[0,1,2,3,4,5]);
  for(const {packet} of requests){
    assert.equal(packet.passage,brief);
    assert.equal(packet.direction,guidance);
    assert.ok(!Object.hasOwn(packet,'openingCut'));
  }
  assert.equal(posts.length,2);
  const mix=q('[data-crew-play]'),cut=field('openingCut'),stage=q('[data-viewer=cards]');
  assert.ok(await mix.isHidden());
  await field('opening').fill(edit);
  await field('clue').fill(clue);
  await q('[data-cue-brief]').tap();
  assert.equal(await q('[data-crew-quote]').textContent(),brief);
  await q('[data-version=scene]').tap();
  assert.match(await q('[data-crew-mix-note]').textContent(),/frame 127/u);
  assert.ok(await q('[data-crew-literal]').isChecked());
  await q('[data-cut] summary').tap();
  await cut.fill('361');
  assert.ok(await mix.isDisabled());
  await q('[data-cut-reset]').tap();
  assert.ok(await mix.isEnabled());
  assert.match(await q('[data-crew-mix-note]').textContent(),/automatic/u);
  await cut.fill('127');
  await field('clue').fill(' ');
  assert.ok(await mix.isHidden());
  await field('clue').fill(clue);
  for(const width of [1280,320]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await mix.tap();
  const line=stage.locator('[data-line]');
  await stage.locator('[data-skip]').waitFor();
  assert.equal(await line.textContent(),edit);
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-frame]').textContent(),'F127');
  assert.equal(await line.textContent(),proposed.line);
  assert.equal(await stage.locator('[data-clue]').textContent(),clue);
  await stage.locator('[data-skip]').tap();
  assert.equal(await stage.locator('[data-clue]').textContent(),clue);
  await stage.locator('[data-choice=right]').tap();
  await stage.locator('[data-next-beat]').tap();
  const literal=await q('[data-crew-literal]').isChecked();
  assert.equal(await line.textContent(),literal?proposed.rightValue:proposed.rightLater);
  await q('[data-close]').tap();
  await q('[data-crew-literal]').uncheck();
  await mix.tap();
  await stage.locator('[data-skip]').tap();
  await stage.locator('[data-choice=left]').tap();
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await line.textContent(),proposed.leftLater);
  await q('[data-close]').tap();
  assert.equal(await field('left').inputValue(),'');
  await q('[data-crew-preview]').tap();
  await stage.locator('[data-line]').waitFor();
  assert.equal(await line.textContent(),proposed.opening);
  await q('[data-close]').tap();
  await q('[data-crew-use]').tap();
  await q('[data-crew-undo]').waitFor();
  assert.equal(await field('left').inputValue(),proposed.left);
  assert.equal(await field('opening').inputValue(),edit);
  assert.equal(await field('clue').inputValue(),clue);
  assert.equal(await cut.inputValue(),'127');
  assert.equal(await field('want').inputValue(),secret);
  await q('[data-crew-again]').tap();
  assert.ok(await develop.isChecked());
  assert.equal(await draft.inputValue(),brief);
  assert.equal(posts.length,2);
  for(const word of [secret,edit,clue,'Unsent alternate idea'])
    assert.ok(!JSON.stringify([requests,posts.map(body=>Object.fromEntries(new URLSearchParams(body)))]).includes(word));
  assert.equal(missions.list(p).length,1);
  assert.equal(book.list(p).length,0);
  assert.deepEqual(errors,[]);
});

test('the desk crew can rehearse either version before filling, keep author edits and return to the exact brief',
  {skip:!chrome,timeout:model?300000:60000},async t=>{
  const context=await setup(t,{live:!!model});
  const {store,origin,key,missions,requests,step,book}=context;
  const {p,desk}=rehearsalDesk(context);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(9000);
  const q=selector=>page.locator(selector),field=k=>q('[data-lines] [name='+k+']');
  const err=[],posts=[];
  page.on('pageerror',error=>err.push(error.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.postData())});
  await page.goto(origin+desk);
  await q('[data-try=play]:enabled').waitFor();
  await field('opening').fill('A line I wrote at home.');
  await q('[data-reading] summary').tap();
  await q('[data-target]').selectOption('crew');
  await q('[data-reference]').evaluate((el,n)=>el.setSelectionRange(0,n),passage.length);
  await q('[data-use]').tap();
  assert.equal(await q('[data-crew-brief]').inputValue(),passage);
  assert.equal(await field('opening').inputValue(),'A line I wrote at home.');
  assert.deepEqual(posts,[]);
  await q('[data-direction]').fill(direction);
  await q('.ms-kept summary').tap();
  await q('[data-keep-a]').fill(outcomes.leftValue);
  await q('[data-keep-b]').fill(outcomes.rightValue);
  await q('[data-ask-crew]').tap();
  await q('[data-crew-control]:visible').waitFor();
  assert.equal(await q('[data-crew-quote]').textContent(),passage);
  assert.equal(requests.length,0);
  const [mission]=missions.list(p);
  assert.equal(mission.state,'draft');
  await q('[data-crew-control]').tap();
  await q('[data-crew-control]').filter({hasText:'Pause'}).waitFor();
  for(let i=0;i<12;i++)await step();
  await q('[data-crew-preview]').waitFor();
  assert.equal(await q('[data-crew-turns] details').count(),6);
  assert.equal(await q('[data-version=outcomes]').getAttribute('aria-pressed'),'true');
  assert.ok(await q('[data-crew-writing]').isHidden());
  assert.equal(await q('[data-crew-literal]').isVisible(),false);
  const count=requests.length;
  if(model)assert.ok(count>=6&&count<=12);
  else assert.equal(count,6);
  const {fields:values}=(await context.json(desk+'/crew?mission='+mission.id)).proposal;
  if(model)t.diagnostic(JSON.stringify(values));
  for(const request of requests){
    assert.deepEqual(request.packet.authorOutcomes,outcomes);
    verifyPaths(request.packet,values);
    assert.ok(!JSON.stringify(request).includes(secret));
    assert.ok(!JSON.stringify(request).includes('wrote at home'));
  }
  for(const width of [1280,375,320]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const stage=q('[data-viewer=cards]');
  await q('[data-crew-skip]').tap();
  await stage.locator('[data-choice=left]').waitFor();
  assert.equal(await stage.locator('[data-line]').textContent(),outcomes.leftValue);
  assert.equal(await stage.locator('[data-clue]').textContent(),outcomes.rightValue);
  await stage.locator('[data-choice=left]').tap();
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),outcomes.leftValue);
  await q('[data-close]').tap();
  await q('[data-version=scene]').tap();
  assert.ok(await q('[data-crew-writing]').isVisible());
  assert.equal(await q('[data-crew-line]').textContent(),values.line);
  const exact=q('[data-crew-literal]');
  assert.ok(await exact.isChecked());
  await q('[data-crew-skip]').tap();
  await stage.locator('[data-choice=right]').tap();
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),outcomes.rightValue);
  await q('[data-close]').tap();
  await q('[data-crew-use]').tap();
  await q('[data-crew-undo]').waitFor();
  assert.equal(await field('leftLater').inputValue(),outcomes.leftValue);
  assert.equal(await field('rightLater').inputValue(),outcomes.rightValue);
  assert.equal(await field('line').inputValue(),values.line);
  await q('[data-crew-undo]').tap();
  await exact.uncheck();
  await q('[data-crew-preview]').tap();
  await stage.locator('[data-next-beat]').waitFor();
  assert.match(await q('[data-screen] h2').first().innerText(),/Crew proposal/);
  for(let i=0;i<3;i++)await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),values[values.film+'Later']);
  await q('[data-close]').tap();
  assert.equal(await field('clue').inputValue(),'');
  assert.equal(store.storyLab.list(p).length,0);
  await q('[data-crew-use]').tap();
  await q('[data-crew-undo]').waitFor();
  assert.equal(await field('clue').inputValue(),values.clue);
  assert.equal(await field('reminder').inputValue(),values.reminder);
  assert.equal(await field('opening').inputValue(),'A line I wrote at home.');
  assert.ok(await q('[name=film][value=left]').isChecked());
  await q('[data-crew-undo]').tap();
  assert.equal(await field('clue').inputValue(),'');
  assert.equal(await field('opening').inputValue(),'A line I wrote at home.');
  await q('[data-crew-switch]').tap();
  await q('[data-version=outcomes]').tap();
  await q('[data-crew-use]').tap();
  await q('[data-crew-undo]').waitFor();
  assert.equal(await field('leftLater').inputValue(),outcomes.leftValue);
  await field('clue').fill('Look closely at both boats.');
  assert.ok(await q('[data-crew-undo]').isHidden());
  assert.equal(await field('rightLater').inputValue(),outcomes.rightValue);
  await q('[data-lines] button[type=submit]').tap();
  await page.waitForURL(u=>u.pathname!==desk);
  const scene=store.storyLab.open(p,page.url().split('/').at(-1));
  assert.equal(scene.status,'draft');
  assert.equal(scene.passage,null);
  assert.equal(scene.scene.leftValue,outcomes.leftValue);
  assert.equal(scene.scene.clue,'Look closely at both boats.');
  assert.ok(!JSON.stringify(scene).includes(secret));
  assert.ok(!posts.some(s=>s.includes('NEVER+SENT')));
  const saved=new URLSearchParams(posts.at(-1));
  assert.ok(!saved.has('brief')&&!saved.has('direction'));
  assert.equal(book.list(p).length,0);
  await page.goto(origin+desk+'?crew='+mission.id+'#scene-crew');
  await q('[data-crew-preview]').waitFor();
  assert.equal(await q('[data-crew-quote]').textContent(),passage);
  assert.equal(await field('opening').inputValue(),'');
  assert.equal(requests.length,count);
  assert.deepEqual(err,[]);
});

test('the desk crew keeps the author’s actions through Skip and lets the designer offer alternate buttons',
  {skip:!chrome,timeout:model?300000:60000},async t=>{
  const context=await setup(t,{live:!!model});
  const {store,origin,key,missions,requests,step,json}=context;
  const {p,desk,endpoint}=rehearsalDesk(context);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(8000);
  const q=selector=>page.locator(selector),stage=q('[data-viewer=cards]');
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  await page.goto(origin+desk);
  await q('[data-try=play]:enabled').waitFor();
  await q('[data-crew] summary').first().tap();
  await q('[data-crew-brief]').fill(passage);
  await q('.ms-kept summary').tap();
  await q('[data-command-a]').fill(commands.left);
  await q('[data-ask-crew]').tap();
  assert.equal(await q('[data-command-b]').evaluate(el=>el===document.activeElement),true);
  assert.equal(missions.list(p).length,0);
  await q('[data-command-b]').fill(commands.right);
  await q('[data-ask-crew]').tap();
  await q('[data-crew-control]:visible').waitFor();
  const [mission]=missions.list(p);
  assert.equal(await q('[data-crew-kept]').textContent(),'Your action A · '+commands.left+'\nYour action B · '+commands.right);
  assert.equal(requests.length,0);
  await q('[data-crew-control]').tap();
  await q('[data-crew-control]').filter({hasText:'Pause'}).waitFor();
  for(let i=0;i<12;i++)await step();
  await q('[data-crew-preview]').waitFor();
  const {proposal,commands:saved}=await json(endpoint+'?mission='+mission.id);
  assert.deepEqual(saved,commands);
  const {fields,alternatives}=proposal;
  if(model)t.diagnostic(JSON.stringify(proposal));
  else assert.deepEqual(alternatives,{left:values.left,right:values.right});
  for(const request of requests){
    assert.equal(request.packet.authorOutcomes,undefined);
    verifyPaths(request.packet,fields,commands);
  }
  const play=async pair=>{
    await q('[data-crew-skip]').tap();
    await stage.locator('[data-choice=right]').waitFor();
    for(const k of ['left','right'])assert.equal(await stage.locator('[data-choice='+k+']').textContent(),pair[k]);
    await q('[data-close]').tap();
  };
  await play(commands);
  await q('[data-version=scene]').tap();
  assert.ok(!await q('[data-crew-literal]').isChecked());
  await play(commands);
  if(alternatives.left!==commands.left||alternatives.right!==commands.right){
    const action=alternatives.right!==commands.right?'right':'left';
    const edit=q('[data-reaction='+action+']');
    await edit.locator('summary').tap();
    await edit.getByRole('button',{name:/Use action/}).tap();
    await q('[data-crew-alternatives]').check();
    await play(alternatives);
    await q('[data-crew-skip]').tap();
    await stage.locator('[data-choice='+action+']').tap();
    assert.equal(await stage.locator('[data-line]').textContent(),alternatives[action]);
    await q('[data-close]').tap();
    await q('[data-version=outcomes]').tap();
    await play(commands);
  }
  await q('[data-crew-use]').tap();
  await q('[data-crew-undo]').waitFor();
  for(const k of ['left','right'])assert.equal(await q('[name='+k+']').inputValue(),commands[k]);
  await q('[data-crew-again]').tap();
  assert.equal(await q('[data-command-b]').inputValue(),commands.right);
  assert.equal(await q('[data-keep-b]').inputValue(),'');
  assert.equal(store.storyLab.list(p).length,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});

test('creator order stays authoritative even when both the prose and the designer use the other order',async t=>{
  const context=await setup(t);
  const {endpoint,ask}=rehearsalDesk(context);
  const labels={left:values.right,right:values.left};
  const reversed={leftValue:outcomes.rightValue,rightValue:outcomes.leftValue};
  const review=await context.json(endpoint,{...ask,...labels,...reversed,mode:'yolo'});
  for(let i=0;i<12;i++)await context.step();
  const {proposal:{fields,alternatives,warnings},replies}=await context.json(endpoint+'?mission='+review.id);
  assert.equal(alternatives,undefined);
  assert.match(warnings.join(' '),/button.*other path/u);
  assert.ok(replies[3].body.includes(values.left));
  for(const key of ['left','right']){
    assert.equal(fields[key],labels[key]);
    assert.equal(fields[key+'Value'],reversed[key+'Value']);
  }
  assert.equal(context.requests.length,6);
  for(const {packet} of context.requests)verifyPaths(packet,fields,labels);
});

test('the desk can rewrite a proposed choice locally, compare it with the crew and take the edit offline',
  {skip:!chrome,timeout:model?300000:60000},async t=>{
  const context=await setup(t,{live:!!model});
  const {store,origin,key,missions,requests,step,json}=context;
  const {p,desk,endpoint,ask}=rehearsalDesk(context);
  const task=await json(endpoint,ask),url=endpoint+'?mission='+task.id;
  await json(url,{intent:'approve',reviewed:task.reviewed});
  for(let i=0;i<12&&!missions.details(p,task.id).complete;i++)await step();
  const original=await json(url),count=requests.length;
  assert.ok(original.proposal);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(8500);
  const q=selector=>page.locator(selector),edit=field=>q('[data-rewrite='+field+']'),deskLine=field=>q('[name='+field+']');
  const dirty=()=>page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true})));
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.url())});
  await page.goto(origin+desk+'?crew='+task.id+'#scene-crew');
  const mine=q('[data-version=mine]');
  await mine.tap();
  assert.equal(await edit('rightValue').inputValue(),original.proposal.fields.rightValue);
  assert.ok(!await dirty());
  const privateEdit='The pier light blinks twice. Both boats answer.';
  const copy={opening:privateEdit,left:'Hold the clock still',leftValue:'Both boats wait in the channel.',
    right:'Let the clock run',rightValue:'The children go home. Dad misses the tide.'};
  for(const [key,text] of Object.entries(copy))await edit(key).fill(text);
  await edit('left').press('Enter');
  assert.ok(await edit('leftValue').evaluate(field=>document.activeElement===field));
  assert.equal(await q('[data-monitor]').textContent(),copy.leftValue);
  assert.equal(await q('[data-title]').textContent(),'My version');
  assert.ok(await dirty());
  await edit('rightValue').fill(copy.leftValue.toUpperCase());
  for(const tag of ['preview','skip','use'])assert.ok(await q('[data-crew-'+tag+']').isDisabled());
  assert.match(await q('[data-crew-edit-note]').textContent(),/state/u);
  await edit('right').fill('');
  assert.ok(await q('[data-crew-file]').isEnabled());
  const [partial]=await Promise.all([page.waitForEvent('download'),q('[data-crew-file]').tap()]);
  const incomplete=readDraft(await readFile(await partial.path(),'utf8'));
  assert.equal(incomplete.right,'');
  assert.equal(incomplete.opening,privateEdit);
  assert.equal(incomplete.rightValue,copy.leftValue.toUpperCase());
  await edit('right').fill(copy.right);
  await edit('rightValue').fill(copy.rightValue);
  await q('[data-version=scene]').tap();
  assert.notEqual(await q('[data-title]').textContent(),'My version');
  assert.equal(await q('[data-crew-opening]').textContent(),original.proposal.fields.opening);
  await q('[data-version=outcomes]').tap();
  assert.ok(!(await q('[data-crew-paths]').textContent()).includes(copy.rightValue));
  await mine.tap();
  assert.equal(await edit('opening').inputValue(),privateEdit);
  for(const width of [320,390,1180]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.setViewportSize({width:375,height:812});
  await q('[data-crew-preview]').tap();
  const stage=q('[data-viewer=cards]');
  await stage.locator('[data-next-beat]').waitFor();
  assert.match(await q('[data-screen] h2').innerText(),/^My version/u);
  assert.equal(await stage.locator('[data-line]').textContent(),privateEdit);
  for(let i=0;i<3;i++)await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),copy[original.proposal.fields.film+'Value']);
  await q('[data-close]').tap();
  await deskLine('setting').selectOption('tide');
  const world=q('[data-viewer=tide]');
  for(const path of ['left','right']){
    await q('[data-crew-skip]').tap();
    const choice=world.locator('[data-choice='+path+']');
    await choice.waitFor();
    assert.equal(await world.locator('[data-line]').textContent(),copy.leftValue);
    assert.equal(await world.locator('[data-clue]').textContent(),copy.rightValue);
    assert.equal(await choice.textContent(),copy[path]);
    await choice.tap();
    await world.locator('[data-next-beat]').tap();
    assert.equal(await world.locator('[data-line]').textContent(),copy[path+'Value']);
    await q('[data-close]').tap();
  }
  assert.equal(await deskLine('opening').inputValue(),'');
  await q('details.fm-extra > summary').filter({hasText:'Title, dialogue and character'}).tap();
  await deskLine('actor').fill('My private casting direction');
  await deskLine('opening').fill('My first line.');
  const [file]=await Promise.all([page.waitForEvent('download'),q('[data-crew-file]').tap()]);
  assert.equal(file.suggestedFilename(),'gamebrain-my-version.json');
  const raw=await readFile(await file.path(),'utf8'),draft=readDraft(raw);
  assert.equal(draft.actor,'');
  assert.equal(draft.want,'');
  assert.equal(draft.setting,'tide');
  assert.equal(draft.opening,privateEdit);
  assert.equal(draft.leftLater,copy.leftValue);
  assert.equal(draft.rightLater,copy.rightValue);
  for(const hidden of [task.id,p,secret,ask.direction,ask.brief,'My private casting direction'])assert.ok(!raw.includes(hidden));
  await q('[data-crew-use]').tap();
  await q('[data-crew-undo]').waitFor();
  assert.equal(await deskLine('opening').inputValue(),'My first line.');
  assert.equal(await deskLine('rightLater').inputValue(),copy.rightValue);
  await q('[data-crew-undo]').tap();
  assert.equal(await deskLine('rightLater').inputValue(),'');
  assert.equal(await deskLine('actor').inputValue(),'My private casting direction');
  await q('[data-crew-again]').tap();
  assert.equal(await q('[data-crew-brief]').inputValue(),ask.brief);
  for(const tag of ['command-a','command-b','keep-a','keep-b'])assert.equal(await q('[data-'+tag+']').inputValue(),'');
  await q('[data-crew-id]').first().tap();
  await mine.tap();
  assert.equal(await edit('rightValue').inputValue(),copy.rightValue);
  page.once('dialog',dialog=>dialog.dismiss());
  await q('[data-crew-reset]').tap();
  assert.equal(await edit('opening').inputValue(),privateEdit);
  page.once('dialog',dialog=>dialog.accept());
  await q('[data-crew-reset]').tap();
  assert.equal(await edit('opening').inputValue(),original.proposal.fields.opening);
  assert.equal(await deskLine('opening').inputValue(),'My first line.');
  assert.deepEqual((await json(url)).proposal,original.proposal);
  await edit('opening').fill(privateEdit);
  await edit('leftValue').fill(copy.leftValue);
  const scope=missions.scope(p);
  missions.saveScope(p,{workspace:context.root,mode:'mission',actions:['plan'],agentIds:scope.agents});
  await q('[data-crew-skip]').tap();
  const saved=q('[data-crew-copies] details');
  await saved.locator('summary').waitFor();
  assert.ok((await json(url)).stale);
  for(const tag of ['preview','use','skip','check-mode'])assert.ok(await q('[data-crew-'+tag+']').isHidden());
  assert.ok(await q('[data-screen]').isHidden());
  assert.ok((await saved.innerText()).includes(privateEdit));
  await saved.locator('summary').tap();
  const [recovered]=await Promise.all([page.waitForEvent('download'),saved.locator('button').tap()]);
  const prior=readDraft(await readFile(await recovered.path(),'utf8'));
  assert.equal(prior.opening,privateEdit);
  assert.equal(prior.leftValue,copy.leftValue);
  assert.equal(prior.actor,'');
  assert.equal(missions.list(p).length,1);
  assert.equal(store.storyLab.list(p).length,0);
  assert.equal(requests.length,count);
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
});

test('developing a new choice is explicit, bound to the mission and compatible with fixed actions and costs',async t=>{
  const context=await setup(t);
  const {p,endpoint,ask}=rehearsalDesk(context);
  const {json,send,missions,step,requests,root,source,stop}=context;
  for(const approach of ['','auto','rehearse','Develop'])
    assert.equal((await send(endpoint,{...ask,approach})).status,400);
  assert.equal((await send(context.endpoint,{...context.ask,approach:'develop'})).status,400);
  const request={...ask,approach:'develop',...commands,...outcomes,mode:'yolo'};
  assert.equal((await send(endpoint,{...request,after:uuid()})).status,400);
  assert.equal(missions.scope(p),undefined);
  const draft=await json(endpoint,request);
  assert.equal(draft.approach,'develop');
  assert.equal((await json(endpoint,request)).id,draft.id);
  assert.equal((await send(endpoint,{...ask,...commands,...outcomes,mode:'yolo'})).status,409);
  assert.equal(missions.list(p).length,1);
  assert.match(missions.details(p,draft.id).goal,/Develop a new choice/u);
  for(let i=0;i<12;i++)await step();
  const before=await json(endpoint+'?mission='+draft.id);
  assert.equal(before.proposal.fields.left,commands.left);
  assert.equal(before.proposal.fields.right,commands.right);
  assert.equal(before.proposal.fields.leftValue,outcomes.leftValue);
  assert.equal(before.proposal.fields.rightValue,outcomes.rightValue);
  assert.equal(requests.length,6);
  assert.match(requests[0].system,/Respect the two outcomes exactly/u);
  assert.match(requests[4].system,/each path in isolation/u);
  for(const {packet} of requests){
    assert.deepEqual(packet.authorActions,commands);
    assert.deepEqual(packet.authorOutcomes,outcomes);
    verifyPaths(packet,before.proposal.fields,commands);
  }
  await stop();
  const archive=join(root,'backup'),next=join(root,'moved');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,next);
  const recovered=openStudio(join(next,'studio.sqlite'));
  try{
    const {missions}=recovered;
    const review=missions.sceneCrew.status(p,missions.details(p,draft.id),null);
    assert.equal(review.approach,'develop');
    assert.deepEqual(review.proposal,before.proposal);
    assert.equal(review.action,null);
    assert.equal(requests.length,6);
    assert.equal(recovered.manuscript.list(p).length,0);
    assert.equal(recovered.storyLab.list(p).length,0);
  }finally{recovered.close()}
});

test('the desk crew returns after a stopped restore with no chapter, take or additional dispatch',async t=>{
  const context=await setup(t);
  const {p,endpoint,ask}=rehearsalDesk(context);
  const {json,step,stop,requests,root,source}=context;
  const draft=await json(endpoint,{...ask,...outcomes,...commands,mode:'yolo'});
  assert.equal((await context.send(endpoint,{...ask,...outcomes,...commands,mode:'yolo',right:'Wait here'})).status,409);
  for(let i=0;i<12;i++)await step();
  const before=await json(endpoint+'?mission='+draft.id);
  assert.ok(before.proposal);
  for(const {packet} of requests){
    assert.deepEqual(packet.authorOutcomes,outcomes);
    verifyPaths(packet,before.proposal.fields,commands);
  }
  await stop();
  const archive=join(root,'backup'),next=join(root,'different location');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,next);
  const recovered=openStudio(join(next,'studio.sqlite'));
  try{
    const {missions}=recovered;
    const [item]=missions.sceneCrew.deskList(p);
    assert.equal(item.id,draft.id);
    const detail=missions.details(p,item.id);
    const review=missions.sceneCrew.status(p,detail,null);
    assert.equal(review.brief,passage);
    assert.equal(review.action,null);
    assert.deepEqual(review.kept,outcomes);
    assert.deepEqual(review.commands,commands);
    assert.deepEqual(review.proposal,before.proposal);
    assert.deepEqual(review.replies.map(r=>r.body),before.replies.map(r=>r.body));
    assert.equal(requests.length,6);
    assert.equal(recovered.manuscript.list(p).length,0);
    assert.equal(recovered.storyLab.list(p).length,0);
  }finally{recovered.close()}
});

test('a changed scope stops a rehearsal handoff and no desk can use a chapter receipt',async t=>{
  const context=await setup(t);
  const {missions,send,json,step,requests,root,worker}=context;
  const other=await json(context.endpoint,context.ask);
  assert.equal((await send(context.base+'/story-lab/moment/crew?mission='+other.id)).status,404);
  const {p,endpoint,ask}=rehearsalDesk(context);
  const result=await json(endpoint,{...ask,mode:'yolo'});
  await step();
  await step();
  assert.equal(requests.length,1);
  const scope=missions.scope(p);
  missions.saveScope(p,{workspace:root,mode:'mission',actions:['plan'],agentIds:scope.agents});
  await worker.tick();
  await worker.tick();
  assert.equal(requests.length,1);
  const old=await json(endpoint+'?mission='+result.id);
  assert.ok(old.stale);
  assert.equal(old.proposal,undefined);
  assert.equal(old.action,undefined);
});

test('a production note in audience copy gets an editing suggestion without rewriting or blocking the story',()=>{
  const note='Father or schoolchildren—both outcomes are fixed.';
  const draft={...borrowedHour,reminder:note,clue:'Show the player what happens if they turn the key.'};
  const {warnings,blocks,paths}=storyChecks(draft);
  assert.deepEqual(blocks,[]);
  assert.equal(paths.length,5);
  assert.ok(warnings.some(w=>/after Skip/iu.test(w)&&/production note/iu.test(w)));
  assert.ok(warnings.some(w=>/clue/iu.test(w)&&/production note/iu.test(w)));
  assert.equal(publicScene(draft).reminder,note);
  assert.ok(!JSON.stringify(publicScene(draft)).includes('production note'));
  const clean={...borrowedHour,prose:note,leftValue:note,voice:note,
    clue:'The signal was fixed yesterday.',reminder:'The player at the piano has my key.'};
  assert.deepEqual(storyChecks(clean).warnings,storyChecks(borrowedHour).warnings);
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
  const dialogue=requests.find(({packet})=>packet.handoffs.length===2).system;
  assert.doesNotMatch(dialogue,/author fixed|someone who skip/iu);
  assert.match(dialogue,/first.person/iu);
  assert.doesNotMatch(done.proposal.warnings.join(' '),/production note/iu);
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
  assert.equal(await el('[data-crew-line]').innerText(),values.line);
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
  await el('[name=reminder]').fill('Both outcomes are fixed.');
  await btn('Preview my scene').click();
  await btn('Play the scene').click();
  await btn('Skip opening').click();
  assert.match(await dialog.locator('[data-lesson]').innerText(),/production note/iu);
  assert.equal(await dialog.locator('[data-line]').innerText(),'Both outcomes are fixed.');
  await btn('Edit this cue').click();
  assert.ok(await el('[name=reminder]').evaluate(node=>document.activeElement===node));
  await el('[name=reminder]').fill(values.reminder);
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
  assert.equal(await el('[data-crew-destinations]').innerText(),'Models · Local default now · Ollama · crew');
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

function beginAfter(ctx,arm='left'){
  const desk=rehearsalDesk(ctx);
  const {p}=desk,lab=ctx.store.storyLab;
  const first=lab.save(p,{id:uuid(),parent:null,fact:null,scene:borrowedHour},tideMarks);
  function agree(take){
    const id=uuid(),prior=lab.open(p,take.id).reviews[0]?.id??null;
    lab.review(p,take.id,{id,prior,decision:'approve',note:'Private decision · '+secret,
      answers:Object.fromEntries(Object.keys(reviewTopics).map(k=>[k,'holds']))});
    return id;
  }
  const review=agree(first),after=afterChoice(first.id,review,arm);
  const brief=nextBrief(choiceOrigin(lab.open,p,after),true);
  const ask={...desk.ask,after,brief,direction:'Show a consequence in the opening. Give the character a different dilemma.'};
  return {...desk,lab,first,agree,after,review,ask,path:desk.desk+'?after='+after};
}

test('one decision starts a new rehearsal, sending only the checked brief, with six specialist assignments',
  {timeout:420000},async t=>{
  const ctx=await setup(t,{live:!!model,reading:{...values,...register}});
  const {missions,requests,json,step,send}=ctx;
  const {p,after,ask,path,first,endpoint,desk,review}=beginAfter(ctx);
  const html=await (await send(path)).text();
  assert.ok(html.includes(ask.brief.split('\n')[0]));
  assert.ok(ask.brief.includes(borrowedHour.actor));
  assert.ok(!html.includes(borrowedHour.rightLater));
  assert.ok(!html.includes(secret));
  assert.equal(missions.scope(p),undefined);
  const draft=await json(endpoint,ask);
  assert.equal(draft.action,'approve');
  assert.equal(draft.brief,ask.brief);
  assert.equal(requests.length,0);
  assert.equal((await json(endpoint,ask)).id,draft.id);
  assert.equal((await send(endpoint,{...ask,after:afterChoice(first.id,review,'right')})).status,409);
  assert.deepEqual(missions.sceneCrew.deskList(p),[]);
  assert.equal(missions.sceneCrew.deskList(p,after)[0].id,draft.id);
  assert.equal(missions.sceneCrew.deskOrigin(p,draft.id),after);
  const url=endpoint+'?mission='+draft.id;
  await json(url,{intent:'approve',reviewed:draft.reviewed});
  for(let i=0;i<12&&!missions.details(p,draft.id).complete;i++)await step();
  const complete=await json(url);
  assert.ok(complete.proposal,JSON.stringify(complete.replies?.map(x=>x.state)));
  assert.deepEqual([...new Set(requests.map(row=>row.packet.handoffs.length))],[0,1,2,3,4,5]);
  for(const item of requests){
    assert.equal(item.packet.passage,ask.brief);
    for(const marker of [secret,first.id,review,p,after,borrowedHour.secret,borrowedHour.prose,borrowedHour.rightLater])
      assert.equal(JSON.stringify(item.packet).includes(marker),false,marker);
  }
  assert.ok((await (await send(desk+'?crew='+draft.id)).text()).includes(after));
  assert.equal(ctx.store.storyLab.list(p).length,1);
  if(model)t.diagnostic(JSON.stringify(complete.proposal.fields));
});

test('a newer decision blocks the next handoff and leaves other story work alone',async t=>{
  const ctx=await setup(t);
  const {send,json,step,requests,worker,missions}=ctx;
  const {p,path,ask,first,agree,endpoint,desk}=beginAfter(ctx);
  const queued=await json(endpoint,{...ask,mode:'yolo'});
  const url=endpoint+'?mission='+queued.id;
  await step();
  assert.ok(requests.length>0);
  const count=requests.length;
  agree(first);
  assert.equal((await send(path)).status,409);
  assert.equal((await json(url)).stale,true);
  assert.equal((await send(endpoint,{...ask,mode:'yolo',requestId:uuid(),scopeId:missions.scope(p).id})).status,409);
  const archived=await (await send(desk+'?crew='+queued.id)).text();
  assert.ok(archived.includes('An earlier approval changed'));
  assert.ok(!archived.includes('data-ask-crew'));
  assert.ok(archived.includes('/missions/'+queued.id));
  for(let i=0;i<3&&await worker.tick();i++)await ctx.runner.stop();
  assert.equal(requests.length,count);
  assert.equal(ctx.store.storyLab.list(p).length,1);
});

const followLines=Object.fromEntries(momentFields.map(k=>[k,k==='setting'?'cards':register[k]]));

test('one approved path survives revision and a cold restore without becoming a new approval',async t=>{
  const ctx=await setup(t);
  const {stop,root,source,other,json,send}=ctx;
  const {p,first,after,lab,desk,review,agree}=beginAfter(ctx);
  const id=uuid(),data={id,...followLines,after};
  const target=await json(desk,data);
  assert.equal(target.location,desk.replace('/moment','/')+id);
  assert.deepEqual(await json(desk,data),target);
  assert.equal((await send(desk,{...data,after:afterChoice(first.id,review,'right')})).status,409);
  assert.equal((await send(desk,{...data,after:after+'.unexpected',id:uuid()})).status,400);
  assert.equal((await send(desk.replace(p,other),{...data,id:uuid()})).status,404);
  const draft=lab.open(p,id);
  assert.equal(draft.status,'draft');
  assert.throws(()=>lab.save(p,{id:uuid(),scene:draft.scene,fact:null,parent:id,after}));
  const edit=lab.save(p,{id:uuid(),scene:{...draft.scene,title:'The register at dawn'},fact:null,parent:id});
  assert.equal(lab.continuedFrom(p,edit).after,after);
  const own=agree(edit);
  const url=desk.replace('/moment','/')+edit.id;
  assert.ok((await (await send(url)).text()).includes('data-preview-pair'));
  agree(first);
  assert.equal((await send(desk,{...data,id:uuid()})).status,409);
  const html=await (await send(url)).text();
  assert.ok(html.includes('The earlier approval changed.'));
  assert.ok(!html.includes('data-preview-pair'));
  assert.equal(lab.open(p,edit.id).status,'approved');
  await stop();
  const archive=join(root,'archive'),next=join(root,'restored');
  await backupStudio(source,archive);
  await restoreStudioBackup(archive,next);
  const file=join(next,'studio.sqlite');
  const cold=openStudio(file);
  try{
    const take=cold.storyLab.open(p,edit.id);
    assert.equal(take.scene.title,'The register at dawn');
    assert.equal(take.reviews[0].id,own);
    const previous=cold.storyLab.continuedFrom(p,take);
    assert.equal(previous.after,after);
    assert.equal(previous.current,false);
    assert.equal(previous.later,borrowedHour.leftLater);
    assert.equal(cold.storyLab.continuedFrom(p,cold.storyLab.open(p,first.id)),null);
  }finally{cold.close()}
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{db.close()}
});

test('an existing schema 164 project keeps its exact approvals when it gains continuation support',async t=>{
  const ctx=await setup(t);
  const {stop,source}=ctx;
  const {p,first,review,after}=beginAfter(ctx,'right');
  await stop();
  const file=join(source,'studio.sqlite');
  const db=new DatabaseSync(file);
  try{
    assert.equal(db.prepare('SELECT count(*) AS n FROM beat_continuation').get().n,0);
    db.exec('DROP TABLE beat_continuation; PRAGMA user_version=164;');
  }finally{db.close()}
  const upgraded=openStudio(file);
  try{
    const lab=upgraded.storyLab;
    const take=lab.open(p,first.id);
    assert.equal(take.reviews[0].id,review);
    assert.equal(take.scene.rightLater,borrowedHour.rightLater);
    assert.equal(lab.continuedFrom(p,take),null);
    const draft=lab.save(p,{id:uuid(),parent:null,fact:null,scene:register,after});
    assert.equal(lab.continuedFrom(p,draft).arm,'right');
    assert.equal(draft.status,'draft');
  }finally{upgraded.close()}
});

test('on a phone write what follows A, review separately and play across the cut',
  {skip:!chrome,timeout:65000},async t=>{
  const ctx=await setup(t);
  const {origin,key,requests}=ctx;
  const {base,lab,p,first,ask,after,desk}=beginAfter(ctx);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const errors=[],posts=[];
  page.setDefaultTimeout(5500);
  page.on('pageerror',err=>errors.push(err.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.postData())});
  page.on('dialog',async dialog=>dialog.accept());
  const q=css=>page.locator(css),go=css=>q(css).tap();
  const paths=origin+base+'/story-lab/'+first.id+'/paths';
  const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.goto(paths);
  await go('[data-write-next=left]');
  await q('[data-prepare]:visible').waitFor();
  await fits();
  assert.equal(await q('[data-lines] [name=after]').inputValue(),after);
  assert.ok((await q('[data-previous-choice]').innerText()).includes(borrowedHour.leftValue));
  assert.equal(await q('[data-include-character]').isChecked(),false);
  await go('[data-prepare]');
  assert.equal(await q('[data-crew-brief]').inputValue(),nextBrief(choiceOrigin(lab.open,p,after)));
  assert.equal((await q('[data-crew-brief]').inputValue()).includes(borrowedHour.actor),false);
  await go('[data-include-character]');
  await go('[data-prepare]');
  assert.equal(await q('[data-crew-brief]').inputValue(),ask.brief);
  assert.equal(posts.length,0);
  await q('[data-crew-brief]').fill('');
  await go('[data-crew] > summary');
  for(const item of await q('[data-lines] > .fm-extra > summary').all())await item.tap();
  for(const [k,text] of Object.entries(followLines)){
    const field='[data-lines] [name='+k+']';
    if(k==='film')await go(field+'[value='+text+']');
    else if(k==='setting')await q(field).selectOption(text);
    else await q(field).fill(text);
  }
  await go('[data-lines] button[type=submit]');
  await page.waitForURL(url=>url.pathname!==desk);
  const id=new URL(page.url()).pathname.split('/').pop();
  const take=lab.open(p,id);
  assert.equal(take.status,'draft');
  assert.equal(lab.continuedFrom(p,take).after,after);
  assert.equal(await q('[data-preview-pair]').count(),0);
  assert.ok((await q('[data-continued-from]').innerText()).includes(borrowedHour.leftLater));
  await go('[data-review]>summary');
  for(const select of await q('[data-review] select').all())await select.selectOption('holds');
  await go('[name=decision][value=approve]');
  await q('[data-preview-pair]').waitFor();
  await fits();
  await go('[data-preview-pair]');
  await q('[data-story-run][data-ready]').waitFor();
  await go('[data-play-story]');
  const visible='[data-stage]:visible ';
  await go(visible+'[data-skip]');
  await go(visible+'[data-choice=left]');
  await go(visible+'[data-next-beat]');
  await go(visible+'[data-next-beat]');
  assert.equal(await q('[data-path-title]').innerText(),register.title);
  assert.equal(await q('[data-earlier]').innerText(),borrowedHour.left+' · '+borrowedHour.leftValue);
  await go(visible+'[data-skip]');
  await go(visible+'[data-choice=right]');
  await go(visible+'[data-next-beat]');
  assert.equal(await q(visible+'[data-line]').innerText(),register.rightLater);
  await fits();
  await page.goto(paths);
  assert.equal(await q('[data-started=left]').getAttribute('href'),base+'/story-lab/'+id+'#review');
  assert.equal(await q('[data-started=right]').count(),0);
  assert.deepEqual(errors,[]);
  assert.equal(requests.length,0);
});

test('continue B with the author’s own new actions and costs and no private character line',
  {timeout:420000},async t=>{
  const ctx=await setup(t,{live:!!model,reading:{...values,...postage}});
  const {missions,requests,json,step}=ctx;
  const {p,after,lab,ask,endpoint}=beginAfter(ctx,'right');
  const brief=nextBrief(choiceOrigin(lab.open,p,after))+'\nThe player is Mara. Dad hid a stamp inside the paper crown.';
  const labels={left:'Send the crown',right:'Keep the crown'};
  const costs={leftValue:'Dad receives the crown but Mara loses his last message.',
    rightValue:'Mara keeps his message but Dad gets no reply.'};
  const mission=await json(endpoint,{...ask,brief,...labels,...costs,mode:'yolo'});
  for(let i=0;i<12&&!missions.details(p,mission.id).complete;i++)await step();
  const result=await json(endpoint+'?mission='+mission.id);
  assert.ok(result.proposal);
  const {fields}=result.proposal;
  for(const [key,text] of Object.entries({...labels,...costs}))assert.equal(fields[key],text);
  for(const {packet,system} of requests){
    assert.ok(system.includes('Continue after the earlier choice.'));
    assert.deepEqual(packet.authorOutcomes,costs);
    assert.equal(packet.passage,brief);
    for(const marker of [borrowedHour.actor,borrowedHour.leftLater,after,secret])
      assert.ok(!JSON.stringify(packet).includes(marker));
    verifyPaths(packet,fields,labels);
  }
  if(model)t.diagnostic(JSON.stringify(fields));
});

test('the scene crew catches a caption cut at its field limit without retrying a subscription',async()=>{
  const partial='Take the coats to the schoolhouse, find they belong to a missing child, and gain a new friend but no';
  assert.equal(partial.length,100);
  const good=partial.slice(0,-7)+' today.';
  assert.equal(good.length,100);
  const model={calls:0,async installedDigest(){return 'verified'},async complete(){
    this.calls++;
    return {complete:true,message:{role:'assistant',content:JSON.stringify({
      title:'The second shore',actor:'Mara',want:'Find the missing children.',leftValue:this.calls===1?partial:good,
      rightValue:'Keep the crown and lose the ship.'
    })}};
  }};
  const request={role:{id:'screenwriter',name:'Screenwriter'},craftAdvice:m=>m,model,digest:'verified',
    direction,passage,rehearsal:true,continuation:true,notes:[]};
  await assert.rejects(proposeScene({...request,connected:true}),/cut off/u);
  assert.equal(model.calls,1);
  model.calls=0;
  assert.equal((await proposeScene(request)).data.scenePart.leftValue,good);
  assert.equal(model.calls,2);
});
