import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {writeFile,mkdir} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {quietEdges} from '../src/quest/reply-booth.mjs';
import {stereoGaps,speechWindow,frameMarks,lineMotion} from '../src/figure/stage-voice.mjs';
import {wave,hz} from '../src/sound-edit/mix.mjs';
import {gameSounds,soundEvents,cueEvents} from '../src/levels/sound-cues.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {firstTrack} from '../src/workspace/caption-text.mjs';
import {listenForHints,playEvents,listenForActions,stepWithFilm} from '../src/levels/film.mjs';
import {begin,step} from '../src/levels/physics.mjs';
import {initial,layout} from '../src/levels/track.mjs';

const draft=(data,sounds)=>({id:randomUUID(),workflow:null,previous:null,copied:null,data,sources:[],sounds});
const create=store=>store.createProject({media:'game',title:'First game',description:'Private world',creator:'Studio'});
async function setup(t,reading=false){
  const store=openStudio(':memory:'),p=create(store);
  const storageDirectory=await mkdtemp(join(tmpdir(),'gb-action-cue-'));
  t.after(()=>rm(storageDirectory,{recursive:true,force:true,maxRetries:3}));
  t.after(()=>store.close());
  const libraryFiles=createLibraryFiles({storageDirectory});
  const L=reading?Float32Array.from({length:hz*3},(_,i)=>Math.cos(i/23)*.3):
    Float32Array.from({length:hz/4},(_,i)=>Math.cos(i/23)*.6*Math.exp(-i/1200));
  const bytes=Buffer.from(wave({L,R:new Float32Array(L.length)}));
  const [mix]=await libraryFiles.retainGeneratedSet([{filename:'sound-edit.wav',bytes}],([file])=>
    [store.library.saveSoundEdit(p,{title:'Secret room',duration:L.length/hz},file)]);
  return {store,storageDirectory,libraryFiles,p,bytes,version:mix.versionId};
}
test('only accepted actions reach sound and a second real jump can sound again',t=>{
  const run=begin(initial,layout(initial)),hits=[];
  listenForActions(events=>hits.push(...events));
  t.after(()=>listenForActions(null));
  const advance=press=>stepWithFilm(step,run,{press,held:true});
  advance(true);advance(true);
  assert.deepEqual(hits,['jump']);
  for(let i=0;i<100&&!run.onFloor;i++)advance(false);
  advance(true);
  assert.deepEqual(hits,['jump','land','jump']);
});
test('action hints wait for the last clip and ignore interrupted assignments',async t=>{
  const shown=[],ended=[],clips=[];
  const player=globalThis.GameBrainCinematics={active:false,play(id){
    clips.push(id);player.active=true;
    return new Promise(resolve=>{player.resume=()=>{player.active=false;resolve();};});
  }};
  t.after(()=>{delete globalThis.GameBrainCinematics;listenForHints(null);});
  listenForHints(events=>shown.push(...events));
  const after=()=>ended.push(shown.length);
  assert.equal(playEvents(['star','won'],after,['collect','won']),true);
  player.resume();await Promise.resolve();
  assert.deepEqual(clips,['star','won']);
  assert.deepEqual(shown,[]);
  player.resume();await Promise.resolve();
  assert.deepEqual(shown,['collect','won']);
  assert.deepEqual(ended,[2]);
  assert.equal(playEvents(['checkpoint'],after),true);
  listenForHints(null);player.resume();await Promise.resolve();
  assert.deepEqual(ended,[2,2]);
});
test('six kinds of game preserve only assigned action hints, including forks and older clients',t=>{
  const store=openStudio(':memory:'),p=create(store),levels=store.levels;
  t.after(()=>store.close());
  for(const genre of ['scroll','stealth','shooter','quest','life','voxel']){
    const data=levelKind(genre).initial;
    const playHints=soundEvents(genre).map(([event])=>({event,text:'Next · '+event,ms:2350}));
    const body={...draft(data,[]),playHints};
    const first=levels.save(p,body);
    assert.equal(first.playHints.length,playHints.length);
    assert.deepEqual(levels.open(p,first.id),first);
    assert.deepEqual(levels.save(p,{...body,playHints:playHints.toReversed()}),first);
    for(const bad of [{text:' '},{text:'a\nb'},{text:'\ud800'},{text:'x'.repeat(121)},{ms:499},{ms:15001},{ms:601.2},{event:'unknown'},{key:'private'}])
      assert.throws(()=>levels.save(p,{...draft(data,[]),playHints:[{...playHints[0],...bad}]}),/one short hint/u);
    assert.throws(()=>levels.save(p,{...draft(data,[]),playHints:Array(2).fill(playHints[0])}));
    for(const fork of [true,false]){
      const next={...draft(data,[]),[fork?'copied':'previous']:first.id};
      assert.throws(()=>levels.save(p,next),{status:409});
      const saved=levels.save(p,{...next,playHints:[]});
      assert.equal(saved.playHints,undefined);
      assert.deepEqual(levels.open(p,first.id).playHints,first.playHints);
    }
  }
});
test('one screened line becomes an optional playable hint on a phone and offline without a sound pin',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {store,p,storageDirectory}=await setup(t),accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,missionDispatch:false,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/levels';
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  const tip=k=>page.locator('[data-hint-'+k+']'),lv=k=>page.locator('[data-lv-'+k+']');
  const words='Hold jump to stay in the air longer.';
  const game=store.levels.save(p,draft(initial,[]));
  await page.goto(url+'/'+game.id);
  await tip('edit').locator('summary').first().tap();
  await tip('import').locator('summary').tap();
  const track={...firstTrack(),mode:'hint',cues:[
    {key:'private-note',text:'Keep out of the game',start:0,end:2500},
    {key:'alternate-a',text:words,start:3200,end:6215}
  ]};
  const load=track=>tip('file').setInputFiles({name:'draft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(track))});
  await load(track);await tip('choice').selectOption('1');
  await tip('copy').tap();
  assert.equal(await tip('words').inputValue(),words);
  assert.equal(await tip('duration').inputValue(),'3.015');
  await lv('save').tap();
  assert.match(await lv('error').textContent(),/pending hint/u);
  await tip('test').tap();
  assert.equal(await tip('preview').textContent(),words);
  await tip('apply').tap();
  assert.equal(await tip('preview').textContent(),'');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await load({...track,hidden:'something else'});
  await tip('lines').waitFor({state:'hidden'});
  assert.equal(await tip('words').inputValue(),words);
  await lv('save').tap();
  await page.waitForURL(link=>link.href.startsWith(url+'/')&&!link.href.endsWith(game.id));
  const location=page.url();
  const take=store.levels.open(p,location.split('/').at(-1));
  assert.deepEqual(take.playHints,[{event:'jump',text:words,ms:3015}]);
  await tip('edit').locator('summary').first().tap();
  await tip('remove').tap();
  assert.equal(await lv('save').isEnabled(),true);
  await tip('words').fill(words);await tip('duration').fill('3.015');await tip('apply').tap();
  assert.equal(await lv('save').isEnabled(),false);
  await tip('edit').locator('summary').first().tap();
  async function play(){
    if(await lv('start').isVisible())await lv('start').tap();
    const jump=lv('pad="jump"');
    const before=await jump.boundingBox();
    await jump.evaluate(b=>b.click());
    await page.waitForFunction(()=>!document.querySelector('[data-hint-again]').disabled);
    assert.equal(await tip('live').textContent(),words);
    assert.deepEqual(await jump.boundingBox(),before);
    await tip('toggle').tap();
    assert.equal(await tip('live').textContent(),'');
    assert.equal(await tip('again').isDisabled(),true);
  }
  await play();
  const html=await page.request.get(location+'/play.html');
  assert.ok(html.ok(),String(html.status()));
  const body=await html.body();
  for(const secret of ['Keep out of the game','private-note','alternate-a','draft.json',accessKey,p])assert.equal(body.includes(secret),false);
  const path=join(storageDirectory,'jump.html');
  await writeFile(path,body);
  await page.goto(pathToFileURL(path).href);
  await play();
  assert.deepEqual(errors,[]);
});
test('six game types keep versioned cues and reject private source substitutions',async t=>{
  const {store,libraryFiles,p,bytes,version}=await setup(t);
  const other=create(store);
  for(const genre of ['scroll','stealth','shooter','quest','life','voxel']){
    const levels=store.levels;
    const data=levelKind(genre).initial;
    const cues=soundEvents(genre).slice(0,2).map(([event])=>({event,version,caption:'[Rustle]'}));
    const body=draft(data,cues);
    const saved=levels.save(p,body);
    assert.deepEqual(levels.open(p,saved.id),saved);
    const sound=await gameSounds(store,p,saved,libraryFiles,()=>{});
    assert.deepEqual(sound.clips,[bytes.toString('base64')]);
    assert.equal(sound.actions.length,2);
    assert.ok(!JSON.stringify(sound).includes(version));
    assert.throws(()=>levels.save(other,draft(data,cues)),{status:409});
    for(const bad of [{version:randomUUID()},{caption:'a\nb'},{event:'arbitrary'},{caption:null},{url:'file'}])
      assert.throws(()=>levels.save(p,draft(data,[{...cues[0],...bad}])));
    assert.throws(()=>levels.save(p,draft(data,cues.concat(cues))));
    const blank=draft(data,[]);blank.previous=saved.id;
    const {sounds,...old}=blank;
    assert.throws(()=>levels.save(p,old),{status:409});
    assert.equal(levels.save(p,blank).sounds,undefined);
  }
});
test('a sound is chosen on a phone, heard on a jump and carried to an offline game and engine kit',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {store,libraryFiles,p,bytes,version,storageDirectory}=await setup(t);
  const accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,libraryFiles,missionDispatch:false,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/levels';
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},
    body:new URLSearchParams({key:accessKey})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  await page.context().addCookies([{name,value,url:origin}]);
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{
    window.sounds=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      window.sounds.push([this.buffer.numberOfChannels,this.buffer.length,this.buffer.getChannelData(1).every(v=>v===0)]);
      return start.apply(this,args);
    };
  });
  const cue=k=>page.locator('[data-cue-'+k+']'),lv=k=>page.locator('[data-lv-'+k+']');
  await page.goto(url+'#action-sounds/'+version);
  await cue('choice').waitFor();
  await cue('reload').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-cue-reload]').disabled);
  await cue('assign').tap();
  assert.equal(await cue('choice').inputValue(),version);
  await cue('text').fill('[Boot leaves stone]');
  // Hold a preview across a visibility interruption. Even a response
  // that arrives after returning to the page must not start a voice.
  let release,intercept;
  const delayed=new Promise(done=>{release=done;});
  const started=new Promise(done=>{intercept=done;});
  await page.route('**/versions/'+version+'/preview',async route=>{
    intercept();await delayed;await route.continue();
  },{times:1});
  await cue('preview').tap();
  await started;
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  const done=page.waitForEvent('requestfinished',r=>r.url().endsWith('/'+version+'/preview'));
  release();await done;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.deepEqual(await page.evaluate(()=>window.sounds),[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await lv('save').tap();await lv('html').waitFor();
  const location=page.url(),take=store.levels.open(p,location.split('/').at(-1));
  assert.deepEqual(take.sounds,[{event:'jump',version,caption:'[Boot leaves stone]'}]);
  async function play(){
    await cue('power').tap();
    await page.waitForFunction(()=>document.querySelector('[data-cue-power]').getAttribute('aria-pressed')==='true');
    if(await lv('start').isVisible())await lv('start').tap();
    await lv('pad="jump"').evaluate(b=>b.click());
    await page.waitForFunction(()=>window.sounds.length>0);
    assert.equal(await cue('now').textContent(),'[Boot leaves stone]');
    assert.deepEqual(await page.evaluate(()=>window.sounds),[[2,12000,true]]);
  }
  await play();
  const read=async path=>page.request.get(location+'/'+path);
  const response=await read('play.html');assert.ok(response.ok(),String(response.status()));
  const html=await response.body();
  const zip=await yauzl.fromBufferPromise(await (await read('course.zip')).body());
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      const file=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
      for(const secret of [p,version,'Secret room',accessKey])assert.equal(file.includes(secret),false);
      files.set(entry.fileName,file);
    }
  }finally{zip.close();}
  assert.ok(files.get('index.html').equals(html));
  assert.ok(files.get('godot/cue-1.wav').equals(bytes));
  assert.equal(JSON.parse(files.get('godot/sounds.json')).actions[0].event,'jump');
  const path=join(storageDirectory,'play.html');
  await writeFile(path,html);
  await page.goto(pathToFileURL(path).href);
  await play();
  store.library.unpin(p,version);
  assert.equal((await read('play.html')).status(),409);
  await page.goto(location+'#action-sounds');
  assert.match(await cue('hint').textContent(),/missing/);
  await cue('choice').selectOption('');
  assert.equal(await lv('save').isEnabled(),true);
  assert.equal(await lv('html').isVisible(),false);
  assert.deepEqual(errors,[]);
});

