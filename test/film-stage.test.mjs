import test from 'node:test';
import assert from 'node:assert/strict';
import {sameStagePicture} from './fixtures/stage-host.mjs';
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
import * as T from 'three';
import {opticsAt,cutOptics,tryLens} from '../src/figure/stage-optics.mjs';
import {stageCamera,frameCamera,screenMarks} from '../src/figure/stage-blocking.mjs';
import {voiceFor} from '../src/figure/stage-voice.mjs';
import {cutNotes,edges,rollCut,rollLimits} from '../src/figure/stage-roll.mjs';
import {stageModel} from '../src/figure/stage-glb.mjs';
import {renderGlb} from '../src/cast/glb-worker.mjs';
import {encodeGlbDocument,readGlbDocument} from '../src/glb-model.mjs';
import {avatarFor,pieceFor,coverage,frameAt,inspectForeground,plateFor,poseFrame,readStage,shot,shotList,stageTime} from '../src/figure/stage.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';

test('a roll changes two shots while the performance, dialogue and following cuts keep their clock',()=>{
  const plan=coverage(true);
  const [a,b]=plan.shots;
  a.track=Array.from({length:a.frames},(_,i)=>[i/10,1,4,0,0,0,1,30,2,0]);
  b.pull=Array.from({length:b.frames},(_,i)=>Math.round(i/(b.frames-1)*10000));
  const version=randomUUID();
  plan.sound={a:voiceFor(version,33)};
  const data=new Map([[version,{count:9}]]);
  const original=structuredClone(plan);
  const changed=readStage(rollCut(plan,0,4),true);
  assert.deepEqual(plan,original);
  assert.deepEqual(changed.shots.map(s=>s.frames),[40,44,36]);
  assert.deepEqual(changed.sound,plan.sound);
  assert.deepEqual(stageTime(changed).shots[2],stageTime(plan).shots[2]);
  assert.deepEqual(changed.shots[0].track.at(-1),a.track.at(-1));
  assert.equal(changed.shots[0].track.length,40);
  assert.equal(changed.shots[1].pull.length,44);
  assert.equal(changed.shots[1].pull.at(-1),10000);
  assert.deepEqual(rollCut(plan,0,0),plan);
  assert.throws(()=>rollCut(plan,-1,0));
  assert.throws(()=>rollCut(plan,0,-34));
  assert.throws(()=>rollCut(plan,0,1.1));
  assert.deepEqual(rollLimits({shots:[shot('stage',240),shot('stage',240)]},0),{min:0,max:0});
  const pair=edges(changed,0,data);
  assert.deepEqual(pair.map(r=>r.frame),[39,40]);
  assert.deepEqual(pair.map(r=>r.lines),[['a'],['a']]);
  assert.deepEqual(edges(rollCut(plan,0,6),0,data).map(r=>r.lines),[['a'],[]]);
  const camera=new T.PerspectiveCamera(50,16/9,.05,200);
  const cast=[-.7,.7].map(x=>({face:new T.Vector3(x,1,0)}));
  camera.position.set(0,1,4);camera.lookAt(0,1,0);
  pair[0].points=screenMarks(T,camera,cast,pieceFor(version));
  camera.position.set(0,1,-4);camera.lookAt(0,1,0);
  pair[1].points=screenMarks(T,camera,cast,{...pieceFor(version),z:-550});
  assert.deepEqual(pair[0].points.map(p=>p.label),['A','B','P']);
  assert.deepEqual(pair[1].points.map(p=>p.label),['A','B']);
  assert.equal(cast[0].face.x,-.7);
  const notes=cutNotes(pair).join(' ');
  assert.match(notes,/switch sides/);
  assert.match(notes,/prop mark leaves/);
  assert.match(notes,/voice clip continues/);
  assert.ok(!notes.includes(version));
});

test('a long lens still shows both performers in a vertical full-stage shot',()=>{
  const plan=readStage({...coverage(true),gap:300,format:'tall',
    shots:[{...shot(),size:'room',move:'in',lens:200}]},true);
  const actors=[-1.5,1.5].map(x=>({top:4.5,face:new T.Vector3(x,4,0)}));
  const camera=stageCamera(T);
  assert.ok(frameCamera(T,camera,actors,plan,0,720,1280).distance>150);
  assert.deepEqual(screenMarks(T,camera,actors).map(m=>m.label),['A','B']);
});

