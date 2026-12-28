import test from 'node:test';
import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {initial,layout,pack} from '../src/range/track.mjs';
import {initial as patrol} from '../src/patrol/track.mjs';
import {rehearsal} from '../src/range/guide.mjs';
import {platformHTML} from '../src/levels/route.mjs';

const godot=process.env.GAMEBRAIN_TEST_GODOT;

test('a saved first-person kit keeps the level and controls private until its owner downloads them',
  {timeout:90000},async t=>{
  const s=openStudio(':memory:');
  const key=randomUUID();
  const project=()=>s.createProject({title:'Private project',creator:'Studio',description:'Private context',media:'film'});
  const p=project(),q=project();
  const data={...initial,motion:'Quick',heading:'South',pace:7,comfort:'Bob',title:'Secret </script><i>private'};
  const save=value=>s.levels.save(p,{id:randomUUID(),workflow:null,previous:null,copied:null,sources:[],data:value});
  const take=save(data);
  const other=save(patrol);
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/levels/'+take.id+'/course.zip';
  assert.equal((await fetch(url,{redirect:'manual'})).status,303);
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const headers={cookie:login.headers.get('set-cookie').split(';')[0]};
  assert.equal((await fetch(url.replace(p,q),{headers})).status,404);
  assert.equal((await fetch(url+'?name=Secret',{headers})).status,400);
  const page=await (await fetch(url.slice(0,-11),{headers})).text();
  assert.ok(page.includes(take.id+'/course.zip'));
  assert.equal((await fetch(url.replace(take.id,other.id),{headers})).status,409);
  const response=await fetch(url,{headers});
  assert.equal(response.headers.get('content-type'),'application/zip');
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const dir=await mkdtemp(join(tmpdir(),'gb-course-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const names=['README.md','index.html','level.json','godot/project.godot','godot/Scenery.glb',
    'godot/Course.tscn','godot/Course.gd','godot/Rules.gd','godot/Hud.gd','godot/course.json'];
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.ok(names.includes(name)&&!files.has(name));
      const bytes=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
      for(const secret of [key,p,take.id,'Private project','Private context','Secret </script>',process.cwd()]){
        assert.equal(bytes.includes(Buffer.from(secret)),false,name);
      }
      files.set(name,bytes);
      await mkdir(dirname(join(dir,name)),{recursive:true});
      await writeFile(join(dir,name),bytes);
    }
  }finally{zip.close();}
  assert.equal(files.size,names.length);
  assert.equal(files.get('index.html').toString(),await platformHTML(data));
  assert.deepEqual(JSON.parse(files.get('level.json')),pack(data));
  const profile=JSON.parse(files.get('godot/course.json'));
  assert.equal(profile.pace,7);
  assert.equal(profile.heading,'South');
  assert.equal(profile.yaw,Math.PI/2);
  assert.equal(files.get('godot/Scenery.glb').readUInt32LE(),0x46546c67);
  assert.equal(files.get('godot/Scenery.glb').includes('Beacon lights'),false);
  await t.test('Godot imports the scene and finishes using the browser rehearsal inputs',{skip:!godot},async()=>{
    const walk=rehearsal(data,layout(data));
    let end;
    do{end=walk.next();}while(!end.done);
    assert.ok(end.value.ok);
    await writeFile(join(dir,'godot','run.json'),JSON.stringify(end.value));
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
    var room = load("res://Course.tscn").instantiate()
    root.add_child(room)
    room.set_physics_process(false)
    room._physics_process(1.0 / 60.0)
    room.restart()
    var run = JSON.parse_string(FileAccess.get_file_as_string("res://run.json"))
    var r = room.rules
    assert(room.lamps.size() == run.hits)
    assert(room.get_node("Scenery").get_child_count() > 0)
    assert(abs(room.get_node("Camera").fov - r.data.fov) < 0.001)
    assert(not r.allowed(2.5, 1.5))
    assert(not r.allowed(8.5, 1.5))
    r.x = 2.5
    r.y = 7.5
    r.yaw = 0.0
    r.data.motion = "Still"
    assert(r.aim() == 174)
    r.walls.append(AABB(Vector3(3, 0, 7), Vector3(1, 1.5, 1)))
    assert(r.aim() == -1)
    room.profile.motion = "Quick"
    room.restart()
    r = room.rules
    for v in run.controls:
        r.step(v.turn, v.tilt, v.forward, 0.0, v.fire, v.still)
        if r.tick % 60 == 0:
            room.sync_view()
    room.sync_view()
    assert(r.won and r.lit.size() == run.hits and r.shots == run.shots)
    assert(abs(r.x - run.x) < 0.0001 and abs(r.y - run.y) < 0.0001)
    print("Course verified")
    quit()
`);
    assert.match(await invoke(['--script','res://Test.gd','--quit-after','10']),/Course verified/u);
  });
});
