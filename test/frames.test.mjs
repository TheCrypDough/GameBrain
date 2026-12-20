import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { compileSheet,defaults,sourceSample,ledger } from '../src/frames/spec.mjs';

const film={kind:'video',width:3840,height:2160,seconds:5};
const image={kind:'image',width:320,height:240};
const grid=(extra={})=>({...defaults('panels'),source:randomUUID(),title:'Four ideas',...extra});
const strip=(extra={})=>({...defaults('sprites'),source:randomUUID(),title:'Moon pool',...extra});

test('grid cuts use pixel edges and separate exclusive frame boundaries without stretching or including margins',()=>{
  const nine=compileSheet(grid({columns:3,rows:3}),film);
  assert.equal(nine.parts.length,9);
  assert.deepEqual(nine.parts[8].rect,{x:2560,y:1440,w:1280,h:720});
  const two=compileSheet(grid({borderX:12,borderY:4,gapX:8,gapY:4,
    shots:[{cell:4,label:'Return',from:36,to:70},{cell:1,label:'Opening',from:0,to:48}]}),film);
  assert.deepEqual(two.parts.map(c=>c.cell),[4,1]);
  assert.deepEqual(two.parts[0].rect,{x:1924,y:1082,w:1904,h:1074});
  assert.equal(two.parts[0].frames,34);
  assert.equal(two.parts[0].audio,false);
  assert.equal(two.parts[1].frames,48);
  assert.equal(two.parts[0].rect.x-two.parts[1].rect.x-two.parts[1].rect.w,8);
  const cost=ledger(two,[{cell:1,status:'keep'},{cell:4,status:'redo'}]);
  assert.deepEqual([cost.frames,cost.accepted,cost.seconds],[82,48,2]);
  assert.equal(cost.perSecond,null);
  for(const bad of [{columns:0},{rows:10},{gapX:3832},{gapY:-1},{borderY:1100},{shots:[two.plan.shots[0],two.plan.shots[0]]},
    {shots:[{cell:1,label:'End',from:0,to:121}]},{fps:23.976},{columns:NaN},{mode:'constructor'}])
    assert.throws(()=>compileSheet(grid(bad),film));
});
test('a sprite sheet keeps pivot, named states and loop rules. A sampled motion texture names the precise donor frames',()=>{
  const sheet=compileSheet(strip({columns:4,rows:3,states:[
    {name:'idle',first:1,last:4,speed:8,loop:true},
    {name:'land',first:7,last:10,speed:10,loop:false}],expected:['idle','fall','land'],pivotY:82}),image);
  assert.deepEqual(sheet.parts.at(-1).rect,{x:240,y:160,w:80,h:80});
  assert.equal(sheet.plan.pivotY,82);
  assert.deepEqual(sheet.missing,['fall']);
  assert.deepEqual(sheet.unused,[5,6,11,12]);
  assert.equal(sourceSample(sheet,'land',20),10);
  assert.equal(sourceSample(sheet,'idle',.5),1);
  const motion=compileSheet(strip({mode:'flipbook',columns:4,rows:2,first:2,stride:3,size:256}),film);
  assert.deepEqual(motion.parts.map(f=>f.frame),[2,5,8,11,14,17,20,23]);
  assert.deepEqual(motion.atlas,{width:1024,height:288,cellWidth:256,cellHeight:144});
  assert.throws(()=>compileSheet(strip({mode:'flipbook',first:116}),film));
  const state=sheet.plan.states[0];
  for(const states of [[state,state],[{...state,name:'run";print(4)'}],[{...state,last:65}],[{...state,loop:'yes'}]])
    assert.throws(()=>compileSheet(strip({states}),image));
  assert.throws(()=>compileSheet(strip(),film));
  assert.throws(()=>compileSheet(grid(),image));
});

import { exampleSheet,examplePlan } from '../src/frames/example.mjs';
import { keyPixel,packFrames,png } from '../src/frames/pixels.mjs';
test('real alpha is retained. Black, green and white keying, seam diagnostics and packing use each intended cell',()=>{
  assert.deepEqual(keyPixel([128,64,0,220],'keep'),[128,64,0,220]);
  assert.deepEqual(keyPixel([0,255,0,255],'green'),[0,0,0,0]);
  assert.deepEqual(keyPixel([0,0,0,255],'black'),[0,0,0,0]);
  assert.deepEqual(keyPixel([255,255,255,255],'white'),[0,0,0,0]);
  assert.deepEqual(keyPixel([128,64,0,255],'black'),[255,128,0,128]);
  const sheet=compileSheet(strip({columns:2,rows:1,gapX:2,borderX:1,pivotY:100}),{kind:'image',width:20,height:8});
  const data=Buffer.alloc(20*8*4,255);
  for(let x=0;x<20;x++)for(let y=0;y<8;y++)data[(y*20+x)*4]=x;
  const {pixels,report}=packFrames(sheet,data);
  assert.equal(pixels.length,16*8*4);
  assert.equal(pixels[8*4],11);
  assert.equal(pixels[15*4],18);
  assert.equal(report.edges.length,2);
  assert.ok(report.seams[0].horizontal>0);
  assert.equal(report.seams[0].vertical,0);
  assert.throws(()=>packFrames(sheet,data.subarray(4)));
  const demo=exampleSheet();
  const motion=compileSheet({...examplePlan(),source:randomUUID()},demo);
  assert.ok(demo.pixels.equals(exampleSheet().pixels));
  assert.equal(motion.plan.states.length,4);
  const result=packFrames(motion,demo.pixels);
  assert.equal(result.report.empty.length,0);
  assert.equal(result.report.edges.length,0);
  assert.ok(png(motion.atlas,result.pixels).length>800);
});

