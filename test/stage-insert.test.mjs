import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {coverage,shot,readStage,shotList,frameAt,readTarget} from '../src/figure/stage.mjs';
import {searchInterval,visibility} from '../src/figure/stage-angle.mjs';
import {prop,stageLayout} from '../src/figure/stage-dressing.mjs';
import {dressingRig} from '../src/figure/stage-furniture.mjs';
import {frameCamera,stageCamera} from '../src/figure/stage-blocking.mjs';
import {insertView,divideShot,cutToObject} from '../src/figure/stage-insert.mjs';
import {firstPlay,playSections,clockFor} from '../src/figure/inside-rules.mjs';
import {stageTime} from '../src/figure/stage.mjs';
import {choiceTiming} from '../src/figure/stage-choice.mjs';
import {proposal} from '../src/figure/stage-options.mjs';
import {opticsAt} from '../src/figure/stage-optics.mjs';
import {stageHost,chrome,sameStagePicture} from './fixtures/stage-host.mjs';

test('an angle proposal must keep or improve every sampled moment of an insert',()=>{
  const before=[1,.3,.8,.2].map(score=>({score}));
  const seen=[],calls=[];
  const scan=searchInterval({height:'high',yaw:26},before,i=>{
    seen.push(i);
    return (yaw,height)=>{
      if(height!=='high')return {score:0};
      calls.push([yaw,i]);
      // 16 degrees has a better average but loses the clean opening.
      const values={16:[.99,1,1,1],32:[1,.4,.8,.5],0:[1,.4,.8,.4]};
      return {score:values[yaw]?.[i]??0};
    };
  });
  let next;
  do{next=scan.next()}while(!next.done);
  assert.deepEqual(seen,[3,1,2,0]);
  assert.equal(next.value.yaw,32);
  assert.equal(next.value.height,'high');
  assert.deepEqual(next.value.rows.map(r=>r.score),[1,.4,.8,.5]);
  assert.equal(calls.filter(([yaw])=>yaw===-16).length,1);
  assert.equal(searchInterval({height:'eye',yaw:0},before,()=>()=>({score:0})).next().value,undefined);
});

test('static geometry reuses rays, but the actor and animated objects can cross the same angle',()=>{
  const shape=new T.BoxGeometry(1,1,1),material=new T.MeshBasicMaterial();
  const subject=new T.Mesh(shape,material),wall=subject.clone(),actor=subject.clone();
  const still={...coverage(),dressing:[{},{}]},moving={...coverage(),dressing:[{},{cue:{at:0,span:12}}]};
  const cast=[actor],items=[subject,wall],camera=stageCamera(T),fixed=new Map(),rig=new T.Group();
  const aim=insertView(shot(),[0,1000,0,1000,1000,1000]);
  rig.add(subject,wall,actor);
  const inspect=plan=>{
    rig.updateMatrixWorld(true);
    return visibility(T,items,0,cast,camera,frameCamera,plan,aim,720,405,fixed)(0,'eye');
  };
  try{
    subject.position.y=1;
    actor.position.set(-3,1,1);
    wall.position.set(3,1,1);
    assert.equal(inspect(still).score,1);
    assert.equal(fixed.size,1);
    actor.position.x=0;
    assert.equal(inspect(still).cause,'Performer A');
    actor.position.x=-3;
    wall.position.x=0;
    assert.equal(inspect(moving).cause,'Object 2');
    wall.position.x=3;
    assert.equal(inspect(moving).score,1);
  }finally{shape.dispose();material.dispose()}
});

