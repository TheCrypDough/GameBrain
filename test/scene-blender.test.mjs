import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {keepMorning} from '../src/story-lab/next-morning.mjs';
import {execFile} from 'node:child_process';
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {studio,unpack} from './fixtures/scene-studio.mjs';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {filmPlan,filmCaptions} from '../src/story-lab/film.mjs';
import {cutData,filmSource} from '../src/story-lab/engine/project.mjs';
import {createLayoutExporter} from '../src/rooms/export.mjs';
import {observatory} from '../src/rooms/practice.mjs';

const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const run=promisify(execFile);
async function folder(t){
  const path=await mkdtemp(join(tmpdir(),'gb-cut-'));
  t.after(()=>rm(path,{recursive:true,force:true,maxRetries:3}));
  return path;
}

test('only a configured host and the current reviewed set offer the editable film',async t=>{
  const {save,approve,base,send}=await studio(t);
  const take=save(),review=approve(take),url=base+'/'+take.id;
  const html=await (await send(url)).text();
  assert.doesNotMatch(html,/data-download-blender/u);
  assert.match(html,/Configure Blender/u);
  assert.match(html,/data-download-godot/u);
  assert.equal((await send(url+'/blender',{review})).status,409);
  const plain=save(borrowedHour,null);
  assert.equal((await send(base+'/'+plain.id+'/blender',{review:approve(plain)})).status,409);
  const scratchRoot=await folder(t);
  const host=await studio(t,{layoutExporter:createLayoutExporter({scratchRoot,executable:join(scratchRoot,'absent')})});
  const next=host.save(),link=host.base+'/'+next.id,post=link+'/blender';
  assert.doesNotMatch(await (await host.send(link)).text(),/data-download-blender/u);
  assert.equal((await host.send(post,{review})).status,409);
  const proof={review:host.approve(next)};
  assert.match(await (await host.send(link)).text(),/data-download-blender/u);
  assert.equal((await host.send(post,proof,false)).status,401);
  assert.equal((await host.send(post,proof,true,'https://other.invalid')).status,403);
  assert.equal((await host.send(post,{...proof,script:'custom'})).status,400);
  assert.equal((await host.send(post.replace(host.p,host.other),proof)).status,404);
  const fail=await host.send(post,proof);
  assert.equal(fail.status,409);
  assert.ok(!(await fail.text()).includes(scratchRoot));
  assert.deepEqual(await readdir(scratchRoot),[]);
  host.save({...next.scene,film:'left'},undefined,next.id);
  assert.equal((await host.send(post,proof)).status,409);
  assert.doesNotMatch(await (await host.send(link)).text(),/data-download-blender/u);
});

test('film source follows only the chosen path including its exact camera and timed action',async t=>{
  const {save,p}=await studio(t);
  for(const film of ['left','right']){
    const take=save({...borrowedHour,film,line:'A → B <c> & “Café”'});
    const source=await filmSource(take,async({directedFilm})=>({'layout.json':JSON.stringify(directedFilm)}));
    const doc=JSON.parse(source['cut.json']),movie=JSON.parse(source['layout.json']);
    const {shots}=cutData(take),track=[...shots.opening,...shots[film]];
    assert.deepEqual(movie.frames,track.map(f=>f.camera));
    assert.deepEqual(doc.boats,track.map(f=>f.boats));
    assert.deepEqual(doc.starts,[0,108,228,348]);
    assert.equal(source['Film.vtt'],filmCaptions(filmPlan(take.scene)));
    const other=film==='left'?'right':'left';
    for(const data of Object.values(source)){
      for(const omit of [p,take.id,take.scene.secret,take.scene.prose,take.scene[other+'Reply'],take.scene[other+'Later']])
        assert.ok(!data.includes(omit));
    }
  }
});

