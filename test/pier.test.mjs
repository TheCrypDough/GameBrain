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
import {captions as clockCues} from '../src/tide-clock/miniature.mjs';

const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const name='One place at the pier.blend';

async function host(t,layoutExporter,tour=true,mode='crossing'){
  const {store,send}=await studio(t,{tour,sheetWorker:{},missionDispatch:false,layoutExporter});
  const path=openHour(store,mode);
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
  await openRelocated(t,{mode:'crossing',name,filename:'One-place-at-the-pier.zip',captions,lesson:/121 and 127/,
    inspect,verified:/Pier verified/});
});

test('the relocated opening has three cameras, a hand following the key and the whole soundtrack',
  {skip:!blender,timeout:180000},async t=>{
  await openRelocated(t,{mode:'opening',name:'One turn.blend',filename:'One-turn.zip',captions:clockCues,
    lesson:/183, 199 and 204/,inspect:inspectClock,verified:/Clock verified/});
});

async function openRelocated(t,{mode,name,filename,captions,lesson,inspect,verified}){
  const scratchRoot=await space(t),destination=await space(t);
  const exporter=createLayoutExporter({executable:blender,scratchRoot});
  const {send,link,store,key,p}=await host(t,exporter,true,mode);
  const response=await send(link,{});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'application/zip');
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.get('content-disposition'),'attachment; filename="'+filename+'"');
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      assert.ok(!files.has(entry.fileName));
      files.set(entry.fileName,await buffer(await zip.openReadStreamPromise(entry)));
    }
  }finally{zip.close()}
  assert.deepEqual([...files.keys()].sort(),[name,'Sound.vtt','Start here.md']);
  assert.match(files.get('Start here.md').toString(),lesson);
  assert.equal(files.get('Sound.vtt').toString(),captions);
  const scene=files.get(name);
  assert.equal(scene.subarray(0,7).toString(),'BLENDER');
  for(const fragment of [scratchRoot,process.cwd(),process.env.USERPROFILE,process.env.HOME,'/tmp/','gb-pier-','Private book','Secret ending.']){
    if(fragment&&fragment.length>2)assert.ok(!scene.includes(fragment),'Unexpected local data');
  }
  await writeFile(join(destination,'Relocated.blend'),scene,{flag:'wx'});
  const {stdout}=await promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec','--threads','2',
    'Relocated.blend','--python-exit-code','1','--python-expr',inspect],{cwd:destination,timeout:40000,windowsHide:true});
  assert.match(stdout,verified);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(store.chapterReels.history(p,key),[]);
  assert.deepEqual(store.library.videoSources(p),[]);
}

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

const inspectClock=`
import bpy, hashlib
from pathlib import Path
s=bpy.context.scene
assert (s.frame_start,s.frame_end,s.render.fps,s.render.fps_base)==(0,227,24,1)
assert (s.render.resolution_x,s.render.resolution_y,s.render.resolution_percentage)==(1920,1080,100)
assert [m.frame for m in sorted(s.timeline_markers,key=lambda m:m.frame)]==[0,72,168]
assert len([o for o in s.objects if o.type=='CAMERA'])==3
assert s.objects["Kept alive"].parent.name=="The keeper's chair"
assert 'F199' in bpy.data.texts['Start here'].as_string()
assert all(not t.use_module for t in bpy.data.texts)
assert not bpy.data.libraries
assert not Path("miniature.mp4").exists()
assert set(bpy.utils.blend_paths(absolute=False,packed=True))=={'//miniature.mp4'}
assert hashlib.sha256(bpy.data.sounds[0].packed_file.data).hexdigest()=='642d5500061f6ce6a11d1e9b1cd5c00db6f61fcc32051bb6f2012763ee388d6a'
editor=s.sequence_editor
strips=editor.strips if hasattr(editor,'strips') else editor.sequences
strip=strips[0]
start=strip.content_start if hasattr(strip,"content_start") else strip.frame_start
assert start==0 and not strip.mute and not s.render.use_sequencer
duration=strip.duration if hasattr(strip,'duration') else strip.frame_final_duration
assert duration==228
key=s.objects["03 • Winding key"]
hand=s.objects["03 • A hand on the key"]
finger=s.objects["Index • 2"]
assert finger.parent.parent==hand
samples={}
for f in range(228):
    s.frame_set(f)
    assert s.camera.name.startswith("01" if f<72 else "02" if f<168 else "03")
    samples[f]=(key.rotation_euler.y,hand.location.x,finger.rotation_euler.y,hand.rotation_euler.y)
assert samples[183][0]<samples[188][0]<samples[191][0]
assert samples[183][1]>samples[188][1]>samples[195][1]
assert samples[183][2]>samples[188][2]>samples[196][2]
assert samples[204][0]>samples[204][3]>samples[199][3]
print("Clock verified")
`;
