import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {cueFor,cueTypes} from '../src/figure/stage-cues.mjs';
import {dubBrief} from '../src/figure/stage-dialogue.mjs';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {analyze,voiceFor,voiceMix,perFrame,shapeAt,placeKey,listeningPoints,speechJumps} from '../src/figure/stage-voice.mjs';
import {coverage,readStage,shot,shotList} from '../src/figure/stage.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {waveBlob} from '../src/voice-wave.js';

test('speech shapes follow the take through edits and never change the audio or earlier volume tracks',()=>{
  const basic=voiceFor(randomUUID(),4);
  const v={...basic,speech:true,trim:1,advance:2,amount:100};
  const plan={...coverage(),sound:{a:v}};
  assert.deepEqual(readStage(plan,false),plan);
  for(const speech of [false,null,{},'p'])assert.throws(()=>readStage({...plan,sound:{a:{...v,speech}}},false));
  const pcm=new Int16Array(perFrame*15).fill(6000);
  const take=analyze(pcm,'peppuuuepep');
  const raw=analyze(pcm),sources=new Map([[v.version,take]]);
  assert.deepEqual(speechJumps(v,take,16,0),{wide:2,closed:3,round:5});
  assert.deepEqual(speechJumps(v,take,16,3),{wide:8,closed:9,round:5});
  assert.deepEqual(speechJumps(v,take,8,5),{wide:2,closed:3,round:5});
  assert.deepEqual(speechJumps({...v,at:0},take,1,0),{closed:0});
  assert.deepEqual(speechJumps({...v,length:3},take,16,7),{wide:2,closed:3});
  assert.equal(shapeAt(v,take,3)[0],0);
  assert.ok(shapeAt(v,take,6)[1]<80);
  assert.ok(shapeAt(v,take,2)[1]>100);
  const prior={...v};delete prior.speech;
  assert.deepEqual(shapeAt(v,take,12),shapeAt(prior,raw,12));
  assert.ok(shapeAt(prior,take,3)[0]>0);
  const original=voiceMix({a:prior},new Map([[v.version,raw]]),16);
  assert.deepEqual(voiceMix({a:prior},sources,16),original);
  assert.deepEqual(voiceMix({a:v},sources,16).pcm,original.pcm);
  assert.throws(()=>voiceMix({a:v},new Map([[v.version,raw]]),16),/Mouth timing/);
  placeKey(v,2,60,66);
  v.at=8;
  assert.deepEqual(shapeAt(v,take,7),[60,66]);
  placeKey(v,2,null);
  assert.equal(shapeAt(v,take,7)[0],0);
  assert.ok(!JSON.stringify(shotList(plan,false)).includes(take.articulation));
});

test('a voice uses project pins, one shape per source frame and the continuous 24 fps clock',()=>{
  const v=voiceFor(randomUUID(),4),plan=coverage();
  plan.sound={a:v};
  assert.deepEqual(readStage(plan,false),plan);
  for(const bad of [null,{},[],{b:v},{a:{...v,volume:Infinity}},{c:v},{a:{...v,advance:13}},
    {a:{...v,version:'../line.wav'}},{a:{...v,keys:[[1,80,90],[1,70,90]]}},
    {a:{...v,keys:[[0,50,116]]}},{a:{...v,notes:'Private'}}]){
    assert.throws(()=>readStage({...plan,sound:bad},false));
  }
  v.trim=2;v.length=12;v.advance=1;
  placeKey(v,4,80,65);placeKey(v,3,0,100);placeKey(v,4,52,65);
  assert.deepEqual(v.keys,[[3,0,100],[4,52,65]]);
  assert.ok(!JSON.stringify(shotList(plan,false)).includes(v.version));
  const take=analyze(new Int16Array(perFrame*18).fill(30100));
  const sources=new Map([[v.version,take]]);
  assert.deepEqual(shapeAt(v,take,5),[52,65]);
  assert.deepEqual(shapeAt(v,take,4),[0,100]);
  const both=voiceMix({a:v,b:{...v,at:6}},sources,20);
  assert.equal(both.pcm.length,20*2000);
  assert.equal(both.pcm[7999],0);
  assert.ok(both.pcm[8200]>14000);
  assert.equal(both.pcm[13000],32112);
  assert.equal(both.pcm[37000],0);
  assert.deepEqual(both.mouths.b[7],[52,65]);
  assert.ok(both.gain<1);
  v.volume=0;
  const silent=voiceMix(plan.sound,sources,20);
  assert.ok(silent.pcm.every(s=>s===0));
  assert.deepEqual(silent.mouths.a,both.mouths.a);
  placeKey(v,4,null);
  assert.deepEqual(shapeAt(v,take,5),[Math.round(take.open[4]*.85),100]);
  assert.deepEqual(shapeAt(v,take,15),[0,100]);
});

