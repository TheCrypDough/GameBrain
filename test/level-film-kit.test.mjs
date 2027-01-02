import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {studio} from './fixtures/scene-studio.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {assembleCinematics,assembleReturnCue,cinematicSource} from '../src/game-cinematics.mjs';
import {parseCaptions} from '../src/captions.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {challenge} from '../src/rule-lab/starter.mjs';
import {questLines} from '../src/quest/story.mjs';
import {sceneExample} from '../src/story-lab/scene.mjs';
import {rehearse} from '../src/quest/rehearse.mjs';

const run=promisify(execFile);
const godot=process.env.GAMEBRAIN_TEST_GODOT;
const video=process.env.GAMEBRAIN_TEST_FFMPEG;
const text='Wait for <the bell> & turn left.';
const captions=parseCaptions({label:'English',language:'en',cues:'00:00.000 --> 00:01.100\n'+text});
const sound={kind:'sound',label:'Turn left',sound:'knock'};
const mark={kind:'landmark',label:'The door',anchor:'middle-right'};

async function setup(t){
  const root=await mkdtemp(join(tmpdir(),'gb-native-film-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
  const webBuilds=createWebBuilds({storageDirectory:join(root,'builds')});
  const libraryFiles=createLibraryFiles({sourceDirectory:root,storageDirectory:join(root,'library')});
  const {other,send,store}=await studio(t,{webBuilds,libraryFiles,environmentScratchRoot:join(root,'scratch')});
  const p=store.createProject({title:'Private game',creator:'Studio',description:'Secret ending.',media:'game'});
  const base='/studio/projects/'+p;
  const target=id=>base+'/revisions/'+id+'/play/export?format=godot-film';
  const get=id=>store.revisionWebBuild(p,id).build;
  async function pin(file,render=true){
    if(!render)await writeFile(join(root,file),'bad video');
    else await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','testsrc2=size=160x90:rate=24',
      ...(file.endsWith('.webm')?['-c:v','libvpx-vp9']:['-f','lavfi','-i','sine=frequency=330','-c:v','libx264','-c:a','aac']),
      '-t','1.4','-threads','1',join(root,file)],{windowsHide:true,timeout:12000});
    const {assetId,versionId}=await libraryFiles.attach(file,source=>store.library.save(null,
      {title:'Private reel',label:'Unused tag',credit:'Private credit'},source));
    store.library.pin(p,assetId,versionId);
    return versionId;
  }
  async function film(genre,clip0,when0,when1){
    const data={...levelKind(genre).initial,...(genre==='quest'&&questLines(sceneExample))};
    const take=store.levels.save(p,{id:uuid(),workflow:null,previous:null,copied:null,data,sources:[]});
    const response=await send(base+'/levels/'+take.id+'/build',{data:JSON.stringify({label:'Private game '+genre})});
    if(response.status!==201)assert.fail(genre+' '+response.status+' '+(await response.text()).slice(-300));
    const {id}=await response.json();
    const build=get(id);
    const source=await cinematicSource(webBuilds,build);
    const fields={label:'Private revision',fingerprint:source.fingerprint,when0,clip0,...(when1&&{when1,clip1:clip0})};
    const save=movie=>store.addRevision(p,{label:uuid(),notes:'Private plan',destination:'browser'},null,null,movie);
    const scenes=new Map([[clip0,{durationSeconds:1.4,captions}]]);
    const first=await assembleCinematics({projectId:p,revisionId:id,build,source,fields,store,webBuilds,libraryFiles,scenes},
      (label,movie)=>save(movie));
    const cut=await assembleReturnCue(webBuilds,get(first),when1??when0,genre==='quest'?sound:mark,save);
    return {id,cut,take,data,path:target(cut)};
  }
  return {root,p,other,base,send,pin,film,target,get,store,webBuilds,libraryFiles};
}

test('only a signed-in owner can convert the saved level and bad footage never starts a ZIP',async t=>{
  const {send,pin,film,p,other,target}=await setup(t);
  const {id,path}=await film('life',await pin('private.webm',false),'morning');
  assert.equal((await send(path)).status,405);
  assert.equal((await send(path,{},false)).status,401);
  assert.equal((await send(path,{},true,'https://outside.invalid')).status,403);
  assert.equal((await send(path.replace(p,other),{})).status,404);
  assert.equal((await send(target(id),{})).status,409);
  const bad=await send(path,{});
  assert.equal(bad.status,409);
  assert.equal(bad.headers.get('content-disposition'),null);
});

async function readPack(response){
  if(response.status!==200)assert.fail(response.status+' '+(await response.text()).slice(-450));
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.get('content-type'),'application/zip');
  const files=new Map();
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  try{
    for await(const entry of zip.eachEntry()){
      assert.match(entry.fileName,/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.[a-z0-9]+$/u);
      files.set(entry.fileName,await buffer(await zip.openReadStreamPromise(entry)));
    }
  }finally{zip.close();}
  return files;
}

