import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {layouts,props,stageLayout,prop,readDressing,maxDressing} from '../src/figure/stage-dressing.mjs';
import {readStage,shotList,coverage} from '../src/figure/stage.mjs';
import {setCues,stageDirection,movementIdea} from '../src/figure/set-direction.mjs';
import {stageSetup} from '../src/figure/pitch.mjs';
import {worldGlb} from '../src/figure/film-world.mjs';
import {stageHost,chrome,sameStagePicture} from './fixtures/stage-host.mjs';

test('a pitch and both proposals start with the same original room and recognized directions only',()=>{
  for(const [key,name] of Object.entries(layouts)){
    const {plan}=stageSetup('A solo scene in the '+name+'.');
    assert.equal(plan.set,'studio');
    assert.deepEqual(plan.dressing,stageLayout(key));
  }
  for(const [kind,label] of Object.entries(props)){
    const {items}=stageDirection(setCues('Add a '+label+' on the left.'));
    assert.equal(items.length,1,label);
    assert.equal(items[0].kind,kind);
    assert.ok(items[0].x<0);
  }
  const brief='Will they spot the missing chair before sitting down? Personal words.';
  const cues=setCues(brief),base=stageSetup(brief).plan;
  assert.equal(base.dressing.filter(p=>p.kind==='chair').length,3);
  assert.doesNotMatch(JSON.stringify({cues,base}),/Personal|sitting/u);
  for(const line of ['A low angle.','Show a missing chair at night.','Remove one chair.',
    'See the missing chair.\nPoint to the missing chair.\nRemove one chair.',
    'Find the missing chair.\nPause on the missing chair.'])
    assert.deepEqual(stageSetup(line,cues).plan.dressing,base.dressing);
  const look=stageSetup('Glance at the missing chair.',cues);
  const open=stageSetup('Try negative space at the table.',cues);
  assert.equal(look.a.motion,'still');assert.equal(look.a.face,'scan');
  assert.equal(open.plan.shots[0].height,'high');
  assert.deepEqual(look.plan.a.glance,{at:18,span:24,point:[1240,546,-1580]});
  assert.equal(open.plan.a.glance,undefined);
  assert.deepEqual(stageSetup('A character glances at it.',cues).plan.a.glance,look.plan.a.glance);
  assert.deepEqual(stageSetup('Dining room. Look at the tall clock.').plan.a.glance.point,[2330,1070,-1630]);
  assert.ok(stageSetup('Dining room. Look at the chair on the left.').plan.a.glance.point[0]<0);
  assert.equal(stageSetup("Don't look at the lamp. Dining room.").plan.a.glance,undefined);
  assert.equal(stageSetup('Look at the console.',cues).plan.a.glance,undefined);
  assert.equal(stageSetup('Dining room. Remove two chairs. A character glances at it.').plan.a.glance,undefined);
  assert.deepEqual(stageSetup('A freight bay.',cues).plan.dressing,stageLayout('freight'));
  assert.equal(stageSetup('Dining room on a rooftop.').plan.set,'terrace');
  assert.equal(stageSetup("Don't add a lamp. Avoid a dining room. No chairs.").plan.dressing,undefined);
  assert.deepEqual(stageDirection(setCues('Missing chair.'),[prop('chair'),prop('lamp')]).items,[prop('lamp')]);
  assert.match(stageDirection(setCues('A freight bay and a dining room.')).warning,/one arrangement/u);
  assert.match(stageDirection(setCues('Add a sofa. '.repeat(21))).warning,/shorter/u);
  assert.match(stageDirection(setCues('Dining room. Add four clocks.')).warning,/exceed/u);
  const {items}=stageDirection(setCues('Add two ivory chairs on the left. Put a blue clock on the right. Remove one ivory chair.'));
  assert.deepEqual(items.map(o=>[o.kind,o.paint,Math.sign(o.x)]),[['chair','ivory',-1],['clock','ash',1]]);
});

