import test from 'node:test';
import assert from 'node:assert/strict';
import {captures,parseFrames,frameReport,compareReports} from '../src/rooms/frame-budget.mjs';
import {buildInfo,camera,measure,graphProof} from '../src/rooms/editor-checks.mjs';

const values=['23.0','15','15','6e1','27','18','10','9','10','10','11','14','13','12','19','18','20','44','25','24'];
const csv='Events,FrameTime,Extra\r\n'+values.map(v=>'"marker, ""one""",'+v+',10').join('\r\n')+
  '\r\nEvents,FrameTime,Extra\r\n[platform],Windows,[device],hidden-pc';

test('allow real walkthrough layers and disallow table versus browser comparisons',()=>{
  const capture={layer:'Furnished',width:960,height:540,intervalsMs:values.map(Number)};
  const sample=layer=>JSON.stringify({version:1,layers:[{...capture,layer}, {...capture,layer:'Plan',intervalsMs:[]}]});
  const [browser]=captures(sample('Furnished'));
  assert.equal(browser.label,'Furnished · 960 × 540');
  assert.throws(()=>captures(sample('private path')));
  assert.throws(()=>compareReports(browser,captures(csv)[0]),/clocks/);
  assert.deepEqual(parseFrames('Events,FrameTime\n[Animation],30\n[Platform],55'),[30,55]);
});

test('read complete per-frame captures with quoted markers. Keep spikes and withhold mismatched comparisons',()=>{
  const a=parseFrames('\uFEFF'+csv);
  assert.deepEqual(a,values.map(Number));
  assert.deepEqual(parseFrames('FrameTime (ms)\tOther\n'+values.map(n=>n+'\t42').join('\n')),a);
  const result=frameReport(a,60);
  assert.equal(result.count,20);assert.equal(result.p95,44);assert.equal(result.p99,60);
  assert.equal(result.worst,60);assert.equal(result.row,4);
  assert.equal(result.over,10);
  assert.equal(result.p50,15);
  assert.equal(JSON.stringify(result).includes('hidden'),false);
  const b=frameReport(a.map(v=>v/2),60);
  assert.equal(compareReports(result,b).p95,-22);
  assert.throws(()=>compareReports(result,frameReport(a,30)));
  assert.throws(()=>compareReports(result,frameReport(a.slice(1),60)));
  for(const text of ['FrameTime\n0','FrameTime\nNaN','Duration\n22','FrameTime,FrameTime\n1,2',
    'Events,FrameTime\n20','FrameTime\n.03ms','FrameTime\n1\n[platform],Linux\n2','FrameTime\n5\n"text',
    'FrameTime\n 1 \n2\n\n3','FrameTime\n=cmd','FrameTime\n0x11'])assert.throws(()=>parseFrames(text));
});

test('a descriptor alone is no editor evidence. Keep patch, changelist and preview status separate',()=>{
  const source={MajorVersion:5,MinorVersion:9,PatchVersion:0,Changelist:1234,BranchName:'++UE5+Release-5.9'};
  const info=changes=>buildInfo({...source,...changes},'5.9.0');
  assert.deepEqual(info({}),{version:'5.9.0',changelist:1234,channel:'release label',match:true});
  assert.equal(info({BranchName:'++UE5+Preview2'}).match,false);
  assert.equal(info({BranchName:'feature/private-team'}).channel,'unknown');
  assert.equal(info({PatchVersion:1}).match,false);
  assert.throws(()=>buildInfo({EngineAssociation:'5.9'},'5.9.0'));
  assert.throws(()=>info({Changelist:-1}));
  assert.throws(()=>info({Changelist:null}));
  assert.throws(()=>info({MinorVersion:'9'}));
});

