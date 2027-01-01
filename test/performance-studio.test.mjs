import {performanceNotes,directionPanel,rehearsal} from '../src/figure/performance-notes.mjs';
import {poseQuestions} from '../src/workspace/pose-questions.mjs';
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
import {poseTarget,poseBaseline} from '../src/figure/pose-focus.mjs';
import {channels,keysAt,poseAt} from '../src/figure/poses.mjs';
import {action} from '../src/figure/action.mjs';
import {filmFitting} from '../src/figure/film-fitting.mjs';
import {readStage} from '../src/figure/stage.mjs';
import {castFitting,optionsForFit} from '../src/figure/cast-fitting.mjs';
import {stageStyles} from '../src/figure/stage-style.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {wardrobeContract,checkAudition} from '../src/figure/wardrobe.mjs';
import {stageSetup} from '../src/figure/pitch.mjs';
import {defaultFigure,readFigure,moves,timing,bodies,suits} from '../src/figure/recipe.mjs';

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

const poseKey=(frame,values={},curve='smooth')=>[frame,curve,...channels.map(([key])=>values[key]??0)];
const glance=()=>({still:{frames:96,keys:[poseKey(0),poseKey(12,{gaze:90}),poseKey(34,{turn:26,gaze:30,right:48,curlRight:11}),poseKey(72)]}});

test('pose keys preserve each motion and the final loop through a speed change',()=>{
  const poses=glance(),data={...defaultFigure,poses};
  assert.deepEqual(readFigure(data),data);
  const bad=track=>assert.throws(()=>readFigure({...data,poses:{still:track}}),/pose track/);
  for(const m of ['unknown','constructor','__proto__'])assert.throws(()=>readFigure({...data,poses:{[m]:poses.still}}));
  bad({frames:96,keys:[]});
  bad({frames:96,keys:[poseKey(0),poseKey(0)]});
  bad({frames:96,keys:[poseKey(96)]});
  bad({frames:96,keys:[poseKey(4,{turn:51})]});
  bad({frames:96,keys:[poseKey(4,{turn:-40.5})]});
  bad({frames:96,keys:[poseKey(2,{},'toString')]});
  bad({frames:96,keys:[poseKey(0)],note:'private'});
  bad({frames:8,keys:[poseKey(2)]});
  bad({frames:96,keys:[poseKey(6).slice(2)]});
  bad({frames:96,keys:Array.from({length:13},(_,n)=>poseKey(n))});
  const track={frames:40,keys:Array.from({length:12},(_,n)=>poseKey(n+28))};
  const shorter=keysAt(track,13);
  assert.deepEqual(shorter.map(k=>k[0]),Array.from({length:12},(_,i)=>i+1));
  assert.deepEqual(keysAt(track,40),track.keys);
  const smooth=keysAt(poses.still,96);
  assert.equal(poseAt(smooth,96,3)[0],90*.15625);
  smooth[0][1]='linear';
  assert.equal(poseAt(smooth,96,3)[0],22.5);
  smooth[0][1]='hold';
  assert.equal(poseAt(smooth,96,11)[0],0);
  assert.equal(poseAt(smooth,96,11.999999999)[0],90);
  assert.deepEqual(poseAt(smooth,96,96),poseAt(smooth,96,0));
  assert.equal(poseAt([poseKey(0,{turn:46})],96,55)[1],46);
  assert.equal(poseAt([poseKey(5,{turn:46})],96,0)[1],0);
});

test('a pose moves the anatomical right arm without disturbing planted feet, the other arm or a different action',()=>{
  const poses=glance();
  const data={...defaultFigure,motion:'still'};
  const rig=buildActor(T,data);
  const base=action(T,rig,data);
  const custom=action(T,rig,{...data,poses});
  const track=(clip,id)=>clip.tracks.find(row=>row.name===id).values;
  const right='UpperArm_R.quaternion';
  assert.notDeepEqual(track(base,right),track(custom,right));
  assert.notDeepEqual(track(base,'Head.quaternion'),track(custom,'Head.quaternion'));
  for(const name of ['UpperArm_L.quaternion','Foot_L.quaternion','Foot_R.quaternion']){
    assert.ok(track(custom,name).length);
    assert.deepEqual(track(base,name),track(custom,name));
  }
  const walk=action(T,rig,{...data,motion:'walk',poses});
  const plain=action(T,rig,{...data,motion:'walk'});
  assert.deepEqual(track(walk,right),track(plain,right));
  assert.ok(track(walk,'Gaze_L.position').every(n=>n===0));
});

test('a held pose reaches the specified frame in the game and GLB without an early turn',async t=>{
  const {s,p,path,send}=await host(t);
  const poses={still:{frames:96,keys:[poseKey(0,{},'hold'),poseKey(35,{turn:40,gaze:90},'hold')]}};
  const data={...defaultFigure,suit:'mariner',motion:'still',poses};
  const id=s.actors.save(p,payload(data)).id;
  const rig=buildActor(T,data);
  const result=await send(path+'/'+id+'/game/moves.glb');
  const {scene,animations}=await new GLTFLoader().parseAsync(await result.arrayBuffer(),'');
  for(const [root,clip] of [[rig.base,action(T,rig,data)],[scene,animations.find(c=>c.name==='still')]]){
    const mixer=new T.AnimationMixer(root);
    mixer.clipAction(clip).setLoop(T.LoopOnce,1).play().clampWhenFinished=true;
    const eye=root.getObjectByName('Gaze_R');
    assert.equal(clip.tracks.find(row=>row.name==='Gaze_R.position').getInterpolation(),T.InterpolateDiscrete);
    assert.equal(clip.tracks.find(row=>row.name==='Foot_R.quaternion').getInterpolation(),T.InterpolateLinear);
    const head=root.getObjectByName('Head');
    mixer.setTime(34.5/24);
    const q=head.quaternion.clone();
    assert.equal(eye.position.x,0);
    mixer.setTime(35/24-.00001);
    assert.equal(eye.position.x,0);
    mixer.setTime(35/24);
    assert.ok(eye.position.x>.037&&q.angleTo(head.quaternion)>.6);
    mixer.setTime(4-.00001);
    assert.ok(eye.position.x>.037);
    mixer.setTime(4);
    assert.equal(eye.position.x,0);
    for(const track of clip.tracks)assert.ok(track.times.every((v,i,t)=>!i||v>t[i-1]));
  }
});

