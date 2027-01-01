import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {stageHost,chrome} from './fixtures/stage-host.mjs';
import {readTracking,earthRadius} from '../src/earth-tracking.mjs';
import {flightPlan,measureFlight,placeFlight} from '../src/terrain-map.mjs';
import {terrainSettings} from '../src/terrain-intake.mjs';

const tracking=Buffer.from(JSON.stringify({
  width:1920,height:1080,numFrames:3,frameRate:24,
  cameraFrames:[0,120,410,29_000].map(x=>({
    coordinate:{latitude:0,longitude:Math.atan2(x,earthRadius+127)*180/Math.PI,
      altitude:Math.hypot(earthRadius+127,x)-earthRadius},
    position:{x,y:0,z:120},rotation:{x:180,y:0,z:0},fovVertical:40
  })),
  trackPoints:[{name:'Pier',position:{x:0,y:0,z:0},coordinate:{longitude:0,latitude:0,altitude:7,isOrigin:true}},
    {name:'Signal <tower>',position:{x:1800,y:600,z:20}},
    {name:'Inlet',position:{x:-61_120,y:0,z:0}}]
}));
const flight=flightPlan(readTracking(tracking));
const grid={west:-500,south:-500,span:1000,cols:1,rows:1};

test('center a nonsquare grid on a landmark, fit a flight without its end key and respect the intake limits',()=>{
  const point=flight.marks[1].point;
  assert.deepEqual(flight.route,[[0,0],[120,0],[410,0]]);
  assert.deepEqual(measureFlight(flight,grid).marked,[true,false,false]);
  const wide={...grid,cols:2};
  assert.deepEqual(placeFlight([point],wide),{west:800,south:100,span:1000});
  const next=placeFlight([...flight.route,point],wide,true);
  assert.deepEqual(next,{west:-90,south:-195,span:990});
  const measure=measureFlight(flight,{...wide,...next});
  assert.equal(measure.frames,3);
  assert.deepEqual(measure.marked,[true,true,false]);
  const data=terrainSettings({title:'Cove',latitude:'0',longitude:'0',samples:'129',tileColumns:'2',
    west:String(next.west),south:String(next.south),span:String(next.span),verticalDatum:'Fixture',verticalOffset:'0',
    credit:'Artist',rights:'Owned'});
  assert.equal(data.west,next.west);
  assert.equal(data.span,next.span);
  assert.deepEqual(placeFlight([[49_990,-49_999]],grid),{west:49_000,south:-50_000,span:1000});
  assert.throws(()=>placeFlight([flight.marks[2].point],grid),/50 km/);
  assert.throws(()=>placeFlight([[-11_000,50],[10_000,100]],grid,true),/more tiles/);
  assert.throws(()=>measureFlight(flight,{...grid,west:49_100}),/50 km/);
  assert.throws(()=>measureFlight(flight,{...grid,span:NaN}),/tile width/);
  assert.throws(()=>placeFlight([[0,0]],{...grid,rows:5}),/tile width/);
});

test('a phone can position the terrain before sending bounds or generating a tile',{skip:!chrome,timeout:30000},async t=>{
  const {s,p,tmp,libraryFiles,base,launch,cookie}=await stageHost(t,()=>({terrain:{ready:async()=>true}}));
  const scene=join(tmp,'shot.blend'),source=join(tmp,'camera.json');
  await writeFile(scene,'BLENDER temporary scene');
  await writeFile(source,tracking);
  const saved=await libraryFiles.retainFilePair({filename:'shot.blend',path:scene},{filename:'camera.json',path:source},
    (blender,json)=>s.library.saveEarthCamera(p,{title:'Quayside',credit:'Camera team',rights:'Review'},blender,json,
    {version:'test',frames:3,rate:24,points:3}));
  const browser=await launch();
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  page.setDefaultTimeout(6000);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/content/terrain?source=usgs&camera='+saved.versionId);
  page.on('request',r=>requests.push([r.method(),new URL(r.url()).pathname]));
  const part=k=>page.locator('[data-flight-'+k+']');
  const input=k=>page.locator('[name='+k+']');
  await input('title').fill('Morning');
  assert.deepEqual(requests,[]);
  await page.locator('[data-flight-plan] summary').tap();
  await part('controls').waitFor();
  assert.match(await part('origin').innerText(),/Pier/);
  assert.match(await part('report').innerText(),/3 of 3/);
  await part('point').selectOption('1');
  assert.match(await part('check').innerText(),/Signal <tower> is outside/);
  await part('center').tap();
  assert.equal(await input('west').inputValue(),'1300');
  assert.equal(await input('south').inputValue(),'100');
  assert.match(await part('report').innerText(),/0 of 3/);
  await input('tileColumns').selectOption('2');
  assert.ok(await part('undo').isHidden());
  await part('fit').tap();
  assert.match(await part('report').innerText(),/3 of 3/);
  assert.match(await part('check').innerText(),/is inside/);
  await page.locator('[data-flight-plan] summary').tap();
  await page.locator('[data-flight-plan] summary').tap();
  await part('undo').tap();
  assert.equal(await input('west').inputValue(),'1300');
  assert.equal(await input('span').inputValue(),'1000');
  await part('point').selectOption('2');
  await part('fit').tap();
  assert.match(await part('note').innerText(),/50 km/);
  assert.equal(await input('west').inputValue(),'1300');
  assert.equal(await input('title').inputValue(),'Morning');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await input('cameraVersion').selectOption('');
  await part('plan').waitFor({state:'hidden'});
  assert.equal(requests.length,1);
  assert.equal(requests[0][0],'GET');
  assert.ok(requests[0][1].startsWith('/studio/library/assets/'));
  assert.deepEqual(errors,[]);
  assert.equal(s.library.terrains(p).length,0);
});
