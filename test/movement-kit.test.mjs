import test from 'node:test';
import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {motionTools} from '../src/bloodshot/direct.mjs';
import {wave} from '../src/bloodshot/pose-take.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {capturedGesture,retargetGesture} from '../src/figure/retarget.mjs';
import {previewSettings} from './fixtures/bloodshot.mjs';
import {stageProfile} from '../src/figure/stage-style.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {movementProfile} from '../src/figure/game-kit.mjs';

const godot=process.env.GAMEBRAIN_TEST_GODOT;
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('the gesture reader refuses non-solver bytes',async()=>{
  await assert.rejects(retargetGesture(Buffer.from('not an animation')),/pinned actor/u);
});

for(const [capture,styled] of [[false,false],[false,true],[true,false]])test(styled?
  'the exact earlier look travels with the actor, course and poses without leaking project references':capture?'a pinned performance replaces the wave only on the requested export':
  'a private actor produces a self-contained movement kit with the same stride and no project identifiers',
  {skip:capture&&!previewSettings.executable,timeout:110000},async t=>{
  const s=openStudio(':memory:');
  const key=randomUUID();
  const project=()=>s.createProject({title:'Private project',creator:'Studio',description:'Private context',media:'film'});
  const p=project(),q=project();
  const data={...defaultFigure,suit:capture?'rally':'solar',body:'compact',power:115,tempo:140,travel:true,motion:'run',name:'Secret </script><i>private'};
  const take=s.actors.save(p,{id:randomUUID(),data,design:null,previous:null,workflow:null});
  const home=await mkdtemp(join(tmpdir(),'gb-gesture-'));
  t.after(()=>rm(home,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:join(home,'assets')});
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,libraryFiles,
    ...capture&&motionTools({libraryFiles,scratchRoot:join(home,'scratch'),...previewSettings})}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  let url=origin+'/studio/projects/'+p+'/actors/'+take.id+'/game/moves.zip';
  assert.equal((await fetch(url,{redirect:'manual'})).status,303);
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const headers={cookie:login.headers.get('set-cookie').split(';')[0]};
  assert.equal((await fetch(url.replace(p,q),{headers})).status,404);
  assert.equal((await fetch(url+'?name=Secret',{headers})).status,400);
  let gesture,version,film,cast;
  if(capture){
    const post=async fields=>{
      const res=await fetch(origin+'/studio/projects/'+p+'/content/motion/perform',{method:'POST',headers:{...headers,origin},
        body:new URLSearchParams({take:JSON.stringify(wave()),style:'steady',...fields})});
      assert.ok(res.ok,String(res.status));
      return res.json();
    };
    const fit=await post({});
    version=(await post({keep:fit.digest,title:'Private gesture'})).versionId;
    ({gesture}=await capturedGesture(s,p,version,libraryFiles,()=>{}));
    assert.equal(gesture.frames,72);
    assert.equal(gesture.rows.length,73);
    const range=url.replace('/moves.zip','');
    url+='?performance='+version;
    const practice=url.replace(take.id,'practice').replace('/moves.zip','');
    const page=await(await fetch(practice,{headers})).text();
    assert.match(page,/Play your gesture/u);
    assert.ok(page.includes(range.slice(origin.length)+'?performance='+version));
    assert.equal((await fetch(practice.replace(p,q),{headers})).status,409);
    assert.equal((await fetch(url+'&performance='+version,{headers})).status,400);
    const original=await(await fetch(range,{headers})).text();
    assert.match(original,/Private gesture/u);
    assert.doesNotMatch(original,/data-gesture="/u);
    assert.match(page,/data-film-gesture/u);
    const path=range+'/film';
    cast=(at=path,fields={performance:version})=>fetch(at,{method:'POST',headers:{...headers,origin},
      body:new URLSearchParams(fields),redirect:'manual'});
    assert.equal((await fetch(path,{headers})).status,405);
    assert.equal((await cast(path.replace(p,q).replace(take.id,'practice'))).status,409);
    assert.equal((await cast(path,{performance:version,from:'other'})).status,400);
    const pin=await cast();
    assert.equal(pin.status,303);
    film=origin+pin.headers.get('location');
    assert.ok(film.startsWith(origin+'/studio/projects/'+p+'/film-stage?gesture='));
    const filmId=new URL(film).searchParams.get('gesture');
    assert.notEqual(filmId,version);
    assert.equal(s.library.gestureModel(p,filmId).filename,'gesture.glb');
    assert.equal((await cast()).headers.get('location'),pin.headers.get('location'));
    assert.equal(s.library.projectAssets(p).length,2);
    assert.equal((await fetch(film.replace(p,q),{headers})).status,409);
    assert.equal((await fetch(film.replace(filmId,version),{headers})).status,409);
    const open=await fetch(film,{headers});
    assert.equal(open.status,200);
    assert.match(await open.text(),/Room to move/u);
    assert.equal(s.actors.open(p,take.id).data.motion,'run');
    const home=await(await fetch(origin+'/studio/projects/'+p,{headers})).text();
    assert.ok(home.includes(pin.headers.get('location')));
    assert.ok(home.includes(practice.slice(origin.length)));
  }
  let look,style;
  if(styled){
    const adopt=(id,primary,base=null)=>s.looks.save(id,{action:'adopt',source:null,base,
      look:{...startingLook(primary),name:'Private palette',direction:'Private style direction'}});
    const saved=adopt(p,'ink'),other=adopt(q,'anime');
    look=saved.active;
    style=stageProfile('project',look);
    adopt(p,'realism',saved.base);
    assert.equal((await fetch(url+'?fitting='+other.active.id,{headers})).status,404);
    assert.equal((await fetch(url+'?fitting=project',{headers})).status,404);
    assert.equal((await fetch(url+'?fitting=cartoon&fitting=ink',{headers})).status,400);
    url+='?fitting='+look.id;
    const game=await(await fetch(url.replace('/moves.zip',''),{headers})).text();
    assert.match(game,/Project look · v1/);
    assert.doesNotMatch(game,/Private style direction/);
    assert.ok(game.includes('moves.zip?fitting='+look.id));
  }
  const response=await fetch(url,{headers});
  assert.equal(response.headers.get('content-type'),'application/zip');
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const dir=await mkdtemp(join(tmpdir(),'gb-movement-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const names=['README.md','index.html','godot/project.godot','godot/Player.glb','godot/Range.tscn',
    'godot/movement.json','godot/Range.gd','godot/Controller.gd','godot/garden.json','godot/Garden.gd',
    ...styled?['godot/LevelColors.gd','godot/LevelColors.gdshader']:[]];
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.ok(names.includes(name)&&!files.has(name));
      const bytes=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
      for(const secret of [key,p,take.id,take.performance,...styled?[look.id,'Private palette','Private style direction']:[],...capture?[version,'Private gesture']:[],'Private project','Private context','Secret </script>',process.cwd()]){
        assert.equal(bytes.includes(Buffer.from(secret)),false,name);
      }
      files.set(name,bytes);
      await mkdir(dirname(join(dir,name)),{recursive:true});
      await writeFile(join(dir,name),bytes);
    }
  }finally{zip.close();}
  assert.equal(files.size,names.length);
  const profile=JSON.parse(files.get('godot/movement.json'));
  assert.deepEqual(profile,movementProfile(data,gesture,style));
  assert.match(profile.lights.rim,/^[0-9a-f]{6}$/u);
  const yard=JSON.parse(files.get('godot/garden.json'));
  const pots=yard.find(g=>g.layer==='near'&&g.shape==='pot'&&!g.glow);
  assert.deepEqual(pots.items.map(p=>[p[1],p[3]]),profile.course.islands);
  assert.ok(yard.length<16&&yard.some(g=>g.layer==='outside'&&g.shape==='peak'));
  assert.ok(yard.every(g=>g.items.every(([color,...values])=>/^[0-9a-f]{6}$/u.test(color)&&
    values.length===7&&values.every(Number.isFinite))));
  if(styled){
    assert.deepEqual(profile.levelColors.palette,look.look.palette);
    assert.equal(profile.poseStep,2);
    assert.equal(profile.levelColors.texture,'hatch');
    for(const k of ['ink','grid','glow','grain'])assert.equal(profile.levelColors[k],look.look.grade[k]);
  }
  if(capture){
    assert.equal(profile.clips.greet.captured,true);
    assert.equal(profile.clips.greet.seconds,3);
    s.library.unpin(p,version);
    assert.equal((await cast()).status,409);
    assert.equal((await fetch(film,{headers})).status,200);
    assert.equal((await fetch(url,{headers})).status,409);
    assert.equal((await fetch(url.replace('moves.zip','moves.glb'),{headers})).status,409);
  }
  assert.deepEqual(Object.keys(profile.clips),['still','walk','run','jump','greet','guard']);
  assert.equal(files.get('godot/Player.glb').toString('utf8',0,4),'glTF');
  const page=files.get('index.html').toString('utf8');
  assert.match(page,/Content-Security-Policy/u);
  assert.match(page,/Permission is hereby granted/u);
  assert.doesNotMatch(page,/\/studio\/projects|data-game-kit|data-game-model|<script[^>]+src=/u);

  await t.test('play the file offline with no leaks or external loads',{skip:!browser},async()=>{
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    try{
      const tab=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
      const errors=[],loads=[];
      tab.on('pageerror',error=>errors.push(error.message));
      tab.on('request',req=>loads.push(req.url()));
      const path=pathToFileURL(join(dir,'index.html')).href;
      await tab.context().setOffline(true);
      tab.setDefaultTimeout(12000);
      await tab.goto(path);
      const el=k=>tab.locator('[data-game-'+k+']');
      await el('count').filter({hasText:'Gold'}).waitFor();
      assert.ok((await el('screen').boundingBox()).height>200);
      assert.equal(await el('look').inputValue(),styled?'project':'');
      if(styled){
        await el('screen').focus();
        await tab.keyboard.press('g');
        assert.equal(await el('look').inputValue(),'');
        await el('compare').tap();
        assert.equal(await el('look').inputValue(),'project');
        await el('look').selectOption('comic');
        assert.match(await el('rate').textContent(),/12 fps/);
      }
      if(capture){
        await el('act="greet"').tap();
        await el('state').filter({hasText:'Gesture'}).waitFor();
        await el('act="greet"').tap();
        await el('state').filter({hasText:'Stand'}).waitFor();
      }
      await el('view="lane"').tap();
      await el('screen').focus();
      await tab.keyboard.down('ArrowLeft');
      await el('count').filter({hasText:'1 / 5'}).waitFor();
      await tab.keyboard.up('ArrowLeft');
      await el('act="guard"').tap();
      await el('state').filter({hasText:'Guard'}).waitFor();
      assert.deepEqual(loads,[path]);
      assert.deepEqual(errors,[]);
    }finally{await app.close();}
  });
  await t.test('Godot imports and drives the exported rig, clips, collision and course',{skip:!godot},async()=>{
    const root=join(dir,'godot');
    const invoke=async args=>{
      const {stdout,stderr}=await promisify(execFile)(godot,['--headless','--path',root,...args],
        {windowsHide:true,timeout:24000});
      assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
      return stdout;
    };
    await invoke(['--import']);
    await writeFile(join(root,'Test.gd'),`extends SceneTree
func _initialize() -> void:
    call_deferred("play")
func play() -> void:
    var room = load("res://Range.tscn").instantiate()
    root.add_child(room)
    room.set_physics_process(false)
    var actor = room.actor
    if ${styled?'true':'false'}:
        var colors = room.get_node("LevelColors")
        assert(colors and colors.panel.material is ShaderMaterial)
        assert("G   Look" in room.get_node("HUD/Help").text)
        assert(colors.settings.palette == actor.profile.levelColors.palette)
        assert(room.get_node("HUD").layer > colors.layer)
        assert(colors.panel.material.get_shader_parameter("finish_enabled") == true)
        assert(colors.panel.material.get_shader_parameter("surface_kind") == 2)
        assert(is_equal_approx(colors.panel.material.get_shader_parameter("contour_amount"), 1.0))
        actor.phase = 0.012
        actor.show_pose()
        assert(actor.anim.current_animation_position == 0.0)
        actor.reset()
    for clip in actor.clips.keys():
        assert(actor.anim.has_animation(clip))
        assert(abs(actor.anim.get_animation(clip).length - actor.clips[clip].seconds) < 0.002)
    assert(room.run)
    assert(room.garden.planters.visible and room.garden.planters.get_child_count() >= 2)
    var pots = room.garden.planters.get_child(0).multimesh
    assert(pots.instance_count == room.course.islands.size())
    assert(room.beacon.visible and room.beacon.position.y == 0)
    room.change_view(1)
    assert(not room.garden.planters.visible)
    actor.advance(Vector2.LEFT, true, 0.1, room.slide)
    assert(actor.motion == "run")
    assert(abs(actor.distance - actor.clips.run.speed * 0.1) < 0.00001)
    for x in [-6, 6, -1]:
        for step in 120:
            if abs(actor.position.x - x) < 0.18:
                break
            actor.advance(Vector2(sign(x - actor.position.x), 0), true, 0.04, room.slide)
            room.update_goal()
    assert(room.marked == 5 and not room.gem.visible and not room.beacon.visible)
    room.change_view(2)
    assert(room.garden.planters.visible and room.beacon.visible)
    var hand = actor.find_child("Hand_L", true, false)
    assert(hand != null)
    var start = hand.global_position
    assert(actor.gesture("greet"))
    for i in 6:
        actor.advance(Vector2.ZERO, false, 0.1)
    assert(start.distance_to(hand.global_position) > 0.15)
    if actor.clips.greet.get("captured", false):
        assert(abs(actor.clips.greet.seconds - 3.0) < 0.00001)
        for i in 8:
            actor.advance(Vector2.ZERO, false, 0.1)
        var other = actor.find_child("Hand_R", true, false)
        assert(hand.global_position.y > other.global_position.y + 0.45)
        assert(actor.gesture("greet") and actor.motion == "still")
    room.change_view(0)
    assert(actor.gesture("jump"))
    for i in 20:
        actor.advance(Vector2.RIGHT, false, float(actor.clips.jump.seconds) / 20.0)
    assert(abs(actor.position.x - actor.clips.walk.speed * actor.clips.jump.seconds * 0.33) < 0.0001)
    var pot = room.course.islands[0]
    var center = Vector2(pot[0], pot[1])
    for i in 40:
        actor.advance(center - Vector2(actor.position.x,actor.position.z), true, 0.07, room.slide)
        assert(center.distance_to(Vector2(actor.position.x,actor.position.z)) >= room.course.radius - 0.0001)
    print("Movement verified")
    quit()
`);
    assert.match(await invoke(['--script','res://Test.gd','--quit-after','10']),/Movement verified/u);
  });
});
