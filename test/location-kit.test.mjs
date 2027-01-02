import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {extract,studio,unzip} from './fixtures/scene-studio.mjs';
import {createLayoutExporter} from '../src/rooms/export.mjs';
import {empty,addRoom,addOpening,addProp} from '../src/rooms/plan.mjs';
import {fromDrawings,through} from '../src/rooms/flights.mjs';
import {sample} from '../src/rooms/transfer.mjs';
import {locationCollision} from '../src/rooms/location-kit.mjs';
import {area,degree,contains} from '../src/rooms/geometry.mjs';

const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' differs from '+b);
const input={flight:0,light:'blue',lens:96,input:null,down:false};
const allowed=/^(?:(?:native|Unreal|Stage|maps)\/)*(?:\.gdignore|[A-Za-z0-9-]+\.[A-Za-z0-9]+)$/u;

function floor(x,n){
  const v=empty();
  v.name='Unlisted building';v.source='Private planning note';
  addRoom(v,[x-7,n-7],[x+7,n+7]);
  v.walls[0].id='personal-mark';
  addOpening(v,v.walls[2].id,7,'window');
  addProp(v,'lamp',[x+5,n+4]);
  addProp(v,'bench',[x-5,n+5]).angle=20;
  return v;
}

async function session(t,{heading=34,down=false,light=input.light}={}){
  const scratchRoot=await mkdtemp(join(tmpdir(),'gb-connected-kit-'));
  t.after(()=>rm(scratchRoot,{recursive:true,force:true,maxRetries:4}));
  const exporter=createLayoutExporter({executable:blender,scratchRoot});
  const {store,p,other,send,accessKey}=await studio(t,{layoutExporter:exporter});
  const rooms=store.library.places.rooms;
  const lower=rooms.save(p,'design','',JSON.stringify(floor(0,0)));
  const upper=rooms.save(p,'design',lower.id,JSON.stringify(floor(25,-18)));
  const spec={name:'Confidential stage',levels:[lower.id,upper.id],
    stairs:[{from:[0,0],to:[25,-18],rise:3.7,run:5,heading}]};
  const place=store.connectedPlaces.save(p,{id:randomUUID(),parent:'',record:JSON.stringify(spec)});
  const key=store.locationWalks.save(p,place.id,JSON.stringify({...input,down,light}));
  const walk=store.locationWalks.open(p,place.id,key);
  const path='/studio/projects/'+p+'/places/floors/'+place.id+'/direct/'+key;
  const fields={confirm:'yes',editor:'glb',quality:'fast'};
  const get=(opts,auth,pathname=path)=>send(pathname+'/kit',{...fields,...opts},auth);
  const hidden=[accessKey,p,upper.id,lower.id,key,place.id,scratchRoot,'Unlisted building','Confidential stage','personal-mark','Private planning note'];
  async function download(editor,quality='fast'){
    const response=await get({editor,quality});
    if(response.status!==200)assert.fail((await response.text()).slice(-660));
    assert.match(response.headers.get('content-disposition'),/^attachment; filename="location-[a-z]+-route-1.zip"$/);
    assert.match(response.headers.get('cache-control'),/no-store/);
    const files=await unzip(response,allowed);
    const kit=JSON.parse(files['layout.json']);
    for(const [name,{sha256,bytes}] of Object.entries(kit.files)){
      assert.equal(files[name].length,bytes);
      assert.equal(createHash('sha256').update(files[name]).digest('hex'),sha256);
    }
    for(const [name,bytes] of Object.entries(files))
      for(const privateText of hidden)assert.ok(!bytes.includes(Buffer.from(privateText)),name+' includes a private field');
    assert.deepEqual(await readdir(scratchRoot),[]);
    return {kit,files};
  }
  return {walk,path,p,other,send,get,download};
}

const documentOf=file=>JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());

