import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {keepMorning} from '../src/story-lab/next-morning.mjs';
import {execFile} from 'node:child_process';
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {studio,unpack} from './fixtures/scene-studio.mjs';
import {nextMorning,postage} from './fixtures/story-crossing.mjs';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {filmPlan,filmCaptions,sequencePlan} from '../src/story-lab/film.mjs';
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

test('Blender export checks the selected approvals again and never changes the reviewed cut',async t=>{
  const hold=Promise.withResolvers(),started=Promise.withResolvers();
  const layoutExporter={canBlend:true,async scene({route,recheck}){
    started.resolve(route);
    await hold.promise;
    recheck();
    assert.fail('A new take must stop the download');
  }};
  const host=await studio(t,{layoutExporter});
  const {first,left,fields}=nextMorning(host);
  const url=host.base+'/'+first.id+'/path-film',args={intent:'blender',subject:fields.review+'.left.'+fields.left+'.left'};
  const plain=host.save(postage,null);
  assert.equal((await host.send(url,{...args,subject:fields.review+'.left.'+plain.id+'.'+host.approve(plain)+'.right'})).status,409);
  assert.equal((await host.send(url,args,false)).status,401);
  assert.equal((await host.send(url,args,true,'https://other.invalid')).status,403);
  assert.equal((await host.send(url,{...args,script:'run'})).status,400);
  assert.equal((await host.send(url.replace(host.p,host.other),args)).status,404);
  assert.equal((await host.send(url,{...args,subject:fields.review+'.left.'+fields.left+'.third'})).status,409);
  const pending=host.send(url,args);
  const route=await started.promise;
  assert.deepEqual(route.map(take=>take.scene.film),['left','left']);
  assert.equal(host.lab.open(host.p,first.id).scene.film,first.scene.film);
  host.save({...left.scene,film:'left'},undefined,left.id);
  hold.resolve();
  assert.equal((await pending).status,409);
  assert.equal((await host.send(url,args)).status,409);
  assert.deepEqual(host.store.routeFilms.list(host.p,first.id),[]);
});

function expectations(chosen){
  const cut=sequencePlan(chosen.map(([take,arm])=>filmPlan({...take.scene,film:arm})));
  const tracks=chosen.map(([take,arm])=>{
    const {shots}=cutData(take);
    return [...shots.opening,...shots[arm]];
  });
  return {frames:cut.frames,shots:cut.shots,captions:filmCaptions(cut),tracks};
}

async function openRelocated(cwd,files,chosen){
  const expected=expectations(chosen);
  assert.deepEqual(Object.keys(files).sort(),['Film.blend','Film.vtt','OFL.txt','README.md']);
  assert.equal(files['Film.vtt'].toString(),expected.captions);
  assert.match(files['OFL.txt'].toString(),/SIL OPEN FONT LICENSE/u);
  assert.ok(files['README.md'].includes(expected.frames+' frames'));
  await writeFile(join(cwd,'expected.json'),JSON.stringify(expected));
  await writeFile(join(cwd,'relocated.blend'),files['Film.blend']);
  const script=fileURLToPath(new URL('fixtures/blender-route.py',import.meta.url));
  const {stdout}=await run(blender,['--background','--factory-startup','--disable-autoexec','-t','2','relocated.blend',
    '--python-exit-code','12','--python',script],{cwd,windowsHide:true,timeout:80000});
  assert.ok(stdout.includes('Checked all '+expected.frames+' frames and '+expected.shots.length+' caption strips'));
}