test('a cutaway keeps the previous and following camera samples at their original time',()=>{
  const source={...shot('stage',50),move:'in',endLens:190,look:null,pull:Array.from({length:50},(_,i)=>i)};
  const plan=readStage({...coverage(true),shots:[source]},true);
  const mark=[1230,570,-2140,950,1140,330];
  const detail=insertView(source,mark);
  const split=cutToObject(plan.shots,0,detail,10,12);
  const after=readStage({...plan,...split},true);
  assert.deepEqual(shotList(after,true).shots.map(s=>s.firstFrame),[0,10,22]);
  assert.deepEqual(after.shots[1],{...detail,frames:12,section:1});
  assert.deepEqual(plan.shots,[source]);
  const revision=proposal({plan:after,cast:[{},{}]},1,[{control:'view',value:'a'}]);
  assert.ok(!revision.shots[1].target);
  assert.deepEqual(after.shots[1].target,mark);
  assert.throws(()=>proposal({plan,cast:[{},{}]},0,[{control:'view',value:'detail'}]),/object/u);
  for(let frame=0;frame<50;frame++){
    const {shot:current,local}=frameAt(after,frame);
    if(frame<10||frame>=22){
      assert.ok(Math.abs(opticsAt(current,local).mm-opticsAt(source,frame).mm)<1e-9);
      assert.equal(current.pull[local],frame);
    }else assert.equal(current.view,'detail');
  }
  const track=Array.from({length:50},(_,i)=>[0,1,i,0,0,0,1,35,1,0]);
  const baked=cutToObject([{...source,track}],0,detail,10,12);
  assert.deepEqual(baked.shots[2].track,track.slice(22));
  assert.equal(baked.shots[1].track,undefined);
  const reverse=divideShot(structuredClone(detail),14,true);
  assert.equal(reverse.view,'b');
  assert.equal(reverse.target,undefined);
  for(const [local,count] of [[-1,3],[2,12],[3,2],[10,38],[10,41],[1.25,10]])
    assert.ok(cutToObject([source],0,detail,local,count).warning);
  const full=Array.from({length:12},()=>shot('stage',24));
  assert.ok(cutToObject(full,0,detail,3,12).warning);
  assert.ok(cutToObject(full,0,detail,0,24).shots);
  for(const target of [undefined,null,[...mark,0],[...mark.slice(0,5),'x'],[0,0,0,0,1,1],mark.with(0,1.1),mark.with(1,-1)])
    assert.throws(()=>readStage({...plan,shots:[{...detail,target}]},true));
  assert.throws(()=>readStage({...plan,shots:[{...source,target:mark}]},true));
});

test('watch and skip keep the whole opening and the two reaction ranges after multiple inserts',()=>{
  const base=coverage(true),original=firstPlay(base);
  let plan=base;
  for(const i of [2,1,0,2]){
    const view=insertView(plan.shots[i],[300,530,-1600,450,1060,450]);
    const cuts=cutToObject(plan.shots,i,view,3,6);
    plan=readStage({...plan,...cuts},true);
  }
  assert.equal(playSections(plan).length,3);
  const play=firstPlay(plan);
  assert.equal(play.at,original.at);
  for(const side of ['left','right'])assert.deepEqual(clockFor(play[side],stageTime(plan)),
    clockFor(original[side],stageTime(base)));
  for(const section of [0,13,'one',null]){
    const opening={...base.shots[0],section};
    assert.throws(()=>readStage({...plan,shots:[opening]},true));
  }
});

test('a draft can keep a cutaway inside a cutaway without shortening its ending',()=>{
  const split=(plan,index,start,length)=>({...plan,...cutToObject(plan.shots,index,
    insertView(plan.shots[index],[300,530,-1600,450,1060,450]),start,length)});
  const one=split(coverage(true),0,12,24);
  const values={'left-shot':'1','right-shot':'1'};
  const before=choiceTiming(one,stageTime(one),values);
  const two=split(one,1,6,12);
  const kept=choiceTiming(two,stageTime(two),values,before.timing);
  assert.deepEqual(kept.selected,{'left-shot':'1-3','right-shot':'1-3'});
  assert.deepEqual(kept.timing.options.filter(o=>o.start===12&&o.end===36),[{first:1,last:3,start:12,end:36}]);
  const lost=split(coverage(true),0,9,18);
  assert.equal(choiceTiming(lost,stageTime(lost),values,before.timing).selected['left-shot'],'missing');
  assert.equal(choiceTiming(one,stageTime(one),kept.selected,kept.timing).selected['left-shot'],'1');
});

test('both landscape and portrait fit every original prop at the extremes of the floor plan',()=>{
  const camera=stageCamera(T),rig=dressingRig(T);
  try{
    const objects=new Map(['meal','grove','hall','study','deck','freight'].flatMap(stageLayout).map(o=>[o.kind,o]));
    assert.equal(objects.size,20);
    rig.arrange([...objects.keys()].map(kind=>prop(kind,600,-600,'teal',-34,250,400)));
    for(const item of rig.group.children){
      const box=new T.Box3().setFromObject(item,true);
      const target=readTarget([...box.getCenter(new T.Vector3()).toArray(),...box.getSize(new T.Vector3()).toArray()].map(n=>Math.round(1000*n)));
      for(const [w,h] of [[720,1280],[1280,720]])for(const height of ['high','eye','low']){
        const s={...insertView(shot(),target,{height,yaw:32}),move:'right'};
        for(const frame of [0,24,47]){
          frameCamera(T,camera,[],{...coverage(),shots:[s]},frame,w,h);
          camera.updateMatrixWorld();
          for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
            const p=new T.Vector3(x,y,z).project(camera);
            assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<1,item.name);
          }
        }
      }
    }
  }finally{rig.close();}
});