test('direct a signal room from a pitch, assign the same objects by hand and preserve authored cues',async()=>{
  const {placeActions}=await import('../src/figure/choice-layout.mjs');
  const {responses}=await import('../src/figure/stage-dressing.mjs');
  const pitch='A playable film in a signal room. Choose between a barred door and a tall window.';
  const {plan}=stageSetup(pitch);
  const expected=[['barrier','left','detail'],['window','right','detail']];
  const assigned=items=>items.filter(o=>o.role&&o.role!=='block').map(o=>[o.kind,o.role,o.response]);
  assert.deepEqual(assigned(plan.dressing),expected);
  assert.equal(movementIdea(pitch),undefined);
  assert.deepEqual(movementIdea('Lift the barred door at frame 8.').targets,['barrier']);
  assert.deepEqual(movementIdea('Signal with the window on the right choice.').targets,['window']);
  const room=stageLayout('signal'),pair={left:'barrier',right:'window'};
  const {items}=placeActions(room,true,165,pair);
  assert.equal(items.length,room.length);
  assert.deepEqual(assigned(items),expected);
  Object.assign(room[2],{cue:{at:12,span:24},response:'film'});
  const prior=placeActions(room,false,0,pair);
  assert.deepEqual(prior.items[2],{...room[2],role:'right'});
  assert.equal(responses.barrier.samples.at(-1),.99);
  const light=responses.window.samples.map(n=>n<.5?'x':'-').join('');
  const pulses=light.match(/x+/gu);
  assert.equal(pulses.length,3);
  assert.ok(pulses[2].length>pulses[0].length&&pulses[2].length>pulses[1].length);
});

test('stage objects have a strict public shape and named editable meshes in every arrangement',async()=>{
  const kinds=new Set();
  for(const key of Object.keys(layouts)){
    const dressing=stageLayout(key);
    dressing.forEach(item=>kinds.add(item.kind));
    const plan=readStage({...coverage(),set:'studio',dressing},false);
    assert.deepEqual(plan.dressing,dressing);
    assert.deepEqual(shotList(plan,false).dressing,dressing);
    const buffer=Buffer.from(await worldGlb(plan));
    const gltf=JSON.parse(buffer.subarray(20,20+buffer.readUInt32LE(12)));
    const objects=gltf.nodes.filter(n=>/^Prop_\d+_/u.test(n.name));
    assert.equal(objects.length,dressing.length);
    assert.ok(objects.every(n=>n.children.length));
    for(const accessor of gltf.accessors){
      for(const bounds of [accessor.min,accessor.max])if(bounds)assert.ok(bounds.every(Number.isFinite));
    }
  }
  assert.deepEqual(kinds,new Set(Object.keys(props)));
  assert.ok(!Object.hasOwn(readStage(coverage(),false),'dressing'));
  const item=prop('lamp');
  for(const bad of [null,[],[null],Array(maxDressing+1).fill(item),new Array(1),...[
    {kind:'other'},{paint:['oak']},{name:'private'},{scale:0},{scale:251},{x:1.1},{z:401},{y:-1},{yaw:181}
  ].map(v=>[{...item,...v}])]){
    assert.throws(()=>readStage({...coverage(),dressing:bad},false));
  }
  assert.equal(readDressing(Array(maxDressing).fill(item)).length,maxDressing);
});

test('crew suggestions only offer known moves, ask which object and preserve the other props',async()=>{
  const {movementIdea,motionDraft,motionParts}=await import('../src/figure/set-direction.mjs');
  for(const text of ['Never turn the clock.','Do not turn the handle on the door.','Remove the bench.','Look through the open arch at the clock.','Run private.js']){
    assert.equal(movementIdea(text),undefined,text);
  }
  const response=movementIdea('Turn the door handle 10 degrees on each knock, even when skipped.');
  assert.equal(response.event,'control');
  assert.deepEqual(response.targets,['door']);
  assert.equal(movementIdea('Film Director — Frame 36, panelled door, brass handle dips twice.').at,35);
  assert.equal(movementIdea('After frame 36, brass handle dips twice when door is tried.').event,'detail');
  assert.equal(movementIdea('After frame 36, let the minute hand turn.').at,36);
  assert.equal(movementIdea('Hold the lampshade movement across the cut.').targets[0],'lamp');
  const idea=movementIdea('On frame 13, turn the clock back for 12 frames.');
  assert.deepEqual(idea,{event:'film',targets:['clock'],at:12,span:12});
  const props=[prop('clock',-80),prop('clock',120)];
  const found=motionParts(idea,props);
  assert.equal(found.length,2);
  const tryIt=(at,event=idea.event)=>motionDraft(props,found[1],event,at,idea.span,48);
  const draft=tryIt(idea.at);
  assert.deepEqual(draft.items[1].cue,{at:12,span:12});
  assert.equal(props[1].cue,undefined);
  assert.equal(draft.items[0],props[0]);
  assert.ok(tryIt(48).warning);
  assert.ok(tryIt(0,'detail').warning);
  assert.equal(movementIdea('Let the bench lift after the right choice.').event,'right');
  const add=motionDraft(props,motionParts(response,props)[0],'control',0,24,48);
  assert.equal(add.items[2].response,'control');
  assert.deepEqual(readDressing(add.items),add.items);
});

