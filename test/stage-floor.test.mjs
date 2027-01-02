import {test} from 'node:test';
import * as T from 'three';
import {performer,stageCamera,frameCamera,rejoinPlayer} from '../src/figure/stage-blocking.mjs';
import {insertView} from '../src/figure/stage-insert.mjs';
import assert from 'node:assert/strict';
import {stageHost,chrome} from './fixtures/stage-host.mjs';
import {coverage,shot,readStage} from '../src/figure/stage.mjs';
import {prop,stageLayout,layouts} from '../src/figure/stage-dressing.mjs';
import {footprint,withChoices} from '../src/figure/stage-floor.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {firstPlay,startWalk,walkStep,confirmMark,readPlay} from '../src/figure/inside-rules.mjs';

const mark=(kind,x,z,role,yaw=0)=>({...prop(kind,x,z,'oak',yaw),role});
const play=(items,pair=false)=>readStage({...coverage(pair),dressing:items},pair);

test('a named action stays on its side and every destination can be reached by either actor',async()=>{
  const {placeActions}=await import('../src/figure/choice-layout.mjs');
  const original=[prop('window',180,-110,'ash',-14)];
  const assign=(items,left='door',right='window')=>placeActions(items,true,165,{left,right});
  const {items,notes}=assign(original);
  assert.deepEqual(items.map(o=>[o.kind,o.role]),[['window','right'],['door','left']]);
  assert.equal(original[0].role,undefined);
  assert.equal(items[0].paint,'ash');
  assert.equal(items[1].response,'detail');
  assert.equal(notes.length,2);
  assert.deepEqual(assign(items),{items,notes:[]});
  const changed=assign(items,'clock','window');
  assert.equal(changed.items[1].role,'block');
  assert.equal(changed.items[1].response,undefined);
  assert.deepEqual(changed.items.map(o=>o.role),['right','block','left']);
  assert.throws(()=>assign(items,'roof'),/Choose/u);
  assert.throws(()=>assign([mark('chair',83,0,'block')]),/actor B/u);
  assert.throws(()=>assign(Array.from({length:20},()=>prop('plant'))),/full/u);
  const pair=assign([],'door','door').items;
  assert.deepEqual(pair.map(o=>o.role),['left','right']);
  assert.ok(pair[0].x<0&&pair[1].x>0);
});

test('a reaction keeps the manual position and moves a following camera without shifting a fixed cut',()=>{
  const plan=play([mark('clock',160,-110,'right')]);
  const landing={slot:'a',x:1.54,z:-.36,yaw:2.98};
  const actor=performer(T,new T.Scene(),{...defaultFigure,motion:'walk'});
  const camera=stageCamera(T);
  plan.a.finish='enter';
  try{
    const put=()=>{
      actor.place(plan,2,false,1);
      return frameCamera(T,camera,[actor],plan,2,1280,720);
    };
    for(const [s,follow] of [[shot('a'),true],[shot('stage'),true],
      [insertView(shot(),[1600,1070,-1100,660,2140,498]),false],
      [{...shot('a'),track:Array(48).fill([0,1,4,0,0,0,1,34,4,0])},false]]){
      plan.shots=[{...s,pull:Array(48).fill(0)}];
      const focus=put(),before=camera.position.clone();
      const rig=actor.animation.rig;
      const base=actor.monitor.localToWorld(new T.Vector3(0,0,rig.base.position.z+rig.frame.position.z));
      const result=rejoinPlayer(T,landing,camera,[actor],plan,2,focus);
      assert.deepEqual(actor.monitor.position.toArray(),[landing.x,0,landing.z]);
      assert.equal(actor.monitor.rotation.y,landing.yaw);
      assert.ok(Math.abs(rig.base.position.z+rig.frame.position.z)<1e-8);
      assert.ok(actor.face.distanceTo(rig.head.getWorldPosition(new T.Vector3()))<1e-6);
      const moved=before.clone();
      if(follow)moved.add(actor.monitor.position).sub(base);
      assert.ok(camera.position.distanceTo(moved)<1e-6);
      assert.ok(result.distance>0);
      put();
      assert.ok(camera.position.distanceTo(before)<1e-6);
      assert.equal(actor.monitor.position.z,0);
    }
  }finally{actor.dispose();}
});

