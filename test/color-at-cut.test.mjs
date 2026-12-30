import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chrome,stageHost} from './fixtures/stage-host.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {stageProfile,finishOnly,shotStyle} from '../src/figure/stage-style.mjs';
import {shot,coverage,stageTime,shotList,frameAt,readStage} from '../src/figure/stage.mjs';
import {designBrief,designSettings} from '../src/figure/stage-design.mjs';
import {proposal} from '../src/figure/stage-options.mjs';

const version=(s,p,base=null)=>s.looks.save(p,{action:'adopt',base,source:null,
  look:{...startingLook('anime'),name:'Private grade',direction:'Private direction',avoid:'Private restrictions'}});
function scene(){
  const plan=coverage(true);
  plan.style=stageProfile('comic');
  plan.a.delay=plan.b.delay=20;
  plan.shots=[shot('stage',5),shot('stage',8),shot('stage',5)];
  return plan;
}

test('the shot owns its finish independently of the actor clock and private project look',async t=>{
  const {s,p,other}=await stageHost(t);
  const plan=scene(),clock=stageTime(plan);
  const saved=version(s,p),foreign=version(s,other).active;
  const look=finishOnly(stageProfile('project',saved.active));
  const keep=value=>readStage({...plan,shots:[{...plan.shots[0],look:value}]},true);
  for(const value of [false,0,[],{},'',{...look,step:2},{...look,mix:101},{...look,notes:'x'},{...look,grade:{}}])
    assert.throws(()=>keep(value),/look/);
  const make=()=>s.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:randomUUID()});
  for(const value of [finishOnly(stageProfile('project',foreign)),{...look,version:93},
    {...look,grade:{...look.grade,ink:11}},{...finishOnly(stageProfile('neon')),palette:look.palette}]){
    plan.shots[1].look=value;
    assert.throws(make);
  }
  plan.shots[1].look=look;
  plan.shots[2].look=null;
  const {take,id}=make();
  version(s,p,saved.base);
  const record=s.filmStage.open(p,take,id);
  assert.deepEqual(record.plan,plan);
  assert.deepEqual(stageTime(plan),clock);
  const at=n=>shotStyle(plan,frameAt(plan,n).shot)?.source;
  assert.deepEqual([at(4),at(5),at(12),at(13)],['comic','project','project',undefined]);
  const list=shotList(plan,true);
  assert.equal(list.style.step,2);
  assert.ok(!JSON.stringify(list).includes(saved.active.id));
  assert.ok(!('look' in list.shots[0]));
  assert.deepEqual(Object.keys(list.shots[1].look).sort(),['grade','mix','palette','source','texture']);
  assert.equal(list.shots[2].look,null);
  const brief=designBrief(record,1,'Keep the hands visible.');
  assert.match(brief,/only to shot 2/);
  assert.ok(!brief.includes(saved.active.id)&&!brief.includes('Private'));
  const change=[{control:'finish',value:'neon'},{control:'mix',value:65},{control:'texture',value:'rim'}];
  const edit=proposal(record,1,change);
  assert.deepEqual(edit.style,plan.style);
  assert.deepEqual(edit.shots[2],plan.shots[2]);
  assert.deepEqual(edit.shots[1].look,{...finishOnly(stageProfile('neon')),mix:65});
  assert.equal(designSettings(edit,1).finish,'neon');
  assert.equal(designSettings(edit,1).step,2);
  const whole=proposal(record,0,change);
  assert.deepEqual(whole.shots,plan.shots);
  assert.equal(whole.style.source,'neon');
  const both=proposal(record,2,[...change,{control:'step',value:3}]);
  assert.deepEqual(both.style,{...plan.style,step:3});
  assert.equal(both.shots[2].look.source,'neon');
  assert.equal(both.shots[1].look.look,look.look);
  assert.throws(()=>proposal({...record,plan:{...plan,set:'key'}},1,change),/Green/);
});