test('six native Rule Lab games carry saved films across skips and keep the race clock fair',
  {skip:!video,timeout:140000},async t=>{
  const {store,root,p,other,base,get,send,webBuilds,libraryFiles,pin,target}=await setup(t);
  const clip0=await pin('private-take.mp4');
  const scenes=new Map([[clip0,{durationSeconds:1.4,captions}]]);
  const cases={
    puzzle:[['A'],'first-switch','solved'],tactics:[['C1','confirm'],'exposed'],
    survival:[['buy','go','go','go'],'shortage'],squad:[['advance','recall-4'],'recall'],
    runmap:[['go','go','go','claim','go','unlock'],'unlock'],racing:[['A','gear','B','reset'],'rejoin']
  };
  for(const [key,[moves,when0,when1]] of Object.entries(cases)){
    const fields=challenge(key).game.settings;
    if(key==='puzzle')fields.wiring='111';
    const {id}=store.workflows.rules.start(p,{key,fields,request:uuid()});
    const result=await send(base+'/workspace/'+id+'/rules-build',{label:'Internal rule version '+key});
    if(result.status!==303)assert.fail(key+' '+result.status+' '+(await result.text()).slice(-448));
    const revisionId=store.workflows.ruleGames.built(p,id);
    assert.equal(store.workflows.ruleGames.source(other,revisionId),null);
    const build=get(revisionId);
    const source=await cinematicSource(webBuilds,build);
    const sceneFields={label:'Private film',fingerprint:source.fingerprint,when0,clip0,...(when1&&{when1,clip1:clip0})};
    const save=movie=>store.addRevision(p,{destination:'browser',label:uuid(),notes:'Private notes'},null,null,movie);
    const first=await assembleCinematics({projectId:p,revisionId,build,source,fields:sceneFields,store,webBuilds,libraryFiles,scenes},
      (label,movie)=>save(movie));
    const cut=await assembleReturnCue(webBuilds,get(first),when1??when0,key==='puzzle'?sound:mark,save);
    // A synthetic captioned render has no Content job behind the pin.
    // Unpin it and verify the download uses the movie saved in the build.
    const original=store.library.videoSource(p,clip0);
    store.library.unpin(p,clip0);
    const path=target(cut);
    assert.equal((await send(path,{},false)).status,401);
    assert.notEqual((await send(path.replace(p,other),{})).status,200);
    assert.ok((await (await send(base+'/revisions/'+cut+'/cinematics')).text()).includes('action="'+path+'"'));
    assert.equal((await send(target(revisionId),{})).status,409);
    const res=await send(path,{});
    if(res.status!==200)assert.fail(key+' '+res.status+' '+(await res.text()).slice(-570));
    store.library.pin(p,original.asset_id,clip0);
    assert.match(res.headers.get('content-disposition'),/-and-film\.zip/);
    const files=await readPack(res);
    const copied=JSON.parse(files.get('godot/rules.json'));
    assert.deepEqual(copied,{key,settings:fields});
    const rows=JSON.parse(files.get('godot/films.json'));
    assert.deepEqual(rows.map(row=>row.event),when1?[when0,when1]:[when0]);
    for(const row of rows)assert.deepEqual(row.captions,[[0,1100,text]]);
    assert.equal([...files.keys()].filter(name=>name.endsWith('.ogv')).length,1);
    if(key==='puzzle')assert.ok(files.get('godot/return-knock.wav').includes('RIFF'));
    const html=await send(path.replace('format=godot-film','format=html'));
    assert.ok(files.get('index.html').equals(Buffer.from(await html.arrayBuffer())));
    for(const [name,bytes] of files)for(const secret of [p,id,clip0,revisionId,root,'Private notes','private-take','Private credit'])
      assert.ok(!bytes.includes(Buffer.from(secret)),name+' leaked '+secret);
    if(!godot)continue;
    const dir=await mkdtemp(join(root,key+'-'));
    for(const [name,bytes] of files)if(name.startsWith('godot/')){
      assert.match(name,/^godot\/[A-Za-z0-9_-]+\.[a-z0-9]+$/u);
      await writeFile(join(dir,name.slice(6)),bytes);
    }
    const invoke=async args=>{
      const {stdout,stderr}=await run(godot,['--headless','--path',dir,...args],{windowsHide:true,timeout:18000});
      assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
      return stdout;
    };
    await invoke(['--import']);
    await writeFile(join(dir,'check.gd'),checkRules(moves,when0,when1));
    assert.match(await invoke(['--script','check.gd','--quit-after','1500']),/return-ok/);
    if(key==='puzzle'){
      assert.match(await invoke(['--script','smoke.gd','--quit-after','300']),/Starter game source opened/);
      await rm(join(dir,rows[0].file));
      await assert.rejects(run(godot,['--headless','--path',dir,'--script','smoke.gd','--quit-after','300'],
        {windowsHide:true,timeout:18000}),err=>err.code===1&&/saved film is missing/u.test(err.stderr));
    }
  }
});