test('the single take and six game clips carry an independent gaze before the head turns',async t=>{
  const {s,p,path,send}=await host(t);
  const take=s.actors.save(p,payload({...defaultFigure,name:'Private character',motion:'still',poses:glance()}));
  for(const [suffix,clips] of [['/model',1],['/game/moves.glb',6]]){
    const result=await send(path+'/'+take.id+suffix);
    const bytes=await result.arrayBuffer();
    assert.ok(!Buffer.from(bytes).includes('Private character'));
    const {scene,animations}=await new GLTFLoader().parseAsync(bytes,'');
    assert.equal(animations.length,clips);
    const mixer=new T.AnimationMixer(scene);
    const clip=animations.find(item=>item.name==='still');
    mixer.clipAction(clip).play();
    const iris=scene.getObjectByName('Gaze_L'),head=scene.getObjectByName('Head');
    mixer.setTime(0);
    const q=head.quaternion.clone();
    mixer.setTime(12/24);
    assert.ok(iris.position.x>.036);
    assert.ok(q.angleTo(head.quaternion)<.04);
    mixer.setTime(34/24);
    assert.ok(iris.position.x<.02&&q.angleTo(head.quaternion)>.4);
    if(clips>1){
      mixer.stopAllAction();
      mixer.clipAction(animations.find(c=>c.name==='walk')).play();
      mixer.setTime(.5);
      assert.equal(iris.position.x,0);
    }
  }
});

test('an unsent pose question follows a saved take and an interrupted receipt safely retries',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},reducedMotion:'reduce',hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  page.setDefaultTimeout(6500);
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',error=>errors.push(error.message));
  const el=k=>page.locator('[data-'+k+']'),hit=k=>el(k).tap();
  const range=(key,value)=>el(key).evaluate((input,v)=>{
    input.value=v;
    for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}));
  },value);
  const original=s.actors.save(p,payload({...defaultFigure,motion:'still'}));
  const question='Have the eyes lead into the turn.';
  const calls=[],dialogs=[];
  page.on('dialog',d=>{dialogs.push(d.type());return d.accept();});
  await page.route('**/pose-brief',async route=>{
    const response=await route.fetch();
    calls.push(await response.json());
    await route.fulfill(calls.length===1?{response,json:{}}:{response});
  });
  await page.goto(origin+path+'/'+original.id);
  await el('ac-fallback').waitFor({state:'hidden'});
  await hit('ac-tab="poses"');
  await range('ac-time',35);
  await page.locator('[data-pt-ask] summary').tap();
  await el('pt-crew').selectOption('facekey');
  await el('pt-question').fill(question);
  assert.ok(await page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))));
  await range('pt-channel="turn"',18);
  assert.ok(await el('pt-prepare').isDisabled());
  await hit('ac-save');
  await page.waitForURL(u=>!u.pathname.endsWith(original.id));
  await el('pt-question').waitFor();
  assert.equal(await el('pt-crew').inputValue(),'facekey');
  assert.ok(await el('pt-face').isVisible());
  assert.equal(await el('pt-question').inputValue(),question);
  assert.equal(await el('ac-code').textContent(),'35 / 96');
  const take=new URL(page.url()).pathname.split('/').at(-1);
  assert.ok(!JSON.stringify(s.actors.open(p,take)).includes(question));
  assert.deepEqual(calls,[]);
  await hit('pt-prepare');
  await page.getByText('Missing crew receipt.',{exact:false}).waitFor();
  assert.equal(await el('pt-question').inputValue(),question);
  await hit('pt-prepare');
  await page.waitForURL('**/workspace/'+calls[0].id);
  assert.equal(calls.length,2);
  assert.ok(calls[0].request);
  assert.deepEqual(calls[0],calls[1]);
  assert.equal(s.workflows.open(p,calls[0].id).plan.poseTake,take);
  assert.equal(s.workflows.open(p,calls[0].id).plan.key,'facekey');
  assert.deepEqual(dialogs,[]);
  assert.deepEqual(errors,[]);
});

test('asking about a saved key shares only the reviewed settings and opens the exact source on retry',async t=>{
  const {s,p,q,send,path}=await host(t);
  const actor=s.actors.save(p,payload({...defaultFigure,name:'Hidden name',motion:'still',poses:glance()}));
  const route=path+'/'+actor.id+'/pose-brief';
  const baseline=poseBaseline(actor.data,poseTarget(actor.data,34));
  const body={request:randomUUID(),question:'Keep the arm relaxed.',frame:34,baseline};
  const post=(changes={},url=route)=>send(url,{data:JSON.stringify({...body,...changes})});
  assert.equal((await send(route)).status,405);
  assert.equal((await send(route,{data:JSON.stringify(body)},'https://example.org')).status,403);
  assert.equal((await post({},route.replace(p,q))).status,404);
  for(const bad of [{frame:-1},{frame:35},{frame:96},{question:' '},{baseline:'another actor'},{extra:true},{crew:'fake'}]){
    assert.equal((await post(bad)).status,400);
  }
  const result=await post();assert.equal(result.status,201);
  const {id}=await result.json();
  assert.equal((await (await post()).json()).id,id);
  assert.equal((await post({question:'Do something else.'})).status,409);
  const {plan}=s.workflows.open(p,id);
  assert.equal(plan.poseTake,actor.id);
  assert.equal(plan.key,'posecrew');
  assert.equal((await post({crew:'facekey'})).status,409);
  assert.equal(plan.poseFrame,34);
  assert.match(plan.brief,/frame 35 of 96/);
  assert.doesNotMatch(plan.brief,/Hidden name/);
  assert.equal(s.workflows.details(p,id).threads.filter(t=>t.mission).length,0);
  const page=s.actors.view(p,null,null,id);
  assert.equal(page.base.id,actor.id);
  assert.equal(page.crew.focus.frame,34);
  assert.equal(page.initial.name,actor.data.name);
  const generic=s.actors.view(p,null,null,savePlan(s,p,'posecrew'));
  assert.equal(generic.crew.focus.motion,'still');
  assert.equal(generic.initial.motion,'still');
  assert.equal(generic.base,null);
});

