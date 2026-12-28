import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {stageProfile,stageStyles,exposure} from '../src/figure/stage-style.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {encodePng} from '../src/png.mjs';
import {coverage,frameAt,plateFor,poseFrame,readStage,shot,shotList,stageTime} from '../src/figure/stage.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';

test('a look changes color and pose holds without changing the scene clock or leaking project notes',()=>{
  const plan=coverage(true);
  const {b}=plan;
  b.delay=5;
  for(const key of Object.keys(stageStyles)){
    const style=stageProfile(key);
    assert.deepEqual(readStage({...plan,style},true).style,style);
    assert.deepEqual(stageTime({...plan,style}),stageTime(plan));
  }
  assert.deepEqual([3,4,5,6,7,8,9,10,11].map(n=>exposure(n,b,3)),[3,4,5,5,5,8,8,8,11]);
  const tone=stageProfile('anime');
  for(const patch of [{source:'toString'},{texture:'__proto__'},{mix:.5},{step:0},{step:5},{palette:[]},
    {grade:{...tone.grade,grid:0}},{notes:'Private'}]){
    assert.throws(()=>readStage({...plan,style:{...tone,...patch}},true));
  }
  const record={version:3,id:randomUUID(),look:{...startingLook('anime'),name:'Private',direction:'Secret'}};
  const applied=stageProfile('project',record);
  const portable=shotList({...plan,style:applied},true).style;
  assert.deepEqual(portable.grade,record.look.grade);
  assert.deepEqual(portable.palette,record.look.palette);
  assert.equal(portable.look,undefined);
  assert.doesNotMatch(JSON.stringify(applied),/Secret|Private/);
  const profile=stageProfile('comic');
  assert.throws(()=>readStage({...plan,style:{...profile,source:['comic']}},true));
});

test('a continuous performance clock survives each camera change and cumulative trims have no gaps',()=>{
  const plan=coverage(true);
  plan.shots=[shot('stage',13),shot('a',21),shot('b',19)];
  plan.b.delay=17;
  const t=stageTime(plan);
  assert.deepEqual(t.shots.map(s=>[s.inMs,s.outMs]),[[0,542],[542,1417],[1417,2208]]);
  assert.equal(t.frames,53);assert.equal(t.fps,24);
  assert.equal(frameAt(plan,13).shot.view,'a');
  assert.equal(frameAt(plan,33).local,20);
  assert.equal(frameAt(plan,34).local,0);
  assert.equal(poseFrame(defaultFigure,plan.a,34),6);
  assert.equal(poseFrame(defaultFigure,plan.b,16),0);
  assert.equal(poseFrame(defaultFigure,plan.b,34),17);
  assert.equal(poseFrame(defaultFigure,{...plan.b,finish:'hold'},52),27);
  assert.deepEqual(shotList(plan,true).shots.map(r=>r.firstFrame),[0,13,34]);
  assert.deepEqual(readStage(plan,true),plan);
  assert.throws(()=>readStage(plan,false),/second/);
  for(const d of [{shots:[]},{shots:Array(13).fill(shot())},{shots:Array(3).fill(shot('a',200))},
    {shots:[{...shot(),frames:2}]},{shots:[{...shot(),lens:0}]},{shots:[{...shot(),focus:'toString'}]},
    {format:'toString'},{gap:1},{marks:'__proto__'},{set:'other'},{light:[]},{a:{delay:-1,finish:'hold'}},{camera:'remote'}]){
    assert.throws(()=>readStage({...plan,...d},true));
  }
});