import { openStudio } from '../src/studio-store.mjs';
const digest=data=>createHash('sha256').update(data).digest('hex');
function setup(t){
  const store=openStudio(':memory:');
  const teardown=[()=>store.close()];
  t.after(async()=>{for(const step of teardown)await step()});
  const create=media=>store.createProject({title:'The tidal post',description:'A delivery before dawn.',creator:'Studio',media});
  const film=create('film'),game=create('game');
  function pin(project,title,kind,bytes=Buffer.from(title)){
    const snapshot={kind,id:randomUUID(),filename:kind==='video'?'original.mp4':'source.png',
      preview:kind==='video'?'video/mp4':'image/png',size:bytes.length,sha256:digest(bytes)};
    const file=store.library.save(null,{title,label:'Version A',credit:'Art team',rights:'Owned privately'},snapshot);
    store.library.pin(project,file.assetId,file.versionId);
    return file.versionId;
  }
  return {store,sheets:store.library.sheets,film,game,pin,teardown};
}
test('a saved crop holds its exact source, credit and geometry. Revisions keep independent reviews and outputs',t=>{
  const {store,sheets,film:project,game,pin}=setup(t);
  const source=pin(project,'Grid','video');
  const save=grid({id:randomUUID(),source,media:film,spent:10,separate:25});
  const saved=sheets.save(project,save),id=saved.id;
  assert.equal(sheets.save(project,save).id,id);
  assert.equal(saved.file.id,source);
  assert.equal(saved.sheet.parts.length,4);
  assert.throws(()=>sheets.save(game,{...save,id:randomUUID()}),{status:409});
  assert.throws(()=>sheets.open(game,id),{status:404});
  assert.throws(()=>sheets.save(project,{...save,gapX:20}),{status:409});
  assert.throws(()=>sheets.ready(project,id,'no'),{status:409});
  assert.throws(()=>sheets.review(project,id,saved.stamp,[{cell:1,status:'keep'}]),{status:409});
  const staged=saved.sheet.parts.map(c=>({id:randomUUID(),filename:'clip.mp4',size:1,sha256:digest(String(c.cell)),kind:'video',preview:'video/mp4'}));
  assert.throws(()=>sheets.finish(project,id,saved.stamp,staged.slice(1),{}),{status:409});
  assert.deepEqual(sheets.open(project,id).outputs,[]);
  sheets.finish(project,id,saved.stamp,staged,{});
  const prints=sheets.open(project,id).outputs;
  assert.equal(prints.length,4);
  assert.equal(prints[0].credit,'Art team');
  assert.equal(prints[0].rights,'Owned privately');
  assert.throws(()=>sheets.review(project,id,saved.stamp,[{cell:1,status:'keep',note:''}]));
  const entries=prints.map(({cell})=>({cell,status:cell===1?'keep':'drop',note:'Keep the brightest one.'}));
  sheets.review(project,id,saved.stamp,entries);
  assert.equal(ledger(saved.sheet,sheets.open(project,id).reviews).perSecond,2);
  const next=sheets.save(project,{...save,id:randomUUID(),parent:id,gapX:20});
  assert.equal(next.version,2);
  assert.equal(sheets.open(project,id).reviews.length,4);
  assert.deepEqual(sheets.open(project,next.id).outputs,[]);
  assert.deepEqual(sheets.history(project,id).map(s=>s.id),[next.id,id]);
  assert.throws(()=>sheets.save(project,{...save,id:randomUUID(),parent:id}),{status:409});
  store.library.unpin(project,source);
  assert.throws(()=>sheets.ready(project,id,saved.stamp),{status:409});
});

