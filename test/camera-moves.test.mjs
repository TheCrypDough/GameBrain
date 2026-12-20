import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presets, newMove, poseAt, bake, retime, insertKey, readMove } from '../src/moves/path.mjs';

test('a camera move keeps every keyed pose and loops back without printing a duplicate closing frame',()=>{
  assert.deepEqual(Object.keys(presets),['orbit','follow','dive','ring','portal','relay']);
  for(const preset of Object.keys(presets)) {
    const move=readMove(newMove(preset));
    const take=bake(move);
    assert.equal(take.samples.length,144);
    assert.equal(take.fps,24);
    for(const {frame,eye,aim,subject,lens} of move.keys) {
      assert.deepEqual(take.samples[frame],{frame,eye,aim,subject,lens});
    }
    if(move.loop) {
      assert.notDeepEqual(take.samples[143].eye,take.samples[0].eye);
      assert.deepEqual(poseAt(move,144).eye,take.samples[0].eye);
    } else assert.equal(move.keys.at(-1).frame,143);
    assert.doesNotMatch(JSON.stringify(take),/project|title|note|user|credit|[a-zA-Z]:\\/u);
  }
  const shot=newMove('orbit');
  assert.equal(shot.loop,false);
  assert.deepEqual(poseAt(shot,72).eye,[0,-6,2]);
  assert.equal(newMove('ring').loop,true);
});

import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { openStudio } from '../src/studio-store.mjs';

const project=(studio,media='game')=>studio.createProject({creator:'Owner',title:'A day out',description:'Private',media});
const attempt=(spec=newMove(),parent=null)=>({id:randomUUID(),parent,title:'Quiet pier',notes:'Hold the red lantern',spec});
test('a film can lend a path to a game without giving away notes or a look, and both projects retain their own changes',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-camera-'));
  const path=join(dir,'studio.sqlite');
  let studio=openStudio(path);
  t.after(async()=>{studio.close();await rm(dir,{recursive:true,force:true})});
  const film=project(studio,'film');
  const game=project(studio);
  const moves=studio.library.moves;
  const draft=attempt({...newMove('ring'),place:'ice',actor:'glider'});
  const a=moves.save(film,draft);
  assert.equal(a.version,1);
  assert.equal(moves.save(film,draft).id,a.id);
  assert.throws(()=>moves.save(film,{...draft,title:'Different'}),{status:409});
  assert.throws(()=>moves.get(game,a.id),{status:404});
  assert.throws(()=>moves.share(game,a.id,'The arch'),{status:404});
  assert.throws(()=>moves.reuse(game,a.id,randomUUID()),{status:404});
  assert.deepEqual(moves.shelf(),[]);
  moves.share(film,a.id,'Smooth return');
  assert.doesNotMatch(JSON.stringify(moves.shelf()),/Quiet pier|Hold the red|glider|ice|Private/u);
  const b=moves.save(film,attempt(retime(a.spec,240),a.id));
  assert.equal(b.version,2);
  assert.throws(()=>moves.save(film,attempt(newMove('dive'),a.id)),{status:409});
  assert.throws(()=>moves.save(game,attempt(newMove('follow'),a.id)),{status:404});
  assert.deepEqual(moves.list(film).map(v=>v.id),[b.id]);
  assert.deepEqual(moves.history(film,b.id).map(v=>v.id),[b.id,a.id]);
  const copy=moves.reuse(game,a.id,randomUUID());
  assert.equal(copy.notes,'');
  assert.equal(copy.title,'Smooth return');
  assert.equal(copy.spec.place,'harbour');
  assert.equal(copy.spec.actor,'mark');
  assert.deepEqual(bake(copy.spec),bake(draft.spec));
  moves.share(film,a.id,null);
  assert.throws(()=>moves.reuse(game,a.id,randomUUID()),{status:404});
  assert.equal(moves.list(game).length,1);
  studio.close();
  studio=openStudio(path);
  assert.equal(studio.library.moves.get(film,a.id).spec.actor,'glider');
  assert.equal(studio.library.moves.get(game,copy.id).spec.frames,144);
  assert.equal(studio.library.moves.get(film,b.id).spec.frames,240);
});

