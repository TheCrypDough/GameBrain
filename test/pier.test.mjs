import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {buffer} from 'node:stream/consumers';
import {promisify} from 'node:util';
import yauzl from 'yauzl';
import {studio} from './fixtures/scene-studio.mjs';
import {openHour} from '../src/first-hour.mjs';
import {createLayoutExporter} from '../src/rooms/export.mjs';
import {captions} from '../src/pier/miniature.mjs';

const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const name='One place at the pier.blend';

async function host(t,layoutExporter,tour=true){
  const {store,send}=await studio(t,{tour,sheetWorker:{},missionDispatch:false,layoutExporter});
  const path=openHour(store,'crossing');
  const {pathname,searchParams}=new URL(path,'http://localhost');
  const p=pathname.split('/')[3],key=searchParams.get('board');
  const link='/studio/projects/'+p+'/content/storyboards/'+key+'/1/reel/set';
  const withdraw=()=>{
    const {revision,decision}=store.chapterFilms.origin(p,key,1);
    store.manuscript.decide(p,{id:randomUUID(),revision,prior:decision,action:'withdraw'});
  };
  return {store,p,key,send,link,withdraw,view:async()=>await(await send(path)).text()};
}

test('the private example export needs the tour, current source, Blender and an explicit empty form',async t=>{
  let calls=0;
  const writer={pier:async({response,recheck})=>{recheck();calls++;response.end('ready')}};
  const off=await host(t,undefined);
  assert.doesNotMatch(await off.view(),/data-miniature-set/);
  assert.equal((await off.send(off.link,{})).status,409);
  const personal=await host(t,writer,false);
  assert.doesNotMatch(await personal.view(),/data-miniature-set/);
  assert.equal((await personal.send(personal.link,{})).status,404);
  const {send,view,link,p,withdraw}=await host(t,writer);
  assert.match(await view(),/data-miniature-set/);
  assert.equal((await send(link)).status,405);
  assert.notEqual((await send(link,{},false)).status,200);
  assert.equal((await send(link,{},true,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(link,{path:'other'})).status,400);
  assert.equal((await send(link+'?script=other',{})).status,400);
  assert.equal((await send(link.replace(p,randomUUID()),{})).status,404);
  assert.equal(calls,0);
  assert.equal(await(await send(link,{})).text(),'ready');
  withdraw();
  assert.doesNotMatch(await view(),/data-miniature-set/);
  assert.equal((await send(link,{})).status,404);
  assert.equal(calls,1);
});

test('a withdrawal during the export prevents delivery',async t=>{
  const start=Promise.withResolvers(),resume=Promise.withResolvers();
  const {send,link,withdraw}=await host(t,{pier:async({recheck,response})=>{
    start.resolve();await resume.promise;recheck();response.end('unexpected');
  }});
  const pending=send(link,{});
  await start.promise;
  try{withdraw()}finally{resume.resolve()}
  assert.equal((await pending).status,404);
});

async function space(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-pier-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  return dir;
}

test('a missing native executable releases the slot and leaves no work folders',async t=>{
  const scratchRoot=await space(t);
  const exporter=createLayoutExporter({scratchRoot,executable:join(scratchRoot,'unavailable')});
  const {send,link}=await host(t,exporter);
  for(let i=0;i<2;i++){
    const reply=await send(link,{});
    assert.equal(reply.status,409);
    const message=await reply.text();
    assert.ok(!message.includes(scratchRoot));
    assert.match(message,/Check Blender/);
  }
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('the extracted set opens alone and keeps all three cameras, editable passengers and the packed sound',
  {skip:!blender,timeout:180000},async t=>{
  const scratchRoot=await space(t),destination=await space(t);
  const exporter=createLayoutExporter({executable:blender,scratchRoot});
  const {send,link,store,key,p}=await host(t,exporter);
  const response=await send(link,{});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'application/zip');
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.get('content-disposition'),'attachment; filename="One-place-at-the-pier.zip"');
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      assert.ok(!files.has(entry.fileName));
      files.set(entry.fileName,await buffer(await zip.openReadStreamPromise(entry)));
    }
  }finally{zip.close()}
  assert.deepEqual([...files.keys()].sort(),[name,'Sound.vtt','Start here.md']);
  assert.match(files.get('Start here.md').toString(),/121 and 127/);
  assert.equal(files.get('Sound.vtt').toString(),captions);
  const scene=files.get(name);
  assert.equal(scene.subarray(0,7).toString(),'BLENDER');
  for(const fragment of [scratchRoot,process.cwd(),process.env.USERPROFILE,process.env.HOME,'/tmp/','gb-pier-','Private book','Secret ending.']){
    if(fragment&&fragment.length>2)assert.ok(!scene.includes(fragment),'Unexpected local data');
  }
  await writeFile(join(destination,'Relocated.blend'),scene,{flag:'wx'});
  const {stdout}=await promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec','--threads','2',
    'Relocated.blend','--python-exit-code','1','--python-expr',inspect],{cwd:destination,timeout:40000,windowsHide:true});
  assert.match(stdout,/Pier verified/);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(store.chapterReels.history(p,key),[]);
  assert.deepEqual(store.library.videoSources(p),[]);
});

const inspect=`
import bpy, hashlib
from pathlib import Path
s=bpy.context.scene
assert (s.frame_start,s.frame_end,s.render.fps,s.render.fps_base)==(0,155,24,1)
assert [m.frame for m in sorted(s.timeline_markers,key=lambda m:m.frame)]==[0,48,120]
assert len([o for o in s.objects if o.name.startswith('Passenger ')])==20
assert len([o for o in s.objects if o.type=='CAMERA'])==3
for frame in range(156):
    s.frame_set(frame)
    assert s.camera.name.startswith('01' if frame<48 else '02' if frame<120 else '03')
assert 'F127' in bpy.data.texts['Start here'].as_string()
assert all(not t.use_module for t in bpy.data.texts)
assert not bpy.data.libraries
assert not Path('miniature.mp4').exists()
assert set(bpy.utils.blend_paths(absolute=False,packed=True))=={'//miniature.mp4'}
track=bpy.data.sounds[0]
assert hashlib.sha256(track.packed_file.data).hexdigest()=='c6e8d83d495b6dc865e67e8faa486c1b421403b5bfbc6bb57573983497864d72'
print("Pier verified")
`;