test('convert an exact source sample and compare an entered Unreal reading, including a heading wrap and lens change',()=>{
  const target=camera({eye:[1,1.53,-4.5],pitch:-12,heading:359.98,horizontalFov:90});
  assert.ok(Math.abs(target.lens-18)<1e-7);
  assert.deepEqual([target.x,target.y,target.z],[450,100,153]);
  const reading={...target,yaw:-.02};
  assert.equal(measure(target,reading).within,true);
  for(const changes of [{x:452},{pitch:12},{roll:1},{lens:16}]){
    assert.equal(measure(target,{...reading,...changes}).within,false);
  }
  for(const changes of [{lens:0},{pitch:NaN},{roll:null},{x:''},{yaw:Infinity}]){
    assert.throws(()=>measure(target,{...reading,...changes}));
  }
});

test('require one numeric edit, an independent readback and exact rollback while retaining no Blueprint text',()=>{
  const a='PrivateGraphOnly\nWidth = 200.0\nAnchor = 2\n',b=a.replace('200.0','240.0');
  const proof=graphProof(a,b,b,a);
  assert.deepEqual(proof,{line:2,before:200,after:240,readback:true,restored:true});
  assert.equal(graphProof(a,b,b+' ',a).readback,false);
  assert.equal(graphProof(a,b,b,a.replaceAll('\n','\r\n')).restored,false);
  assert.equal(graphProof(a,b).readback,null);
  for(const v of [a,b+' ',b.replace('Anchor','Moved'),b.replace('Anchor = 2','Anchor = 4'),a.replace('200.0','200')])
    assert.throws(()=>graphProof(a,v));
  assert.throws(()=>graphProof('NodeA1 pin','NodeA2 pin'));
});

