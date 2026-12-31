import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {copyFile,mkdtemp,rm} from 'node:fs/promises';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createFilmRunner} from '../src/film-runner.mjs';
import {createReviewMedia} from '../src/review-media.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {blankTrims,defaultEditRate,limits,trimmed,trackWarning} from '../src/joins/timing.mjs';

test('two joins share a middle clip and honor its real remaining frames',()=>{
  const clips=[{start_ms:0,end_ms:333},{start_ms:333,end_ms:667},{start_ms:667,end_ms:1000}];
  const at=blankTrims(clips);
  assert.deepEqual(limits(clips,at,24,1),[5,5]);
  at[0]=[1,3];
  assert.deepEqual(limits(clips,at,24,1),[2,5]);
  at[1]=[2,1];
  const cut=trimmed(clips,at,24);
  assert.deepEqual(cut.shots.map(c=>[c.start_ms,c.end_ms,c.first,c.until]),[[0,292,0,7],[458,583,7,10],[708,1000,10,17]]);
  assert.deepEqual(limits(clips,at,24,0),[5,3]);
  for(const bad of [[[0,3],[3,0]],[[0,6],[0,0]],[[0,1.5],[0,0]],[[0,0],[-1,1]],[[0,0]],[[0,0],[1,2,3]]]){
    assert.equal(trimmed(clips,bad,24),undefined);
  }
  for(const rate of [24,30])for(const length of [100,101,132,166,208,799,800,1900,3284]){
    const shots=[{start_ms:0,end_ms:length},{start_ms:47,end_ms:47+length}];
    const [a,b]=limits(shots,[[0,0]],rate,0);
    assert.ok(trimmed(shots,[[a,b]],rate));
    assert.ok(!trimmed(shots,[[a+1,b]],rate));
    assert.ok(!trimmed(shots,[[a,b+1]],rate));
  }
});

function edit({store:{content:c,library},p}){
  function media(kind){
    const movie=kind==='video';
    const asset=library.save(null,{title:'Grain <set>',label:'Version one'},
      {id:uuid(),filename:movie?'frame.mp4':'clip.wav',kind,preview:movie?'video/mp4':'audio/wav',size:100,sha256:(movie?'9':'7').repeat(64)});
    library.pin(p,asset.assetId,asset.versionId);
    return asset;
  }
  const id=c.create(p,{title:'Rising',format:'portrait'}),video=media('video'),voice=media('audio');
  for(const start of ['0','1','0'])c.addClip(p,id,{start,end:String(Number(start)+1),versionId:video.versionId});
  c.setNarration(p,id,{versionId:voice.versionId});
  c.saveAudioCue(p,id,null,{kind:'effect',start:'0',end:'1',at:'1.5',level:'78',fadeIn:'0',fadeOut:'0.2',versionId:voice.versionId});
  const subtitle=end=>c.setCaptions(p,id,{label:'Chapter',language:'en',cues:'00:00.050 --> 00:0'+end+'.700\nOnly the date.'});
  subtitle(2);
  function input(){
    const {request,stamp,rate}=c.joins.open(p,id);
    return {request,stamp,rate,copyTracks:true,title:'Follow the look',trims:[[0,2],[1,0]]};
  }
  return {id,video,voice,subtitle,input,url:'/studio/projects/'+p+'/content/cuts/'+id+'/joins',save:data=>c.joins.save(p,id,data)};
}

test('a fresh trim copies the exact mix and captions, never the source discussion or later edits',async t=>{
  const ctx=await studio(t),{send,p,other,store:{content:c}}=ctx;
  const {id,input,save,url}=edit(ctx),source=c.details(p,id),data=input();
  assert.equal(data.rate,30);
  assert.equal((await send(url.replace(p,other))).status,404);
  assert.notEqual((await send(url,null,false)).status,200);
  const page=await send(url),html=await page.text();
  assert.equal(page.status,200);
  assert.ok(html.includes('Shape the cuts'));
  for(const text of ['Only the date.','<set>','frame.mp4','clip.wav','Secret ending.'])assert.ok(!html.includes(text));
  assert.equal((await send(url,{edit:'[]'})).status,400);
  assert.equal((await send(url,{edit:JSON.stringify(data),debug:'true'})).status,400);
  const res=await send(url,{edit:JSON.stringify(data)});
  assert.equal(res.status,303);
  const child=res.headers.get('location').split('/').at(-1).split('#')[0],after=c.details(p,child);
  assert.equal(after.cut.format,'portrait');
  assert.equal(after.cut.title,'Follow the look');
  assert.deepEqual(after.clips.map(s=>[s.start_ms,s.end_ms]),[[0,1000],[1067,1967],[0,1000]]);
  assert.equal(after.trims.parent.id,id);
  assert.deepEqual(after.captions,source.captions);
  assert.deepEqual(after.narration,source.narration);
  const {id:prior,...before}=source.audioCues[0],{id:newId,...now}=after.audioCues[0];
  assert.notEqual(prior,newId);
  assert.deepEqual(before,now);
  assert.deepEqual(c.details(p,id).clips,source.clips);
  c.trimClip(p,child,after.clips[0].id,{start:'0.2',end:'1'});
  assert.equal(save(data),child);
  assert.equal(c.details(p,child).clips[0].start_ms,200);
  assert.throws(()=>save({...data,copyTracks:false}),/different edit/);
  assert.throws(()=>c.joins.save(other,id,data),/different edit/);
  const pending=input();
  c.moveClip(p,id,source.clips[2].id,'up');
  assert.throws(()=>save(pending),/timeline changed/);
  assert.equal(save(data),child);
  assert.equal(c.list(p).length,2);
});

