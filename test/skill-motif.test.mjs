import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { motifRequest, motifPlayback } from '../src/skill-motif.mjs';
import { motifFile } from '../src/score-output.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';

const id='score-composer';
const question='Write a three-note motif for the first frost, then bring it back as a warm invitation. Leave room for dialogue.';
const pick={sound:'Low clarinet to Felt piano',rhythm:'lean',first:'G3',second:'B♭3',third:'C4'};

function notes(bytes) {
  assert.equal(bytes.toString('ascii',0,4),'MThd');
  assert.equal(bytes.toString('ascii',14,18),'MTrk');
  assert.equal(bytes.readUInt32BE(18),bytes.length-22);
  let tick=0,cursor=22;
  const result=[];
  while(cursor<bytes.length) {
    let delta=bytes[cursor++];
    if(delta&128)delta=((delta&127)<<7)+bytes[cursor++];
    tick+=delta;
    const command=bytes[cursor++];
    if(command===255){cursor++;const size=bytes[cursor++];cursor+=size;continue;}
    if(command===192||command===193){cursor++;continue;}
    assert.ok([144,128].includes(command));
    result.push([tick,command,bytes[cursor++],bytes[cursor++]]);
  }
  assert.equal(tick,2880);
  assert.equal(cursor,bytes.length);
  return result;
}

test('count sounds separately from the rest. Preserve every pitch, duration and attack across instruments',()=>{
  for(const n of [2,3,4,5]) {
    const q=question.replace('three-note',n+' note');
    const request=motifRequest(id,q);
    for(const rhythm of ['even','lean','hold']) {
      const choices={sound:pick.sound,rhythm,...Object.fromEntries(
        ['first','second','third','fourth','fifth'].slice(0,n).map((key,i)=>[key,['G3','B♭3','C4','G4','D5'][i]]))};
      const {data,answer}=request.read(JSON.stringify(choices));
      const pair=motifPlayback(q,answer,JSON.stringify(data.skillInputs));
      assert.equal(pair.A.events.length,n);
      assert.deepEqual(pair.A.events,pair.B.events);
      assert.notEqual(pair.A.instrument,pair.B.instrument);
      assert.equal(pair.A.events.at(-1).end,36);
      assert.ok(pair.A.events.every(({start,end,pitch})=>start<end && pitch>=55&&pitch<=74));
      const a=motifFile(pair,'A','mid'),b=motifFile(pair,'B','mid');
      assert.notDeepEqual(a,b);
      assert.deepEqual(notes(a),notes(b));
      assert.deepEqual(notes(b),pair.A.events.flatMap(e=>[
        [e.start*40,144,e.pitch,76],[e.end*40,128,e.pitch,0]
      ]));
      assert.match(answer,/Hold that rest until the speaker finishes/u);
    }
  }
});

test('do not infer a recording from text or a changed delivery, and respect explicit music directions',()=>{
  const request=motifRequest(id,question);
  for(const v of [{...pick,first:'C9'},{...pick,extra:'note'},{...pick,sound:'new'},null,[]])
    assert.throws(()=>request.read(JSON.stringify(v)));
  const {answer,data}=request.read(JSON.stringify(pick));
  const encoded=JSON.stringify(data.skillInputs);
  for(const item of [null,'null','{}','[','[]','{"motif":1,"params":[]}',encoded.replace('C4','C5'),encoded.replace('"motif":1','"motif":2')])
    assert.equal(motifPlayback(question,answer,item),undefined);
  assert.equal(motifPlayback(question,'different answer',encoded),undefined);
  assert.equal(motifPlayback(question.replace('three-note','2 note'),answer,encoded),undefined);
  for(const context of [{limit:80},{guides:[{}]},{history:[{}]},{brief:'Opening'},{decisions:[{}]}])
    assert.equal(motifRequest(id,question,context),undefined);
  for(const s of [' In F major.',' Use a piano.',' Make it exactly 16 seconds.',' No instruments.',
    ' Change the rhythm.',' Change the pitch.',' Use the same timbre.',' Return sheet music.',' No changes.',
    ' Use a chord.',' Add a second three-note idea.',' Translate into French.'])
    assert.equal(motifRequest(id,question+s),undefined,s);
  for(const q of [question.replace('three-note','ten-note'),question.replace('dialogue','movement'),
    'Can you help the composer set up audio recording?'])
    assert.equal(motifRequest(id,q),undefined);
  assert.equal(motifRequest('music-specialist',question),undefined);
});