import { frameView, stage, projectPoint } from '../src/moves/stage.mjs';
test('a gate crossing and camera framing have measurable depth even with no GPU',()=>{
  const move=newMove('follow'),world=stage(move);
  const key=poseAt(move,72);
  assert.deepEqual(key.subject,[0,0,1.65]);
  const centre=projectPoint(key,key.subject,384,216);
  assert.ok(Math.abs(centre.x-192)<1e-4&&Math.abs(centre.y-108)<1e-4);
  assert.ok(centre.z>3);
  const image=frameView(world,key,384,216);
  assert.equal(image.pixels.length,384*216*4);
  assert.ok(image.visible>45);
  const empty=frameView(stage({...move,actor:'none'}),key,384,216);
  assert.equal(empty.visible,0);
  assert.notDeepEqual(image.pixels,empty.pixels);
  assert.deepEqual(image.pixels,frameView(world,key,384,216).pixels);
  assert.equal(frameView(world,{...key,subject:[0,-6,1.2]},384,216).visible,0);
  assert.ok(frameView(stage(newMove('orbit')),poseAt(newMove(),72),384,216).visible>100);
});

test('a moving glider points its nose toward travel while a static mark has no yaw',()=>{
  const motion=newMove('follow');
  const world=stage(motion);
  assert.ok(world.heading[0]<0);
  assert.ok(world.heading[72]>0);
  assert.ok(world.heading.every(Number.isFinite));
  assert.equal(stage({...motion,actor:'mark'}).heading[72],0);
  assert.equal(stage({...motion,actor:'none'}).heading[0],0);
});

