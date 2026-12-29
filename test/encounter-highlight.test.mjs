import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {initial,readEncounter} from '../src/encounter/rules.mjs';
import {signals} from '../src/figure/signals.mjs';
import {effectSetting,addEffect} from '../src/figure/stage-effects.mjs';
import {singleSound} from '../src/encounter/sounds.mjs';
import {replay} from '../src/encounter/replay.mjs';
import {clipTime,defaultClip,readClip,tickAt,frameAt,focusMoment} from '../src/encounter/clip.mjs';
import {clipAudio,soundEvents,wave} from '../src/encounter/clip-sound.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';

const config={...initial,warning:36,impact:10};
const data={rules:1,last:80,actions:[[30,'left'],[76,'counter']]};

test('cut, hold and slow a recording at a precise 60 Hz tick in a 30 fps movie',()=>{
  const clip={...defaultClip(80,31),first:24,freeze:6};
  assert.deepEqual(readClip(clip,80),clip);
  assert.deepEqual(clipTime(clip),{fps:30,width:1280,height:720,stride:2,keyFrame:4,frames:36,over:false});
  assert.deepEqual([0,1,3,4,10,11,35].map(i=>tickAt(clip,i)),[24,25,29,31,31,33,80]);
  assert.deepEqual([24,25,29,31,33,80].map(t=>frameAt(clip,t)),[0,1,3,4,11,35]);
  assert.equal(clipTime(defaultClip(0)).frames,3);
  assert.equal(clipTime({...defaultClip(500),speed:'quarter'}).over,true);
  const slow={...clip,speed:'quarter'};
  assert.equal(tickAt(slow,20),31);
  assert.equal(tickAt(slow,22),32);
  assert.equal(tickAt(slow,clipTime(slow).frames-1),80);
  assert.deepEqual(focusMoment(replay(config,data),31),{first:0,beat:31,last:80});
  for(const change of [{last:81},{beat:23},{beat:81},{beat:25.2},{format:'__proto__'},
    {speed:'false'},{freeze:'6'},{freeze:1},{overlay:'toString'},{sound:'file'},{path:'video'}]){
    assert.throws(()=>readClip({...clip,...change},80),/between/);
  }
});

test('action effects play once during a hold, mix in range and export a reproducible 48 kHz WAV',()=>{
  const run=replay(config,data),clip={...defaultClip(80,30),first:28,freeze:15};
  const events=soundEvents(clip,run);
  assert.deepEqual(events.filter(e=>e.name==='step'),[{name:'step',tick:30,frame:1}]);
  assert.ok(events.some(e=>e.tick===66&&e.frame===34));
  const samples=clipAudio(clip,run),soft=clipAudio({...clip,sound:'soft'},run);
  assert.equal(samples.length,1600*clipTime(clip).frames);
  assert.ok(samples.some(x=>Math.abs(x)>1000));
  assert.ok(samples.every((x,i)=>Math.abs(x)>=Math.abs(soft[i])&&Math.abs(x)<30000));
  assert.deepEqual(samples,clipAudio(clip,run));
  assert.ok(clipAudio({...clip,sound:'none'},run).every(x=>x===0));
  const bytes=Buffer.from(wave(samples));
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.equal(bytes.readUInt32LE(24),48000);
  assert.equal(bytes.readUInt32LE(40),samples.byteLength);
  assert.equal(bytes.length,samples.byteLength+44);
});