function checkRules(moves,first,second){
  return `extends SceneTree
func _initialize():
    check.call_deferred()

func check():
    var main = load("res://Game.tscn").instantiate()
    root.add_child(main)
    var cinema = main.movies
    var target = {}
    for skip in [true, false]:
        main.restart()
        for move in ${JSON.stringify(moves)}:
            main._move(move)
        assert(paused and cinema.playing and cinema.current.event == "${first}")
        var last = main.play.state.duplicate(true)
        var count = main.play.count
        var expected = main.get_viewport().gui_get_focus_owner()
        assert(expected == cinema.pause_button)
        var then = main.started
        await create_timer(0.15).timeout
        assert(cinema.film.is_playing() and cinema.subtitles.visible and cinema.subtitles.text == "${text}")
        main._move("undo")
        main.restart()
        assert(main.play.count == count and main.play.state == last)
        if skip:
            cinema.done(true)
${second?`            assert(paused and cinema.playing and cinema.current.event == "${second}")
            cinema.done(true)
`:''}        else:
            var skipped = await cinema.returned
            assert(not skipped)
        assert(not paused and not cinema.playing and main.held == -1)
        assert(main.play.state == last and main.play.count == count)
        assert(cinema.marker.visible)
        var focus = main.get_viewport().gui_get_focus_owner()
        assert(focus == main.retry or focus.get_parent() == main.actions)
        if main.play.mode == "racing":
            assert(main.started - then >= (100 if skip else 900))
            main._move("B")
            assert(main.play.state.progress.index == 2 and not cinema.playing)
        if skip:
            target = main.play.state.duplicate(true)
        else:
            assert(main.play.state == target)
        main._move("undo")
        assert(not cinema.playing and not cinema.marker.visible)
    main.queue_free()
    await create_timer(0.18).timeout
    print("return-ok")
    quit()
`;
}

async function imported(t,real=false){
  const context=await setup(t);
  const {p,store,pin,get,webBuilds,libraryFiles,base}=context;
  const sourcePage='<head><title>Hidden game</title></head><body><script src="custom.js"></script></body>';
  const save=movie=>store.addRevision(p,{destination:'browser',label:'Secret version '+uuid(),notes:'Private notes'},null,null,movie);
  const id=await webBuilds.assemble([{path:'index.html',content:Buffer.from(sourcePage)},
    {path:'custom.js',content:Buffer.from('alert("This script must stay out")')}],save);
  const clip0=await pin('secret-original.webm',real);
  const build=get(id);
  const source=await cinematicSource(webBuilds,build);
  const event='Harbor.light-1',otherEvent='Bridge_up';
  const fields={label:'Unseen',fingerprint:source.fingerprint,when0:'custom',event0:event,clip0,
    when1:'custom',event1:otherEvent,clip1:clip0};
  const scenes=new Map([[clip0,{durationSeconds:1.4,captions}]]);
  const first=await assembleCinematics({projectId:p,revisionId:id,build,source,fields,store,webBuilds,libraryFiles,scenes},
    (_,movie)=>save(movie));
  const second=await assembleReturnCue(webBuilds,get(first),event,sound,save);
  const cut=await assembleReturnCue(webBuilds,get(second),otherEvent,mark,save);
  const target=base+'/revisions/'+cut+'/play/export?format=film-pack';
  return {...context,id,clip0,event,otherEvent,cut,target};
}

test('move only the named film events out of an imported game',async t=>{
  const {root,p,other,send,store,get,base,cut,target,id,clip0,event,otherEvent}=await imported(t);
  store.library.unpin(p,clip0);
  const menu=await send(base+'/revisions/'+cut+'/cinematics');
  assert.ok((await menu.text()).includes('action="'+target+'"'));
  assert.equal((await send(target)).status,405);
  assert.equal((await send(target,{},false)).status,401);
  assert.equal((await send(target,{},true,'https://outside.invalid')).status,403);
  assert.equal((await send(target.replace(p,other),{})).status,404);
  assert.equal((await send(target.replace(cut,id),{})).status,409);
  assert.equal((await send(target,{event:'other'})).status,400);

  const files=await readPack(await send(target,{}));
  const prefix='GameBrainFilm/';
  for(const [name,data] of files){
    for(const secret of [p,id,clip0,cut,get(cut).id,root,'Secret version','Private notes','Private reel','Hidden game',
      'custom.js','This script must stay out','secret-original','gamebrain:cue-ready'])
      assert.ok(!data.includes(Buffer.from(secret)),name+' contains '+secret);
  }
  assert.equal(files.size,9);
  assert.ok(files.get(prefix+'return-knock.wav').includes('RIFF'));
  const map=JSON.parse(files.get(prefix+'events.json'));
  assert.equal(map.version,1);
  const [a,b]=map.events;
  assert.equal(a.event,event);
  assert.equal(b.event,otherEvent);
  assert.equal(a.file,b.file);
  assert.equal(a.sha256,get(cut).cinematic.cues[0].sha256);
  assert.deepEqual(a.returnCue,{...sound,file:'return-knock.wav'});
  assert.deepEqual(b.returnCue,mark);
  assert.deepEqual(a.captions.lines,[{startMs:0,endMs:1100,text}]);
  assert.equal(a.captions.sha256,captions.sha256);
  assert.equal(files.get(prefix+a.file).toString(),'bad video');
  await writeFile(join(root,'builds',get(cut).id,'gb-cinematics',a.file),'another clip');
  const failed=await send(target,{});
  assert.ok(failed.status>=400);
  assert.equal(failed.headers.get('content-disposition'),null);
});