test('an imported performer keeps its forward calibration while facing the destination',()=>{
  const root=new T.Group();
  root.scale.setScalar(.65);
  const subject={monitor:root,face:new T.Vector3(0,1.6,0)};
  const plan=coverage(false);
  plan.a.avatar={yaw:-90};
  rejoinPlayer(T,{slot:'a',x:.73,z:.18,yaw:Math.PI/2},stageCamera(T),[subject],plan,0,{});
  assert.equal(root.rotation.y,0);
  assert.ok(subject.face.distanceTo(new T.Vector3(.73,1.6,.18))<1e-6);
});

test('a free walk stops and slides, assisted walks can turn corners from either side',()=>{
  const plan=play([mark('crate',-115,0,'block'),mark('clock',-208,-163,'left',29),
    mark('console',185,-151,'right',-22)]);
  const settings=readPlay(firstPlay(plan),plan,false);
  assert.equal(settings.left.label,'Read the clock');
  assert.equal(settings.right.label,'Use the console');
  const walk=startWalk(settings,[defaultFigure],plan),boxes=plan.dressing.map(footprint);
  const step=(x=0,z=0)=>{
    walkStep(walk,x,z,.06);
    for(const box of boxes)assert.ok(box.distance(walk.x,walk.z)>.25);
  };
  for(let i=0;i<45;i++)step(-1);
  assert.ok(walk.x>-.4&&walk.x<-.22);
  for(let i=0;i<6;i++)step(-1,-1);
  assert.ok(walk.z<-.25);
  for(const side of ['left','right','left']){
    walk.aim=side;
    for(let i=0;walk.aim&&i<120;i++)step();
    assert.equal(walk.aim,null);
    assert.equal(walk.side,side);
    const {to,face}=walk.floor.routes[side];
    assert.ok(Math.hypot(walk.x-to[0],walk.z-to[1])<.035);
    for(let i=0;i<12;i++)step();
    assert.ok(Math.cos(walk.yaw-Math.atan2(face[0]-walk.x,face[1]-walk.z))>.99);
  }
  assert.equal(confirmMark(walk,settings),true);
  assert.equal(walk.chosen,'left');
});

test('a blocked set, duplicate destination or arbitrary role cannot silently become a game',()=>{
  assert.throws(()=>play([mark('crate',0,0,'block')]),/space around actor/u);
  assert.throws(()=>play([mark('lamp',550,400,'right')]),/right choice/u);
  assert.throws(()=>play([mark('lamp',110,40,'right'),mark('lamp',180,95,'right')]));
  assert.throws(()=>play([mark('crate',-120,0,'prototype')]));
  const wall=mark('wall',-86,0,'block',90);
  wall.scale=215;
  assert.throws(()=>play([wall]),/path/u);
  const plain=play([prop('chair')]);
  const route=startWalk(firstPlay(plain),[defaultFigure],plain);
  assert.equal(route.floor,null);
  assert.deepEqual(route.marks,[[-2.42,1.09],[2.42,1.09]]);
});

test('every arrangement can suggest a pair of reachable actions without mutating the original layout',()=>{
  for(const key of Object.keys(layouts)){
    const source=stageLayout(key);
    for(const pair of [false,true]){
      const next=withChoices(source,pair,165);
      const plan=play(next,pair);
      assert.ok(!source.some(item=>item.role));
      assert.ok(firstPlay(plan).right.label!==firstPlay(plan).left.label);
      assert.equal(next.filter(p=>p.role).length,2);
    }
  }
  assert.equal(withChoices([prop('clock')],false,0),undefined);
});