test('a timed prop follows the frame across scrubbing, shortened edits and interactive control',async()=>{
  const T=await import('three');
  const {dressingRig}=await import('../src/figure/stage-furniture.mjs');
  const item={...prop('clock'),response:'film',cue:{at:18,span:12}};
  const stage=readStage({...coverage(false),dressing:[item]},false);
  assert.deepEqual(stage.dressing,[item]);
  for(const bad of [null,{at:1,span:1},{at:1,span:'12'},{at:0,span:12,text:'x'},
    {at:1.5,span:24},{at:576,span:24},{at:-1,span:24}]){
    assert.throws(()=>readDressing([{...item,cue:bad}]));
  }
  assert.throws(()=>readDressing([{...item,response:'control'}]));
  assert.throws(()=>readDressing([{...prop('clock'),response:'film'}]));
  assert.throws(()=>readDressing([{...item,kind:'rug'}]));
  const rig=dressingRig(T);
  try{
    rig.arrange(stage.dressing);
    const hand=rig.group.getObjectByName('Cue_01');
    const read=(frame,walk)=>{rig.respond(walk,frame);return hand.rotation.z;};
    assert.equal(read(18),0);
    const angle=read(24);
    assert.ok(angle>0&&angle<1.5);
    assert.equal(read(29),1.5707963);
    assert.equal(read(50),read(29));
    assert.equal(read(0),0);
    assert.equal(read(24,{time:70,chosen:'right',phase:1}),angle);
  }finally{rig.close();}
});

test('responses travel with the editable parts, reset exactly and frame a trigger only at its own destination',async()=>{
  const T=await import('three');
  const {responses,motionName,responseCamera}=await import('../src/figure/stage-dressing.mjs');
  const {dressingRig}=await import('../src/figure/stage-furniture.mjs');
  const rows=Object.keys(responses).map(kind=>({...prop(kind),response:'either'}));
  rows.push({...prop('clock',216,-120,'ivory',-24,75),response:'detail',role:'right'},
    {...prop('clock',-186,-110,'ivory'),response:'control'});
  const saved=readDressing(rows),still=prop('clock');
  assert.deepEqual(saved,rows);
  assert.deepEqual(readDressing([still]),[still]);
  for(const broken of [{...still,response:'none'},{...still,response:'detail'},
    {...still,response:'detail',role:'block'},{...still,response:'constructor'},{...still,response:['left']},
    {...prop('rug'),response:'left'},{...still,response:'control',extra:'private'}])
    assert.throws(()=>readDressing([broken]));
  const rig=dressingRig(T);
  try{
    rig.arrange(rows);
    const marks=rows.map((_,i)=>rig.group.getObjectByName(motionName(i)));
    assert.ok(marks.every(node=>node.children.length));
    const pose=node=>{node.updateMatrix();return node.matrix.toArray();};
    const atRest=marks.map(pose);
    rig.respond({time:1.5,chosen:null,phase:.5});
    assert.deepEqual(marks.slice(0,-1).map(pose),atRest.slice(0,-1));
    assert.equal(marks.at(-1).rotation.z,1.5707963);
    rig.respond({time:2,chosen:'left',phase:.5});
    assert.equal(marks.at(-2).rotation.z,0);
    assert.equal(marks.at(-1).rotation.z,1.5707963);
    rig.respond({time:2,chosen:'right',phase:.5});
    for(const [i,node] of marks.entries()){
      assert.notDeepEqual(pose(node),atRest[i],rows[i].kind);
      for(const aspect of [16/9,9/16,1]){
        const {position,center,near,arm}=responseCamera(rows[i],aspect);
        assert.ok([...position,...center].every(Number.isFinite)&&arm>near&&near>0);
      }
    }
    const {playbackState}=await import('../src/figure/stage-blocking.mjs');
    const outcome={time:3,chosen:'right',phase:1};
    const active={reaction:outcome};
    assert.equal(playbackState(active).control,active);
    rig.respond(playbackState(active).reaction);
    const held=marks.map(pose);
    assert.notDeepEqual(held,atRest);
    const ending=playbackState({outcome});
    assert.equal(ending.control,null);
    assert.equal(ending.arrival,null);
    rig.respond(ending.reaction);
    assert.deepEqual(marks.map(pose),held);
    outcome.floor={routes:{right:{face:[1,0]}}};
    assert.equal(playbackState({outcome}).arrival,outcome);
    rig.respond(playbackState().reaction);
    assert.deepEqual(marks.map(pose),atRest);
    const packed=Buffer.from(await worldGlb({set:'studio',dressing:saved}));
    const document=JSON.parse(packed.subarray(20,20+packed.readUInt32LE(12)));
    assert.equal(document.nodes.filter(n=>n.name?.startsWith('Cue_')).length,rows.length);
  }finally{rig.close();}
});

