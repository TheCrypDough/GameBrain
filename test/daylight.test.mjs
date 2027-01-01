import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {studio} from './fixtures/scene-studio.mjs';
import {previewSettings} from './fixtures/bloodshot.mjs';
import {motionTools} from '../src/bloodshot/direct.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {skyProfile,skyReading} from '../src/rooms/daylight.mjs';
import {layout} from '../src/rooms/plan.mjs';
import {kitFiles} from '../src/rooms/kit.mjs';
import {exposure,renderPlan} from '../src/rooms/film.mjs';
import {observatory} from '../src/rooms/practice.mjs';

const native=!!previewSettings.executable;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const low={sun:{toward:[.56785023,.42477593,-.70506144],radius_deg:.42199767,beam:[10.775906,8.376412,5.584275]},
  fill:[1.2516994,1.6934757,2.5647569],exposure:.5870359,turn:0,stops:0};
const soft={sun:null,fill:[1.7303303,2.000311,2.3316507],exposure:1.5972828,turn:0,stops:0};

// Original, synthetic Radiance RGBE fixtures. No panorama is checked in.
function sky(disk,column=110){
  const w=1024,h=512,data=Buffer.alloc(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const pixel=disk&&Math.hypot(x-column,y-184)<=1?0xf7c08090:y<h/2?(disk?0x668ad180:0x8da3be80):0x7775707f;
    data.writeUInt32BE(pixel,(y*w+x)*4);
  }
  return Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 512 +X 1024\n'),data]);
}

async function host(t,useMeter){
  const root=await mkdtemp(join(tmpdir(),'gb-light-')),scratchRoot=join(root,'scratch');
  const sourceDirectory=join(root,'folder');
  await mkdir(sourceDirectory);
  const libraryFiles=createLibraryFiles({sourceDirectory,storageDirectory:join(root,'library')});
  const h=await studio(t,{libraryFiles,...useMeter&&motionTools({libraryFiles,scratchRoot,...previewSettings})});
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const {p,store}=h;
  async function pin(name,bytes){
    await writeFile(join(sourceDirectory,name),bytes);
    const ids=await libraryFiles.attach(name,source=>store.library.save(null,{title:'Sky test',label:'West'},source));
    store.library.pin(p,ids.assetId,ids.versionId);
    return ids;
  }
  return {...h,pin,scratchRoot,path:'/studio/projects/'+p+'/places/design/layout'};
}

test('one daylight reading turns with north, survives a film pass and separates diffuse and direct light',async()=>{
  const p=skyProfile(low);
  const previous={...low,sun:{...low.sun,toward:[-.56785023,.42477593,-.70506144]}};
  assert.ok(Math.abs(p.bearing-38.85)<.01);
  assert.ok(Math.abs(skyProfile(previous).bearing-321.15)<.01);
  const q=skyProfile({...low,turn:90,stops:-1});
  assert.equal(q.exposure,.5);
  assert.equal(q.intensity,p.intensity);
  assert.ok(Math.abs(q.sun[2]-p.sun[0])<1e-5&&Math.abs(q.sun[0]+p.sun[2])<1e-5);
  assert.ok(Math.abs((q.bearing-p.bearing+360)%360-90)<.01);
  assert.ok(p.elevation>24&&p.elevation<26);
  assert.equal(skyProfile(soft).intensity,0);
  for(const row of [null,{},{...low,exposure:1e15},{...low,stops:5},{...low,turn:180.5},
    {...soft,fill:[1,2,-1]},{...low,sun:{...low.sun,toward:[1,1,1]}},{...low,sun:{...low.sun,beam:[0,Infinity,0]}}])
    assert.throws(()=>skyReading(row));
  const settings={quality:'full',time:'measured',coast:false};
  assert.throws(()=>exposure(settings,{},'silent',observatory()));
  for(const daylight of [previous,{...low,stops:-1.25},{...soft,stops:.75}]){
    const plan=layout({...observatory(),daylight:{...daylight,secret:'Private location'}});
    assert.deepEqual(plan.daylight,daylight);
    const style=exposure(settings,{},'silent',plan);
    const movie=await renderPlan(plan,style,{});
    assert.deepEqual(movie.plan.daylight,daylight);
    assert.equal(movie.time,'measured');
    const files=kitFiles({plan,...settings,stage:true});
    const {light}=JSON.parse(files['layout.json']);
    assert.deepEqual(light.sun,skyProfile(daylight).sun);
    assert.equal(light.diameter,daylight.sun?2*daylight.sun.radius_deg:0);
    assert.ok(light.ambient>0);
    const shot=String(files['Unreal/Stage/Shot.usda']);
    assert.ok(shot.includes('float exposure = '+daylight.stops+'\n'));
    assert.match(shot,/DomeLight "Fill"/);
    assert.doesNotMatch(shot,/NaN|Infinity|Private location/u);
  }
});

