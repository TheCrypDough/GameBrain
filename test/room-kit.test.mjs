import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Quaternion,Vector3 } from 'three';
import { readGlbDocument,inspectGlb } from '../src/glb-model.mjs';
import { observatory } from '../src/rooms/practice.mjs';
import { layout,empty,addRoom,addOpening,addProp } from '../src/rooms/plan.mjs';
import { compile,follow } from '../src/rooms/navigation.mjs';
import { degree } from '../src/rooms/geometry.mjs';
import { toLocal } from '../src/survey/frame.mjs';
import { kitFiles } from '../src/rooms/kit.mjs';
import { exportPlan,placement } from '../src/rooms/transfer.mjs';

const close=(a,b,tol=.00001)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
const align=(a,b)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>close(v,b[i]));};
const hex=file=>createHash('sha256').update(file).digest('hex');
const model=file=>readGlbDocument(file,file.length);
function accessor(file,doc,i){
  const a=doc.accessors[i],v=doc.bufferViews[a.bufferView];
  const offset=28+file.readUInt32LE(12)+(v.byteOffset||0)+(a.byteOffset||0);
  const count=a.count*({SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type]);
  const n=a.componentType===5123?2:4;
  const read=n===2?'readUInt16LE':a.componentType===5126?'readFloatLE':'readUInt32LE';
  return Array.from({length:count},(_,j)=>file[read](offset+j*n));
}

test('one export retains openings, per-item pivots, named material slots, two-sided collision and a continuous lens track',async()=>{
  const room=observatory();
  room.name=room.source=room.walls[1].id=room.props[3].id+'-classified';
  room.props[8].id='secret-model';
  room.sheet={pin:'a'.repeat(36),angle:0,width:1,aspect:1,center:[0,0],measure:null};
  const plan=exportPlan(layout(room)),files=kitFiles({plan,quality:'full',time:'sunset'});
  const manifest=JSON.parse(files['layout.json']);
  assert.equal(manifest.format,'gamebrain.layout.v1');
  assert.deepEqual(layout(manifest.plan),plan);
  assert.equal(manifest.plan.sheet,null);
  assert.equal(manifest.plan.anchor,undefined);
  for(const file of Object.values(files)){
    for(const snippet of ['classified','secret-model',room.sheet.pin,'Tide Room','private.jpg'])assert.ok(!file.includes(snippet));
  }
  const visual=files['layout.glb'],physics=files['collision.glb'];
  assert.equal(manifest.files['layout.glb'].sha256,hex(visual));
  assert.equal(manifest.files['collision.glb'].sha256,hex(physics));
  const scene=await model(visual),solid=await model(physics);
  const info=await inspectGlb(visual,visual.length),report=manifest.geometry;
  assert.equal(info.triangles,report.triangles);
  assert.equal(info.images,report.maps.length);
  assert.ok(info.images>=8&&info.materials>=11&&report.texturesBytes>2_000_000);
  assert.ok(scene.images.every(v=>v.mimeType==='image/png'&&v.uri===undefined));
  assert.equal(scene.materials.find(m=>m.name==='glass').alphaMode,'BLEND');
  const pivot=name=>scene.nodes.find(v=>v.name===name).translation;
  align(pivot('door-1'),[0,0,0]);
  align(pivot('model-1'),[0,0,-8.8]);
  align(pivot('ceiling-1'),[0,3.3,-2.5]);
  assert.equal(solid.nodes.length,compile(plan).parts.length+4);
  assert.equal(solid.nodes.filter(n=>n.extras.kind==='pane').length,9);
  assert.equal(solid.nodes.filter(n=>n.extras.kind==='floor').length,2);
  assert.equal(solid.nodes.filter(n=>n.extras.kind==='ceiling').length,2);
  assert.equal(solid.nodes.filter(n=>n.extras.kind==='lintel').length,11);
  assert.ok(solid.materials.every(m=>m.doubleSided));
  const visualNodes=scene.nodes.filter(v=>typeof v.mesh==='number');
  assert.equal(visualNodes.length,4+7+11+16);
  for(const n of visualNodes)for(const prim of scene.meshes[n.mesh].primitives){
    const inds=accessor(visual,scene,prim.indices);
    const a=scene.accessors[prim.attributes.POSITION];
    assert.ok(inds.every(i=>i>=0&&i<a.count));
    for(const i of Object.values(prim.attributes))assert.equal(scene.accessors[i].count,a.count);
  }
  const track=scene.animations[0],samples=follow(room);
  assert.equal(track.channels.length,2);
  const get=field=>track.samplers[track.channels.find(c=>c.target.path===field).sampler];
  const t=accessor(visual,scene,get('translation').input);
  const eye=accessor(visual,scene,get('translation').output);
  const rotation=accessor(visual,scene,get('rotation').output);
  assert.equal(t.length,288);
  let previous;
  for(const [i,mark] of samples.entries()){
    close(t[i],i/24);
    const sample=manifest.film.frames[i];
    align(sample.eye,[mark.east,mark.height,-mark.north]);
    align(eye.slice(3*i,3*i+3),sample.eye);
    close(sample.horizontalFov,mark.fov);
    const q=new Quaternion().fromArray(rotation,4*i);
    if(previous)assert.ok(previous.dot(q)>0);
    previous=q;
    const h=mark.heading*degree,p=mark.pitch*degree;
    const forward=[Math.sin(h)*Math.cos(p),Math.sin(p),-Math.cos(h)*Math.cos(p)];
    align(new Vector3(0,0,-1).applyQuaternion(q).toArray(),forward);
    align(sample.forward,forward);
  }
  close(scene.cameras[0].perspective.yfov,2*Math.atan(Math.tan(35*degree)*9/16));
});