import { mkdtemp,writeFile,readFile,rm,readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { inspectMedia } from '../src/inspect-media.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createSheetWorker } from '../src/frames/render.mjs';
const hasFF=process.env.GAMEBRAIN_TEST_FFMPEG==='1',run=promisify(execFile);
const ff=async args=>(await run('ffmpeg',['-nostdin','-v','error','-threads','1',...args],
  {encoding:'buffer',maxBuffer:4*1024*1024,windowsHide:true,timeout:30000})).stdout;
async function fixture(t){
  const ctx=setup(t);
  const root=await mkdtemp(join(tmpdir(),'gb-panels-')),scratchRoot=join(root,'work');
  ctx.teardown.push(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:root});
  const worker=createSheetWorker({libraryFiles,scratchRoot,encode:true});
  async function add(project,kind,name,bytes){
    const id=ctx.pin(project,name,kind,bytes);
    await writeFile(join(root,id),bytes);
    return id;
  }
  async function video(){
    const target=join(root,'panels.mp4');
    await ff(['-f','lavfi','-i','color=red:s=320x180:r=24:d=2,drawbox=x=160:y=0:w=160:h=90:color=lime:t=fill,'+
      'drawbox=x=0:y=90:w=160:h=90:color=blue:t=fill,drawbox=x=160:y=90:w=160:h=90:color=white:t=fill,'+
      "drawbox=x=0:y=0:w=160:h=90:color=yellow:t=fill:enable='gte(t,1)'",
      '-f','lavfi','-i','sine=f=490:d=2','-c:v','libx264','-threads','1','-c:a','aac',target]);
    return add(ctx.film,'video','Four rooms',await readFile(target));
  }
  const job=(projectId,saved,check=()=>{})=>({sheets:ctx.sheets,projectId,id:saved.id,stamp:saved.stamp,check});
  return {...ctx,root,scratchRoot,libraryFiles,worker,job,add,video};
}
const tiny={kind:'video',width:320,height:180,seconds:2};