test('a low camera stays off the set floor throughout a long push and a vertical dolly zoom',()=>{
  const actor=x=>({top:1.75,headRadius:.17,face:new T.Vector3(x,1.55,0)});
  for(const pair of [false,true]){
    const tall=pair;
    const actors=pair?[actor(-1.5),actor(1.5)]:[actor(0)];
    const setup={...shot('stage',72),height:'low',size:pair?'room':'full',lens:85,move:'in',...(pair&&{endLens:200})};
    const plan=readStage({...coverage(pair),gap:300,...(tall&&{format:'tall'}),shots:[setup]},pair);
    const centre=new T.Vector3(0,1.75*(pair ? .59 : .48),0);
    const camera=stageCamera(T);
    for(let i=0;i<72;i++){
      const {distance}=frameCamera(T,camera,actors,plan,i,tall?720:1280,tall?1280:720);
      assert.ok(camera.position.y>.12&&camera.position.y<centre.y,'lens height at frame '+i+' = '+camera.position.y);
      assert.ok(Math.abs(camera.position.distanceTo(centre)-distance)<1e-8);
      assert.equal(screenMarks(T,camera,actors).length,actors.length);
      const target=centre.clone().project(camera);
      assert.ok(Math.hypot(target.x,target.y)<1e-8);
    }
  }
});

test('zoom changes the face size, dolly zoom changes perspective, split keeps the same camera samples',()=>{
  const stage=coverage(),actor={top:1.75,headRadius:.17,face:new T.Vector3(0,1.55,0)};
  const s={...shot('a',17),lens:35,size:'close'};
  stage.shots=[s];
  function sample(plan,frame){
    const camera=new T.PerspectiveCamera();
    frameCamera(T,camera,[actor],readStage(plan,false),frame,1440,810);
    camera.updateMatrixWorld();
    return {view:[...camera.position.toArray(),...camera.quaternion.toArray(),camera.fov],
      face:new T.Vector3(.1,actor.face.y-.022,0).project(camera).x,back:new T.Vector3(.1,actor.face.y-.022,-4).project(camera).x};
  }
  const start=sample(stage,0);
  tryLens(s,'zoom',90);
  const end=sample(stage,16);
  assert.deepEqual(start.view.slice(0,-1),end.view.slice(0,-1));
  assert.ok(Math.abs(end.face/start.face-90/35)<1e-6);
  tryLens(s,'dolly',90);
  assert.equal(opticsAt(s,8).mm,62.5);
  const paused=sample(stage,8);
  tryLens(s,'zoom',90,8);
  assert.equal(s.distanceLens,62.5);
  assert.deepEqual(sample(stage,8),paused);
  tryLens(s,'dolly',90,8);
  const out=sample(stage,16);
  assert.ok(Math.abs(out.face-start.face)<1e-6);
  assert.ok(out.back>start.back*1.4);
  s.move='right';
  const tail={...s,frames:10};
  const original=structuredClone(stage);
  cutOptics(s,tail,7,false);s.frames=7;stage.shots.push(tail);
  for(let i=0;i<17;i++){
    const a=sample(original,i).view,b=sample(stage,i).view;
    assert.ok(a.every((v,k)=>Math.abs(v-b[k])<1e-9));
  }
  assert.deepEqual(shotList(readStage(stage,false),false).shots[1].motionWindow,tail.motionWindow);
  const b={...tail,distanceLens:85};
  cutOptics(tail,b,4,true);
  for(const key of ['motionWindow','distanceLens','endLens'])assert.ok(!(key in b));
  const malformed=[{lens:13},{endLens:201},{distanceLens:'35'},{lens:30.5},{endLens:null},
    {motionWindow:[.3,.2]},{motionWindow:[0,NaN]},{motionWindow:[-1,1]},{motionWindow:[0,1,2]}];
  for(const data of malformed)assert.throws(()=>readStage({...stage,shots:[{...shot(),...data}]},false));
});

test('Room to move frames outstretched hands, the floor and a high wave on landscape and phone screens',()=>{
  const plan=coverage();
  plan.shots=[{...shot('stage',72),size:'room'}];
  const actor={top:1.75,headRadius:.17,face:new T.Vector3(0,1.55,0)};
  const camera=new T.PerspectiveCamera();
  for(const [w,h] of [[1280,720],[720,1280],[1080,1080]]){
    frameCamera(T,camera,[actor],readStage(plan,false),32,w,h);
    camera.updateMatrixWorld();
    for(const [x,y] of [[-.91,1.41],[.91,1.41],[.45,2.09],[.18,0]]){
      const pos=new T.Vector3(x,y,.12).project(camera);
      assert.ok(Math.abs(pos.x)<.96&&Math.abs(pos.y)<.96);
    }
  }
});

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

test('face and prop checks follow the same window as a cropped foreground',()=>{
  const shape=[[0,0],[4700,0],[4700,4700],[0,4700]];
  const plate={...plateFor(randomUUID()),zoom:100,front:[shape]};
  const marks=[{label:'A',x:.1,y:.1},{label:'P',x:.89,y:.1}];
  assert.deepEqual(inspectForeground(marks,plate,1,1),[{...marks[0],coveredBy:1},marks[1]]);
  assert.deepEqual(inspectForeground(marks,{...plate,mode:'sphere'},1,1),marks);
  assert.deepEqual(inspectForeground(marks,{...plate,zoom:200,x:100,y:-100},1,1),marks);
  assert.ok(inspectForeground(marks,{...plate,x:-100},.5,2).every(p=>p.coveredBy===1));
  assert.deepEqual(inspectForeground(marks,{...plate,x:100},.5,2),marks);
  assert.equal(inspectForeground(marks,{...plate,y:100},2,.5)[0].coveredBy,1);
  assert.deepEqual(inspectForeground(marks,{...plate,y:-100},2,.5),marks);
  const pair=[{frame:8,lines:[],points:inspectForeground(marks,plate,1,1)},
    {frame:9,lines:[],points:inspectForeground(marks,{...plate,x:-100},.5,2)}];
  const notes=cutNotes(pair);
  assert.match(notes[0],/Frame 9 .*A’s face mark under shape 1/);
  assert.match(notes[1],/Frame 10 .*Prop center under shape 1/);
  assert.equal(marks[0].coveredBy,undefined);
});

