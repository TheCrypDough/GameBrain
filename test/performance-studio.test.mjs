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
import {inspectMedia} from '../src/inspect-media.mjs';
import {movement,advance,gesture,start,markers,islands,radius,edges} from '../src/figure/game-motion.mjs';
import {firstShot,shotTime,framing} from '../src/figure/shot.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildActor,sole} from '../src/figure/mesh.mjs';
import {action} from '../src/figure/action.mjs';
import {defaultFigure,readFigure,moves,timing,bodies} from '../src/figure/recipe.mjs';

const project=(s,media)=>s.createProject({media,title:'Animation',creator:'Crew',description:'A moment in motion'});
function savePlan(s,p,key){
  const {lead,jobs,goal,test}=workflows.get(key);
  return s.workflows.save(p,{plan:{key,lead,jobs,goal,test,brief:'Time a lift.'},request:randomUUID(),parent:null}).id;
}
async function host(t,options={}){
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'film'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,...options}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,body,from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:from,accept:'application/json'},...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,cookie,origin,send,path:'/studio/projects/'+p+'/actors'};
}

const payload=(data,previous=null,workflow=null)=>({id:randomUUID(),data,design:null,previous,workflow});
const point=node=>node.getWorldPosition(new T.Vector3());
test('draped silhouettes keep continuous skin weights, loop cleanly and answer crosswind and weight',()=>{
  const {weave,breeze,...classic}=defaultFigure;
  assert.deepEqual(readFigure(classic),defaultFigure);
  for(const bad of [{weave:'__proto__'},{breeze:-101},{breeze:101},{breeze:10.1},{breeze:'2'}]){
    assert.throws(()=>readFigure({...defaultFigure,...bad}));
  }
  for(const suit of ['scarf','mantle','mariner']){
    const data={...defaultFigure,suit,motion:'run',body:'compact',power:125,tempo:150};
    const rig=buildActor(T,data);
    const panels=rig.base.children.filter(child=>child.isSkinnedMesh);
    assert.equal(panels.length,suit==='mantle'?1:2);
    for(const cloth of panels){
      const w=cloth.geometry.attributes.skinWeight;
      for(let i=0;i<w.count;i++)assert.ok(Math.abs(w.getX(i)+w.getY(i)-1)<1e-6);
    }
    const channels=(breeze,weave)=>{
      const clip=action(T,rig,{...data,breeze,weave});
      const fabric=clip.tracks.slice(28);
      assert.equal(fabric.length,panels.length*6);
      for(const {values} of fabric){
        assert.ok(values.every(Number.isFinite));
        assert.deepEqual(values.slice(0,4),values.slice(-4));
      }
      return fabric[1].values;
    };
    const right=channels(100,'silk');
    assert.notDeepEqual(right,channels(-100,'silk'));
    assert.notDeepEqual(right,channels(100,'wool'));
    assert.deepEqual(right,channels(100,'silk'));
  }
});

test('a saved coat exports actual deforming fabric for a single performance and all playable actions',async t=>{
  const {s,p,path,send}=await host(t);
  const data={...defaultFigure,suit:'mariner',weave:'silk',motion:'jump',breeze:-80};
  const take=s.actors.save(p,payload(data));
  assert.deepEqual(s.actors.open(p,take.id).data,data);
  for(const [suffix,clips] of [['/model',1],['/game/moves.glb',6]]){
    const result=await send(path+'/'+take.id+suffix);
    assert.equal(result.status,200);
    const {scene,animations}=await new GLTFLoader().parseAsync(await result.arrayBuffer(),'');
    assert.equal(animations.length,clips);
    assert.ok(animations.every(clip=>clip.tracks.length===40));
    const panel=scene.getObjectByName('Coat_L_Panel');
    assert.ok(panel.isSkinnedMesh);
    const mixer=new T.AnimationMixer(scene);
    const jump=animations.find(clip=>clip.name==='jump');
    mixer.clipAction(jump).play();
    function tip(t){
      mixer.setTime(t);
      scene.updateMatrixWorld(true);
      return panel.getVertexPosition(panel.geometry.attributes.position.count-1,new T.Vector3())
        .applyMatrix4(panel.matrixWorld);
    }
    const start=tip(0),flight=tip(jump.duration*.5);
    assert.ok(start.distanceTo(flight)>.08);
    assert.ok(tip(0).distanceTo(start)<1e-5);
  }
});