test('four synchronized video panels keep independent first frames, no shared audio, exact dimensions and checks on retry',
 {skip:!hasFF},async t=>{
  const {root,sheets,film,worker,job,video,store,scratchRoot}=await fixture(t);
  const source=await video();
  const draft=grid({id:randomUUID(),source,media:tiny,
    shots:[1,2,3,4].map(cell=>({cell,label:'Room '+cell,from:cell===1?24:0,to:23+cell*4}))});
  const saved=sheets.save(film,draft);
  const task=job(film,saved);
  await worker.build(task);
  const results=sheets.open(film,saved.id);
  assert.equal(results.outputs.length,4);
  for(const file of results.outputs){
    const input=join(root,file.id),media=await inspectMedia(input);
    const [v]=media.streams;
    assert.equal(media.streams.length,1);
    const shot=draft.shots[file.cell-1];
    assert.deepEqual([v.width,v.height,v.frameCount,v.frameRate],[160,90,shot.to-shot.from,'24/1']);
    const pixel=await ff(['-i',input,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-']);
    assert.deepEqual([...pixel].map(n=>Number(n>128)),[[1,1,0],[0,1,0],[0,0,1],[1,1,1]][file.cell-1]);
  }
  const original=results.outputs[0];
  store.library.unpin(film,original.id);
  assert.equal((await worker.build(task))[0].versionId,original.id);
  assert.equal(sheets.open(film,saved.id).outputs[0].pinned,1);
  await writeFile(join(root,original.id),'modified');
  await assert.rejects(worker.build(task),{status:409});
  assert.deepEqual(await readdir(scratchRoot),[]);
});
test('sampled atlas cells come from the requested video instants. A changed or oversized source and a revoked session yield no files',
 {skip:!hasFF},async t=>{
  const {root,sheets,film,worker,job,video,scratchRoot}=await fixture(t);
  const source=await video(),data=strip({mode:'flipbook',source,media:tiny,columns:2,rows:1,first:2,stride:24,size:128});
  const save=extra=>sheets.save(film,{...data,id:randomUUID(),...extra});
  const saved=save();
  const wrong=save({media:{...tiny,width:380}});
  await assert.rejects(worker.build(job(film,wrong)),{status:409});
  const revoked=save();
  let called=0;
  await assert.rejects(worker.build(job(film,revoked,()=>{if(++called>=3)throw new Error('expired')})));
  assert.deepEqual(sheets.open(film,revoked.id).outputs,[]);
  await worker.build(job(film,saved));
  const {outputs,report}=sheets.open(film,saved.id);
  assert.equal(outputs.length,1);
  assert.equal(report.rgbaBytes,256*72*4);
  const rgb=await ff(['-i',join(root,outputs[0].id),'-pix_fmt','rgb24','-f','rawvideo','-']);
  const color=x=>[...rgb.subarray(x*3,x*3+3)].map(v=>Number(v>128));
  assert.deepEqual(color(5),[1,0,0]);assert.deepEqual(color(133),[1,1,0]);
  await writeFile(join(root,source),'stale');
  await assert.rejects(worker.build(job(film,save())),{status:409});
  assert.deepEqual(await readdir(scratchRoot),[]);
});
test('the included sheet goes through real Library storage and FFmpeg with exact RGBA frame contents',
 {skip:!hasFF},async t=>{
  const {root,sheets,game,worker,job}=await fixture(t);
  const source=await worker.sample(sheets,game,()=>{});
  assert.equal(await worker.sample(sheets,game,()=>{}),source);
  assert.equal(sheets.pins(game).length,1);
  const image=exampleSheet();
  const saved=sheets.save(game,{...examplePlan(),source,id:randomUUID(),media:image});
  await worker.build(job(game,saved));
  const {outputs,report}=sheets.open(game,saved.id);
  assert.equal(outputs[0].sha256,digest(await readFile(join(root,source))));
  assert.equal(report.rgbaBytes,image.pixels.length);
  assert.equal(report.empty.length,0);
});

import { packageSheet } from '../src/frames/export.mjs';
import { pathToFileURL } from 'node:url';
import { mkdir,copyFile } from 'node:fs/promises';

async function approved(t){
  const ctx=await fixture(t),{sheets,worker,job,game}=ctx;
  const source=await worker.sample(sheets,game,()=>{});
  const saved=sheets.save(game,{...examplePlan(),source,id:randomUUID(),media:exampleSheet()});
  await worker.build(job(game,saved));
  assert.throws(()=>packageSheet(sheets.open(game,saved.id)),{status:409});
  sheets.review(game,saved.id,saved.stamp,[{cell:0,status:'keep',note:'Private feedback about a pose.'}]);
  const pack=packageSheet(sheets.open(game,saved.id));
  const manifest=JSON.parse(pack.documents['frames.json']);
  assert.equal(manifest.frames.length,16);
  assert.equal(manifest.states.length,4);
  assert.deepEqual(manifest.frames[1].packed,{x:64,y:0,w:64,h:64});
  assert.equal(manifest.source.sha256,saved.file.sha256);
  assert.ok(!JSON.stringify(pack.documents).includes(saved.id));
  assert.doesNotMatch(JSON.stringify(pack.documents),/Private feedback|source\.png/u);
  const folder=join(ctx.root,'export');
  await mkdir(folder);
  for(const [name,data] of Object.entries(pack.documents))await writeFile(join(folder,name),data);
  for(const {path,version} of pack.files)await copyFile(join(ctx.root,version.id),join(folder,path));
  return {...ctx,folder,saved,manifest,pack};
}
const godot=process.env.GAMEBRAIN_TEST_GODOT;
test('a kept atlas is an editable Godot animation library with its pivot, unique states, speeds and one-shot behavior',
 {skip:!hasFF||!godot},async t=>{
  const {folder}=await approved(t);
  const options={cwd:folder,windowsHide:true,timeout:75000,maxBuffer:1024*1024};
  const command=(args)=>run(godot,['--headless','--path',folder,...args],options);
  const imported=await command(['--import']);
  assert.doesNotMatch(imported.stderr,/ERROR|SCRIPT ERROR/u);
  const script=`extends SceneTree
func _initialize():
    var game = load("res://preview.tscn").instantiate()
    root.add_child(game)
    var courier = game.get_node("Player")
    var frames = courier.sprite_frames
    var valid = frames.get_animation_names().size() == 4 and courier.offset.is_equal_approx(Vector2(-32, -48.64))
    valid = valid and frames.get_frame_count("fly") == 4 and frames.get_animation_speed("fly") == 9
    valid = valid and frames.get_animation_loop("idle") and not frames.get_animation_loop("land")
    var cell = frames.get_frame_texture("dash", 1)
    valid = valid and cell.region == Rect2(64,128,64,64) and cell.atlas.get_width() == 256
    print("sprite-check ", valid)
    quit(0 if valid else 1)
`;
  await writeFile(join(folder,'validate.gd'),script);
  const verified=await command(['--script','res://validate.gd']);
  assert.match(verified.stdout,/sprite-check true/u);
  assert.doesNotMatch(verified.stderr,/SCRIPT ERROR|ERROR:/u);
  const play=await command(['--quit-after','16']);
  assert.doesNotMatch(play.stderr,/SCRIPT ERROR|ERROR:/u);
});
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a sprite package plays and switches states from disk without reaching the network',
 {skip:!hasFF||!chrome},async t=>{
  const {folder}=await approved(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:760}});
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',req=>{if(!req.url().startsWith('file:'))errors.push(req.url())});
  await page.goto(pathToFileURL(join(folder,'preview.html')).href);
  await page.getByRole('button',{name:'dash',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.cell==='12');
  await page.getByRole('button',{name:'idle',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.cell==='2');
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
});

import { once } from 'node:events';
import { createStudioServer } from '../src/studio-server.mjs';
async function studio(t){
  const ctx=await fixture(t),{store,film,game,libraryFiles,worker}=ctx;
  const accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,libraryFiles,sheetWorker:worker,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  ctx.teardown.unshift(async()=>{
    const closing=once(server,'close');
    server.close();server.closeAllConnections();await closing;
  });
  const origin='http://127.0.0.1:'+server.address().port,base='/studio/projects/'+game,home=base+'/content/frames';
  const other='/studio/projects/'+film+'/content/frames';
  let cookie='';
  function send(path,fields,auth=true,from=origin){
    return fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:from},redirect:'manual',
      ...(fields!==undefined?{method:'POST',body:new URLSearchParams(fields)}:{})});
  }
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  return {...ctx,origin,base,home,other,cookie,send};
}
test('studio keeps panel metadata private, verifies reviewed picks and exports only accepted silent clips',
 {skip:!hasFF},async t=>{
  const {base,home,other,send,video,sheets,film,root,store}=await studio(t);
  assert.equal((await send(home,undefined,false)).status,303);
  assert.match(await (await send(base+'/content')).text(),/content\/frames/u);
  assert.equal((await send(home+'/sample',{},false)).status,401);
  assert.equal((await send(home+'/sample',{},true,'https://unrelated.test')).status,403);
  assert.equal((await send(home+'/sample',{})).status,303);
  const source=await video();
  assert.equal((await send(home+'/inspect',{source})).status,409);
  assert.deepEqual(await (await send(other+'/inspect',{source})).json(),tiny);
  const plan=grid({id:randomUUID(),source,media:tiny,spent:50,separate:30});
  const response=await send(other,{data:JSON.stringify(plan)});
  assert.equal(response.status,303);
  const path=other+'/'+plan.id;
  assert.equal((await send(home+'/'+plan.id)).status,404);
  const {stamp}=sheets.open(film,plan.id);
  assert.equal((await send(path+'/build',{stamp})).status,400);
  assert.equal((await send(path+'/build',{stamp,rights:'yes'})).status,303);
  const page=async()=>await(await send(path)).text();
  const revision=async()=>(await page()).match(/name="selection" value="([a-f0-9]{64})"/u)[1];
  const selection=await revision();
  const fields={stamp,selection};
  assert.equal((await send(path+'/download',fields)).status,409);
  const decisions=sheets.open(film,plan.id).outputs.map(({cell})=>({cell,status:cell===2?'keep':'redo',note:'Confidential review.'}));
  assert.equal((await send(path+'/review',{...fields,data:JSON.stringify(decisions)})).status,303);
  assert.equal((await send(path+'/download',fields)).status,409);
  assert.equal((await send(path+'/review',{...fields,data:JSON.stringify(decisions)})).status,409);
  assert.equal((await send(path+'/cut',fields)).status,409);
  const approved={stamp,selection:await revision()};
  const pathCut=await send(path+'/cut',approved);
  assert.equal(pathCut.status,303);
  const cut=pathCut.headers.get('location');
  assert.ok((await send(cut)).ok);
  assert.equal((await send(path+'/cut',approved)).headers.get('location'),cut);
  assert.deepEqual(store.content.details(film,cut.split('/').at(-1)).clips.map(c=>c.version_id),
    [sheets.open(film,plan.id).outputs[1].id]);
  assert.match(await page(),/Open the film cut/u);
  const zip=await send(path+'/download',approved);
  assert.equal(zip.headers.get('content-type'),'application/zip');
  const bytes=Buffer.from(await zip.arrayBuffer());
  assert.ok(bytes.includes(Buffer.from('frames.json')));
  assert.ok(bytes.includes(Buffer.from('panel-2.mp4')));
  assert.ok(!bytes.includes(Buffer.from('panel-3.mp4')));
  const result=sheets.open(film,plan.id);
  assert.ok(bytes.includes(await readFile(join(root,result.outputs[1].id))));
  const pack=packageSheet(result);
  assert.doesNotMatch(pack.documents['frames.json'],/Confidential|spent|separate|original\.mp4/u);
  assert.equal(pack.files.length,1);
  assert.match(await page(),/25.00 per kept second/u);
});