import { once } from 'node:events';
import { createStudioServer } from '../src/studio-server.mjs';
async function host(t,settings={},store=openStudio(':memory:')) {
  const accessKey=randomUUID();
  const film='/studio/projects/'+project(store,'film')+'/content/moves';
  const game='/studio/projects/'+project(store)+'/content/moves';
  const server=createStudioServer({store,accessKey,runner:{},...settings}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();store.close()});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,fields,from=origin)=>fetch(origin+path,{method:fields?'POST':'GET',redirect:'manual',
    headers:{origin:from,cookie},body:fields&&new URLSearchParams(fields)});
  assert.equal((await send(film)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(film,{})).status,401);
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  return {film,game,send,cookie,origin,store};
}
const form=draft=>({...draft,parent:draft.parent??'',spec:JSON.stringify(draft.spec)});
test('the private editor rejects stale saves, invalid paths and cross-project access while letting another project use a named move',async t=>{
  const {film,game,send}=await host(t);
  const data=form({...attempt(newMove('follow')),title:'Location <tag>',notes:'Never show this line'});
  assert.match(await(await send(film.slice(0,-6))).text(),/Camera moves/u);
  assert.equal((await send(film,data,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(film,{...data,spec:'[]'})).status,400);
  assert.equal((await send(film,{...data,spec:'!'})).status,400);
  assert.equal((await send(film,{...data,host:'other'})).status,400);
  const path=film+'/'+data.id;
  const reply=await send(film,data);
  assert.equal(reply.headers.get('location'),path);
  const source=await send(path);
  assert.equal(source.status,200);
  assert.doesNotMatch(await source.text(),/<tag>/u);
  assert.equal((await send(game+'/'+data.id)).status,404);
  const motion=await send(path+'/path.json');
  assert.equal(motion.status,200);
  assert.match(motion.headers.get('content-disposition'),/attachment/u);
  const exported=await motion.json();
  assert.equal(exported.samples.length,144);
  assert.doesNotMatch(JSON.stringify(exported),/Location|Never show|glider/u);
  assert.equal((await send(game+'/'+data.id+'/path.json')).status,404);
  assert.equal((await send(path+'/share',{label:'Rising light'})).status,303);
  assert.match(await(await send('/studio/library')).text(),/Rising light/u);
  const copy=randomUUID();
  assert.equal((await send(game+'/'+data.id+'/reuse',{id:copy})).headers.get('location'),game+'/'+copy);
  assert.doesNotMatch(await(await send(game+'/'+copy)).text(),/Never show|Location &lt;tag/u);
  assert.equal((await send(film,form(attempt(newMove(),data.id)))).status,303);
  assert.equal((await send(film,form(attempt(newMove('ring'),data.id)))).status,409);
  assert.equal((await send(path+'/remove',{})).status,303);
  assert.equal((await send(game+'/'+data.id+'/reuse',{id:randomUUID()})).status,404);
});

const chromiumPath=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('on phone and desktop directors can rehearse, insert an exact key, compare and save, then reopen the original', {skip:!chromiumPath},async t=>{
  const {film,game,origin,cookie}=await host(t);
  const { chromium }=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chromiumPath,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.on('request',r=>{if(!r.url().startsWith(origin+'/')) errors.push('outbound')});
  ui.setDefaultTimeout(4000);
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  const by=s=>ui.locator(s);
  const button=name=>ui.getByRole('button',{name,exact:true});
  const fit=async()=>assert.ok(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth));
  const set=async(s,n)=>{const input=by(s);await input.fill(String(n));await input.press('Tab')};
  await ui.goto(origin+film);
  await ui.waitForSelector('.cm-keys button');
  await fit();
  await by('[data-field=preset]').selectOption('follow');
  await button('Play').tap();
  await ui.waitForFunction(()=>+document.querySelector('[data-frame]').value>2);
  await button('Pause').tap();
  await set('[data-frame]',37);
  await button('Add key').tap();
  assert.equal(await by('[data-key=frame]').inputValue(),'37');
  await set('[data-key=lens]',47);
  await button('Undo').tap();
  assert.notEqual(await by('[data-key=lens]').inputValue(),'47');
  await button('Redo').tap();
  assert.equal(await by('[data-key=lens]').inputValue(),'47');
  await button('Compare').tap();
  assert.equal(await by('.cm-captions').isVisible(),true);
  await button('Overhead').tap();
  assert.ok(await by('canvas[data-over]').isVisible());
  await by('[name=title]').fill('Test camera');
  await button('Save move').tap();
  await ui.waitForURL(origin+film+'/*');
  const first=ui.url();
  await ui.setViewportSize({width:1280,height:820});
  await set('[data-frame]',37);
  assert.equal(await by('[data-key=lens]').inputValue(),'47');
  await set('[data-key=lens]',55);
  await button('Save v2').click();
  await ui.waitForURL(url=>url.href!==first);
  await button('Compare').click();
  assert.match(await by('[data-a]').textContent(),/v1/u);
  assert.match(await by('[data-b]').textContent(),/v2/u);
  await ui.locator('#shelf summary').click();
  await by('[name=label]').fill('Shared tracking');
  await button('Make v2 reusable').click();
  await ui.waitForURL(/#shelf$/u);
  await ui.goto(origin+game+'#shelf');
  await button('Use a copy of Shared tracking').click();
  await ui.waitForURL(origin+game+'/*');
  assert.equal(await by('[name=title]').inputValue(),'Shared tracking');
  assert.equal(await by('[data-field=actor]').inputValue(),'mark');
  await ui.goto(first);
  await set('[data-frame]',37);
  assert.equal(await by('[data-key=lens]').inputValue(),'47');
  await fit();
  await ui.setViewportSize({width:320,height:740});
  await fit();
  assert.deepEqual(errors,[]);
});

test('Guide teaches an actual camera rehearsal without covering the playhead, losing a draft or moving the frame', {skip:!chromiumPath},async t=>{
  const {film,origin,cookie}=await host(t);
  const { chromium }=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chromiumPath,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:1240,height:890}});
  ui.setDefaultTimeout(3000);
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  await ui.goto(origin+film);
  await ui.getByRole('button',{name:'Key at frame 72'}).click();
  await ui.locator('[name=title]').fill('Work in progress');
  await ui.getByRole('button',{name:'Open Studio guide'}).click();
  assert.equal(await ui.locator('.gb-lessons select option:checked').textContent(),'Direct a camera move');
  await ui.keyboard.press('Escape');
  assert.equal(await ui.locator('[name=title]').inputValue(),'Work in progress');
  assert.equal(await ui.locator('[data-frame]').inputValue(),'72');
  for(const width of [1240,960,375,320]){
    await ui.setViewportSize({width,height:890});
    await ui.evaluate(()=>window.scrollTo(0,0));
    await ui.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const clear=await ui.evaluate(()=>{
      const box=document.querySelector('.gb-coach').getBoundingClientRect();
      return [...document.querySelectorAll('.cm-time, .cm-keys, [data-readout], [data-scrub], #move-preview')]
        .every(el=>{const r=el.getBoundingClientRect();return r.bottom<=box.top||r.top>=box.bottom||r.right<=box.left||r.left>=box.right});
    });
    assert.equal(clear,true,'Guide overlap at '+width);
  }
});

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createLibraryFiles } from '../src/library-files.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createMoveExporter } from '../src/moves/export.mjs';
const native=process.env.GAMEBRAIN_TEST_BLENDER,encode=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const exec=promisify(execFile);

