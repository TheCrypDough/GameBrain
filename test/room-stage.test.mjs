import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {observatory} from '../src/rooms/practice.mjs';
import {addRoom,empty} from '../src/rooms/plan.mjs';
import {kitFiles} from '../src/rooms/kit.mjs';

const root='Unreal/Stage/';
const stage=(files,name)=>files[root+name+'.usda']?.toString();
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('an Unreal rehearsal has relative visual and collision stages sharing the exact camera layer',()=>{
  const plan=observatory();
  plan.name=plan.source=plan.walls[0].id='never-export';
  const files=kitFiles({plan,quality:'fast',time:'blue',stage:true});
  const manifest=JSON.parse(files['layout.json']);
  assert.ok(stage(files,'Walkthrough'));
  for(const layer of ['Walkthrough','Collision']){
    const text=stage(files,layer);
    assert.match(text,/defaultPrim = "Studio"/);
    assert.match(text,/metersPerUnit = 0\.01/);
    assert.match(text,/timeCodesPerSecond = 24/);
    assert.match(text,/endTimeCode = 287/);
    assert.match(text,/@\.\/Shot\.usda@/);
    assert.equal(text.includes('PhysicsCollisionAPI'),layer==='Collision');
  }
  assert.equal(stage(files,'Collision').match(/def Mesh /g).length,manifest.collision.primitives);
  assert.equal(stage(files,'Walkthrough').match(/def Mesh /g).length,manifest.geometry.primitives);
  assert.match(stage(files,'Walkthrough'),/UsdPreviewSurface/);
  assert.match(stage(files,'Shot'),/float focalLength.timeSamples/);
  assert.equal(stage(files,'Shot').match(/^\s*\d+:\s+/gm).length,576);
  assert.equal(Object.keys(files).filter(path=>path.endsWith('.png')).length,manifest.geometry.maps.length);
  for(const [path,bytes] of Object.entries(files)){
    assert.ok(!bytes.includes('never-export'));
    if(path==='layout.json')continue;
    assert.equal(manifest.files[path].sha256,hash(bytes));
    assert.equal(manifest.files[path].bytes,bytes.length);
  }
  assert.equal(manifest.stage.target,'5.9.0');
});

test('a static room needs one start camera, no maps in blockout and no extra files by default',()=>{
  const plan=empty();addRoom(plan,[2,3],[5,8]).roof=false;
  const data={plan,quality:'blockout',time:'afternoon'};
  const basic=kitFiles(data);
  assert.deepEqual(Object.keys(basic),['layout.glb','collision.glb','layout.json']);
  const files=kitFiles({...data,stage:true});
  assert.ok(!Object.keys(files).some(v=>v.endsWith('.png')));
  assert.match(stage(files,'Shot'),/def Camera "Walkthrough"/);
  assert.doesNotMatch(stage(files,'Shot'),/timeSamples/);
  assert.match(stage(files,'Walkthrough'),/endTimeCode = 0/);
  for(const name of ['layout.glb','collision.glb'])assert.equal(hash(files[name]),hash(basic[name]));
});

import {mkdtemp,mkdir,rename,rm,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';

const blender=process.env.GAMEBRAIN_TEST_BLENDER;
for(const measured of [false,true])test(measured?'OpenUSD reads the saved sky exposure in stops from both layers':
  'OpenUSD validates both layers and Blender independently resolves textures, cameras and lenses after relocation',
  {skip:!blender,timeout:120000},async t=>{
    const daylight={sun:null,fill:[1,1,1],exposure:Math.PI,turn:0,stops:-1.25};
    const files=measured?
      kitFiles({plan:{...observatory(),daylight},quality:'fast',time:'measured',stage:true}):
      kitFiles({plan:observatory(),quality:'full',time:'sunset',stage:true});
    const root=await mkdtemp(join(tmpdir(),'gb-usd-'));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
    const scratch=join(root,'original'),cwd=join(root,'moved study');
    for(const [path,content] of Object.entries(files)){
      const dest=join(scratch,path);
      await mkdir(dirname(dest),{recursive:true});
      await writeFile(dest,content);
    }
    await rename(scratch,cwd);
    const script=fileURLToPath(new URL('./check-room-stage.py',import.meta.url));
    const {stdout}=await promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec',
      '--python-exit-code','17','--python',script],{cwd,windowsHide:true,timeout:100000});
    assert.match(stdout,/OpenUSD validators/u);
    if(measured){
      assert.equal(stdout.match(/Checked measured exposure -1\.25/gu)?.length,2);
      return;
    }
    assert.match(stdout,/Checked geometry 288 frames 148 parts/);
    assert.match(stdout,/Checked collision 288 frames 67 parts/);
    assert.match(stdout,/Stone tangent frames and normal pixels match/);

  });