test('a 212 take stays readable and an edited performance keeps its keys through a relocated restore',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-poses-'));
  t.after(()=>rm(root,{force:true,recursive:true,maxRetries:3}));
  const from=join(root,'working'),to=join(root,'restored'),archive=join(root,'archive');
  await mkdir(join(from,'library'),{recursive:true});
  const file=join(from,'studio.sqlite'),old=openStudio(file),p=project(old,'film');
  const first=old.actors.save(p,payload({...defaultFigure,motion:'still'}));
  old.close();
  const prior=new DatabaseSync(file);
  const original=prior.prepare('SELECT settings FROM figure_take WHERE id=?').get(first.id).settings;
  prior.exec('PRAGMA user_version=212;');prior.close();
  const current=openStudio(file);
  assert.ok(studioSchemaVersion>=213);
  assert.deepEqual(current.actors.open(p,first.id),first);
  const second=current.actors.save(p,payload({...first.data,poses:glance()},first.id));
  current.close();
  const db=new DatabaseSync(file,{readOnly:true});
  assert.equal(db.prepare('SELECT settings FROM figure_take WHERE id=?').get(first.id).settings,original);
  db.close();
  await backupStudio(from,archive);
  await restoreStudioBackup(archive,to);
  const restored=openStudio(join(to,'studio.sqlite'));
  try{
    assert.deepEqual(restored.actors.open(p,second.id),second);
    assert.deepEqual(restored.actors.open(p,second.id).data.poses,glance());
  }finally{restored.close();}
});

test('direct, copy, ease, undo, change speed and reopen poses on a phone without crossing actions',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},reducedMotion:'reduce',hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  page.setDefaultTimeout(6500);
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',error=>errors.push(error.message));
  const el=k=>page.locator('[data-'+k+']'),hit=k=>el(k).tap();
  const range=(key,value)=>el(key).evaluate((input,v)=>{
    input.value=v;
    for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}));
  },value);
  const turn=()=>el('pt-channel="turn"').inputValue();
  const poses=()=>hit('ac-tab="poses"'),motion=()=>hit('ac-tab="motion"');
  await page.goto(origin+path);await el('ac-fallback').waitFor({state:'hidden'});
  await hit('ac-move="still"');await poses();await hit('pt-phrase="glance"');
  assert.equal(await turn(),'29');
  assert.equal(await el('pt-seek').count(),5);
  assert.equal(await page.evaluate(()=>document.scrollingElement.scrollWidth),375);
  await range('pt-channel="turn"',45);
  await hit('pt-undo');assert.equal(await turn(),'29');
  await hit('pt-redo');assert.equal(await turn(),'45');
  await el('pt-ease').selectOption('hold');await hit('pt-copy');
  await motion();await range('actor="tempo"',150);await poses();
  assert.equal(await el('pt-seek').count(),5);
  await hit('pt-seek="23"');assert.equal(await turn(),'45');
  await motion();await range('actor="tempo"',100);await hit('ac-move="run"');await poses();
  assert.equal(await el('pt-seek').count(),0);assert.equal(await turn(),'0');
  await range('ac-time',5);await hit('pt-paste');
  assert.equal(await turn(),'45');
  await hit('pt-remove');
  assert.equal(await el('pt-seek').count(),0);
  await hit('pt-undo');
  await motion();await hit('ac-move="still"');await poses();
  await hit('pt-seek="34"');assert.equal(await turn(),'45');
  await hit('ac-save');await el('ac-model').waitFor();
  const take=s.actors.open(p,s.actors.page(p).rows[0].id);
  const {still,run}=take.data.poses;
  assert.deepEqual(still.keys[2].slice(0,4),[34,'hold',42,45]);
  assert.deepEqual(run.keys[0],[4,...still.keys[2].slice(1)]);
  await el('ac-fallback').waitFor({state:'hidden'});await poses();
  await hit('pt-seek="34"');assert.equal(await turn(),'45');
  assert.equal(await el('pt-ease').inputValue(),'hold');
  assert.deepEqual(errors,[]);
});