test('the actor keeps a planted foot on the floor while the frame travels forward',()=>{
  for(const body of Object.keys(bodies)){
    const rig=buildActor(T,{...defaultFigure,body});
    for(const motion of Object.keys(moves)){
      const data={...defaultFigure,body,motion,power:125,tempo:150,travel:true};
      const {frames,stride}=timing(data),clip=action(T,rig,data);
      const mixer=new T.AnimationMixer(rig.base);
      mixer.clipAction(clip).play();
      const foot=rig.sides.find(row=>row.s===1).foot;
      const start=point(foot);
      assert.ok(Math.abs(start.y-sole*rig.frame.scale.y)<1e-6);
      for(let i=0;i<frames;i++){
        mixer.setTime(i/24);
        if(stride&&i/frames<.32)assert.ok(point(foot).distanceTo(start)<1e-5,motion+' frame '+i);
        for(const limb of rig.sides)assert.ok(point(limb.foot).y>=sole*rig.frame.scale.y-1e-6);
      }
      if(stride)for(let sample=0;sample<=128;sample++){
        mixer.setTime(clip.duration*sample/400);
        assert.ok(point(foot).distanceTo(start)<.001,motion+' planted foot moved over a millimetre');
      }
      const root=clip.tracks.find(track=>track.name==='Frame.position');
      assert.ok(Math.abs(root.values.at(-1)-stride)<1e-6);
      for(const track of clip.tracks){
        assert.ok(track.values.every(Number.isFinite));
        assert.equal((track.times.length-1)%frames,0);
        assert.ok(track.times.length>frames);
        if(track===root)continue;
        const size=track.getValueSize();
        for(let k=0;k<size;k++)assert.ok(Math.abs(track.values[k]-track.values.at(k-size))<1e-5,track.name);
      }
      mixer.stopAllAction();mixer.uncacheRoot(rig.base);
    }
  }
});

test('a project upgraded from 184 keeps exact previous takes, role links and isolated settings through restore',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-actor-'));
  t.after(()=>rm(root,{force:true,recursive:true,maxRetries:3}));
  const from=join(root,'source'),to=join(root,'relocated'),archive=join(root,'backup'),db=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const old=openStudio(db),p=project(old,'film'),q=project(old,'game');
  const workflow=savePlan(old,p,'animate'),other=savePlan(old,q,'model');
  old.close();
  const prior=new DatabaseSync(db);
  prior.exec('DROP TABLE stage_choice; DROP TABLE stage_assignment; DROP TABLE performance_scene; DROP TABLE encounter_clip; DROP TABLE encounter_focus; DROP TABLE encounter_replay; DROP TABLE figure_atlas; DROP TABLE encounter_build; DROP TABLE encounter_take; DROP TABLE figure_shot; DROP TABLE figure_direction; DROP TABLE figure_take; PRAGMA user_version=184;');
  prior.close();
  const s=openStudio(db);
  const first=payload(defaultFigure,null,workflow);
  const one=s.actors.save(p,first),two=s.actors.save(p,payload({...defaultFigure,motion:'jump'},one.id,workflow));
  assert.equal(two.version,2);
  const key={id:randomUUID(),shot:firstShot};
  const shot=s.actorShots.save(p,two.id,key);
  assert.deepEqual(shot.figure,two.data);
  assert.deepEqual(s.actorShots.save(p,two.id,key),shot);
  assert.throws(()=>s.actorShots.save(p,two.id,{...key,shot:{...firstShot,frame:'tall'}}),{status:409});
  assert.throws(()=>s.actorShots.open(p,one.id,key.id),{status:404});
  assert.throws(()=>s.actorShots.open(q,two.id,key.id),{status:404});
  for(const bad of [{repeats:0},{background:'constructor'},{frame:'any'},{start:{...firstShot.start,zoom:0}}]){
    assert.throws(()=>s.actorShots.save(p,two.id,{id:randomUUID(),shot:{...firstShot,...bad}}),{status:400});
  }
  const clock=shotTime(two.data,{...firstShot,repeats:2});
  assert.equal(framing(firstShot,0,clock).yaw,firstShot.start.yaw);
  assert.equal(framing(firstShot,clock.loop,clock).time,0);
  assert.equal(framing(firstShot,clock.frames-1,clock).yaw,firstShot.end.yaw);
  assert.equal(s.actors.save(p,first).id,one.id);
  assert.throws(()=>s.actors.save(p,{...first,data:two.data}),{status:409});
  assert.throws(()=>s.actors.save(p,payload(defaultFigure,one.id,workflow)),{status:409});
  assert.throws(()=>s.actors.save(q,payload(defaultFigure,two.id,other)),{status:404});
  assert.throws(()=>s.actors.save(p,payload(defaultFigure,null,other)),{status:404});
  assert.throws(()=>s.actors.save(p,payload(defaultFigure,two.id)),{status:400});
  assert.throws(()=>s.actors.open(q,two.id),{status:404});
  assert.deepEqual(s.actors.page(q).rows,[]);
  for(const invalid of [{power:126},{suit:'none'},{tempo:49},{body:'constructor'},{travel:0},{fabric:'#abc'},
    {name:' '},{actor:'other'},{look:{...defaultFigure.look,hat:'unknown'}}]){
    assert.throws(()=>readFigure({...defaultFigure,...invalid}));
  }
  s.close();
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.deepEqual(copy.actors.open(p,two.id),two);
    assert.deepEqual(copy.actorShots.open(p,two.id,key.id),shot);
    assert.deepEqual(copy.actors.open(p,two.previous).data,first.data);
    assert.equal(copy.actors.view(p,two.id,null,null).crew.id,workflow);
  }finally{copy.close();}
});

