import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {layouts,props,stageLayout,prop,readDressing,maxDressing} from '../src/figure/stage-dressing.mjs';
import {readStage,shotList,coverage} from '../src/figure/stage.mjs';
import {worldGlb} from '../src/figure/film-world.mjs';
import {stageHost,chrome,sameStagePicture} from './fixtures/stage-host.mjs';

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
  await desk.locator('summary').tap();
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