test('the wardrobe team, film pitch, game clips and performance GLB use the same equipped actor',async t=>{
  const {s,p,path,send}=await host(t);
  for(const [suit,mark,key] of [['solar','GuardPlate','lowpoly'],['wing','FlightFin','comic'],
    ['trail','Bedroll','gouache'],['pulse','Resonator','neon']]){
    const label=suits[suit],data={...defaultFigure,suit,motion:'run'};
    const outfit=wardrobeContract.setting('fittingCostume','outfit',label);
    assert.deepEqual(outfit,{control:'suit',value:suit});
    assert.equal(stageSetup('A film of an actor wearing the '+label+' running.').a.suit,suit);
    assert.equal(castFitting(defaultFigure,key).look.clothes.suit,suit);
    const notes=checkAudition([{name:'Wardrobe',settings:[{held:true,control:'suit',value:'knit',text:'Street knit'}],
      notes:[{text:'Compare the '+label+'.'}],check:'',handoff:''}]);
    assert.equal(notes[0].mention,label);
    const take=s.actors.save(p,payload(data));
    for(const [endpoint,count] of [['model',1],['game/moves.glb',6]]){
      const file=await send(path+'/'+take.id+'/'+endpoint);
      assert.equal(file.status,200);
      const {scene,animations}=await new GLTFLoader().parseAsync(await file.arrayBuffer(),'');
      assert.equal(animations.length,count);
      const piece=scene.getObjectsByProperty('isMesh',true).find(n=>n.name.startsWith('Wardrobe_'+mark+'_'));
      assert.ok(piece,label);
      const mixer=new T.AnimationMixer(scene);
      mixer.clipAction(animations.find(clip=>clip.name==='run')).play();
      mixer.setTime(0);
      const first=point(piece);
      mixer.setTime(.11);
      assert.ok(first.distanceTo(point(piece))>.001);
      assert.ok(new T.Box3().setFromObject(scene,true).getSize(new T.Vector3()).toArray().every(n=>n>0&&n<4));
    }
  }
  assert.equal(stageSetup('An actor in solar armour on a roof').a.suit,'solar');
  assert.equal(stageSetup('A neon future film with a mariner coat').a.suit,'mariner');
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
  const take=s.actors.save(p,payload({...defaultFigure,suit:'wing',motion:'run',tempo:150}));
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

test('performance notes keep runs separate and ask about fixed contact, facing or a return to the start',()=>{
  const value='Stay turned toward the door with the right hand on the rail.';
  const held={label:'Return to rest',author:'Movement Director',value,fixed:true,marked:true};
  const questions=(key,text,source=held)=>poseQuestions({role:'gameplay-animator',sources:[source],
    contribution:{fields:{[key]:text}}});
  const foot='Check for any drift in the right foot contact point on the rail.';
  const turn='Resume with the right hand on the rail, facing the wall.';
  const reset='After a cancel restore the initial pose.';
  assert.match(questions('drift',foot)[0].note,/contact/);
  assert.match(questions('drift','Keep the left hand on the rail.')[0].note,/side/);
  assert.match(questions('marker',turn)[0].note,/facing/);
  assert.match(questions('resume',reset)[0].note,/earlier pose/);
  assert.deepEqual(questions('marker','Stay facing the door. Leave the right hand on the rail and right foot on the ground.'),[]);
  assert.deepEqual(questions('drift',foot,{...held,fixed:false}),[]);
  assert.deepEqual(questions('drift',foot,{...held,marked:false}),[]);
  const first={id:'a',role:'movement-director',specialist:held.author,
    contribution:{shape:'craft-movement-director',held:['release'],fields:{release:value}}};
  const next={id:'b',role:'gameplay-animator',specialist:'Gameplay Animator',sources:[held],
    contribution:{shape:'craft-gameplay-animator',fields:{resume:reset,entry:'<x>',marker:turn}}};
  const earlier={...next,id:'c',sources:[],contribution:{...next.contribution,fields:{resume:'First idea'}}};
  const notes=performanceNotes([{mission:'new',tasks:[first,next]},{mission:'old',tasks:[earlier]},{tasks:[next]}]);
  assert.deepEqual(notes.map(row=>row.fixed.length),[1,0]);
  assert.equal(notes[0].fixed[0].text,value);
  assert.equal(notes[0].people[1].notes.filter(r=>r.question).length,2);
  const html=directionPanel({id:'demo',notes,rehearsal:true},'/private',v=>v.replaceAll('<','&lt;'));
  assert.match(html,/old#task-c/);assert.match(html,/new#task-b/);assert.doesNotMatch(html,/<x>/);
  assert.equal((html.match(/right hand on the rail/g)??[]).length,2);
  assert.equal(rehearsal({key:'solo',jobs:[['facial-animator']]}),'acting');
  assert.equal(rehearsal({key:'solo',jobs:[['creature-animator']]}),'creaturemotion');
  assert.equal(rehearsal({key:'solo',teach:true,jobs:[['facial-animator']]}),undefined);
});

test('two private frame studies travel from crew links into editable takes without applying prose',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:48000},async t=>{
  const {s,p,q,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:origin}]);
  page.setDefaultTimeout(7200);
  page.on('pageerror',error=>errors.push(error.message));
  const home=path.replace('/actors','');
  const acting=savePlan(s,p,'acting'),creature=savePlan(s,p,'creaturemotion');
  assert.throws(()=>s.actors.view(p,null,null,creature));
  assert.throws(()=>s.encounters.view(p,null,null,acting));
  assert.throws(()=>s.actors.view(q,null,null,acting));
  assert.throws(()=>s.encounters.view(q,null,null,creature));
  for(const [id,tool,area] of [[acting,'actors','ac'],[creature,'encounters','ec']]){
    const actor=id===acting;
    await page.goto(origin+home+'/workspace/'+id);
    await page.locator('a[href$="/'+tool+'?from='+id+'"]').click();
    const field=key=>page.locator('[data-ac-'+key+']');
    const study=field('study');
    await field('directions').waitFor();
    if(actor)await field('fallback').waitFor({state:'hidden'});
    await study.locator('summary').tap();
    const stops=field('stops').locator('button');
    if(actor)await field('move="guard"').tap();
    else{
      await stops.nth(1).tap();
      assert.match(await field('position').innerText(),/Warning · tick 80 /);
    }
    await field('pin="A"').tap();
    assert.ok(await field('pair-png').isDisabled());
    if(actor)await field('time').evaluate(el=>{
      el.value='27';el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    else{
      await stops.nth(2).tap();
      assert.match(await field('position').innerText(),/Contact · tick 102 /);
    }
    await field('pin="B"').tap();
    assert.ok(await field('pair-png').isEnabled());
    assert.ok(await study.locator('.ac-pins canvas').evaluateAll(([a,b])=>a.toDataURL()!==b.toDataURL()));
    const down=page.waitForEvent('download');
    await field('pair-png').tap();
    const image=await readFile(await (await down).path());
    assert.equal(image.readUInt32BE(16),1500);
    assert.equal(image.readUInt32BE(20),actor?712:562);
    assert.equal(await page.evaluate(()=>document.scrollingElement.scrollWidth),375);
    if(!actor){
      await page.locator('[data-ec-setting="warning"]').selectOption('96');
      assert.match(await field('position').innerText(),/Contact · tick 126 /);
      await stops.nth(3).tap();
      assert.match(await field('position').innerText(),/Counter · tick 136 /);
      await field('scrub').fill('6');
      assert.match(await field('position').innerText(),/Warning · tick 6 /);
    }
    await field('clear-pins').tap();
    assert.ok(await field('pair-png').isDisabled());
    await page.locator('[data-'+area+'-save]').tap();
    await page.waitForURL('**/'+tool+'/*');
    await field('directions').waitFor();
    const take=page.url().split('/').pop();
    const saved=actor?s.actors.open(p,take):s.encounters.open(p,take);
    assert.equal(saved.workflow,id);
    assert.deepEqual(saved.credits,[]);
    assert.equal((await field('directions').innerText()).includes('Waiting for replies'),true);
  }
  assert.deepEqual(errors,[]);
});

test('every fitting is a valid independent rig adjustment with the original acting keys and timing',()=>{
  assert.equal(Object.keys(stageStyles).length,13);
  for(const motion of Object.keys(moves)){
    const base={...defaultFigure,poses:glance(),motion,tempo:113,travel:true};
    for(const key of Object.keys(stageStyles)){
      const {look}=castFitting(base,key);
      assert.deepEqual(Object.keys(look).sort(),Object.keys(optionsForFit).sort());
      const fitted=readFigure(Object.assign({},base,...Object.values(look)));
      for(const k of ['motion','look','poses','travel','tempo','name'])assert.deepEqual(fitted[k],base[k]);
      assert.equal(timing(fitted).frames,timing(base).frames);
      if(['still','greet'].includes(motion))assert.equal(fitted.power,base.power);
    }
  }
  const project=startingLook('custom');
  assert.deepEqual(Object.keys(castFitting(defaultFigure,'project',project).look),['colors']);
  assert.equal(castFitting(defaultFigure,'project'),undefined);
});

test('browse a paused actor from the back and compare film treatments without changing the draft',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:80000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:730},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(17200);
  const [name,value]=cookie.split('='),errors=[],writes=[];
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',req=>{if(req.method()!=='GET')writes.push(req.url());});
  const el=key=>page.locator('[data-ac-'+key+']');
  const field=key=>page.locator('[data-actor="'+key+'"]');
  const ready=count=>el('room-note').filter({hasText:'Frame 2 · '+count+' fittings'}).waitFor();
  const tile=k=>el('option='+k).locator('canvas');
  const image=node=>node.evaluate(n=>n.toDataURL());
  await page.goto(origin+path);
  await el('fallback').waitFor({state:'hidden'});
  await el('add').tap();
  await el('tab=wardrobe').tap();
  await el('all-clothes').tap();
  await ready(11);
  const front=await image(tile('trail'));
  assert.ok(front.length>6000);
  assert.equal(await el('room').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
  await el('turn="160"').tap();
  await ready(11);
  assert.ok(front!==await image(tile('trail')));
  await el('option=trail').tap();
  assert.equal(await field('suit').inputValue(),'rally');
  await el('pick').tap();
  assert.equal(await field('suit').inputValue(),'trail');
  await el('tab=style').tap();
  await el('part=clothes').uncheck();
  await el('all-styles').tap();
  await ready(13);
  assert.equal(await el('room').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
  await el('option=ink').tap();
  await el('pick').tap();
  assert.equal(await el('direction').inputValue(),'ink');
  assert.equal(await field('suit').inputValue(),'trail');
  assert.equal(await field('body').inputValue(),'story');
  const film=await image(el('reference'));
  assert.ok(film.length>5000);
  await el('treatment').uncheck();
  assert.ok(film!==await image(el('reference')));
  await el('all-styles').tap();
  await el('turn="0"').tap();
  await page.keyboard.press('Escape');
  await el('room').waitFor({state:'hidden'});
  assert.equal(await el('option').count(),0);
  await el('dress').tap();
  assert.equal(await field('suit').inputValue(),'trail');
  assert.equal(await field('body').inputValue(),'line');
  assert.equal(await el('time').inputValue(),'2');
  assert.deepEqual(writes,[]);
  assert.equal(s.actors.page(p).rows.length,0);
  assert.deepEqual(errors,[]);
});

test('fit on a phone, compare without changing the take, undo and save only selected choices',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const primary='anime',palette=['#152638','#344753','#c63f66','#dfac9e','#eff4d5'];
  s.looks.save(p,{action:'adopt',source:null,base:null,
    look:{...startingLook(primary),name:'Private look name',direction:'Private production detail',palette}});
  const actor={...defaultFigure,poses:glance(),motion:'still',power:86,tempo:94,name:'Night shift'};
  const id=s.actors.save(p,payload(actor)).id;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:766},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(9500);
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',error=>errors.push(error.message));
  const el=key=>page.locator('[data-ac-'+key+']');
  const field=key=>page.locator('[data-actor="'+key+'"]');
  await page.goto(origin+path+'/'+id);
  await el('fallback').waitFor({state:'hidden'});
  assert.doesNotMatch(await page.locator('[data-performance]').getAttribute('data-performance'),/Private look name|Private production detail/);
  await el('tab=style').tap();
  assert.equal(await el('direction').inputValue(),'project');
  await el('compare-fit').tap();
  await el('part=shape').uncheck();
  await el('part=light').uncheck();
  assert.equal(await el('left-label').innerText(),'Fitting');
  assert.ok(await el('reference').evaluate(canvas=>canvas.toDataURL().length>4000));
  assert.equal(await field('suit').inputValue(),actor.suit);
  assert.equal(await el('status').innerText(),'Private take · v1');
  assert.ok(await el('stage').evaluate(n=>n.getBoundingClientRect().top>=0&&n.getBoundingClientRect().bottom<=innerHeight));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('dress').tap();
  assert.equal(await field('suit').inputValue(),'scarf');
  assert.equal(await field('fabric').inputValue(),palette[2]);
  assert.equal(await field('body').inputValue(),actor.body);
  assert.equal(await el('left').isVisible(),false);
  await el('undress').tap();
  assert.equal(await field('fabric').inputValue(),actor.fabric);
  assert.equal(await el('status').innerText(),'Saved version');
  await page.setViewportSize({width:375,height:812});
  await el('direction').selectOption('neon');
  assert.ok(await el('left').isVisible());
  await el('tab=poses').tap();
  assert.equal(await el('left').isVisible(),false);
  await el('tab=style').tap();
  await el('direction').selectOption('project');
  await el('dress').tap();
  await field('name').fill('Night shift II');
  assert.equal(await el('undress').isVisible(),false);
  await el('save').tap();
  await page.waitForURL(url=>url.pathname.startsWith(path+'/')&&!url.pathname.endsWith(id));
  const current=s.actors.open(p,page.url().split('/').at(-1));
  assert.deepEqual(current.data,{...actor,name:'Night shift II',suit:'scarf',weave:'silk',breeze:36,
    face:'steady',fabric:palette[2],trim:palette[3],pants:palette[0]});
  assert.deepEqual(s.actors.open(p,id).data,actor);
  assert.deepEqual(errors,[]);
});