test('a saved move yields an editable Blender scene and synchronized silent guide with identical contact, one copy and a relocated restore',
  {skip:!(native&&encode),timeout:120000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-move-media-'));
  const root=join(dir,'original'),scratchRoot=join(root,'render-work');
  await mkdir(root);
  const storageDirectory=join(root,'library');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const exporter=createMoveExporter({executable:native,encode:true,scratchRoot,libraryFiles});
  let studio=openStudio(join(root,'studio.sqlite'));
  t.after(async()=>{studio.close();await rm(dir,{recursive:true,force:true,maxRetries:3})});
  const film=project(studio,'film');
  const take=studio.library.moves.save(film,attempt(newMove('follow')));
  const request={library:studio.library,projectId:film,id:take.id,stamp:take.stamp,check(){}};
  await assert.rejects(exporter({...request,stamp:'changed'}),{status:409});
  await exporter(request);
  const saved=studio.library.moves.outputs(film,take.id);
  assert.deepEqual(saved.map(row=>row.kind).sort(),['guide','scene']);
  await exporter(request);
  assert.equal((await readdir(storageDirectory)).length,2);
  assert.deepEqual(await readdir(scratchRoot),[]);
  const guide=saved.find(v=>v.kind==='guide'),scene=saved.find(v=>v.kind==='scene');
  const movie=join(storageDirectory,guide.id);
  const result=await inspectMedia(movie);
  const {frameRate,frameCount,codec,width,height}=result.streams[0];
  assert.deepEqual([result.streams.length,frameRate,frameCount,codec,width,height],[1,'24/1',144,'h264',768,432]);
  const {stdout}=await exec('ffmpeg',['-loglevel','error','-i',movie,'-vf','trim=start_frame=72:end_frame=73','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],
    {encoding:'buffer',maxBuffer:2000000});
  const expected=frameView(stage(take.spec),poseAt(take.spec,72),768,432).pixels;
  assert.equal(stdout.length,768*432*3);
  const error=stdout.reduce((sum,n,i)=>sum+Math.abs(n-expected[i+Math.floor(i/3)]),0)/stdout.length;
  assert.ok(error<6,'decoded video matches the browser guide, mean error '+error);
  const source=join(storageDirectory,scene.id);
  const bytes=await readFile(source);
  assert.ok(!bytes.includes('Quiet pier')&&!bytes.includes('red lantern')&&!bytes.includes(dir));
  // Reopen in a separate native process. Blender exposure 73 is Studio frame 72.
  const verify=`import bpy
from mathutils import Vector
s=bpy.context.scene
assert (s.frame_start,s.frame_end,s.render.fps)==(1,144,24)
assert s.camera.name=='MoveCamera'
assert len(s.timeline_markers)==5
assert s.camera.animation_data and s.camera.data.animation_data
for n in [1,73,144]:
    s.frame_set(n)
    assert s.camera.data.sensor_fit=='HORIZONTAL'
    assert abs(s.camera.data.lens-32)<0.0001
    camera,subject=s.camera,s.objects["Subject"]
    if n==73:
        assert (subject.location-Vector((0,0,1.65))).length<0.0001
        assert (camera.location-Vector((-.9,-3.8,1.4))).length<0.0001
    ray=camera.matrix_world.to_quaternion() @ Vector((0,0,-1))
    assert ray.dot((subject.location-camera.location).normalized())>.999999
print("Camera and subject verified")
`;
  const check=await exec(native,['--background','--factory-startup','--disable-autoexec',source,'--python-exit-code','1','--python-expr',verify],
    {cwd:dir,timeout:60000,windowsHide:true});
  assert.match(check.stdout,/Camera and subject verified/u);
  studio.close();
  const backup=join(dir,'backup'),recovered=join(dir,'restored');
  await backupStudio(root,backup);
  await restoreStudioBackup(backup,recovered);
  studio=openStudio(join(recovered,'studio.sqlite'));
  assert.deepEqual(studio.library.moves.outputs(film,take.id),saved);
  const restored=createLibraryFiles({storageDirectory:join(recovered,'library')});
  for(const row of saved) await restored.verify(studio.library.version(row.asset_id,row.id));
  await writeFile(movie,'replaced');
  await assert.rejects(exporter({...request,library:studio.library}),{status:409});
});

test('with only FFmpeg a director can pin a silent vertical guide, verify it and retry without duplicating it',
  {skip:!encode},async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-camera-film-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(root,'library');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const moveExporter=createMoveExporter({encode:true,scratchRoot:join(root,'scratch'),libraryFiles});
  const {film,send}=await host(t,{moveExporter,libraryFiles});
  const take=form(attempt({...retime(newMove('portal'),33),shape:'tall'}));
  const path=(await send(film,take)).headers.get('location');
  const html=await(await send(path)).text();
  assert.ok(html.includes('Pin silent guide')&&!html.includes('Pin scene and guide'));
  const pin=path+'/pin',stamp=html.match(/name="stamp" value="([a-f0-9]{64})"/u)[1];
  assert.equal((await send(pin,{stamp,ffmpeg:'other'})).status,400);
  for(const pass of [1,2])assert.equal((await send(pin,{stamp})).headers.get('location'),path+'#outputs','pin '+pass);
  const page=await(await send(path)).text();
  const video=page.match(/href="(\/studio\/library\/assets\/[^"]+\/download)"/u)[1];
  assert.equal((await send(video)).status,200);
  const list=await readdir(storageDirectory);
  assert.equal(list.length,1);
  const {streams:[clip]}=await inspectMedia(join(storageDirectory,list[0]));
  assert.deepEqual([clip.width,clip.height,clip.frameCount],[432,768,33]);
});