async function browse(t,ctx){
  const {origin,cookie}=ctx;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  ctx.teardown.unshift(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812}});
  page.setDefaultTimeout(6000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',req=>{if(!req.url().startsWith(origin))errors.push('external request')});
  const by=s=>page.locator(s);
  const fit=async()=>{
    for(const width of [320,375,768,1024,1440]){
      await page.setViewportSize({width,height:812});
      assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),'Width '+width);
    }
  };
  return {page,by,fit,errors};
}

test('a first visit animates Wick, preserves the origin, previews a loop, records review and downloads a playable kit',
 {skip:!hasFF||!chrome},async t=>{
  const ctx=await studio(t),{origin,home,base,sheets,game}=ctx;
  const {page,by,fit,errors}=await browse(t,ctx);
  await page.goto(origin+base+'/content');
  await by('a[href$="/content/frames"]').first().click();
  await page.waitForFunction(()=>document.querySelector('[data-wick]').getContext('2d').getImageData(120,120,1,1).data[3]!==0);
  await fit();
  await by('[data-demo] form:not([data-movie]) button').click();
  await by('[data-sheet]').waitFor();
  assert.equal(await by('[data-states]>div').count(),4);
  await by('[data-action]').selectOption('dash');
  await page.waitForFunction(()=>document.querySelector('[data-preview]').dataset.cell==='12');
  await by('[data-step]').click();
  assert.equal(await by('[data-preview]').getAttribute('data-cell'),'9');
  await by('[data-repeat]').check();await by('[data-repeat]').uncheck();
  await by('[name=expected]').fill('idle fly dash land swim');
  assert.match(await by('[data-coverage]').innerText(),/Missing actions · swim/u);
  await by('[data-add]').click();
  await by('[data-states] [data-name]').last().fill('swim');
  assert.equal(await by('[data-coverage]').innerText(),'');
  await fit();
  await by('[data-save]').click();
  await by('[data-build] input[type=checkbox]').check();
  await by('[data-build] button').click();
  await by('[data-rating]').waitFor();
  await by('[data-sheet]').waitFor();
  assert.ok((await by('#results').boundingBox()).y<600,'Results stay in view when source loads.');
  await by('[data-vote]').selectOption('keep');
  await by('[data-why]').fill('The fin stays still on the last cel.');
  await by('[data-rating] button:not([type=reset])').click();
  await by('[data-download]').waitFor();
  await fit();
  const download=page.waitForEvent('download');
  await by('[data-download] button').click();
  const file=await download;
  assert.equal(file.suggestedFilename(),'gamebrain-sprites.zip');
  assert.ok((await readFile(await file.path())).includes(Buffer.from('animations.tres')));
  const first=sheets.list(game)[0];
  assert.equal(sheets.open(game,first.id).reviews[0].status,'keep');
  await by('[name=pivotY]').fill('70');
  assert.equal(await by('[data-download] button').isDisabled(),true);
  assert.equal(await by('[data-vote]').isDisabled(),true);
  await by('[data-save]').click();
  await page.waitForFunction(id=>!location.href.includes(id),first.id);
  await by('[data-build]').waitFor();
  assert.equal(sheets.list(game)[0].version,2);
  assert.equal((await by('[data-rating]').count()),0);
  await page.goto(origin+home);
  assert.equal(sheets.pins(game).length,2);
  assert.deepEqual(errors,[]);
});
test('pick one panel from a nine-cell view, adjust timing, return to editing and sample a video effect on a phone',
 {skip:!hasFF||!chrome},async t=>{
  const ctx=await studio(t),{origin,other,film,sheets,video}=ctx;
  const {page,by,fit,errors}=await browse(t,ctx);
  const source=await video(),url=origin+other+'?source='+source;
  await page.goto(url);
  await by('[data-sheet]').waitFor();
  await by('[data-grid-count="3"]').click();
  assert.equal(await by('[data-shots]>div').count(),9);
  await by('[data-grid-count="2"]').click();
  await by('[data-cell-row="4"] [data-move="-1"]').click();
  assert.deepEqual(await by('[data-cell-row]').evaluateAll(rows=>rows.map(r=>r.dataset.cellRow)),['1','2','4','3']);
  for(const i of [1,2,3])await by('[data-cell-row="'+i+'"] [data-keep]').uncheck();
  assert.equal(await by('[data-index] button').count(),1);
  await by('[data-index] button').click();
  assert.match(await by('span[data-cell]').innerText(),/Cell 4/u);
  await by('[data-cell-row="4"] [data-to]').fill('36');
  await fit();
  await by('[data-save]').click();
  await by('[data-build] input[type=checkbox]').check();
  await by('[data-build] button').click();
  await by('[data-rating]').waitFor();
  const [f]=sheets.open(film,sheets.list(film)[0].id).outputs;
  assert.equal(f.cell,4);
  assert.ok((await by('a[href*="/content/recordings?source="]').getAttribute('href')).endsWith(f.id));
  await by('[data-vote]').selectOption('keep');
  await by('[data-why]').fill('Fits the end.');
  await by('[data-rating] button:not([type=reset])').click();
  await by('[data-film-cut] button').waitFor();
  await by('[data-why]').fill('Maybe too soon.');
  assert.ok(await by('[data-film-cut] button').isDisabled());
  await by('[data-rating] button[type=reset]').click();
  await by('[data-film-cut] button').click();
  await page.waitForURL('**/content/cuts/*');
  await page.goto(url);
  await by('[data-sheet]').waitFor();
  await by('[name=mode]').selectOption('flipbook');
  await by('[name=first]').fill('4');
  await by('[name=stride]').fill('2');
  await by('[name=key]').selectOption('green');
  await by('[data-save]').click();
  await by('[data-build] input[type=checkbox]').check();
  await by('[data-build] button').click();
  await by('[data-rating]').waitFor();
  const sheet=sheets.open(film,sheets.list(film)[0].id);
  assert.equal(sheet.sheet.parts.at(-1).frame,34);
  assert.equal(sheet.outputs.length,1);
  assert.deepEqual(errors,[]);
});