test('the location kit splits ceilings, places each pivot and makes a flush collision ramp through two slabs',async t=>{
  const {walk,path,p,other,send,get,download}=await session(t);
  assert.match(await (await send(path)).text(),/Open this set in another editor/);
  assert.equal((await get({},false)).status,401);
  assert.equal((await get({},true,path.replace(p,other))).status,404);
  for(const opts of [{editor:'photo'},{confirm:'no'},{quality:'invalid'},{any:'extra'}])assert.equal((await get(opts)).status,400);
  const {kit,files}=await download('glb');
  assert.equal(kit.format,'gamebrain.location.v1');
  assert.ok(!files['Unreal/Stage/Shot.usda']&&!files['native/layout.blend']);
  assert.equal(kit.location.levels[1].base,3.7);
  assert.equal(kit.film.frames.length,walk.frames.length);
  for(const [i,pose] of walk.frames.entries()){
    const view=kit.film.frames[i];
    assert.equal(JSON.stringify(view),JSON.stringify({...sample(pose),level:pose.level,climb:pose.climb}));
  }
  const doc=documentOf(files['layout.glb']),proxy=documentOf(files['collision.glb']);
  const named=new Map(doc.nodes.map(node=>[node.name,node]));
  assert.equal(named.size,doc.nodes.length);
  assert.deepEqual(named.get('level-2-bench-1').translation,[-5,3.7,-5]);
  near(named.get('level-2-ceiling-1').translation[1],7);
  assert.equal(named.get('flight-1').extras.kind,'staircase');
  assert.equal(doc.animations[0].channels.length,2);
  for(const n of proxy.nodes)assert.ok(named.has(n.extras.owner),n.extras.owner);
  const stage=fromDrawings(walk.clean),[f]=stage.flights;
  const {items,pivots}=locationCollision(stage);
  const ramp=items.find(i=>i.id.startsWith('proxy-ramp-'));
  const angle=ramp.rotation[0]*degree;
  for(const side of [-1,1]){
    const z=ramp.size[2]/2*side;
    const n=z*Math.cos(angle)-ramp.size[1]/2*Math.sin(angle);
    const [east,north]=through(f,0,n);
    const y=ramp.xyz[1]+z*Math.sin(angle)+ramp.size[1]/2*Math.cos(angle);
    const [x,b]=through(f,0,side*f.run/2);
    near(east+ramp.xyz[0],x);near(north-ramp.xyz[2],b);near(y,side>0?3.7:0);
  }
  for(const owner of ['level-1-ceiling-1','level-2-floor-1']){
    const slabs=items.filter(s=>pivots.get(s.id).extras.owner===owner);
    near(slabs.reduce((n,s)=>n+area(s.points),0),196-5*1.5);
    for(const s of slabs)assert.ok(!contains(s.points,0,0));
  }
});

test('the extra practical lights arrive in the editor kit with the exact saved camera',async t=>{
  const {download,walk}=await session(t,{light:'lantern'});
  const {kit,files}=await download('usd');
  assert.equal(kit.light.time,'lantern');
  assert.equal(kit.fill.length,3);
  assert.equal(kit.film.frames.length,walk.frames.length);
  for(const lamp of kit.fill){
    near(Math.hypot(...lamp.forward),1);
    assert.ok(files['Unreal/Stage/Shot.usda'].toString().includes(lamp.name));
  }
});

test('Blender reopens the connected set alone and imports both OpenUSD layers with the original lens',
  {skip:!blender,timeout:180000},async t=>{
  const {walk,download}=await session(t,{down:true});
  const {files,kit}=await download('blender','full');
  const {root}=await extract(t,{'scene.blend':files['native/layout.blend']});
  assert.match(files['README.md'].toString(),/Blender [0-9]+\./);
  const verify=`import bpy, math, json
from mathutils import Vector
scene = bpy.context.scene
data = json.loads(bpy.data.texts["layout.json"].as_string())
assert len(data["location"]["levels"]) == 2 and not bpy.data.libraries
assert scene.render.fps == 24 and scene.frame_start == 1 and scene.frame_end == len(data["film"]["frames"])
for i, frame in enumerate(data["film"]["frames"]):
    scene.frame_set(i+1)
    cam = scene.camera
    x, y, z = frame["eye"]
    assert (cam.matrix_world.translation - Vector((x,-z,y))).length < .00001
    x, y, z = frame["forward"]
    assert (cam.matrix_world.to_quaternion() @ Vector((0,0,-1)) - Vector((x,-z,y))).length < .00001
    assert abs(math.degrees(cam.data.angle_x)-96) < .001
groups = bpy.data.collections
assert groups["Collision"].hide_render and groups["Collision"].hide_viewport
assert set(groups["Geometry"].children.keys()) == {"Level 1", "Level 2", "Stairs"}
assert "flight-1" in groups["Stairs"].objects
assert len(groups["Stair fill"].objects) == 2
assert all(light.data.type == "AREA" and light.data.energy > 0 for light in groups["Stair fill"].objects)
assert abs(groups["Level 2"].objects["level-2-ceiling-1"].location.z - 7) < .0001
assert groups["Level 2"].objects["Light level-2-lamp-1"].location.z > 5
assert len(groups["Collision"].objects) == data["collision"]["objects"]
images = [im for im in bpy.data.images if im.type=="IMAGE" and im.size[0]==512]
assert images and all(im.packed_file for im in images)
print("Checked native take", len(data["film"]["frames"]))
`;
  await writeFile(join(root,'check.py'),verify);
  const run=async(cwd,args,script)=>promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec',
    ...args,'--python-exit-code','17','--python',script],{cwd,windowsHide:true,timeout:75000});
  const native=await run(root,[join(root,'scene.blend')],join(root,'check.py'));
  assert.ok(native.stdout.includes('Checked native take '+walk.frames.length));
  const stage=await download('usd','full');
  const {root:usd}=await extract(t,stage.files);
  assert.equal(stage.kit.stage.last,walk.frames.length-1);
  assert.equal(stage.kit.geometry.objects,kit.geometry.objects);
  const check=await run(usd,[],fileURLToPath(new URL('./check-room-stage.py',import.meta.url)));
  assert.match(check.stdout,/OpenUSD validators/);
  assert.ok(check.stdout.includes('Checked geometry '+walk.frames.length+' frames'));
  assert.ok(check.stdout.includes('Checked collision '+walk.frames.length+' frames'));
});