import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';

test('Canvas retains the private frame on a note, question and reply without passing the link to the model', async t=>{
  const workspace=await mkdtemp(join(tmpdir(),'gb-frame-chat-'));
  t.after(()=>rm(workspace,{recursive:true,force:true}));
  const store=openStudio(':memory:'),{missions}=store,seen=[];
  const backend={provider:'ollama',model:'camera:fixture',async installedDigest(){return 'b'.repeat(64)},
    async complete({messages}){
      seen.push(JSON.stringify(messages));
      return {complete:true,message:{role:'assistant',content:'Compare the eyelines after the cut.'}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  const {film,game,send}=await host(t,{runner},store);
  const base=film.split('/content')[0],projectId=base.split('/')[3],url=base+'/canvas';
  missions.saveScope(projectId,{workspace,mode:'yolo',actions:['plan'],agentIds:[specialistConsultant.id]});
  const take=store.library.moves.save(projectId,attempt());
  const query='?cameraMove='+take.id+'&frame=72';
  const formText=await(await send(url+query)).text();
  assert.ok(formText.includes('name="cameraMove" value="'+take.id+'"'));
  assert.match(formText,/name="cameraFrame" value="72"/u);
  const plain={brief:'Look at the horizon.',id:randomUUID(),cameraMove:take.id,cameraFrame:'72'};
  assert.equal((await send(game.split('/content')[0]+'/canvas',plain)).status,404);
  for(const wrong of [{cameraFrame:'144'},{cameraFrame:''},{cameraMove:''},{revisionId:randomUUID()},{standalone:'yes'}])
    assert.equal((await send(url,{...plain,...wrong})).status,400);
  assert.equal(store.conversation(projectId).recent.length,0);
  const question={...plain,id:randomUUID(),brief:'Will the edit read clearly?',scopeId:missions.scope(projectId).id,
    askTeam:'yes','role-editor':'yes'};
  for(const fields of [plain,question]){
    for(let i=0;i<2;i++){
      const response=await send(url,fields);
      assert.equal(response.status,303,(await response.text()).slice(-400));
    }
    assert.equal((await send(url,{...fields,cameraFrame:'73'})).status,409);
    const {cameraMove,cameraFrame,...unbound}=fields;
    assert.equal((await send(url,unbound)).status,409);
  }
  for(let i=0;i<6&&await worker.tick();i++)await runner.stop();
  assert.equal(seen.length,1);
  assert.ok(seen[0].includes(question.brief));
  assert.ok(!seen[0].includes(take.id)&&!seen[0].includes(take.title)&&!seen[0].includes(take.notes));
  store.library.moves.save(projectId,attempt(newMove('ring'),take.id));
  assert.deepEqual(store.conversation(projectId).recent.map(p=>p.kind).sort(),['brief','handoff','question']);
  for(const path of [base,url]){
    const html=await(await send(path)).text();
    assert.equal(html.split('href="'+url+query.replace('&','&amp;')+'"').length-1,3);
    assert.equal(html.split('Camera v1 · Frame 72').length-1,3);
  }
});

test('the camera handoff offers the exact frame to the appropriate people without sharing notes, a different revision or an automatic request',
  {skip:!chromiumPath},async t=>{
  const workspace=await mkdtemp(join(tmpdir(),'gb-camera-crew-'));
  t.after(()=>rm(workspace,{recursive:true,force:true}));
  const {film,game,send,origin,cookie,store}=await host(t,{runner:{validateTask(){throw Error('unexpected task')}}});
  const { chromium }=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chromiumPath,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:390,height:844}});
  ui.setDefaultTimeout(3500);
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  const errors=[],writes=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.on('request',r=>{if(r.method()!=='GET')writes.push(r.method())});
  for(const path of [film,game]) {
    const projectId=path.split('/')[3];
    store.missions.saveScope(projectId,{workspace,mode:'yolo',actions:['plan'],agentIds:[specialistConsultant.id]});
    const draft=form(attempt(newMove('follow')));
    const current=(await send(path,draft)).headers.get('location');
    await send(path,form(attempt(newMove('ring'),draft.id)));
    const query='/canvas?cameraMove='+draft.id+'&frame=72';
    assert.equal((await send((path===film?game:film).split('/content')[0]+query)).status,404);
    const destination=path.split('/content')[0]+query;
    assert.equal((await send(destination+'&revision='+randomUUID())).status,400);
    assert.equal((await send(destination.replace('frame=72','frame=144'))).status,400);
    await ui.goto(origin+current+'?at=72');
    await ui.locator('[data-camera-question]').click();
    await ui.waitForURL(origin+destination);
    assert.equal(await ui.locator('[data-compose] [name=revisionId]').count(),0);
    assert.match(await ui.locator('.lc-screen').innerText(),/v1 · frame 72/u);
    assert.equal(await ui.locator('#lc-text').inputValue(),'');
    await ui.locator('#lc-text').fill('Keep my notes');
    await ui.locator('[data-move-crew]').click();
    assert.equal(await ui.locator('#lc-text').inputValue(),'Keep my notes');
    await ui.locator('#lc-text').fill('');
    await ui.locator('[data-move-crew]').click();
    const draftText=await ui.locator('#lc-text').inputValue();
    assert.match(draftText,/frame 72.+24 fps/u);
    assert.match(draftText,/32 mm/u);
    assert.doesNotMatch(draftText,/Hold the red|Quiet pier/u);
    await ui.locator('.lc-picker[open]').waitFor();
    const people=await ui.locator('[data-member]:checked').evaluateAll(inputs=>inputs.map(i=>i.dataset.member));
    assert.deepEqual(people.sort(),['blender-camera-and-shots-specialist',path===film?'editor':'gameplay-designer']);
    await ui.keyboard.press('Escape');
    assert.equal(await ui.locator('#lc-text').inputValue(),draftText);
    await ui.locator('[data-move-link]').click();
    await ui.waitForURL(origin+current+'?at=72');
    assert.equal(await ui.locator('[data-frame]').inputValue(),'72');
    assert.equal(store.missions.list(projectId,4).length,0);
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
});

test('schema 112 upgrades in place, retaining existing work and accepting private moves',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-move-upgrade-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'studio.sqlite');
  const first=openStudio(path),id=project(first,'film');
  first.close();
  const old=new DatabaseSync(path);
  try {old.exec('DROP TABLE camera_discussion; DROP TABLE camera_output; DROP TABLE camera_shelf; DROP TABLE camera_move; PRAGMA user_version=112;')}
  finally {old.close()}
  const upgraded=openStudio(path);
  try{
    assert.equal(upgraded.project(id).title,'A day out');
    assert.deepEqual(upgraded.library.moves.shelf(),[]);
    const take=upgraded.library.moves.save(id,attempt());
    assert.equal(upgraded.library.moves.get(id,take.id).title,'Quiet pier');
  }finally{upgraded.close()}
});

