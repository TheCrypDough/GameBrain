import test from 'node:test';
import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {crossing as stealth} from '../src/patrol/crossing.mjs';
import {crossing as scroll} from '../src/levels/crossing.mjs';
import {rehearsal} from '../src/range/guide.mjs';
import {route,start,move,walk} from '../src/voxel/walk.mjs';
import {index} from '../src/voxel/track.mjs';
import {platformHTML} from '../src/levels/route.mjs';

const godot=process.env.GAMEBRAIN_TEST_GODOT;

function* voxel(data){
  const w=levelKind('voxel').layout(data),state=start(w);
  const guide=route(w);
  assert.equal(guide.issue,'');
  const controls=guide.actions.map(action=>{
    const choices=Array.from({length:8},(_,i)=>move(w,state.at,i));
    assert.ok(walk(w,state,action));
    return {choices,action,...state};
  });
  return {controls,ok:state.next===5};
}

for(const [kind,plan] of Object.entries({shooter:rehearsal,stealth,scroll,voxel}))
test(kind+' kits keep the level and controls private until the owner downloads them',
  {timeout:90000},async t=>{
  const s=openStudio(':memory:');
  const key=randomUUID();
  const project=()=>s.createProject({title:'Private project',creator:'Studio',description:'Private context',media:'film'});
  const p=project(),q=project();
  const {initial,layout,pack}=levelKind(kind);
  const shooter=kind==='shooter',island=kind==='voxel';
  const data={...initial,...(island?{seed:151,biome:'Orchard',horizon:'Near',edits:[[index(16,15,16),10]]}:shooter?{motion:'Quick',heading:'South',pace:7,comfort:'Bob'}:{}),title:'Secret </script><i>private'};
  const save=value=>s.levels.save(p,{id:randomUUID(),workflow:null,previous:null,copied:null,sources:[],data:value});
  const take=save(data);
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
  const response=await fetch(url,{headers});
  assert.equal(response.headers.get('content-type'),'application/zip');
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const dir=await mkdtemp(join(tmpdir(),'gb-course-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const names=['README.md','index.html','level.json','godot/project.godot','godot/course.json','godot/Rules.gd',
    'godot/gamebrain-godot.json','godot/Ready.gd','godot/smoke.gd','godot/export_presets.cfg',
    ...(island?['godot/Scenery.glb','godot/Island.tscn','godot/Island.gd','godot/Hud.gd','island.vox']:
      shooter?['godot/Scenery.glb','godot/Course.tscn','godot/Course.gd','godot/Hud.gd']:
      ['godot/Level.tscn','godot/Level.gd','godot/Board.gd','godot/Deck.gd'])];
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
  if(island){
    const world=layout(data);
    assert.deepEqual(Buffer.from(profile.blocks,'base64'),Buffer.from(world.volume.data));
    assert.deepEqual(profile.route,route(world).actions);
    assert.equal(files.get('island.vox').toString('ascii',0,4),'VOX ');
  }else{
    assert.equal(profile.pace,data.pace);
    assert.deepEqual(profile.map,layout(data).map.map(row=>row.join('')));
  }
  if(shooter){
    assert.equal(profile.heading,'South');
    assert.equal(profile.yaw,Math.PI/2);
    assert.equal(files.get('godot/Scenery.glb').readUInt32LE(),0x46546c67);
    assert.equal(files.get('godot/Scenery.glb').includes('Beacon lights'),false);
  }
  const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
  await t.test('find a route, watch it offline and take over at a chosen tick',{skip:!browser},async()=>{
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    try{
      const tab=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
      tab.setDefaultTimeout(12000);
      const errors=[],loads=[];
      tab.on('pageerror',error=>errors.push(error.message));
      tab.on('request',req=>loads.push(req.url()));
      const path=pathToFileURL(join(dir,'index.html')).href;
      await tab.goto(path);
      if(island){
        const f=k=>tab.locator('[data-vx-'+k+']');
        await f('run').tap();await f('run').filter({hasText:'Take over'}).tap();
        await f('hint').tap();assert.match(await f('note').innerText(),/Next move/);
      }else{
        const el=k=>tab.locator('[data-lv-'+k+']');
        await el('find').tap();
        await el('watch').filter({hasText:'Watch route'}).tap();
        await el('seek').fill('18');
        await el('tick').filter({hasText:'Tick 18 /'}).waitFor();
        await el('take').tap();
        await el('trial').waitFor({state:'hidden'});
        await el('watch').tap();
        await el('own').tap();
        await el('trial').waitFor({state:'hidden'});
      }
      assert.deepEqual(errors,[]);
      assert.deepEqual(loads,[path]);
    }finally{await app.close();}
  });
  await t.test('Godot imports the scene and finishes using the browser rehearsal inputs',{skip:!godot},async()=>{
    const walk=shooter?plan(data,layout(data)):plan(data);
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
    var room = load("res://${island?'Island':shooter?'Course':'Level'}.tscn").instantiate()
    root.add_child(room)
    room.set_physics_process(false)
${shooter||island?'':`    var deck = room.deck
    deck.manual = true
    deck.arrange()
    deck.start(4, deck.stick + Vector2.RIGHT * deck.radius * 0.78)
    deck.start(8, deck.button)
    assert(deck.axis().x == 1 and room.pressed and deck.action_id == 8)
    room._physics_process(1.0 / 60.0)
    assert(room.action_seen)
    deck.finish(8)
    assert(deck.axis().x == 1 and deck.action_id == -1)
    deck.slide(4, deck.stick - Vector2.RIGHT * deck.radius)
    assert(deck.axis().x == -1)
    deck.start(2, deck.pause_box.get_center())
    assert(room.held and deck.axis() == Vector2i.ZERO)
    deck.start(2, deck.pause_box.get_center())
    assert(not room.held)
    if deck.sneaking:
        deck.start(3, deck.toggle.get_center())
        assert(deck.quiet)
        deck.start(3, deck.pause_box.get_center())
        deck.start(3, deck.pause_box.get_center())
        deck.arrange()
        deck._notification(Node.NOTIFICATION_PAUSED)
        assert(deck.quiet and not room.held)
        deck.start(4, deck.field.get_center())
        assert(room.target == 180 and room.pressed)
    room.restart()
    assert(not deck.quiet and not room.pressed and room.target == -1)
`}    room._physics_process(1.0 / 60.0)
    room.restart()
    var run = JSON.parse_string(FileAccess.get_file_as_string("res://run.json"))
    var r = room.rules
${island?`    assert(room.terrain.size() >= 9)
    assert(room.lights.size() == 4)
    assert(r.blocks[16 + 48 * (15 + 24 * 16)] == 10)
    for test in run.controls:
        for input_move in range(8):
            assert(r.landing(r.at, input_move) == int(test.choices[input_move]))
        assert(r.move(int(test.action)))
        assert(r.at == int(test.at) and r.target == int(test.next))
        assert(r.steps == int(test.steps) and r.jumps == int(test.jumps))
        assert(r.crossings == int(test.crossings))
    assert(r.won)
    room.restart()
    room.command("watch")
    for t in range(2000):
        room._physics_process(1.0/60.0)
    assert(room.rules.won)
    assert(room.walker.position.distance_to(room.rules.to_stage(room.rules.at)) < 0.0001)
    room.command("watch")
    room.command("jump")
    assert(not room.demo and room.jumping)
    room.direction(3)
    room._physics_process(1.0/60.0)
    assert(room.rules.steps == 1 and room.rules.jumps == 1)
    room.command("back")
    assert(room.rules.at == int(room.profile.points[0].at))
    room.command("map")
    assert(room.map)
    room.command("left")
    assert(not room.map and room.turn == 3)`:shooter?`    assert(room.lamps.size() == run.hits)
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
    assert(abs(r.x - run.x) < 0.0001 and abs(r.y - run.y) < 0.0001)`:kind==='stealth'?`    r.decoy(-1)
    assert(r.delay == 180 and not r.wave.is_empty())
    room.effect("Alert")
    room.restart()
    r = room.rules
    for v in run.controls:
        r.step(v.axis, v.vertical, false, false, v.quiet, -1)
    assert(r.won and r.keys.size() == run.keys)
    assert(r.retries == 0 and r.heard == 0 and r.exposed == 0 and r.alerts == 0)
    assert(abs(r.hero.x - run.x) < 0.0001 and abs(r.hero.y - run.y) < 0.0001)`:`    for v in run.controls:
        r.step(v.axis, 0, v.press, v.held, false, -1)
    assert(r.won and r.retries == 0 and r.stars.size() == run.stars)
    assert(abs(r.x - run.x) < 0.0001 and abs(r.y - run.y) < 0.0001)`}
    await process_frame
    print("Course verified")
    quit()
`);
    assert.match(await invoke(['--script','res://Test.gd','--quit-after','10']),/Course verified/u);
  });
});