test('an editable screen test holds one complete action, preserves the lighting and offers three angles',()=>{
  for(const key of Object.keys(stageStyles))for(const motion of Object.keys(moves))for(const tempo of [50,113,150]){
    const data={...defaultFigure,motion,tempo,light:'frost'};
    const {plan}=filmFitting({data},key);
    assert.deepEqual(readStage(plan,false),plan);
    assert.equal(plan.shots[0].frames%timing(data).frames,0);
    assert.equal(plan.light,'frost');
    assert.equal(plan.style.source,key);
    assert.deepEqual(plan.shots.map(row=>row.size),[motion==='still'?'full':'room','medium','close']);
  }
  assert.equal(filmFitting({data:defaultFigure},'bad'),undefined);
});

test('play a fitting, change the look on the course and film that actor under the new treatment',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:54000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:320,height:760},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',e=>errors.push(e.message));
  const field=k=>page.locator('[data-ac-'+k+']');
  const game=k=>page.locator('[data-game-'+k+']');
  await page.goto(origin+path);
  await field('fallback').waitFor({state:'hidden'});
  await field('tab=style').tap();
  await field('direction').selectOption('comic');
  await field('play-test').tap();
  await game('count').filter({hasText:'Paused'}).waitFor();
  const actor=page.url().split('/').at(-2);
  assert.equal(s.actors.open(p,actor).data.suit,'wing');
  assert.equal(await game('look').inputValue(),'comic');
  await game('dir=right').tap();
  await game('metres').filter({hasText:/[1-9].* m/u}).waitFor();
  await game('pause').tap();
  await game('count').filter({hasText:'Paused'}).waitFor();
  const dist=await game('metres').innerText();
  await game('look').selectOption('neon');
  assert.equal(await game('kit').getAttribute('href'),path+'/'+actor+'/game/moves.zip?fitting=neon');
  assert.equal(await game('model').getAttribute('href'),path+'/'+actor+'/game/moves.glb');
  await game('compare').tap();
  assert.equal(await game('kit').getAttribute('href'),path+'/'+actor+'/game/moves.zip');
  await game('compare').tap();
  assert.equal(await game('metres').innerText(),dist);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await game('stage').tap();
  await page.locator('[data-fs-fitting]').waitFor();
  const scene=JSON.parse(await page.locator('[data-film-stage]').getAttribute('data-film-stage'));
  assert.equal(scene.lead.id,actor);
  assert.equal(scene.plan.style.source,'neon');
  assert.equal(scene.lead.data.suit,'wing');
  assert.equal(s.actors.page(p).rows.length,1);
  assert.deepEqual(errors,[]);
});