for(const choice of ['school','coast second','one set','return to the coast'])test('the Blender edit reopens every frame and timed caption · '+choice,
  {skip:!blender,timeout:175000},async t=>{
    const scratchRoot=await folder(t),cwd=await folder(t);
    const host=await studio(t,{layoutExporter:createLayoutExporter({scratchRoot,executable:blender})});
    const {first,left,right,fields,layout,office}=nextMorning(host);
    const visits=new Map([[first,fields.review],[left,fields.left.split('.')[1]]]);
    let chosen;
    if(choice==='school')chosen=[[first,'left'],[left,'left']];
    if(choice==='coast second')chosen=[[left,'right'],[first,'left']];
    if(choice==='one set')chosen=[[first,'right']];
    if(choice==='return to the coast'){
      const again=host.save({...postage,title:'At sea again',line:'Why did the boat turn around?'});
      visits.set(again,host.approve(again));
      chosen=[[first,'left'],[again,'right']];
    }
    const subject=chosen.map(([take,arm],index)=>[index?take.id:null,visits.get(take),arm].filter(Boolean).join('.')).join('.');
    const root=chosen[0][0].id,url=host.base+'/'+root+'/path-film';
    const files=await unpack(await host.send(url,{intent:'blender',subject}),'blender',true);
    assert.deepEqual(await readdir(scratchRoot),[]);
    assert.deepEqual(host.store.routeFilms.list(host.p,root),[]);
    const omit=[host.p,first.id,left.id,right.id,layout.id,office.id,'Hidden author notes','Private author','Private school',
      ...visits.values(),right.scene.leftLater,scratchRoot,process.env.USERPROFILE,process.env.HOME];
    if(choice!=='return to the coast')omit.push(right.scene.opening);
    for(const [{scene},arm] of chosen){
      const other=arm==='left'?'right':'left';
      omit.push(scene.want,scene.secret,scene.prose,scene[other+'Later'],scene[other+'Reply']);
    }
    for(const file of Object.values(files))for(const value of omit.filter(v=>v&&v.length>4))
      assert.ok(!file.includes(value)&&!file.includes(value.replaceAll('\\','/')),'Unexpected private data in the edit');
    await openRelocated(cwd,files,chosen);
  });

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone can download one staged Blender cut while the other ending has no set',
  {skip:!chrome||!blender,timeout:170000},async t=>{
    const scratchRoot=await folder(t);
    const host=await studio(t,{layoutExporter:createLayoutExporter({scratchRoot,executable:blender}),
      libraryFiles:{},filmPrinter:{ready:true}});
    const {first,left,fields}=nextMorning(host);
    const plain=host.save(postage,null),plainApproval=host.approve(plain);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(12000);
    const errors=[],sent=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/path-film'))sent.push(r.postData())});
    const auth=await page.request.post(host.origin+'/studio/sign-in',{form:{key:host.accessKey},headers:{Origin:host.origin},maxRedirects:0});
    assert.equal(auth.status(),303);
    await page.goto(host.origin+host.base+'/'+first.id+'/paths');
    const select=(name,value)=>page.locator('select[name='+name+']').selectOption(value);
    await select('left',fields.left);
    await select('right',plain.id+'.'+plainApproval);
    await page.locator('[data-path-preview]').click();
    const download=page.locator('[data-route-blender]'),mp4=page.locator('[data-route-film] [data-make-movie]');
    await download.waitFor();
    assert.ok(await download.isDisabled());
    assert.ok(await mp4.isEnabled());
    assert.match(await page.locator('[data-route-set-tip]').textContent(),/Stage and approve/u);
    await page.locator('[data-story-run][data-ready]').waitFor();
    const subject=fields.review+'.left.'+fields.left+'.left';
    await select('subject',subject);
    assert.ok(await download.isEnabled());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:100000}),download.click()]);
    assert.equal(await file.failure(),null);
    assert.equal(file.suggestedFilename(),'paths-blender-v1.zip');
    assert.equal(sent.length,1);
    assert.deepEqual(Object.fromEntries(new URLSearchParams(sent[0])),{subject,intent:'blender'});
    assert.ok(await mp4.isEnabled());
    assert.equal(await page.locator('select[name=subject]').inputValue(),subject);
    assert.ok((await page.locator('#route-selection').textContent()).includes(left.scene.left));
    assert.deepEqual(host.store.routeFilms.list(host.p,first.id),[]);
    assert.deepEqual(errors,[]);
  });