test('offline film pack plays, skips, tests the next input and runs in another browser game',
  {skip:!video||!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const {chromium}=await import('playwright-core');
  const {root,send,target,event,otherEvent}=await imported(t,true);
  const files=await readPack(await send(target,{}));
  await mkdir(join(root,'GameBrainFilm'));
  for(const [name,data] of files)await writeFile(join(root,name),data);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  try{
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true,offline:true});
    const errors=[];
    page.setDefaultTimeout(7000);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',request=>{if(!request.url().startsWith('file:'))errors.push('Non-local request')});
    await page.goto(pathToFileURL(join(root,'index.html')).href);
    assert.equal(await page.locator('#name').innerText(),event);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const play=page.locator('#play'),resume=page.locator('#resume');
    await play.tap();
    await page.locator('#gb-cinematic video').waitFor();
    await page.waitForFunction(()=>document.querySelector('#gb-cinematic video')?.textTracks[0]?.cues?.length===1);
    await page.locator('#gb-skip').tap();
    await resume.waitFor();
    assert.equal(await page.locator('#gb-return-cue').innerText(),'Turn left');
    assert.match(await page.locator('#skip').innerText(),/Waiting/u);
    await resume.tap();
    assert.match(await page.locator('#skip').innerText(),/received/u);
    await play.tap();
    await resume.waitFor();
    await resume.tap();
    assert.match(await page.locator('#watch').innerText(),/received/u);
    await page.locator('li button').nth(1).tap();
    assert.equal(await page.locator('#name').innerText(),otherEvent);
    assert.match(await page.locator('#watch').innerText(),/Waiting/u);
    await page.locator('li button').first().tap();
    assert.match(await page.locator('#watch').innerText(),/received/u);
    await writeFile(join(root,'game.html'),'<script src="GameBrainFilm/player.js"></script><button id="go">Take turn</button><output></output>'+
      '<script>go.onclick=async()=>document.querySelector("output").textContent=await GameBrainCinematics.play("Bridge_up")</script>');
    await page.goto(pathToFileURL(join(root,'game.html')).href);
    assert.equal(await page.evaluate(()=>window.GameBrainCinematics.play('bridge_up')),'unbound');
    await page.locator('#go').tap();
    await page.locator('#gb-skip').tap();
    assert.equal(await page.locator('output').textContent(),'skipped');
    assert.equal(await page.locator('#gb-return-cue').innerText(),'The door');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});

const unityPrefix='project/Assets/GameBrainFilm/';
const unityResource=unityPrefix+'Resources/GameBrainFilm/';

test('Unity desktop gets the exact custom events, a silent VP8 copy and a reusable component',
  {skip:!video,timeout:35000},async t=>{
  const {p,other,send,target,store,clip0,event,otherEvent,cut,base}=await imported(t,true);
  store.library.unpin(p,clip0);
  const path=target.replace('film-pack','unity-scenes');
  assert.equal((await send(path)).status,405);
  assert.equal((await send(path,{},false)).status,401);
  assert.equal((await send(path,{},true,'https://outside.invalid')).status,403);
  assert.equal((await send(path.replace(p,other),{})).status,404);
  assert.equal((await send(path,{name:'replacement'})).status,400);
  const page=await (await send(base+'/revisions/'+cut+'/cinematics')).text();
  assert.ok(page.includes('action="'+path+'"'));
  const files=await readPack(await send(path,{}));
  const {events}=JSON.parse(files.get(unityResource+'events.json'));
  assert.deepEqual(events.map(row=>row.name),[event,otherEvent]);
  for(const row of events){
    assert.equal(row.clip,1);
    assert.equal(row.language,'en');
    assert.deepEqual(row.lines,[{startMs:0,endMs:1100,text}]);
  }
  assert.deepEqual(events.map(row=>row.cue),[sound,mark]);
  assert.ok(files.get(unityResource+'return-knock.wav').includes('RIFF'));
  assert.equal([...files.keys()].filter(name=>name.endsWith('.webm')).length,1);
  const clip=files.get(unityResource+'clip-1.webm');
  assert.ok(clip.includes('V_VP8')&&!clip.includes('A_VORBIS'));
  for(const [name,bytes] of files){
    for(const word of [p,cut,clip0,'custom.js','Private notes','Secret version','Private reel','secret-original','EDITOR_VERSION'])
      assert.ok(!bytes.includes(Buffer.from(word)),name+' · '+word);
    if(name.startsWith(unityPrefix))assert.ok(!bytes.includes('UnityEditor'));
  }
  assert.match(files.get('project/ProjectSettings/ProjectVersion.txt').toString(),/^m_EditorVersion: 6000\./u);
  assert.ok(files.get('project/Assets/Demo/FilmDemo.cs').includes('cinema.TryPlay'));
  assert.ok(files.get('project/Assets/Editor/FilmProject.cs').includes('GameBrain/Open Film Player'));
  assert.ok(files.get(unityPrefix+'Runtime/GameBrainCinema.cs').includes('VideoTimeUpdateMode.UnscaledGameTime'));
  assert.ok(files.has(unityPrefix+'Runtime/FilmSession.cs'));
});