test('Godot kits play the same stereo WAV and caption after a move, decision or hour',
  {skip:!process.env.GAMEBRAIN_TEST_GODOT,timeout:200000},async t=>{
  const {store,p,libraryFiles,version,storageDirectory}=await setup(t),accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,libraryFiles,missionDispatch:false,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},
    body:new URLSearchParams({key:accessKey})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  for(const [genre,scene,event,simulate,silent=false] of [
    ['scroll','Level','jump','room.pressed = true\n    room._physics_process(0.016)',true],
    ['scroll','Level','jump','room.pressed = true\n    room._physics_process(0.016)'],
    ['stealth','Level','pickup','room.rules.hero.merge(room.rules.center(int(room.data.tokens[0])),true)\n    room._physics_process(0.016)'],
    ['quest','Quest','maker','room.advance("maker")'],
    ['life','Home','morning','room.advance(["Auto","Auto"])'],
    ['voxel','Island','light-1','for action in room.profile.route:\n        room.begin_move(int(action))\n        if room.rules.target == 2:\n            break'],
    ['shooter','Course','fire','room.held = false\n    room.pulse = true\n    room._physics_process(0.016)']
  ])await t.test(silent?'hints without a mix':genre,async()=>{
    const game=draft(levelKind(genre).initial,silent?[]:[{version,event,caption:'[Sound on '+event+']'}]);
    if(genre==='quest')game.sounds.push({event:'say-refused',version,caption:'After refusal'});
    game.playHints=[{event,text:'Tip for '+event,ms:2345}];
    const take=store.levels.save(p,game);
    const result=await fetch(origin+'/studio/projects/'+p+'/levels/'+take.id+'/course.zip',{headers:{cookie}});
    assert.equal(result.status,200);
    const root=join(storageDirectory,silent?'only-hints':genre);
    await mkdir(root);
    const zip=await yauzl.fromBufferPromise(Buffer.from(await result.arrayBuffer()),{strictFileNames:true});
    try{
      for await(const entry of zip.eachEntry()){
        if(!entry.fileName.startsWith('godot/'))continue;
        const name=entry.fileName.slice(6);
        assert.match(name,/^[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/u);
        await writeFile(join(root,name),await buffer(await promisify(zip.openReadStream.bind(zip))(entry)));
      }
    }finally{zip.close();}
    const run=async args=>{
      const {stdout,stderr}=await promisify(execFile)(process.env.GAMEBRAIN_TEST_GODOT,
        ['--headless','--path',root,...args],{windowsHide:true,timeout:24000});
      assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
      return stdout;
    };
    await run(['--import']);
    if(silent){
      await writeFile(join(root,'Hint.gd'),`extends SceneTree
func _initialize() -> void:
    call_deferred("verify")

func verify() -> void:
    var room = load("res://${scene}.tscn").instantiate()
    root.add_child(room)
    assert(not room.data.has("sounds"))
    ${simulate}
    assert(room.sounds.hint.visible and room.sounds.hint.text == "Tip for ${event}")
    assert(not room.sounds.notice.visible)
    room.queue_free()
    await process_frame
    print("Hint on its own")
    quit()
`);
      assert.match(await run(['--quit-after','200','--script','Hint.gd']),/Hint on its own/u);
      return;
    }
    await writeFile(join(root,'Listen.gd'),`extends SceneTree
func _initialize() -> void:
    call_deferred("verify")

func verify() -> void:
    var room = load("res://${scene}.tscn").instantiate()
    root.add_child(room)
    var desk = room.sounds
    assert(not desk.enabled and desk.ready_to_play and desk.captions)
    var key := InputEventKey.new()
    key.pressed = true
    key.keycode = KEY_J
    root.push_input(key)
    assert(desk.enabled and desk.active.is_empty())
    key.keycode = KEY_K
    root.push_input(key)
    assert(not desk.captions)
    root.push_input(key)
    assert(desk.captions)
    if desk.kind in ["stealth","voxel"]:
        key.keycode = KEY_M
        var original: bool = room.map if desk.kind == "voxel" else room.sound
        root.push_input(key)
        assert((room.map if desk.kind == "voxel" else room.sound) != original)
        assert(desk.enabled)
        root.push_input(key)
    key.keycode = KEY_J
    ${simulate}
    assert(desk.notice.text == "[Sound on ${event}]")
    assert(desk.hint.visible and desk.hint.text == "Tip for ${event}")
    assert(absf(desk.hint_timer.wait_time - 2.345) < 0.001)
    key.keycode = KEY_H
    root.push_input(key)
    assert(not desk.hints_on and desk.enabled and desk.captions)
    desk.fire(["${event}"])
    assert(desk.hint.text == "H  Hints off")
    key.keycode = KEY_J
    var voice = desk.active["${event}"]
    assert(voice.playing and voice.stream.stereo and voice.stream.mix_rate == 48000)
    assert(absf(voice.stream.get_length() - 0.25) < 0.001)
    # Give the audio mixer a block before stopping the player.
    await create_timer(0.05).timeout
    root.push_input(key)
    assert(not desk.enabled and not voice.playing)
    ${genre==='quest'?`room.advance("decline")
    assert(not desk.active.has("say-refused"))
    var hud = room.get_node("HUD/Panel")
    hud.use("hear")
    assert(desk.enabled and desk.active["say-refused"].playing and desk.notice.text == "After refusal")
    assert(hud.portrait.speaker == desk.active["say-refused"])
    assert(hud.portrait.gaps.size() == 6 and hud.portrait.gaps[0] > 0)
    assert(hud.portrait.opening.scale.y > 0.02 and hud.portrait.lower.position.y < 0.0)
    hud.portrait.speak(desk.active["say-refused"],hud.portrait.gaps,[67,67,67,67,67,67])
    assert(is_equal_approx(hud.portrait.lips.scale.x,0.67) and hud.portrait.lips.scale.z > 1.0)
    hud.steady.button_pressed = true
    hud.portrait._process(0.0)
    assert(is_equal_approx(hud.portrait.opening.scale.y,0.02))
    assert(hud.portrait.lower.position == Vector3.ZERO and hud.portrait.lips.scale == Vector3.ONE)
    hud.steady.button_pressed = false
    var steps = room.rules.m.steps
    hud.use("hear")
    assert(steps == room.rules.m.steps)
    room.advance("accept")
    assert(not desk.active["say-refused"].playing)
    room.seek(2)
    assert(not desk.active["say-refused"].playing)
    room.seek(1)
    room.advance("decline")
    assert(desk.active["say-refused"].playing)
    desk.silence()`:''}
    room.queue_free()
    await process_frame
    await create_timer(0.12).timeout
    print("Sound event matched ${event}")
    quit()
`);
    const report=await run(['--quit-after','200','--script','Listen.gd']);
    assert.ok(report.includes('Sound event matched '+event));
  });
});