test('the guard sound uses the real window once and can be assigned by the film sound crew',()=>{
  assert.deepEqual(readEncounter(config),config);
  for(const signal of [null,42,'','toString','__proto__','http://studio',{}])
    assert.throws(()=>readEncounter({...config,signal}));
  for(const [signal,[label,length]] of Object.entries(signals)){
    const game=readEncounter({...config,signal});
    const {control,value}=effectSetting('fxSound','noise',label);
    const scene={format:'wide',shots:[{frames:48}]};
    addEffect(scene,0,new Map([[control,value]]));
    assert.equal(scene.cues[0].kind,signal);
    const pcm=singleSound(signal);
    assert.equal(pcm.length,length*2000);
    assert.ok(pcm.some(sample=>Math.abs(sample)>.15));
    assert.ok(pcm.every(sample=>Math.abs(sample)<1));
    const first=game.warning+30-game.guard;
    const clip={...defaultClip(80,first),freeze:15};
    const at=actions=>soundEvents(clip,replay(game,{...data,actions}),game).filter(e=>e.name===signal);
    const expected=[{name:signal,tick:first,frame:frameAt(clip,first)}];
    assert.deepEqual(at([]),expected);
    assert.deepEqual(at([[first,'guard']]),expected);
    assert.deepEqual(at([[first-1,'guard']]),[]);
    assert.notDeepEqual(clipAudio(clip,replay(config,data)),clipAudio(clip,replay(game,data),game));
  }
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('from a saved run to a vertical highlight, rough cut, exact source link and relocated copy',
  {skip:!browser,timeout:120000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-highlight-'));
  let app,close;
  t.after(async()=>{
    try{await app?.close();}finally{
      close?.();
      await rm(tmp,{recursive:true,force:true,maxRetries:3});
    }
  });
  const dir=join(tmp,'source'),to=join(tmp,'copy'),archive=join(tmp,'archive'),file=join(dir,'studio.sqlite');
  await mkdir(dir);
  openStudio(file).close();
  const prior=new DatabaseSync(file);
  prior.exec('DROP TABLE stage_choice; DROP TABLE stage_assignment; DROP TABLE performance_scene; DROP TABLE encounter_clip; PRAGMA user_version=190;');
  prior.close();
  const storageDirectory=join(dir,'library'),libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot:join(tmp,'print'),enabled:true});
  const s=openStudio(file),key=randomUUID();
  close=()=>s.close();
  const server=createStudioServer({store:s,accessKey:key,libraryFiles,filmPrinter,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  close=()=>{server.closeAllConnections();server.close();s.close();close=null;};
  const create=media=>s.createProject({title:'Private world',creator:'Studio',description:'Saved poses',media});
  const p=create('game'),q=create('film');
  const actor=s.actors.save(p,{id:randomUUID(),data:defaultFigure,design:null,previous:null,workflow:null}).id;
  const game={...config,signal:'steel'};
  const take=s.encounters.save(p,{id:randomUUID(),data:game,actor,previous:null,copied:null,workflow:null,sources:[]});
  const run=s.replays.save(p,take.id,{id:randomUUID(),data});
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0],[name,value]=cookie.split('=');
  const base=origin+'/studio/projects/'+p,url=base+'/encounters/'+take.id+'/runs/'+run,clips=url+'/clips';
  const post=(target,d,from=origin)=>fetch(target,{method:'POST',redirect:'manual',headers:{cookie,origin:from,accept:'application/json'},
    body:new URLSearchParams(d)});
  const submit={data:JSON.stringify({id:randomUUID(),clip:defaultClip(81)})};
  assert.equal((await post(clips,submit)).status,400);
  assert.equal((await post(clips.replace(p,q),submit)).status,404);
  assert.equal((await post(clips,submit,'https://example.org')).status,403);
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{url:origin,name,value}]);
  page.setDefaultTimeout(22000);
  await page.goto(url+'?tick=31');
  await page.locator('[data-replay]:not([inert])').waitFor();
  await page.locator('[data-er-highlight]').tap();
  await page.locator('[data-highlight]:not([inert])').waitFor();
  const at=k=>page.locator('[data-hl-'+k+']');
  const choose=(k,v)=>at('opt="'+k+'"').selectOption(v);
  const mark=(k,v)=>at('bound="'+k+'"').fill(String(v));
  assert.equal(await at('bound="beat"').inputValue(),'31');
  await mark('first',36);
  assert.equal(await at('save').isDisabled(),true);
  await mark('first',24);
  await mark('beat',33);
  assert.ok((await at('source').getAttribute('href')).endsWith('?tick=33'));
  await choose('format','portrait');
  await choose('overlay','timing');
  await choose('freeze','6');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const [download]=await Promise.all([page.waitForEvent('download'),at('wav').tap()]);
  const wav=await readFile(await download.path());
  await at('save').tap();
  await at('render').waitFor();
  const saved=page.url(),id=saved.split('/').at(-1),c=s.highlights.open(p,take.id,run,id);
  const action=verb=>post(saved,{action:verb});
  assert.equal(c.clip.beat,33);
  assert.equal(c.clip.format,'portrait');
  assert.deepEqual(wav,Buffer.from(wave(clipAudio(c.clip,replay(game,data),game))));
  assert.equal((await action('cut')).status,409);
  assert.equal(s.highlights.save(p,take.id,run,{id,clip:c.clip}),id);
  assert.throws(()=>s.highlights.save(p,take.id,run,{id,clip:defaultClip(80)}),/Already/);
  await at('render').tap();
  await page.locator('[data-hl-download]:not([hidden]),[data-hl-error]:not(:empty)').waitFor({timeout:85000});
  assert.equal(await at('error').textContent(),'');
  const movie=s.highlights.find(p,take.id,run,id);
  assert.equal(movie.pinned,1);
  assert.equal(s.highlights.find(q,take.id,run,id),null);
  const {streams:[video,audio]}=await inspectMedia(join(storageDirectory,movie.id),{formatWhitelist:'mov'});
  assert.deepEqual([video.width,video.height,video.frameRate,video.frameCount],[720,1280,'30/1',c.frames]);
  assert.deepEqual([audio.codec,audio.sampleRate,audio.channels],['aac',48000,1]);
  assert.equal((await (await action('print')).json()).id,movie.id);
  await choose('format','wide');
  assert.equal(await at('output').isVisible(),false);
  await at('reset').tap();
  assert.equal(await at('output').isVisible(),true);
  s.library.unpin(p,movie.id);
  assert.equal((await action('cut')).status,409);
  assert.equal((await (await action('pin')).json()).pinned,1);
  await at('cut').tap();
  await at('edit').waitFor();
  const cut=s.highlights.find(p,take.id,run,id).cut;
  assert.equal((await (await action('cut')).json()).cut,cut);
  await at('edit').tap();
  await page.waitForURL(base+'/content/cuts/'+cut);
  assert.equal(s.content.details(p,cut).sourceFrameRate,30);
  await page.getByRole('link',{name:/Source highlight/}).tap();
  await page.waitForURL(saved);
  await at('source').tap();
  await page.waitForURL(url+'?tick=33');
  assert.deepEqual(errors,[]);
  await page.close();close();
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    const kept=copy.highlights.find(p,take.id,run,id);
    assert.equal(kept.cut,cut);
    assert.equal(copy.content.details(p,cut).highlight.id,id);
    assert.deepEqual(copy.highlights.open(p,take.id,run,id).clip,c.clip);
    await createLibraryFiles({storageDirectory:join(to,'library')}).verify(kept);
  }finally{copy.close();}
});