test('schema 113 retains private motion and earlier posts when adding frame conversations', async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-move-link-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'studio.sqlite');
  const first=openStudio(path),id=project(first,'film');
  const take=first.library.moves.save(id,attempt());
  first.postBrief(id,{id:randomUUID(),brief:'Hold the lantern.'});
  first.close();
  const old=new DatabaseSync(path);
  try {old.exec('DROP TABLE camera_discussion; PRAGMA user_version=113;')}
  finally {old.close()}
  const upgraded=openStudio(path);
  try {
    assert.equal(upgraded.library.moves.get(id,take.id).stamp,take.stamp);
    assert.equal(upgraded.conversation(id).recent[0].body,'Hold the lantern.');
    const note=upgraded.postBrief(id,{id:randomUUID(),brief:'Enter at frame zero.'},undefined,undefined,
      {camera:{move:take.id,frame:0}});
    const post=upgraded.conversation(id).recent.find(row=>row.id===note);
    assert.deepEqual([post.camera_move,post.camera_version,post.camera_frame],[take.id,1,0]);
  } finally {upgraded.close()}
});

test('a key can move in time without corrupting the original, and invalid intervals and coincident cameras are refused',()=>{
  const move=newMove('follow');
  const inserted=insertKey(move,71);
  assert.equal(move.keys.length,5);
  assert.equal(inserted.keys[2].frame,71);
  assert.deepEqual(inserted.keys[2].eye,poseAt(move,71).eye);
  assert.throws(()=>insertKey(move,72));
  assert.throws(()=>retime(insertKey(inserted,70),24));
  assert.throws(()=>readMove({...move,frames:721}));
  assert.throws(()=>readMove({...move,shape:'__proto__'}));
  assert.throws(()=>readMove({...move,actor:['lantern']}));
  const broken=structuredClone(move);
  broken.keys[2].eye=[0,0,4];
  assert.throws(()=>readMove(broken),/frame 72/u);
  const slow=retime(move,287,24);
  assert.equal(slow.keys[2].frame,144);
  assert.deepEqual(poseAt(slow,144).subject,[0,0,1.65]);
});