test('an isolated or opposite channel moves a mouth while pauses and silence stay closed',()=>{
  const R=Float32Array.from({length:20000},(_,i)=>i>=6000&&i<12000?.34:0);
  const quiet=new Float32Array(R.length);
  const frames=(a,b)=>{
    const bytes=Buffer.from(wave({L:a,R:b}));
    return stereoGaps(new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength));
  };
  const jaw=frames(quiet,R);
  assert.equal(jaw.length,10);
  assert.deepEqual(frames(R,quiet),jaw);
  assert.deepEqual(frames(R,R.map(v=>-v)),jaw);
  assert.equal(jaw[0],0);
  assert.ok(jaw[4]>85);
  assert.equal(jaw.at(-1),0);
  assert.ok(frames(quiet,quiet).every(v=>v===0));
});

test('nine reply recordings coexist with eight game effects while sharing the clip budget',async t=>{
  const {store,p,version,libraryFiles}=await setup(t),level=levelKind('quest').initial;
  const effects=soundEvents('quest').slice(0,8);
  const voices=cueEvents('quest').filter(([k])=>k.startsWith('say-'));
  const cues=[...effects,...voices].map(([event])=>({event,version,caption:''}));
  assert.throws(()=>store.levels.save(p,draft(level,cues)),/shared invitation/);
  const record=store.levels.save(p,draft({...level,inviteLine:'Trade a gift for a guide.'},cues));
  assert.equal(record.sounds.length,17);
  const published=await gameSounds(store,p,record,libraryFiles,()=>{});
  assert.equal(published.clips.length,1);
  assert.equal(published.actions.length,17);
  assert.ok(!JSON.stringify(published).includes(version));
  assert.throws(()=>store.levels.save(p,draft(level,soundEvents('quest').slice(0,9).map(([event])=>({event,version,caption:''})))));
  assert.throws(()=>store.levels.save(p,draft(levelKind('life').initial,cues.slice(-1))));
});