test('private GLB export plays actual rig tracks, without card names, production notes or file dependencies',async t=>{
  const {s,p,q,origin,path,send}=await host(t);
  assert.equal((await fetch(origin+path,{redirect:'manual'})).status,303);
  const data={...defaultFigure,name:'Unreleased performance',motion:'run',travel:true};
  const entry=payload(data,null,savePlan(s,p,'animate'));
  const body={data:JSON.stringify(entry)};
  assert.equal((await send(path,body,'https://example.org')).status,403);
  assert.equal((await send(path,body)).status,201);
  const file=path+'/'+entry.id+'/model';
  assert.equal((await send(file.replace(p,q))).status,404);
  assert.equal((await send(file+'?design='+randomUUID())).status,400);
  const response=await send(file);
  assert.equal(response.headers.get('content-type'),'model/gltf-binary');
  const bytes=await response.arrayBuffer();
  const raw=Buffer.from(bytes);
  const meta=raw.toString('utf8',20,20+raw.readUInt32LE(12));
  assert.doesNotMatch(meta,/Unreleased performance|Time a lift|"uri"|\/studio\//u);
  assert.ok(!meta.includes(entry.id)&&!meta.includes(entry.workflow));
  const {scene,animations}=await new GLTFLoader().parseAsync(bytes,'');
  assert.equal(animations.length,1);
  assert.equal(animations[0].tracks.length,28);
  const mixer=new T.AnimationMixer(scene);
  mixer.clipAction(animations[0]).play();
  const hand=scene.getObjectByName('Hand_R'),foot=scene.getObjectByName('Foot_L');
  mixer.setTime(0);
  const handStart=point(hand),footStart=point(foot);
  mixer.setTime(.16);
  assert.ok(handStart.distanceTo(point(hand))>.04);
  assert.ok(footStart.distanceTo(point(foot))<1e-4);
  const game=path+'/'+entry.id+'/game';
  const pack=game+'/moves.glb';
  assert.equal((await send(pack.replace(p,q))).status,404);
  assert.equal((await send(pack+'?name=test')).status,400);
  assert.equal((await send(game,{data:'{}'})).status,405);
  assert.equal((await fetch(origin+pack,{redirect:'manual'})).status,303);
  const glb=await (await send(pack)).arrayBuffer();
  const source=Buffer.from(glb);
  const json=source.toString('utf8',20,20+source.readUInt32LE(12));
  assert.doesNotMatch(json,/Unreleased performance|Time a lift|"uri"|\/studio\//u);
  const bundle=await new GLTFLoader().parseAsync(glb,'');
  assert.deepEqual(bundle.animations.map(clip=>clip.name),Object.keys(moves));
  for(const clip of bundle.animations){
    assert.equal(clip.tracks.length,28);
    assert.ok(Math.abs(clip.duration-movement(data)[clip.name].seconds)<.00001);
    assert.equal(clip.tracks.find(track=>track.name==='Frame.position').values.every(x=>x===0),true);
  }
});

test('a shared game rig travels by stride, stops at collisions and moves during the jump flight',()=>{
  const clips=movement({...defaultFigure,power:125,tempo:150});
  const actor=start('lane');
  advance(actor,clips,1,1,true,.1);
  assert.ok(Math.abs(actor.x-clips.run.speed*.1)<1e-6);
  assert.equal(actor.z,0);
  for(let i=0;i<18;i++)advance(actor,clips,1,0,true,.1);
  assert.equal(actor.x,edges.x);
  assert.equal(actor.blocked,true);
  assert.equal(actor.motion,'still');
  for(const x of [-6,3,6,-1]){
    for(let j=0;j<90&&Math.abs(actor.x-x)>.21;j++)advance(actor,clips,Math.sign(x-actor.x),0,true,.04);
  }
  assert.equal(actor.marked,markers('lane').length);
  const jump=start();
  assert.ok(gesture(jump,'jump'));
  assert.equal(gesture(jump,'guard'),false);
  for(let i=0;i<4;i++)advance(jump,clips,1,0,true,clips.jump.seconds*.075);
  assert.equal(jump.x,0);
  for(let i=0;i<14;i++)advance(jump,clips,1,0,true,clips.jump.seconds*.05);
  assert.ok(Math.abs(jump.x-clips.run.speed*clips.jump.seconds*.33)<1e-6);
  assert.equal(jump.motion,'still');
  const [a,b]=islands[0],player=start();
  for(let i=0;i<45;i++){
    advance(player,clips,a-player.x,b-player.z,true,.04);
    assert.ok(Math.hypot(player.x-a,player.z-b)>radius-1e-6);
  }
});

test('move a saved actor, stop, play one-shot actions and switch to touch controls at phone width',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:50000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const take=s.actors.save(p,payload({...defaultFigure,motion:'greet',travel:true}));
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:1280,height:860},hasTouch:true,reducedMotion:'reduce'});
  const [name,value]=cookie.split('='),errors=[];
  page.setDefaultTimeout(9500);
  await page.context().addCookies([{url:origin,name,value}]);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+path+'/'+take.id);
  await page.locator('[data-ac-game]').click();
  const el=k=>page.locator('[data-game-'+k+']');
  await el('count').filter({hasText:'Paused'}).waitFor();
  assert.ok((await el('screen').boundingBox()).height>230);
  await el('dir="right"').focus();
  await page.keyboard.press('Enter');
  await el('metres').filter({hasText:/0\.[1-9]/u}).waitFor();
  await el('screen').focus();
  await page.keyboard.down('Shift');
  await page.keyboard.down('d');
  await el('state').filter({hasText:'Run'}).waitFor();
  await page.keyboard.up('d');await page.keyboard.up('Shift');
  await el('state').filter({hasText:'Stand'}).waitFor();
  await page.keyboard.press('Space');
  await el('state').filter({hasText:'Jump'}).waitFor();
  await page.setViewportSize({width:375,height:812});
  await el('view="lane"').tap();
  assert.ok(await el('dir="up"').isDisabled());
  assert.ok((await el('screen').boundingBox()).height>200);
  const right=await el('dir="right"').boundingBox();
  await page.mouse.move(right.x+5,right.y+5);await page.mouse.down();
  await el('state').filter({hasText:'Walk'}).waitFor();
  await page.mouse.up();
  await el('act="greet"').tap();
  await el('state').filter({hasText:'Wave'}).waitFor();
  await el('pause').tap();
  await el('count').filter({hasText:'Paused'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});