test('pick a prop, direct the actor and remove the prop without losing the glance at phone width',
  {skip:!chrome,timeout:55000},async t=>{
  const {base,launch,cookie}=await stageHost(t);
  const page=await (await launch()).newPage({viewport:{width:320,height:760},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  await page.goto(base+'/film-stage');
  const root=page.locator('[data-film-stage]:not([inert])');
  const at=k=>root.locator('[data-fs-'+k+']'),get=k=>root.locator('[data-dress-'+k+']');
  const snap=()=>at('view').evaluate(c=>c.toDataURL());
  await at('tab=set').tap();await at('plan=set').selectOption('studio');
  await at('dressing').locator('summary').first().tap();
  await get('new').selectOption('clock');await get('add').tap();
  await at('time').fill('25');
  const before=await snap();
  await get('eye').locator('summary').tap();
  await get('span').selectOption('48');await get('look').tap();
  assert.notEqual(await snap(),before);
  assert.match(await get('glance').innerText(),/Frame 25 · 48 frames/u);
  const ring=(x,z)=>get('map').evaluate((el,[x,z])=>{
    const g=el.getContext('2d');
    return [...g.getImageData(x,z,1,1).data].slice(0,3);
  },[x,z]);
  assert.deepEqual(await ring(332+47+28,332-30),[211,198,255]);
  await get('zoom').tap();
  assert.deepEqual(await ring(332+56,282),[211,198,255]);
  await get('who').evaluate(e=>e.scrollIntoView({block:'center'}));
  await page.waitForFunction(()=>{
    const dock=document.querySelector('.gb-coach').getBoundingClientRect();
    const box=document.querySelector('[data-dress-eye]').getBoundingClientRect();
    return dock.bottom<=box.top||dock.top>=box.bottom||dock.left>=box.right||dock.right<=box.left;
  });
  assert.equal(await page.evaluate(()=>document.body.scrollWidth),320);
  await get('remove').tap();
  const held=await snap();
  await at('time').fill('9');await get('go').tap();
  assert.equal(await at('time').inputValue(),'25');
  assert.ok(await sameStagePicture(at('view'),held));
  await get('clear').tap();assert.notEqual(await snap(),held);
  await at('undo').tap();assert.ok(await sameStagePicture(at('view'),held));
  await at('save').tap();await page.waitForURL('**/actors/*/stage/*');await root.waitFor();
  const {plan}=JSON.parse(await root.getAttribute('data-film-stage'));
  assert.equal(plan.dressing,undefined);assert.equal(plan.a.glance.at,24);
  await at('time').fill('25');assert.ok(await sameStagePicture(at('view'),held));
  assert.deepEqual(errors,[]);
});

test('at phone width preview and cancel, then cut away for twelve frames and reopen on the same mark',
  {skip:!chrome,timeout:55000},async t=>{
  const {base,launch,cookie}=await stageHost(t);
  const page=await (await launch()).newPage({viewport:{width:320,height:760},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8500);
  const errors=[],writes=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',req=>{if(req.method()==='POST')writes.push(req.url());});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  await page.goto(base+'/film-stage');
  const root=page.locator('[data-film-stage]:not([inert])'),at=k=>root.locator('[data-fs-'+k+']');
  const desk=at('dressing'),get=k=>desk.locator('[data-dress-'+k+']');
  const panel=at('insert'),field=k=>panel.locator('[data-in-'+k+']');
  const canvas=at('view'),snap=()=>canvas.evaluate(c=>c.toDataURL());
  await at('tab=set').tap();await at('plan=set').selectOption('studio');
  await desk.locator('summary').first().tap();
  await get('layout').selectOption('meal');await get('place').tap();
  await get('choice').selectOption('16');
  await at('time').fill('25');
  const follow=await snap();
  const choice=page.locator('dialog.fs-choice'),fieldFor=name=>choice.locator('[name="'+name+'"]');
  await at('choice').tap();
  await choice.locator('summary').tap();
  await fieldFor('frame').fill('36');
  await fieldFor('left-shot').selectOption('1');
  await fieldFor('right-shot').selectOption('2');
  await choice.locator('[data-return]').tap();await choice.waitFor({state:'hidden'});
  await at('time').fill('13');
  const before=await snap();
  const open=async()=>{await at('frame-object').tap();await panel.waitFor();};
  await open();
  assert.equal(await field('time').inputValue(),'12');
  assert.match(await field('read').innerText(),/13–24 · Back at 25/);
  assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await field('object').selectOption('10');
  assert.equal(await field('frame').inputValue(),'13');
  assert.equal(await field('frame').getAttribute('max'),'24');
  // The table looks clear at frame 1. A moving arm crosses it later.
  await field('time').selectOption('all');
  await field('yaw').fill('26');
  await field('frame').fill('1');
  const opening=await field('view').evaluate(c=>c.toDataURL());
  await field('scan').tap();
  await field('meter').waitFor();
  assert.match(await field('step').innerText(),/Clear at sampled/u);
  await field('worst').tap();
  assert.match(await field('step').innerText(),/Performer A/u);
  assert.ok(Number(await field('frame').inputValue())>1);
  const blocked=await field('view').evaluate(c=>c.toDataURL());
  assert.notEqual(blocked,opening);
  const obstruction=await field('frame').inputValue();
  await field('compare').tap();
  await field('summary').filter({hasText:'Suggested angle'}).waitFor();
  assert.match(await field('summary').innerText(),/No obstruction detected in 36/u);
  assert.equal(await field('yaw').inputValue(),'32');
  assert.equal(await field('frame').inputValue(),obstruction);
  const suggested=await field('view').evaluate(c=>c.toDataURL());
  assert.notEqual(suggested,blocked);
  await field('compare').tap();
  assert.equal(await field('yaw').inputValue(),'26');
  assert.ok(await sameStagePicture(field('view'),blocked));
  await page.setViewportSize({width:1270,height:808});
  await field('compare').tap();
  assert.ok(await sameStagePicture(field('view'),suggested));
  await page.setViewportSize({width:320,height:760});
  assert.equal(await at('time').inputValue(),'13');
  assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await field('time').selectOption('12');
  await field('frame').fill('13');
  await field('yaw').fill('0');
  assert.ok(await field('meter').isHidden());
  await field('find').tap();
  assert.match(await field('result').innerText(),/clearer angle/u);
  assert.notEqual(await field('yaw').inputValue(),'0');
  await field('scan').tap();
  await field('meter').waitFor();
  assert.match(await field('summary').innerText(),/No obstruction detected in 12/u);
  await field('frame').fill('24');
  await field('cancel').tap();
  await panel.waitFor({state:'hidden'});await canvas.waitFor({state:'visible'});
  assert.ok(await sameStagePicture(canvas,before));
  await open();
  await field('height').selectOption('eye');
  await field('yaw').press('ArrowLeft');
  await field('apply').tap();
  await at('shot=view').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-fs-shot=view]').value==='detail');
  const framed=await snap();
  assert.notEqual(framed,before);
  assert.equal(await at('time').inputValue(),'13');
  await at('time').fill('25');assert.ok(await sameStagePicture(canvas,follow));
  await at('time').fill('13');
  await at('undo').tap();assert.ok(await sameStagePicture(canvas,before));
  await at('redo').tap();assert.ok(await sameStagePicture(canvas,framed));
  await at('shot=view').selectOption('a');
  await at('undo').tap();assert.ok(await sameStagePicture(canvas,framed));
  await at('choice').tap();
  assert.equal(await fieldFor('frame').inputValue(),'36');
  assert.equal(await fieldFor('left-shot').inputValue(),'3');
  assert.equal(await fieldFor('right-shot').inputValue(),'4');
  assert.ok((await fieldFor('left-shot').textContent()).includes('Shots 1–3 · with cutaway'));
  await choice.locator('[data-return]').tap();await choice.waitFor({state:'hidden'});
  assert.deepEqual(writes,[]);
  const confirmation=page.waitForEvent('dialog').then(async dialog=>{
    assert.match(dialog.message(),/Save only the film/u);await dialog.accept();
  });
  await at('save').tap();await confirmation;await page.waitForURL('**/actors/*/stage/*');await root.waitFor();
  const {plan}=JSON.parse(await root.getAttribute('data-film-stage'));
  assert.equal(plan.shots[1].view,'detail');assert.equal(plan.shots[1].yaw,-1);
  assert.equal(plan.shots[1].frames,12);
  await at('time').fill('13');assert.ok(await sameStagePicture(canvas,framed));
  assert.deepEqual(errors,[]);
});
