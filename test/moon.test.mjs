import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdtemp,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {buffer} from 'node:stream/consumers';
import {promisify} from 'node:util';
import yauzl from 'yauzl';
import {studio} from './fixtures/scene-studio.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLayoutExporter} from '../src/rooms/export.mjs';
import {moonBoard} from '../src/moon/study.mjs';
import {harbor,lanternTake} from '../src/moon/lantern.mjs';

const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const id=moonBoard.id;
const path=fileURLToPath(new URL('../src/moon/moon.mp4',import.meta.url));

// For the route tests, retain the silent original with a synthetic receipt.
// The native export test prints all three movies with the real film printer.
const fakePrinter={ready:true,async chapter({job,save}){
  const {plan,stamp}=job;
  const report={version:1,status:'verified',closed:true,stamp,frames:plan.frames,fps:24,
    runtime:'FFmpeg',budget:1,elapsed:1,bytes:(await stat(path)).size};
  if(plan.quality)Object.assign(report,{version:2,quality:plan.quality});
  return save({path,filename:'exercise.mp4'},report);
}};

async function space(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-paper-moon-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  return dir;
}

async function host(t,layoutExporter,filmPrinter=fakePrinter){
  const storageDirectory=await space(t);
  const libraryFiles=createLibraryFiles({storageDirectory});
  const {store,send}=await studio(t,{tour:true,layoutExporter,filmPrinter,libraryFiles,sheetWorker:{},missionDispatch:false});
  const result=await send('/studio/tour/moon',{});
  assert.equal(result.status,303);
  const base=result.headers.get('location').split('?')[0],p=base.split('/')[3],link=base+'/workshop';
  const [main,solo]=store.chapterReels.history(p,id);
  const [movie,thread,snip]=store.library.moon.existing(p);
  const view=async ({versionId})=>(await send(base+'?print='+versionId)).text();
  const fields={still1:'clip:'+movie.versionId,still2:'clip:'+movie.versionId,still3:'clip:'+movie.versionId,
    from1:'0',from2:'30',from3:'105',cue1:thread.versionId,at1:'29',level1:'28',cue2:snip.versionId,at2:'74',level2:'63'};
  async function edit(changes={}){
    const result=await send(base+'/render',{...fields,...changes});
    assert.equal(result.status,303);
    return store.chapterReels.get(p,id,new URL(result.headers.get('location'),'http://localhost').searchParams.get('print'));
  }
  return {store,send,p,link,view,edit,main,solo,thread,snip,storageDirectory};
}

test('the playable tour opens a draft and returns to the rewrite with the same three films',async t=>{
  let calls=0;
  const {send,store,p,main}=await host(t,{},{
    ready:true,chapter(job){calls++;return fakePrinter.chapter(job)}
  });
  assert.equal(calls,2);
  assert.deepEqual(store.storyLab.list(p),[]);
  const open=async()=>{
    const response=await send('/studio/tour/light',{});
    assert.equal(response.status,303);
    return response.headers.get('location');
  };
  const link=await open();
  assert.equal(calls,4);
  assert.equal(await open(),link);
  const films=harbor.map(({board})=>store.chapterReels.history(p,board.id)[0]);
  assert.equal(link,'/studio/projects/'+p+'/story-lab/'+lanternTake+'/screen?board='+id+
    '&version='+main.versionId+'&frame=164&endingA='+films[0].versionId+'&endingB='+films[1].versionId);
  const screen=await send(link);
  assert.equal(screen.status,200);
  const html=await screen.text();
  const edits=[...html.matchAll(/href="([^"]+\/1\/reel\?print=[^"]+#film)" target="_blank" rel="noopener"/gu)];
  assert.deepEqual(edits.map(pair=>pair[1]),[main,...films].map(({versionId},i)=>
    '/studio/projects/'+p+'/content/storyboards/'+[id,...harbor.map(h=>h.board.id)][i]+'/1/reel?print='+versionId+'#film'));
  const lab=store.storyLab;
  const first=lab.open(p,lanternTake);
  assert.equal(first.status,'draft');
  assert.equal(first.scene.film,'right');
  const next=lab.save(p,{id:randomUUID(),parent:first.id,fact:null,
    scene:{...first.scene,film:'left',line:'Mum took the long way round.'}});
  const again=await open();
  assert.equal(again,link.replace(first.id,next.id));
  assert.equal((await send(again)).status,200);
  assert.equal((await send(link)).status,409);
  assert.deepEqual(lab.open(p,next.id),next);
  assert.equal(lab.history(p,first.id).length,2);
  assert.equal(store.missions.list(p,5).length,0);
  store.library.unpin(p,films[0].versionId);
  assert.equal((await send('/studio/tour/light',{})).status,409);
  assert.equal((await send(again)).status,409);
  assert.equal(calls,4);
});