test('film a saved action from a phone, render its camera, then open the same private cut',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:90000},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'gb-actor-print-'));
  t.after(()=>rm(temp,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(temp,'library'),browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
  const libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot:join(temp,'work'),enabled:true});
  const {s,p,q,cookie,origin,path,send}=await host(t,{libraryFiles,filmPrinter});
  const take=s.actors.save(p,payload({...defaultFigure,motion:'run',tempo:150}));
  const url=path+'/'+take.id;
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(14000);
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{url:origin,name,value}]);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+url);
  await page.locator('[data-ac-film]').tap();
  const el=k=>page.locator('[data-shot-'+k+']');
  await el('option="frame"').selectOption('tall');
  await el('option="background"').selectOption('night');
  await el('point="end"').tap();
  await el('angle="rise"').press('ArrowLeft');
  await el('angle="pitch"').press('ArrowRight');
  await el('save').tap();
  await el('render').waitFor();
  const [row]=s.actorShots.history(p,take.id);
  const shot=s.actorShots.open(p,take.id,row.id);
  assert.equal(shot.shot.end.pitch,firstShot.end.pitch+1);
  assert.equal(shot.shot.end.rise,firstShot.end.rise-1);
  assert.equal(shot.shot.frame,'tall');
  assert.equal(shot.shot.background,'night');
  const endpoint=url+'/film/'+row.id,run=action=>send(endpoint,{action});
  assert.equal((await send(endpoint.replace(p,q),{action:'print'})).status,404);
  assert.equal((await send(endpoint,{action:'print'},'https://example.org')).status,403);
  assert.equal((await run('cut')).status,409);
  await el('render').tap();
  try{await el('file').waitFor({timeout:46000});}catch(err){t.diagnostic(await el('error').innerText());throw err;}
  const movie=s.actorShots.find(p,take.id,row.id);
  await libraryFiles.verify(movie);
  assert.equal(movie.pinned,1);
  const {streams:[video]}=await inspectMedia(join(storageDirectory,movie.id),{formatWhitelist:'mov'});
  assert.deepEqual([video.width,video.height,video.frameCount,video.frameRate],[720,1280,shot.frames,'24/1']);
  assert.equal((await (await run('print')).json()).id,movie.id);
  await el('cut').tap();
  await el('editor').waitFor();
  const cut=s.actorShots.find(p,take.id,row.id).cut;
  assert.equal((await (await run('cut')).json()).cut,cut);
  const detail=s.content.details(p,cut);
  assert.equal(detail.sourceFrameRate,24);
  assert.equal(detail.clips[0].version_id,movie.id);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await el('hold').tap();
  assert.equal(await el('editor').isVisible(),false);
  await el('save').tap();
  await el('render').waitFor();
  assert.equal(s.actorShots.history(p,take.id).length,2);
  await page.goto(origin+endpoint);
  await el('editor').tap();
  await page.waitForURL(origin+path.replace('/actors','/content/cuts/'+cut));
  assert.deepEqual(errors,[]);
});