test('foreground paths belong to the still and reject crossed edges, excess points or hidden data',()=>{
  const plan={...coverage(),set:'photo',plate:{...plateFor(randomUUID()),front:[[[1300,9800],[1600,4800],[4400,4800],[4400,6200],[9000,6200],[9600,9500]]]}};
  const output=readStage(plan,false);
  assert.deepEqual(output,plan);
  assert.deepEqual(shotList(output,false).background.front,plan.plate.front);
  plan.plate.mode='sphere';
  assert.deepEqual(readStage(plan,false).plate.front,output.plate.front);
  assert.ok(!Object.hasOwn(shotList(plan,false).background,'front'));
  const path=output.plate.front[0];
  for(const front of [[],null,[{}],Array(7).fill(path),[path.slice(0,2)],[Array(33).fill([0,0])],
    [[[10,30],[10,10],[10,20],[70,30]]],[[[10,30],[90,20],[10,10],[70,30]]],
    [[...path,[50,10001]]],[[...path,[50,99,'private']]],[[...path,[-1,0]]],[[...path,[1.1,2]]]]){
    assert.throws(()=>readStage({...plan,plate:{...plan.plate,front}},false));
  }
});

test('a Studio rig keeps six sampled actions without custom metadata, remote resources or unsafe geometry',async()=>{
  const source=await renderGlb({figure:defaultFigure,game:true});
  const model=await readGlbDocument(source,source.length);
  const binary=source.subarray(28+source.readUInt32LE(12));
  const pack=object=>encodeGlbDocument(object,binary);
  model.extras={label:'Private'};
  model.nodes[0].name='Private';
  const {bytes,count}=await stageModel(pack(model));
  assert.equal(count,6);
  const data=await readGlbDocument(bytes,bytes.length);
  assert.doesNotMatch(JSON.stringify(data),/Private|Blush/u);
  assert.equal(data.animations[5].name,'Action 6');
  for(const change of [
    m=>{m.images=[{uri:'https://example.org/image.png'}];},
    m=>{m.accessors[0].count=1e10;},
    m=>{m.accessors[0].sparse={count:1};},
    m=>{m.bufferViews[0].byteOffset=-1;},
    m=>{m.nodes[1].children=[0];},
    m=>{m.scenes[0].nodes.push(m.scenes[0].nodes[0]);},
    m=>{m.extensionsRequired=['KHR_draco_mesh_compression'];},
    m=>{m.animations[0].channels[0].target.path='material';}
  ]){
    const bad=structuredClone(model);change(bad);
    await assert.rejects(stageModel(pack(bad)),/self-contained/);
  }
  const piece=pieceFor(randomUUID()),scene={...coverage(),piece};
  assert.deepEqual(readStage(scene,false),scene);
  for(const patch of [{version:'file.glb'},{motion:65},{motion:-1},{yaw:181},{speed:0},{delay:576},{height:0},{shadow:'yes'},{x:1.2},{extra:true}]){
    assert.throws(()=>readStage({...scene,piece:{...piece,...patch}},false));
  }
  assert.ok(!JSON.stringify(shotList(scene,false)).includes(piece.version));
  const actor=avatarFor(randomUUID());
  scene.a.avatar=actor;
  scene.b.avatar={...actor,motion:5,eyes:55,speed:110};
  assert.deepEqual(readStage(scene,true),scene);
  assert.throws(()=>readStage(scene,false));
  const list=shotList(scene,true);
  assert.equal(list.B.avatar.eyes,55);
  assert.ok(!JSON.stringify(list).includes(actor.version));
  for(const patch of [{eyes:0},{track:1},{speed:320},{motion:-1},{height:0},{version:['v']},{name:'Private'}]){
    assert.throws(()=>readStage({...scene,a:{...scene.a,avatar:{...actor,...patch}}},true));
  }
  assert.throws(()=>readStage({...scene,a:{...scene.a,finish:'enter'}},true));
});