test('Unity exports audio from a saved level and exits once per accepted C# session',
  {skip:!video||!process.env.GAMEBRAIN_TEST_PWSH,timeout:35000},async t=>{
  const {root,pin,film,send}=await setup(t);
  const {path}=await film('quest',await pin('private.mp4'),'maker','arrive-tower');
  const files=await readPack(await send(path.replace('godot-film','unity-scenes'),{}));
  const clip=files.get(unityResource+'clip-1.webm');
  assert.ok(clip.includes('V_VP8')&&clip.includes('A_VORBIS'));
  await writeFile(join(root,'FilmSession.cs'),files.get(unityPrefix+'Runtime/FilmSession.cs'));
  await writeFile(join(root,'events.json'),files.get(unityResource+'events.json'));
  const script=`
$ErrorActionPreference='Stop'
Add-Type -Path ./FilmSession.cs
[GameBrain.Film.FilmCatalog]$data=Get-Content -LiteralPath ./events.json -Raw | ConvertFrom-Json
$exits=[Collections.Generic.List[string]]::new()
$done=[Action[GameBrain.Film.FilmExit]]{param($exit) $exits.Add($exit.ToString())}
$s=[GameBrain.Film.FilmSession]::new($data)
if($s.TryBegin('Maker',$done,0) -ne 'Unbound'){throw 'case'}
if($s.TryBegin('maker',$done,0) -ne 'Accepted'){throw 'start'}
if($s.TryBegin('arrive-tower',$done,1) -ne 'Busy'){throw 'interrupt'}
if($s.Current.CaptionAt(0) -cne '${text}' -or $s.Current.CaptionAt(1.1) -ne ''){throw 'caption'}
if($s.Stalled(0,0,$false) -or $s.Stalled(11,0,$false) -or !$s.Stalled(12,0,$false)){throw 'deadline'}
$s.Finish('Error')
$s.Finish('Ended')
if($s.TryBegin('arrive-tower',$done,14) -ne 'Accepted' -or $s.Current.cue.label -cne 'Turn left'){throw 'cue'}
if($s.Stalled(38,0,$true) -or $s.Stalled(41,0,$false)){throw 'pause'}
$s.Finish('Skipped')
$s.Finish('Error')
if($s.TryBegin('maker',$done,43) -ne 'Accepted'){throw 'again'}
$s.Finish('Ended')
if(($exits -join ',') -cne 'Error,Skipped,Ended' -or $null -ne $s.Current){throw 'return'}
'film-session-ok'
`;
  const {stdout}=await run(process.env.GAMEBRAIN_TEST_PWSH,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
    {cwd:root,windowsHide:true,timeout:15000});
  assert.ok(stdout.includes('film-session-ok'));
});

const unrealFilm='project/Plugins/GameBrainFilm/';
const unrealData=unrealFilm+'Resources/Scenes/';

test('Unreal gets a self-contained desktop plugin, two bindings and a separate example',
  {skip:!video,timeout:35000},async t=>{
  const {p,other,send,target,store,clip0,event,otherEvent,cut,base}=await imported(t,true);
  store.library.unpin(p,clip0);
  const path=target.replace('film-pack','unreal-scenes');
  assert.equal((await send(path)).status,405);
  assert.equal((await send(path,{},false)).status,401);
  assert.equal((await send(path,{},true,'https://outside.invalid')).status,403);
  assert.equal((await send(path.replace(p,other),{})).status,404);
  assert.equal((await send(path,{name:'switched'})).status,400);
  const page=await (await send(base+'/revisions/'+cut+'/cinematics')).text();
  assert.ok(page.includes('action="'+path+'"'));
  const files=await readPack(await send(path,{}));
  const {events}=JSON.parse(files.get(unrealData+'events.json'));
  assert.deepEqual(events.map(row=>row.name),[event,otherEvent]);
  for(const row of events){
    assert.equal(row.clip,1);
    assert.equal(row.language,'en');
    assert.deepEqual(row.lines,[{startMs:0,endMs:1100,text}]);
  }
  assert.deepEqual(events.map(row=>row.cue),[{kind:'sound',label:sound.label,tone:1},mark]);
  const wav=(await readPack(await send(target,{}))).get('GameBrainFilm/return-knock.wav');
  assert.deepEqual(files.get(unrealData+'cue-1.pcm'),wav.subarray(44));
  assert.equal([...files.keys()].filter(name=>name.endsWith('.webm')).length,1);
  const clip=files.get(unrealData+'clip-1.webm');
  assert.ok(clip.includes('V_VP8')&&!clip.includes('A_VORBIS'));
  for(const [name,bytes] of files){
    for(const word of [p,cut,clip0,'custom.js','Private notes','Secret version','Private reel','secret-original','EDITOR_VERSION'])
      assert.ok(!bytes.includes(Buffer.from(word)),name+' · '+word);
    if(name.startsWith(unrealFilm))assert.ok(!bytes.includes('FilmDemo'));
  }
  assert.deepEqual(JSON.parse(files.get('project/FilmDemo.uproject')).Plugins,[{Name:'GameBrainFilm',Enabled:true}]);
  assert.deepEqual(JSON.parse(files.get(unrealFilm+'GameBrainFilm.uplugin')).Plugins,[{Name:'WebMMedia',Enabled:true}]);
  assert.ok(files.get('project/Source/FilmDemo/FilmDemo.cpp').includes('Cinema->TryPlay'));
  const plugin=unrealFilm+'Source/GameBrainFilm/';
  assert.ok(files.get(plugin+'GameBrainFilm.Build.cs').includes('StagedFileType.NonUFS'));
  assert.ok(files.get(plugin+'Public/GameBrainCinema.h').includes('OnFilmReturned'));
  assert.ok(files.get(plugin+'Private/FilmOverlay.cpp').includes('Session::Visible'));
});

