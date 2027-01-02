import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {landKind,originalLand} from '../src/landscape/plan.mjs';
import {landingKey,landingPath} from '../src/landscape/landing-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';

async function opening(t,runner={},weather='lift'){
  const libraryFiles=createLibraryFiles({storageDirectory:join(tmpdir(),'gb-no-files-'+uuid())});
  const info=await studio(t,{runner,libraryFiles});
  const {p,store}=info;
  const start={east:-140,north:30,up:61,pitch:-17,heading:340,lens:24};
  const end={...start,north:12,lens:35,heading:5};
  const data={kind:landKind,land:{...originalLand,seed:173262,weather},frame:{turn:4,tilt:19,distance:185,clock:10},
    shots:[{start,end,frames:13,motion:'linear'},{start:end,frames:13,motion:'ease'}]};
  const take=store.landscapes.save(p,{id:uuid(),previous:null,copied:null,workflow:null,
    sources:[],title:'Hidden valley',data});
  const pin=uuid(),file={id:pin,filename:'landscape.mp4',kind:'video',preview:'video/mp4',size:10,sha256:'a'.repeat(64)};
  store.landscapeMovies.keep(p,take.id,file,{id:take.id,width:1280,height:720,fps:24,frames:26,bytes:10});
  const subject='landing.'+take.id+'.'+pin+'.14';
  return {...info,base:'/studio/projects/'+p,subject,take,pin};
}

test('handoff proposals describe visible snow intensity at each picture without claiming rainfall',async t=>{
  const {store,p,subject}=await opening(t,{},'blizzard');
  const {question,parts}=studioWorkReview(store,p,subject);
  assert.match(question,/Blizzard/);
  assert.doesNotMatch(question,/mm\/h/);
  const report=parts.landing['weather-systems-specialist'];
  assert.match(report.Here,/m visibility and 86% snow intensity/);
  assert.match(report.Earlier,/85% snow intensity/);
  assert.match(report.Later,/88% snow intensity/);
});

test('a crew can discuss a pinned picture only in its original project at its own timing',async t=>{
  const {p,other,store,subject,take,pin,send,base}=await opening(t);
  const check=key=>studioWorkReview(store,p,key);
  const draft=check(subject);
  assert.match(draft.parts.landing.editor.Earlier,/Picture 2 · Shot 1 runs from picture 1 to 13/);
  assert.match(draft.parts.landing.editor.Later,/Picture 26 · Shot 2 runs from picture 14 to 26/);
  assert.ok(draft.question.length<=1800);
  assert.match(draft.question,/Here · Picture 14 · Shot 2 · 35 mm/);
  assert.equal(draft.link,'/landscape/'+take.id+'#movie-'+pin+'-13');
  assert.equal(draft.link,landingPath(landingKey(subject)));
  const at=n=>subject.replace(/14$/,String(n));
  assert.deepEqual(Object.keys(check(at(1)).parts.landing.editor),['Here','Later']);
  assert.deepEqual(Object.keys(check(at(26)).parts.landing.editor),['Earlier','Here']);
  assert.match(check(at(7)).question,/Here · Picture 7 · Shot 1 · 29.5 mm/);
  assert.equal(reviewPart(draft,draft.question+' edit','editor'),undefined);
  assert.equal(reviewPart(draft,draft.question,'producer'),undefined);
  for(const n of [0,'007','2x',27,289])assert.throws(()=>check(at(n)));
  for(const key of [subject.replace(pin,uuid()),subject.replace(take.id,uuid()),subject+'.1'])assert.throws(()=>check(key));
  assert.throws(()=>studioWorkReview(store,other,subject),{status:404});
  assert.equal((await send(base+'/canvas?studioWork='+subject)).status,200);
  assert.equal((await send(base+'/canvas',{id:uuid(),brief:'A note',studioWork:at(27)})).status,404);
  const post=await send(base+'/canvas',{id:uuid(),brief:'A note',studioWork:subject});
  assert.equal(post.status,303);
  assert.ok((await (await send(base+'/canvas')).text()).includes(base+draft.link));
  const route=base+'/landscape/'+take.id+'/crew';
  assert.equal((await send(route.replace(p,other))).status,404);
  assert.notEqual((await send(route,null,false)).status,200);
  assert.equal((await send(route+'?pin='+pin)).status,400);
  assert.equal((await send(route,{})).status,405);
  assert.deepEqual(await (await send(route)).json(),{id:pin,rows:[]});
});