test('a first scene keeps its stand-ins with the scene or leaves no saved takes',()=>{
  const studio=openStudio(':memory:');
  try{
    const p=studio.createProject({title:'A project',description:'First film',creator:'Studio',media:'game'});
    const q=studio.createProject({title:'Elsewhere',description:'Another film',creator:'Studio',media:'film'});
    const shots=studio.filmStage;
    const pair={id:randomUUID(),plan:{...coverage(true),title:'Private scene name'},partner:'stand-in'};
    const save=body=>shots.firstScene(p,null,body);
    assert.throws(()=>save({...pair,plan:{...pair.plan,title:'x'.repeat(81)}}),/80/);
    assert.throws(()=>save({...pair,plan:{...pair.plan,piece:pieceFor(randomUUID())}}),/Pin/);
    assert.equal(studio.actors.page(p).rows.length,0);
    const result=save(pair);
    assert.deepEqual(save(pair),result);
    assert.throws(()=>save({...pair,plan:{...pair.plan,title:'Another name'}}),/another scene/);
    assert.equal(studio.actors.page(p).rows.length,2);
    const row=shots.open(p,result.take,result.id);
    assert.equal(row.cast.length,2);
    assert.equal(row.plan.title,pair.plan.title);
    assert.ok(!JSON.stringify(shotList(row.plan,true)).includes('Private'));
    assert.equal(shots.history(q,null).rows.length,0);
    for(let i=0;i<12;i++)save({...pair,id:randomUUID()});
    const recent=shots.history(p,null);
    assert.equal(recent.rows.length,12);
    assert.equal(shots.history(p,null,recent.before).rows[0].id,pair.id);
    assert.equal(studio.actors.page(p).rows.length,2);
  }finally{studio.close();}
});