test('Unreal C++ session blocks through the release frame, times out and releases once',
  {skip:!video||!process.env.GAMEBRAIN_TEST_CXX,timeout:65000},async t=>{
  const {root,pin,film,send}=await setup(t);
  const {path}=await film('quest',await pin('private.mp4'),'maker','arrive-tower');
  const files=await readPack(await send(path.replace('godot-film','unreal-scenes'),{}));
  const clip=files.get(unrealData+'clip-1.webm');
  assert.ok(clip.includes('V_VP8')&&clip.includes('A_VORBIS'));
  await writeFile(join(root,'FilmSession.h'),files.get(unrealFilm+'Source/GameBrainFilm/Public/FilmSession.h'));
  await writeFile(join(root,'run.cpp'),`#include "FilmSession.h"
#include <cassert>
int main()
{
    GameBrainFilm::Session S;
    // A 5 by 2 pixel patch crosses the byte boundary without row padding.
    const unsigned char Ink[] = {0x41, 2};
    auto Hit = [&](double U, double V) {
        return S.OnInk(U, V, 10, 10, 3, 5, 5, 2, Ink, 2);
    };
    assert(Hit(.35, .55) && Hit(.45, .65) && Hit(.75, .65));
    assert(!Hit(.45, .55) && !Hit(.65, .65) && !Hit(.85, .65));
    assert(!Hit(-.1, .5) && !Hit(.35, 1) && !Hit(1, .5));
    assert(!S.OnInk(.35, .55, 10, 10, 3, 5, 5, 2, Ink, 1));
    assert(!S.OnInk(.35, .55, 10, 10, 3, 5, 5, 2, nullptr, 2));
    assert(!S.OnInk(.35, .55, 10, 10, -1, -1, 0, 0, nullptr, 0));
    assert(!S.Blocks(0) && S.Finish(0) == -1);
    assert(!S.Begin(-1, 0, 0) && !S.Begin(12, 0, 0));
    assert(S.Begin(1, 0, 0) && S.Blocks(0) && S.Current() == 1);
    assert(!S.Begin(2, 1, 1));
    assert(S.Visible(200, 1100, 0.2) && !S.Visible(200, 1100, 1.1));
    assert(!S.Stalled(1, 0, false) && S.Stalled(13, 0, false));
    assert(S.Finish(4) == 1 && S.Finish(4) == -1);
    assert(S.Blocks(4) && !S.Begin(0, 4, 13));
    assert(!S.Blocks(5) && S.Begin(0, 5, 14));
    assert(!S.Stalled(38, 0, true) && !S.Stalled(39, 0, false));
    assert(!S.Stalled(43, 0.5, false) && S.Finish(9) == 0);
    assert(S.Begin(11, 10, 45) && S.Finish(11) == 11 && !S.Playing());
    assert(!S.BeginChoice(11, 45) && S.BeginChoice(12, 46) && S.Opening());
    assert(!S.BeginChoice(13, 46) && S.MotionFrame(-1, 24, 48) == -1);
    assert(S.MotionFrame(1.0 / 24.0, 24, 48) == 1 && S.MotionFrame(2, 24, 48) == -1);
    assert(S.Select(true, 48) && S.Blocks(14) && S.Interactive() && !S.Opening());
    assert(!S.Select(false, 48) && !S.Stalled(49, 0, false));
    assert(S.Finish(15) == 1 && !S.Interactive() && S.Finish(15) == -1 && S.Blocks(15));
    assert(S.BeginChoice(16, 50) && S.Select(false, 52) && S.Finish(17) == 2);
    assert(S.BeginChoice(18, 53) && S.Finish(18) == 0 && !S.Select(true, 56));
}
`);
  const cxx=process.env.GAMEBRAIN_TEST_CXX;
  const exe=join(root,'check'+(process.platform==='win32'?'.exe':''));
  const args=/^cl(?:\.exe)?$/iu.test(basename(cxx))?
    ['/nologo','/std:c++20','/EHsc','/W4','/WX','run.cpp','/Fe:'+exe]:
    ['-std=c++20','-Wall','-Wextra','-Werror','run.cpp','-o',exe];
  await run(cxx,args,{cwd:root,timeout:35000,windowsHide:true});
  await run(exe,[],{cwd:root,timeout:7000,windowsHide:true});
});

