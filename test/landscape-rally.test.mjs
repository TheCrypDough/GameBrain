import {test} from 'node:test';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {originalLand,landSettings} from '../src/landscape/plan.mjs';
import {createGrid,landscapePlants} from '../src/landscape/grid.mjs';
import {rideRecorder,replayMarks,replayCamera,suggestAngles,cameraAt,changeAngle} from '../src/landscape/ride-reel.mjs';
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

test('sample a real run at 24 fps without steering it or sweeping across a recovery',()=>{
  const {plan,course}=setup(coast),r=startRide(course);
  const reference=startRide(course),tape=rideRecorder(r);
  const advance=dt=>{
    const weather=sampleEnvironment(plan.profile,r.elapsed);
    drive(course,r,auto,weather,dt,tape.sample);
    drive(course,reference,auto,weather,dt);
    assert.deepEqual(r,reference);
  };
  for(let i=0;i<6;i++)advance(.135);
  recover(course,r);
  recover(course,reference);
  tape.sample(r);
  const moved={...r};
  assert.deepEqual(tape.pictures().at(-1),moved);
  for(let i=0;i<200&&!r.complete;i++)advance(.167);
  const pictures=tape.pictures();
  assert.deepEqual(pictures.at(-1),r);
  assert.equal(pictures[0].next,0);
  assert.equal(r.complete,true);
  const start=pictures.findIndex(p=>p.resets);
  assert.ok(start>0);
  assert.ok(Math.hypot(pictures[start].east-moved.east,pictures[start].north-moved.north)<.1);
  assert.ok(Math.hypot(pictures[start-1].east-moved.east,pictures[start-1].north-moved.north)>4);
  assert.deepEqual(replayMarks(pictures).map(([,name])=>name),['Start of replay','Return to gate 1',
    'Gate 1','Gate 2','Gate 3','Gate 4','Gate 5','Gate 6','Gate 7','Finish']);
  for(const [i,p] of pictures.entries()){
    if(i<pictures.length-1)assert.equal(p.elapsed,i/24);
    assert.equal(p.penalty,i<start?0:2);
    for(const angle of ['chase','side','front','crane']){
      const view=replayCamera(course,p,angle);
      assert.ok(Object.values(view).every(Number.isFinite));
      assert.ok(view.up>course.floor(view.east,view.north));
    }
  }
  assert.deepEqual(r,reference);
});

test('pick camera cuts from the recorded action and keep their timing across a trim',()=>{
  const frames=Array.from({length:96},(_,i)=>({next:i>=78?7:i>=50?4:i>=19?1:0,wet:i>=33,resets:0}));
  const cuts=suggestAngles(frames,0,95);
  assert.deepEqual(cuts.map(s=>[s.at,s.angle]),[[0,'chase'],[19,'side'],[50,'crane'],[78,'front']]);
  const changed=changeAngle(cuts,40,'front');
  assert.deepEqual([39,40,49,50,80].map(i=>cameraAt(changed,i)),['side','front','front','crane','front']);
  assert.deepEqual(changeAngle(changed,40,null),cuts);
  assert.equal(cameraAt(changeAngle(changed,0,'side'),0),'side');
  assert.equal(cameraAt(cuts,0),'chase');
  assert.equal(suggestAngles(frames,10,25).length,1);
  const recovery=frames.map((r,i)=>({...r,resets:i>42?1:0}));
  const returned=suggestAngles(recovery,0,95);
  assert.equal(cameraAt(returned,43),'chase');
  assert.ok(returned.every((s,i)=>!i||s.at-returned[i-1].at>=12));
});

test('hold at most 720 pictures and take the short turn across north',()=>{
  const {course}=setup(),one=startRide(course);
  one.heading=Math.PI-.01;
  const tape=rideRecorder(one);
  tape.sample({...one,elapsed:2/24,heading:-Math.PI+.01});
  assert.ok(Math.abs(tape.pictures()[1].heading-Math.PI)<1e-6);
  for(let i=3;i<2200;i++)tape.sample({...one,elapsed:i/24});
  const kept=tape.pictures();
  assert.equal(kept.length,720);
  assert.equal(kept[0].elapsed,1480/24);
  assert.equal(kept.at(-1).elapsed,2199/24);
});