test('a foreground speaker ducks the other only while the line is active',()=>{
  const a=voiceFor(randomUUID(),2),b=voiceFor(randomUUID(),0);
  const foreground=new Int16Array(perFrame*3).fill(4000);
  const background=new Int16Array(perFrame*20).fill(8000);
  const sources=new Map([[a.version,analyze(foreground)],[b.version,analyze(background)]]);
  const markers=listeningPoints({sound:{a,b}},sources,20);
  assert.equal(markers.Overlap,2);
  assert.equal(markers['A ends'],4);
  assert.equal(markers['B peak'],0);
  assert.equal(listeningPoints({sound:{a:{...a,volume:0},b}},sources,20).Overlap,undefined);
  const clips={a,b},neutral=voiceMix(clips,sources,20);
  const mix=voiceMix(clips,sources,20,'a');
  assert.equal(mix.pcm[2000],neutral.pcm[2000]);
  assert.ok(mix.pcm[7300]<neutral.pcm[7300]*.74);
  assert.ok(mix.pcm[35000]>neutral.pcm[35000]*.99);
  assert.deepEqual(mix.mouths,neutral.mouths);
  a.volume=0;
  assert.deepEqual(voiceMix(clips,sources,20,'a').pcm,voiceMix(clips,sources,20).pcm);
  assert.throws(()=>readStage({...coverage(),sound:{a},balance:'a'},false));
  assert.throws(()=>readStage({...coverage(true),sound:clips,balance:'c'},true));
  const plan={...coverage(true),sound:clips,balance:'a'};
  const numbers={duration:576,peak:100};
  assert.ok(dubBrief({plan,frames:576,shots:[{start:575}]},0,'A'.repeat(132),{a:numbers,b:numbers}).length<=420);
});

test('schema 197 discussions keep both departments in order through the sound crew migration',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-voice-migration-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const path=join(dir,'studio.sqlite');
  const s=openStudio(path);
  const p=s.createProject({title:'Camera',description:'One move',media:'film',creator:'Director'});
  const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:null,plan:coverage()});
  const ask=team=>s.stageDirection.prepare(p,take,id,{team,index:1,note:'Listen.'});
  const camera=ask('coverage'),design=ask('staging');
  assert.throws(()=>ask('dubbing'),/Record or choose/);
  s.close();
  const prior=new DatabaseSync(path);
  prior.exec(`CREATE TABLE prior_assignment(
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),scene TEXT NOT NULL REFERENCES performance_scene(id),
    shot INTEGER NOT NULL,note TEXT NOT NULL,team TEXT NOT NULL CHECK(team IN ('coverage','staging')),
    UNIQUE(scene,shot,note,team)) STRICT;
    INSERT INTO prior_assignment SELECT * FROM stage_assignment ORDER BY rowid;
    DROP TABLE stage_assignment;
    ALTER TABLE prior_assignment RENAME TO stage_assignment;
    PRAGMA user_version=197;`);
  prior.close();
  const restored=openStudio(path);
  try{
    assert.deepEqual(restored.stageDirection.recent(p,take,id).map(r=>r.workflow),[design,camera]);
    assert.equal(restored.stageDirection.open(p,take,id,design).link.shot,1);
    const sound=restored.stageDirection.prepare(p,take,id,{team:'soundscape',index:1,note:'Listen.'});
    assert.deepEqual(restored.stageDirection.recent(p,take,id).map(r=>r.workflow),[sound,design,camera]);
  }finally{restored.close();}
});