test('an imported game can move its scenes into a different Godot project',
  {skip:!video||!godot,timeout:65000},async t=>{
  const {root,p,send,target,store,clip0,event,otherEvent,cut,base}=await imported(t,true);
  store.library.unpin(p,clip0);
  const path=target.replace('film-pack','godot-scenes');
  assert.equal((await send(path)).status,405);
  assert.equal((await send(path,{},false)).status,401);
  const page=await (await send(base+'/revisions/'+cut+'/cinematics')).text();
  assert.ok(page.includes('action="'+path+'"'));
  const files=await readPack(await send(path,{}));
  const name='GameBrainFilm/';
  const list=JSON.parse(files.get(name+'events.json'));
  assert.deepEqual(list.events.map(row=>row.event),[event,otherEvent]);
  assert.deepEqual(list.events[1].captions,[[0,1100,text]]);
  assert.equal([...files.keys()].filter(f=>f.endsWith('.ogv')).length,1);
  assert.ok(files.get(name+'clip-1.ogv').includes('theora'));
  assert.ok(files.get(name+'return-knock.wav').includes('RIFF'));
  const dir=join(root,'another-project');
  await mkdir(join(dir,'inside','scene'),{recursive:true});
  await writeFile(join(dir,'project.godot'),'config_version=5\n[application]\nconfig/name="Different project"\n');
  for(const [path,bytes] of files){
    for(const word of [p,cut,clip0,'custom.js','Secret version','Private reel','secret-original'])
      assert.ok(!bytes.includes(Buffer.from(word)),path+' · '+word);
    if(path.startsWith(name))await writeFile(join(dir,'inside','scene',path.slice(name.length)),bytes);
  }
  const invoke=async args=>{
    const {stdout,stderr}=await run(godot,['--headless','--path',dir,...args],{windowsHide:true,timeout:17000});
    assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
    return stdout;
  };
  await invoke(['--import']);
  await writeFile(join(dir,'check.gd'),`extends SceneTree
func _initialize() -> void:
    play.call_deferred()

func play() -> void:
    var movie = load("res://inside/scene/Player.gd").new()
    root.add_child(movie)
    assert(await movie.play("missing") == "unbound")
    paused = true
    assert(await movie.play("${event}") == "busy" and paused)
    paused = false
    assert(await movie.play("${event}") == "ended")
    assert(not paused and movie.marker.text == "Turn left")
    var press := InputEventKey.new()
    press.keycode = KEY_ESCAPE
    press.pressed = true
    create_timer(0.20).timeout.connect(func():
        assert(paused and movie.playing and movie.subtitles.visible and movie.subtitles.text == "${text}")
        assert(await movie.play("${event}") == "busy")
        root.push_input(press)
    )
    assert(await movie.play("${otherEvent}") == "skipped")
    assert(not paused and movie.marker.text.contains("The door"))
    await process_frame
    movie.bindings["${event}"].file = "clip-12.ogv"
    assert(await movie.play("${event}") == "error" and not paused)
    assert(movie.screen(["${otherEvent}"]) and paused)
    root.remove_child(movie)
    assert(not paused)
    movie.free()
    print("moved-scenes-ok")
    quit()
`);
  assert.match(await invoke(['--script','check.gd','--quit-after','800']),/moved-scenes-ok/);
});

const scenes=[
  ['quest','Quest','maker','arrive-tower','room.advance("maker")'],
  ['shooter','Course','pulse','light','room.pulse = true\n    room._physics_process(0.016)'],
  ['life','Home','morning',null,'room.advance(["Auto","Auto"])'],
  ['voxel','Island','light-1',null,`for action in room.profile.route:
        room.begin_move(int(action))
        if room.rules.target == 2:
            break`],
  ['stealth','Level','key',null,`room.rules.hero.merge(room.rules.center(int(room.data.tokens[0])),true)
    room._physics_process(0.016)`],
  ['scroll','Level','star',null,`for j in int(room.data.height):
        for i in int(room.data.columns):
            if room.rules.tile(i,j) == "*":
                room.rules.x = i+0.5
                room.rules.y = j+0.9
                break
    room._physics_process(0.016)`]
];