for(const part of ['ferry','custom','school','post'])test('relocated Blender film matches every frame of '+part,
  {skip:!blender,timeout:175000},async t=>{
    const coast=part==='ferry';
    const scratchRoot=await folder(t),cwd=await folder(t);
    const {p,save,base,approve,store,send}=await studio(t,{layoutExporter:createLayoutExporter({scratchRoot,executable:blender})});
    const room=observatory();
    room.name='Private house';room.source='Survey receipt';room.walls[0].id='wall-private';
    const record=store.library.places.rooms.save(p,'design','',JSON.stringify(room));
    const take=coast?save():part!=='custom'?keepMorning(store.storyLab,p,{id:randomUUID(),part}):
      save({...borrowedHour,line:'A → B <c> & “Café”',film:'left',reveal:20,handoff:130,reaction:71,payoff:45},
      {...tideMarks,event:'none',source:record.id,light:'blue'});
    const review=approve(take);
    const files=await unpack(await send(base+'/'+take.id+'/blender',{review}),'blender');
    assert.deepEqual(Object.keys(files).sort(),['Film.blend','Film.vtt','README.md']);
    assert.deepEqual(await readdir(scratchRoot),[]);
    const plan=filmPlan(take.scene);
    assert.equal(files['Film.vtt'].toString(),filmCaptions(plan));
    const other=take.scene.film==='left'?'right':'left';
    for(const data of Object.values(files)){
      for(const item of [p,record.id,room.source,room.name,room.walls[0].id,review,take.id,'Hidden author notes','Private author',
        take.scene.want,take.scene.prose,take.scene.secret,take.scene[other+'Later'],take.scene[other+'Reply'],
        scratchRoot,process.env.USERPROFILE,process.env.HOME].filter(v=>v&&v.length>4)){
        assert.ok(!data.includes(item)&&!data.includes(item.replaceAll('\\','/')));
      }
    }
    const {shots}=cutData(take);
    const poses=[...shots.opening,...shots[plan.branch]];
    await writeFile(join(cwd,'expected.json'),JSON.stringify({poses,coast,starts:plan.shots.map(s=>s.start),captions:filmCaptions(plan)}));
    await writeFile(join(cwd,'relocated.blend'),files['Film.blend']);
    const {stdout}=await run(blender,['--background','--factory-startup','--disable-autoexec','relocated.blend',
      '--python-exit-code','1','--python-expr',inspect],{cwd,windowsHide:true,timeout:50000});
    assert.match(stdout,/Verified all film frames/u);
  });

const inspect=`import bpy, json, math
from mathutils import Vector, Matrix
from pathlib import Path
e = json.loads(Path("expected.json").read_text(encoding="utf8"))
s = bpy.context.scene
assert (s.frame_start, s.frame_end, s.render.fps) == (1,len(e["poses"]),24)
assert sorted(m.frame for m in s.timeline_markers) == [i+1 for i in e["starts"]]
assert not bpy.data.libraries
assert all(im.packed_file for im in bpy.data.images if im.type == "IMAGE" and im.size[0])
assert bpy.data.texts["Film.vtt"].as_string() == e["captions"]
assert all(not t.use_module for t in bpy.data.texts)
assert bpy.data.collections["Collision"].hide_render
assert ("Sea" in s.objects) == e["coast"]
assert ("Ferry" in s.objects) == e["coast"]
def xyz(v):
    return Vector((v[0], -v[2], v[1]))
for i,p in enumerate(e["poses"]):
    s.frame_set(i+1)
    cam = s.camera
    assert (cam.matrix_world.translation-xyz(p["camera"]["eye"])).length < .00001
    gaze = cam.matrix_world.to_quaternion() @ Vector((0,0,-1))
    assert (gaze-xyz(p["camera"]["forward"])).length < .00001
    assert abs(math.degrees(cam.data.angle_x)-p["camera"]["horizontalFov"]) < .001
    if not e["coast"]:
        continue
    for key,name in [("left","Ferry"),("right","School")]:
        b = p["boats"][key]
        hull, base, model = s.objects[name], s.objects[name+" platform"], s.objects[name+" model"]
        assert hull.data == model.data
        assert hull.hide_render == (b["size"] <= .001)
        assert model.hide_render == (b["stemSize"] <= .001)
        if not hull.hide_render:
            assert (hull.matrix_world.translation-xyz(b["position"])).length < .00001
            x,y,z=b["rotation"]
            rot=Matrix.Rotation(y,3,"Z") @ Matrix.Rotation(x,3,"X") @ Matrix.Rotation(-z,3,"Y")
            assert (hull.matrix_world.to_3x3().col[0]-rot.col[0]*b["size"]).length < .00001
        if not base.hide_render:
            assert (base.matrix_world.translation-xyz(b["platform"])).length < .00001
            assert abs(model.matrix_world.to_scale().x-b["scale"]*.063) < .00001
print("Verified all film frames")
`;