test('the location crew migration preserves the original ordering of separate scene discussions',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-exterior-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const path=join(dir,'studio.sqlite'),s=openStudio(path);
  const p=s.createProject({title:'Survey',description:'New scene',media:'film',creator:'Director'});
  const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:null,plan:coverage()});
  const plan=team=>({team,index:1,note:'Hold.'});
  const discussions=['coverage','staging','soundscape'].map(team=>s.stageDirection.prepare(p,take,id,plan(team)));
  s.close();
  const db=new DatabaseSync(path);
  db.exec(`CREATE TABLE old_teams(
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),scene TEXT NOT NULL REFERENCES performance_scene(id),
    shot INTEGER NOT NULL,note TEXT NOT NULL,team TEXT NOT NULL CHECK(team IN ('coverage','staging','dubbing','soundscape')),
    UNIQUE(scene,shot,note,team)) STRICT;
    INSERT INTO old_teams(rowid,workflow,scene,shot,note,team)
      SELECT rowid*7,workflow,scene,shot,note,team FROM stage_assignment;
    DROP TABLE stage_assignment;
    ALTER TABLE old_teams RENAME TO stage_assignment;
    PRAGMA user_version=206;`);
  db.close();
  const restored=openStudio(path);
  try{
    assert.deepEqual(restored.stageDirection.recent(p,take,id).map(r=>r.workflow),discussions.toReversed());
    assert.equal(restored.stageDirection.prepare(p,take,id,plan('soundscape')),discussions[2]);
  }finally{restored.close();}
  const check=new DatabaseSync(path,{readOnly:true});
  try{
    assert.deepEqual(check.prepare('SELECT rowid FROM stage_assignment ORDER BY rowid').all().map(r=>r.rowid),[7,14,21]);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{check.close();}
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('sound cues are frame-accurate across cuts without voice-driven mouths or private pin IDs in the shot list',()=>{
  const empty=new Map(),frames=48;
  for(const kind of Object.keys(cueTypes).filter(k=>!['bed','clip'].includes(k))){
    const at=10,cues=[cueFor(kind,at,frames)];
    const first=voiceMix(undefined,empty,frames,null,cues);
    assert.deepEqual(first.mouths,{});
    assert.deepEqual(first,voiceMix(undefined,empty,frames,null,cues));
    assert.ok(first.pcm.subarray(0,at*perFrame).every(v=>!v));
    assert.ok(first.pcm.subarray((at+2)*perFrame,(at+3)*perFrame).some(v=>Math.abs(v)>20),kind);
    assert.ok(first.pcm.subarray((at+cues[0].length)*perFrame).every(v=>!v));
  }
  const v=randomUUID(),c=cueFor('bed',0,48,v);
  const plan=coverage(false);
  plan.cues=[c];
  assert.equal(readStage(plan,false).cues[0].version,v);
  assert.ok(!JSON.stringify(shotList(plan,false)).includes(v));
  for(const bad of [[],[...Array(9).fill(c)],[{...c,trim:-1}],[{...c,volume:Infinity}],[{...c,extra:'yes'}],
    [{...c,kind:'rain'}],[c,{...c,version:randomUUID()},{...c,version:randomUUID()}]]){
    assert.throws(()=>readStage({...plan,cues:bad},false));
  }
  const src=new Map([[v,analyze(new Int16Array(3*perFrame).fill(1200))]]);
  const line={a:voiceFor(v,3)},base=voiceMix(line,src,frames);
  const fx={...c,loop:true,fadeIn:0,fadeOut:0,volume:100};
  const added=voiceMix(line,src,frames,null,[fx]);
  assert.deepEqual(added.mouths,base.mouths);
  assert.equal(added.pcm[2*perFrame+1000],1200);
  assert.ok(added.pcm[4*perFrame+1000]-base.pcm[4*perFrame+1000]<420);
  assert.equal(added.pcm[40*perFrame+1000],1200);
  assert.deepEqual(voiceMix(line,src,frames,null,[{...fx,muted:true}]),base);
  assert.throws(()=>voiceMix(line,src,frames,null,[{...fx,trim:3}]),/inside the Library/u);
});

test('direct three private lines across a cut, correct lips, reopen and hear every line in the MP4',
  {skip:!browser,timeout:190000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-stage-lines-'));
  const s=openStudio(':memory:'),key=randomUUID(),storageDirectory=join(tmp,'library');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot:join(tmp,'print'),enabled:true});
  const server=createStudioServer({store:s,accessKey:key,libraryFiles,filmPrinter,missionDispatch:false}).listen(0,'127.0.0.1');
  let app;
  t.after(async()=>{
    try{await app?.close();}finally{
      server.closeAllConnections();server.close();s.close();
      await rm(tmp,{recursive:true,force:true,maxRetries:3});
    }
  });
  await once(server,'listening');
  const p=s.createProject({title:'Reading',creator:'Studio',description:'One beat',media:'film'});
  const {id:a}=s.actors.save(p,{id:randomUUID(),data:s.filmStage.standIn('a').data,design:null,previous:null,workflow:null});
  const {id:b}=s.actors.save(p,{id:randomUUID(),data:s.filmStage.standIn('b').data,design:null,previous:null,workflow:null});
  const plan=coverage(true);
  plan.shots=['a','b'].map(k=>({...shot(k,12),size:'close',focus:'deep'}));
  plan.marks='forward';
  const scene=randomUUID();
  s.filmStage.save(p,a,{id:scene,plan,partner:b});
  const bytes=Buffer.from(await waveBlob(Int16Array.from({length:20000},(_,i)=>Math.round(Math.sin(i*.039)*8000)),48000).arrayBuffer());
  const [pin]=await libraryFiles.retainGeneratedSet([{filename:'test.wav',bytes}],
    ([file])=>[s.library.save(null,{title:'Private voice',label:'Read one',rights:'Synthetic test'},file)]);
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0],[name,value]=cookie.split('=');
  const url=origin+'/studio/projects/'+p+'/actors/'+a+'/stage',line=url+'?voice='+pin.versionId;
  const headers={cookie};
  assert.equal((await fetch(line,{headers})).status,409);
  s.library.pin(p,pin.assetId,pin.versionId);
  const res=await fetch(line,{headers});
  assert.equal(res.status,200);
  assert.equal(res.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),bytes.subarray(44));
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{url:origin,name,value}]);
  page.setDefaultTimeout(12000);
  const at=k=>page.locator('[data-fs-'+k+']');
  await page.goto(url+'/'+scene);
  await at('tab="voices"').tap();
  await at('time').fill('4');
  await at('line').selectOption(pin.versionId);
  await at('wave').waitFor();
  await at('line-unit="length"').fill('6');
  await at('line-unit="trim"').fill('1');
  await at('lip="0,100"').tap();
  const still=()=>at('view').evaluate(c=>c.toDataURL());
  const closed=await still();
  await at('lip="55,62"').tap();
  assert.ok(await still()!==closed);
  await at('undo').tap();
  assert.ok(await still()===closed);
  await at('acting').locator('summary').tap();
  await at('beat-speaker-face').selectOption('grin');
  await at('time').fill('4');
  await at('beat-mark').tap();
  assert.notEqual(await still(),closed);
  await at('beat-clear').tap();
  assert.equal(await still(),closed);
  await at('beat-speaker').selectOption('offer');
  await at('time').fill('4');
  await at('beat-mark').tap();
  const gesture=await still();
  assert.notEqual(gesture,closed);
  await at('beat-listener').selectOption('question');
  assert.equal(await at('time').inputValue(),'10');
  await at('beat-unit="lag"').fill('3');
  await at('beat-speaker-face').selectOption('smile');
  await at('beat-listener-face').selectOption('doubt');
  assert.match(await at('beat-cue').textContent(),/small smile at f4.*Doubt at f7/);
  assert.equal(await at('time').inputValue(),'7');
  await at('beat-clear').tap();
  await at('time').fill('4');
  assert.ok(await still()===closed);
  await at('undo').tap();
  assert.equal(await at('beat-listener').inputValue(),'question');
  assert.equal(await at('beat-listener-face').inputValue(),'doubt');
  await at('beat-watch').tap();
  // Listener peaks at zero-based frame 6, followed by 12 frames and a five-frame handle.
  await page.waitForFunction(()=>document.querySelector('[data-fs-time]').value==='23');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('acting').locator('summary').tap();
  await at('time').fill('7');
  await at('add-line').tap();
  assert.equal(await at('line').inputValue(),'');
  await at('line').selectOption(pin.versionId);
  assert.equal(await at('performances').inputValue(),'a2');
  await at('performances').selectOption('a');
  await at('trim-line').tap();
  assert.equal(await at('line-unit="length"').inputValue(),'3');
  await at('undo').tap();
  assert.equal(await at('line-unit="length"').inputValue(),'6');
  await at('performances').selectOption('a2');
  await at('line-unit="at"').fill('11');
  await at('line-unit="length"').fill('3');
  assert.ok(await at('collision').isHidden());
  await at('main-line').tap();
  assert.equal(await at('performances').inputValue(),'a');
  assert.equal(await at('line-unit="at"').inputValue(),'11');
  await at('undo').tap();
  assert.equal(await at('line-unit="at"').inputValue(),'4');
  await at('speaker="b"').tap();
  await at('listen').fill('16');
  await at('line').selectOption(pin.versionId);
  await at('hear').tap();
  await page.waitForFunction(()=>document.querySelector('[data-fs-time]').value==='24');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('save').tap();
  await page.waitForURL(u=>u.href.startsWith(url+'/')&&u.href!==url+'/'+scene);
  const id=page.url().split('/').at(-1);
  const saved=s.filmStage.open(p,a,id);
  assert.deepEqual(saved.plan.sound.a,{...voiceFor(pin.versionId,3),trim:1,length:6,keys:[[1,0,100]],
    beat:{speaker:'offer',listener:'question',speakerFace:'smile',listenerFace:'doubt',offset:0,lag:3,span:24,power:80}});
  assert.deepEqual(saved.plan.sound.b,voiceFor(pin.versionId,15));
  assert.deepEqual(saved.plan.sound.a2,{...voiceFor(pin.versionId,10),length:3});
  await at('wave').waitFor();
  const bad={...saved.plan,sound:{a:{...saved.plan.sound.a,trim:10}}};
  const response=await fetch(url,{method:'POST',headers:{cookie,origin,accept:'application/json'},
    body:new URLSearchParams({data:JSON.stringify({id:randomUUID(),plan:bad,partner:b})})});
  assert.equal(response.status,400);
  s.library.unpin(p,pin.versionId);
  await page.reload();
  await at('retry-line').waitFor();
  assert.ok(await at('render').isDisabled());
  assert.throws(()=>s.filmStage.save(p,a,{id:randomUUID(),partner:b,plan:saved.plan}),/original MP3/);
  s.library.pin(p,pin.assetId,pin.versionId);
  await at('retry-line').tap();
  await at('wave').waitFor();
  await at('render').tap();
  await page.locator('[data-fs-download]:not([hidden]),[data-fs-error]:not(:empty)').waitFor({timeout:70000});
  assert.equal(await at('error').textContent(),'');
  const movie=s.filmStage.find(p,a,id);
  const raw=execFileSync(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-i',join(storageDirectory,movie.id),
    '-map','0:a','-f','s16le','-'],{windowsHide:true});
  const rms=n=>{
    let sum=0;
    for(let i=0;i<2000;i++)sum+=raw.readInt16LE((n*2000+i)*2)**2;
    return Math.sqrt(sum/2000);
  };
  assert.ok(rms(0)<50&&rms(6)>2500&&rms(11)>2500&&rms(14)<50&&rms(19)>2500);
  await at('cut').tap();await at('edit').waitFor();
  const cut=s.content.details(p,s.filmStage.find(p,a,id).cut);
  assert.deepEqual(cut.clips.map(c=>[c.start_ms,c.end_ms]),[[0,500],[500,1000]]);
  await page.goto(url+'/'+scene);
  await at('tab="cues"').tap();
  await at('time').fill('11');
  await at('fx-kind').selectOption('rain');
  await at('fx-add').tap();
  await at('cue-field="volume"').fill('64');
  await at('cue-field="length"').focus();
  await at('fx-kind').selectOption('clip');
  await at('fx-version').selectOption(pin.versionId);
  await at('fx-add').tap();
  await at('fx-loop').check();
  await at('fx-muted').check();
  await at('fx-hear').waitFor();
  assert.equal(await at('fx-list').locator('button').count(),2);
  await at('fx-delete').tap();
  await at('undo').tap();
  assert.equal(await at('fx-list').locator('button').count(),2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('save').tap();
  await page.waitForURL(u=>u.href.startsWith(url+'/')&&u.href!==url+'/'+scene);
  const weather=page.url().split('/').at(-1);
  const fx=s.filmStage.open(p,a,weather);
  assert.equal(fx.plan.sound,undefined);
  assert.deepEqual(fx.plan.cues,[{...cueFor('rain',10,24),volume:64},
    {...cueFor('clip',10,24,pin.versionId),loop:true,muted:true}]);
  await at('tab="cues"').tap();
  await at('fx-hear').tap();
  await at('render').tap();
  await page.locator('[data-fs-download]:not([hidden]),[data-fs-error]:not(:empty)').waitFor({timeout:70000});
  assert.equal(await at('error').textContent(),'');
  const rendered=s.filmStage.find(p,a,weather);
  const rain=execFileSync(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-i',join(storageDirectory,rendered.id),
    '-map','0:a','-f','s16le','-'],{windowsHide:true});
  assert.ok(!rain.subarray(0,24000).some(v=>v));
  assert.ok(rain.subarray(56000,80000).some(v=>v));
  s.library.unpin(p,pin.versionId);
  assert.throws(()=>s.filmStage.save(p,a,{id:randomUUID(),partner:b,plan:fx.plan}),/original MP3/);
  assert.deepEqual(errors,[]);
});