test('guard shortening past tracks, stale timing, pin changes and malformed edits',async t=>{
  const ctx=await studio(t),{p,store:{library,content:c}}=ctx;
  const {id,input,save,video,voice,subtitle}=edit(ctx);
  for(const change of [{copyTracks:'no'},{rate:24},{rate:60},{trims:[[0,0],[0,0]]},{trims:[[0,26],[7,0]]},
    {trims:[[0,1]]},{request:0},{mix:1},{stamp:'b'.repeat(64)},{trims:[[1,-1],[0,0]]}])assert.throws(()=>save({...input(),...change}));
  const old=input(),trims=[[9,9],[0,0]];
  assert.match(trackWarning(c.joins.open(p,id).tracks,2400),/caption/);
  assert.throws(()=>save({...old,trims}),/caption/);
  subtitle(1);
  assert.throws(()=>save(old),/timeline changed/);
  const pending=input();
  assert.throws(()=>save({...pending,trims}),/sound cue/);
  library.unpin(p,voice.versionId);
  assert.throws(()=>save(pending),/voice take/);
  assert.equal(c.list(p).length,1);
  const next=save({...pending,trims,copyTracks:false});
  const {narration,audioCues,captions}=c.details(p,next);
  assert.ok(!narration&&!captions&&!audioCues.length);
  const last=input();
  library.unpin(p,video.versionId);
  assert.throws(()=>save(last),/Pin every video/);
  assert.equal(c.list(p).length,2);
});


test('the rendered picture contains the selected frames, including a rounded-up in point',
  {skip:process.env.GAMEBRAIN_TEST_FFMPEG!=='1'},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'gb-trim-clock-'));
  t.after(()=>rm(temp,{recursive:true,force:true,maxRetries:3}));
  const movie=join(temp,'count.mp4'),prints=join(temp,'renders');
  const run=promisify(execFile),ffmpeg=process.env.GAMEBRAIN_FFMPEG??'ffmpeg';
  // Luma encodes the source frame. Decode a pixel from every rendered
  // picture so an omitted opening or padded ending fails the check.
  await run(ffmpeg,['-loglevel','error','-f','lavfi','-i','nullsrc=s=160x90:r=24:d=1,geq=lum=20+N*8:cb=128:cr=128',
    '-pix_fmt','yuv420p','-c:v','libx264','-threads','1',movie]);
  const frames=[0,1,2,3,4,5,6,11,12,13,17,18,19,20,21,22,23,16,17,18,19,20,21,22,23];
  const input={title:'Frame numbers',format:'landscape',frameRate:24,cutId:uuid(),
    clips:[[0,292],[458,583],[708,1000],[667,1000]].map(([start_ms,end_ms])=>
      ({filename:'count.mp4',version_id:'source',start_ms,end_ms}))};
  let work,result;
  const jobs={enqueue(job){return work={...job,status:'queued'}},claim:()=>work,finish(id,token,report){result=report}};
  const editor=createFilmRunner({jobs,scratchRoot:join(temp,'edit'),reviewMedia:createReviewMedia({storageDirectory:prints}),
    libraryFiles:{stageVideo:(clip,path)=>copyFile(movie,path)}});
  editor.queue({requestId:'c'.repeat(64),workspace:temp,taskId:uuid(),action:'render',input});
  await editor.stop();
  assert.equal(result?.status,'completed',result?.answer);
  assert.equal(result.data.frameCount,frames.length);
  const {stdout}=await run(ffmpeg,['-loglevel','error','-i',join(prints,result.data.preview.id),'-vf','extractplanes=y,crop=1:1:8:8',
    '-an','-f','rawvideo','-threads','1','pipe:1'],{encoding:'buffer'});
  assert.deepEqual([...stdout].map(v=>Math.round((v-20)/8)),frames);
});

test('the default rate keeps known rates and only suggests 24 for unambiguous frame trims',()=>{
  const clips=[{start_ms:0,end_ms:4708},{start_ms:292,end_ms:625}];
  assert.equal(defaultEditRate(clips),24);
  assert.equal(defaultEditRate(clips,30),30);
  for(const end_ms of [1000,333,434,1033,1055]){
    const shots=[{start_ms:0,end_ms}];
    assert.equal(defaultEditRate(shots),30);
    assert.equal(defaultEditRate(shots,24),24);
  }
  assert.equal(defaultEditRate([...clips,{start_ms:1,end_ms:500}]),30);
  assert.equal(defaultEditRate([]),30);
});