async function rehearsal(t,{prepareOnly=false}={}) {
  const store=openStudio(':memory:'),key=randomUUID();
  const workspace=await realpath(await mkdtemp(join(tmpdir(),'gamebrain-motif-')));
  const requests=[];
  const backend={provider:'ollama',model:'fixture:composer',async installedDigest(){return 'a'.repeat(64);},
    async complete(request) {
      requests.push(request);
      return {complete:true,message:{role:'assistant',content:JSON.stringify(pick)}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const app=createStudioServer({store,accessKey:key,runner}).listen(0,'127.0.0.1');
  t.after(async()=>{
    await runner.stop();
    await new Promise(resolve=>app.close(resolve));
    store.close();
    await rm(workspace,{recursive:true,force:true,maxRetries:3});
  });
  await once(app,'listening');
  const title='A private house';
  const project=store.createProject({title,creator:'M',description:'Private score draft',media:'film'});
  const origin='http://127.0.0.1:'+app.address().port;
  const scopeId=store.missions.saveScope(project,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',
    headers:{Origin:origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const composer=origin+'/studio/projects/'+project+'/team/'+id;
  if(prepareOnly)return {origin,project,store,composer,cookie,requests};
  const worker=createMissionWorker({missions:store.missions,runner,interval:0});
  const message=randomUUID();
  store.missions.consultations.ask(project,id,{id:message,message:question,scopeId});
  assert.ok(await worker.tick());
  await runner.stop();
  assert.ok(await worker.tick());
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0].format.required,['sound','rhythm','first','second','third']);
  const result=store.missions.consultations.thread(project,id,1).messages.at(-1);
  assert.equal(result.run_state,'completed',result.last_error??result.answer);
  assert.equal(result.shared_at,null);
  assert.equal(result.answer,motifRequest(id,question).read(JSON.stringify(pick)).answer);
  return {origin,project,store,composer,link:composer+'/'+message+'/motif/',cookie};
}

test('a private reply plays the exact stored performance, has a real gap and permits no cross-project fetch',async t=>{
  const {origin,project,store,composer,link,cookie}=await rehearsal(t);
  const headers={Origin:origin,cookie};
  const res=await fetch(composer,{headers});
  assert.match(res.headers.get('Content-Security-Policy'),/media-src 'self'/u);
  const text=await res.text();
  assert.equal(text.split('<audio controls preload="none"').length-1,2);
  const a=link+'A.wav',b=link+'B.wav';
  assert.equal((await fetch(a,{redirect:'manual'})).status,401);
  const other=store.createProject({title:'Private second project',media:'game',creator:'M',description:'A second game.'});
  assert.equal((await fetch(b.replace(project,other),{headers})).status,404);
  const read=async url=>Buffer.from(await (await fetch(url,{headers})).arrayBuffer());
  const first=await read(a),second=await read(b);
  assert.equal(first.length,44+48000*3*6);
  assert.notDeepEqual(first,second);
  for(const wave of [first,second]) {
    assert.equal(wave.toString('ascii',0,4),'RIFF');
    assert.equal(wave.readUInt32LE(24),48000);
    assert.ok(wave.subarray(44,44+48000*6).some(size=>size>0));
    assert.ok(wave.subarray(44+84000*6).every(value=>value===0));
  }
  const range=await fetch(a,{headers:{...headers,range:'bytes=44-143'}});
  assert.equal(range.status,206);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()),first.subarray(44,144));
  const info=await fetch(a,{headers,method:'HEAD'});
  assert.equal(info.headers.get('content-length'),String(first.length));
  assert.equal((await info.arrayBuffer()).byteLength,0);
  const mid=await read(link+'B.mid');
  assert.equal(notes(mid).length,6);
  assert.equal(store.missions.list(project).length,1);
  assert.equal(store.missions.consultations.thread(project,id,1).messages[0].shared_at,null);
});

test('hear both versions from a private conversation on a narrow screen without uploading or sharing', {
  skip:!process.env.GAMEBRAIN_TEST_CHROMIUM
},async t=>{
  const {chromium}=await import('playwright-core');
  const {cookie,origin,composer,project,store}=await rehearsal(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  const [name,value]=cookie.split('=');
  await context.addCookies([{url:origin,name,value}]);
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  const requests=[],errors=[];
  page.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).origin!==origin)requests.push(r.method());});
  page.on('pageerror',e=>errors.push(e.message));
  assert.equal((await page.goto(composer)).status(),200);
  assert.equal(await page.locator('[data-motif-draft]').count(),0);
  assert.equal(await page.locator('.motif-pair audio').count(),2);
  for(const node of await page.locator('.motif-pair audio').all()) {
    await node.scrollIntoViewIfNeeded();
    const result=await node.evaluate(async el=>{
      await el.play();
      const seconds=el.duration;
      el.pause();
      return {seconds,width:document.documentElement.scrollWidth,view:innerWidth};
    });
    assert.equal(result.seconds,3);
    assert.equal(result.width,result.view);
  }
  const download=page.waitForEvent('download');
  await page.getByRole('link',{name:'Download Return · Felt piano MIDI'}).tap();
  assert.equal((await download).suggestedFilename(),'motif-B.mid');
  assert.equal(store.missions.consultations.thread(project,id,1).messages[0].shared_at,null);
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  await context.close();
});

test('try an editable melody without replacing a draft or starting a mission', {
  skip:!process.env.GAMEBRAIN_TEST_CHROMIUM
},async t=>{
  const {chromium}=await import('playwright-core');
  const {cookie,origin,composer,project,store,requests}=await rehearsal(t,{prepareOnly:true});
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  const [name,value]=cookie.split('=');
  await context.addCookies([{url:origin,name,value}]);
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  const sent=[],errors=[];
  page.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).origin!==origin)sent.push(r.method());});
  page.on('pageerror',e=>errors.push(e.message));
  assert.equal((await page.goto(composer)).status(),200);
  const panel=page.locator('[data-motif-draft]');
  await panel.locator('summary').tap();
  const tryIt=panel.getByRole('button',{name:'Try this question'});
  const input=page.locator('#ask-specialist textarea[name=message]');
  await tryIt.tap();
  const text=await input.inputValue();
  assert.equal(text,await panel.locator('q').textContent());
  assert.ok(motifRequest(id,text));
  await input.fill('Wait for the final cut.');
  await tryIt.tap();
  assert.equal(await input.inputValue(),'Wait for the final cut.');
  assert.ok(await input.evaluate(el=>el===document.activeElement));
  assert.match(await panel.getByRole('status').textContent(),/draft is still here/u);
  assert.equal(store.missions.consultations.thread(project,id,1).messages.length,0);
  assert.deepEqual(requests,[]);
  assert.deepEqual(sent,[]);
  assert.deepEqual(errors,[]);
  await context.close();
});