test('portable proxy, editable shell and a static start work without movie marks or a floor image',async()=>{
  const room=empty();addRoom(room,[-3,-2],[3,5]).roof=false;
  addOpening(room,'w1',2.5,'door');
  addProp(room,'bench',[1.2,1]).angle=31;
  const files=kitFiles({plan:exportPlan(room),quality:'blockout',time:'blue'});
  const m=JSON.parse(files['layout.json']);
  assert.equal(m.film.frames.length,0);
  assert.equal(m.geometry.maps.length,0);
  assert.equal(m.scan,undefined);
  const scene=await model(files['layout.glb']);
  assert.equal(scene.animations,undefined);
  assert.equal(scene.cameras.length,1);
  assert.equal(scene.images,undefined);
  const collision=await model(files['collision.glb']);
  assert.equal(collision.nodes.length,8);
  // The lintel owns the opening even with decorative trim switched off.
  align(scene.nodes.find(v=>v.name==='door-1').translation,[-.5,0,2]);
  assert.equal(collision.nodes.some(v=>v.extras.kind==='lintel'),true);
  assert.throws(()=>kitFiles({plan:empty(),quality:'full',time:'sunset'}),/wall|floor/);
});

test('explicit Y-up splat import and independent Unreal actor placement agree with the fitted local axes',()=>{
  const frame={rows:[[.8,.6,0],[-.48,.64,.6],[.36,-.48,.8]],origin:[.8,1.3,-1.9],scale:3.75,metric:true};
  const placed=placement(frame);
  for(const point of [[0,0,0],frame.origin,[2.1,-.8,10],[.1,2,-3]]){
    const {east,height,north}=toLocal(frame,point);
    const original=[-point[2],point[0],point[1]].map(v=>v*100);
    const {translationCm,rotationRows,scale}=placed.unreal;
    const out=rotationRows.map((row,i)=>row.reduce((s,c,k)=>s+c*original[k]*scale,translationCm[i]));
    align(out,[north*100,east*100,height*100]);
  }
  assert.equal(placed.unreal.importScale,100);
  assert.equal(placed.metric,true);
});

