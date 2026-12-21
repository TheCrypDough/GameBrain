import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectGlb,readGlbDocument } from '../src/glb-model.mjs';
import { example,layout,camera,shots } from '../src/street/plan.mjs';
import { assemble } from '../src/street/kit.mjs';
import { streetGeometry } from '../src/street/geometry.mjs';
import { Quaternion, Vector3 } from 'three';

function binary(model,glb) {
  const binary=glb.subarray(28+glb.readUInt32LE(12));
  const block=i=>{
    const {byteOffset,byteLength}=model.bufferViews[i];
    assert.equal(byteOffset%4,0);
    assert.ok(byteOffset+byteLength<=model.buffers[0].byteLength);
    return binary.subarray(byteOffset,byteOffset+byteLength);
  };
  const get=i=>{
    const a=model.accessors[i], bytes=block(a.bufferView);
    const make=({5126:Float32Array,5123:Uint16Array,5125:Uint32Array})[a.componentType];
    const values=new make(bytes.buffer,bytes.byteOffset,bytes.byteLength/make.BYTES_PER_ELEMENT);
    assert.equal(values.length,a.count*({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[a.type]);
    return values;
  };
  return {get,block};
}

test('engine kit reproduces every vertex and channel with building pivots, one trim sheet and two materials',async()=>{
  const set=layout({...example,time:'blue',seed:801,first:-5,last:6,width:10,rise:5});
  const {model:glb,texture,report}=streetGeometry(set.config);
  const model=await readGlbDocument(glb,glb.length);
  const {get,block}=binary(model,glb);
  const audit=await inspectGlb(glb,glb.length);
  assert.equal(audit.images,1);
  assert.equal(audit.materials,2);
  assert.equal(audit.triangles,report.triangles);
  assert.equal(report.lots.length,14);
  assert.equal(report.texture.pixelsPerMetre,16);
  assert.equal(report.texture.uncompressedBytes,512*512*4);
  assert.equal(report.texture.bands.length,8);
  assert.deepEqual(block(model.images[0].bufferView),texture);
  assert.equal(texture.toString('ascii',1,4),'PNG');
  assert.equal(texture.readUInt32BE(16),512);
  assert.equal(texture.readUInt32BE(20),512);
  const all=assemble(set).items;
  for(const lot of set.lots) {
    const parent=model.nodes.find(n=>n.name==='Shop_'+lot.id);
    assert.deepEqual(parent.translation,[lot.x,lot.y,32-lot.d]);
    assert.ok(parent.children.length>=2);
    assert.equal(parent.extras.footprint.depth,lot.depth);
  }
  assert.equal(model.meshes.length,all.length);
  for(const item of all){
    const obj=model.nodes.find(n=>n.name===item.name);
    const lot=set.lots.find(l=>l.id===item.region);
    const pivot=lot?[lot.x,lot.y,32-lot.d]:[0,0,0];
    const primitive=model.meshes[obj.mesh].primitives[0];
    assert.equal(primitive.material,Number(item.lit));
    const a=primitive.attributes;
    const pos=get(a.POSITION);
    for(let i=0;i<pos.length;i++)assert.ok(Math.abs(pos[i]+pivot[i%3]-item.pos[i])<1e-5);
    assert.deepEqual(get(a.NORMAL),item.normal);
    assert.deepEqual(get(a.TEXCOORD_0),item.uv);
    assert.deepEqual(get(a.COLOR_0),item.color);
    assert.deepEqual(get(primitive.indices),item.indices);
    assert.ok(item.color.every(x=>x>=0&&x<=1));
  }
  assert.ok(!glb.includes(Buffer.from(example.name)));
  assert.ok(!glb.includes(Buffer.from(process.cwd())));
});

test('four animated cameras preserve the 288 exact view positions, directions and vertical fields of view',async()=>{
  const set=layout({...example,middle:6,rise:5});
  const {model:glb}=streetGeometry(set.config);
  const model=await readGlbDocument(glb,glb.length);
  const {get}=binary(model,glb);
  assert.equal(model.cameras.length,4);
  const [take]=model.animations;
  assert.equal(take.channels.length,8);
  for(const [i,shot] of shots.entries()){
    const node=model.nodes.findIndex(n=>n.camera===i);
    const tracks=take.channels.filter(x=>x.target.node===node);
    const sampler=path=>take.samplers[tracks.find(x=>x.target.path===path).sampler];
    const times=get(sampler('translation').input), loc=get(sampler('translation').output), q=get(sampler('rotation').output);
    assert.equal(times.length,shot.end-shot.start);
    assert.deepEqual(times,get(sampler('rotation').input));
    for(let j=0;j<times.length;j++){
      const {eye,look,fov}=camera(set,j+shot.start);
      const eye3=new Vector3(...eye);
      assert.ok(Math.abs(times[j]-(j+shot.start)/24)<0.000001);
      assert.ok(eye3.distanceTo(new Vector3().fromArray(loc,j*3))<.00001);
      const rotation=new Quaternion().fromArray(q,j*4);
      assert.ok(Math.abs(rotation.length()-1)<.000001);
      const direction=new Vector3(0,0,-1).applyQuaternion(rotation);
      assert.ok(direction.distanceTo(new Vector3(...look).sub(eye3).normalize())<.000001);
      assert.ok(Math.abs(model.cameras[i].perspective.yfov-fov*Math.PI/180)<.000001);
    }
  }
  const identical=streetGeometry({...set.config,name:'Another name'});
  assert.deepEqual(identical.model,glb);
});

import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createStreetFiles,gameFiles } from '../src/street/exchange.mjs';
import { checkStreet } from '../src/street/plan.mjs';

const take={version:15,config:{...example,pack:'jade',first:-6,middle:6,last:-6,rise:5,time:'blue'}};
take.checks=checkStreet(layout(take.config));
const run=promisify(execFile);
const godot=process.env.GAMEBRAIN_TEST_GODOT;
const blender=process.env.GAMEBRAIN_TEST_BLENDER;

async function unpack(t,street=take) {
  const folder=await mkdtemp(join(tmpdir(),'gb-market-kit-'));
  t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
  const files={...createStreetFiles(street),...await gameFiles()};
  for(const [name,data] of Object.entries(files))await writeFile(join(folder,name),data);
  return folder;
}

test('the engine kit records checksums and matches the score, road, light, frame count and saved version',async()=>{
  const files=createStreetFiles(take);
  const script=await gameFiles();
  assert.deepEqual(Object.keys(script),['project.godot','street.tscn','street.gd','README.md']);
  assert.ok(!script['street.gd'].includes('\r'));
  const plan=JSON.parse(files['street.json']);
  assert.equal(plan.layoutVersion,15);
  assert.equal(plan.geometry.lots.length,14);
  assert.equal(plan.settings.middle,6);
  assert.equal(plan.road[128][1],5);
  assert.equal(plan.film.frames.length,288);
  assert.equal(plan.lighting.horizon,'#776683');
  assert.equal(plan.checks.clear,true);
  assert.equal(plan.files.length,3);
  for(const f of plan.files) {
    assert.equal(files[f.filename].length,f.bytes);
    assert.equal(createHash('sha256').update(files[f.filename]).digest('hex'),f.sha256);
  }
  const sound=files['music.wav'];
  assert.equal(sound.readUInt32LE(24),48000);
  assert.equal(sound.readUInt32LE(40),12*48000*2);
  assert.ok(sound.subarray(72000,92000).some(x=>x!==0));
});

for(const [name,street] of [['steep street',take],['tour street',{version:1,config:example,checks:checkStreet(layout(example))}]])
test('Godot imports the '+name+', runs the exact camera tracks and walks all three stars to the beacon', {skip:!godot},async t=>{
  const folder=await unpack(t,street);
  const command=args=>run(godot,['--headless','--path',folder,...args],
    {cwd:folder,windowsHide:true,timeout:56000,maxBuffer:1024*1024});
  const ok=async args=>{
    const {stdout,stderr}=await command(args);
    assert.doesNotMatch(stderr,/ERROR|SCRIPT ERROR/u);
    return stdout;
  };
  await ok(['--import']);
  const check=`extends SceneTree

func _initialize():
    check.call_deferred()

func check():
    var game = load("res://street.tscn").instantiate()
    root.add_child(game)
    await process_frame
    game.set_process(false)
    var valid = game.cameras.size()==4 and game.animation.has_animation("MarketFilm")
    valid = valid and game.get_node("Wall_W1").get_child(0).shape is BoxShape3D
    valid = valid and game.find_children("*","StaticBody3D",true,false).size()==28
    valid = valid and game.walker.current and game.music.stream.get_length()>=11.99
    for lot in game.recipe.lots:
        var shop = game.scenery.find_child("Shop_"+lot.id,true,false)
        valid = valid and game.blocked(lot.x,lot.d) and shop.global_position.distance_to(Vector3(lot.x,lot.y,32-lot.d))<0.001
    game.travel(1,0,0.06)
    var seen = game.north
    game.toggle_film()
    var error=0.0
    var angle=0.0
    var original=0.0
    for j in range(288):
        game.use_original_poses=false
        game.frame(j)
        var pose = game.recipe.film.frames[j]
        var cam = game.cameras[int(pose.index)]
        var from = Vector3(pose.eye[0],pose.eye[1],pose.eye[2])
        var to = Vector3(pose.look[0],pose.look[1],pose.look[2])
        error=maxf(error,cam.global_position.distance_to(from))
        angle=maxf(angle,(-cam.global_basis.z).angle_to((to-from).normalized()))
        valid=valid and cam.current and absf(cam.fov-pose.fov)<0.01
        game.use_original_poses=true
        game.frame(j)
        original=maxf(original,cam.global_position.distance_to(from))
        valid=valid and (-cam.global_basis.z).angle_to((to-from).normalized())<0.00001
    print("max camera deviation ",error," m ",angle," rad, restored ",original," m")
    valid=valid and original<0.00001
    valid=valid and error<0.0001 and angle<0.00001
    game.toggle_film()
    valid=valid and game.north==seen and game.walker.current
    for i in range(900):
        var offset=0.0
        if game.picked < 3:
            var star = game.recipe.stars[game.picked]
            offset=star.x-game.road(star.d)
        offset-=game.east-game.road(game.north)
        game.travel(1,clampf(offset*12,-1,1),1.0/60)
        valid=valid and not game.blocked(game.east,game.north)
        if game.finished: break
    print("walk ",game.north," picked ",game.picked," finished ",game.finished)
    valid=valid and game.finished and game.picked==3
    game.reset()
    valid=valid and game.north==0 and game.picked==0 and not game.finished
    print("street-check ",valid)
    game.queue_free()
    # Give the audio mixer time to release the just-stopped WAV.
    await create_timer(0.24).timeout
    quit(0 if valid else 1)
`;
  await writeFile(join(folder,'validate.gd'),check);
  const result=await ok(['--quit-after','350','--script','res://validate.gd']);
  assert.match(result,/street-check true/u);
  t.diagnostic(result.split('\n').filter(s=>/^(?:max camera|walk )/u.test(s)).join(' · '));
  await ok(['--quit-after','8']);
});

import { fileURLToPath } from 'node:url';
import { readFile,rename } from 'node:fs/promises';
import { blenderSceneWriter } from '../src/blender-scene.mjs';

test('Blender opens the packed scene after relocation with materials, audio, regions and exact cut cameras',
  {skip:!blender,timeout:160000},async t=>{
    const folder=await unpack(t);
    const make=blenderSceneWriter(blender,fileURLToPath(new URL('../src/blender/street.py',import.meta.url)));
    const file=join(folder,'street.blend');
    const version=await make(folder,file,[file]);
    assert.match(version,/^\d+\.\d+/u);
    const original=await readFile(file);
    assert.ok(original.length>500000);
    assert.ok(!original.includes(Buffer.from(folder))&&!original.includes(Buffer.from(folder.replaceAll('\\','/'))));
    if(process.env.USERPROFILE)assert.ok(!original.includes(Buffer.from(process.env.USERPROFILE)));
    const dest=await mkdtemp(join(tmpdir(),'gb-relocated-scene-'));
    t.after(()=>rm(dest,{recursive:true,force:true,maxRetries:3}));
    const path=join(dest,'test.blend');
    await rename(file,path);
    const verify=`import bpy, sys, math, json
from mathutils import Vector
scene = bpy.context.scene
assert (scene.render.fps,scene.frame_start,scene.frame_end) == (24,1,288)
assert len(scene.timeline_markers) == 4
assert len(bpy.data.sounds) == 1 and bpy.data.sounds[0].packed_file
pics=[i for i in bpy.data.images if i.type == 'IMAGE' and i.size[0] == 512]
assert len(pics)==1 and pics[0].packed_file
assert not bpy.data.libraries
assert len([o for o in scene.objects if o.type == 'CAMERA'])==4
bible=json.loads(bpy.data.texts["street.json"].as_string())
def local(q):
    return Vector((q[0],-q[2],q[1]))
for lot in bible["lots"]:
    obj = scene.objects["Shop_"+lot["id"]]
    assert (obj.matrix_world.translation - Vector((lot["x"],lot["d"]-32,lot["y"]))).length < .0001
    assert len(obj.children)>=2
for j,pose in enumerate(bible["film"]["frames"]):
    scene.frame_set(j+1)
    c = scene.camera
    assert c.name == "Camera_0"+str(pose["index"]+1), (j,c.name)
    assert (c.matrix_world.translation-local(pose["eye"])).length < .0001
    direction = c.matrix_world.to_quaternion() @ Vector((0,0,-1))
    assert (direction - (local(pose["look"]) - local(pose["eye"])).normalized()).length < .0001
    assert abs(math.degrees(c.data.angle_y)-pose["fov"])<.001
print("Street cameras and scene matched")
`;
    const check=join(dest,'check-street.py');
    await writeFile(check,verify);
    const {stdout}=await run(blender,['--background','--factory-startup','--disable-autoexec',path,
      '--python-exit-code','1','--python',check],{cwd:dest,windowsHide:true,timeout:50000,maxBuffer:1024*1024});
    assert.match(stdout,/Street cameras and scene matched/u);
  });