test('direct color on a phone, split a shot, restore the finish and see the cut on the exact MP4 frame',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:95000},async t=>{
  const {s,p,base,tmp,cookie,launch}=await stageHost(t,dir=>({
    filmPrinter:createFilmPrinter({browser:chrome,scratchRoot:join(dir,'print'),enabled:true})
  }));
  const plan=scene(),old=version(s,p);
  plan.shots[1].look=finishOnly(stageProfile('project',old.active));
  const {take,id}=s.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:randomUUID()});
  version(s,p,old.base);
  const url=base+'/actors/'+take+'/stage/'+id;
  const page=await (await launch()).newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  page.on('pageerror',e=>errors.push(e.message));
  const at=k=>page.locator('[data-fs-'+k+']');
  const still=()=>at('view').evaluate(c=>c.toDataURL());
  await page.goto(url);
  await at('play').waitFor();
  await at('tab="look"').tap();
  await at('shot-look').tap();
  assert.equal(await at('style').inputValue(),'inherit');
  await at('pin-look').tap();
  assert.equal(await at('style').inputValue(),'comic');
  await at('follow-look').tap();
  await at('time').fill('5');
  const first=await still();
  await at('next').tap();
  assert.equal(await at('style').inputValue(),'pinned');
  assert.ok(await at('rate').isHidden());
  await at('style').selectOption('neon');
  assert.ok(await still()!==first);
  await at('scene-look').tap();
  assert.match(await at('scope').innerText(),/Shot 2 keeps Neon future/);
  assert.equal(await at('rate').inputValue(),'2');
  await at('shot-look').tap();
  await at('time').fill('10');
  await at('split').tap();
  assert.equal(await at('jump').count(),4);
  await at('tab="look"').tap();
  assert.equal(await at('style').inputValue(),'neon');
  await at('amount').fill('40');
  await at('back').tap();
  assert.equal(await at('amount').inputValue(),'100');
  await at('undo').tap();
  await at('undo').tap();
  assert.equal(await at('jump').count(),3);
  await at('jump="2"').tap();
  await at('style').selectOption('');
  assert.equal(await at('style').inputValue(),'');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('save').tap();
  await page.waitForURL(u=>u.href!==url);
  const record=s.filmStage.open(p,take,page.url().split('/').at(-1));
  assert.deepEqual(record.plan.shots[1].look,finishOnly(stageProfile('neon')));
  assert.equal(record.plan.shots[2].look,null);
  assert.deepEqual(record.plan.style,plan.style);
  assert.deepEqual(s.filmStage.open(p,take,id).plan,plan);
  await at('render').tap();
  await at('download').waitFor({state:'visible',timeout:55000});
  const movie=s.filmStage.find(p,take,record.id);
  const samples=execFileSync(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-i',join(tmp,'library',movie.id),
    '-vf','scale=24:12','-pix_fmt','rgb24','-f','rawvideo','-']);
  const size=24*12*3;
  assert.equal(samples.length,18*size);
  const delta=i=>samples.subarray(i*size,(i+1)*size).reduce((d,k,j)=>d+Math.abs(k-samples[(i-1)*size+j]),0)/size;
  for(let i=1;i<18;i++){
    // Same still actors, camera and set in all three shots. Only the finish changes.
    if(i===5||i===13)assert.ok(delta(i)>6,'missed cut at '+i);
    else assert.ok(delta(i)<3,'unexpected change at '+i);
  }
  assert.deepEqual(errors,[]);
});

test('audition a full set of looks, wipe between two and change only the chosen shots in a single edit',
  {skip:!chrome,timeout:55000},async t=>{
  const {s,p,base,cookie,launch}=await stageHost(t);
  const plan=scene(),old=version(s,p);
  plan.shots[1].look=finishOnly(stageProfile('project',old.active));
  plan.shots[2].look=null;
  const {take,id}=s.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:randomUUID()});
  version(s,p,old.base);
  const url=base+'/actors/'+take+'/stage/'+id;
  const page=await (await launch()).newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  page.on('pageerror',e=>errors.push(e.message));
  const at=k=>page.locator('[data-fs-'+k+']');
  const ink=k=>at(k).evaluate(c=>c.toDataURL());
  await page.goto(url);
  await at('tab="look"').tap();
  await at('time').fill('8');
  await at('browse').evaluate(b=>{b.click();b.closest('.film-stage').querySelector('[data-fs-wall-close]').click();});
  await at('wall').waitFor({state:'hidden'});
  await at('view').waitFor();
  assert.ok(await at('save').isDisabled());
  await at('browse').tap();
  await at('color-progress').filter({hasText:/Drag across/}).waitFor();
  assert.match(await at('wall-title').innerText(),/Shot 2 · Frame 8/);
  assert.equal(await at('option').count(),17);
  assert.equal(await at('option="project"').count(),2);
  assert.ok(await at('wall').evaluate(d=>d.scrollWidth<=d.clientWidth));
  const before=await ink('before');
  await at('option="comic"').tap();
  assert.notEqual(await ink('after'),before);
  await at('anchor').tap();
  const left=await ink('before');
  await at('option="neon"').tap();
  assert.equal(await ink('before'),left);
  assert.notEqual(await ink('after'),left);
  await at('wipe').fill('27');
  assert.match(await at('wipe').getAttribute('aria-valuetext'),/27% reference/);
  await at('learn-motion').tap();
  assert.match(await at('craft').innerText(),/skyline/);
  await at('start-over').tap();
  assert.equal(await ink('before'),before);
  await page.keyboard.press('Escape');
  await at('wall').waitFor({state:'hidden'});
  assert.ok(await at('save').isDisabled());
  assert.equal(await at('time').inputValue(),'8');
  assert.equal(await at('option').count(),0);
  await page.setViewportSize({width:1360,height:850});
  await at('browse').click();
  await at('option="anime"').click();
  await at('target="1"').uncheck();
  assert.ok(await at('apply-color').isDisabled());
  await at('target="0"').check();
  await at('target="2"').check();
  await at('apply-color').click();
  assert.equal(await at('time').inputValue(),'1');
  assert.equal(await at('style').inputValue(),'anime');
  await at('undo').click();
  assert.equal(await at('time').inputValue(),'8');
  assert.equal(await at('style').inputValue(),'pinned');
  assert.ok(await at('save').isDisabled());
  await at('redo').click();
  await at('save').click();
  await page.waitForURL(u=>u.href!==url);
  const result=s.filmStage.open(p,take,page.url().split('/').at(-1));
  assert.deepEqual(result.plan.style,plan.style);
  assert.deepEqual(result.plan.shots[1],plan.shots[1]);
  for(const i of [0,2])assert.deepEqual(result.plan.shots[i],{...plan.shots[i],look:finishOnly(stageProfile('anime'))});
  assert.deepEqual(s.filmStage.open(p,take,id).plan,plan);
  assert.deepEqual(errors,[]);
});