test('each harbor set follows its saved sound edit and rejects replacement sources and displaced footage',async t=>{
  const plans=[];
  const {store,send,p,storageDirectory}=await host(t,{moon:async({plan,recheck,response})=>{
    recheck();plans.push(plan);response.end();
  }});
  assert.equal((await send('/studio/tour/light',{})).status,303);
  for(const [i,{key,board}] of harbor.entries()){
    const base='/studio/projects/'+p+'/content/storyboards/'+board.id+'/1/reel';
    const [original]=store.chapterReels.history(p,board.id);
    const [movie,eye,,boat]=store.library.moon.branches[i].existing(p);
    const [other,sound]=store.library.moon.branches[1-i].existing(p);
    const edit=async(fields={})=>{
      const clip='clip:'+movie.versionId;
      const res=await send(base+'/render',{still1:clip,still2:clip,still3:clip,from1:'0',from2:'24',from3:'60',
        cue1:eye.versionId,at1:'23',level1:'59',cue3:boat.versionId,at3:'82',level3:'71',...fields});
      assert.equal(res.status,303);
      return new URL(res.headers.get('location'),'http://localhost').searchParams.get('print');
    };
    for(const change of [{from2:'8'},{still2:'clip:'+other.versionId},{cue1:sound.versionId},{sound1:'on'}]){
      const version=await edit(change);
      assert.doesNotMatch(await (await send(base+'?print='+version)).text(),/Get Blender set/);
      assert.equal((await send(base+'/workshop',{version})).status,409);
    }
    for(const version of [original.versionId,await edit()]){
      assert.match(await (await send(base+'?print='+version)).text(),/Get Blender set/);
      assert.equal((await send(base+'/workshop',{version})).status,200);
    }
    const full={at:0,level:100};
    assert.deepEqual(plans.splice(0),[
      {ending:key,eye:full,window:full,boat:full},
      {ending:key,eye:{at:23,level:59},window:{at:0,level:0},boat:{at:82,level:71}}
    ]);
  }
  const source=store.library.moon.branches[1].existing(p)[2];
  await writeFile(join(storageDirectory,source.versionId),'altered',{flag:'r+'});
  assert.equal((await send('/studio/tour/light',{})).status,409);
  assert.deepEqual(plans,[]);
});