const godot=process.env.GAMEBRAIN_TEST_GODOT;
test('a playable Godot project includes the editable set, both controllers and only the matching route marks',async t=>{
  const {download,walk}=await session(t);
  const {files,kit}=await download('godot','blockout');
  assert.match(files['layout.tscn'].toString(),/res:\/\/connected.gd/);
  assert.match(files['README.md'].toString(),/Walk here/);
  assert.ok(files['project.godot']&&files['connected.gd']&&files['layout.gd']);
  assert.equal(kit.marks.at(-1),walk.frames.length-1);
  assert.ok(kit.marks.length>1);
  assert.equal(kit.fill.length,0);
  assert.ok(!files['Unreal/Stage/Shot.usda']&&!files['native/layout.blend']);
});

for(const down of [true,false])test('Godot takes over a stair shot '+(down?'down':'up')+' and retraces the ending',
  {skip:!godot,timeout:120000},async t=>{
    const {download}=await session(t,{down,heading:down?-28:34});
    const {files}=await download('godot');
    const {root}=await extract(t,files);
    const start=async args=>{
      const {stdout,stderr}=await promisify(execFile)(godot,['--headless','--path',root,...args],{
        cwd:root,windowsHide:true,timeout:55000,maxBuffer:1024*1024});
      assert.doesNotMatch(stderr+stdout,/SCRIPT ERROR|ERROR:|leaked at exit/);
      return stdout;
    };
    await start(['--import']);
    await writeFile(join(root,'check.gd'),`extends SceneTree

func _initialize():
    check.call_deferred()

func check():
    var game = load("res://layout.tscn").instantiate()
    root.add_child(game)
    game.set_physics_process(false)
    await physics_frame
    await physics_frame
    var ok: bool = game.eye.current and game.has_node("Set") and game.has_node("Surfaces")
    var f: Dictionary = game.data.location.flights[0]
    var along := Vector2.DOWN.rotated(-deg_to_rad(f.heading))
    var side := Vector2.RIGHT.rotated(-deg_to_rad(f.heading))
    var direction := along if int(game.data.film.start.level) == 0 else -along
    var size: int = game.data.film.frames.size()
    var middle := int(size / 2.0)
    var first := int(game.data.film.start.level)
    var last := 1 - first
    game.show_film()
    for index in size:
        game.show_frame(index)
        var pose = game.data.film.frames[index]
        ok = ok and game.eye.position.distance_to(game.vec(pose.eye)) < 0.00001
        ok = ok and (-game.eye.global_basis.z).angle_to(game.vec(pose.forward)) < 0.00001
        ok = ok and absf(game.eye.fov - pose.horizontalFov) < 0.00001
        ok = ok and game.scrub.value == index + 1
    game.scrub.value = middle + 1
    var here: Vector3 = game.eye.position
    game._physics_process(0.2)
    ok = ok and game.paused and game.frame == middle
    game.take_over()
    game._physics_process(0.1)
    ok = ok and game.flight == 0 and game.frame == -1 and here.distance_to(game.eye.position) < 0.00001
    game.travel(side * 1.35)
    game.follow_floor(0)
    var drift: float = (game.eye.position - here).length()
    ok = ok and absf(drift - float(game.data.walker.lane)) < 0.0001
    game.travel(-side * drift)
    game.travel(-direction * 3.25)
    game.follow_floor(0)
    ok = ok and game.flight == -1 and game.level == first
    var a: float = game.eye.position.y
    game.restart()
    for i in 153:
        game.travel(direction * 0.04)
        game.follow_floor(0)
    var b: float = game.eye.position.y
    ok = ok and game.level == last and game.flight == -1 and absf(absf(a-b)-3.7) < 0.0001
    game.eye.rotation.x = 0
    game.follow_floor(0)
    var done: bool = game.marker > 0 and game.marker == game.data.marks.size()
    ok = ok and done
    # Come around the outside of the stair and walk into the guard.
    game.travel(side * 2)
    game.travel(-direction * 3.06)
    game.travel(-side * 3)
    game.follow_floor(0)
    var guard: float = Vector2(game.eye.position.x, -game.eye.position.z).dot(side)
    ok = ok and game.flight == -1 and game.level == last and guard >= 1.029 and guard < 1.12
    # The room walls stop motion before the edge even on the upper floor.
    game.travel(Vector2(1, 0) * 15)
    game.follow_floor(0)
    var wall: float = game.eye.position.x
    ok = ok and wall > 6 and wall < 6.72
    print("checked=", ok, " direction=", first, " to ", last, " eye=", a, " -> ", b, " lane=", drift, " guard=", guard, " wall=", wall, " matched=", done)
    game.free()
    quit()
`);
    assert.match(await start(['--quit-after','65','--script','res://check.gd']),/checked=true/);
  });
