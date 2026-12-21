import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,writeFile,truncate } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename,join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSet } from '../src/rooms/linked.mjs';
import { decodeGate,visibility } from '../src/rooms/gate.mjs';

async function fixture(t){
  const folder=await mkdtemp(join(tmpdir(),'gb-index-'));
  t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
  const save=(name,bytes)=>writeFile(join(folder,name),bytes);
  for(const name of ['Props','Architecture','Ground','Stage'])await save(name+'.blend','BLENDER unused stub');
  const pose={eye:[0,1.4,-1],heading:0,horizontalFov:64};
  const manifest={files:{'layout.glb':{sha256:'a'.repeat(64)},'collision.glb':{sha256:'b'.repeat(64)}},
    plan:{walls:[],props:[],floors:[],name:'Private address',source:'Do not export'},light:{time:'blue'},
    film:{fps:24,frames:[pose,{...pose,eye:[1,1.6,0]}]},geometry:{objects:2,triangles:20,maps:[],texturesBytes:0},
    quality:'blockout',collision:{objects:1},scan:{source:'Private scan'}};
  const first={file:'Props.blend',name:'lamp-1',parent:null,triangles:10,proxies:['proxy-prop-1'],
    pivot:[1,0,0],min:[0,0,0],max:[2,2,2],slots:[{name:'lamp',maps:[]}]};
  const report={axes:['east','north','up'],metres:true,fps:24,frames:2,format:'gamebrain.set.v1',
    visual:'a'.repeat(64),collision:'b'.repeat(64),images:[],gate:{width:96,height:54},
    parts:[first,{...first,file:'Ground.blend',name:'floor-1',pivot:[0,1.4,0],proxies:[]}]};
  const pixels=Buffer.alloc(96*54*4);
  pixels.fill(Buffer.from([2,0]),0,96*54*2);
  pixels.fill(Buffer.from([1,4]),96*54*2);
  await save('frames.bin',pixels);
  return {folder,pixels,save,load:async(edit={})=>{
    await save('parts.json',JSON.stringify({...report,...edit}));
    return (await readSet(folder,manifest,'5.3.1'))['native/Inspect.html'];
  }};
}

test('reject stale links, mixed layouts, host traces and invalid frames before delivering the set',async t=>{
  const {folder,pixels,save,load}=await fixture(t);
  const page=await load();
  assert.doesNotMatch(page,/Private address|Private scan|Do not export/u);
  const data=JSON.parse(page.split('type="application/json">')[1].split('</script>')[0]);
  assert.deepEqual(visibility(decodeGate(data),data.gate,1).hits,[0,96*54]);
  assert.equal(visibility(decodeGate(data),data.gate,2).best,0);
  for(const patch of [{frames:10},{visual:'bad'},{metres:false},{images:[{file:'Private'}]},
    {parts:[]},{axes:['east','up','south']},{gate:{width:1,height:54}}])await assert.rejects(load(patch),/file check/);
  await save('frames.bin',pixels.subarray(0,40));await assert.rejects(load(),/file check/);
  pixels[12]=3;await save('frames.bin',pixels);await assert.rejects(load(),/file check/);
  pixels[12]=2;await save('frames.bin',pixels);
  await save('Props.blend','BLENDER //Props.blend\0'+basename(folder));await assert.rejects(load(),/file check/);
  await save('Props.blend','a file of the wrong type');await assert.rejects(load(),/file check/);
  await truncate(join(folder,'Props.blend'),6);await assert.rejects(load(),/file check/);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('inspect a part in the offline frame and find another department by touch, keyboard or plan',
  {skip:!chrome,timeout:50000},async t=>{
    const {folder,load,save}=await fixture(t);
    await save('Inspect.html',await load());
    await save('Large.html',await load({gate:undefined}));
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:740},isMobile:true,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push('Network request');});
    page.setDefaultTimeout(6500);
    await page.goto(pathToFileURL(join(folder,'Inspect.html')).href);
    assert.equal(await page.inputValue('#part'),'lamp-1');
    assert.equal(await page.inputValue('#frame'),'2');
    await page.locator('#nearest').tap();
    assert.equal(await page.inputValue('#frame'),'2');
    await page.locator('#frame').press('ArrowLeft');
    assert.match(await page.textContent('#seen'),/No samples/u);
    await page.locator('#view').tap();
    assert.equal(await page.inputValue('#part'),'floor-1');
    assert.equal(await page.textContent('#file'),'Ground.blend');
    await page.locator('#mode').tap();
    assert.ok(await page.locator('#route').isVisible());
    await page.locator('#nearest').tap();
    assert.equal(await page.inputValue('#frame'),'1');
    await page.getByRole('button',{name:/Props/}).tap();
    await page.locator('#find').tap();
    assert.equal(await page.inputValue('#frame'),'2');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await page.goto(pathToFileURL(join(folder,'Large.html')).href);
    assert.ok(await page.locator('#locator').isHidden());
    assert.ok(await page.locator('#route').isVisible());
    assert.match(await page.textContent('#method'),/320,000/);
    assert.deepEqual(errors,[]);
  });