test('only the saved paper moon cut and its original sounds can set the Blender controls',async t=>{
  const plans=[];
  const h=await host(t,{moon:async({plan,recheck,response})=>{
    recheck();plans.push(plan);response.end();
  }});
  const {send,link,view,edit,main,solo,thread,snip}=h;
  const fields={version:main.versionId};
  assert.match(await view(main),/Get Blender set/);
  assert.notEqual((await send(link,fields,false)).status,200);
  assert.equal((await send(link,fields,true,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(link)).status,405);
  assert.equal((await send(link,{...fields,level:'23'})).status,400);
  assert.equal((await send(link,{version:snip.versionId})).status,409);
  for(const choice of [{from1:'3'},{sound1:'on'},{cue1:snip.versionId},{cue3:thread.versionId,at3:'1',level3:'77'}]){
    const film=await edit(choice);
    assert.doesNotMatch(await view(film),/Get Blender set/);
    assert.equal((await send(link,{version:film.versionId})).status,409);
  }
  const custom=await edit();
  for(const film of [main,solo,custom]){
    assert.match(await view(film),/Get Blender set/);
    assert.equal((await send(link,{version:film.versionId})).status,200);
  }
  assert.deepEqual(plans,[
    {thread:{at:4,level:56},snip:{at:41,level:85}},
    {thread:{at:4,level:0},snip:{at:41,level:85}},
    {thread:{at:29,level:28},snip:{at:74,level:63}}
  ]);
  h.store.library.unpin(h.p,thread.versionId);
  assert.doesNotMatch(await view(solo),/Get Blender set/);
  assert.equal((await send(link,{version:solo.versionId})).status,409);
  assert.equal(plans.length,3);
});

test('an altered Library file stops the export before Blender starts, even for a muted sound',async t=>{
  let calls=0;
  const {store,storageDirectory,send,link,p,main,solo,thread}=await host(t,{moon:({response})=>{calls++;response.end()}});
  assert.equal(store.chapterReels.history(p,id).length,2);
  await writeFile(join(storageDirectory,main.versionId),'short copy',{flag:'r+'});
  assert.equal((await send(link,{version:main.versionId})).status,409);
  await writeFile(join(storageDirectory,thread.versionId),'changed',{flag:'r+'});
  assert.equal((await send(link,{version:solo.versionId})).status,409);
  assert.equal(calls,0);
});

test('Blender is optional and a withdrawn pin invalidates an in-flight set',async t=>{
  const disabled=await host(t,{});
  assert.doesNotMatch(await disabled.view(disabled.main),/Get Blender set/);
  assert.equal((await disabled.send(disabled.link,{version:disabled.main.versionId})).status,409);
  const start=Promise.withResolvers(),resume=Promise.withResolvers();
  const {store,p,send,link,main,view}=await host(t,{moon:async({recheck,response})=>{
    start.resolve();await resume.promise;recheck();response.end('unexpected');
  }});
  const pending=send(link,{version:main.versionId});
  await Promise.race([start.promise,pending.then(()=>assert.fail('No export'))]);
  try{store.library.unpin(p,main.versionId)}finally{resume.resolve()}
  assert.equal((await pending).status,409);
  assert.doesNotMatch(await view(main),/Get Blender set/);
});

test('relocated Blender files recover a muted cue and the last possible start in each shot',
  {skip:!blender||!browser||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:180000},async t=>{
    const scratchRoot=await space(t);
    const exporter=createLayoutExporter({executable:blender,scratchRoot});
    const printer=createFilmPrinter({enabled:true,browser,scratchRoot:await space(t)});
    const {send,link,store,p,edit,solo}=await host(t,exporter,printer);
    const custom=await edit();
    const history=store.chapterReels.history(p,id);
    assert.equal(history.length,3);
    for(const [film,starts,levels] of [[solo,[4,71],[0,85]],[custom,[29,104],[28,63]]]){
      const response=await send(link,{version:film.versionId});
      assert.equal(response.status,200);
      assert.equal(response.headers.get('content-type'),'application/zip');
      assert.equal(response.headers.get('cache-control'),'no-store');
      assert.equal(response.headers.get('content-disposition'),'attachment; filename="Thread-of-Hope.zip"');
      const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
      const files=new Map();
      try{
        for await(const entry of zip.eachEntry()){
          assert.ok(!files.has(entry.fileName));
          files.set(entry.fileName,await buffer(await zip.openReadStreamPromise(entry)));
        }
      }finally{zip.close()}
      assert.deepEqual([...files.keys()].sort(),['Start here.md','Thread of Hope.blend']);
      const guide=files.get('Start here.md').toString();
      assert.match(guide,film===solo?/Cotton and paper is muted/:/frame 29, set to 28%/);
      const scene=files.get('Thread of Hope.blend');
      assert.equal(scene.subarray(0,7).toString(),'BLENDER');
      for(const text of [scratchRoot,process.cwd(),process.env.USERPROFILE,process.env.HOME,'/tmp/','gb-paper-moon-',p,
        film.versionId,'Private book','Secret ending.']){
        if(text&&text.length>2)assert.ok(!scene.includes(text)&&!guide.includes(text),'Unexpected local data');
      }
      const destination=await space(t);
      await writeFile(join(destination,'Moved.blend'),scene,{flag:'wx'});
      const inspect='starts='+JSON.stringify(starts)+'\nlevels='+JSON.stringify(levels)+'\n'+sceneCheck;
      const {stdout}=await promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec','--threads','2',
        'Moved.blend','--python-exit-code','1','--python-expr',inspect],{cwd:destination,timeout:40000,windowsHide:true});
      assert.match(stdout,/Paper moon verified/);
      assert.deepEqual(await readdir(scratchRoot),[]);
    }
    assert.deepEqual(store.chapterReels.history(p,id),history);
  });

const sceneCheck=`
import bpy
s = bpy.context.scene
assert (s.frame_start,s.frame_end,s.render.fps,s.render.fps_base) == (0,164,24,1.)
assert not bpy.data.libraries
assert [m.frame for m in sorted(s.timeline_markers,key=lambda m:m.frame) if m.camera]==[0,30,105]
assert s['Blade contact']==72
assert list(s['Sound starts'])==starts and list(s['Levels (%)'])==levels
assert set(bpy.utils.blend_paths(absolute=False,packed=True))=={'//thread.wav','//scissors.wav'}
editor=s.sequence_editor
strips=editor.strips if hasattr(editor,'strips') else editor.sequences
assert len(strips)==2
for i,track in enumerate(sorted(strips,key=lambda x:x.channel)):
    assert track.sound.packed_file
    first=track.left_handle if hasattr(track,'left_handle') else track.frame_final_start
    last=track.right_handle if hasattr(track,'right_handle') else track.frame_final_end
    assert first==starts[i]
    assert last==min(first+[20,4][i],[30,105][i])
    assert (levels[i]==0)==track.mute
    if levels[i]:assert abs(levels[i]/100-track.volume)<.00001
assert bpy.data.texts['Start here'].as_string().startswith('Thread of Hope')
print('Paper moon verified')
`;