test('a quest voice stays with its words, waits for the ending and never speaks on rewind',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:55000},async t=>{
  const {store,p,version,libraryFiles,storageDirectory}=await setup(t,true),accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,libraryFiles,missionDispatch:false}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/levels';
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.addInitScript(()=>{
    window.started=0;
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){window.started++;return start.apply(this,args);};
  });
  const q=k=>page.locator('[data-q-'+k+']'),lv=k=>page.locator('[data-lv-'+k+']'),cue=k=>page.locator('[data-cue-'+k+']');
  const act=k=>q('action="'+k+'"').tap();
  const sounds=()=>page.evaluate(()=>window.started);
  await page.goto(url+'?genre=quest');
  await q('direct').locator('summary').tap();
  await q('cue').selectOption('refused');
  await q('cue').selectOption('invite');
  await q('mix').selectOption(version);
  assert.equal(await q('mix').inputValue(),'');
  await q('share-price').tap();
  await q('mix').selectOption(version);
  assert.equal(await q('mix').inputValue(),version);
  await q('natural').tap();
  assert.ok(await q('match').isHidden());
  await q('mix').selectOption('');
  await q('cue').selectOption('refused');
  const original=await q('spoken').inputValue();
  await q('mix').selectOption(version);
  await q('expression').selectOption('still');
  await q('try-face').waitFor();
  const capture=k=>q(k).evaluate(c=>c.toDataURL());
  const silent=await capture('try-face');
  assert.ok(silent.length>5000);
  async function talking(k){
    await page.waitForFunction(({k,silent})=>document.querySelector('[data-q-'+k+']').toDataURL()!==silent,{k,silent},{timeout:6000});
  }
  await q('audition').tap();
  await talking('try-face');
  assert.equal(await q('count').innerText(),'Turn 0');
  await q('audition').tap();
  await page.waitForFunction(s=>document.querySelector('[data-q-try-face]').toDataURL()===s,silent);
  await page.evaluate(()=>{window.started=0;});
  assert.equal(await cue('event').inputValue(),'say-refused');
  await act('maker');await act('decline');
  assert.equal(await sounds(),0);
  await q('hear').tap();
  await page.waitForFunction(()=>window.started===1);
  await talking('face');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(s=>document.querySelector('[data-q-face]').toDataURL()===s,silent);
  assert.equal(await q('count').innerText(),'Turn 2');
  await act('accept');await q('back').tap();
  assert.equal(await sounds(),1);
  await q('spoken').fill('Perhaps tomorrow.');
  assert.ok(await q('hear').isHidden());
  assert.ok(await q('match').isVisible());
  assert.match(await cue('stale').innerText(),/omitted/);
  await q('spoken').fill(original);
  assert.ok(await q('match').isHidden());
  assert.ok(await q('hear').isVisible());
  await q('spoken').fill('Perhaps tomorrow.');
  await q('match').tap();
  await q('cue').selectOption('first');
  await q('mix').selectOption(version);
  await q('cue').selectOption('second');
  assert.equal(await q('mix').inputValue(),'');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await lv('save').tap();await lv('html').waitFor();
  const id=page.url().split('/').at(-1),take=store.levels.open(p,id);
  assert.deepEqual(take.sounds.map(r=>r.event),['say-first','say-refused']);
  const [download]=await Promise.all([page.waitForEvent('download'),lv('html').tap()]);
  const file=join(storageDirectory,'voice.html');
  await download.saveAs(file);
  const html=await readFile(file,'utf8');
  assert.ok(!html.includes(version)&&!html.includes('Secret room'));
  await q('direct').locator('summary').tap();
  await q('cue').selectOption('refused');await q('spoken').fill('Another version');
  await lv('save').tap();
  await page.waitForURL(next=>!next.pathname.endsWith(id));
  const versionTwo=store.levels.open(p,page.url().split('/').at(-1));
  assert.deepEqual(versionTwo.sounds.map(r=>r.event),['say-first']);
  await page.context().setOffline(true);await page.goto(pathToFileURL(file).href);
  await cue('power').tap();
  await cue('power').filter({hasText:'sounds on'}).waitFor();
  await page.evaluate(()=>{
    window.GameBrainCinematics={active:false,play(event){
      if(event!=='decline')return;
      this.active=true;
      return new Promise(resolve=>{window.played=()=>{this.active=false;resolve('ended');};});
    }};
  });
  await act('maker');await act('decline');
  assert.equal(await q('line').innerText(),'Perhaps tomorrow.');
  assert.equal(await sounds(),0);
  await page.evaluate(()=>window.played());
  assert.equal(await sounds(),1);
  for(const key of ['go1','gather','go3','recruit','go4','guide','go5','first','go3'])await act(key);
  assert.equal(await sounds(),1);
  await page.evaluate(()=>{
    const cinema={active:false,play(event){
      if(event!=='arrive-town')return;
      this.active=true;
      return new Promise(resolve=>{window.skipVisit=()=>{this.active=false;resolve('skipped');};});
    }};
    window.GameBrainCinematics=cinema;
  });
  await act('go0');
  assert.equal(await sounds(),1);
  await page.evaluate(()=>window.skipVisit());
  assert.equal(await sounds(),2);
  await act('claim');await q('back').tap();
  assert.equal(await sounds(),2);
  await q('branch').tap();await act('second');await act('go3');await act('go0');
  await page.evaluate(()=>window.skipVisit());
  assert.equal(await sounds(),2);
  assert.deepEqual(errors,[]);
});