test('several lines per speaker keep one face, priority, corrections and crew focus',async()=>{
  const {removeLine,detach}=await import('../src/figure/stage-voice.mjs');
  const {directLine}=await import('../src/figure/stage-dialogue.mjs');
  const source=randomUUID(),take=analyze(new Int16Array(perFrame*28).fill(3200)),sources=new Map([[source,take]]);
  const voice=(at,length,shape)=>({...voiceFor(source,at),length,keys:[[0,shape,79]]});
  const sound={a:voice(1,3,30),a2:voice(6,5,65),a3:voice(8,2,45),a4:voice(14,2,22),
    b:voice(2,1,21),b2:voice(7,4,75),b3:voice(15,3,63),b4:voice(21,4,98)};
  const plan={...coverage(true),sound,balance:'a'};
  assert.deepEqual(readStage(plan,true),plan);
  assert.throws(()=>readStage({...plan,sound:{...sound,a5:sound.a}},true));
  const missing={...sound};delete missing.a2;
  assert.throws(()=>readStage({...plan,sound:missing},true));
  const mix=voiceMix(sound,sources,26,'a');
  assert.deepEqual(Object.keys(mix.mouths),['a','b']);
  for(const [k,v] of Object.entries(sound))assert.deepEqual(mix.mouths[k[0]][v.at],v.keys[0].slice(1));
  assert.deepEqual(mix.mouths.a[5],[0,100]);
  assert.ok(mix.mouths.a[10][0]>0);
  const plain=voiceMix(sound,sources,26);
  assert.ok(mix.pcm[perFrame*7+1400]<plain.pcm[perFrame*7+1400]*.8);
  assert.equal(mix.pcm[perFrame*6+1500],plain.pcm[perFrame*6+1500]);
  directLine(plan,{control:'onsetA',value:1});
  assert.deepEqual([sound.a.at,sound.a2.at,sound.b.at],[2,6,2]);
  const stats={duration:576,peak:100};
  const note=dubBrief({plan,frames:576,shots:[{start:575}]},0,'A'.repeat(132),{a:stats,b:stats});
  assert.ok(note.length<=420&&!note.includes(source)&&note.includes('Direct A and B only'));
  assert.ok(!JSON.stringify(shotList(plan,true)).includes(source));
  removeLine(plan,'a2');
  assert.deepEqual([sound.a2.at,sound.a3.at,sound.a4],[8,14,undefined]);
  removeLine(plan,'b');
  assert.equal(plan.balance,'a');
  assert.equal(sound.b.at,7);
  detach(plan,'b');
  assert.equal(plan.balance,undefined);
  assert.deepEqual(Object.keys(sound),['a','a2','a3']);
  detach(plan,'a');
  assert.equal(plan.sound,undefined);
});