test('measure east, west and overcast skies with the real local Bloodshot reader',{skip:!native,timeout:80000},async t=>{
  const {path,p,other,send,pin,store,scratchRoot}=await host(t,true);
  const url=path+'/sky';
  const {versionId:version}=await pin('working-sky.HDR',sky(true));
  assert.equal((await send(url.replace(p,other),{version})).status,409);
  assert.equal((await send(url)).status,405);
  assert.equal((await send(url+'?file=other',{version})).status,405);
  const result=await send(url,{version});
  assert.equal(result.headers.get('cache-control'),'private, no-store');
  const json=await result.json();
  assert.equal(result.status,200,JSON.stringify(json));
  assert.deepEqual(json.daylight,low);
  const west=await pin('west.hdr',sky(true,913));
  const mirrored=await (await send(url,{version:west.versionId})).json();
  assert.ok(Math.abs(skyProfile(mirrored.daylight).bearing-321.15)<.01);
  assert.doesNotMatch(JSON.stringify(json),/working-sky|West|[0-9a-f-]{36}/u);
  const second=await pin('cloud.hdr',sky(false));
  assert.deepEqual((await (await send(url,{version:second.versionId})).json()).daylight,soft);
  const bad=await pin('bad.hdr',Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 10000 +X 20000\n'));
  assert.equal((await send(url,{version:bad.versionId})).status,409);
  store.library.unpin(p,version);
  assert.equal((await send(url,{version})).status,409);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.equal(store.library.places.rooms.latest(p,'design'),null);
});

test('a filmmaker can turn the sun, compare, save and return from play on a phone',
  {skip:!chrome,timeout:92000},async t=>{
  const {p,store,origin,path,pin,accessKey}=await host(t,native);
  if(native)await pin('local-only.hdr',sky(true));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,220));});
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const q=k=>page.locator('[data-rooms] [data-'+k+']');
  const click=name=>page.locator('[data-rooms]').getByRole('button',{name,exact:true}).tap();
  const move=async(k,val)=>q(k).evaluate((el,v)=>{
    el.value=v;el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));
  },val);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+path+'#sky');
  await q('sky-read').waitFor();
  if(native)assert.equal(await q('sky-read').innerText(),'Measure sky');
  await q('sky-read').tap();
  await q('sky-position').getByText(/25° high/).waitFor();
  await q('performance').getByText(/model triangles/).waitFor();
  assert.equal(await q('sun').inputValue(),'measured');
  await fit();
  const prior=await q('sky-position').innerText();
  await move('sky-turn',90);
  await move('sky-stops',-.5);
  assert.notEqual(await q('sky-position').innerText(),prior);
  await q('sky-compare').tap();
  assert.equal(await q('sun').inputValue(),'afternoon');
  await q('sky-compare').tap();
  assert.equal(await q('sun').inputValue(),'measured');
  await click('Film');
  await click('Mark 3');
  await q('timecode').getByText(/^169 \/ 288/).waitFor();
  await fit();
  await click('Save plan');
  await q('message').getByText(/Saved v1/).waitFor();
  const latest=()=>store.library.places.rooms.latest(p,'design');
  assert.deepEqual(latest().plan.daylight,{...low,turn:90,stops:-.5});
  await page.reload();
  await q('sky-controls').waitFor();
  assert.equal(await q('sun').inputValue(),'measured');
  assert.equal(await q('sky-turn').inputValue(),'90');
  await q('sky-source').selectOption('soft');
  await q('sky-read').tap();
  assert.ok(await q('sky-turn-box').isHidden());
  assert.match(await q('sky-amount').innerText(),/no direct sun/);
  await q('sky-remove').tap();
  assert.equal(await q('sun').inputValue(),'afternoon');
  await q('undo').tap();
  assert.equal(await q('sun').inputValue(),'measured');
  await q('undo').tap();
  assert.equal(await q('sky-turn').inputValue(),'90');
  assert.equal(latest().revision,1);
  await fit();
  assert.deepEqual(errors,[]);
});