test('quiet-end selection keeps breaths, a long pause and the last word',()=>{
  const pcm=new Int16Array(hz*3);
  assert.equal(quietEdges(pcm),null);
  pcm.fill(4);
  pcm.fill(-22000,480*30,480*50);pcm.fill(840,480*201,480*213);
  assert.deepEqual(quietEdges(pcm),[20,231]);
  pcm.fill(-105);
  assert.deepEqual(quietEdges(pcm),[0,300]);
});

test('record, trim and assign a take at the reply without uploading a discarded pass',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:60000},async t=>{
  const {store,p,version,libraryFiles,storageDirectory}=await setup(t),accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,libraryFiles,missionDispatch:false}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/levels';
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,
    args:['--enable-unsafe-swiftshader','--use-fake-device-for-media-stream']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(11000);
  await page.context().grantPermissions(['microphone'],{origin});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],uploads=[];
  page.on('pageerror',error=>errors.push(String(error)));
  page.on('request',r=>{if(r.method()==='POST')uploads.push(r.url());});
  await page.addInitScript(()=>{
    const ask=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.streams=[];
    navigator.mediaDevices.getUserMedia=async config=>{
      if(config.video||!config.audio)throw Error('Expected only a microphone');
      const stream=await ask(config);
      window.streams.push(stream);
      return stream;
    };
  });
  const q=k=>page.locator('[data-q-'+k+']'),lv=k=>page.locator('[data-lv-'+k+']');
  const launch=await page.goto(url+'?genre=quest');
  assert.match(launch.headers()['permissions-policy'],/microphone=\(self\), camera=\(\)/);
  await q('direct').locator('summary').tap();await q('cue').selectOption('refused');
  await q('spoken').fill('Come back before the lamps go out.');
  await q('mix').selectOption(version);
  await q('booth').tap();
  assert.equal(await q('script').locator('p').innerText(),'Come back before the lamps go out.');
  assert.equal(await page.evaluate(()=>window.streams.length),0);
  await q('mic-begin').tap();
  await q('mic-state').filter({hasText:'Get ready'}).waitFor();
  await q('mic-stop').tap();
  await q('mic-begin').waitFor();
  for(let i=0;i<2;i++){
    await q('mic-begin').tap();
    await page.waitForFunction(()=>parseFloat(document.querySelector('[data-q-mic-time]').textContent)>=1.1);
    await q('mic-stop').tap();await q('take').waitFor();
    assert.ok(await page.evaluate(()=>window.streams.every(s=>!s.active)));
    if(i===0){
      await page.keyboard.press('Escape');
      assert.ok(await q('studio').isVisible());
      await q('redo').tap();
      assert.equal(await q('mix').inputValue(),version);
    }
  }
  await q('quiet-ends').tap();
  await q('in').fill('0.20');await q('out').fill('0.90');
  await q('take-title').fill('Keeper · the lamps');
  assert.ok(await q('studio').evaluate(d=>d.scrollWidth<=d.clientWidth));
  assert.equal(await q('length').innerText(),'0.70 s');
  await q('hear-take').tap();
  await q('hear-take').filter({hasText:'Play with face'}).waitFor();
  const [download]=await Promise.all([page.waitForEvent('download'),q('wav').tap()]);
  const file=join(storageDirectory,'trimmed.wav');
  await download.saveAs(file);
  const bytes=await readFile(file);
  assert.equal(bytes.length,44+hz*4*.7);
  assert.deepEqual(uploads,[]);
  await q('pin-voice').tap();
  await q('studio').waitFor({state:'hidden'});
  assert.equal(uploads.length,1);
  const id=await q('mix').inputValue();
  assert.ok(id&&id!==version);
  assert.equal(store.filmStage.voice(p,id).size,bytes.length);
  assert.equal(await q('time').textContent(),'');
  assert.equal(await q('count').innerText(),'Turn 0');
  assert.equal(await q('direct').locator('.qr-reading').isVisible(),true);
  await lv('save').tap();await lv('html').waitFor();
  const take=store.levels.open(p,page.url().split('/').at(-1));
  assert.deepEqual(take.sounds,[{event:'say-refused',version:id,caption:''}]);
  const result=await gameSounds(store,p,take,libraryFiles,()=>{});
  assert.equal(result.clips[0],bytes.toString('base64'));
  assert.deepEqual(errors,[]);
});

test('lip shapes follow only the chosen interval and fall back to energy past the last timed picture',()=>{
  const L=Float32Array.from({length:16000},()=>.4);
  const raw=Buffer.from(wave({L,R:L})),view=new DataView(raw.buffer,raw.byteOffset,raw.length);
  const marks='aaapuuuee';
  const clip=speechWindow(marks,4800,16000);
  assert.equal(frameMarks(clip,0,16000),'apuuuee');
  assert.equal(frameMarks(clip,480,14400),'puuuee');
  assert.equal(frameMarks(clip,960,4800),'puu');
  assert.equal(frameMarks(clip,960,300),'a');
  assert.equal(speechWindow(marks,18000,4800),undefined);
  const {opening,width}=lineMotion(view,clip);
  assert.equal(opening.length,8);
  assert.equal(opening[1],0);
  assert.equal(width[3],66);
  assert.equal(width[6],111);
  assert.equal(opening[7],stereoGaps(view)[7]);
  assert.deepEqual(lineMotion(view),{opening:stereoGaps(view)});
});
