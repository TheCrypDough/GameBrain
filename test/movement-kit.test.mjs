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
import {movementProfile} from '../src/figure/game-kit.mjs';

const godot=process.env.GAMEBRAIN_TEST_GODOT;
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a private actor produces a self-contained movement kit with the same stride and no project identifiers',
  {timeout:110000},async t=>{
  const s=openStudio(':memory:');
  const key=randomUUID();
  const project=()=>s.createProject({title:'Private project',creator:'Studio',description:'Private context',media:'film'});
  const p=project(),q=project();
  const data={...defaultFigure,body:'compact',power:115,tempo:140,travel:true,motion:'run',name:'Secret </script><i>private'};
  const take=s.actors.save(p,{id:randomUUID(),data,design:null,previous:null,workflow:null});
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/actors/'+take.id+'/game/moves.zip';
  assert.equal((await fetch(url,{redirect:'manual'})).status,303);
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const headers={cookie:login.headers.get('set-cookie').split(';')[0]};
  assert.equal((await fetch(url.replace(p,q),{headers})).status,404);
  assert.equal((await fetch(url+'?name=Secret',{headers})).status,400);
  const response=await fetch(url,{headers});
  assert.equal(response.headers.get('content-type'),'application/zip');
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const dir=await mkdtemp(join(tmpdir(),'gb-movement-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const names=['README.md','index.html','godot/project.godot','godot/Player.glb','godot/Range.tscn',
    'godot/movement.json','godot/Range.gd','godot/Controller.gd'];
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.ok(names.includes(name)&&!files.has(name));
      const bytes=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
      for(const secret of [key,p,take.id,take.performance,'Private project','Private context','Secret </script>',process.cwd()]){
        assert.equal(bytes.includes(Buffer.from(secret)),false,name);
      }
      files.set(name,bytes);
      await mkdir(dirname(join(dir,name)),{recursive:true});
      await writeFile(join(dir,name),bytes);
    }
  }finally{zip.close();}
  assert.equal(files.size,names.length);
  const profile=JSON.parse(files.get('godot/movement.json'));
  assert.deepEqual(profile,movementProfile(data));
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
    for clip in actor.clips.keys():
        assert(actor.anim.has_animation(clip))
        assert(abs(actor.anim.get_animation(clip).length - actor.clips[clip].seconds) < 0.002)
    assert(room.run)
    room.change_view(1)
    actor.advance(Vector2.LEFT, true, 0.1, room.slide)
    assert(actor.motion == "run")
    assert(abs(actor.distance - actor.clips.run.speed * 0.1) < 0.00001)
    for x in [-6, 6, -1]:
        for step in 120:
            if abs(actor.position.x - x) < 0.18:
                break
            actor.advance(Vector2(sign(x - actor.position.x), 0), true, 0.04, room.slide)
            room.update_goal()
    assert(room.marked == 5 and not room.gem.visible)
    room.change_view(2)
    var hand = actor.find_child("Hand_L", true, false)
    assert(hand != null)
    var start = hand.global_position
    assert(actor.gesture("greet"))
    for i in 6:
        actor.advance(Vector2.ZERO, false, 0.1)
    assert(start.distance_to(hand.global_position) > 0.15)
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