test('a phone director can start two playable actions from scenery, watch or skip and reopen the game',
  {skip:!chrome,timeout:75000},async t=>{
  const {base,launch,cookie}=await stageHost(t);
  const browser=await launch();
  const page=await browser.newPage({viewport:{width:360,height:790},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(14000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  await page.goto(base+'/film-stage');
  const root=page.locator('[data-film-stage]:not([inert])'),at=k=>root.locator('[data-fs-'+k+']');
  const desk=at('dressing'),get=k=>desk.locator('[data-dress-'+k+']');
  await at('tab=set').tap();await at('plan=set').selectOption('studio');
  await desk.locator('summary').first().tap();
  await get('layout').selectOption('hall');await get('place').tap();
  await get('suggest').tap();
  assert.match(await get('path').innerText(),/Left · Panelled door . Right · Open arch/u);
  assert.equal(await get('role').inputValue(),'left');
  await at('time').fill('15');
  await get('response').selectOption('film');
  await get('duration').selectOption('12');
  assert.match(await get('when').innerText(),/Frames 15–26/);
  await at('time').fill('28');await get('here').tap();
  assert.match(await get('when').innerText(),/Frames 28–39/);
  await get('replay').tap();
  await page.waitForFunction(()=>document.querySelector('[data-fs-time]').value==='39');
  await get('response').selectOption('detail');
  assert.ok(await get('timing').isHidden());
  assert.match(await get('cue').innerText(),/handle dips twice/);
  await get('copy').tap();
  assert.equal(await get('response').inputValue(),'none');
  assert.equal(await get('role').inputValue(),'scenery');
  await at('undo').tap();
  const byName=async word=>{
    const choices=await get('choice').locator('option').allTextContents();
    await get('choice').selectOption(String(choices.findIndex(line=>line.includes(word))));
  };
  await byName('Panelled door');
  assert.equal(await get('response').inputValue(),'detail');
  await get('role').selectOption('right');
  assert.ok(await get('blocked').isVisible());
  assert.equal(await get('role').inputValue(),'left');
  await get('role').selectOption('scenery');
  assert.equal(await get('response').inputValue(),'none');
  assert.match(await get('path').innerText(),/Left · Open floor/u);
  await at('undo').tap();
  assert.match(await get('path').innerText(),/Left · Panelled door/u);
  const dialog=page.locator('dialog.fs-choice'),ip=k=>dialog.locator('[data-ip-'+k+']');
  const mode=n=>page.locator('dialog.fs-choice[data-ip-mode="'+n+'"]').waitFor();
  await at('play-floor').tap();await mode('ready');
  await dialog.locator('summary').tap();
  assert.equal(await dialog.locator('[name=left-label]').inputValue(),'Try the door');
  assert.equal(await dialog.locator('[name=right-label]').inputValue(),'Examine the arch');
  for(const side of ['left','right']){
    await ip(side==='left'?'play':'skip').tap();await mode('move');
    await ip(side).tap();
    await page.waitForFunction(()=>!document.querySelector('dialog.fs-choice [data-ip-choose]').disabled);
    await ip('choose').tap();await mode('done');
    assert.match(await ip('outcome').innerText(),side==='left'?/knocks/u:/footsteps/u);
    if(side==='left')await ip('restart').tap();
  }
  await dialog.locator('[data-save-choice]').tap();
  const editor=page.locator('[data-ip-editor][data-ip-mode=ready]');
  await editor.waitFor();
  await page.reload();await editor.waitFor();
  await editor.locator('[data-ip-skip]').tap();
  await page.locator('[data-ip-editor][data-ip-mode=move] [data-ip-right]').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-ip-editor] [data-ip-choose]').disabled);
  assert.deepEqual(errors,[]);
});

test('each performer can still reach the conversation and both marks on the set',()=>{
  const plan=play(stageLayout('hall').map(item=>item.kind==='door'?{...item,role:'left'}:
    item.kind==='arch'?{...item,role:'right'}:item),true);
  for(const slot of ['a','b']){
    const settings=readPlay({...firstPlay(plan),slot,talk:{name:'Q',greeting:'Go?',choice:'Yes.',fallback:'No.',return:'Back.',gate:'none'}},plan,true);
    const walker=startWalk(settings,[defaultFigure,defaultFigure],plan);
    for(const target of ['right','left','talk']){
      walker.aim=target;
      for(let i=0;walker.aim&&i<150;i++){
        walkStep(walker,0,0,.07);
        assert.ok(Math.hypot(walker.x-walker.partner,walker.z)>.76);
      }
      assert.equal(walker.aim,null);
      if(target==='talk')assert.ok(walker.chat.visit.conversing);
      else assert.equal(walker.side,target);
    }
  }
});