test('a creator frames an actor, exports PNG, saves a take and revisits it at phone width',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1220,height:900},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(9500);
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',error=>errors.push(error.message));
  const el=key=>page.locator('[data-ac-'+key+']');
  const field=key=>page.locator('[data-actor="'+key+'"]');
  const workflow=savePlan(s,p,'animate');
  await page.goto(origin+path.replace('/actors','/workspace/')+workflow);
  await page.locator('a[href$="/actors?from='+workflow+'"]').click();
  await el('fallback').waitFor({state:'hidden'});
  const frame=()=>el('canvas').evaluate(node=>node.toDataURL().length);
  const initial=await frame();
  assert.ok(initial>10000);
  await el('move=greet').tap();
  await el('time').fill('30');
  await el('tab=wardrobe').tap();
  await field('suit').selectOption('orbit');
  await el('ink').tap();
  assert.notEqual(await frame(),initial);
  const [download]=await Promise.all([page.waitForEvent('download'),el('still').tap()]);
  const png=await readFile(await download.path());
  assert.equal(png.toString('ascii',1,4),'PNG');
  assert.equal(png.readUInt32BE(20),1600);
  await field('name').fill('Turning around');
  await el('save').tap();
  await el('model').waitFor();
  const first=s.actors.page(p).rows[0];
  assert.equal(first.workflow,workflow);
  await page.setViewportSize({width:375,height:812});
  await el('fallback').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.ok((await el('tab=motion').boundingBox()).y<780);
  await el('tab=body').tap();
  await field('body').selectOption('line');
  await el('save').tap();
  await el('fork').waitFor();
  await page.waitForURL(url=>!url.pathname.endsWith(first.id));
  const second=s.actors.open(p,s.actors.page(p).rows[0].id);
  assert.equal(second.previous,first.id);
  assert.equal(second.data.motion,'greet');
  assert.equal(second.data.suit,'orbit');
  assert.equal(second.data.body,'line');
  await el('tab=history').tap();
  await el('list').locator('a').last().tap();
  await page.waitForURL(origin+path+'/'+first.id);
  assert.ok(await el('save').isHidden());
  assert.deepEqual(errors,[]);
});
