import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {originalLand,landSettings} from '../src/landscape/plan.mjs';
import {createGrid,landscapePlants} from '../src/landscape/grid.mjs';
import {survey} from '../src/landscape/traversal.mjs';
import {sampleEnvironment} from '../src/environment-sampler.mjs';
import {trackFor,startRide,drive,recover,crossing,chase,rideStats} from '../src/landscape/rally.mjs';

function setup(settings={}){
  const plan=landSettings({...originalLand,...settings});
  const grid=createGrid(plan),plants=landscapePlants(grid,plan);
  const site=survey(grid,plan,plants);
  return {plan,course:trackFor(site,plants)};
}
const auto={forward:1,right:0,help:true,boost:true};
const coast={landform:'coast',relief:'low',surf:'breakers',weather:'storm',wind:'gale',trees:'wood'};
test('drive a complete lap over coast, hills and steep ridges in wind at different frame rates',()=>{
  for(const land of [coast,{}, {...coast,landform:'mountains',scale:'coves',relief:'high',weather:'blizzard'}]){
    const {course,plan}=setup(land);
    const results=[];
    for(const rate of [5,24,60]){
      const ride=startRide(course);
      const states=new Set();
      const passed=new Set();
      for(let frame=0;frame<30*rate&&!ride.complete;frame++){
        drive(course,ride,auto,sampleEnvironment(plan.profile,ride.elapsed),1/rate);
        const view=chase(course,ride);
        assert.ok(view.up>course.floor(view.east,view.north));
        assert.ok(ride.up>=course.floor(ride.east,ride.north)+1);
        assert.ok(!ride.blocked);
        states.add(ride.wet);
        passed.add(ride.next);
      }
      assert.equal(ride.complete,true);
      assert.equal(passed.size,9);
      if(land===coast)assert.equal(states.size,2);
      const end=rideStats(course,ride);
      drive(course,ride,auto,sampleEnvironment(plan.profile,0),.2);
      recover(course,ride);
      assert.deepEqual(rideStats(course,ride),end);
      results.push(ride.elapsed);
    }
    assert.ok(Math.max(...results)-Math.min(...results)<.4);
  }
});

test('cross from the front, recover the same gate, turn, reverse and clamp a long pause',()=>{
  const {course,plan}=setup(coast),ride=startRide(course);
  const gate=course.gates.at(-1);
  const left={...gate,east:-2},right={...gate,east:2};
  assert.equal(crossing(gate,left,right),'gate');
  assert.equal(crossing(gate,right,left),undefined);
  assert.equal(crossing(gate,{...left,north:left.north+19},{...right,north:right.north+19}),'miss');
  const weather=sampleEnvironment(plan.profile,0);
  drive(course,ride,{forward:0,right:0},weather,.15);
  assert.equal(ride.elapsed,0);
  const start=ride.heading;
  drive(course,ride,{forward:-1,right:-1},weather,210);
  assert.ok(ride.heading<start&&ride.speed<0&&ride.elapsed<.201);
  recover(course,ride);
  assert.deepEqual([ride.next,ride.resets,ride.penalty,ride.speed],[0,1,2,0]);
  assert.ok(+rideStats(course,ride).seconds>=2);
});

test('open the race from a private landscape and hand back the original walk without saving',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:110000},async t=>{
  const {p,origin,accessKey,store}=await studio(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,
    args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,reducedMotion:'reduce'});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  await page.goto(origin+'/studio/projects/'+p+'/landscape');
  const el=name=>page.locator('[data-tr-'+name+']');
  const button=name=>page.locator('[data-ride-'+name+']');
  await page.locator('[data-ls-trip]').tap();
  const where=await el('state').innerText();
  await el('ride').tap();
  await button('target').filter({hasText:'Gate 1'}).waitFor();
  await button('go=forward').tap();
  await button('recover').tap();
  await el('time').tap();
  assert.equal(await el('time').innerText(),'Resume');
  assert.ok(+((await button('speed').innerText()).split(' · ')[1].split(' ')[0])>=2);
  await button('help').tap();
  assert.equal(await button('help').getAttribute('aria-pressed'),'false');
  await el('ride').tap();
  await el('state').filter({hasText:where}).waitFor();
  await el('exit').tap();
  await page.locator('[data-ls-race]').tap();
  assert.equal(await button('help').getAttribute('aria-pressed'),'true');
  await button('boost').tap();
  await page.keyboard.down('w');
  await button('target').filter({hasText:'Finish'}).waitFor({timeout:75000});
  await page.keyboard.up('w');
  assert.equal(await page.locator('[data-trip]').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
  await el('reset').tap();
  await button('speed').filter({hasText:'0.00 s'}).waitFor();
  await el('exit').tap();
  assert.equal(store.landscapes.history(p).rows.length,0);
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
});