import { mkdtemp,readFile,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { gameDocuments } from '../src/rooms/package.mjs';
import { blenderSceneWriter } from '../src/blender-scene.mjs';

const godot=process.env.GAMEBRAIN_TEST_GODOT,blender=process.env.GAMEBRAIN_TEST_BLENDER;
const run=promisify(execFile);

async function prepare(t,plan=observatory(),time='sunset'){
  const cwd=await mkdtemp(join(tmpdir(),'gb-layout-kit-'));
  t.after(()=>rm(cwd,{recursive:true,force:true,maxRetries:4}));
  const data=kitFiles({plan,quality:'full',time});
  const files={...data,...await gameDocuments(JSON.parse(data['layout.json']))};
  for(const [name,bytes] of Object.entries(files))await writeFile(join(cwd,name),bytes);
  return cwd;
}

function startGodot(cwd){
  return async args=>{
    const {stdout,stderr}=await run(godot,['--headless','--path',cwd,...args],{cwd,windowsHide:true,timeout:60000,maxBuffer:1024*1024});
    assert.doesNotMatch(stdout+stderr,/ERROR:|SCRIPT ERROR|leaked at exit/u);
    return stdout;
  };
}

test('Godot respects the returned placement during the film, takeover and a walk up to the rotated bench',
  {skip:!godot},async t=>{
    const {stampProps,fromBlender}=await import('../src/rooms/prop-source.mjs');
    const {compare}=await import('../src/rooms/correction.mjs');
    const source={id:'test',sha256:'a'.repeat(64),plan:layout(observatory())};
    const job=fromBlender(source,{fromBlender:{name:'bench-1',stamp:stampProps(source)['bench-1'],
      east:-2.7,north:2.35,turn:15}});
    const {next,blockers}=compare(source.plan,job);
    assert.deepEqual(blockers,[]);
    const cwd=await prepare(t,next),start=startGodot(cwd);
    await start(['--import']);
    await writeFile(join(cwd,'check-prop.gd'),`extends SceneTree

func _initialize():
    call_deferred("check_prop")

func check_prop():
    var game = load("res://layout.tscn").instantiate()
    root.add_child(game)
    game.set_physics_process(false)
    await physics_frame
    await physics_frame
    var bench = game.find_child("bench-1", true, false)
    var hit = game.get_node("Collision/proxy-prop-54")
    var valid = game.get_node("Collision").get_child_count() == 67
    valid = valid and bench.global_position.distance_to(Vector3(-2.7, 0, -2.35)) < 0.00001
    valid = valid and hit.global_position.distance_to(Vector3(-2.7, .24, -2.35)) < 0.00001
    game.show_film()
    for i in range(288):
        game.show_frame(i)
        var p = game.data.film.frames[i]
        valid = valid and game.eye.position.distance_to(game.vec(p.eye)) < 0.00001
        valid = valid and absf(game.eye.fov-p.horizontalFov) < 0.00001
    game.show_frame(37)
    var eye = game.eye.position
    game.take_over()
    valid = valid and game.frame == -1 and eye == game.eye.position
    game.restart()
    var crossed = game.actor.move_and_collide(Vector3(0, 0, -12))
    valid = valid and crossed == null and absf(game.actor.position.z + 7) < 0.0005
    game.restart()
    game.actor.position.z = -2.35
    var wall = null
    for step in range(140):
        wall = game.actor.move_and_collide(Vector3(-.025, 0, 0))
        if wall != null: break
    var expected = -2.7 + (.25 + game.data.walker.radius) / sin(deg_to_rad(105.0))
    valid = valid and wall != null and absf(game.actor.position.x - expected) < .002
    print("Updated bench on real player route ", valid)
    game.free()
    quit(0 if valid else 1)
`);
    assert.match(await start(['--quit-after','140','--script','res://check-prop.gd']),/Updated bench on real player route true/u);
  });

import {cameraPlan,firstWalk} from '../src/splats/plan.mjs';
import {insertLift} from '../src/splats/storeys.mjs';
import {doorway} from '../src/splats/survey.mjs';
import {roomFromScan,floorRuns} from '../src/splats/room.mjs';

function upperRoom(){
  const sample=firstWalk([8,4,8]);
  const stops=[-2,2].map(north=>({...sample.stops[0],north,height:1.65,seconds:2}));
  const walls=[[-3,0,3,0],...doorway([-3,0,3,0,3.2]),[-3,-3,-3,3,3.2],[3,3,3,-3,3.2]];
  return cameraPlan(insertLift({...sample,stops,walls},0,3.2));
}

test('a scan floor becomes editable walls and marks, separate from the level underneath',()=>{
  const source=upperRoom();
  assert.deepEqual(floorRuns(source).map(r=>[r.start,r.end,r.m]),[[0,0,0],[1,2,3.2]]);
  assert.throws(()=>roomFromScan(source,2),/continuous floor/);
  const {plan,doors}=roomFromScan(source,1);
  assert.equal(plan.walls.length,3);
  assert.equal(doors,1);
  assert.equal(plan.walls[0].openings[0].kind,'door');
  assert.ok(Math.abs(plan.walls[0].openings[0].width-1.1)<.001);
  assert.equal(plan.basis,'inferred');
  assert.deepEqual(plan.stops.map(p=>[p.north,p.height,p.level]),[[-2,1.65,undefined],[2,1.65,undefined]]);
  assert.equal(roomFromScan(source,0).plan.walls.length,1);
  assert.equal(roomFromScan(source,0).plan.stops.length,1);
  const mismatch=structuredClone(source);
  mismatch.walls[2][3]=.5;
  assert.equal(roomFromScan(mismatch,1).doors,0);
  assert.deepEqual(source,upperRoom());
});

test('Godot can take over the converted walk, pass through the inferred door and strike the jamb',
  {skip:!godot},async t=>{
    const cwd=await prepare(t,roomFromScan(upperRoom(),1).plan),start=startGodot(cwd);
    await start(['--import']);
    await writeFile(join(cwd,'check.gd'),`extends SceneTree

func _initialize():
    check.call_deferred()

func check():
    var game = load("res://layout.tscn").instantiate()
    root.add_child(game)
    game.set_physics_process(false)
    await physics_frame
    await physics_frame
    var valid = game.data.film.frames.size() == 48
    game.show_film()
    game.show_frame(18)
    var pose = game.eye.position
    game.take_over()
    valid = valid and game.frame == -1 and game.eye.position == pose
    game.restart()
    var crossed = game.actor.move_and_collide(Vector3(0, 0, -4))
    valid = valid and crossed == null and absf(game.actor.position.z + 2) < 0.0005
    game.restart()
    game.actor.position.x = 1.4
    var blocked = game.actor.move_and_collide(Vector3(0, 0, -4))
    valid = valid and blocked != null and game.actor.position.z > 0.20 and game.actor.position.z < 0.5
    print("valid=", valid, " z=", game.actor.position.z)
    game.free()
    quit()
`);
    assert.match(await start(['--quit-after','60','--script','res://check.gd']),/valid=true/u);
  });

test('Godot plays 288 frames with lens changes, allows takeover, passes both doors and stops at the window', {skip:!godot},async t=>{
  const cwd=await prepare(t),start=startGodot(cwd);
  await start(['--import']);
  await writeFile(join(cwd,'check.gd'),`extends SceneTree

func _initialize():
    check.call_deferred()

func check():
    var game = load("res://layout.tscn").instantiate()
    root.add_child(game)
    game.set_physics_process(false)
    await physics_frame
    await physics_frame
    var valid = game.eye.current and game.get_node("Collision").get_child_count() == 67
    var solids = game.get_node("Collision").get_children()
    var slabs = 0
    for s in solids:
        if s.shape is ConcavePolygonShape3D:
            slabs += 1
    valid = valid and slabs == 4
    game.show_film()
    for i in range(288):
        game.show_frame(i)
        var p = game.data.film.frames[i]
        valid = valid and game.eye.position.distance_to(game.vec(p.eye)) < 0.00001
        valid = valid and (-game.eye.global_basis.z).angle_to(game.vec(p.forward)) < 0.00001
        valid = valid and absf(game.eye.fov - p.horizontalFov) < 0.00001
    game.show_frame(120)
    var pose = game.eye.position
    game.take_over()
    valid = valid and game.frame == -1 and game.eye.position == pose
    game.show_film()
    game.eye.position = Vector3(0, 1.5, -8.8)
    game.take_over()
    valid = valid and game.frame >= 0
    game.restart()
    var crossed = game.actor.move_and_collide(Vector3(0, 0, -12))
    valid = valid and crossed == null and absf(game.actor.position.z + 7) < 0.0005
    var stopped = game.actor.move_and_collide(Vector3(0, 0, -4))
    valid = valid and stopped != null and game.actor.position.z < -7.6 and game.actor.position.z > -7.8
    game.restart()
    game.actor.position.x = -2.3
    var window = game.actor.move_and_collide(Vector3(0, 0, -7))
    valid = valid and window != null and game.actor.position.z > 0.25 and game.actor.position.z < 0.5
    print("valid=", valid, " slabs=", slabs, " z=", game.actor.position.z)
    game.free()
    quit()
`);
  assert.match(await start(['--quit-after','60','--script','res://check.gd']),/valid=true slabs=4/u);
});

import { rename } from 'node:fs/promises';

test('Blender reloads the packed kit after relocation and matches all horizontal fields of view and object poses',
  {skip:!blender,timeout:160000},async t=>{
    const cwd=await prepare(t);
    const make=blenderSceneWriter(blender,fileURLToPath(new URL('../src/blender/layout.py',import.meta.url)));
    const original=join(cwd,'layout.blend');
    const version=await make(cwd,original,[original]);
    assert.match(version,/^\d+\.\d+/u);
    const bytes=await readFile(original);
    for(const path of [cwd,process.env.USERPROFILE,process.env.HOME].filter(v=>v&&v.length>4)){
      assert.ok(!bytes.includes(Buffer.from(path))&&!bytes.includes(Buffer.from(path.replaceAll('\\','/'))));
    }
    const dest=await mkdtemp(join(tmpdir(),'gb-room-relocated-'));
    t.after(()=>rm(dest,{recursive:true,force:true,maxRetries:3}));
    const moved=join(dest,'moved.blend');
    await rename(original,moved);
    const code=`import bpy, json, math
from mathutils import Vector

scene = bpy.context.scene
assert (scene.frame_start,scene.frame_end,scene.render.fps) == (1,288,24)
assert not bpy.data.libraries
images = [im for im in bpy.data.images if im.type == "IMAGE" and im.size[0]==512]
assert len(images) == 10 and all(im.packed_file for im in images), len(images)
proxy = bpy.data.collections["Collision"]
assert len(proxy.objects) == 67 and proxy.hide_viewport and proxy.hide_render
assert not bpy.data.collections["Geometry"].hide_render
assert (scene.objects["model-1"].matrix_world.translation-Vector((0,8.8,0))).length < .00001
assert (scene.objects["ceiling-1"].matrix_world.translation-Vector((0,2.5,3.3))).length < .00001
kit = json.loads(bpy.data.texts["layout.json"].as_string())
def pos(v):
    return Vector((v[0],-v[2],v[1]))
for i,p in enumerate(kit["film"]["frames"]):
    scene.frame_set(i+1)
    cam = scene.camera
    assert cam.name == "Walkthrough"
    assert (cam.matrix_world.translation-pos(p["eye"])).length < .00001
    gaze = cam.matrix_world.to_quaternion() @ Vector((0,0,-1))
    assert (gaze-pos(p["forward"])).length < .00001
    assert abs(math.degrees(cam.data.angle_x) - p["horizontalFov"]) < .001
print("Verified 288 frames")
`;
    await writeFile(join(dest,'verify.py'),code);
    const {stdout}=await run(blender,['--background','--factory-startup','--disable-autoexec',moved,
      '--python-exit-code','1','--python',join(dest,'verify.py')],{cwd:dest,windowsHide:true,timeout:50000});
    assert.match(stdout,/Verified 288 frames/u);
  });

test('a linked Blender set moves as one folder, follows a prop edit and keeps the shot and shared appearance',
  {skip:!blender,timeout:185000},async t=>{
    const cwd=await prepare(t),manifest=JSON.parse(await readFile(join(cwd,'layout.json')));
    const make=blenderSceneWriter(blender,fileURLToPath(new URL('../src/blender/layout.py',import.meta.url)));
    const {stampProps,fromBlender}=await import('../src/rooms/prop-source.mjs');
    const source={id:'the-private-layout-id',sha256:'b'.repeat(64),plan:layout(observatory())};
    await writeFile(join(cwd,'prop-tags.json'),JSON.stringify(stampProps(source)));
    const stage=join(cwd,'Stage.blend'),version=await make(cwd,stage,[stage,'linked']);
    const {readSet}=await import('../src/rooms/linked.mjs');
    const docs=await readSet(cwd,manifest,version);
    const info=JSON.parse(docs['native/parts.json']);
    assert.equal(info.format,'gamebrain.set.v1');
    assert.equal(info.visual,manifest.files['layout.glb'].sha256);
    assert.equal(info.collision,manifest.files['collision.glb'].sha256);
    assert.equal(info.parts.length,manifest.geometry.objects);
    assert.equal(info.parts.reduce((n,v)=>n+v.triangles,0),manifest.geometry.triangles);
    assert.equal(info.parts.flatMap(v=>v.proxies).length,manifest.collision.objects);
    assert.equal(info.frames,288);
    assert.deepEqual(info.gate,{width:96,height:54});
    const offline=JSON.parse(docs['native/Inspect.html'].split('type="application/json">')[1].split('</script>')[0]);
    const {decodeGate,visibility}=await import('../src/rooms/gate.mjs');
    const labels=decodeGate(offline);
    const id=name=>info.parts.findIndex(v=>v.name===name)+1;
    const visible=visibility(labels,offline.gate,id('bench-1'));
    assert.equal(visible.hits[112],0);
    assert.ok(visible.hits[visible.best]>65);
    assert.ok(visible.best>=32&&visible.best<44);
    const orrery=visibility(labels,offline.gate,id('model-1'));
    assert.ok(orrery.hits[orrery.best]>1600);
    assert.ok(orrery.best>=246);
    assert.equal(visibility(labels,offline.gate,1023).best,-1);
    const part=name=>info.parts.find(v=>v.name===name);
    const seat=part('bench-1');
    assert.equal(seat.file,'Props.blend');
    align(seat.pivot,[-2.85,2.25,0]);
    assert.ok(seat.min[0]<seat.pivot[0]&&seat.pivot[1]<seat.max[1]);
    assert.deepEqual(seat.slots.find(v=>v.name==='oak').maps,['oak','oak-normal']);
    assert.ok(seat.slots.some(v=>v.name==='brass'&&!v.maps.length));
    assert.match(seat.proxies[0],/^proxy-prop-/u);
    assert.equal(part('door-1').parent,'wall-1');
    assert.match(part('door-1').proxies[0],/^proxy-lintel-/u);
    assert.equal(part('ceiling-1').file,'Architecture.blend');
    assert.equal(part('floor-1').file,'Ground.blend');
    assert.ok(info.images.length>manifest.geometry.maps.length);
    assert.ok(info.images.every(v=>v.width===512&&v.height===512&&v.packedBytes>100));
    const readme=(await gameDocuments(manifest,version,true))['README.md'];
    assert.match(readme,/native\/Stage\.blend/u);
    assert.doesNotMatch(readme,/native\/layout\.blend/u);
    assert.match(docs['native/Inspect.html'],/Props\.blend/u);
    const dest=await mkdtemp(join(tmpdir(),'gb-relocated-set-'));
    t.after(()=>rm(dest,{recursive:true,force:true,maxRetries:3}));
    for(const name of ['Stage','Ground','Architecture','Props']){
      const file=name+'.blend',data=docs['native/'+file];
      assert.equal(data.subarray(0,7).toString(),'BLENDER');
      for(const path of [cwd,cwd.slice(-14),process.env.USERPROFILE,process.env.HOME].filter(v=>v&&v.length>4)){
        assert.ok(!data.includes(Buffer.from(path))&&!data.includes(Buffer.from(path.replaceAll('\\','/'))));
      }
      assert.ok(!data.includes('The Tide Room')&&!data.includes(source.id)&&!data.includes(source.sha256));
      await rename(join(cwd,file),join(dest,file));
    }
    const {stdout,stderr}=await run(blender,['--background','--factory-startup','--disable-autoexec',
      '--python-exit-code','1','--python',fileURLToPath(new URL('./linked-set.py',import.meta.url))],
    {cwd:dest,windowsHide:true,timeout:60000});
    assert.doesNotMatch(stdout+stderr,/missing library|loading empty scene/iu);
    assert.match(stdout,/Reopened 4 files and tracked the local edit/u);
    const single=await model(await readFile(join(dest,'only.glb')));
    assert.deepEqual(single.nodes.map(v=>v.name),['bench-1']);
    align(single.nodes[0].translation,[-2.7,0,-2.35]);
    const {placementFromGlb}=await import('../src/rooms/prop-file.mjs');
    const back=await placementFromGlb(new Blob([await readFile(join(dest,'only.glb'))]));
    const placement=fromBlender(source,{fromBlender:back});
    assert.deepEqual(placement.placement,{at:[-2.7,2.35],angle:105});
    assert.equal(placement.target,source.plan.props[2].id);
    for(const file of ['Stage.blend','Ground.blend','Architecture.blend','Props.blend']){
      assert.equal(hex(await readFile(join(dest,file)))===hex(docs['native/'+file]),file!=='Props.blend');
    }
    assert.equal(hex(await readFile(join(cwd,'layout.glb'))),info.visual);
  });

test('Godot loads the saved sun vector, diameter and exposure in a playable layout',{skip:!godot,timeout:105000},async t=>{
  const cwd=await prepare(t,measuredPlan(),'measured'),start=startGodot(cwd);
  await start(['--import']);
  await writeFile(join(cwd,'day.gd'),`extends SceneTree

func _initialize():
    run.call_deferred()

func run():
    var game = load("res://layout.tscn").instantiate()
    root.add_child(game)
    await process_frame
    var env = null
    var sun = null
    for child in game.get_children():
        if child is WorldEnvironment:
            env = child.environment
        if child is DirectionalLight3D:
            sun = child
    var ok = env != null and sun != null and game.eye.current
    ok = ok and is_equal_approx(env.tonemap_exposure, 0.5)
    ok = ok and is_equal_approx(sun.light_angular_distance, 0.8)
    ok = ok and sun.global_basis.z.dot(Vector3(-0.8, 0.6, 0)) > 0.9999
    print("daylight=", ok)
    game.free()
    quit()
`);
  assert.match(await start(['--quit-after','60','--script','res://day.gd']),/daylight=true/u);
});

test('Blender opens the matching rotated light, disk angle and grey-card exposure',{skip:!blender,timeout:130000},async t=>{
  const cwd=await prepare(t,measuredPlan(),'measured');
  const make=blenderSceneWriter(blender,fileURLToPath(new URL('../src/blender/layout.py',import.meta.url)));
  const file=join(cwd,'day.blend');
  await make(cwd,file,[file]);
  const verify=join(cwd,'check.py');
  await writeFile(verify,`import math, bpy
from mathutils import Vector
scene = bpy.context.scene
sun = next(x for x in scene.objects if x.type == 'LIGHT' and x.data.type == 'SUN')
assert (sun.matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized().dot(Vector((-.8, 0, .6))) > .9999
assert abs(sun.data.angle - math.radians(.8)) < 1e-6
assert abs(sun.data.energy - 2 * math.pi / 2.2) < 1e-5
assert abs(scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value - 1 / 2.2) < 1e-5
assert scene.view_settings.exposure == -1
print('DAYLIGHT OK')
`);
  const {stdout}=await run(blender,['--background','--factory-startup','--disable-autoexec',file,
    '--python-exit-code','1','--python',verify],{cwd,windowsHide:true,timeout:50000});
  assert.match(stdout,/DAYLIGHT OK/u);
});

function measuredPlan(){
  return {...observatory(),daylight:{sun:{toward:[0,.6,.8],radius_deg:.4,beam:[2,2,2]},
    fill:[1,1,1],exposure:Math.PI/2.2,turn:90,stops:-1}};
}