test('version 195 camera assignments survive the addition of scene design',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-scene-crew-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const file=join(dir,'studio.sqlite'),studio=openStudio(file);
  const p=studio.createProject({media:'film',title:'Film',description:'Review',creator:'Studio'});
  const {take,id}=studio.filmStage.firstScene(p,null,{id:randomUUID(),plan:coverage(),partner:null});
  const ask={index:0,note:'Hold the look.'};
  const camera=studio.stageDirection.prepare(p,take,id,ask);
  studio.close();
  const raw=new DatabaseSync(file);
  raw.exec(`ALTER TABLE stage_assignment RENAME TO archive;
    CREATE TABLE stage_assignment(
      workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),scene TEXT NOT NULL REFERENCES performance_scene(id),
      shot INTEGER NOT NULL,note TEXT NOT NULL, UNIQUE(scene,shot,note)
    ) STRICT;
    INSERT INTO stage_assignment SELECT workflow,scene,shot,note FROM archive;
    DROP TABLE archive;
    PRAGMA user_version=195;`);
  raw.close();
  const restored=openStudio(file);
  try{
    assert.equal(restored.stageDirection.prepare(p,take,id,ask),camera);
    const design=restored.stageDirection.prepare(p,take,id,{...ask,team:'staging'});
    assert.notEqual(camera,design);
    assert.equal(restored.stageDirection.open(p,take,id,camera).team,'coverage');
    assert.equal(restored.stageDirection.open(p,take,id,design).team,'staging');
  }finally{restored.close();}
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('stage timing is explicit and an edited or retried performance keeps its private board',async t=>{
  const {studio}=await import('./fixtures/scene-studio.mjs');
  const {store:s,p,other,send}=await studio(t);
  const {moonBoard}=await import('../src/moon/study.mjs');
  const {stageTiming}=await import('../src/figure/stage-board.mjs');
  const {cameraBrief}=await import('../src/figure/stage-crew-store.mjs');
  for(const lengths of [[1,1,1],[1,288,287],[1440,60,1],[240,240,240],[192,192,192],[1440,1,1440],[240,96,240]]){
    const {lengths:result,fit}=stageTiming('board',lengths);
    assert.ok(result.every(x=>Number.isInteger(x)&&x>=3&&x<=240));
    assert.ok(result[0]+result[1]+result[2]<=576);
    assert.equal(fit,lengths.some((n,i)=>n!==result[i]));
  }
  const at=s.filmStage,id=s.chapterFilms.saveShort(p,{...moonBoard,frames1:'1',frames2:'1440'});
  const key='fit.'+id,first=at.fromBoard(p,key);
  assert.deepEqual(first.plan.shots.map(s=>s.frames),[3,240,10]);
  assert.equal(first.plan.format,'tall');
  assert.equal(first.plan.b.delay,3);
  assert.throws(()=>at.fromBoard(p,'exact.'+id));
  assert.throws(()=>at.fromBoard(other,key));
  const save={id:randomUUID(),board:key,partner:'stand-in',plan:first.plan};
  assert.throws(()=>at.firstScene(other,null,save));
  assert.equal(s.actors.page(other).rows.length,0);
  assert.throws(()=>at.firstScene(p,null,{...save,board:'fit.'+randomUUID()}));
  assert.equal(s.actors.page(p).rows.length,0);
  const saved=at.firstScene(p,null,save);
  assert.deepEqual(at.firstScene(p,null,save),saved);
  const {board,...plain}=save;
  assert.throws(()=>at.firstScene(p,null,plain));
  const record=at.open(p,saved.take,saved.id);
  assert.ok(!JSON.stringify([shotList(record.plan,true),cameraBrief(record,1,''),record]).includes(id));
  assert.ok(!JSON.stringify(record).includes(moonBoard.picture1));
  assert.equal(at.boardFor(p,saved.id).cues[1].original,1440);
  assert.equal(at.boardFor(other,saved.id),null);
  const plan=structuredClone(record.plan);
  plan.shots.splice(1,1);
  const edit=at.save(p,saved.take,{id:randomUUID(),partner:record.cast[1].id,plan,board});
  assert.equal(at.boardFor(p,edit).cues[0].original,1);
  assert.deepEqual(at.stagesFor(p,id).map(v=>v.id),[edit,saved.id]);
  const base='/studio/projects/'+p;
  const html=await (await send(base+'/content/storyboards/'+id+'/1')).text();
  assert.ok(html.includes('Try adjusted timing on Film stage'));
  assert.ok(html.includes('Staged versions · 2'));
  assert.equal((await send(base+'/film-stage?board=exact.'+id)).status,409);
  assert.equal((await send(base+'/film-stage?board='+key+'&idea=1')).status,400);
});

test('stage a shot board, follow the original frame after a trim and select a crew note on a phone',
  {skip:!browser,timeout:70000},async t=>{
  const {studio}=await import('./fixtures/scene-studio.mjs');
  const {moonBoard}=await import('../src/moon/study.mjs');
  const {store:s,p,accessKey,origin}=await studio(t);
  const board={...moonBoard,format:'landscape',title:'Last train',name1:'Two strangers',name2:'Signal',name3:'Reply',
    picture1:'Two couriers meet on the roof. The last train is passing below.',
    picture2:'A raised hand interrupts the exchange.',picture3:'The courier guards the sealed parcel.',
    notes1:'Distant rail noise.',notes2:'A single bell.',notes3:'A train leaves.'};
  const id=s.chapterFilms.saveShort(p,board);
  const base=origin+'/studio/projects/'+p,from=base+'/content/storyboards/'+id+'/1#film-timing';
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  page.setDefaultTimeout(12000);
  const at=k=>page.locator('[data-fs-'+k+']');
  const wait=()=>page.locator('[data-film-stage]:not([inert])').waitFor();
  await page.goto(from);
  const link=page.locator('[data-stage-board-open]');
  if(!await link.isVisible())await page.locator('#film-timing > summary').tap();
  await link.tap();
  await wait();
  assert.equal(await at('off').isVisible(),false);
  assert.equal(await at('board-picture').textContent(),board.picture1);
  assert.equal(await at('partner').inputValue(),'stand-in');
  assert.equal(s.actors.page(p).rows.length,0);
  const check=page.locator('dialog.fs-cut-check');
  const child=s=>check.locator(s);
  await at('cut-check').tap();
  const shown=()=>child('figcaption strong').allTextContents();
  assert.deepEqual(await shown(),['Shot 1 · f 30','Shot 2 · f 31']);
  assert.equal(await check.evaluate(d=>d.scrollWidth<=d.clientWidth),true);
  const frames=()=>child('canvas').evaluateAll(nodes=>nodes.map(canvas=>{
    const context=canvas.getContext('2d'),data=context.getImageData(0,0,canvas.width,canvas.height).data;
    return [new Set(data).size,canvas.toDataURL()];
  }));
  const pictures=await frames();
  assert.ok(pictures.length===2&&pictures.every(([colors,png])=>colors>20&&png.length>2000));
  await child('[data-marks]').check();
  assert.ok(await child('.fc-marks span').count()>0);
  await child('[data-shift="4"]').tap();
  assert.deepEqual(await shown(),['Shot 1 · f 34','Shot 2 · f 35']);
  await child('summary').tap();
  const brief=child('textarea');
  assert.match(await brief.inputValue(),/34 and 35/);
  assert.doesNotMatch(await brief.inputValue(),/train|courier|parcel|\/studio/i);
  await brief.fill('Keep the hand raised.');
  await child('[data-reset]').tap();
  for(const [i,[,png]] of pictures.entries())assert.ok(await sameStagePicture(child('canvas').nth(i),png));
  assert.equal(await brief.inputValue(),'Keep the hand raised.');
  await child('[name=recipient]').selectOption('toonacting');
  const [team]=await Promise.all([page.context().waitForEvent('page'),child('button.action').last().tap()]);
  await team.waitForURL(base+'/workspace');
  assert.equal(await team.locator('#ws-intent').inputValue(),'Keep the hand raised.');
  await team.locator('[data-ws-title]').filter({hasText:'Time a cartoon reaction'}).waitFor({timeout:10000});
  await team.close();
  await page.keyboard.press('Escape');
  assert.equal(await at('time').inputValue(),'1');
  assert.equal(await at('undo').isDisabled(),true);
  await at('cut-check').tap();
  await child('[data-shift="-1"]').tap();
  await child('[data-keep]').tap();
  assert.equal(await check.count(),0);
  assert.equal(await at('time').inputValue(),'30');
  assert.match(await at('clock').textContent(),/Shot 2 \+0/);
  await at('undo').tap();
  assert.equal(await at('time').inputValue(),'1');
  assert.equal(await at('undo').isDisabled(),true);
  await at('board-jump="1"').tap();
  assert.equal(await at('time').inputValue(),'31');
  assert.equal(await at('board-picture').textContent(),board.picture2);
  await at('board-jump="0"').tap();
  await at('shot="frames"').evaluate(input=>{
    input.value='58';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await at('board-jump="1"').tap();
  assert.match(await at('clock').textContent(),/Shot 1 /);
  assert.equal(await at('board-title').textContent(),board.name2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('name').fill('Roof · First cut');
  await at('save').tap();
  await at('inside').waitFor();
  await wait();
  const [scene]=s.filmStage.stagesFor(p,id);
  assert.equal(scene.title,'Roof · First cut');
  assert.equal(s.filmStage.open(p,scene.take,scene.id).frames,193);
  await at('board-jump="2"').tap();
  assert.equal(await at('board-sound').textContent(),board.notes3);
  await at('board').locator('summary').tap();
  await at('board-line').evaluate(el=>el.setSelectionRange(0,11));
  await at('board-prepare').tap();
  assert.equal(await at('note').inputValue(),board.picture3.slice(0,11));
  assert.deepEqual(s.stageDirection.recent(p,scene.take,scene.id),[]);
  await at('prepare').tap();
  await page.waitForURL(base+'/workspace/*');
  const [work]=s.stageDirection.recent(p,scene.take,scene.id);
  assert.equal(work.note,board.picture3.slice(0,11));
  assert.equal(work.shot,1);
  assert.equal(work.team,'coverage');
  assert.deepEqual(errors,[]);
});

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
  const originalModel=await renderGlb({figure:{...defaultFigure,motion:'run'},game:true});
  const [prop]=await libraryFiles.retainGeneratedSet([{filename:'private.glb',bytes:originalModel}],
    ([file])=>[s.library.save(null,{title:'Private runner',label:'Original',rights:'Test model'},file)]);
  s.library.pin(q,prop.assetId,prop.versionId);
  plan.a.avatar={...avatarFor(prop.versionId),motion:2,speed:115};
  plan.b.avatar={...avatarFor(prop.versionId),motion:6,height:140,track:false};
  plan.piece={...pieceFor(prop.versionId),motion:3,x:0,height:110,yaw:60};
  const modelPath=url+'?model='+prop.versionId;
  assert.equal((await fetch(modelPath,{headers:{cookie}})).status,409);
  assert.equal((await post(url,form(body))).status,409);
  assert.throws(()=>s.filmStage.save(p,a.id,body),/Pin/);
  s.library.pin(p,prop.assetId,prop.versionId);
  assert.equal((await post(url,form({...body,plan:{...plan,piece:{...plan.piece,motion:7}}}))).status,409);
  assert.equal((await post(url,form(body))).status,201);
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
  const entry=base+'/film-stage';
  const initial=s.actors.page(p).rows.length;
  await page.goto(base);
  await page.locator('#project-assets a[href$="film-stage?piece='+prop.versionId+'"]').tap();
  await page.waitForURL(entry+'?piece='+prop.versionId);
  const setPiece=page.locator('[data-film-stage]:not([inert])');
  await setPiece.waitFor();
  await at('missing').waitFor({state:'hidden'});
  assert.deepEqual(JSON.parse(await setPiece.getAttribute('data-film-stage')).plan.piece,pieceFor(prop.versionId));
  assert.equal(s.actors.page(p).rows.length,initial);
  await page.goto(base);
  const link=page.locator('#project-assets a[href$="film-stage?character='+prop.versionId+'"]');
  await link.tap();
  await page.waitForURL(entry+'?character='+prop.versionId);
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  await at('missing').waitFor({state:'hidden'});
  assert.equal(await at('avatar="a"').inputValue(),prop.versionId);
  assert.equal(s.actors.page(p).rows.length,initial);
  await at('name').fill('Private rehearsal');
  await at('act="a"').selectOption('2');
  await at('partner').selectOption('stand-in');
  await at('b').waitFor();
  await at('save').tap();
  await at('render').waitFor();
  await at('missing').waitFor({state:'hidden'});
  assert.equal(await at('name').inputValue(),'Private rehearsal');
  const address=page.url();
  assert.equal(s.actors.page(p).rows.length,initial+2);
  await page.goto(entry+'#saved-scenes');
  await at('history').getByRole('link',{name:/Private rehearsal/}).tap();
  await page.waitForURL(address);
  await page.goto(entry+'?piece='+prop.versionId);
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  assert.equal(await at('model').inputValue(),prop.versionId);
  await page.goto(entry+'?background='+pin.versionId);
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  assert.equal(await at('image').inputValue(),pin.versionId);
  await at('missing').waitFor({state:'hidden'});
  const initialStill=await at('view').evaluate(c=>c.toDataURL());
  const area=at('outline');
  await at('foreground').tap();
  const touch=async (x,y)=>{
    const r=await area.boundingBox();
    assert.ok(r.width>=250);
    await page.touchscreen.tap(r.x+r.width*x,r.y+r.height*y);
  };
  await touch(.08,.02);await touch(.91,.02);
  assert.ok(await at('apply-front').isDisabled());
  await touch(.9,.98);await touch(.08,.98);
  await at('next-path').tap();
  await area.press('Enter');
  for(const key of ['ArrowUp','ArrowRight','Enter','ArrowDown','Enter'])await area.press(key);
  await at('previous-path').selectOption('0');
  await at('preview-front').tap();
  assert.ok(await area.evaluate(c=>c.toDataURL())!==initialStill);
  await at('apply-front').tap();
  assert.match(await at('foreground').innerText(),/2/);
  assert.ok(await at('view').evaluate(c=>c.toDataURL())!==initialStill);
  const note=at('cover');
  assert.ok(await note.isVisible());
  assert.match(await at('covered').innerText(),/Frame 1 .*A’s face mark under shape 1/);
  await at('adjust-cover').tap();
  assert.equal(await at('previous-path').inputValue(),'0');
  await at('discard-front').tap();
  await note.locator('summary').tap();
  const question=await note.locator('[name=question]').inputValue();
  assert.ok(question.includes(await at('frame-note').innerText()));
  assert.doesNotMatch(question,/Private|\.png|\/studio|[a-f0-9]{8}/);
  const [workspace]=await Promise.all([page.waitForEvent('popup'),note.locator('[type=submit]').tap()]);
  await workspace.locator('[data-ws-job="platefit"]').waitFor();
  assert.match(await workspace.locator('body').innerText(),/Private draft from Film stage/);
  await workspace.waitForFunction(()=>document.body.innerText.includes('Ground a render in live footage'));
  assert.equal(await workspace.locator('textarea').first().inputValue(),question);
  await workspace.close();
  await at('cut-check').tap();
  const cutPanel=page.locator('.fs-cut-check');
  assert.match(await cutPanel.locator('.fc-notes').textContent(),/under shape 1/);
  await cutPanel.locator('[data-marks]').check();
  assert.ok(await cutPanel.locator('[data-covered="1"]').count()>0);
  await cutPanel.locator('summary').tap();
  assert.match(await cutPanel.locator('textarea').inputValue(),/foreground edge/);
  await cutPanel.locator('[name=recipient]').selectOption('platefit');
  await cutPanel.locator('textarea').fill('Preserve my direction.');
  await cutPanel.locator('[data-shift="1"]').tap();
  assert.equal(await cutPanel.locator('textarea').inputValue(),'Preserve my direction.');
  await cutPanel.locator('[data-cancel]').tap();
  await at('undo').tap();
  assert.ok(await note.isHidden());
  assert.ok(await sameStagePicture(at('view'),initialStill));
  await at('redo').tap();
  await at('foreground').tap();
  await at('clear-path').tap();
  await at('discard-front').tap();
  assert.match(await at('foreground').innerText(),/2/);
  await at('projection').selectOption('sphere');
  assert.ok(await at('foreground').isHidden());
  assert.match(await at('notes').innerText(),/foreground shapes/);
  await at('projection').selectOption('flat');
  await at('undo').tap();await at('undo').tap();await at('undo').tap();
  assert.ok(await sameStagePicture(at('view'),initialStill));
  await page.goto(source);
  await page.locator('[data-ac-stage-link]').tap();
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  assert.equal(await at('off').isVisible(),false);
  await at('tab="look"').tap();
  const frame=()=>at('view').evaluate(canvas=>canvas.toDataURL());
  const samePicture=reference=>sameStagePicture(at('view'),reference);
  const originalLight=await frame();
  await at('style').selectOption('project');
  const projectLight=await frame();
  assert.ok(originalLight!==projectLight);
  await at('compare').tap();
  assert.ok(projectLight!==await frame());
  await at('compare').tap();
  assert.ok(await samePicture(projectLight));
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
  for(const v of ['arcade','nightcourt','nightroof','key','studio','terrace'])await at('plan="set"').selectOption(v);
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
  const plain=await frame();
  await at('tab="model"').tap();
  await at('model').selectOption(prop.versionId);
  await at('missing').waitFor({state:'hidden'});
  assert.equal(await at('motion').locator('option').count(),7);
  await at('motion').selectOption('5');
  await at('place="x"').fill('0');
  await at('place="z"').fill('50');
  await at('place="delay"').fill('3');
  await at('repeat').selectOption('0');
  const moved=await frame();
  assert.ok(moved!==plain);
  await at('model').selectOption('');
  assert.ok(await samePicture(plain));
  await at('undo').tap();
  await at('missing').waitFor({state:'hidden'});
  assert.ok(await samePicture(moved));
  assert.equal(await at('motion').inputValue(),'5');
  assert.equal(await at('repeat').inputValue(),'0');
  assert.equal(await at('place="delay"').inputValue(),'3');
  // Compare a wide two-shot. The previous camera may be a single and
  // place the other actor entirely outside the field of view.
  await at('time').fill('10');
  await at('tab="camera"').tap();
  await choose('view','stage');
  await choose('size','full');
  const wide=await frame();
  await at('tab="cast"').tap();
  await at('avatar="a"').selectOption(prop.versionId);
  await at('missing').waitFor({state:'hidden'});
  await at('act="a"').selectOption('2');
  assert.equal(await page.locator('.fs-controls input[type=range]').evaluateAll(nodes=>nodes.every(n=>n.labels.length>0)),true);
  await page.locator('[data-fs-body="a"][data-adjust="eyes"]').fill('75');
  const ownActor=await frame();
  assert.ok(!await samePicture(wide));
  await at('avatar="b"').selectOption(prop.versionId);
  await at('missing').waitFor({state:'hidden'});
  await at('act="b"').selectOption('6');
  await page.locator('[data-fs-body="b"][data-adjust="height"]').fill('89');
  const both=await frame();
  assert.ok(!await samePicture(ownActor));
  await at('tab="voices"').tap();
  await at('monitor-mode="faces"').tap();
  assert.equal(await at('view').evaluate(canvas=>canvas.width/canvas.height),2);
  assert.ok(!await at('off').isVisible());
  await at('tab="cast"').tap();
  assert.ok(await samePicture(both));
  await at('partner').selectOption('');
  await at('b').waitFor({state:'hidden'});
  await at('undo').tap();
  await at('missing').waitFor({state:'hidden'});
  assert.equal(await at('act="b"').inputValue(),'6');
  assert.equal(await page.locator('[data-fs-body="b"][data-adjust="height"]').inputValue(),'89');
  assert.ok(await samePicture(both));
  const recovered=await frame();
  assert.ok(recovered!==ownActor&&recovered!==wide);
  await at('avatar="a"').selectOption('');
  assert.ok(!await samePicture(recovered));
  assert.equal(await at('off').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await at('tab="camera"').tap();
  await choose('focus','deep');
  await at('save').tap();
  await at('render').waitFor();
  assert.equal(s.filmStage.history(p,a.id).rows.length,2);
  applyLook(p,'Current project setting',choice.base);
  s.library.unpin(p,prop.versionId);
  await page.goto(url+'/'+body.id);
  await page.waitForFunction(()=>document.querySelector('[data-fs-missing]')?.textContent.includes('unavailable'));
  assert.ok(await at('render').isDisabled()&&await at('view').isHidden());
  assert.equal((await post(url+'/'+body.id,{action:'print'})).status,409);
  s.library.pin(p,prop.assetId,prop.versionId);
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
  assert.equal(await at('act="a"').inputValue(),'2');
  assert.equal(await at('act="b"').inputValue(),'6');
  assert.equal(await at('rate').inputValue(),'2');
  assert.doesNotMatch(await page.locator('[data-film-stage]').getAttribute('data-film-stage'),/Project instructions|Studio only|Private colors/);
  await at('tab="camera"').tap();
  await at('time').fill('20');
  const [fileDownload]=await Promise.all([page.waitForEvent('download'),at('list').tap()]);
  const json=await readFile(await fileDownload.path(),'utf8');
  assert.deepEqual(JSON.parse(json),shotList(plan,true));
  assert.ok(!json.includes(prop.versionId)&&!json.includes(pin.versionId)&&!json.includes(a.id)&&!json.includes(choice.active.id)&&!json.includes('Private'));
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
  const {firstPlay}=await import('../src/figure/inside-rules.mjs');
  const rehearsal=randomUUID();
  const keep=await post(url+'/'+body.id+'/inside?rehearsal=save',{data:JSON.stringify({
    id:rehearsal,parent:null,settings:{...firstPlay(plan),name:'The second crossing',question:''},
    note:'Compare the same choice.',department:'film'
  })});
  assert.equal(keep.status,201);
  await page.close();close();
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    const kept=copy.filmStage.find(p,a.id,body.id),saved=copy.filmStage.open(p,a.id,body.id);
    assert.equal(kept.cut,cut);
    const working=copy.filmStage.rehearsals.open(p,body.id,rehearsal);
    assert.equal(working.settings.name,'The second crossing');
    assert.equal(working.incomplete,true);
    assert.equal(copy.content.details(p,cut).scene.id,body.id);
    assert.equal(saved.cast[1].data.name,'Private response');
    assert.deepEqual(saved.plan,plan);
    const restored=createLibraryFiles({storageDirectory:join(to,'library')});
    await restored.verify(kept);
    await restored.verify(copy.filmStage.model(p,prop.versionId));
    assert.deepEqual(await restored.readImage(copy.motion.images(p).find(r=>r.id===pin.versionId)),bytes);
  }finally{copy.close();}
});