test('background framing and shadow survive shot exchange without a private version, path or URL',()=>{
  const plan=coverage(false),plate=plateFor(randomUUID());
  assert.throws(()=>readStage({...plan,plate},false));
  assert.throws(()=>readStage({...plan,set:'photo'},false));
  const set={...plan,set:'photo',plate};
  assert.deepEqual(readStage(set,false),set);
  assert.deepEqual(shotList(set,false).background,{mode:'flat',zoom:110,x:0,y:0,heading:0,tilt:0,shadow:40});
  for(const patch of [{version:'https://example.org'},{version:[plate.version]},{mode:'__proto__'},{zoom:99},{x:-101},
    {heading:180.1},{tilt:-46},{y:'10'},{shadow:91},{uri:'private.jpg'}]){
    assert.throws(()=>readStage({...set,plate:{...plate,...patch}},false));
  }
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone director can cast two takes, cut between cameras and retain a private, editable 24 fps master',
  {skip:!browser,timeout:127000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-stage-'));
  let app,close;
  t.after(async()=>{
    try{await app?.close();}finally{
      close?.();
      await rm(tmp,{recursive:true,force:true,maxRetries:3});
    }
  });
  const dir=join(tmp,'source'),to=join(tmp,'copy'),archive=join(tmp,'archive'),file=join(dir,'studio.sqlite');
  await mkdir(dir);
  openStudio(file).close();
  const prior=new DatabaseSync(file);
  prior.exec('DROP TABLE stage_choice; DROP TABLE stage_assignment; DROP TABLE performance_scene; PRAGMA user_version=191;');
  prior.close();
  const storageDirectory=join(dir,'library'),libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot:join(tmp,'print'),enabled:true});
  const s=openStudio(file),key=randomUUID();
  close=()=>s.close();
  const server=createStudioServer({store:s,accessKey:key,libraryFiles,filmPrinter,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  close=()=>{server.closeAllConnections();server.close();s.close();close=null;};
  const create=media=>s.createProject({title:'Private world',creator:'Studio',description:'Saved poses',media});
  const p=create('film'),q=create('game');
  const perform=(project,data,previous=null)=>s.actors.save(project,{id:randomUUID(),data,design:null,previous,workflow:null});
  const a=perform(p,{...defaultFigure,name:'Private lead',motion:'greet'});
  const b=perform(p,{...defaultFigure,name:'Private response',motion:'guard'});
  const outside=perform(q,defaultFigure);
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0],[name,value]=cookie.split('=');
  const base=origin+'/studio/projects/'+p,source=base+'/actors/'+a.id,url=source+'/stage';
  const post=(target,d,from=origin)=>fetch(target,{method:'POST',redirect:'manual',headers:{cookie,origin:from,accept:'application/json'},
    body:new URLSearchParams(d)});
  const plan=coverage(true),body={id:randomUUID(),partner:b.id,plan};
  plan.shots=[shot('stage',10),shot('a',10),shot('b',12)];
  plan.format='tall';
  const applyLook=(id,name,base=null)=>s.looks.save(id,{action:'adopt',base,source:null,
    look:{...startingLook('anime'),name,direction:'Project instructions',avoid:'Studio only'}});
  const choice=applyLook(p,'Private colors'),other=applyLook(q,'Another look');
  plan.style=stageProfile('project',choice.active);
  const form=d=>({data:JSON.stringify(d)});
  const withStyle=style=>post(url,form({...body,plan:{...plan,style}}));
  assert.equal((await withStyle(stageProfile('project',other.active))).status,404);
  assert.equal((await withStyle({...plan.style,version:6})).status,409);
  assert.equal((await withStyle({...plan.style,grade:{...plan.style.grade,ink:21}})).status,409);
  assert.equal((await withStyle({...stageProfile('ink'),palette:plan.style.palette})).status,409);
  assert.equal((await post(url,form({...body,partner:outside.id}))).status,404);
  assert.equal((await post(url.replace(p,q),form(body))).status,404);
  assert.equal((await post(url,form({...body,partner:null}))).status,400);
  assert.equal((await post(url,form(body),'https://example.org')).status,403);
  assert.throws(()=>s.filmStage.save(p,a.id,{...body,plan:{...plan,b:{finish:'enter',delay:0}}}),/walk/);
  const bytes=encodePng(4,2,Buffer.from([0,250,30,5,150,170,20,20,160,216,8,50,153,0,2,252,35,198,5,60,232,21,7,140,129,22]));
  const [pin]=await libraryFiles.retainGeneratedSet([{filename:'private.png',bytes}],
    ([file])=>[s.library.save(null,{title:'Private panorama',label:'Original',rights:'Test artwork'},file)]);
  s.library.pin(q,pin.assetId,pin.versionId);
  plan.set='photo';plan.plate={...plateFor(pin.versionId),mode:'sphere',heading:45,shadow:55};
  assert.equal((await post(url,form(body))).status,409);
  assert.throws(()=>s.filmStage.save(p,a.id,body),/Pin/);
  s.library.pin(p,pin.assetId,pin.versionId);
  assert.equal(s.filmStage.save(p,a.id,body),body.id);
  assert.equal(s.filmStage.save(p,a.id,body),body.id);
  assert.throws(()=>s.filmStage.save(p,a.id,{...body,plan:{...plan,gap:189}}),/another scene/);
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{url:origin,name,value}]);
  page.setDefaultTimeout(22000);
  const at=k=>page.locator('[data-fs-'+k+']');
  const choose=(k,v)=>at('shot="'+k+'"').selectOption(v);
  await page.goto(source);
  await page.locator('[data-ac-stage-link]').tap();
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  assert.equal(await at('off').isVisible(),false);
  await at('tab="look"').tap();
  const frame=()=>at('view').evaluate(canvas=>canvas.toDataURL());
  const originalLight=await frame();
  await at('style').selectOption('project');
  const projectLight=await frame();
  assert.ok(originalLight!==projectLight);
  await at('compare').tap();
  assert.ok(projectLight!==await frame());
  await at('compare').tap();
  assert.ok(projectLight===await frame());
  await at('style').selectOption('comic');
  await at('rate').selectOption('3');
  await at('surface').selectOption('hatch');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await at('reset').tap();
  assert.equal(await at('style').inputValue(),'');
  await at('cast').tap();
  await at('partner').selectOption(b.id);
  await at('source').waitFor();
  await at('time').fill('18');
  await at('reverse').tap();
  assert.equal(await at('shot="view"').inputValue(),'b');
  assert.equal(await at('jump').count(),4);
  await at('undo').tap();
  assert.equal(await at('jump').count(),3);
  await at('redo').tap();
  assert.equal(await at('jump').count(),4);
  await at('right').tap();
  assert.equal(await at('jump="2"').getAttribute('aria-pressed'),'true');
  await at('remove').tap();
  await at('tab="cast"').tap();
  await at('partner').selectOption('');
  await at('b').waitFor({state:'hidden'});
  await at('undo').tap();
  await at('b').waitFor();
  await at('tab="set"').tap();
  for(const v of ['arcade','key','studio','terrace'])await at('plan="set"').selectOption(v);
  await at('image').selectOption(pin.versionId);
  await at('missing').waitFor({state:'hidden'});
  await at('adjust="zoom"').fill('150');
  const flat=await frame();
  await at('projection').selectOption('sphere');
  const panorama=await frame();
  assert.ok(flat!==panorama);
  await at('adjust="heading"').fill('150');
  assert.ok(panorama!==await frame());
  await at('plan="set"').selectOption('studio');
  assert.equal(await at('image').inputValue(),'');
  await at('undo').tap();
  await at('missing').waitFor({state:'hidden'});
  assert.equal(await at('adjust="heading"').inputValue(),'150');
  assert.equal(await at('off').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await at('tab="camera"').tap();
  await choose('focus','deep');
  await at('save').tap();
  await at('render').waitFor();
  assert.equal(s.filmStage.history(p,a.id).rows.length,2);
  applyLook(p,'Current project setting',choice.base);
  s.library.unpin(p,pin.versionId);
  assert.equal((await post(url+'/'+body.id,{action:'print'})).status,409);
  await page.goto(url+'/'+body.id);
  await page.waitForFunction(()=>document.querySelector('[data-fs-missing]')?.textContent.includes('unavailable'));
  assert.ok(await at('render').isDisabled()&&await at('still').isDisabled());
  assert.ok(await at('view').isHidden());
  s.library.pin(p,pin.assetId,pin.versionId);
  await page.goto(url+'/'+body.id);
  await at('render').waitFor();
  await at('missing').waitFor({state:'hidden'});
  await at('tab="look"').tap();
  assert.equal(await at('style').inputValue(),'pinned');
  assert.equal(await at('rate').inputValue(),'2');
  assert.doesNotMatch(await page.locator('[data-film-stage]').getAttribute('data-film-stage'),/Project instructions|Studio only|Private colors/);
  await at('tab="camera"').tap();
  await at('time').fill('20');
  const [fileDownload]=await Promise.all([page.waitForEvent('download'),at('list').tap()]);
  const json=await readFile(await fileDownload.path(),'utf8');
  assert.deepEqual(JSON.parse(json),shotList(plan,true));
  assert.ok(!json.includes(pin.versionId)&&!json.includes(a.id)&&!json.includes(choice.active.id)&&!json.includes('Private'));
  const [still]=await Promise.all([page.waitForEvent('download'),at('still').tap()]);
  const image=await readFile(await still.path());
  assert.deepEqual([image.readUInt32BE(16),image.readUInt32BE(20)],[720,1280]);
  const action=key=>post(url+'/'+body.id,{action:key});
  assert.equal((await action('cut')).status,409);
  perform(p,{...b.data,name:'New take'},b.id);
  await at('render').tap();
  await page.locator('[data-fs-download]:not([hidden]),[data-fs-error]:not(:empty)').waitFor({timeout:80000});
  assert.equal(await at('error').textContent(),'');
  const movie=s.filmStage.find(p,a.id,body.id);
  assert.equal(movie.pinned,1);
  assert.equal(s.filmStage.find(q,a.id,body.id),null);
  const {streams:[video]}=await inspectMedia(join(storageDirectory,movie.id),{formatWhitelist:'mov'});
  assert.deepEqual([video.width,video.height,video.frameRate,video.frameCount],[720,1280,'24/1',32]);
  assert.equal((await (await action('print')).json()).id,movie.id);
  await choose('lens','85');
  assert.equal(await at('video').isVisible(),false);
  await at('reset').tap();
  assert.equal(await at('video').isVisible(),true);
  s.library.unpin(p,movie.id);
  assert.equal((await action('cut')).status,409);
  assert.equal((await (await action('pin')).json()).pinned,1);
  await at('cut').tap();
  await at('edit').waitFor();
  const cut=s.filmStage.find(p,a.id,body.id).cut;
  assert.equal((await (await action('cut')).json()).cut,cut);
  await at('edit').tap();await page.waitForURL(base+'/content/cuts/'+cut);
  const edit=s.content.details(p,cut);
  assert.equal(edit.sourceFrameRate,24);
  assert.deepEqual(edit.clips.map(c=>[c.start_ms,c.end_ms]),[[0,417],[417,833],[833,1333]]);
  await page.getByRole('link',{name:/Source scene/}).tap();
  await page.waitForURL(url+'/'+body.id);
  assert.deepEqual(errors,[]);
  await page.close();close();
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    const kept=copy.filmStage.find(p,a.id,body.id),saved=copy.filmStage.open(p,a.id,body.id);
    assert.equal(kept.cut,cut);
    assert.equal(copy.content.details(p,cut).scene.id,body.id);
    assert.equal(saved.cast[1].data.name,'Private response');
    assert.deepEqual(saved.plan,plan);
    const restored=createLibraryFiles({storageDirectory:join(to,'library')});
    await restored.verify(kept);
    assert.deepEqual(await restored.readImage(copy.motion.images(p).find(r=>r.id===pin.versionId)),bytes);
  }finally{copy.close();}
});