test('a phone director can place, drag, copy, undo, save and reopen a furnished stage',
  {skip:!chrome,timeout:50000},async t=>{
  const {s,p,base,launch,cookie}=await stageHost(t);
  const page=await (await launch()).newPage({viewport:{width:320,height:760},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  await page.goto(base+'/film-stage');
  const fs=page.locator('[data-film-stage]:not([inert])'),at=k=>fs.locator('[data-fs-'+k+']');
  const desk=at('dressing'),get=k=>desk.locator('[data-dress-'+k+']');
  const view=at('view'),snap=()=>view.evaluate(c=>c.toDataURL());
  await at('tab=set').tap();await at('plan=set').selectOption('studio');
  const empty=await snap();
  await desk.locator('summary').first().tap();
  await get('text').locator('summary').tap();
  await get('note').fill('<img onerror="bad"> Some unfurnished place.');
  assert.equal(await get('apply').isDisabled(),true);
  await get('note').fill('Dining room. Remove one chair. Add a red lamp on the right.');
  assert.match(await get('reading').innerText(),/Dining room.+Remove Chair × 1.+Vermilion Standing lamp.+17 of 20/u);
  assert.equal(await snap(),empty);
  await get('apply').tap();
  assert.equal(await get('apply').isDisabled(),true);
  assert.equal(await get('paint').inputValue(),'red');
  assert.ok(Number(await get('value=x').inputValue())>0);
  await get('note').fill('Add four stools.');
  assert.equal(await get('apply').isDisabled(),true);
  await at('undo').tap();assert.equal(await snap(),empty);
  assert.equal(await get('apply').isDisabled(),false);
  await get('note').fill('');
  await get('text').locator('summary').tap();
  await get('layout').selectOption('meal');await get('place').tap();
  assert.equal(await get('choice').locator('option').count(),17);
  const furnished=await snap();
  assert.notEqual(furnished,empty);
  await get('new').selectOption('lamp');await get('add').tap();
  await get('paint').selectOption('teal');
  const map=get('map');
  await map.evaluate(el=>el.scrollIntoView({block:'center'}));
  const b=await map.boundingBox();
  const move=(x,z,steps=1)=>page.mouse.move(b.x+b.width*(332+x/2)/664,b.y+b.height*(332+z/2)/564,{steps});
  await move(94,-60);await page.mouse.down();await move(-60,24,5);await page.mouse.up();
  const read=async key=>Number(await get('value='+key).inputValue());
  const x=await read('x'),z=await read('z');
  assert.ok(Math.abs(x+60)<7&&Math.abs(z-24)<7);
  await at('undo').tap();
  assert.equal(await read('x'),94);
  await at('redo').tap();assert.equal(await read('x'),x);
  await get('zoom').tap();
  await map.evaluate(el=>el.scrollIntoView({block:'center'}));
  const area=await map.boundingBox();
  await page.mouse.move(area.x+area.width/2,area.y+area.height/2);
  await page.mouse.down();
  await page.mouse.move(area.x+area.width*.6,area.y+area.height/2,{steps:4});
  await page.mouse.up();
  assert.ok(Math.abs(await read('x')-x-66)<6);
  await at('undo').tap();
  assert.equal(await read('x'),x);
  await get('copy').tap();assert.equal(await get('choice').locator('option').count(),19);
  await get('remove').tap();assert.equal(await get('choice').locator('option').count(),18);
  await get('value=yaw').press('ArrowRight');
  const staged=await snap();
  await at('save').tap();
  await page.waitForURL('**/actors/*/stage/*');await fs.waitFor();
  const cfg=JSON.parse(await fs.getAttribute('data-film-stage'));
  assert.deepEqual(cfg.plan.dressing,[...stageLayout('meal'),prop('lamp',x,z,'teal',1)]);
  assert.ok(await sameStagePicture(view,staged));
  const first=s.filmStage.open(p,cfg.lead.id,cfg.id);
  const next=s.filmStage.save(p,cfg.lead.id,{id:randomUUID(),partner:null,plan:{...cfg.plan,dressing:stageLayout('hall')}});
  assert.deepEqual(s.filmStage.open(p,cfg.lead.id,next).plan.dressing,stageLayout('hall'));
  assert.deepEqual(s.filmStage.open(p,cfg.lead.id,cfg.id).plan,first.plan);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});