test('open eight private readings together, audition a reply and keep the full scene in the sound review',
  {skip:!browser,timeout:73000},async t=>{
  const {stageHost}=await import('./fixtures/stage-host.mjs');
  const {base,p,s,launch,cookie,libraryFiles}=await stageHost(t);
  const plan=coverage(true);
  plan.sound={};
  for(const [index,key] of ['a','b','a2','b2','a3','b3','a4','b4'].entries()){
    const bytes=Buffer.from(await waveBlob(new Int16Array(perFrame*6).fill(450+index*70),48000).arrayBuffer());
    const [pin]=await libraryFiles.retainGeneratedSet([{filename:'line.wav',bytes}],([file])=>[
      s.library.save(null,{title:'Private line '+(index+1),label:'Local',rights:'Synthetic'},file)
    ]);
    s.library.pin(p,pin.assetId,pin.versionId);
    plan.sound[key]=voiceFor(pin.versionId,12*index);
  }
  const {id,take}=s.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:randomUUID()});
  const url=base+'/actors/'+take+'/stage/';
  const page=await (await launch()).newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:new URL(url).origin}]);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',res=>{if(res.status()>=400)errors.push(res.status());});
  const at=k=>page.locator('[data-fs-'+k+']');
  page.setDefaultTimeout(13000);
  await page.goto(url+id);
  await at('tab="voices"').tap();
  await at('wave').waitFor();
  await at('speaker="b"').tap();
  assert.ok(await at('add-line').isDisabled());
  await at('performances').selectOption('b4');
  assert.equal(await at('time').inputValue(),'85');
  assert.equal(await at('line').inputValue(),plan.sound.b4.version);
  await at('main-line').tap();
  assert.equal(await at('performances').inputValue(),'b');
  assert.equal(await at('line').inputValue(),plan.sound.b4.version);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('save').tap();
  await page.waitForURL(u=>u.href.startsWith(url)&&u.href!==url+id);
  const saved=page.url().split('/').at(-1);
  const next=s.filmStage.open(p,take,saved);
  assert.deepEqual(next.plan.sound,{...plan.sound,b:plan.sound.b4,b4:plan.sound.b});
  assert.deepEqual(s.filmStage.open(p,take,id).plan.sound,plan.sound);
  await at('wave').waitFor();
  await at('tab="voices"').tap();
  await at('ask-sound').tap();
  await at('note').fill('Compare the first question with the final reply.');
  await at('prepare').tap();
  await page.waitForURL(/\/workspace\//u);
  const flow=page.url().split('/').at(-1);
  const brief=s.workflows.open(p,flow).plan.brief;
  assert.match(brief,/B f85/u);
  assert.ok(!brief.includes('Private line')&&!brief.includes(plan.sound.b4.version));
  await page.goto(url+saved+'/crew/'+flow);
  await page.locator('[data-sc-cue="b4"]').tap();
  assert.match(await page.locator('[data-sc-cue="b4"]').innerText(),/13/u);
  assert.deepEqual(errors,[]);
});