test('a private fitting carries a pinned look into an editable cut and reuses an unchanged actor',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:65000},async t=>{
  const {s,p,q,cookie,origin,path,send}=await host(t);
  const project=(id,primary,base=null)=>s.looks.save(id,{action:'adopt',source:null,base,
    look:{...startingLook(primary),name:'Private palette',direction:'Stays with the art team'}});
  const old=project(p,'anime'),elsewhere=project(q,'clay');
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(14500);
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',error=>errors.push(error.message));
  const el=key=>page.locator('[data-ac-'+key+']');
  const scene=page.locator('[data-film-stage]');
  await page.goto(origin+path);
  await el('fallback').waitFor({state:'hidden'});
  await el('tab=style').tap();
  project(p,'cartoon',old.base);
  await el('screen-test').tap();
  await page.locator('[data-fs-fitting]').waitFor();
  const draft=JSON.parse(await scene.getAttribute('data-film-stage'));
  assert.ok(draft.lead.id);
  assert.equal(draft.id,null);
  assert.equal(draft.lead.data.suit,'scarf');
  assert.equal(draft.plan.style.look,old.active.id);
  assert.notEqual(draft.projectStyle.look,draft.plan.style.look);
  assert.ok(!JSON.stringify(draft).includes('Stays with the art team'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(s.filmStage.history(p,draft.lead.id).rows.length,0);
  await page.locator('[data-fs-save]').tap();
  await page.waitForURL(url=>url.pathname.includes('/stage/'));
  const saved=s.filmStage.open(p,draft.lead.id,page.url().split('/').at(-1));
  assert.deepEqual(saved.plan,draft.plan);
  const actor=path+'/'+draft.lead.id;
  assert.equal((await send(actor+'/stage?fitting='+elsewhere.active.id)).status,404);
  assert.ok((await send(actor+'/stage?fitting=project')).status>=400);
  await page.goto(origin+actor);
  await el('fallback').waitFor({state:'hidden'});
  await el('tab=style').tap();
  await el('direction').selectOption('anime');
  assert.equal(await el('screen-test').textContent(),'Film this take →');
  await el('screen-test').tap();
  await page.locator('[data-fs-fitting]').waitFor();
  assert.equal(JSON.parse(await scene.getAttribute('data-film-stage')).lead.id,draft.lead.id);
  assert.equal(s.actors.page(p).rows.length,1);
  await page.goto(origin+actor);
  await el('fallback').waitFor({state:'hidden'});
  await el('tab=poses').tap();
  await page.locator('[data-pt-ask] summary').tap();
  await page.locator('[data-pt-question]').fill('Unsent frame note');
  await el('tab=style').tap();
  await el('screen-test').tap();
  await page.locator('[data-pt-film]').waitFor();
  assert.equal(await page.locator('[data-pt-question]').inputValue(),'Unsent frame note');
  const href=await page.locator('[data-pt-film]').getAttribute('href');
  assert.equal(href,new URL(page.url()).pathname+'/stage?fitting='+s.looks.current(p).id);
  assert.ok(!JSON.stringify(s.actors.open(p,page.url().split('/').at(-1))).includes('Unsent frame note'));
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

test('a private audition opens the exact saved version and keeps creator decisions with the team',async t=>{
  const {s,p,q,send,path}=await host(t);
  const {auditionSource}=await import('../src/figure/audition.mjs');
  const take=s.actors.save(p,payload({...defaultFigure,motion:'guard',name:'Hidden performer',light:'frost',suit:'scarf'}));
  const next=s.actors.save(p,payload({...take.data,motion:'walk'},take.id));
  const url=path+'/'+take.id+'/audition';
  const {baseline}=auditionSource(take);
  const fields={request:randomUUID(),direction:'return',note:'Give the player a clear signal before the turn.',baseline,
    gesture:'keep',expression:'keep',outfit:'keep',light:'keep'};
  assert.equal((await send(url)).status,200);
  assert.equal((await send(url,fields,'https://example.org')).status,403);
  assert.equal((await send(url.replace(p,q),fields)).status,404);
  for(const change of [{baseline:'Different'},{direction:'constructor'},{gesture:'anything'},{note:'x'.repeat(181)},
    {note:' ',direction:'own'},{castTake:next.id}]){
    assert.equal((await send(url,{...fields,...change})).status,400,JSON.stringify(change));
  }
  const response=await send(url,fields);
  assert.equal(response.status,303);
  const location=response.headers.get('location'),id=location.split('/').at(-1);
  assert.equal((await send(url,fields)).headers.get('location'),location);
  assert.equal((await send(url,{...fields,direction:'distance'})).status,409);
  assert.equal(s.missions.list(p,1).length,0);
  const {plan}=s.workflows.open(p,id);
  assert.ok(plan.brief.includes(fields.note));
  assert.match(plan.brief,/skip the shot/);
  assert.doesNotMatch(plan.brief,/Hidden performer/);
  assert.deepEqual(plan.locks.map(r=>r.value),['Guard','Warm','Wind scarf','Blue hour']);
  assert.equal(s.actors.view(p,null,null,id).base.id,take.id);
  assert.throws(()=>s.actors.view(p,null,null,id,next.id));
  const save={...payload(take.data,null,id),fittedFrom:next.id};
  assert.throws(()=>s.actors.save(p,save),/performance this team/);
  assert.throws(()=>s.actors.save(p,payload(take.data,null,id)),/performance this team/);
  const trial=s.actors.save(p,{...save,fittedFrom:take.id});
  assert.equal(trial.copyOf,take.id);
  assert.equal(trial.previous,null);
  assert.equal(s.actors.open(p,take.id).latest,next.id);
  const alternate=s.actors.save(p,payload({...take.data,suit:'knit'},trial.id,id));
  assert.equal(alternate.version,2);
  assert.equal((await send(url,{...fields,note:'',request:randomUUID()})).status,303);
});

test('an audition calls out different named choices without changing the kept setting or censoring notes',async()=>{
  const {checkAudition}=await import('../src/figure/wardrobe.mjs');
  const {crewPanel}=await import('../src/figure/crew-page.mjs');
  const cast={name:'Costume',settings:[{held:true,control:'suit',value:'mantle',text:'Courier mantle'}],
    notes:[{text:'Try a tailored suit. Look at the mantle.'}]};
  const makeup={name:'Makeup',settings:[{held:true,control:'light',value:'amber',text:'Late sun'}],notes:[]};
  const reference={name:'Casting',settings:[],notes:[],handoff:'Check the face at blue hour.'};
  const people=[cast,makeup,reference];
  assert.deepEqual(checkAudition(people),[
    {name:'Costume',choice:'Courier mantle',mention:'tailored suit'},
    {name:'Casting',choice:'Late sun',mention:'blue hour'}
  ]);
  const html=crewPanel({castTake:randomUUID(),runs:[{people}]},{},'/private',String);
  assert.match(html,/Check the wording · You kept Courier mantle/);
  assert.match(html,/Try a tailored suit. Look at the mantle./);
  assert.equal(cast.settings[0].value,'mantle');
  assert.deepEqual(checkAudition([{...cast,notes:[{text:'Look at the mantle.'}]}]),[]);
  assert.deepEqual(checkAudition([{...cast,settings:[{...cast.settings[0],held:false}]}]),[]);
});

test('a screen test holds only the faster actor, saves a second reading and matches seconds on a phone',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:50000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(9500);
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',error=>errors.push(error.message));
  const el=key=>page.locator('[data-ac-'+key+']');
  const source=s.actors.save(p,payload({...defaultFigure,name:'The jump',motion:'jump',suit:'mantle',light:'amber'}));
  await page.goto(origin+path+'/'+source.id);
  await el('fallback').waitFor({state:'hidden'});
  await el('compare-pace').tap();
  assert.equal(await el('status').textContent(),'Private take · v1');
  assert.equal(await el('pace').inputValue(),'85');
  assert.equal(await el('time').getAttribute('max'),'47');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const pixels=key=>el(key).evaluate(node=>node.toDataURL());
  await el('side').tap();
  await el('time').fill('40');
  const right=await pixels('canvas'),left=await pixels('reference');
  assert.ok(right.length>4000&&left.length>4000);
  await el('time').fill('46');
  assert.equal(await el('right').textContent(),'100% · Hold');
  assert.equal(await pixels('canvas')===right,true);
  assert.equal(await pixels('reference')===left,false);
  await el('add').tap();await el('add').tap();
  assert.equal(await el('time').inputValue(),'1');
  await el('pace-115').tap();
  await el('time').fill('39');
  assert.equal(await el('left-label').textContent(),'115% · Hold');
  await el('pace').fill('50');
  await el('time').fill('19');
  assert.equal(await el('time').getAttribute('max'),'80');
  await el('use-pace').tap();
  assert.equal(await el('pace').inputValue(),'100');
  assert.equal(await page.locator('[data-actor="tempo"]').inputValue(),'50');
  assert.equal(await el('time').inputValue(),'19');
  await el('speed-undo').tap();
  assert.equal(await el('status').textContent(),'Saved version');
  await el('pace-85').tap();await el('use-pace').tap();
  await el('fork').tap();
  await page.waitForURL(url=>!url.pathname.endsWith(source.id));
  await el('fallback').waitFor({state:'hidden'});
  const reading=s.actors.open(p,s.actors.page(p).rows[0].id);
  assert.equal(reading.copyOf,source.id);
  assert.deepEqual(reading.data,{...source.data,tempo:85});
  assert.equal(s.actors.open(p,source.id).data.tempo,100);
  await el('compare-take').tap();
  await el('sync').uncheck();
  await el('time').fill('44');
  assert.equal(await el('left-label').textContent(),'100% · Hold');
  await el('elapsed').uncheck();
  assert.equal(await el('left-label').textContent(),'v1');
  assert.equal(await el('time').inputValue(),'44');
  await el('compare-pace').tap();
  await el('play').tap();
  await page.waitForFunction(()=>document.querySelector('[data-ac-time]').value!=='44');
  await el('play').tap();
  assert.equal(await el('play').textContent(),'Play');
  await el('compare-pace').tap();
  assert.equal(await el('reference').isVisible(),false);
  assert.deepEqual(errors,[]);
});

test('face offsets keep older rows intact and move the brows, mouth corners and eyes independently',()=>{
  const legacy=[8,'linear',10,4,3,0,25,6,4,10,12,2,3];
  const data={...defaultFigure,motion:'still',poses:{still:{frames:96,keys:[legacy]}}};
  assert.deepEqual(readFigure(data),data);
  assert.deepEqual(keysAt(data.poses.still,96)[0],[...legacy,0,0,0,0]);
  for(const tail of [[10],[10,0,1],[1,10,0,0,1],[1,101,0,1],[0,1,0,-101],[0,null,0,0]]){
    const rows=[[...legacy,...tail]];
    assert.throws(()=>readFigure({...data,poses:{still:{frames:96,keys:rows}}}),/pose track/);
  }
  const rig=buildActor(T,data);
  const old=action(T,rig,data);
  assert.equal(old.tracks.filter(t=>t.name.endsWith('morphTargetInfluences')).length,0);
  const poses={still:{frames:96,keys:[legacy,poseKey(38,{corners:100,eyesUp:75,brow:-70,lift:60}),
    poseKey(70,{corners:-100,eyesUp:-50,brow:90,lift:-70})]}};
  const clip=action(T,rig,{...data,poses});
  const mixer=new T.AnimationMixer(rig.base);
  mixer.clipAction(clip).play();
  const {lips,brows}=rig.expression;
  const line=lips[2],corner=new T.Vector3();
  const at=i=>{mixer.setTime(i/24);return line.getVertexPosition(0,corner).y;};
  const rest=at(8);
  assert.ok(at(38)>rest+.025);
  assert.ok(rig.gaze.every(eye=>eye.position.y>.017));
  for(const arch of brows){
    const [stern,worry,up,down]=arch.morphTargetInfluences;
    assert.ok(worry>.69&&up>.59&&stern===0&&down===0);
  }
  assert.ok(at(70)<rest-.09);
  assert.ok(lips.every(l=>l.morphTargetInfluences[1]>.99));
  assert.ok(brows.every(b=>b.morphTargetInfluences[0]>.89&&b.morphTargetInfluences[3]>.69));
  assert.ok(rig.gaze.every(eye=>eye.position.y<-.011));
  assert.equal(at(8),rest);
});

test('the exported actor and game clips hold a facial reaction on cue and release it between actions',async t=>{
  const {s,p,path,send}=await host(t);
  const poses={still:{frames:96,keys:[poseKey(0,{},'hold'),
    poseKey(35,{eyesUp:56,corners:72,brow:-40,lift:45},'hold'),poseKey(64)]}};
  const take=s.actors.save(p,payload({...defaultFigure,motion:'still',poses}));
  for(const suffix of ['/model','/game/moves.glb']){
    const result=await send(path+'/'+take.id+suffix);
    assert.equal(result.status,200);
    const {scene,animations}=await new GLTFLoader().parseAsync(await result.arrayBuffer(),'');
    const parts=[];
    scene.traverse(node=>{if(node.morphTargetInfluences)parts.push(node);});
    assert.equal(parts.length,6);
    const smile=parts.find(item=>item.morphTargetDictionary.Smile===0);
    const brow=parts.find(item=>item.morphTargetDictionary.Worry===1);
    const mixer=new T.AnimationMixer(scene);
    mixer.clipAction(animations.find(item=>item.name==='still')).play();
    const at=i=>{mixer.setTime(i/24);return smile.morphTargetInfluences[0];};
    assert.equal(at(34.999),0);
    assert.ok(at(35)>.71&&brow.morphTargetInfluences[1]>.39);
    assert.equal(at(64),0);
    assert.ok(at(48)>.71);
    if(animations.length===6){
      mixer.stopAllAction();mixer.clipAction(animations.find(item=>item.name==='walk')).play();
      at(12);
      assert.ok(parts.every(item=>item.morphTargetInfluences.every(n=>n===0)));
    }else assert.equal(animations.length,1);
  }
});

test('a line keeps its jaw movement through a facial reaction and its baked film clip',async()=>{
  const {performer}=await import('../src/figure/stage-blocking.mjs');
  const {filmedAction}=await import('../src/figure/film-performance.mjs');
  const {coverage}=await import('../src/figure/stage.mjs');
  const poses={still:{frames:96,keys:[poseKey(0),poseKey(18,{corners:95,lift:70}),poseKey(40)]}};
  const a=performer(T,new T.Scene(),{...defaultFigure,motion:'still',poses});
  const {rig}=a.animation;
  const plan=coverage(false);
  plan.a.delay=6;
  const place=(i,v=82)=>a.place(plan,i,false,1,[v,76]);
  place(24);
  const line=rig.expression.lips[2];
  assert.ok(line.morphTargetInfluences[0]>.94);
  assert.ok(rig.opening.scale.y>.8&&rig.lower.position.y<-.05);
  place(24,0);
  assert.ok(line.morphTargetInfluences[0]>.94&&rig.opening.scale.y<.03);
  const film=filmedAction(T,a.animation,place,48,24);
  const track=film.tracks.find(t=>t.name===line.name+'.morphTargetInfluences');
  assert.equal(track.getValueSize(),2);
  assert.ok(track.values[24*2]>.94);
  assert.equal(track.values[46*2],0);
  a.dispose();
});

test('a director can key, undo, save and watch the face change from a phone without disturbing a gesture',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:48000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(8500);
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:origin}]);
  page.on('pageerror',error=>errors.push(error.message));
  const el=k=>page.locator('[data-'+k+']'),tap=k=>el(k).tap();
  const valueOf=k=>el('pt-channel='+k).inputValue();
  const pixels=()=>el('ac-canvas').evaluate(node=>node.toDataURL());
  await page.goto(origin+path);await el('ac-fallback').waitFor({state:'hidden'});
  await tap('ac-move=still');await tap('ac-tab=poses');
  await tap('pt-phrase=relief');
  assert.equal(await el('ac-focus').getAttribute('aria-pressed'),'true');
  assert.equal(await el('pt-seek').count(),6);
  assert.equal(await valueOf('corners'),'78');
  await el('pt-channel=right').fill('25');
  const relief=await pixels();
  assert.ok(relief.length>16000);
  await tap('pt-expression=resolve');
  assert.equal(await valueOf('corners'),'-61');
  assert.equal(await valueOf('right'),'25');
  assert.equal(await pixels()===relief,false);
  await tap('pt-undo');
  assert.equal(await pixels()===relief,true);
  await tap('pt-expression=rest');
  assert.equal(await valueOf('lift'),'0');
  assert.equal(await valueOf('turn'),'7');
  assert.equal(await valueOf('right'),'25');
  await tap('pt-undo');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await tap('ac-save');await el('ac-model').waitFor();
  await el('ac-fallback').waitFor({state:'hidden'});
  await tap('ac-tab=poses');
  await tap('pt-seek="66"');
  assert.equal(await valueOf('corners'),'78');
  assert.equal(await valueOf('right'),'25');
  const row=s.actors.open(p,s.actors.page(p).rows[0].id).data;
  assert.deepEqual(row.poses.still.keys[4].slice(-4),[-16,78,-44,18]);
  assert.deepEqual(errors,[]);
});