test('a handoff download takes the pin, picture and original project together',async t=>{
  const {p,other,subject,send,base,take,pin,store}=await opening(t);
  const root=base+'/landscape/'+take.id+'/handoff.html';
  const link=root+'?movie='+pin+'&picture=7';
  const original=await send(link);
  assert.equal(original.status,200);
  const html=await original.text();
  assert.ok(!html.includes(subject)&&!html.includes('Hidden valley'));
  assert.notEqual((await send(link,null,false)).status,200);
  assert.equal((await send(link,{})).status,405);
  assert.equal((await send(link.replace(p,other))).status,404);
  assert.equal((await send(link.replace(pin,uuid()))).status,404);
  for(const invalid of [root,link+'&picture=1',root+'?picture=7',link.slice(0,-1)+'07',link+'a',link+'&extra=yes'])
    assert.equal((await send(invalid)).status,400);
  assert.equal((await send(link.slice(0,-1)+'27')).status,404);
  for(const n of [1,26]){
    const res=await send(link.slice(0,-1)+n);
    assert.equal(res.status,200);
    const text=await res.text();
    const data=JSON.parse(text.match(/data-trip-data="([^"]*)"/u)[1].replaceAll('&quot;','"'));
    assert.equal(data.handoff.length,n);
    assert.ok(!data.shots&&!data.visit&&!data.player&&!data.guest);
  }
  store.library.unpin(p,pin);
  assert.equal((await send(link)).status,404);
  assert.ok(!store.landscapes.built(p,take.id));
});

test('four roles choose only known handoff pictures and a plan stays held for the creator',async t=>{
  const runner={},packets=[];
  const {store,p,send,subject,take,pin,base}=await opening(t,runner);
  const root=await mkdtemp(join(tmpdir(),'gb-landing-crew-'));
  const live=process.env.GAMEBRAIN_TEST_LANDING_OPENBOT;
  const model=live?createOllamaBackend({model:live}):{
    provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete({format}){
      assert.deepEqual(format.required,['side','test']);
      const answer={side:['Earlier','Here','Later','Here'][packets.length-1],test:format.properties.test.enum[0]};
      return {complete:true,message:{role:'assistant',content:JSON.stringify(answer)}};
    }
  };
  const watched={...model,async complete(args){
    packets.push(args.messages[1].content);
    return model.complete(args);
  }};
  const backend=live?createOpenBotTextBackend({backend:watched,scratchRoot:root,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  Object.assign(runner,createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})}));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();await rm(root,{recursive:true,force:true,maxRetries:3});});
  const scope=missions.saveScope(p,{workspace:await realpath(root),mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});

  const review=studioWorkReview(store,p,subject);
  const fields={id:uuid(),scopeId:scope,studioWork:subject,brief:review.question,askTeam:'yes',
    ...Object.fromEntries(review.crew.map(role=>['role-'+role,'yes']))};
  const result=await send(base+'/canvas',fields);
  assert.equal(result.status,303,result.status!==303?(await result.text()).slice(-500):'');
  const mission=result.headers.get('location').split('/').at(-1);
  const details=missions.details(p,mission);
  assert.equal(details.state,'draft');
  assert.equal(packets.length,0);
  missions.authorize(p,mission,'mission',details.reviewKey);
  for(let i=0;i<10&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,mission);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(4).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  assert.ok(packets.length>=4&&packets.length<=8);
  for(const msg of packets){
    assert.match(msg,/Picture 14 · Shot 2/);
    assert.doesNotMatch(msg,/173262|-140|Hidden valley|Private author|secret ending|Private book|landscape\.mp4/iu);
    assert.ok(!msg.includes(take.id)&&!msg.includes(pin));
    assert.equal(Object.values(review.parts.asks).filter(q=>msg.includes(q)).length,1);
  }
  const response=await send(base+'/landscape/'+take.id+'/crew');
  assert.match(response.headers.get('cache-control')||'',/no-store/);
  const {id,rows:replies}=await response.json();
  assert.equal(id,pin);
  assert.equal(replies.length,4);
  for(const row of replies){
    assert.ok(row.picture===14&&[2,14,26].includes(row.target),JSON.stringify(row));
    assert.ok(row.check&&row.reason);
  }
  const html=await (await send(base+'/landscape/'+take.id)).text();
  assert.ok(html.includes('data-movie-suggestions'));
  assert.ok(!html.includes(replies[0].check));
  assert.ok(replies.find(r=>r.author==='Editor').reason.includes('frames follow'));
  assert.ok(replies.find(r=>r.author==='Cinematographer').reason.includes('pitch'));
  assert.equal(new Set(replies.map(r=>r.check)).size,4);
});