test('trim real driving, preview each boundary and encode a silent camera clip without an upload',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:100000},async t=>{
  const {p,origin,accessKey}=await studio(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,
    args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],posts=[],downloads=[];
  let encoder=0;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('download',file=>downloads.push(file.suggestedFilename()));
  page.on('request',r=>{
    if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))posts.push(r.url());
    if(r.url().endsWith('/landscape/replay-writer.mjs'))encoder++;
  });
  await page.goto(origin+'/studio/projects/'+p+'/landscape');
  const button=name=>page.locator('[data-ride-'+name+']');
  await page.locator('[data-ls-race]').tap();
  await button('boost').tap();
  await page.keyboard.down('w');
  await button('target').filter({hasText:'Gate 3'}).waitFor();
  await page.keyboard.up('w');
  await button('try').tap();
  await button('film').locator('summary').tap();
  await button('seek').fill('21');
  await button('in').tap();
  await button('seek').fill('10');
  await button('out').tap();
  assert.equal(await button('print').isDisabled(),true);
  await button('seek').fill('44');
  await button('out').tap();
  assert.match(await button('range').innerText(),/21 – 44 · 1.00 s/);
  await button('angle').selectOption('front');
  await button('watch').tap();
  await button('play').filter({hasText:'Play replay'}).waitFor();
  assert.equal(await button('seek').inputValue(),'44');
  assert.equal(encoder,0);
  await button('whole').tap();
  await button('print').tap();
  await button('cancel').tap();
  await button('status').filter({hasText:'canceled'}).waitFor();
  assert.deepEqual(downloads,[]);
  assert.equal(await button('seek').inputValue(),'44');
  await button('out').tap();
  await button('seek').fill('21');
  await button('in').tap();
  const receipt=page.waitForEvent('download');
  await button('print').tap();
  const file=await receipt;
  assert.match(file.suggestedFilename(),/^run-front-21-44\.(mp4|webm)$/u);
  const {stdout}=await promisify(execFile)(process.env.GAMEBRAIN_FFPROBE||'ffprobe',
    ['-v','error','-count_frames','-show_entries','stream=codec_name,width,height,nb_read_frames,r_frame_rate','-of','json',await file.path()]);
  const {streams}=JSON.parse(stdout);
  assert.equal(streams.length,1);
  const track=streams[0];
  assert.ok(['h264','vp9','vp8'].includes(track.codec_name));
  assert.deepEqual([track.width,track.height,track.nb_read_frames,track.r_frame_rate],[960,540,'24','24/1']);
  await file.delete();
  assert.equal(await button('seek').inputValue(),'21');
  assert.ok(await page.locator('[data-trip]').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await button('back').tap();
  assert.match(await button('target').innerText(),/Gate 3/);
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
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
  const finish=await button('target').innerText();
  await button('try').tap();
  await button('marks').selectOption({label:'Gate 4'});
  const current=await button('seek').inputValue();
  await button('angle').selectOption('crane');
  await el('screen').evaluate(c=>{c.beforeGates=c.toDataURL();});
  assert.equal(await button('gates').isChecked(),false);
  await button('gates').check();
  assert.ok(await el('screen').evaluate(c=>c.beforeGates!==c.toDataURL()));
  await button('angle').selectOption('front');
  assert.equal(await button('seek').inputValue(),current);
  assert.match(await button('count').innerText(),/Next gate 5/);
  await page.keyboard.press('w');
  assert.equal(await button('seek').inputValue(),current);
  const photo=page.waitForEvent('download');
  await button('still').tap();
  const file=await photo;
  assert.equal(file.suggestedFilename(),'ride-front-'+current+'.png');
  assert.equal(await file.failure(),null);
  await file.delete();
  assert.ok(await page.locator('[data-trip]').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await button('angle').selectOption('crane');
  await button('angles').locator('summary').tap();
  await button('suggest').tap();
  assert.equal(await button('edit').isChecked(),true);
  assert.ok(await button('list').locator('option').count()>1);
  await button('undo').tap();
  assert.equal(await button('edit').isChecked(),false);
  assert.equal(await button('angle').inputValue(),'crane');
  await button('edit').check();
  await button('seek').fill('36');
  await button('angle').selectOption('side');
  const timeline=button('list').locator('option:enabled');
  assert.deepEqual(await timeline.allTextContents(),['1 · Overhead','36 · Alongside']);
  await button('seek').fill('35');
  assert.equal(await button('angle').inputValue(),'crane');
  await button('list').selectOption('1');
  assert.equal(await button('seek').inputValue(),'36');
  await button('remove').tap();
  assert.equal(await button('angle').inputValue(),'crane');
  await button('undo').tap();
  assert.equal(await button('angle').inputValue(),'side');
  assert.ok(await page.locator('[data-trip]').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await button('angles').locator('summary').tap();
  await button('marks').selectOption({label:'Finish'});
  await button('play').tap();
  await button('count').filter({hasText:'Next gate 1'}).waitFor();
  await button('back').tap();
  assert.equal(await button('target').innerText(),finish);
  await el('reset').tap();
  await button('speed').filter({hasText:'0.00 s'}).waitFor();
  await el('exit').tap();
  assert.equal(store.landscapes.history(p).rows.length,0);
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
});