import { mkdtemp,writeFile,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { observatory } from '../src/rooms/practice.mjs';
import { kitFiles } from '../src/rooms/kit.mjs';
import { gameDocuments } from '../src/rooms/package.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('open the extracted checker offline, keep practice separate and return a bounded report without raw files',
  {skip:!chrome,timeout:60000},async t=>{
    const dir=await mkdtemp(join(tmpdir(),'gb-editor-check-'));
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
    const plan=observatory();
    plan.name=plan.source='sensitive-location';
    const files=kitFiles({plan,time:'sunset',quality:'fast',stage:true});
    const meta=JSON.parse(files['layout.json']);
    meta.scan={origin:[777,221,999],secret:'sensitive-location'};
    const docs=await gameDocuments(meta,null);
    const html=docs['Unreal/Check.html'];
    assert.equal(typeof html,'string');
    assert.doesNotMatch(html,/sensitive-location|https?:\/\/|\.sqlite|accessKey/);
    const filename=join(dir,'Check.html');
    await writeFile(filename,html);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},offline:true,isMobile:true,hasTouch:true});
    const faults=[];
    page.on('pageerror',e=>faults.push(e.message));
    page.on('request',r=>{if(!r.url().startsWith('file:'))faults.push('outgoing');});
    page.on('console',msg=>{if(msg.type()==='error')faults.push(msg.text());});
    page.setDefaultTimeout(8000);
    const q=id=>page.locator('#'+id);
    const file=async(id,text)=>{
      await q(id).setInputFiles({name:'sensitive-file.txt',mimeType:'text/plain',buffer:Buffer.from(text)});
      if(id!=='build')await q(id).locator('xpath=../..').getByText(/Loaded/).waitFor();
    };
    const tab=async name=>{
      await page.locator('[data-view="'+name+'"]').tap();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    };
    const download=async id=>{
      const task=page.waitForEvent('download');
      await q(id).tap();
      return readFile(await (await task).path(),'utf8');
    };
    await page.goto(pathToFileURL(filename).href);
    await q('scrub').fill('168');
    assert.match(await q('position').textContent(),/169 of 288 · USD 168/);
    await q('example').tap();
    assert.match(await q('pose-result').textContent(),/Practice only.*10 cm/);
    await tab('summary');
    assert.equal(JSON.parse(await download('report')).camera,null);
    await file('build',JSON.stringify({MajorVersion:5,MinorVersion:9,PatchVersion:0,Changelist:1234,BranchName:'sensitive-project'}));
    await q('reset').waitFor();
    const group=folder=>Object.entries(files).filter(([name])=>name.startsWith('Unreal/Stage/'+folder)&&
        (folder||name.endsWith('.usda'))).map(([path,buffer])=>({name:path.split('/').pop(),mimeType:'application/octet-stream',buffer}));
    const stage=group(''),maps=group('maps/');
    assert.ok(maps.length>1);
    await page.locator('#identity summary').tap();
    const layers=q('layers');
    await layers.setInputFiles([stage[0],stage[0],stage[2]]);
    await q('layers-result').getByText(/once/).waitFor();
    await layers.setInputFiles(stage);
    await q('layers-result').getByText(/3 files match/).waitFor();
    await layers.setInputFiles(stage.map((v,i)=>i?v:{...v,buffer:Buffer.from('changed')}));
    await q('layers-result').getByText(/Differs/).waitFor();
    let proof=JSON.parse(await download('report'));
    assert.equal(proof.extracted.layers.match,false);
    assert.equal(proof.extracted.maps,null);
    await layers.setInputFiles(stage);
    await q('layers-result').getByText(/3 files match/).waitFor();
    await q('maps').setInputFiles(maps);
    await q('maps-result').getByText(/files match/).waitFor();
    await tab('pose');
    await q('example').tap();
    for(const [key,v] of Object.entries(camera(meta.film.frames[168])))await q('reading-'+key).fill(String(v));
    await q('measure').tap();
    assert.match(await q('pose-result').textContent(),/Within tolerance/);
    await q('example').tap();
    await q('example').tap();
    assert.equal(await q('reading-x').inputValue(),String(camera(meta.film.frames[168]).x));
    assert.match(await q('pose-result').textContent(),/Within tolerance/);
    await tab('graph');
    const before='sensitive-graph\nWidth = 2111.5\n',after=before.replace('2111','2711');
    for(const [i,text] of [before,after,after,before].entries())await file('graph-'+i,text);
    assert.match(await q('graph-result').textContent(),/2711.5.*\nReopened copy matches · restored copy matches/);
    await tab('speed');
    await file('capture-0',csv);
    assert.equal(await q('metrics').textContent(),'');
    await q('budget').selectOption('60');
    await file('capture-1',JSON.stringify({version:1,layers:[{layer:'Plan',width:640,height:360,intervalsMs:values.map(Number)}]}));
    assert.match(await q('timing-result').textContent(),/different clocks/);
    await file('capture-1','FrameTime\n25');
    assert.match(await q('timing-result').textContent(),/frame count.*Only the baseline/);
    await file('capture-1',csv.replace('44','32'));
    assert.match(await q('timing-result').textContent(),/P95 -12\.00 ms/);
    await tab('summary');
    const report=await download('report'),brief=await download('brief');
    for(const text of [report,brief])assert.doesNotMatch(text,/sensitive-|hidden-pc|2111\.5|2711\.5|marker|latitude/);
    const saved=JSON.parse(report);
    assert.equal(saved.nativeAcceptance,'unverified');
    assert.equal(saved.source.Shot,meta.files['Unreal/Stage/Shot.usda'].sha256);
    assert.equal(saved.extracted.layers.match,true);
    assert.equal(saved.extracted.maps.count,maps.length);
    assert.equal(saved.extracted.maps.match,true);
    assert.equal(saved.build.version,'5.9.0');
    assert.equal(saved.build.channel,'unknown');
    assert.equal(saved.camera.frame,168);
    assert.equal(saved.graph.restored,true);
    assert.equal(saved.timing[1].p95,32);
    assert.equal(saved.files['graph-0'],saved.files['graph-3']);
    assert.match(brief,/Unreal Specialist/);
    await tab('pose');await q('next').tap();await tab('summary');
    assert.equal(JSON.parse(await download('report')).camera,null);
    await page.reload();
    await q('reading-y').fill('17');
    await q('example').tap();
    await file('build',JSON.stringify({MajorVersion:5,MinorVersion:9,PatchVersion:0}));
    await q('build-result').getByText(/Clear earlier readings/).waitFor();
    await tab('summary');
    assert.equal(JSON.parse(await download('report')).build,null);
    assert.deepEqual(faults,[]);
  });