test('native movies follow the same committed moments, credits and saved bytes across six editable kits',
  {skip:!video,timeout:150000},async t=>{
  const {send,pin,film,p,base,root,get,store}=await setup(t);
  const mp4=await pin('private-shoot.mp4'),webm=await pin('silent.webm');
  for(const [genre,scene,event,next,act] of scenes){
    const clip=genre==='life'?webm:mp4;
    const {id,cut,path,take,data}=await film(genre,clip,event,next);
    const original=store.library.videoSource(p,clip);
    store.library.unpin(p,clip);
    const page=await (await send(base+'/revisions/'+cut+'/cinematics')).text();
    assert.ok(page.includes('action="'+path+'"'));
    const res=await send(path,{});
    if(res.status!==200)assert.fail(genre+' '+res.status+' '+(await res.text()).slice(-570));
    store.library.pin(p,original.asset_id,clip);
    assert.equal(res.headers.get('content-type'),'application/zip');
    assert.equal(res.headers.get('cache-control'),'no-store');
    const files=new Map();
    const zip=await yauzl.fromBufferPromise(Buffer.from(await res.arrayBuffer()),{strictFileNames:true});
    try{
      for await(const entry of zip.eachEntry()){
        const bytes=await buffer(await zip.openReadStreamPromise(entry));
        for(const secret of [p,id,clip,cut,take.id,get(cut).id,root,'Private credit','private-shoot','Private plan'])
          assert.ok(!bytes.includes(Buffer.from(secret)),entry.fileName+' · '+secret);
        files.set(entry.fileName,bytes);
      }
    }finally{zip.close();}
    const browser=await send(path.replace('format=godot-film','format=html'));
    assert.ok(files.get('index.html').equals(Buffer.from(await browser.arrayBuffer())));
    assert.equal([...files.keys()].filter(k=>k.endsWith('.ogv')).length,1);
    const ogv=files.get('godot/clip-1.ogv');
    assert.ok(ogv.includes('theora'));
    assert.equal(ogv.includes('vorbis'),genre!=='life');
    const {films}=JSON.parse(files.get('godot/course.json'));
    assert.deepEqual(films.map(x=>x.event),next?[event,next]:[event]);
    for(const row of films)assert.deepEqual(row.captions,[[0,1100,text]]);
    if(genre==='quest'){
      assert.ok(files.get('godot/return-knock.wav').includes('RIFF'));
      assert.deepEqual(films[1].returnCue,{kind:'sound',label:'Turn left',file:'return-knock.wav'});
    }else assert.deepEqual(films.at(-1).returnCue,mark);
    if(!godot)continue;
    const dir=await mkdtemp(join(root,genre+'-'));
    for(const [name,bytes] of files){
      if(!name.startsWith('godot/'))continue;
      assert.match(name,/^godot\/[A-Za-z0-9_-]+\.[a-z0-9]+$/u);
      await writeFile(join(dir,name.slice(6)),bytes);
    }
    const invoke=async args=>{
      const {stdout,stderr}=await run(godot,['--headless','--path',dir,...args],{windowsHide:true,timeout:18000});
      assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
      return stdout;
    };
    await invoke(['--import']);
    await writeFile(join(dir,'check.gd'),check(scene,event,act,data));
    assert.match(await invoke(['--script','check.gd','--quit-after','1000']),/film-ok/);
  }
});

function check(scene,event,act,data){
  const quest=scene==='Quest';
  const steps=quest?rehearse(data,'maker','second','decline').map(row=>row.key):[];
  return `extends SceneTree
func _initialize() -> void:
    call_deferred("play")

func key(code: Key) -> void:
    var press := InputEventKey.new()
    press.keycode = code
    press.pressed = true
    root.push_input(press)
    press.pressed = false
    root.push_input(press)

func play() -> void:
    var room = load("res://${scene}.tscn").instantiate()
    root.add_child(room)
    var movie = room.sounds.cinema
    ${act}
    assert(paused and movie.playing and movie.current.event == "${event}")
    await create_timer(0.18).timeout
    assert(movie.film.is_playing() and movie.subtitles.visible and movie.subtitles.text == "${text}")
    assert(movie.subtitles.size.x > root.get_visible_rect().size.x * 0.75)
    assert(movie.subtitles.size.y < root.get_visible_rect().size.y * 0.24)
    key(KEY_P)
    assert(movie.film.paused)
    key(KEY_C)
    assert(not movie.subtitles.visible)
    key(KEY_C)
    key(KEY_M)
    assert(movie.muted)
    key(KEY_M)
    key(KEY_ESCAPE)
${scene==='Course'?`    assert(paused and room.rules.tick == 1 and movie.current.event == "light")
    await create_timer(0.15).timeout
    assert(room.rules.tick == 1)
    key(KEY_ESCAPE)
    assert(room.rules.shots == 1)
`:''}    assert(not paused and not movie.playing)
${quest?`    var hud = room.get_node("HUD/Panel")
    for action in ${JSON.stringify(steps.slice(1,steps.indexOf('second')))}:
        hud.use(action)
    assert(movie.playing and not hud.cut_active and movie.current.event == "arrive-tower")
    var step = room.rules.m.steps
    key(KEY_ESCAPE)
    assert(not paused and room.rules.m.steps == step and room.rules.m.end == "")
    assert(hud.story.get_child(2).text.contains(room.rules.d.interlude.reminder))
    assert(hud.story.get_child(2).text.contains(room.rules.d.interlude.clue))
    assert(movie.marker.visible and movie.effect.playing)
    hud.use("replay")
    assert(movie.playing and not movie.marker.visible)
    var skipped = await movie.returned
    assert(not skipped and not paused and room.rules.m.steps == step)
    assert(hud.story.get_child(2).text.contains(room.rules.d.interlude.line))
    hud.use("second")
    assert(room.rules.m.end == "second" and room.rules.m.steps == step + 1)`:`    assert(movie.marker.visible and movie.marker.text.contains("The door"))`}
    movie.clear_cue()
    await create_timer(0.12).timeout
    print("film-ok")
    quit()
`;
}