import { specialistConsultant } from '../src/specialist-roster.mjs';
test('an animator and performance reviewer get only frame facts. A brief and a team question stay on the exact private sheet',
 {skip:!chrome},async t=>{
  const ctx=await studio(t),{origin,base,home,game,store,worker,root,send,sheets,film}=ctx;
  store.missions.saveScope(game,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const source=await worker.sample(sheets,game,()=>{});
  const save={...examplePlan(),title:'Confidential pose set',source,id:randomUUID(),media:exampleSheet(),expected:['topsecret']};
  const item=sheets.save(game,save);
  const {page,by,errors}=await browse(t,ctx);
  await page.goto(origin+home+'/'+item.id);
  await by('[data-crew-review]').click();
  const token='sheet.'+item.id,url=base+'/canvas?studioWork='+token;
  await page.waitForURL(origin+url);
  await by('[data-reference-crew]').click();
  const brief=await by('#lc-text').inputValue();
  assert.match(brief,/16 cells/u);
  assert.doesNotMatch(brief,/Wick|topsecret|Confidential|\.png/u);
  assert.ok(!brief.includes(source)&&!brief.includes(item.id));
  assert.deepEqual(await by('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
    ['animator','performance-qa-specialist']);
  assert.equal(store.missions.list(game,4).length,0);
  const post={id:randomUUID(),brief,studioWork:token};
  assert.equal((await send(base+'/canvas',{...post,recordingEdit:randomUUID()})).status,400);
  assert.equal((await send('/studio/projects/'+film+'/canvas',post)).status,404);
  assert.equal((await send(base+'/canvas?studioWork='+token+'&cameraMove='+item.id)).status,400);
  assert.equal((await send(base+'/canvas',{...post,studioWork:'invalid.'+item.id})).status,400);
  assert.equal((await send(base+'/canvas',post)).status,303);
  assert.equal((await send(base+'/canvas',{id:post.id,brief})).status,409);
  const question={...post,id:randomUUID(),askTeam:'yes','role-animator':'yes',scopeId:store.missions.scope(game).id};
  assert.equal((await send(base+'/canvas',question)).status,303);
  const later=sheets.save(game,{...save,id:randomUUID(),parent:item.id,pivotX:15});
  assert.equal((await send(base+'/canvas',{...question,studioWork:'sheet.'+later.id})).status,409);
  for(const path of [base,base+'/canvas'])assert.equal((await(await send(path)).text()).split('href="'+url+'"').length-1,2);
  assert.deepEqual(errors,[]);
});

test('a new creator can separate four moving scenes and work on an individual panel with no upload',
 {skip:!hasFF},async t=>{
  const {home,send,game,root,sheets,job,worker,store,libraryFiles}=await studio(t);
  const sample=await send(home+'/sample',{movie:'yes'});
  assert.equal(sample.status,303);
  const source=sample.headers.get('location').split('=')[1];
  const info=await inspectMedia(join(root,source));
  assert.equal(info.streams.length,1);
  assert.equal(info.streams[0].frameCount,72);
  const media=await worker.inspect(sheets,game,source,()=>{});
  const layout=sheets.save(game,grid({id:randomUUID(),source,media}));
  await worker.build(job(game,layout));
  const saved=sheets.open(game,layout.id);
  const samples=[];
  for(const clip of saved.outputs){
    const data=await ff(['-i',join(root,clip.id),'-vf','select=not(mod(n\\,24)),scale=16:9',
      '-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','-']);
    assert.equal(data.length,16*9*3*3);
    assert.notDeepEqual(data.subarray(0,432),data.subarray(432,864));
    samples.push(digest(data));
    assert.ok((await send(home.replace('/frames','/recordings?source='+clip.id))).ok);
  }
  assert.equal(new Set(samples).size,4);
  const items=saved.outputs.map(f=>({cell:f.cell,status:'keep',note:'Follows the parcel.'}));
  sheets.review(game,saved.id,saved.stamp,items);
  const reviewed=sheets.open(game,saved.id);
  const stems=sheets.soundtrack(game,reviewed);
  assert.deepEqual(stems.map(f=>f.cue),['music','effect']);
  for(const file of stems){
    const path=join(root,file.id),info=await inspectMedia(path);
    assert.equal(info.durationSeconds,12);
    assert.equal(info.streams[0].channels,2);
    const samples=await readFile(path);
    assert.ok(samples.subarray(44).some(v=>v!==0));
  }
  const audio=stems.map(f=>f.id).join(',');
  const page=await (await send(home+'/'+saved.id)).text();
  assert.ok(page.includes('name="audio" checked value="'+audio+'"'));
  const body={selection:reviewKey(reviewed),stamp:saved.stamp};
  assert.equal((await send(home+'/'+saved.id+'/cut',{...body,audio:'other'})).status,409);
  assert.equal(sheets.linkedCut(game,reviewed),undefined);
  const open=await send(home+'/'+saved.id+'/cut',{...body,audio});
  assert.equal(open.status,303);
  const cut=open.headers.get('location').split('/').at(-1);
  assert.equal(store.content.recipe(game,cut).audioCues.length,2);
  const result=await printCut(store,libraryFiles,game,cut,root);
  assert.equal(result.frameCount,288);
  assert.equal(result.audioCues.length,2);
});

import { DatabaseSync } from 'node:sqlite';
import { reviewKey } from '../src/frames/store.mjs';
import { backupStudio,restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createFilmRunner } from '../src/film-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
async function printCut(store,libraryFiles,projectId,cut,dir){
  const {sourceFrameRate}=store.content.details(projectId,cut);
  const input={...store.content.recipe(projectId,cut),frameRate:sourceFrameRate};
  const reviewMedia=createReviewMedia({storageDirectory:join(dir,'prints')});
  let outcome;
  const jobs={enqueue:j=>({...j,status:'queued'}),claim:id=>({id,input}),renew(){},finish(_id,_token,result){outcome=result}};
  const printer=createFilmRunner({jobs,reviewMedia,libraryFiles,scratchRoot:join(dir,'scratch')});
  printer.queue({input,requestId:'a'.repeat(64),taskId:'local',action:'render',workspace:'Private test'});
  await printer.stop();
  assert.equal(outcome?.status,'completed',outcome?.answer);
  return outcome.data;
}

test('a schema 116 studio can assemble an ordered cut, render its exact frames, relocate it and reopen the original sheet',
 {skip:!hasFF},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-frames-restore-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const root=join(dir,'studio'),path=join(root,'studio.sqlite'),storageDirectory=join(root,'library');
  await mkdir(storageDirectory,{recursive:true});
  const initial=openStudio(path);
  const projectId=initial.createProject({media:'film',title:'Dusk',creator:'Test',description:'A clockwork courier.'});
  initial.close();
  const prior=new DatabaseSync(path);
  try{
    prior.exec('DROP TABLE frame_example; DROP TABLE frame_cut; DROP TABLE frame_review; DROP TABLE frame_output; DROP TABLE frame_result; DROP TABLE frame_sheet; DROP TABLE creative_discussion; PRAGMA user_version=116;');
  }finally{prior.close()}
  const store=openStudio(path),id=randomUUID();
  let stamp,cut;
  try{
    const {sheets}=store.library;
    const libraryFiles=createLibraryFiles({storageDirectory});
    const worker=createSheetWorker({scratchRoot:join(dir,'work'),libraryFiles,encode:true});
    const check=()=>{};
    const source=await worker.movie(sheets,projectId,check);
    const media=await worker.inspect(sheets,projectId,source,check);
    stamp=sheets.save(projectId,grid({source,media,id,shots:[
      {cell:4,label:'Lights',from:12,to:47},{cell:2,label:'Omit',from:1,to:5},{cell:1,label:'Bridge',from:0,to:49}
    ]})).stamp;
    await worker.build({sheets,id,stamp,projectId,check});
    const decisions=[4,2,1].map(cell=>({cell,status:cell===2?'redo':'keep',note:'Check the light.'}));
    sheets.review(projectId,id,stamp,decisions);
    const sheet=sheets.ready(projectId,id,stamp);
    const make=()=>store.content.fromFrameSheet(projectId,id,stamp,reviewKey(sheet));
    cut=make();
    const {clips,sourceFrameRate}=store.content.details(projectId,cut);
    assert.equal(sourceFrameRate,24);
    assert.deepEqual(clips.map(c=>[c.version_id,c.start_ms,c.end_ms]),[
      [sheet.outputs[0].id,0,1458],[sheet.outputs[2].id,0,2042]]);
    decisions[0].note='Keep for the color.';
    sheets.review(projectId,id,stamp,decisions);
    assert.throws(make,/Reopen/u);
    assert.equal(store.content.fromFrameSheet(projectId,id,stamp,reviewKey(sheets.open(projectId,id))),cut);
    const result=await printCut(store,libraryFiles,projectId,cut,dir);
    assert.equal(result.frameCount,84);
    assert.equal(result.clipCount,2);
    assert.equal(result.frameRate,24);
  }finally{store.close()}
  const backup=join(dir,'archive'),restored=join(dir,'other-host');
  await backupStudio(root,backup);
  await restoreStudioBackup(backup,restored);
  const reopened=openStudio(join(restored,'studio.sqlite'));
  try{
    const saved=reopened.library.sheets.ready(projectId,id,stamp);
    assert.equal(reopened.library.sheets.linkedCut(projectId,saved),cut);
    assert.equal(reopened.content.recipe(projectId,cut).clips.length,2);
    assert.deepEqual(saved.outputs.map(f=>f.cell),[4,2,1]);
    const files=createLibraryFiles({storageDirectory:join(restored,'library')});
    for(const f of [saved.file,...saved.outputs])await files.verify(f);
  }finally{reopened.close()}
});

test('phone recording panels keep their displayed orientation in the exported pixels',
 {skip:!hasFF},async t=>{
  const {film,video,worker,add,root,job,sheets}=await fixture(t);
  const src=await video(),path=join(root,'phone.mp4');
  await ff(['-display_rotation:v:0','90','-i',join(root,src),'-map','0:v:0','-c','copy',path]);
  const source=await add(film,'video','Phone',await readFile(path));
  const media=await worker.inspect(sheets,film,source,()=>{});
  assert.deepEqual(media,{...tiny,width:180,height:320});
  const plan=grid({source,id:randomUUID(),media,shots:[{cell:1,from:0,to:6,label:'Upper left'}]});
  const saved=sheets.save(film,plan);
  await worker.build(job(film,saved));
  const clip=join(root,sheets.open(film,saved.id).outputs[0].id);
  const [v]=(await inspectMedia(clip)).streams;
  assert.deepEqual([v.width,v.height,v.rotation],[90,160,undefined]);
  const pixel=await ff(['-i',clip,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-']);
  assert.deepEqual([...pixel].map(n=>Number(n>128)),[0,1,0]);
});
