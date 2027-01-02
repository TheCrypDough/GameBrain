import {test} from 'node:test';
import {pathToFileURL} from 'node:url';
import {followPoints} from '../src/bloodshot/follow.mjs';
import {divergence} from '../src/bloodshot/track-review.mjs';
import {correctPath} from '../src/bloodshot/detail-path.mjs';
import assert from 'node:assert/strict';
import {repeatedAction} from '../src/assembly/plan.mjs';
import {alternatives,combineShots} from '../src/assembly/combine.mjs';
import {differences} from '../src/assembly/differences.mjs';
import {createHash,randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {studioWorkReview} from '../src/creative-review.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {gradePixels,colorCube} from '../src/look/grade.mjs';
import {shotLook} from '../src/bloodshot/shot-color.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {previewHost} from '../src/bloodshot/host.mjs';
import {motionTools} from '../src/bloodshot/direct.mjs';
import {observatory} from '../src/rooms/practice.mjs';
import {createBloodshotPreview,previewFrames} from '../src/bloodshot/preview.mjs';
import {validZone,coversZone,clearSpot,imagePoint} from '../src/bloodshot/lettering-zone.mjs';
import {timing,movement,moveWords} from '../src/bloodshot/lettering-motion.mjs';
import {titleProject} from '../src/bloodshot/lettering-package.mjs';
import {captionRange,checkCards,sidecar} from '../src/bloodshot/lettering.mjs';
import {actionWindow,timingTrial} from '../src/bloodshot/print-window.mjs';
import {tryNative} from './fixtures/native-print.mjs';
import {portableTitles} from './fixtures/saved-titles.mjs';
import {portablePrint} from './fixtures/saved-print.mjs';
import {openZip,previewSettings} from './fixtures/bloodshot.mjs';
import {readdir,mkdtemp,realpath,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {studio,extract} from './fixtures/scene-studio.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {readParts} from '../src/bloodshot/local-open.mjs';
import {orderProjects,orderWindow} from '../src/bloodshot/order.mjs';
import {compareReturn} from '../src/bloodshot/return.mjs';
import {assembleCut,cutPlan,sourceFrames,sourceList} from '../src/bloodshot/project.mjs';

const ff=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const bin=process.env.GAMEBRAIN_TEST_BLOODSHOT;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const run=promisify(execFile);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('project v1 keeps the complete edit clock and refuses an overrun instead of silently clamping the cut',()=>{
  const a={id:'one',preview:'video/mp4'};
  const sources=sourceList([a,a]);
  assert.equal(sources.size,1);
  const clips=Array.from({length:4},()=>({version_id:a.id,start_ms:0,end_ms:140}));
  const recipe={format:'portrait',clips};
  const plan=cutPlan(recipe,24);
  assert.deepEqual(plan.size,[720,1280]);
  assert.equal(plan.exact,false);
  assert.equal(plan.frames,14);
  assert.deepEqual(plan.timeline.map(r=>r.at),[0,3,7,10]);
  sources.get(a.id).frames=3;
  assert.throws(()=>assembleCut(recipe,24,sources),/Shot 2/);
  sources.get(a.id).frames=4;
  const parsed=JSON.parse(assembleCut(recipe,24,sources).documents['cut.json']);
  assert.deepEqual(parsed.media,{source01:'media/source01.mp4'});
  assert.deepEqual(parsed.clips.map(c=>c.duration),[3,4,3,4]);
  assert.throws(()=>sourceList([{...a,preview:'text/html'}]));
});

async function cut(t,executable,moving=false,signalDuration=5,extend=()=>({})){
  const dir=await realpath(await mkdtemp(join(tmpdir(),'gb-bloodshot-')));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const libraryFiles=createLibraryFiles({storageDirectory:dir});
  const scratchRoot=join(dir,'previews');
  const bloodshotPreview=createBloodshotPreview({libraryFiles,scratchRoot,...previewSettings,executable});
  const {playableClip,cameraFit}=motionTools({libraryFiles,scratchRoot,...previewSettings,executable});
  const host=await studio(t,{libraryFiles,bloodshotPreview,playableClip,cameraFit,environmentScratchRoot:scratchRoot,...extend(dir)});
  const {store:{library,content},p,send}=host;
  async function source(name,inputs,output,seconds,type='video'){
    const file=join(dir,name);
    await run('ffmpeg',['-v','error','-nostdin',...inputs,'-t',String(seconds),...output,'-threads','2',file]);
    const bytes=await readFile(file);
    const {assetId,versionId}=library.save(null,{title:name.split('-')[0],label:'Take one'},
      {id:uuid(),filename:name,kind:type,preview:type==='video'?'video/mp4':'audio/wav',size:bytes.length,sha256:hash(bytes)});
    await writeFile(join(dir,versionId),bytes);
    library.pin(p,assetId,versionId);
    return versionId;
  }
  const picture=['-c:v','libx264','-pix_fmt','yuv420p','-g','12'];
  const tone=['-f','lavfi','-i','sine=frequency=650:sample_rate=48000'];
  const pictureInput=moving?['-f','lavfi','-i','color=size=640x360:color=0x142c2a:rate=24',
      '-f','lavfi','-i','smptebars=size=150x122:rate=24',...tone,
      '-filter_complex','[1:v]drawgrid=w=17:h=21:t=2:c=white@.72[labels];[0:v][labels]overlay=80+t*96:100+t*24']:
    ['-f','lavfi','-i','testsrc2=size=320x180:rate=24',...tone];
  const a=await source('Signal-private.mp4',pictureInput,[...picture,'-c:a','aac'],signalDuration);
  const b=await source('Shore-private.mp4',['-f','lavfi','-i','color=c=0x24629c:size=320x180:rate=24'],picture,4);
  const sound=await source('Pulse-private.wav',tone,['-c:a','pcm_s16le'],1.55,'audio');
  const id=content.create(p,{title:'A signal from shore',format:'landscape'});
  for(const [versionId,start,end] of [[a,'0','2'],[b,'0.5','3.5'],[a,'2','3.5']])
    content.addClip(p,id,{versionId,start,end});
  content.setNarration(p,id,{versionId:sound});
  content.saveAudioCue(p,id,null,{versionId:sound,kind:'effect',start:'0.25',end:'1.25',at:'5',level:'40',fadeIn:'0.125',fadeOut:'0.25'});
  content.setCaptions(p,id,{label:'A private subtitle',language:'en',cues:'00:05.000 --> 00:06.200\nAnswer twice.'});
  const path='/studio/projects/'+p+'/content/cuts/'+id;
  const route=path+'/bloodshot';
  async function offer(){
    const response=await send(route+'?rate=24');
    assert.equal(response.status,200);
    const value=/name="stamp" value="([0-9a-f]{64})"/u.exec(await response.text());
    return {stamp:value[1],rate:'24'};
  }
  return {...host,content,id,dir,a,b,sound,path,route,offer,libraryFiles,scratchRoot};
}


async function readyToScreen(t){
  const {createReviewMedia}=await import('../src/review-media.mjs');
  const {createMissionWorker}=await import('../src/mission-worker.mjs');
  const {createProductionRunner}=await import('../src/production-runner.mjs');
  const {createFilmRunner,ffmpegSpecialist}=await import('../src/film-runner.mjs');
  let reviewMedia;
  const host=await cut(t,undefined,false,5,dir=>{
    reviewMedia=createReviewMedia({storageDirectory:join(dir,'review')});
    return {reviewMedia};
  });
  const {store:{missions,ffmpegJobs},p,dir,libraryFiles,path,send,content,id}=host;
  const ffmpeg=createFilmRunner({jobs:ffmpegJobs,scratchRoot:join(dir,'editor'),libraryFiles,reviewMedia});
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},ffmpeg});
  t.after(()=>runner.stop());
  missions.saveScope(p,{workspace:dir,mode:'mission',actions:['render'],agentIds:[ffmpegSpecialist.id]});
  const base='/studio/projects/'+p;
  const shelf=base+'/content?cut='+id;
  assert.match(await (await send(shelf)).text(),/data-cut-render/u);
  const proposal=await send(path+'/render',{frameRate:'24'});
  assert.equal(proposal.status,303);
  const task=proposal.headers.get('location').split('/').pop();
  let now=Date.now();
  const worker=createMissionWorker({missions,runner,clock:()=>now});
  async function complete(id){
    missions.authorize(p,id,'mission',missions.details(p,id).reviewKey);
    assert.equal(await worker.tick(),true);
    await runner.stop();
    now+=4000;
    await worker.tick();
  }
  await complete(task);
  const [film]=content.renders(p,id);
  assert.ok(film,JSON.stringify(missions.details(p,task).tasks.map(x=>x.answer)));
  const fields={render:film.id,sha256:film.preview.sha256,preview:film.preview.id,stamp:content.shelf(p,id).stamp,
    label:'An answer at dusk',notes:'Wait for the second flash.',use:'private'};
  return {...host,base,shelf,fields,film,reviewMedia,complete};
}

test('screen notes follow the encoded picture at rounded joins and the last displayed frame',async()=>{
  const {screenedMoment,pictureDuration,samePicture}=await import('../src/review-copy/moment.mjs');
  const clips=[{start_ms:0,end_ms:400},{start_ms:125,end_ms:525},{start_ms:750,end_ms:1150}];
  const clock={clips,frameRate:24};
  assert.equal(screenedMoment(clock,410).clip,1);
  assert.deepEqual(screenedMoment(clock,417),{clip:2,sourceMs:125,focus:{rate:24,frame:10,offset:0}});
  assert.deepEqual(screenedMoment(clock,792),{clip:3,sourceMs:750,focus:{rate:24,frame:19,offset:0}});
  assert.equal(screenedMoment(clock,1230),undefined);
  assert.equal(pictureDuration(clock),1208);
  assert.equal(screenedMoment(clock,1207).sourceMs,1149);
  assert.equal(screenedMoment(clock,1208),undefined);
  assert.equal(screenedMoment({clips},410).sourceMs,135);
  assert.equal(samePicture(clips,[...clips].reverse()),false);
  assert.equal(samePicture(clips,clips),true);
});

test('a returned screening mark opens the second A on the copied timeline and never migrates to a changed edit',
  {skip:!ff||!chrome,timeout:85000},async t=>{
    const {filmSource}=await import('../src/review-copy/reply.mjs');
    const {store,p,origin,send,base,other,id,content,path,accessKey,fields,film,complete}=await readyToScreen(t);
    assert.equal((await send(path+'/screening',fields)).status,303);
    const [entry]=store.comparisonRevisions(p);
    const source=filmSource(entry.id,store.revisionPreview(p,entry.id));
    const reply=JSON.stringify({format:'gamebrain-feedback-1',source,key:uuid().replaceAll('-',''),
      ms:5250,captions:true,muted:true,observation:'I only saw the second signal.'});
    const saved=await send(base+'/revisions/'+entry.id+'/review-copy/save',{reply});
    assert.equal(saved.status,303);
    const here=saved.headers.get('location'),note=here.split('note=')[1];
    const edit=base+'/content?note='+note;
    const before=content.recipe(p,id),third=before.clips[2];
    content.trimClip(p,id,before.clips[0].id,{start:'0',end:'1.9'});
    const changed=content.recipe(p,id);
    assert.equal((await send(edit.replace(p,other),{intent:'copy'})).status,409);
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(8000);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+here);
    await page.locator('[data-revise-mark]').tap();
    await page.waitForURL(origin+edit);
    assert.match(await page.locator('main').innerText(),/Clip 3 at 2.250 s/u);
    await page.locator('[data-copy-mark] button').tap();
    await page.locator('[data-screened-mark]').waitFor();
    const copy=content.screeningCopy(p,note),path2=base+'/content/cuts/'+copy;
    assert.notEqual(id,copy);
    assert.equal(page.url(),origin+path2);
    const result=content.recipe(p,copy);
    assert.deepEqual(result.clips.map(c=>c.end_ms),[2000,3500,3500]);
    assert.equal(result.clips[2].version_id,third.version_id);
    assert.deepEqual(result.captions,before.captions);
    assert.deepEqual(result.narration,before.narration);
    assert.deepEqual(result.audioCues.map(({id,...c})=>c),before.audioCues.map(({id,...c})=>c));
    const go=page.locator('[data-edit-mark]');
    const address=await go.getAttribute('href');
    assert.equal(address,path2+'/bloodshot?rate=24#shot-2-250-'+content.shelf(p,copy).stamp);
    await go.tap();
    await page.waitForURL(origin+address);
    await page.locator('[data-bs-shot][aria-pressed=true]').waitFor();
    assert.equal(await page.locator('[data-bs-frame]').inputValue(),'126');
    assert.equal(await page.locator('[data-bs-shot]').nth(2).getAttribute('aria-pressed'),'true');
    const proposal=await send(path2+'/render',{frameRate:'24'});
    const task=proposal.headers.get('location').split('/').pop();
    const proposalData=JSON.parse(store.missions.details(p,task).tasks[0].input);
    assert.equal(proposalData.screeningNoteId,note);
    assert.equal(proposalData.roundtableFilmRevision,undefined);
    content.trimClip(p,copy,result.clips[1].id,{start:'0.4',end:'3.5'});
    const again=await send(edit,{intent:'copy'});
    assert.equal(again.headers.get('location'),path2);
    assert.doesNotMatch(await (await send(path2)).text(),/data-edit-mark/u);
    assert.equal(content.recipe(p,copy).clips[1].start_ms,400);
    assert.deepEqual(content.recipe(p,id),changed);
    assert.equal(store.revisionPreview(p,entry.id).media.sha256,film.preview.sha256);
    // The new cut stays pending until the creator explicitly saves it.
    await complete(task);
    assert.equal(store.comparisonRevisions(p).length,1);
    assert.equal(content.renders(p,copy)[0].revision_id,null);
    const fresh=await send(path2+'/render',{frameRate:'24'});
    await complete(fresh.headers.get('location').split('/').pop());
    const [render]=content.renders(p,copy);
    const next=await send(path2+'/screening',{...fields,label:'Second signal',render:render.id,preview:render.preview.id,
      sha256:render.preview.sha256,stamp:content.shelf(p,copy).stamp});
    assert.equal(next.status,303);
    const current=next.headers.get('location').split('revision=')[1];
    await page.goto(origin+base+'/canvas?revision='+current);
    const match=page.locator('form').filter({hasText:'Compare with original'});
    assert.equal(await match.locator('[name=baseline]').inputValue(),entry.id);
    assert.equal(await match.locator('[name=candidate]').inputValue(),current);
  });

test('a screening follows the rendered edit through a caption change, a late edit and a newer unrelated version',
  {skip:!ff,timeout:65000},async t=>{
    const {send,content,store,p,id,other,shelf,path,fields,base,dir,reviewMedia}=await readyToScreen(t);
    const dest=path+'/screening';
    const show=async path=>(await send(path)).text();
    assert.match(await show(shelf),/data-cut-review/u);
    assert.match(await show(path),/data-cut-save/u);
    assert.equal((await send(dest.replace(p,other),fields)).status,404);
    assert.equal((await send(dest,fields,true,'https://example.com')).status,403);
    assert.equal((await send(dest,{...fields,hostVideo:'yes'})).status,400);
    assert.equal((await send(dest,{...fields,use:'publish'})).status,400);
    for(const key of ['stamp','preview','render','sha256'])
      assert.equal((await send(dest,{...fields,[key]:uuid()})).status,409);
    const filename=join(dir,'review',fields.preview);
    const bytes=await readFile(filename);
    await writeFile(filename,Buffer.alloc(bytes.length));
    assert.equal((await send(dest,fields)).status,409);
    await writeFile(filename,bytes);
    const verify=reviewMedia.withVerified;
    reviewMedia.withVerified=(media,use)=>verify(media,()=>{
      content.setCaptions(p,id,{clear:'yes'});
      return use();
    });
    assert.equal((await send(dest,fields)).status,409);
    reviewMedia.withVerified=verify;
    assert.match(await show(shelf),/data-cut-render/u);
    assert.doesNotMatch(await show(path),/data-cut-save/u);
    assert.equal(store.comparisonRevisions(p).length,0);
    content.setCaptions(p,id,{label:'A private subtitle',language:'en',cues:'00:05.000 --> 00:06.200\nAnswer twice.'});
    const result=await send(dest,fields);
    assert.equal(result.status,303);
    const [entry]=store.comparisonRevisions(p);
    const revision=entry.id;
    const finish=base+'/finish?revision='+revision;
    assert.equal(result.headers.get('location'),finish);
    assert.equal((await send(dest,fields)).status,409);
    assert.equal(store.comparisonRevisions(p).length,1);
    store.addRevision(p,{label:'Newer project page',notes:'Unrelated.',url:'https://example.com/play',destination:'browser'});
    for(const route of [shelf,path])assert.ok((await show(route)).includes('href="'+finish+'"'));
    const html=await show(finish);
    assert.match(html,/This video is a private preview/u);
    assert.ok(html.includes('/revisions/'+revision+'/review-copy'));
    assert.match(await show(base+'/revisions/'+revision+'/review-copy'),/saved captions/u);
    content.setNarration(p,id,{versionId:''});
    assert.doesNotMatch(await show(shelf),/data-cut-finish/u);
    assert.match(await show(path),/data-cut-changed/u);
  });

test('on a phone a creator can select a later release and land on this exact screening before acceptance',
  {skip:!ff||!chrome,timeout:80000},async t=>{
    const {origin,shelf,path,accessKey,store,p,base}=await readyToScreen(t);
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(6500);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+shelf);
    await page.locator('[data-cut-review]').tap();
    await page.waitForURL(origin+path+'#screening');
    const form=page.locator('[data-cut-save]');
    await form.locator('summary').tap();
    assert.equal(await form.locator('select').inputValue(),'private');
    await form.locator('select').selectOption('release');
    await form.locator('textarea').fill('Look for the second flash.');
    await form.locator('button').tap();
    await page.waitForURL('**/finish?revision=*');
    const [entry]=store.comparisonRevisions(p);
    assert.equal(page.url(),origin+base+'/finish?revision='+entry.id);
    const screen=page.locator('[data-edition]');
    assert.match(await screen.innerText(),/awaiting review/iu);
    assert.doesNotMatch(await screen.innerText(),/This video is a private preview/u);
    await screen.getByText('Offline screening',{exact:true}).tap();
    await page.waitForURL(origin+base+'/revisions/'+entry.id+'/review-copy');
  });

test('a private cut repeats A at frame 120 with a different trim, separate audio and opt-in captions',{skip:!ff},async t=>{
  const {id,p,other,content,send,route,dir,a,b,sound,offer,libraryFiles}=await cut(t);
  const loggedOut=await send(route,null,false);
  assert.equal(loggedOut.status,303);
  assert.match(loggedOut.headers.get('location'),/sign-in/u);
  assert.equal((await send(route,{rate:'24'},false)).status,401);
  assert.equal((await send(route.replace(p,other))).status,404);
  assert.equal((await send(route+'?rate=29')).status,400);
  const fields=await offer();
  assert.equal((await send(route,{...fields,rate:'48'})).status,400);
  assert.equal((await send(route,{...fields,source:a})).status,400);
  const plain=await openZip(await send(route,fields));
  assert.equal(plain.project.clips.length,3);
  assert.equal(Object.keys(plain.files).length,4);
  assert.ok(!plain.bytes.includes(await readFile(join(dir,sound))));
  const {files,project}=await openZip(await send(route,{...fields,audio:'include',captions:'include'}));
  const words=['cut.json','Read me.md'].map(name=>files[name].toString()).join(' ');
  for(const term of [a,b,sound,id,p,'-private','Answer twice','A private subtitle'])assert.ok(!words.includes(term));
  assert.equal(project.version,1);
  assert.deepEqual(project.size,[1280,720]);
  assert.equal(project.rate,'24');
  assert.deepEqual(project.clips.slice(0,3).map(c=>[c.at,c.in,c.duration,c.src]),[
    [0,0,48,'source01'],[48,12,72,'source02'],[120,48,36,'source01']]);
  assert.equal(project.markers.shot03.clip,'shot03');
  assert.equal(project.clips[0].gain_db,-10.458);
  assert.equal(project.clips[1].gain_db,undefined);
  assert.equal(project.clips[3].duration,37);
  assert.deepEqual(project.clips[4],{id:'effect01',src:'source03',track:2,video:false,at:120,in:6,duration:24,
    gain_db:-7.959,fade_in:3,fade_out:6});
  for(const [i,version] of [a,b,sound].entries())
    assert.deepEqual(files[project.media['source0'+(i+1)]],await readFile(join(dir,version)));
  assert.match(files['captions.srt'].toString(),/00:00:05,000 --> 00:00:06,200/);
  assert.match(files['captions.vtt'].toString(),/Answer twice/);
  const before=content.details(p,id);
  const clip=before.clips[2].id;
  function retime(){content.trimClip(p,id,clip,{start:'2.5',end:'3.5'});}
  const probe=libraryFiles.checkFootage;
  libraryFiles.checkFootage=async(...args)=>{libraryFiles.checkFootage=probe;retime();return probe(...args);};
  assert.equal((await send(route,fields)).status,409);
  assert.equal((await send(route,fields)).status,409);
  const latest=await offer();
  assert.notEqual(latest.stamp,fields.stamp);
  await writeFile(join(dir,sound),'tampered');
  assert.equal((await send(route,{...latest,audio:'include'})).status,409);
  assert.equal((await openZip(await send(route,latest))).project.clips[2].in,60);
  await writeFile(join(dir,a),'changed');
  assert.equal((await send(route,latest)).status,409);
});

test('native Bloodshot validates, scrubs and renders a relocated A/B/A export with the correct second use of A',
  {skip:!ff||!bin,timeout:45000},async t=>{
    const {send,route,offer}=await cut(t);
    const {files}=await openZip(await send(route,{...await offer(),audio:'include',captions:'include'}));
    const {root}=await extract(t,files);
    async function read(verb,...args){
      const {stdout}=await run(bin,['project',verb,'cut.json',...args],{cwd:root,timeout:25000});
      const info=JSON.parse(stdout);
      assert.ok(info.ok);
      return info;
    }
    const checked=await read('validate');
    assert.deepEqual([checked.frames,checked.rate,checked.clips],[156,'24',5]);
    const {shot01,shot02,shot03,...markers}=checked.markers;
    assert.deepEqual([shot01,shot02,shot03],[0,48,120]);
    assert.match(Object.keys(markers).join(','),/^studio_[0-9a-f]{64}$/u);
    for(const [n,src,frame] of [[127,'source01',55],[48,'source02',12],[47,'source01',47],[119,'source02',83],[120,'source01',48]]){
      const info=await read('inspect','--at','f'+n);
      const row=info.active.find(x=>x.track===0);
      assert.deepEqual([row.src,Number(row.source_frame)],[src,frame]);
      if(n===127)assert.ok(info.active.some(x=>x.id==='effect01'));
    }
    const output=await read('render','-o','review.mp4');
    assert.deepEqual([output.audio,output.frames,output.rate,output.size],[true,156,'24',[1280,720]]);
    const {stdout}=await run('ffprobe',['-v','error','-count_frames','-show_entries','stream=codec_type,nb_read_frames','-of','json','review.mp4'],{cwd:root});
    const {streams}=JSON.parse(stdout);
    assert.equal(streams.find(s=>s.codec_type==='video').nb_read_frames,'156');
    assert.ok(streams.some(s=>s.codec_type==='audio'&&Number(s.nb_read_frames)>0));
    assert.equal((await read('validate')).revision,checked.revision);
  });

test('inspect a source and export the matching clock and chosen tracks on a phone',
  {skip:!ff||!chrome,timeout:40000},async t=>{
    const {origin,path,route,accessKey,store,p,dir}=await cut(t);
    store.missions.saveScope(p,{workspace:dir,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']});
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(7800);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+path);
    const ui=key=>page.locator('[data-bs-'+key+']');
    await ui('open').tap();
    await page.waitForURL(origin+route+'?rate=30');
    await page.getByRole('link',{name:'24 fps',exact:true}).tap();
    await page.waitForURL(origin+route+'?rate=24');
    const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    assert.ok(await fits());
    assert.equal(await ui('shot').count(),3);
    await ui('shot').nth(2).tap();
    await page.waitForFunction(()=>document.querySelector('[data-bs-play]').disabled===false);
    assert.equal(await ui('clock').textContent(),'Cut f120 · Source f48');
    await ui('next').tap();
    assert.match(await ui('clock').textContent(),/f121 · Source f49/);
    assert.ok(Math.abs(await ui('screen').evaluate(v=>v.currentTime)-49/24)<0.003);
    await page.locator('[data-study-picker] > summary').tap();
    const study=page.locator('[data-study-link]');
    await page.locator('[data-study-options]').selectOption('sound-effects-designer');
    await page.locator('[data-study-position]').filter({hasText:'frame 121'}).waitFor();
    await ui('frame').evaluate(el=>{el.value=127;el.dispatchEvent(new Event('input'));});
    // A delayed open notification must not quietly sample a different frame.
    await page.locator('[data-study-picker]').dispatchEvent('toggle');
    assert.match(await study.getAttribute('href'),/#bloodshot-c-24-3-120-155-121-49$/);
    await page.locator('[data-study-take]').tap();
    const url=await study.getAttribute('href');
    assert.equal(url,'/studio/projects/'+p+'/team/sound-effects-designer#bloodshot-c-24-3-120-155-127-55');
    assert.ok(await fits());
    const [tab]=await Promise.all([page.waitForEvent('popup'),study.tap()]);
    tab.setDefaultTimeout(7800);
    await tab.locator('[data-study][open]').waitFor();
    const draft=tab.locator('#ask-specialist textarea');
    const prepare=tab.locator('#study-draft button');
    assert.equal(await draft.inputValue(),'');
    assert.match(await tab.locator('[data-study-next]').getAttribute('href'),/audio-mixer#bloodshot-c-24-3-120-155-127-55$/);
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await draft.fill('Keep my unfinished question.');
    await prepare.tap();
    assert.equal(await draft.inputValue(),'Keep my unfinished question.');
    await draft.fill('');
    await prepare.tap();
    assert.match(await draft.inputValue(),/^Video edit study\. At 24 fps, shot 3 spans cut frames 120–155\. I’m checking cut frame 127 \(source frame 55 on the same clock\)\. How can I align a hit/);
    assert.equal(store.missions.consultations.thread(p,'sound-effects-designer',1).messages.length,0);
    assert.ok(await tab.getByRole('button',{name:'Draft question for approval'}).isVisible());
    await tab.close();
    await ui('play').tap();
    await page.waitForFunction(()=>document.querySelector('[data-bs-frame]').value==='155'&&document.querySelector('[data-bs-screen]').paused);
    await ui('shot').nth(1).tap();
    assert.equal(await ui('clock').textContent(),'Cut f48 · Source f12');
    await page.setViewportSize({width:320,height:762});
    assert.ok(await fits());
    await page.setViewportSize({width:1260,height:930});
    assert.ok(await fits());
    await page.locator('input[name=captions]').check();
    const download=page.waitForEvent('download');
    await ui('get').click();
    const file=await download;
    assert.equal(file.suggestedFilename(),'gamebrain-bloodshot-24fps.zip');
    assert.equal(await file.failure(),null);
    assert.deepEqual(errors,[]);
  });

function rolled(project){
  const result=structuredClone(project);
  const [first,second]=result.clips;
  first.duration+=3;
  second.at+=3;
  second.in+=3;
  second.duration-=3;
  return result;
}

test('compare a roll with the pinned sources, return it once and keep the first cut and its sound',{skip:!ff},async t=>{
  const {send,content,p,id,route,offer}=await cut(t);
  const req=await offer();
  const {project}=await openZip(await send(route,{...req,audio:'include',captions:'include'}));
  const before=content.details(p,id);
  const check=route+'?return=preview',save=route+'?return=save';
  const payload=doc=>({stamp:req.stamp,project:JSON.stringify(doc)});
  assert.equal((await send(check,payload(project))).status,400);
  const document=rolled(project);
  const values=payload(document);
  const preview=await send(check,values);
  assert.equal(preview.status,200);
  const result=await preview.json();
  assert.equal(result.rate,24);
  assert.equal(result.changes.length,2);
  assert.deepEqual(result.timelines.map(items=>items.map(s=>s.at)),[[0,48,120],[0,51,120]]);
  const fields={...values,title:'Roll the entrance',request:uuid(),review:result.review,tracks:'keep'};
  const changed=structuredClone(document);
  changed.clips[2].in-=2;
  assert.equal((await send(save,{...fields,...payload(changed)})).status,409);
  assert.ok(!content.details(p,id).trims);
  const next=await send(save,fields);
  assert.equal(next.status,200);
  const {id:newId}=await next.json();
  assert.notEqual(newId,id);
  assert.deepEqual(await (await send(save,fields)).json(),{id:newId});
  assert.equal((await send(save,{...fields,title:'Inconsistent second save'})).status,409);
  const copy=content.details(p,newId);
  assert.deepEqual(copy.clips.map(c=>[c.start_ms,c.end_ms]),[[0,2125],[625,3500],[2000,3500]]);
  assert.equal(copy.sourceFrameRate,24);
  assert.equal(copy.trims.parent.id,id);
  assert.equal(copy.trims.parent.settings.bloodshot.length,2);
  assert.deepEqual(copy.narration,before.narration);
  assert.equal(copy.audioCues[0].at_ms,5000);
  assert.deepEqual(copy.captions,before.captions);
  assert.deepEqual(content.details(p,id).clips,before.clips);
  assert.equal(content.details(p,id).trims.children.length,1);
  const again=route.replace(id,newId);
  const copyForm=/name="stamp" value="([0-9a-f]{64})"/u.exec(await (await send(again)).text());
  assert.equal((await send(again+'?return=preview',{...values,stamp:copyForm[1]})).status,409);
  content.trimClip(p,id,before.clips[0].id,{start:'0',end:'1.5'});
  assert.equal((await send(save,{...fields,request:uuid()})).status,409);
});

test('a return accepts a reorder and slip, rejects new sources, effects, track edits, gaps and out of range timing',{skip:!ff},async t=>{
  const {send,offer,route,content,p,id}=await cut(t);
  const {stamp,rate}=await offer();
  const {project}=await openZip(await send(route,{stamp,rate}));
  const compare=doc=>send(route+'?return=preview',{stamp,project:JSON.stringify(doc)});
  const reordered=structuredClone(project);
  const [a,b,c]=reordered.clips;
  c.at=0;c.in=12;b.at=36;a.at=108;
  const reply=await (await compare(reordered)).json();
  assert.deepEqual(reply.timelines[1].map(q=>q.position),[2,1,0]);
  const bad=async change=>{
    const copy=structuredClone(reordered);
    change(copy);
    assert.ok([400,409].includes((await compare(copy)).status));
  };
  for(const change of [
    d=>d.media.source01='../take.mp4',d=>d.media.source02={type:'live_take'},d=>d.effects=[],
    d=>d.clips[0].id='shot02',d=>d.clips[0].at=100,d=>d.clips[0].in=3.5,d=>d.clips[0].in=1000,
    d=>d.clips[1].src='source01',d=>d.clips[1].effects=['grade'],d=>d.clips[1].track=7,
    d=>d.clips[2].speed='2',d=>d.rate='30',d=>d.size.reverse(),d=>d.markers={},d=>d.clips.pop()
  ])await bad(change);
  const shorter=structuredClone(project);
  shorter.clips[2].duration=12;
  const info=await (await compare(shorter)).json();
  assert.match(info.warning,/caption|sound cue/iu);
  const values={stamp,project:JSON.stringify(shorter),tracks:'keep',request:uuid(),title:'Shorter',review:info.review};
  assert.equal((await send(route+'?return=save',values)).status,409);
  const saved=await send(route+'?return=save',{...values,tracks:'omit'});
  assert.equal(saved.status,200);
  const updated=content.details(p,(await saved.json()).id);
  assert.equal(updated.audioCues.length,0);
  assert.ok(!updated.narration&&!updated.captions);
  assert.ok(content.details(p,id).captions);
});

test('a phone compares both sides of an edited join and keeps a new cut with the original available',
  {skip:!ff||!chrome,timeout:60000},async t=>{
    const {origin,route,accessKey,send,offer,id,p,content}=await cut(t);
    const {project,files}=await openZip(await send(route,{...await offer(),audio:'include',captions:'include'}));
    let bytes;
    if(bin){
      const {root}=await extract(t,files);
      const ops=JSON.stringify([{op:'roll',left:'shot01',right:'shot02',delta:3}]);
      await run(bin,['project','apply','cut.json','--ops',ops,'-o','edit.json'],{cwd:root});
      bytes=await readFile(join(root,'edit.json'));
      const {stdout}=await run(bin,['project','inspect','edit.json','--at','f48'],{cwd:root});
      assert.equal(JSON.parse(stdout).active.find(c=>c.track===0).id,'shot01');
    }else bytes=Buffer.from(JSON.stringify(rolled(project)));
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(9800);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+route+'?rate=24#compare');
    const ui=name=>page.locator('[data-br-'+name+']');
    const choose=buffer=>ui('file').setInputFiles({name:'edit.json',mimeType:'application/json',buffer});
    await choose(Buffer.from('{}'));
    await page.waitForFunction(()=>document.querySelector('[data-br-status]').textContent.includes('cut.json'));
    assert.ok(await ui('review').isHidden());
    await choose(bytes);
    await page.waitForFunction(()=>!document.querySelector('[data-br-file]').disabled);
    assert.match(await ui('status').innerText(),/2 shots differ/);
    assert.match(await ui('frame').innerText(),/Cut frame 48/);
    assert.match(await ui('info').nth(0).innerText(),/Shot 2 · Source f12/);
    assert.match(await ui('info').nth(1).innerText(),/Shot 1 · Source f48/);
    await ui('earlier').tap();
    assert.equal(await ui('info').first().innerText(),await ui('info').last().innerText());
    await ui('later').tap();
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-br-screen]')].every(v=>v.readyState>=2&&!v.seeking));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await ui('title').fill('Hold the signal');
    await ui('tracks').check();
    await ui('save').tap();
    await page.waitForURL(u=>u.hash==='#timeline'&&!u.pathname.includes(id));
    const next=new URL(page.url()).pathname.split('/').at(-1);
    assert.equal(content.details(p,next).clips[0].end_ms,2125);
    assert.equal(content.details(p,next).audioCues.length,1);
    assert.equal(content.details(p,id).clips[0].end_ms,2000);
    await page.locator('[data-bs-history] summary').tap();
    await page.getByRole('link',{name:'Open source cut'}).tap();
    await page.waitForURL(u=>u.pathname.endsWith(id));
    assert.deepEqual(errors,[]);
  });

test('local Bloodshot rendering is optional and limited to a valid half-open range on the picture clock',async t=>{
  const project={rate:'24',clips:[{track:0,at:0,duration:2400},{track:1,at:0,duration:3000}]};
  assert.deepEqual(previewFrames(project,{first:'12',until:'732'}),{first:12,until:732,frames:720,fps:24});
  for(const [first,until] of [['0','721'],['1','1'],['-1','7'],['012','99'],['3.0','80'],['2400','2401'],['0',undefined]])
    assert.throws(()=>previewFrames(project,{first,until}),/inside/);
  assert.equal(createBloodshotPreview({executable:'bloodshot'}),undefined);
  if(!ff)return;
  const {send,route,offer}=await cut(t);
  assert.doesNotMatch(await (await send(route)).text(),/data-watch-render/);
  const fields={...await offer(),first:'0',until:'20'};
  assert.equal((await send(route,fields)).status,409);
  assert.equal((await send(route,{...fields,command:'file'})).status,400);
  assert.equal((await send(route+'?return=preview',fields)).status,400);
});

test('captions keep the sampled frames at every Studio rate even at a shared edge',()=>{
  for(const fps of [24,25,30,48,50,60]){
    const clocks={start:0,end:fps*3,fps};
    assert.deepEqual(captionRange([{start:1,end:3,text:'Two'}],clocks,true).map(v=>[v.first,v.until]),[[1,3]]);
    const words=Array.from({length:fps*3},(_,i)=>({first:i,until:i+1,text:'A & B',style:'clear',place:'low'}));
    assert.deepEqual(captionRange(sidecar(words,fps).cues,clocks),words);
    const clipped=captionRange([{start:0,end:900,text:'First'},{start:900,end:1000,text:'Last'}],
      {start:Math.ceil(fps/2),end:fps-1,fps});
    assert.equal(clipped[0].first,0);
    assert.equal(clipped[0].until,clipped[1].first);
    assert.equal(clipped.at(-1).until,Math.floor(fps/2)-1);
    assert.throws(()=>checkCards([words[0],words[0]],fps),/separate time/u);
    assert.throws(()=>checkCards([{...words[0],text:'A\nB\nC'}],fps),/one or two/u);
  }
});

test('a protected detail uses movie pixels across letterboxing and the entire rise into position',()=>{
  const screen={left:40,top:10,width:600,height:600};
  assert.deepEqual(imagePoint(screen,1600,900,340,310),[800,450]);
  assert.equal(imagePoint(screen,1600,900,340,50),undefined);
  assert.deepEqual(imagePoint(screen,1600,900,3000,-100,true),[1600,0]);
  assert.deepEqual(imagePoint(screen,900,1600,340,310),[450,800]);
  assert.equal(imagePoint(screen,900,1600,65,310),undefined);
  for(const v of [[0,0,20,25.1],[1,1,1,3],[1,2,6,410],[-1,0,1,3],null,'x'])assert.equal(validZone(v,210,180),false);
  const at=place=>({x:20,y:{high:10,center:80,low:150}[place],w:120,h:20,transform:{ty:[{value:10}]}});
  assert.ok(coversZone(at('high'),[50,34,60,40]));
  assert.equal(coversZone(at('high'),[50,40,60,41]),false);
  assert.equal(clearSpot('high','center',at,[50,34,60,40],[0,60,210,120]),'low');
  assert.equal(clearSpot('high','center',at,[0,0,210,180]),undefined);
});

test('a moving title holds still for reading and shares its keyed pose with both native layers',()=>{
  const text={text:'Look up',place:'low',style:'bold',first:6,until:54,motion:'rise',pace:'slow'};
  const box={w:210,h:40,x:80,y:150,font:'bold 12px sans-serif',lineHeight:18,lines:['Look up'],ink:'#ffffff',plate:'#333333'};
  for(const fps of [24,25,30,48,50,60])for(const pace of ['slow','even','quick'])for(let length=1;length<100;length++){
    const c={...text,pace,until:text.first+length};
    const {hold,enter,leave}=timing(c,fps);
    assert.equal(hold+enter+leave,length);
    assert.ok(2*hold>=length);
    const transform=movement(c,fps,box,240);
    if(length<5){assert.equal(transform,undefined);continue;}
    assert.deepEqual(transform.opacity.map(k=>k.at),[0,enter,length-1-leave,length-1]);
    assert.ok(transform.opacity.every((key,i,list)=>!i||list[i-1].at<key.at));
  }
  assert.throws(()=>checkCards([{...text,motion:'slide'}],120),/movement/);
  assert.throws(()=>checkCards([{...text,pace:'__proto__'}],120),/pace/);
  const {first,until}=text,transform=movement(text,24,box,240);
  const measured={...box,first,until,transform,size:12};
  const project=titleProject({width:400,height:240,fps:24,frames:60,cards:[text],boxes:[measured]});
  for(const c of project.clips.slice(1))assert.deepEqual(c.transform,transform);
  const ctx={translate(x,y){this.position=[x,y];}};
  moveWords(ctx,measured,first+6);
  assert.deepEqual(ctx.position,[0,7]);
  assert.ok(Math.abs(ctx.globalAlpha-.6)<1e-6);
  moveWords(ctx,measured,first+12);
  assert.deepEqual(ctx.position,[0,0]);
  assert.equal(ctx.globalAlpha,1);
  const zoom=movement({...text,motion:'push'},24,box,240);
  assert.equal(zoom.scale_x[0].value,.84);
  assert.deepEqual(zoom.scale_y,zoom.scale_x);
  assert.deepEqual(Object.keys(movement({...text,motion:'fade'},24,box,240)),['opacity']);
});

test('titles open one verified pinned movie on request and keep the current draft when another pin disappears',
  {skip:!ff||!chrome,timeout:45000},async t=>{
    const {p,other,origin,accessKey,send,dir,store,a,b}=await cut(t);
    const project='/studio/projects/'+p;
    const root=project+'/content/details/titles';
    const chosen=root+'?clip='+a,movie=root+'?movie='+a;
    assert.equal((await send(movie,undefined,false)).status,401);
    assert.equal((await send(movie,{})).status,405);
    assert.equal((await send(chosen+'&clip='+b)).status,400);
    assert.equal((await send(chosen+'&movie='+b)).status,400);
    assert.equal((await send(root+'?movie=unknown')).status,400);
    for(const link of [chosen,movie])assert.equal((await send(link.replace(p,other))).status,409);
    assert.ok((await (await send(project)).text()).includes(chosen));
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({hasTouch:true,viewport:{width:320,height:760}});
    page.setDefaultTimeout(8000);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const requests=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{
      if(r.method()!=='GET'||/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push(r.url());
      if(r.url().includes('?movie='))requests.push(r.url());
    });
    await page.goto(origin+chosen);
    const fetch=page.locator('[data-title-fetch]'),select=page.locator('[data-title-versions]');
    assert.equal(await select.inputValue(),a);
    assert.deepEqual(requests,[]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await fetch.tap();
    const words=page.locator('[data-bt-words]');
    await words.fill('In the shallows');
    assert.deepEqual(requests,[origin+movie]);
    await page.locator('[data-bt-pack]').tap();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-bt-archive]').tap()]);
    const files=unzipSync(await readFile(await download.path()));
    assert.deepEqual(Buffer.from(files['clean.mp4']),await readFile(join(dir,a)));
    await page.locator('[data-bt-close]').tap();
    await select.selectOption(b);
    store.library.unpin(p,b);
    await fetch.tap();
    await page.locator('[data-title-picker] [role=status]').filter({hasText:'resume the previous edit'}).waitFor();
    await page.locator('[data-title-resume]').tap();
    assert.equal(await words.inputValue(),'In the shallows');
    assert.deepEqual(errors,[]);
  });

test('a subtitle copy stays with the right cut and rejects stale or conflicting requests',{skip:!ff},async t=>{
  const {p,content,id,send,route,offer,a}=await cut(t);
  const review=route+'?subtitles=source',save=route+'?subtitles=copy';
  const frame=await offer();
  const body={...frame,first:'97',until:'145',request:uuid(),title:'On the beach',label:'French',
    language:'fr',lines:JSON.stringify([[2,12,'Ici.'],[27,48,'Il répond.']])};
  assert.equal((await send(save,body,false)).status,401);
  assert.equal((await send(save,body,true,'https://example.invalid')).status,403);
  assert.equal((await send(save+'&extra=yes',body)).status,400);
  assert.equal((await send(review,{...frame,lines:'private'})).status,400);
  for(const extra of [{first:'097'},{until:'157'},{rate:'25'},{lines:'[]'},{lines:'{}'},{lines:'[[0,1,"X",1]]'},
    {lines:'[[0,49,"Long"]]'}, {lines:'[[0,6,"Overlap"],[5,9,"A"]]'}, {lines:'[[0,3,"A --> B"]]'}])
    assert.equal((await send(save,{...body,...extra})).status,400);
  const page=await (await send(review,frame)).json();
  assert.deepEqual([page.frames,page.duration,page.cues.length],[156,6500,1]);
  const response=await send(save,body);
  assert.equal(response.status,200);
  const {id:child}=await response.json();
  assert.deepEqual(await (await send(save,body)).json(),{id:child});
  assert.equal((await send(save,{...body,title:'Another'})).status,409);
  const result=content.details(p,child);
  assert.deepEqual(result.captions.cues,[
    {start:4125,end:4541,text:'Ici.'},{start:5166,end:6041,text:'Il répond.'},{start:6041,end:6200,text:'Answer twice.'}]);
  assert.equal(result.captions.language,'fr');
  assert.equal(result.trims.parent.id,id);
  assert.equal(result.sourceFrameRate,24);
  assert.equal(content.details(p,id).trims.children.length,1);
  content.setCaptions(p,id,{language:'en',label:'Later',cues:'00:00.000 --> 00:01.000\nLater.'});
  assert.equal((await send(save,{...body,request:uuid()})).status,409);
  assert.equal((await send(review,frame)).status,409);
  const one=content.create(p,{title:'Only one',format:'landscape'});
  content.addClip(p,one,{versionId:a,start:'0',end:'2'});
  const single=route.replace(id,one);
  const html=await (await send(single+'?rate=30')).text();
  const stamp=/name="stamp" value="([0-9a-f]{64})"/u.exec(html)[1];
  const saved=await send(single+'?subtitles=copy',{...body,stamp,request:uuid(),first:'0',until:'60',rate:'30'});
  assert.equal(saved.status,200);
  assert.equal(content.details(p,(await saved.json()).id).captions.cues.length,2);
  assert.equal(content.details(p,one).captions,null);
});

test('write on a real Bloodshot preview without changing the cut, the AAC soundtrack or its saved captions',
  {skip:!ff||!previewSettings.executable||!chrome,timeout:90000},async t=>{
    const {origin,p,id,accessKey,content,route,send,offer,store,dir}=await cut(t,previewSettings.executable);
    const before=content.details(p,id);
    const target=route+'?lettering=1';
    const {stamp}=await offer();
    assert.equal((await send(target,{stamp:'another-version'})).status,409);
    assert.equal((await send(target,{stamp},false)).status,401);
    assert.equal((await send(target,{stamp,words:'new'})).status,400);
    assert.deepEqual(await (await send(target,{stamp})).json(),{cues:[{start:5000,end:6200,text:'Answer twice.'}]});
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:768},hasTouch:true,isMobile:true});
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')requests.push(r.postData());});
    page.setDefaultTimeout(13000);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+route+'?rate=24');
    const ui=k=>page.locator('[data-watch-'+k+']');
    const get=k=>page.locator('[data-bt-'+k+']');
    const download=async element=>{
      const [d]=await Promise.all([page.waitForEvent('download'),element.tap()]);
      return d.path();
    };
    await page.locator('[data-watch]>summary').tap();
    await ui('first').fill('90');
    await ui('render').tap();
    const movie=await download(ui('download'));
    await ui('type').tap();
    await get('bring').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-bt-bring]').disabled);
    assert.equal(await get('words').inputValue(),'Answer twice.');
    assert.match(await get('length').textContent(),/^f120–148 /u);
    await get('frame').fill('0');
    await get('new').tap();
    await get('words').fill('Blackbird <&> gold');
    await get('place').selectOption('high');
    await get('style').selectOption('bold');
    await get('frame').fill('14');
    await get('out').tap();
    await get('play').tap();
    await page.waitForFunction(()=>document.querySelector('[data-bt-video]').currentTime>.72);
    await get('play').tap();
    assert.ok(await ui('letters').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await get('render').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-bt-render]').disabled);
    assert.ok(await get('ready').isVisible(),await get('report').textContent());
    const result=await download(get('ready'));
    const {streams}=await inspectMedia(result);
    assert.deepEqual(streams.map(s=>s.codec),['h264','aac']);
    assert.equal(streams[0].frameCount,66);
    const audio=async path=>(await run('ffmpeg',['-v','error','-i',path,'-map','0:a','-c','copy','-f','hash','-'],{windowsHide:true})).stdout;
    assert.equal(await audio(movie),await audio(result));
    const srt=await readFile(await download(get('srt')),'utf8');
    const vtt=await readFile(await download(get('vtt')),'utf8');
    assert.match(srt,/00:00:00,000 --> 00:00:00,625/u);
    assert.match(vtt,/00:00:01\.250 --> 00:00:02\.458\nAnswer twice\./u);
    assert.ok(vtt.includes('Blackbird &lt;&amp;&gt; gold'));
    assert.ok(!requests.some(body=>body?.includes('Blackbird')));
    await portableTitles(t,browser,page,{movie,result,srt,vtt});
    assert.deepEqual(content.details(p,id),before);
    assert.equal(store.library.videoSources(p).length,2);
    await get('library').locator('summary').tap();
    await get('retain').tap();
    assert.match(await get('kept').textContent(),/title/u);
    await get('name').fill('Captioned Blackbird');
    await get('retain').tap();
    await get('open-assembly').waitFor();
    const assembly=await get('open-assembly').getAttribute('href');
    const pinned=new URL(assembly,origin).searchParams.get('clip');
    assert.deepEqual(await readFile(join(dir,pinned)),await readFile(result));
    assert.equal(await audio(join(dir,pinned)),await audio(movie));
    assert.equal(store.library.videoSources(p).length,3);
    assert.ok((await get('open-play').getAttribute('href')).endsWith('&at=0&fps=24'));
    assert.ok((await get('open-film').getAttribute('href')).includes(pinned));
    assert.equal((await send(assembly)).status,200);
    await get('words').fill('A new heading');
    assert.ok(await get('library').isHidden());
    assert.equal(await get('open-assembly').getAttribute('href'),null);
    assert.ok(await get('archive').isHidden());
    assert.ok(await get('ready').isHidden());
    await page.keyboard.press('Escape');
    await ui('type').tap();
    await get('pick').selectOption('0');
    assert.equal(await get('words').inputValue(),'A new heading');
    await get('cut').locator('summary').tap();
    await get('compare').tap();
    await get('proposal').waitFor();
    assert.match(await get('proposal').inputValue(),/00:00:03\.750 --> 00:00:04\.375\nA new heading/u);
    assert.match(await get('original').inputValue(),/Answer twice/u);
    assert.ok(requests.every(x=>!x?.includes('heading')));
    assert.equal(content.details(p,id).trims,undefined);
    await get('words').fill('The harbour');
    assert.ok(await get('create').isHidden());
    await get('compare').tap();
    await get('version').fill('The harbour in English');
    assert.ok(await ui('letters').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await get('create').tap();
    await get('copy').waitFor();
    const link=new URL(await get('copy').getAttribute('href'),origin);
    assert.equal(link.hash,'#captions');
    const child=content.details(p,link.pathname.split('/').at(-1));
    assert.equal(child.cut.title,'The harbour in English');
    assert.deepEqual(child.captions.cues,[
      {start:3750,end:4375,text:'The harbour'},{start:5000,end:6200,text:'Answer twice.'}]);
    const tracks=edit=>[edit.narration,edit.audioCues.map(({id,...cue})=>cue),edit.clips.map(({id,...shot})=>shot)];
    assert.deepEqual(tracks(child),tracks(before));
    const copied=await send(link.pathname);
    assert.equal(copied.status,200);
    assert.match(await copied.text(),/Subtitle edit from A signal from shore/u);
    await get('close').tap();
    const after=content.details(p,id);
    const added=after.sources.filter(s=>s.id===pinned);
    assert.deepEqual(added.map(s=>({...s})),[{id:pinned,title:'Captioned Blackbird',label:'66 frames · 24 fps · sound'}]);
    const {trims,...rest}=after;
    assert.deepEqual(trims.children.map(c=>c.id),[child.cut.id]);
    assert.deepEqual({...rest,sources:rest.sources.filter(s=>s.id!==pinned)},before);
    assert.deepEqual(errors,[]);
  });

test('native preview validates an exact MP4 and plays only the selected cut range in the browser',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:60000},async t=>{
    const {send,route,offer,origin,accessKey,scratchRoot,content,id,p}=await cut(t,previewSettings.executable);
    const fields={...await offer(),first:'33',until:'68',audio:'include'};
    for(const mark of ['156','-1','0.1','filename','1e2','01','9999999999999'])
      assert.equal((await send(route,{...await offer(),mark})).status,400);
    assert.equal((await send(route,{...fields,mark:'48'})).status,400);
    assert.equal((await send(route,{...await offer(),mark:'48'},false)).status,401);
    const edge=await send(route,{...await offer(),mark:'155'});
    assert.equal(edge.status,200);
    const {tiles,mark,first,frames,strip:picture}=await edge.json();
    assert.deepEqual([mark,first,frames,tiles],[155,132,24,[151,152,153,154,155]]);
    assert.ok(picture.startsWith('iVBOR'));
    assert.match(edge.headers.get('cache-control'),/no-store/);
    assert.equal((await send(route,fields,false)).status,401);
    assert.equal((await send(route,{...fields,until:'157'})).status,400);
    assert.equal((await send(route,{...fields,stamp:'old'})).status,409);
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(13500);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+route+'?rate=24');
    const ui=k=>page.locator('[data-watch-'+k+']');
    await page.locator('[data-bs-shot]').nth(1).tap();
    await page.locator('[data-study-picker] > summary').tap();
    const inspect=k=>page.locator('[data-bq-'+k+']');
    const link=page.locator('[data-study-link]');
    await inspect('render').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-bq-render]').disabled);
    assert.equal(await inspect('status').textContent(),'');
    assert.deepEqual(await inspect('tiles').locator('figcaption').allTextContents(),['f46','f47','f48','f49','f50']);
    assert.equal(await inspect('tiles').locator('.bq-mark').innerText(),'f48');
    assert.match(await inspect('report').innerText(),/brightness change at frame 48/);
    await page.getByRole('button',{name:'Enlarge frame 47'}).tap();
    assert.equal(await inspect('large').getAttribute('aria-label'),'Picture at frame 47');
    await inspect('close').tap();
    assert.ok(await inspect('large').isHidden());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.doesNotMatch(await link.getAttribute('href'),/-q-/);
    await inspect('attach').check();
    const address=await link.getAttribute('href');
    assert.match(address,/#bloodshot-c-24-2-48-119-48-12-q-48-[mp]\d+$/);
    const [tab]=await Promise.all([page.waitForEvent('popup'),link.tap()]);
    await tab.locator('[data-study][open]').waitFor();
    const observation=await inspect('report').textContent();
    assert.ok((await tab.locator('[data-study-question]').textContent()).includes(observation));
    await tab.close();
    const [strip]=await Promise.all([page.waitForEvent('download'),inspect('save').tap()]);
    assert.equal(strip.suggestedFilename(),'frames-46-50.png');
    const png=await readFile(await strip.path());
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1600,218]);
    await inspect('play').evaluate(el=>el.play());
    await page.waitForFunction(()=>document.querySelector('[data-bq-play]').ended);
    assert.ok(Math.abs(await inspect('play').evaluate(el=>el.duration)-1)<.01);
    await page.locator('input[name=audio]').uncheck();
    assert.equal(await inspect('play').getAttribute('src'),null);
    assert.doesNotMatch(await link.getAttribute('href'),/-q-/);
    assert.ok(await inspect('review').isHidden());
    await page.locator('input[name=audio]').check();
    await page.locator('[data-watch] > summary').tap();
    await ui('length').selectOption('3');
    await ui('center').tap();
    assert.equal(await ui('first').inputValue(),'12');
    assert.match(await ui('window').innerText(),/12–83/);
    assert.equal(await ui('mix').isChecked(),true);
    await ui('mix').uncheck();
    assert.equal(await page.locator('input[name=audio]').isChecked(),false);
    await page.locator('input[name=audio]').check();
    assert.equal(await ui('mix').isChecked(),true);
    await ui('cues').check();
    await ui('render').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-watch-render]').disabled);
    assert.match(await ui('status').innerText(),/Preview ready/);
    await page.waitForFunction(()=>document.querySelector('[data-watch-video]').readyState>=2);
    const v=await ui('video').evaluate(v=>[v.videoWidth,v.videoHeight,v.duration,v.src.startsWith('blob:')]);
    assert.deepEqual(v.slice(0,2),[1280,720]);
    assert.ok(Math.abs(v[2]-3)<.05&&v[3]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await ui('map').waitFor();
    await ui('scrub').evaluate(el=>{el.value='36';el.dispatchEvent(new Event('input'));});
    await ui('earlier').tap();
    await ui('later').tap();
    assert.match(await ui('time').innerText(),/^f48 · 2.000 s/);
    await ui('kind').selectOption('control');
    await ui('add').tap();
    await ui('listen').tap();
    await page.waitForFunction(()=>{
      const v=document.querySelector('[data-watch-video]');
      return v.paused&&!v.seeking&&Math.abs(v.currentTime-36.25/24)<.001;
    });
    await ui('later').tap();
    await ui('kind').selectOption('light');
    await ui('add').tap();
    await ui('remove').tap();
    await ui('marks').locator('button').tap();
    const [timing]=await Promise.all([page.waitForEvent('download'),ui('json').tap()]);
    assert.equal(timing.suggestedFilename(),'sound-cues-f12-f83.json');
    const sheet=JSON.parse(await readFile(await timing.path(),'utf8'));
    assert.deepEqual([sheet.fps,sheet.first,sheet.until,sheet.signal.levels.length],[24,12,84,72]);
    assert.ok(sheet.signal.levels.some(v=>v>0));
    assert.deepEqual(sheet.cues,[{frame:48,offset:36,kind:'control'}]);
    await ui('earlier').tap();
    await ui('move').tap();
    assert.match(await page.locator('[data-bs-clock]').innerText(),/^Cut f47 /);
    await ui('marks').locator('button').tap();
    await ui('move').tap();
    assert.match(await page.locator('[data-bs-clock]').innerText(),/^Cut f48 /);
    const [download]=await Promise.all([page.waitForEvent('download'),ui('download').tap()]);
    assert.equal(download.suggestedFilename(),'bloodshot-f12-f83.mp4');
    assert.ok(await ui('save-pack').isHidden());
    await ui('package').tap();
    const [bundle]=await Promise.all([page.waitForEvent('download'),ui('save-pack').tap()]);
    assert.equal(bundle.suggestedFilename(),'sound-cues-f12-f83.zip');
    const files=unzipSync(await readFile(await bundle.path()));
    assert.deepEqual(Object.keys(files).sort(),['CueClock.cs','GameBrainCuePlayer.cs','GameBrainCurves.csv','Read me.md','SoundCues.tscn','blender_cues.py','cut.json','markers.csv','preview.mp4','timing.json']);
    assert.deepEqual(JSON.parse(Buffer.from(files['timing.json'])),sheet);
    assert.deepEqual(Buffer.from(files['preview.mp4']),await readFile(await download.path()));
    assert.equal(JSON.parse(Buffer.from(files['cut.json'])).markers.Player_action_f48.offset,36);
    await ui('remove').tap();
    assert.ok(await ui('save-pack').isHidden());
    assert.equal(await ui('save-pack').getAttribute('href'),null);
    assert.equal(await download.failure(),null);
    await ui('first').fill('20');
    assert.equal(await ui('video').getAttribute('src'),null);
    assert.ok(await ui('download').isHidden());
    assert.equal(await ui('json').getAttribute('href'),null);
    assert.deepEqual(errors,[]);
    assert.deepEqual(await readdir(scratchRoot),[]);
    assert.equal(content.details(p,id).clips[0].end_ms,2000);
  });

test('a sound cue becomes an editable playable moment with the same mix, span and review',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:60000},async t=>{
    const {route,send,origin,accessKey,p,store,scratchRoot}=await cut(t,previewSettings.executable);
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:320,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+route+'?rate=24');
    await page.locator('[data-watch] > summary').tap();
    const q=k=>page.locator('[data-watch-'+k+']');
    const d=k=>q('workshop').locator('[data-dt-'+k+']');
    await q('first').fill('12');
    await q('length').selectOption('3');
    await q('cues').check();
    await q('render').tap();
    await q('map').waitFor();
    const seek=offset=>q('scrub').evaluate((e,n)=>{e.value=String(n);e.dispatchEvent(new Event('input'));},offset);
    await seek(34);
    await q('action').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-watch-create]').disabled);
    assert.match(await q('aim-note').textContent(),/f46 to f47/);
    await q('back').tap();
    await seek(36);
    await q('action').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-watch-create]').disabled);
    assert.match(await q('aim-note').textContent(),/f48 to f71/);
    await q('aim').press('Shift+ArrowRight');
    await q('create').tap();
    assert.match(await d('here').innerText(),/^f48 · Pinned/);
    assert.equal(await d('x').inputValue(),'641');
    await d('prompt').fill('Press when the light changes.');
    await d('name').fill('Listen for the answer');
    await d('try').tap();
    await d('test').locator('[data-dot-pass]').tap();
    assert.equal(await d('test').locator('[data-dot-result]').textContent(),'Passed by');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await q('length').selectOption('5');
    await q('cues').uncheck();
    await q('mix').uncheck();
    assert.equal(await d('prompt').inputValue(),'Press when the light changes.');
    assert.ok(await q('previous').isVisible());
    await q('render').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-watch-render]').disabled);
    assert.equal(await d('name').inputValue(),'Listen for the answer');
    assert.equal(await d('x').inputValue(),'641');
    const [request]=await Promise.all([page.waitForRequest(r=>r.method()==='POST'),d('keep').tap()]);
    await d('saved').waitFor();
    const link=await d('link').getAttribute('href');
    const key=link.split('/').at(-1);
    const {track,positions,row,span}=store.library.playable.source(p,key);
    assert.deepEqual([track.mark,track.first,track.frames,row.origin.cue,row.origin.sound],[48,12,72,48,'mix']);
    assert.deepEqual(span,[36,59]);
    assert.equal(positions[35],null);
    assert.deepEqual(positions[36],[641,360,'pin']);
    assert.equal(row.copy.prompt,'Press when the light changes.');
    assert.match(await d('film').getAttribute('href'),/scenes\?detail=/);
    const fields=Object.fromEntries(new URLSearchParams(request.postData()));
    const payload=JSON.parse(fields.keep);
    assert.equal((await send(route,{...fields,keep:JSON.stringify({...payload,proof:'0'.repeat(64)})})).status,409);
    const {audio,...otherMix}=fields;
    assert.equal(audio,'include');
    assert.equal((await send(route,otherMix)).status,409);
    assert.equal((await (await send(route,fields)).json()).id,key);
    assert.equal(store.library.playable.list(p).length,1);
    await d('found').fill('Your second chance.');
    await d('keep').tap();
    await d('link').filter({hasText:'v2'}).waitFor();
    assert.notEqual(await d('link').getAttribute('href'),link);
    await q('undo').tap();
    await q('stay').tap();
    assert.equal(await d('found').inputValue(),'Your second chance.');
    await q('undo').tap();
    await q('another-choice').tap();
    assert.equal(await d('keep').count(),0);
    assert.equal(store.library.playable.list(p).length,1);
    assert.deepEqual(errors,[]);
    assert.deepEqual(await readdir(scratchRoot),[]);
  });

test('leaving a live preview stops its native process and releases the studio scratch space',
  {skip:!ff||process.platform==='win32'&&!previewSettings.distro,timeout:25000},async t=>{
    const host=await mkdtemp(join(tmpdir(),'gb render cancel '));
    t.after(()=>rm(host,{force:true,recursive:true,maxRetries:3}));
    const tool=join(host,'example');
    await writeFile(tool,'#!/bin/sh\nif [ "$1" = "--version" ]; then echo "bloodshot 0.1.1"; exit 0; fi\n'+
      'echo $$ > running\nexec sleep 15\n',{mode:0o700});
    const wsl=previewSettings.distro&&((...args)=>run(join(process.env.SystemRoot,'System32','wsl.exe'),
      ['--distribution',previewSettings.distro,'--user',previewSettings.user,'--cd',host,'--exec',...args],
      {windowsHide:true,timeout:8000}));
    const command=wsl?(await wsl('/bin/pwd')).stdout.trim()+'/example':tool;
    const {offer,send,route,scratchRoot,origin,accessKey}=await cut(t,command);
    const fields={...await offer(),first:'0',until:'24'};
    const cookie=(await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},redirect:'manual',
      body:new URLSearchParams({key:accessKey})})).headers.get('set-cookie').split(';')[0];
    const abort=new AbortController();
    const rendering=fetch(origin+route,{signal:abort.signal,method:'POST',headers:{origin,cookie},
      body:new URLSearchParams(fields)}).catch(e=>e.name);
    let pid;
    try{
      for(let tries=0;tries<180&&!pid;tries++){
        const [folder]=await readdir(scratchRoot).catch(()=>[]);
        if(folder)pid=Number(await readFile(join(scratchRoot,folder,'running'),'utf8').catch(()=>''));
        if(!pid)await new Promise(resolve=>setTimeout(resolve,25));
      }
      assert.ok(pid>1);
      assert.equal((await send(route,fields)).status,409);
    }finally{abort.abort();}
    assert.equal(await rendering,'AbortError');
    for(let tries=0;tries<140&&(await readdir(scratchRoot)).length;tries++)
      await new Promise(resolve=>setTimeout(resolve,25));
    assert.deepEqual(await readdir(scratchRoot),[]);
    if(wsl)await wsl('/usr/bin/test','!','-d','/proc/'+pid);
    else assert.throws(()=>process.kill(pid,0),e=>e.code==='ESRCH');
  });

test('only an explicit Linux user, distribution and absolute executable can enable the Windows bridge',()=>{
  const command=(file,dist,user)=>previewHost(file,dist,user,'win32');
  const exe='/home/lex/Studio Tools/bloodshot';
  assert.deepEqual(command(exe,'Ubuntu-24.04','lex'),{executable:exe,wsl:{distro:'Ubuntu-24.04',user:'lex'}});
  for(const distro of ['-u','Ubuntu --exec','Ubuntu/elsewhere',undefined,null,''])
    assert.equal(command(exe,distro,'lex'),undefined);
  for(const user of ['','root','-u','lex/root','lex --exec',null,undefined])
    assert.equal(command(exe,'Ubuntu',user),undefined);
  for(const file of ['bloodshot','C:\\Tools\\bloodshot','/usr/../other','//other/cli','/usr/bin/\nbloodshot','/bin\\alt'])
    assert.equal(command(file,'Ubuntu','lex'),undefined);
  assert.equal(previewHost('/usr/bin/bloodshot','Ubuntu','lex','linux'),undefined);
});

test('a moving clue stays on one visible shot and gaps require explicit hands or a verified match',()=>{
  const project={size:[1280,720],rate:'60',clips:[
    {track:0,at:0,duration:800},{track:0,at:800,duration:60},
    {track:1,at:24,duration:60},{track:2,at:39,duration:3,video:false}]};
  const query={mark:'36',follow:'500,500,20'};
  const range=previewFrames(project,query);
  assert.deepEqual(range,{first:24,until:84,mark:36,fps:60,frames:60,roi:[568,288,144,144]});
  for(const method of ['turn','plane','compare']){
    assert.deepEqual(previewFrames(project,{...query,follow:query.follow+','+method}),{...range,method});
  }
  assert.throws(()=>previewFrames(project,{...query,follow:query.follow+',turn,plane'}));
  assert.equal(previewFrames(project,{...query,mark:'23'}).until,24);
  assert.equal(previewFrames(project,{...query,mark:'84'}).first,84);
  assert.equal(previewFrames(project,{...query,mark:'799'}).first,620);
  assert.equal(previewFrames(project,{...query,mark:'800'}).until,860);
  for(const follow of ['1,2,3','+1,2,12','1001,2,32','4,8,100','0,0,20 extra','file.mp4','1,2,20,-1'])
    assert.throws(()=>previewFrames(project,{...query,follow}));
  for(const fields of [{follow:query.follow},{...query,first:'0',until:'8'},{...query,mark:'860'}])
    assert.throws(()=>previewFrames(project,fields));
  const response={version:1,model:'translation',width:1280,height:720,from:0,to:60,reference:12,roi:{x:568,y:288,w:144,h:144},
    frames:Array.from({length:60},(_,i)=>({frame:i,confidence:1,matches:12,inliers:10,status:'tracked',center:{x:640,y:360}}))};
  const read=input=>followPoints(input,range,project.size);
  assert.throws(()=>read({...response,reference:13}));
  assert.throws(()=>followPoints(response,range,project.size,'turn'));
  assert.throws(()=>followPoints(response,range,project.size,'constructor'));
  const plane={...response,model:'homography',frames:structuredClone(response.frames)};
  plane.frames[0].inliers=3;
  plane.frames[1].center.x=1279.9999;
  const check=followPoints(plane,range,project.size,'plane');
  assert.deepEqual(check.slice(0,2),[null,null]);
  assert.equal(check[2].confidence,1);
  const line=(...xs)=>({width:400,height:400,frames:xs.length,points:xs.map(x=>x?{x,y:20}:null)});
  assert.deepEqual(divergence([line(0,4,1,1,1,0,1),line(0,7,5,12,2,0,0),line(0,4,1,1,4,0,1)]),[2,6]);
  assert.throws(()=>read({...response,width:640}));
  response.frames[0].status='lost';
  response.frames[1].confidence=.05;
  response.frames[2].inliers=1;
  response.frames[3].center.x=1290;
  const points=read(response);
  assert.deepEqual(points.slice(0,4),[null,null,null,null]);
  const correction=correctPath(points);
  correction.pin(0,150,140);
  correction.pin(3,180,200);
  assert.equal(correction.points()[1],null);
  correction.bridge(2);
  assert.deepEqual(correction.points()[1],{source:'bridge',x:160,y:160});
  assert.equal(correction.undo(),2);
  assert.equal(correction.points()[1],null);
  correction.clear(4);
  assert.equal(correction.points()[4],null);
  correction.reset(4);
  assert.equal(correction.points()[4].confidence,1);
  assert.equal(points[0],null);
});

test('a phone follows a moving detail, adjusts the path and plays either outcome offline',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:90000},async t=>{
    const {send,route,offer,origin,accessKey,scratchRoot,dir}=await cut(t,previewSettings.executable,true);
    const choice={...await offer(),mark:'48',follow:'500,500,32'};
    assert.equal((await send(route,choice,false)).status,401);
    assert.equal((await send(route,{...choice,follow:'0,2,fake'})).status,400);
    assert.equal((await send(route,{...choice,stamp:'earlier'})).status,409);
    const blank=await (await send(route,choice)).json();
    assert.ok(blank.points.every(value=>value===null));
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(18000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+route+'?rate=24');
    const view=key=>page.locator('[data-dt-'+key+']');
    const frame=async n=>view('frame').evaluate((field,n)=>{field.value=n;field.dispatchEvent(new Event('input'));},n);
    const fit=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('[data-bs-frame]').evaluate(el=>{el.value=24;el.dispatchEvent(new Event('input'));});
    await page.locator('[data-study-picker] > summary').tap();
    await page.locator('[data-bq-render]').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-bq-render]').disabled);
    assert.equal(await page.locator('[data-bq-status]').textContent(),'');
    await page.locator('[data-dt] > summary').tap();
    const bounds=await view('box').boundingBox();
    await view('box').tap({position:{x:bounds.width*.38,y:bounds.height*.48}});
    await view('method').selectOption('compare');
    await view('track').tap();
    const compare=page.locator('[data-dt] [data-mv]');
    await compare.waitFor();
    await fit(page);
    await compare.locator('[data-mv-cards] button').nth(1).tap();
    assert.equal(await compare.locator('[data-mv-use]').innerText(),'Use path B');
    await compare.locator('[data-mv-again]').tap();
    await view('box').waitFor();
    await view('method').selectOption('follow');
    await view('track').tap();
    await page.waitForFunction(()=>document.querySelector('[data-dt-cancel]').hidden);
    assert.equal(await view('status').textContent(),'');
    await view('title').waitFor();
    await fit(page);
    const download=async key=>{
      const [file]=await Promise.all([page.waitForEvent('download'),view(key).tap()]);
      assert.equal(await file.failure(),null);
      return readFile(await file.path());
    };
    await page.getByText('Take the motion into another editor').tap();
    const positions=JSON.parse(await download('data'));
    assert.equal(positions.first,0);
    assert.equal(positions.frames,48);
    assert.ok(positions.points.every(Boolean));
    assert.ok(Math.abs(positions.points[47].x-positions.points[0].x-376)<6);
    assert.equal(positions.sha256,hash(await download('save')));
    assert.ok(!Object.hasOwn(positions,'copy'));
    await view('hide').tap();
    assert.match(await view('here').textContent(),/Gap/);
    await view('undo').tap();
    assert.match(await view('here').textContent(),/Match/);
    await frame(12);
    await view('x').press('ArrowRight');
    await frame(14);
    await view('y').press('ArrowRight');
    await view('fill').tap();
    await frame(13);
    assert.match(await view('here').textContent(),/Between pins/);
    await view('undo').tap();
    const line='Signal </script><script>throw Error(1)</script> & go';
    await view('prompt').fill(line);
    await view('found').fill('The gate is open.');
    await view('missed').fill('The gate is closed.');
    await view('try').tap();
    const tryIt=view('test');
    await tryIt.locator('[data-dot-pass]').tap();
    assert.equal(await tryIt.locator('[data-dot-notice]').innerText(),'The gate is closed.');
    await fit(page);
    const html=await download('export');
    assert.doesNotMatch(html.toString(),/Secret ending|Private book|Signal-private|data-study|localhost|session_id|<script>throw/);
    const local=join(dir,'local-scene.html');
    await writeFile(local,html);
    const offline=await browser.newPage({offline:true,viewport:{width:320,height:740},hasTouch:true});
    offline.on('pageerror',error=>errors.push(error.message));
    offline.on('request',r=>{if(!/^(file|data):/u.test(r.url()))errors.push('network')});
    const dot=k=>offline.locator('[data-dot-'+k+']');
    await offline.goto(pathToFileURL(local).href);
    await dot('target').waitFor({timeout:5000});
    await fit(offline);
    assert.equal(await dot('notice').textContent(),line);
    await dot('target').tap();
    assert.equal(await dot('notice').textContent(),'The gate is open.');
    await dot('start').tap();
    await offline.waitForFunction(()=>document.querySelector('[data-dot-result]').textContent==='Passed by',null,{timeout:5500});
    assert.equal(await dot('notice').textContent(),'The gate is closed.');
    assert.deepEqual(errors,[]);
    assert.deepEqual(await readdir(scratchRoot),[]);
    await view('name').fill('The last ferry');
    const storeScene=async version=>{
      await view('keep').tap();
      await page.waitForFunction(()=>!document.querySelector('[data-dt-keep]').hasAttribute('aria-busy'));
      assert.match(await view('notice').textContent(),new RegExp('Saved in Studio · v'+version+'$'));
      return view('link').getAttribute('href');
    };
    const v1=await storeScene(1);
    await page.locator('input[name=audio]').uncheck();
    assert.ok(await view('result').isHidden());
    assert.equal(await view('video').getAttribute('src'),null);
    await page.setViewportSize({width:320,height:740});
    await page.goto(origin+v1);
    await view('title').waitFor();
    await fit(page);
    assert.equal(await view('prompt').inputValue(),line);
    assert.equal(await view('found').inputValue(),'The gate is open.');
    await page.getByText('Take the motion into another editor').tap();
    assert.equal((JSON.parse((await download('data')).toString())).points.filter(p=>p?.source==='pin').length,2);
    await view('found').fill('The ship has sailed.');
    const v2=await storeScene(2);
    assert.notEqual(v1,v2);
    await page.goto(origin+v2);
    await view('title').waitFor();
    assert.equal(await view('found').inputValue(),'The ship has sailed.');
    assert.equal(await view('name').inputValue(),'The last ferry');
    assert.equal(await page.locator('.dt-saved li').count(),2);
    await page.goto(origin+v1);
    await view('title').waitFor();
    assert.equal(await view('found').inputValue(),'The gate is open.');
    assert.deepEqual(errors,[]);
  });

test('a frame comparison uses matching bounded regions and rejects mixed preview requests',async()=>{
  const {frameRegions,readRegions}=await import('../src/bloodshot/picture-pair.mjs');
  const project={rate:'24',clips:[{at:0,duration:156,track:0}]};
  const request={frameA:'0',frameB:'155'};
  assert.deepEqual(previewFrames(project,request),{pair:[0,155],fps:24});
  assert.deepEqual(previewFrames(project,{frameA:'155',frameB:'0'}).pair,[155,0]);
  for(const change of [{frameA:'00'},{frameB:'156'},{frameA:'-1'},{frameB:'0'},{frameA:'1.5'},{frameA:undefined},
    {frameB:undefined},{frameB:'1e2'},{frameB:'file'},{mark:'45'},{first:'1'},{until:'25'},{audio:'include'},{captions:'include'},
    {follow:'{}'},{keep:'test'}])assert.throws(()=>previewFrames(project,{...request,...change}),{status:400});
  for(const [width,height] of [[1280,720],[720,1280]]){
    const {patches,cols,rows}=frameRegions(width,height);
    assert.equal(cols*rows,12);
    assert.deepEqual(patches[0].rect,[0,0,width,height]);
    assert.deepEqual(patches.at(-1).rect,[width-width/cols,height-height/rows,width,height]);
    const report={width,height,ren_orig_w:width,ren_orig_h:height,resized:false,
      patches:patches.map(p=>({...p,ref_luma:20,ren_luma:95,mae:76,ref_mean:[17.5,25,8],ren_mean:[90,90,110]}))};
    const parse=r=>readRegions(r,width,height,patches);
    assert.deepEqual(parse(report).at(-1),{a:20,b:95,delta:76,colorA:[18,25,8],colorB:[90,90,110]});
    assert.throws(()=>parse({...report,resized:true}),{status:409});
    for(const bad of [{rect:[0,0,1,1]},{name:'foreign'},{ref_luma:-1},{mae:NaN},{ren_mean:[256,0,0]}])
      assert.throws(()=>parse({...report,patches:report.patches.with(3,{...report.patches[3],...bad})}),{status:409});
  }
});

test('a color trial affects only the returning placement and preserves the Bloodshot mix',
  {skip:!previewSettings.executable||!ff,timeout:90000},async t=>{
  const {send,route,offer,dir,scratchRoot}=await cut(t,previewSettings.executable);
  const shape={...await offer(),first:'23',until:'151',audio:'include'};
  const adjust={...shape,gradeFrame:'124',light:'-25',warmth:'0'};
  assert.equal((await send(route,adjust,false)).status,401);
  assert.equal((await send(route,{...adjust,stamp:'old'})).status,409);
  for(const body of [{...await offer(),warmth:'3'},{...adjust,captions:'include'},{...adjust,gradeFrame:'151'}])
    assert.equal((await send(route,body)).status,400);
  const bytes=async(file,args)=>(await run('ffmpeg',['-v','error','-nostdin','-i',file,...args,'pipe:1'],
    {encoding:'buffer',maxBuffer:500000})).stdout;
  async function render(fields,name){
    const response=await send(route,fields);
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.equal(response.headers.get('content-type'),'video/mp4');
    const file=join(dir,name);
    await writeFile(file,Buffer.from(await response.arrayBuffer()));
    const audio=await bytes(file,['-map','0:a:0','-c:a','copy','-f','adts']);
    const video=await bytes(file,['-map','0:v:0','-vf','scale=24:16:flags=area','-pix_fmt','rgb24','-f','rawvideo']);
    const {streams}=await inspectMedia(file);
    return {audio,video,sound:streams.find(s=>s.type==='audio')};
  }
  const base=await render(shape,'original.mp4'),trial=await render(adjust,'adjusted.mp4');
  assert.ok(base.audio.length>1000);
  assert.equal(hash(trial.audio),hash(base.audio));
  assert.equal(trial.sound.durationSeconds,base.sound.durationSeconds);
  assert.equal(trial.sound.startSeconds,base.sound.startSeconds);
  const stride=24*16*3;
  for(const v of [base.video,trial.video])assert.equal(v.length,stride*128);
  for(let n=23;n<151;n++){
    let difference=0;
    for(let p=(n-23)*stride;p<(n-22)*stride;p++)difference+=Math.abs(base.video[p]-trial.video[p]);
    difference/=stride;
    assert.ok(n<120?difference<5:difference>12,'f'+n+' mean change '+difference);
  }
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('pinning a reviewed cut requires the same movie, timing, placement, project and mix',
  {skip:!previewSettings.executable||!ff,timeout:120000},async t=>{
  const {send,route,offer,dir,scratchRoot,store:{library},p}=await cut(t,previewSettings.executable);
  const fields={...await offer(),first:'119',until:'151',gradeFrame:'124',light:'-10',warmth:'5',audio:'include'};
  const initial=library.projectAssets(p);
  const preview=await send(route,fields);
  assert.equal(preview.status,200);
  const pinTrial=preview.headers.get('x-gamebrain-review');
  const bytes=Buffer.from(await preview.arrayBuffer());
  assert.match(pinTrial,/^[a-f0-9]{64}$/u);
  const reserve={...fields,pinTrial,trialTitle:'  Last light  '};
  for(const invalid of [{...fields,pinTrial},{...fields,trialTitle:'No proof'},{...reserve,pinTrial:'bad'},
    {...reserve,trialTitle:'Bad\nname'},{...await offer(),pinTrial,trialTitle:'No correction'}])
    assert.equal((await send(route,invalid)).status,400);
  assert.equal((await send(route,reserve,false)).status,401);
  for(const patch of [{gradeFrame:'125'},{light:'-8'},{until:'150'},{pinTrial:'1'.repeat(64)}])
    assert.equal((await send(route,{...reserve,...patch})).status,409);
  const {audio,...noMix}=reserve;
  assert.equal((await send(route,noMix)).status,409);
  assert.deepEqual(library.projectAssets(p),initial);
  const save=async()=>{
    const res=await send(route,reserve);
    const out=await res.json();
    assert.equal(res.status,200,JSON.stringify(out));
    return out;
  };
  const receipt=await save();
  assert.deepEqual(await save(),receipt);
  const [entry,...old]=library.projectAssets(p);
  assert.deepEqual(old,initial);
  assert.equal(entry.title,'Last light');
  assert.equal(receipt.link,'/studio/library/assets/'+entry.id+'#version-'+entry.version_id);
  const v=library.version(entry.id,entry.version_id);
  assert.match(v.label,/f119–150 .*24 fps .*Light -10 .*Warmth 5 .*sound/);
  assert.ok(v.credit.includes('Adjusted f120–150')&&v.credit.endsWith(pinTrial));
  assert.doesNotMatch(JSON.stringify(v),/Shore-private|Pulse-private|Signal-private/);
  assert.equal(hash(await readFile(join(dir,v.id))),hash(bytes));
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(await offer(),{stamp:fields.stamp,rate:'24'});
});

test('move original frame B to the selected project room, retry while walking and refuse a newer layout',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:70000},async t=>{
  const {route,store,origin,accessKey,p,other}=await cut(t,previewSettings.executable);
  const {places}=store.library;
  const site=places.add(p,{name:'Pier',latitude:21,longitude:12,heading:75,pitch:0,fov:68});
  const save=(project,space,name,from='')=>places.rooms.save(project,space,from,JSON.stringify({...observatory(),name}));
  save(other,'design','Other project');
  const first=save(p,site,'Old plan');
  const saved=save(p,site,'Pier & window',first.id);
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const context=page.context();
  context.setDefaultTimeout(17000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const posts=[],errors=[];
  context.on('weberror',e=>errors.push(e.error().message));
  context.on('request',r=>{
    if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))errors.push('offsite');
    if(r.method()==='POST')posts.push(r.url());
  });
  await page.goto(origin+route.split('/cuts/')[0]);
  await page.locator('[data-cs-shot]').last().tap();
  await page.locator('[data-cs-job=room]').tap();
  const q=k=>page.locator('[data-pair-'+k+']');
  await q('run').waitFor();
  assert.equal(await q('b').inputValue(),'150');
  assert.equal(await q('room').locator('option').count(),0);
  assert.doesNotMatch(await page.content(),/Pier &amp; window|Old plan|Other project/);
  assert.match(await q('status').textContent(),/moment is frame B/);
  const link=new URL(page.url());
  link.search='?rate=24';
  await page.goto(link.href);
  await q('run').tap();
  await page.locator('[data-pair-open-room]:enabled').waitFor();
  assert.equal(await q('title').textContent(),'A · Shot 2 f119 / B · Shot 3 f120');
  assert.deepEqual(await q('room').locator('option').allTextContents(),['Pier · Pier & window · v2','Practice · The Tide Room']);
  assert.equal(await q('room').inputValue(),site);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Resample both images to the same camera grid with the browser's own filter.
  const sample=el=>{
    const copy=document.createElement('canvas');
    copy.width=1080;copy.height=608;
    const c=copy.getContext('2d');
    c.drawImage(el,0,0,1080,608);
    return [127,328,547,771,977].flatMap(x=>Array.from(c.getImageData(x,411,1,1).data));
  };
  await page.locator('[data-pair-view="100"]').tap();
  const pixels=await q('canvas').evaluate(sample);
  await q('subject').tap();
  await q('light').fill('-15');
  assert.notDeepEqual(await q('canvas').evaluate(sample),pixels);
  posts.length=0;
  const open=async()=>{
    const [tab]=await Promise.all([context.waitForEvent('page'),q('open-room').tap()]);
    return tab;
  };
  const tab=await open(),el=k=>tab.locator('[data-camera-'+k+']');
  await el('target').waitFor();
  assert.equal(tab.url(),origin+'/studio/projects/'+p+'/places/'+site+'/layout');
  assert.equal(await tab.evaluate(()=>window.opener),null);
  assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await el('caption').textContent(),'Shot 3 · f120 · 24 fps · Original B');
  assert.deepEqual(await el('target').evaluate(sample),pixels);
  await el('scene').tap({position:{x:35,y:30}});
  assert.match(await el('step').textContent(),/same spot/);
  await el('move').tap();
  assert.equal(await el('open').textContent(),'Retry frame B');
  await el('open').tap();
  assert.match(await el('step').textContent(),/Pair 1 · Pick/);
  assert.deepEqual(await el('target').evaluate(sample),pixels);
  await el('close').tap();
  await el('open').tap();
  assert.ok(await el('target').isHidden());
  assert.equal(await el('caption').textContent(),'');
  await tab.close();
  assert.equal(places.rooms.latest(p,site).id,saved.id);
  save(p,site,'New door',saved.id);
  const changed=await open();
  await changed.locator('[data-message]').filter({hasText:'layout changed'}).waitFor();
  assert.ok(await changed.locator('[data-camera-dialog]').isHidden());
  assert.match(await q('room-note').textContent(),/layout changed/);
  const toggle=q('room-tools').locator('summary');
  await toggle.tap();
  await q('room').locator('option').first().waitFor({state:'detached'});
  assert.doesNotMatch(await page.content(),/Pier &amp; window/);
  await toggle.tap();
  await page.locator('[data-pair-open-room]:enabled').waitFor();
  assert.equal(await q('room').locator('option').first().textContent(),'Pier · New door · v3');
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
});

test('open B in Look Studio, keep a separate direction and prepare a private five-person light check',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:70000},async t=>{
  const {route,store,origin,accessKey,p}=await cut(t,previewSettings.executable);
  const chosen=store.looks.save(p,{action:'adopt',source:null,base:null,
    look:{...startingLook('anime'),name:'Original intent',direction:'Private author note'}});
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const context=page.context();
  context.setDefaultTimeout(15500);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+route+'?rate=24');
  const posts=[],errors=[];
  context.on('page',tab=>tab.on('pageerror',e=>errors.push(e.message)));
  context.on('request',req=>{
    if(req.method()==='POST')posts.push(req.postData());
    if(!req.url().startsWith(origin+'/')&&!req.url().startsWith('blob:'))errors.push('offsite');
  });
  const comparison=page.locator('[data-pair]'),item=k=>comparison.locator('[data-pair-'+k+']');
  await comparison.locator('summary').first().tap();
  await item('run').tap();
  await item('subject').tap();
  await comparison.locator('[data-pair-look]:enabled').waitFor();
  assert.ok(await item('motion').isDisabled());
  const [untouched]=await Promise.all([page.waitForEvent('popup'),item('look').tap()]);
  await untouched.getByText(/Original B on the left/).waitFor();
  assert.equal(await untouched.locator('[data-name]').inputValue(),'Shot 2 · Palette study');
  assert.equal(await untouched.locator('[data-grade=light]').inputValue(),'0');
  await untouched.close();
  await item('light').fill('-10');await item('warmth').fill('5');
  await comparison.locator('[data-pair-view="100"]').tap();
  const pixel=el=>Array.from(el.getContext('2d').getImageData(945,431,1,1).data);
  const b=await item('canvas').evaluate(pixel);
  const [studioTab]=await Promise.all([context.waitForEvent('page'),item('look').tap()]);
  const el=key=>studioTab.locator('[data-'+key+']');
  await studioTab.getByText(/Original B on the left/).waitFor();
  assert.equal(studioTab.url(),origin+'/studio/projects/'+p+'/look');
  assert.equal(await studioTab.evaluate(()=>window.opener),null);
  assert.equal(await el('versions').inputValue(),'');
  assert.equal(await el('grade=light').inputValue(),'-10');
  assert.equal(await el('grade=warmth').inputValue(),'5');
  assert.equal(await el('direction').inputValue(),'');
  assert.equal(await el('name').inputValue(),'Shot 2 · Light study');
  assert.equal(await el('wipe').inputValue(),'50');
  assert.deepEqual(await el('display').evaluate(pixel),b);
  assert.equal(await el('panel=grade').locator('[data-swatch]').count(),5);
  const palette=await el('swatch').evaluateAll(a=>a.map(i=>i.value));
  await el('pane=technique').tap();
  assert.equal(await el('panel=technique').locator('[data-swatch]').count(),5);
  assert.deepEqual(await el('swatch').evaluateAll(a=>a.map(i=>i.value)),palette);
  assert.equal(posts.length,1);
  await item('b').fill('85');
  assert.deepEqual(await el('display').evaluate(pixel),b);
  await el('name').fill('Blue reflected in glass');
  await el('save').tap();
  await studioTab.waitForURL(origin+'/studio/projects/'+p+'/look/*');
  const id=studioTab.url().split('/').at(-1);
  const version=store.looks.open(p,id);
  assert.equal(version.source,null);
  assert.equal(version.look.grade.light,-10);
  assert.equal(version.look.grade.warmth,5);
  assert.deepEqual(version.look.palette,palette);
  assert.equal(store.looks.current(p).id,chosen.active.id);
  assert.equal(posts.length,2);
  assert.ok(posts[1].length<4096);
  await el('lk-ask').locator('summary').first().tap();
  const brief=studioTab.locator('[data-lk-brief] [name=brief]');
  await brief.fill('Keep the background cool.');
  await el('lk-light').tap();await el('lk-light').tap();
  const body=await brief.inputValue();
  assert.ok(body.startsWith('Keep the background cool.'));
  assert.equal(body.split('exposure -10 and warmth 5').length,2);
  assert.doesNotMatch(body,/#[a-f0-9]{6}|glass|private|Shore|Signal|data:|http:/iu);
  assert.equal(posts.length,2);
  await el('lk-colors').tap();
  assert.ok((await brief.inputValue()).includes(palette.join(' ')));
  await studioTab.locator('[data-lk-brief] [type=submit]').tap();
  await el('lk-open').waitFor();
  const plan=store.workflows.open(p,(await el('lk-open').getAttribute('href')).split('/').at(-1)).plan;
  assert.equal(plan.jobs.length,5);
  assert.equal(plan.brief,await brief.inputValue());
  assert.equal(store.looks.current(p).id,chosen.active.id);
  assert.deepEqual(errors,[]);
});

test('a portrait treatment checks its frame count and closes both pipes when canceled',
  {skip:!ff,timeout:30000},async t=>{
  const {fullTreatment}=await import('../src/bloodshot/full-treatment.mjs');
  const dir=await mkdtemp(join(tmpdir(),'gb-look-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const ffmpeg=process.env.GAMEBRAIN_FFMPEG??'ffmpeg';
  const output=join(dir,'trial.mp4');
  await run(ffmpeg,['-v','error','-nostdin','-f','lavfi','-i','color=c=red:r=30:s=720x1280',
    '-frames:v','90','-c:v','libx264','-preset','ultrafast','-threads','2',join(dir,'review.mp4')]);
  const control=new AbortController();
  const data={dir,ffmpeg,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot},
    size:[720,1280],signal:control.signal,
    range:{fps:30,frames:90,correction:{look:startingLook('anime'),start:0,end:90}}};
  await assert.rejects(fullTreatment({...data,ffmpeg:join(dir,'missing')}),{status:409});
  const pending=assert.rejects(fullTreatment(data),{status:409});
  try{
    for(let n=0;n<250;n++){
      if((await readdir(dir)).includes('trial.mp4'))break;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    assert.ok((await readdir(dir)).includes('trial.mp4'));
  }finally{
    control.abort();
    await pending;
  }
  await rm(output);
  const range={...data.range,frames:89,correction:{...data.range.correction,start:1,end:2}};
  await assert.rejects(fullTreatment({...data,signal:new AbortController().signal,range}),{status:409});
  await rm(output,{force:true});
  await fullTreatment({...data,signal:new AbortController().signal,range:{...range,frames:90}});
  const [movie]=(await inspectMedia(output)).streams;
  assert.deepEqual([movie.frameCount,movie.width,movie.height],[90,720,1280]);
});

test('a full look renders the same ink, glow, grain and pixels on B alone with the original audio',
  {skip:!previewSettings.executable||!ff,timeout:140000},async t=>{
  const {send,route,offer,dir,scratchRoot,store:{looks,library},p}=await cut(t,previewSettings.executable);
  const look={...startingLook('anime'),name:'Signal on paper'};
  Object.assign(look.grade,{ink:85,grid:8,grain:20,glow:39});
  const {selected}=looks.save(p,{action:'save',source:null,base:null,look});
  const shape={...await offer(),first:'112',until:'137',audio:'include'};
  const request={...shape,gradeFrame:'121',gradeVersion:selected.id,treatment:'full'};
  for(const bad of [{...shape,treatment:'full'},{...request,treatment:'other'},
    {...shape,gradeFrame:'121',light:'8',warmth:'3',treatment:'full'}])
    assert.equal((await send(route,bad)).status,400);
  async function render(fields,name){
    const response=await send(route,fields);
    if(response.status!==200)assert.fail(await response.text());
    const movie=Buffer.from(await response.arrayBuffer());
    const file=join(dir,name);
    await writeFile(file,movie);
    const read=async args=>(await run('ffmpeg',['-v','error','-nostdin','-i',file,...args,'pipe:1'],
      {encoding:'buffer',maxBuffer:4000000})).stdout;
    const audio=await read(['-map','0:a:0','-c:a','copy','-f','adts']);
    const frame=n=>read(['-map','0:v:0','-vf','select=eq(n\\,'+n+')','-frames:v','1','-pix_fmt','rgba','-f','rawvideo']);
    return {frame,audio,sha:hash(movie),proof:response.headers.get('x-gamebrain-review')};
  }
  const base=await render(shape,'base.mp4');
  const styled=await render(request,'full.mp4');
  assert.equal(hash(styled.audio),hash(base.audio));
  const diff=(a,b)=>{
    assert.equal(a.length,1280*720*4);
    assert.equal(b.length,a.length);
    let delta=0;
    for(let i=0;i<a.length;i++)delta+=Math.abs(a[i]-b[i]);
    return delta/a.length;
  };
  assert.ok(diff(await base.frame(4),await styled.frame(4))<4);
  const before=await base.frame(13),after=await styled.frame(13);
  const expected=gradePixels(before,1280,720,look);
  assert.ok(diff(before,after)>8);
  assert.ok(diff(expected,after)<5);
  const pin={...request,pinTrial:styled.proof,trialTitle:'The light returns'};
  const {treatment,...color}=pin;
  assert.equal((await send(route,color)).status,409);
  const kept=await send(route,pin);
  assert.equal(kept.status,200);
  await kept.json();
  const [entry]=library.projectAssets(p);
  assert.match(entry.label,/Full look v1/);
  assert.equal(library.version(entry.id,entry.version_id).sha256,styled.sha);
  assert.equal(looks.current(p),null);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('saved colors move from Look Studio to B without adopting a version or exposing direction',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:110000},async t=>{
  const {route,store,origin,accessKey,p,other,send,offer}=await cut(t,previewSettings.executable);
  const looks=store.looks;
  const save=(project,name,style='anime',action='save')=>looks.save(project,{action,source:null,
    base:looks.view(project).base,look:{...startingLook(style),name,direction:'Private direction',avoid:'Private exclusions'}}).selected;
  const hidden=save(other,'Other project');
  const active=save(p,'Hand drawn','anime','adopt');
  const old=save(p,'Cold glass');
  for(let i=0;i<25;i++)save(p,'Study '+(i+1));
  const path='/studio/projects/'+p+'/look';
  const panel=await send(path+'?colors=latest');
  assert.equal(panel.status,200);
  const list=await panel.json();
  assert.equal(list.rows.length,25);
  assert.equal(list.active.id,active.id);
  assert.doesNotMatch(JSON.stringify(list),/Private|Other project|direction|avoid|source|crew|world|team/);
  assert.equal((await send(path+'?colors=0')).status,400);
  const req={...await offer(),gradeFrame:'121',gradeVersion:old.id,first:'120',until:'156'};
  for(const [data,status] of [[{gradeVersion:hidden.id},404],[{light:'0'},400],[{warmth:'5'},400],
    [{gradeFrame:''},400],[{frameA:'3',frameB:'4'},400],[{saved:JSON.stringify(active)},400]])
    assert.equal((await send(route,{...req,...data})).status,status);
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true});
  const errors=[],posts=[];
  page.context().setDefaultTimeout(24000);
  page.context().on('page',tab=>tab.on('pageerror',e=>errors.push(e.message)));
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  page.on('request',r=>{
    if(r.method()==='POST')posts.push(Object.fromEntries(new URLSearchParams(r.postData())));
    if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))errors.push('offsite');
  });
  await page.goto(origin+route+'?rate=24');
  const desk=page.locator('[data-pair]'),q=k=>desk.locator('[data-pair-'+k+']');
  await desk.locator('summary').first().tap();
  // The middle shot is a flat blue slate. Use the detailed returning shot for ink.
  await q('b').fill('121');
  await q('run').tap();
  await q('subject').tap();
  await q('light').fill('-7');
  await q('refresh').tap();
  await q('older').tap();
  await q('older').waitFor({state:'hidden'});
  assert.equal(await q('grades').locator('option').count(),28);
  await q('grades').selectOption(old.id);
  assert.ok(await q('manual').isHidden());
  assert.match(await q('treatment').textContent(),/Cold glass/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [tab]=await Promise.all([page.waitForEvent('popup'),q('look').tap()]);
  await tab.getByText(/Original B on the left/).waitFor();
  assert.equal(tab.url(),origin+path+'/'+old.id);
  assert.equal(await tab.locator('[data-name]').inputValue(),'Cold glass');
  assert.equal(await tab.locator('[data-direction]').inputValue(),'Private direction');
  await tab.locator('[data-name]').fill('Blue stone');
  await tab.locator('[data-grade=warmth]').fill('-4');
  await tab.locator('[data-save]').tap();
  await tab.waitForURL(u=>u.pathname.startsWith(path+'/')&&!u.pathname.endsWith(old.id));
  const v=looks.open(p,tab.url().split('/').at(-1));
  assert.equal(v.source,old.id);
  await tab.close();
  await q('refresh').tap();
  await q('grades').locator('option[value="'+v.id+'"]').waitFor({state:'attached'});
  assert.equal(await q('grades').inputValue(),old.id);
  await q('grades').selectOption(v.id);
  assert.match(await q('treatment').textContent(),/Blue stone .*warmth -4/);
  const pixels=()=>q('canvas').evaluate(el=>{
    const bytes=el.getContext('2d').getImageData(652,84,525,570).data;
    return bytes.reduce((total,n)=>total+n,0);
  });
  const colorOnly=await pixels();
  await q('full').check();
  assert.notEqual(await pixels(),colorOnly);
  await q('full').uncheck();
  assert.equal(await pixels(),colorOnly);
  await q('full').check();
  await q('motion').tap();
  await q('length').selectOption('shot');
  await q('render').tap();
  await q('reserve').waitFor();
  assert.match(await q('settings').innerText(),/Blue stone/i);
  assert.deepEqual(posts.at(-1),{...req,gradeVersion:v.id,audio:'include',treatment:'full'});
  await q('reserve').locator('summary').tap();
  await q('pin').tap();
  await q('asset').waitFor();
  const [saved]=store.library.projectAssets(p);
  const item=store.library.version(saved.id,saved.version_id);
  assert.ok(item.label.includes('Full look v'+v.version)&&item.credit.includes(v.id));
  // Even a second version with identical colors needs its own review.
  const another=looks.save(p,{action:'save',source:v.id,base:looks.view(p).base,look:v.look}).selected;
  assert.equal((await send(route,{...posts.at(-1),gradeVersion:another.id})).status,409);
  await q('back').tap();
  await q('grades').selectOption('');
  assert.ok(await q('manual').isVisible());
  assert.equal(await q('light').inputValue(),'-7');
  assert.equal(looks.current(p).id,active.id);
  assert.deepEqual(errors,[]);
});

test('review the light in motion, switch at B, save the trial and release both movies',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:90000},async t=>{
  const {route,origin,accessKey,scratchRoot}=await cut(t,previewSettings.executable);
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:320,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(25000);
  const posts=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+route+'?rate=24');
  page.on('request',r=>{
    if(r.method()==='POST')posts.push(Object.fromEntries(new URLSearchParams(r.postData())));
    if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))errors.push('offsite');
  });
  const desk=page.locator('[data-pair]'),q=k=>desk.locator('[data-pair-'+k+']');
  await desk.locator('summary').first().tap();
  await q('b').fill('85');
  await q('run').tap();
  await q('subject').tap();
  assert.ok(await q('motion').isDisabled());
  await q('light').fill('-15');
  await q('warmth').fill('5');
  await q('motion').tap();
  assert.ok(await q('mix').isChecked());
  await q('length').selectOption('shot');
  assert.match(await q('timing').innerText(),/Watch f48–119 .*shot 2 at f48–119/);
  await q('length').selectOption('3');
  assert.match(await q('timing').innerText(),/Watch f49–120 .*shot 2 at f49–119/);
  await q('length').selectOption('shot');
  await q('mix').uncheck();
  await q('render').tap();
  await q('unchanged').waitFor();
  assert.deepEqual(posts[1],{stamp:posts[0].stamp,rate:'24',first:'48',until:'120',gradeFrame:'85',light:'-15',warmth:'5'});
  assert.ok(await q('reel').evaluate(el=>el.scrollWidth<=el.clientWidth));
  const trial=await q('download').getAttribute('href');
  assert.match(trial,/^blob:/);
  await q('jump').tap();
  const checkFrame=()=>page.waitForFunction(()=>{
    const v=document.querySelector('[data-pair-movie]');
    return !v.seeking&&v.readyState>=2&&v.paused&&Math.abs(v.currentTime-37/24)<.01;
  });
  await checkFrame();
  await q('unchanged').tap();
  await q('flip').waitFor();
  await checkFrame();
  assert.equal(await q('edition').innerText(),'Original');
  assert.ok(await q('reserve').isHidden());
  assert.deepEqual(posts[2],{stamp:posts[0].stamp,rate:'24',first:'48',until:'120'});
  const base=await q('movie').getAttribute('src');
  assert.ok(base&&trial!==base);
  assert.equal(await q('download').getAttribute('href'),trial);
  const [file]=await Promise.all([page.waitForEvent('download'),q('download').tap()]);
  assert.equal(file.suggestedFilename(),'shot-2_f48-f119_light-15_warmth5.mp4');
  assert.ok((await readFile(await file.path())).length>512);
  await file.delete();
  await q('flip').tap();
  await checkFrame();
  assert.equal(await q('movie').getAttribute('src'),trial);
  await q('reserve').locator('summary').tap();
  await q('name').fill('   ');
  await q('pin').tap();
  assert.match(await q('message').innerText(),/title first/);
  assert.equal(posts.length,3);
  await q('name').fill('The long wait');
  await q('pin').tap();
  await q('asset').waitFor();
  assert.equal(await q('named').textContent(),'The long wait');
  assert.match(await q('asset').getAttribute('href'),/^\/studio\/library\/assets\/[\w-]+#version-[\w-]+$/u);
  assert.ok(await q('reel').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.deepEqual(posts[3],{...posts[1],trialTitle:'The long wait',pinTrial:posts[3].pinTrial});
  assert.match(posts[3].pinTrial,/^[0-9a-f]{64}$/u);
  await q('flip').tap();
  assert.ok(await q('result').isHidden());
  await q('flip').tap();
  assert.ok(await q('reserve').isHidden());
  assert.ok(await q('asset').isVisible());
  const pin=(await q('asset').getAttribute('href')).split('#version-')[1];
  const broken=(await q('film').getAttribute('href')).replace(pin,uuid());
  assert.equal((await page.request.get(origin+broken)).status(),409);
  for(const next of ['film','play']){
    const [tab]=await Promise.all([page.waitForEvent('popup'),q(next).tap()]);
    tab.setDefaultTimeout(10000);
    tab.on('pageerror',e=>errors.push(e.message));
    const step=key=>tab.locator('[data-qs-'+key+']');
    await step('landmark').waitFor();
    assert.equal(await step('source').inputValue(),pin);
    assert.equal(await step('rate').inputValue(),'24');
    assert.equal(await step('time').inputValue(),'37');
    assert.equal(await step('sound').inputValue(),'silent');
    await step('rate').selectOption('30');
    await step('time').press('Home');
    await step('return').tap();
    await tab.waitForFunction(()=>{
      const v=document.querySelector('[data-qs-video]');
      return !v.seeking&&v.paused&&Math.abs(v.currentTime-37/24)<.01;
    });
    assert.equal(await step('time').inputValue(),'37');
    assert.equal(await step('rate').inputValue(),'24');
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await step('method').selectOption('hold');
    assert.equal(await step('time').inputValue(),'37');
    await step('run').tap();
    await tab.locator(next==='film'?'[data-rf-make]':'[data-dt-name]').waitFor();
    assert.match(await tab.locator('[data-dt-here]').innerText(),/f37\b/);
    await tab.close();
  }
  assert.equal(posts.length,4);
  await q('mix').check();
  assert.ok(await q('player').isHidden());
  assert.equal(await q('movie').getAttribute('src'),null);
  assert.equal(await q('download').getAttribute('href'),null);
  assert.ok(await q('result').isHidden()&&await q('reserve').isHidden());
  await page.keyboard.press('Escape');
  assert.ok(await q('reel').isHidden());
  assert.equal(await q('light').inputValue(),'-15');
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(errors,[]);
});

test('compare four looks with the same playhead, pin only one and carry a different look back to B',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:150000},async t=>{
  const {origin,route,accessKey,p,store:{looks,library},scratchRoot}=await cut(t,previewSettings.executable);
  const versions=['pixel','anime','ink'].map(primary=>
    looks.save(p,{action:'save',source:null,base:null,look:{...startingLook(primary),name:primary}}).selected);
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(29000);
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+route+'?rate=24');
  await page.evaluate(()=>{
    const revoke=URL.revokeObjectURL.bind(URL);
    window.discarded=[];
    URL.revokeObjectURL=url=>{window.discarded.push(url);revoke(url);};
  });
  page.on('request',r=>{
    if(r.method()==='POST')sent.push(Object.fromEntries(new URLSearchParams(r.postData())));
    if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))errors.push('offsite');
  });
  const desk=page.locator('[data-pair]'),q=k=>desk.locator('[data-pair-'+k+']');
  const at=async heading=>{
    await page.waitForFunction(label=>{
      const v=document.querySelector('[data-pair-movie]');
      return document.querySelector('[data-pair-settings]').textContent.includes(label)&&!v.seeking&&
        v.readyState>=2&&v.paused&&Math.abs(v.currentTime-13/24)<.002;
    },heading);
    assert.ok(await q('reel').evaluate(e=>e.scrollWidth<=e.clientWidth));
    return q('movie').getAttribute('src');
  };
  await desk.locator('summary').first().tap();
  await q('b').fill('133');
  await q('run').tap();
  await q('subject').tap();
  await q('light').fill('-5');
  await q('motion').tap();
  await q('length').selectOption('shot');
  await q('render').tap();
  await q('jump').tap();
  const originalTrial=await at('Light -5');
  await q('reserve').locator('summary').tap();
  await q('name').fill('Hand adjusted');
  await q('alternatives').locator('summary').tap();
  const add=async(i,full)=>{
    await q('choices').selectOption(versions[i].id);
    await q('complete').setChecked(full);
    await q('another').tap();
    return at((full?'Full look v':'Look v')+(i+1));
  };
  const pixels=await add(0,true);
  assert.notEqual(pixels,originalTrial);
  assert.match(await q('download').getAttribute('download'),/_full-look-v1\.mp4/);
  assert.equal(await q('download').getAttribute('href'),pixels);
  await q('name').fill('Pixel coast');
  await q('pin').tap();
  await q('asset').waitFor();
  const pin=await q('asset').getAttribute('href');
  const [kept]=library.projectAssets(p);
  assert.equal(kept.title,'Pixel coast');
  assert.ok(pin.endsWith(kept.version_id));
  const variations=q('variations').locator('button');
  const flip=async(index,caption)=>{
    await variations.nth(index).tap();
    return at(caption);
  };
  assert.equal(await flip(0,'Light -5'),originalTrial);
  assert.equal(await q('name').inputValue(),'Hand adjusted');
  assert.ok(await q('result').isHidden());
  const paint=await add(0,false);
  assert.notEqual(paint,pixels);
  const ink=await add(2,false);
  assert.equal(await variations.count(),4);
  const count=sent.length;
  assert.equal(await add(0,true),pixels);
  assert.equal(await q('asset').getAttribute('href'),pin);
  await q('choices').selectOption(versions[1].id);
  await q('another').tap();
  assert.match(await q('message').textContent(),/Four looks/);
  assert.equal(sent.length,count);
  await q('unchanged').tap();
  await q('flip').waitFor();
  const original=await at('Comparing with');
  await q('meter').locator('summary').tap();
  await q('area').waitFor();
  const drawings=q('readings').locator('button');
  assert.equal(await drawings.count(),5);
  assert.equal(await drawings.first().getAttribute('aria-pressed'),'true');
  assert.match(await q('examining').textContent(),/Full look v1/);
  await q('area').selectOption('-1');
  assert.match(await q('finding').textContent(),/whole frame/);
  await q('area').selectOption('6');
  await drawings.last().tap();
  assert.equal(await at('Look v3'),ink);
  assert.match(await q('examining').textContent(),/Look v3/);
  const line=await q('finding').textContent();
  assert.match(line,/cut frame 133.*row 2, column 3.*Brightness.*low limit/);
  assert.ok((await q('consult').getAttribute('href')).endsWith('/colorist'+(await q('consult').evaluate(el=>el.hash))));
  await q('expert').selectOption('playability-specialist');
  const [tab]=await Promise.all([page.waitForEvent('popup'),q('consult').tap()]);
  await tab.locator('[data-study][open]').waitFor();
  assert.match(tab.url(),/\/team\/playability-specialist#bloodshot-g-[\d-]+$/u);
  const question=await tab.locator('[data-study-question]').innerText();
  assert.ok(question.includes(line),question);
  assert.match(question,/player can still spot the clue/);
  const [next]=await Promise.all([tab.waitForEvent('popup'),tab.locator('[data-film-next]').tap()]);
  await next.locator('[data-study][open]').waitFor();
  assert.match(next.url(),/\/team\/accessibility-qa-specialist#bloodshot-g-/u);
  const other=await next.locator('[data-study-question]').textContent();
  assert.ok(other.includes(line));
  assert.match(other,/when color alone is unreliable/);
  assert.doesNotMatch(other,/player can still spot the clue/);
  await next.close();
  assert.doesNotMatch(question,/Signal-private|look v3|\.mp4|\bink\b|pixel coast/iu);
  await tab.close();
  await drawings.nth(2).tap();
  assert.equal(await at('Full look v1'),pixels);
  await drawings.first().tap();
  assert.equal(await at('Comparing with'),original);
  assert.equal(sent.length,count+1);
  await q('flip').tap();
  assert.equal(await at('Full look v1'),pixels);
  assert.equal(await q('asset').getAttribute('href'),pin);
  await q('drop').tap();
  assert.equal(await at('Light -5'),originalTrial);
  assert.ok(await page.evaluate(url=>window.discarded.includes(url),pixels));
  assert.equal(await drawings.count(),0);
  assert.equal(await variations.count(),3);
  const anime=await add(1,true);
  await q('bring').tap();
  await q('reel').waitFor({state:'hidden'});
  assert.equal(await q('grades').inputValue(),versions[1].id);
  assert.equal(await q('full').isChecked(),true);
  assert.equal(looks.current(p),null);
  assert.equal(library.projectAssets(p).length,4);
  await page.waitForFunction(urls=>urls.every(url=>window.discarded.includes(url)),[originalTrial,paint,ink,original,anime]);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(errors,[]);
});

test('the host measures both sides of a saved cut without sending filenames or a clip',
  {skip:!previewSettings.executable||!ff,timeout:60000},async t=>{
  const {send,route,offer,scratchRoot}=await cut(t,previewSettings.executable);
  const req={...await offer(),frameA:'47',frameB:'48'};
  assert.equal((await send(route,req,false)).status,401);
  assert.equal((await send(route,{...req,stamp:'old'})).status,409);
  assert.equal((await send(route,{...req,frameB:'156'})).status,400);
  assert.equal((await send(route,{...req,first:'10',until:'25'})).status,400);
  const response=await send(route,req);
  if(!response.ok)assert.fail((await response.text()).slice(-250));
  assert.match(response.headers.get('cache-control'),/no-store/);
  const result=await response.json();
  assert.deepEqual(result.frames,[47,48]);
  assert.equal(result.regions.length,12);
  assert.deepEqual([result.width,result.height,result.cols,result.rows,result.fps],[1280,720,4,3,24]);
  assert.ok(result.images.length===2&&result.images.every(image=>image.startsWith('iVBOR')));
  assert.ok(result.whole.delta>25);
  assert.ok(result.whole.colorB[2]>result.whole.colorB[0]);
  assert.equal(JSON.stringify(result).includes('private.mp4'),false);
  const same=await send(route,{...req,frameA:'53',frameB:'57'});
  assert.equal(same.status,200);
  assert.ok((await same.json()).whole.delta<1);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('a creator compares a cut, selects the area, and opens a question with only the readings',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:80000},async t=>{
  const {route,origin,accessKey,scratchRoot}=await cut(t,previewSettings.executable);
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(18200);
  const posts=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',r=>{
    if(r.method()==='POST')posts.push(new URLSearchParams(r.postData()));
    if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))errors.push('offsite');
  });
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+route+'?rate=24');
  const panel=page.locator('[data-pair]'),q=k=>panel.locator('[data-pair-'+k+']');
  await panel.locator('summary').first().tap();
  assert.equal(await q('a').inputValue(),'47');
  assert.equal(await q('b').inputValue(),'48');
  const compare=async()=>{
    await q('run').tap();
    await q('run').waitFor();
    assert.ok(await q('results').isVisible(),await q('status').innerText());
  };
  await compare();
  assert.equal(posts.length,1);
  assert.deepEqual([...posts[0].keys()].sort(),['frameA','frameB','rate','stamp']);
  assert.match(await q('title').innerText(),/Shot 1 f47 .* Shot 2 f48/);
  const tiles=q('grid').getByRole('button');
  assert.equal(await tiles.count(),12);
  const peak=await q('place').innerText();
  const url=await q('ask').getAttribute('href');
  for(const width of [1280,375,320]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await tiles.first().tap();
  await tiles.first().press('ArrowRight');
  assert.equal(await tiles.nth(1).getAttribute('aria-pressed'),'true');
  await page.keyboard.press('ArrowDown');
  assert.match(await q('place').innerText(),/Row 2 .*Column 2/iu);
  await q('map').tap();
  assert.equal(await q('map').getAttribute('aria-pressed'),'true');
  await q('wipe').fill('25');
  assert.equal(await q('wipe').getAttribute('aria-valuetext'),'75% A and 25% B');
  await q('max').tap();
  assert.equal(await q('place').innerText(),peak);
  assert.equal(await q('ask').getAttribute('href'),url);
  await q('subject').tap();
  await q('light').waitFor();
  const sample=key=>panel.locator('[data-pair-detail="'+key+'"]').evaluate(el=>
    Array.from(el.getContext('2d').getImageData(14,10,1,1).data));
  const baseA=await sample('a'),baseB=await sample('b');
  assert.ok(await q('lut').isDisabled());
  await q('light').fill('12');
  await q('warmth').fill('-8');
  assert.equal(await q('map').getAttribute('aria-pressed'),'false');
  assert.equal(await q('ask').getAttribute('href'),url);
  assert.deepEqual(await sample('a'),baseA);
  const corrected=await sample('b');
  assert.ok(corrected[2]>baseB[2]&&corrected[1]>baseB[1]);
  assert.match(await q('now').innerText(),/B .* → /u);
  await q('original').tap();
  assert.deepEqual(await sample('b'),baseB);
  assert.ok(await q('lut').isDisabled());
  await q('original').tap();
  assert.deepEqual(await sample('b'),corrected);
  await q('subject').tap();
  await q('rest').waitFor();
  assert.deepEqual(await sample('b'),baseB);
  await q('subject').tap();
  await q('lut').waitFor();
  const [cube]=await Promise.all([page.waitForEvent('download'),q('lut').tap()]);
  assert.equal(cube.suggestedFilename(),'shot-2_light+12_warmth-8.cube');
  const table=await readFile(await cube.path(),'utf8');
  assert.equal(table,colorCube(shotLook(12,-8)));
  await cube.delete();
  await q('map').tap();
  assert.deepEqual(await sample('b'),baseB);
  await q('neutral').tap();
  assert.ok(await q('lut').isDisabled());
  assert.deepEqual(await sample('b'),baseB);
  for(const width of [1440,375,320]){
    await page.setViewportSize({width,height:760});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await tiles.nth(1).tap();
  assert.ok(await q('match').isEnabled());
  await q('match').tap();
  assert.notEqual(await q('light').inputValue(),'0');
  assert.equal(await q('warmth').inputValue(),'0');
  await q('max').tap();
  assert.equal(await q('ask').getAttribute('href'),url);
  await q('role').selectOption('continuity-editor');
  const link=await q('ask').getAttribute('href');
  assert.match(link,/\/team\/continuity-editor#bloodshot-p-24-1-47-2-48-4-(?:[0-9]+-){4}[0-9]+$/);
  const [tab]=await Promise.all([page.waitForEvent('popup'),q('ask').tap()]);
  await tab.locator('[data-study][open]').waitFor();
  const question=await tab.locator('[data-study-question]').innerText();
  assert.ok(question.includes(await q('note').innerText()));
  assert.doesNotMatch(question,/private|Signal|Shore|data:|https?:/i);
  await tab.close();
  assert.equal(posts.length,1);
  await q('join').selectOption('120');
  assert.ok(await q('results').isHidden());
  assert.equal(await q('ask').getAttribute('href'),null);
  assert.equal(await q('a').inputValue(),'119');
  await page.locator('[data-bs-shot]').nth(2).tap();
  await page.locator('[data-bs-next]').tap();
  await panel.locator('[data-pair-take="A"]').tap();
  assert.equal(await q('a').inputValue(),'121');
  await q('b').fill('121');
  assert.ok(await q('run').isDisabled());
  await q('b').fill('0');
  await compare();
  assert.equal(await q('light').inputValue(),'0');
  assert.ok(await q('light').isHidden());
  assert.match(await q('note').innerText(),/shot 3 at cut frame 121 .*shot 1 at cut frame 0/);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(errors,[]);
});

test('source balance changes reach the encoded preview, its choice and a separate editable project',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:90000},async t=>{
    const {route,send,offer,origin,accessKey,p,store,scratchRoot}=await cut(t,previewSettings.executable);
    const fields={...await offer(),audio:'include'};
    for(const balance of ['voice=+2','effects=-19','location=7','voice=5,voice=6','voice=01','voice=0','file=2','voice=1,']){
      assert.equal((await send(route,{...fields,balance,mixPack:'export'})).status,400);
    }
    const adjust={...fields,balance:'voice=-6,location=-6'};
    assert.equal((await send(route,adjust)).status,400);
    assert.equal((await send(route,{...adjust,mixPack:'export',cues:'find'})).status,400);
    assert.equal((await send(route,{...fields,balance:'effects=-2',cues:'find',first:'12',until:'84'})).status,400);
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:320,height:800},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(20000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+route+'?rate=24');
    await page.locator('[data-watch] > summary').tap();
    const q=k=>page.locator('[data-watch-'+k+']');
    const d=k=>q('workshop').locator('[data-dt-'+k+']');
    await q('mix').check();
    await q('first').fill('12');
    await q('length').selectOption('3');
    await q('cues').check();
    await q('render').tap();
    await q('map').waitFor();
    const meter=async()=>[...(await q('readout').innerText()).matchAll(/(-?\d+\.\d+) LUFS · (-?\d+\.\d+) dBTP/gu)]
      .map(([,i,tp])=>[+i,+tp]);
    const [a]=await meter();
    assert.ok(a,await q('readout').innerText());
    await q('scrub').evaluate(s=>{s.value=36;s.dispatchEvent(new Event('input'));});
    await q('add').tap();
    await q('mixer').locator('summary').tap();
    const faders=q('faders').locator('input');
    assert.equal(await faders.count(),2);
    for(const el of await faders.all())await el.evaluate(input=>{input.value=-6;input.dispatchEvent(new Event('input'));});
    await q('try-levels').tap();
    await page.waitForFunction(()=>document.querySelector('[data-watch-stop-levels]').hidden);
    assert.ok(await q('ab').isVisible(),await q('level-status').innerText());
    const [,b]=await meter();
    assert.ok(a.every((v,i)=>Math.abs(v-b[i]-6)<.65),JSON.stringify({a,b}));
    assert.equal(await q('marks').locator('button').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const position=async()=>{
      await page.waitForFunction(()=>{const v=document.querySelector('[data-watch-video]');return v.readyState>=2&&!v.seeking;});
      assert.match(await q('time').innerText(),/^f48/u);
    };
    await position();
    const url=await q('video').getAttribute('src');
    await q('original').tap();
    await position();
    assert.notEqual(await q('video').getAttribute('src'),url);
    assert.ok(await q('project').isHidden());
    await q('variation').tap();
    await position();
    assert.equal(await q('download').getAttribute('href'),url);
    const [download]=await Promise.all([page.waitForEvent('download'),q('download').tap()]);
    assert.match(download.suggestedFilename(),/mix-b\.mp4$/u);
    const [archive]=await Promise.all([page.waitForEvent('download'),q('save-b').tap()]);
    assert.match(archive.suggestedFilename(),/mix-b\.zip$/u);
    const files=unzipSync(await readFile(await archive.path()));
    const project=JSON.parse(Buffer.from(files['cut.json']));
    const baseline=unzipSync(new Uint8Array(await (await send(route,fields)).arrayBuffer()));
    const original=JSON.parse(Buffer.from(baseline['cut.json']));
    for(const clip of original.clips)if(['narration','shot01','shot03'].includes(clip.id))clip.gain_db=+((clip.gain_db??0)-6).toFixed(3);
    assert.deepEqual(project,original);
    assert.match(Buffer.from(files['Read me.md']).toString(),/Mix B/u);
    await q('action').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-watch-create]').disabled);
    await q('create').tap();
    await d('keep').tap();
    await d('link').waitFor();
    const id=(await d('link').getAttribute('href')).split('/').at(-1);
    const saved=store.library.playable.source(p,id);
    assert.equal(saved.row.origin.balance,'location=-6,voice=-6');
    assert.equal(saved.track.digest,hash(await readFile(await download.path())));
    await q('first').fill('25');
    assert.ok(await q('levels').isHidden());
    assert.deepEqual(await readdir(scratchRoot),[]);
    assert.deepEqual(errors,[]);
  });

test('the Content Studio picture pass opens the second use of a shot and keeps departments reachable',
  {skip:!ff||!chrome,timeout:70000},async t=>{
    const {route,send,origin,accessKey,p,other,content,id,a,store}=await cut(t,previewSettings.executable);
    const home=route.split('/cuts/')[0];
    const foreign=content.create(other,{title:'Other project',format:'portrait'});
    assert.equal((await send(home+'?cut='+foreign)).status,404);
    const blank=content.create(p,{title:'<new> short',format:'portrait'});
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+home);
    const ui=k=>page.locator('[data-cs-'+k+']');
    await ui('filter').waitFor();
    assert.equal(await ui('shot').count(),3);
    assert.equal(await ui('group').count(),8);
    assert.equal(await page.locator('.cs-tools a:not([data-cs-jump])').count(),previewSettings.executable?51:50);
    const openPrint=page.locator('.cs-tools a[href="'+home+'/details/print"]');
    assert.equal(await openPrint.textContent(),'Open print ZIP');
    assert.equal(await page.locator('.cs-tools a[href="'+home+'/details/new?artwork=1"]').count(),previewSettings.executable?1:0);
    await ui('filter').fill('title ZIP');
    assert.ok(await page.locator('.cs-tools a[href="'+home+'/details/titles"]').isVisible());
    await ui('filter').fill('print ZIP');
    assert.ok(await openPrint.isVisible());
    await ui('filter').fill('Bloodshot');
    assert.ok(await ui('jump').isVisible());
    await ui('filter').clear();
    assert.equal(await page.locator('.cs-cuts [aria-current]').getAttribute('href'),home+'?cut='+id+'#current-cut');
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const width of [1280,375,320]){
      await page.setViewportSize({width,height:850});
      await fit();
    }
    await ui('filter').fill('Blender shots');
    assert.equal(await page.locator('[data-cs-group]:visible').count(),1);
    await page.getByRole('link',{name:'Blender shots',exact:true}).waitFor();
    await fit();
    await ui('filter').fill('voicelessxyz');
    assert.match(await ui('match').textContent(),/No matches/u);
    await ui('filter').clear();
    assert.equal(await page.locator('[data-cs-group][open]').count(),0);
    for(const team of await ui('team').all()){
      const next=await send(await team.getAttribute('href'));
      assert.equal(next.status,200);
      await next.text();
    }
    await ui('shot').nth(1).tap();
    const video=ui('film');
    assert.equal(await video.evaluate(v=>v.muted),true);
    const seek=async n=>{
      await ui('seek').evaluate((s,value)=>{s.value=String(value);s.dispatchEvent(new Event('input'));},n);
      await page.waitForFunction(()=>{const v=document.querySelector('[data-cs-film]');return v.readyState>=2&&!v.seeking;});
    };
    await seek(4880);
    await ui('play').tap();
    await page.waitForFunction(()=>document.querySelector('[data-cs-at]').textContent.includes('3 / 3'));
    await ui('play').tap();
    await seek(5250);
    assert.ok(Math.abs(await video.evaluate(v=>v.currentTime)-2.25)<.03);
    const target=await ui('edit').getAttribute('href');
    assert.equal(target,route+'#shot-2-250-'+content.shelf(p,id).stamp);
    if(previewSettings.executable){
      for(const job of ['color','play','sound','titles']){
        await page.goto(origin+home);
        await ui('filter').waitFor();
        await seek(5250);
        await page.locator('[data-cs-job="'+job+'"]').tap();
        await page.locator('[data-bs-shot][aria-pressed=true]').nth(0).waitFor();
        const rate=Number(await page.locator('[data-bs-deck]').getAttribute('data-rate'));
        const frame=5*rate+Math.floor(rate/4);
        await page.waitForFunction(n=>+document.querySelector('[data-bs-frame]').value===n,frame);
        assert.equal(await page.locator('[data-bs-shot]').last().getAttribute('aria-pressed'),'true');
        if(job==='titles'){
          const render=page.locator('[data-watch-render]');
          assert.equal(await render.textContent(),'Render and write');
          assert.ok(!await page.locator('[data-watch-cues]').isChecked());
          await render.tap();
          await page.locator('[data-watch-letters][open]').waitFor();
          assert.match(await page.locator('[data-bt-clock]').textContent(),new RegExp('^f'+frame+' '));
          assert.match(await page.locator('[data-bt-length]').textContent(),new RegExp('^f'+frame+'–'));
          await page.locator('[data-bt-close]').tap();
        }else if(job==='color'){
          assert.equal(await page.locator('[data-pair-b]').inputValue(),String(frame));
          assert.ok(await page.locator('[data-pair-run]').isVisible());
        }else{
          assert.ok(await page.locator('[data-watch-cues]').isChecked());
          await page.locator('[data-watch-render]').tap();
          await page.locator('[data-watch-map]').waitFor();
          assert.ok((await page.locator('[data-watch-time]').textContent()).startsWith('f'+frame+' '));
        }
      }
    }
    // Return to the shelf. Another device changes the timeline before this link is opened.
    await page.goto(origin+home);
    content.addClip(p,id,{versionId:a,start:'0',end:'0.75'});
    await page.goto(origin+target);
    await page.waitForFunction(()=>document.querySelector('[data-bs-error]').textContent.includes('cut changed'));
    await page.goto(origin+home+'?cut='+blank);
    assert.equal(await ui('screen').count(),0);
    await page.getByRole('link',{name:'Add a shot →'}).waitFor();
    store.library.unpin(p,a);
    const missing=await (await send(home+'?cut='+id)).text();
    assert.match(missing,/Reconnect the original footage/u);
    assert.ok(!missing.includes('data-cs-film'));
    assert.deepEqual(errors,[]);
  });

test('draft comparison uses the source clock and exact stored take decision for each interval',()=>{
  const first=[['A',0,1000],['A',500,1500,'t','r1']];
  assert.deepEqual(differences(first,first),[]);
  assert.deepEqual(differences(first,[['A',0,1000],['A',500,1500,'t','r2']]),
    [{start:1000,end:2000,a:2,b:2,reason:'Different take review'}]);
  assert.deepEqual(differences(first,[['A',0,1000],['A',500,1500]]).map(x=>x.reason),['Different take link']);
  assert.deepEqual(differences(first,[['A',0,1000],['A',700,1800]]).map(x=>[x.reason,x.start]),
    [['Different source time',1000],['B continues',2000]]);
  assert.deepEqual(differences([['A',0,1500]],[['A',0,750],['A',750,1500]]),
    [{start:750,end:1500,a:1,b:2,reason:'Different shot boundary'}]);
});

test('only exact adjacent repeats get jumps and non-destructive trim proposals',()=>{
  const x=['A',400,1450,'t1','d1'],y=['A',1300,2000,'t2','d2'];
  assert.deepEqual(repeatedAction([['B',50,250],x,y]),[{i:2,start:1300,end:1450,first:1100,second:1250,join:1250,
    repairs:[{i:2,shot:['A',1450,2000,'t2','d2']},{i:1,shot:['A',400,1300,'t1','d1']}]}]);
  assert.deepEqual(repeatedAction([x,['A',1450,2300],['B',1500,1800],x]),[]);
  assert.deepEqual(repeatedAction([x,['A',700,900]])[0].repairs,[{i:1}]);
  assert.deepEqual(repeatedAction([x,x])[0].repairs,[{i:1},{i:0}]);
  assert.deepEqual(repeatedAction([y,x])[0].repairs,[]);
  assert.deepEqual(repeatedAction([x,['A',475,1500]])[0].repairs,[]);
});

test('check repeated source moments on a phone, try one trim and undo before saving',
  {skip:!ff||!chrome,timeout:30000},async t=>{
  const {origin,accessKey,p,route,content,a,b}=await cut(t);
  const base=route.split('/cuts/')[0]+'/assembly',id=uuid();
  const shots=[[b,0,500],[a,100,1700],[a,800,1950]];
  await content.assembly.saveDraft(p,{request:id,title:'Echo',format:'portrait',parent:'',shots:JSON.stringify(shots)},()=>{},()=>{});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  page.setDefaultTimeout(6000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=k=>page.locator('[data-as-'+k+']');
  await page.goto(origin+base+'?draft='+id);
  await el('repeat-count').tap();
  const action=name=>el('matches').getByRole('button',{name});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const [name,at] of [['First use',1200],['Second use',2100],['Watch join',1350]]){
    await action(name).tap();
    assert.equal(await page.locator('[data-cs-seek]').inputValue(),String(at));
  }
  await action('Trim 0.900 s from shot 3').tap();
  assert.equal(await el('pass').isVisible(),false);
  assert.equal(await el('repeats').isVisible(),false);
  assert.match(await el('order').locator('li').last().innerText(),/1\.700 → 1\.950/);
  await el('undo').tap();
  assert.match(await el('order').locator('li').last().innerText(),/0\.800 → 1\.950/);
  assert.ok(await el('matches').isVisible());
  assert.equal(await el('draft').isEnabled(),false);
  assert.deepEqual(content.assembly.resume(p,id).draft,shots);
});

test('combine saved shots on a common clock, preserving trims and independent take decisions',()=>{
  const left=[['A',300,3300,'t','older'],['C',100,600]];
  const right=[['B',200,800],['A',900,1300,'t','newer'],['B',0,1100],['B',0,2300],['C',0,500]];
  function compose(a,b,...keys){
    return combineShots(a,b,alternatives(a,b,differences(a,b)),keys).shots;
  }
  assert.deepEqual(compose(left,right,'2'),[
    ['A',300,900,'t','older'],right[1],['A',1300,3300,'t','older'],left[1]]);
  assert.deepEqual(compose(left,right,'end','1'),[right[0],['A',900,2400,'t','older'],right[3],right[4]]);
  assert.deepEqual(compose(right,left,'end'),[...right.slice(0,3),['B',0,1400]]);
  assert.deepEqual(compose(right,left,'2','1','end'),left);
  assert.deepEqual(compose(left,right,'3','2','1','end'),right);
  assert.throws(()=>compose(left,right,'1','1'));
  assert.throws(()=>compose(left,right,'4'));
  assert.throws(()=>compose(left,right));
  assert.throws(()=>compose([['C',0,650],['C',100,2000]],right,'1'),/less than 0.1/);
  const split=[['C',0,450],['C',450,890]];
  assert.deepEqual(compose([['C',0,890]],split,'2'),split);
  assert.deepEqual(compose(split,[['C',0,890]],'1'),[['C',0,890]]);
});

test('switch between silent drafts on a phone at the same source change or beyond one ending',
  {skip:!ff||!chrome,timeout:40000},async t=>{
  const {origin,accessKey,p,other,route,send,content,a,b}=await cut(t);
  const base=route.split('/cuts/')[0]+'/assembly';
  const save=async(title,shots)=>{
    const request=uuid();
    assert.equal((await send(base+'?draft',{request,title,shots:JSON.stringify(shots),format:'landscape',parent:''})).status,200);
    return request;
  };
  const first=await save('Open on the shore',[[a,500,1500],[b,0,1800]]);
  const second=await save('Hold on the lamp',[[a,500,1500],[a,2200,4000],[b,500,1500]]);
  const pair=base+'?pair='+first+'.'+second;
  assert.equal((await send(pair.replace(p,other))).status,404);
  assert.equal((await send(pair+'&clip='+a)).status,400);
  assert.equal((await send(base+'?pair='+first+'.'+first)).status,400);
  assert.equal((await send(base.replace(p,other)+'?drafts&against='+first)).status,404);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  page.setDefaultTimeout(6000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.url())});
  const el=k=>page.locator('[data-as-'+k+']');
  await page.goto(origin+base+'?drafts');
  await el('hold').last().tap();
  await el('compare').tap();
  await page.waitForURL(origin+pair);
  const time=async(side,at,pin,ms)=>{
    const screen=el('watch').nth(side);
    assert.ok(await screen.isVisible());
    assert.equal(await screen.locator('[data-cs-seek]').inputValue(),String(at));
    assert.equal(await page.locator('[data-cs-film][src]').count(),1);
    assert.ok((await screen.locator('video').getAttribute('src')).includes(pin));
    await page.waitForFunction(value=>{
      const v=document.querySelector('[data-as-watch]:not([hidden]) video');
      return v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime*1000-value)<2;
    },ms);
  };
  await time(0,1000,b,0);
  await el('view').last().tap();
  await time(1,1000,a,2200);
  await el('lead').tap();
  await time(1,0,a,500);
  await el('changes').selectOption('2800');
  await time(1,2800,b,500);
  await el('view').first().tap();
  await time(0,2799,b,1799);
  assert.match(await el('where').innerText(),/ended/);
  await el('view').last().tap();
  await time(1,2800,b,500);
  await page.locator('.as-deltas summary').tap();
  await el('go').first().tap();
  await time(1,1000,a,2200);
  for(const bad of ['2&take=2','3','end&at=1000','end&discussion=x',''])
    assert.equal((await send(pair+'&take='+bad)).status,400);
  await el('combine').locator('summary').tap();
  assert.equal(await el('combined').isEnabled(),false);
  await el('take').last().check();
  await el('reset').tap();
  assert.equal(await el('take').last().isChecked(),false);
  await el('take').first().check();
  assert.equal(await el('combined').isEnabled(),true);
  const next=page.waitForEvent('popup');
  await el('combined').tap();
  const combined=await next;
  combined.setDefaultTimeout(8000);
  combined.on('pageerror',e=>errors.push(e.message));
  const room=combined.locator('[data-as-room]');
  assert.deepEqual(JSON.parse(await room.getAttribute('data-selection')),[[a,500,1500],[a,2200,4000]]);
  assert.equal(await room.getAttribute('data-parent'),first);
  assert.equal(content.assembly.history(p,'').history.rows.length,2);
  await combined.locator('[data-as-draft]').tap();
  await combined.waitForURL(/assembly\?draft=/);
  const id=new URL(combined.url()).searchParams.get('draft');
  assert.deepEqual(content.assembly.resume(p,id).draft,[[a,500,1500],[a,2200,4000]]);
  assert.equal(content.assembly.resume(p,id).saved.parent,first);
  assert.equal(content.assembly.resume(p,id).saved.alternate,second);
  const start=combined.locator('[data-as-original]');
  assert.ok((await start.getAttribute('href')).endsWith('?origin='+id));
  assert.equal((await send(base+'?origin='+first)).status,404);
  assert.equal((await send(base.replace(p,other)+'?origin='+id)).status,404);
  assert.equal((await send(base+'?origin='+id+'&draft='+first)).status,400);
  const initial=await send(base+'?origin='+id);
  assert.equal(initial.status,200);
  assert.ok((await initial.text()).includes('data-combined="'+second+'.2"'));
  assert.deepEqual(content.assembly.resume(p,first).draft,[[a,500,1500],[b,0,1800]]);
  assert.equal(content.assembly.resume(p,second).draft.length,3);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(content.list(p).length,1);
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
});

test('save alternate rough cut drafts from the same sequence and reopen without making a cut',
  {skip:!ff||!chrome,timeout:45000},async t=>{
  const {origin,accessKey,p,other,route,send,content,a,b}=await cut(t);
  const base=route.split('/cuts/')[0]+'/assembly';
  const order=[[a,2000,3500],[b,0,4000],[a,0,2000]];
  const request=uuid(),payload={request,parent:'',title:'Harbor <img>',format:'portrait',shots:JSON.stringify(order)};
  const path=base+'?draft',first=base+'?draft='+request;
  assert.equal((await send(path,payload,true,'https://outside.invalid')).status,403);
  assert.equal((await send(path.replace(p,other),payload)).status,400);
  assert.equal((await send(path,{...payload,shots:JSON.stringify([[a,0,8000]])})).status,409);
  assert.equal((await send(path,{...payload,parent:uuid()})).status,409);
  assert.equal((await send(path,{...payload,notes:'not accepted'})).status,400);
  for(let i=0;i<2;i++)assert.deepEqual(await (await send(path,payload)).json(),{id:request,number:1});
  assert.equal((await send(path,{...payload,title:'Different'})).status,409);
  assert.equal((await send(first+'&clip='+a)).status,400);
  assert.equal((await send(base+'?drafts=0')).status,400);
  assert.equal((await send(first.replace(p,other))).status,404);
  assert.doesNotMatch(await (await send(base.replace(p,other)+'?drafts')).text(),/Harbor/);
  assert.doesNotMatch(await (await send(base+'?drafts')).text(),/Harbor <img>/);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:320,height:740},hasTouch:true});
  ctx.setDefaultTimeout(7500);
  await ctx.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[];
  ctx.on('weberror',e=>errors.push(e.error().message));
  const page=await ctx.newPage();
  const as=k=>page.locator('[data-as-'+k+']');
  const savedOrder=async()=>JSON.parse(await as('room').getAttribute('data-selection'));
  for(const [i,title] of ['Start on shore','Hold on the signal'].entries()){
    await page.goto(origin+base+'?drafts');
    await as('resume').last().tap();
    await as('opened').waitFor();
    assert.equal(await as('format').inputValue(),'portrait');
    assert.equal(await as('title').inputValue(),payload.title);
    assert.deepEqual(await savedOrder(),order);
    assert.ok(await as('draft').isDisabled());
    await as('title').fill(title);
    await as('order').getByRole('button',{name:'Move up shot '+(i+2)}).tap();
    await as('draft').tap();
    await as('opened').filter({hasText:'Draft '+(i+2)}).waitFor();
    assert.match(await as('opened').innerText(),/From draft 1/);
    assert.deepEqual(await savedOrder(),i?[order[0],order[2],order[1]]:[order[1],order[0],order[2]]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.goto(origin+base+'?drafts');
  assert.equal(await as('resume').count(),3);
  assert.match(await as('resume').first().innerText(),/Hold on the signal/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(content.list(p).length,1);
  assert.deepEqual(errors,[]);
});

test('collect trims and whole clips from Project footage, reopen a private draft and save just the new cut',
  {skip:!ff||!chrome,timeout:60000},async t=>{
  const {origin,accessKey,p,other,route,send,content,a,b,id}=await cut(t);
  const home=route.split('/cuts/')[0],path=home+'/assembly?selection';
  const original=content.details(p,id).clips;
  const selection=[[a,2000,3500],[b,0,4000],[a,0,2000]];
  const draft=(list,url=path)=>send(url,{shots:JSON.stringify(list)});
  assert.equal((await draft([])).status,400);
  assert.equal((await draft([[a,0,99]])).status,400);
  assert.equal((await draft([[a,0,5001]])).status,409);
  assert.equal((await draft(selection,path.replace(p,other))).status,400);
  assert.equal(content.list(p).length,1);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
  ctx.setDefaultTimeout(14500);
  await ctx.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const page=await ctx.newPage();
  const errors=[],save=[];
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  page.on('pageerror',e=>errors.push(e.message));
  ctx.on('request',r=>{if(r.method()==='POST'&&r.url()===origin+home+'/assembly')save.push(r.url())});
  await page.goto(origin+home+'/footage');
  const get=k=>page.locator('[data-fp-'+k+']');
  const pick=async title=>{
    if(await get('back').isVisible())await get('back').tap();
    await get('search').fill(title);
    await get('list').getByText(title,{exact:true}).tap();
  };
  await pick('Signal');
  const trim=get('uses').locator('[data-fp-add]');
  await trim.last().tap();
  await pick('Shore');
  await get('work').locator('[data-fp-add]').tap();
  await get('total').filter({hasText:'2 shots'}).waitFor();
  await pick('Signal');
  await trim.first().tap();
  await trim.first().tap();
  await get('total').tap();
  await get('order').getByText('Remove').last().tap();
  assert.match(await get('total').innerText(),/3 shots · 7\.50 s/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [editor]=await Promise.all([ctx.waitForEvent('page'),get('choices').locator('[type=submit]').tap()]);
  const as=k=>editor.locator('[data-as-'+k+']');
  await as('order').locator('li').nth(2).waitFor();
  assert.equal(editor.url(),origin+path);
  assert.equal(await editor.evaluate(()=>!!window.opener),false);
  assert.equal(await as('file').inputValue(),a);
  assert.deepEqual(JSON.parse(await as('room').getAttribute('data-selection')),selection);
  assert.deepEqual(save,[]);
  assert.equal(content.list(p).length,1);
  await as('title').fill('A different order');
  await as('order').getByRole('button',{name:'Move up shot 2'}).tap();
  await as('save').tap();
  await editor.waitForURL(url=>url.searchParams.has('cut'));
  const saved=new URL(editor.url()).searchParams.get('cut');
  assert.deepEqual(content.details(p,saved).clips.map(c=>[c.version_id,c.start_ms,c.end_ms]),
    [selection[1],selection[0],selection[2]]);
  assert.deepEqual(content.details(p,id).clips,original);
  assert.equal(await get('order').locator('li').count(),3);
  assert.equal(save.length,1);
  assert.deepEqual(errors,[]);
});

test('collect a logged take into a new cut with its exact decision and clear its link when the source changes',
  {skip:!ff||!chrome,timeout:50000},async t=>{
  const {origin,accessKey,p,other,store,route,send,content,a,b}=await cut(t);
  const home=route.split('/cuts/')[0],path=home+'/assembly';
  const board=store.storyboards.create(p,{requestId:uuid(),title:'North pier',format:'landscape',intent:'Break eye contact.'});
  const shot=uuid(),noop=()=>{};
  store.storyboards.update(p,board,'add',shot,{expected:'1',title:'Wait',picture:'Hold still.'});
  const anchor={board,shot,version:2};
  const take=await store.takes.log(p,anchor,{request:uuid(),reference:'',file:a,
    start:'1',end:'2',stage:'test',delta:'Pause.'},noop,noop);
  const decision=expected=>store.takes.review(p,take.id,{request:uuid(),decision:'keep',expected,note:'Private.',mark:'0.5'});
  const previous=decision('0').review_id;
  const draft=(row,url=path)=>send(url+'?selection',{shots:JSON.stringify([row])});
  const row=[a,1000,2000,take.id,previous];
  const {asset_id}=store.library.videoSource(p,a);
  store.library.pin(other,asset_id,a);
  assert.equal((await draft(row,path.replace(p,other))).status,409);
  assert.equal((await draft([b,...row.slice(1)])).status,409);
  assert.equal((await draft(row.with(4,uuid()))).status,409);
  assert.equal((await draft(row.with(1,900))).status,409);
  assert.equal((await draft(row.with(4,'fake'))).status,400);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
  ctx.setDefaultTimeout(10000);
  await ctx.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const page=await ctx.newPage();
  await page.goto(origin+home+'/footage');
  const get=k=>page.locator('[data-fp-'+k+']');
  await get('search').fill(take.slate);
  await get('list').getByText('Signal',{exact:true}).tap();
  await page.getByRole('button',{name:new RegExp('Add trim.*'+take.slate)}).tap();
  await get('total').tap();
  assert.match(await get('order').innerText(),/S01-C01-T01/);
  decision('1');
  const [editor]=await Promise.all([ctx.waitForEvent('page'),get('choices').locator('[type=submit]').tap()]);
  const ui=k=>editor.locator('[data-as-'+k+']');
  await ui('order').locator('li').waitFor();
  assert.match(await ui('order').innerText(),/S01-C01-T01.*Motion test.*Decision 1 · Keeper.*Newer review available/);
  assert.doesNotMatch(await editor.locator('body').innerText(),/Private\./);
  const edit=async start=>{
    await editor.getByRole('button',{name:'Edit shot 1'}).tap();
    await editor.waitForFunction(()=>!document.querySelector('[data-as-start]').disabled);
    await ui('start').fill(start);
  };
  await edit('0.9');
  assert.match(await ui('tip').innerText(),/remove the take link/);
  await ui('add').tap();
  assert.doesNotMatch(await ui('order').innerText(),/S01-C01-T01/);
  await ui('undo').tap();
  await edit('1.2');
  await ui('add').tap();
  assert.match(await ui('order').innerText(),/S01-C01-T01/);
  await ui('draft').tap();
  await ui('opened').waitFor();
  await editor.reload();
  assert.match(await ui('order').innerText(),/S01-C01-T01.*Motion test.*Decision 1 · Keeper.*Newer review available/);
  assert.ok(await editor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const saved=editor.waitForRequest(r=>r.method()==='POST'&&r.url()===origin+path);
  await ui('save').tap();
  const payload=Object.fromEntries(new URLSearchParams((await saved).postData()));
  await editor.waitForURL(url=>url.searchParams.has('cut'));
  const cutId=new URL(editor.url()).searchParams.get('cut');
  const [info]=content.clipSources(p,cutId).values();
  assert.equal(info.take,take.id);
  assert.equal(info.review,previous);
  assert.equal(info.latest,2);
  assert.equal(content.details(p,cutId).clips[0].start_ms,1200);
  assert.equal((await send(path,payload)).status,200);
  assert.equal((await send(path,{...payload,shots:JSON.stringify([[a,1200,2000]])})).status,409);
});

test('assemble pinned trims with a phone and review one silent pass before saving the new cut once',
  {skip:!chrome||!ff,timeout:50000},async t=>{
    const {origin,route,accessKey,send,a,b,p,other,store,content}=await cut(t);
    const home=route.split('/cuts/')[0],path=home+'/assembly';
    const measured=await send(path+'?measure',{id:a});
    assert.deepEqual(await measured.json(),{duration:5000,fps:24});
    assert.equal((await send(path.replace(p,other)+'?measure',{id:a})).status,409);
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(9500);
    const errors=[],posts=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST'&&r.url()===origin+path)posts.push(Object.fromEntries(new URLSearchParams(r.postData())))});
    const ui=k=>page.locator('[data-as-'+k+']');
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+home);
    await page.getByRole('link',{name:'Assemble clips',exact:true}).tap();
    await ui('file').waitFor();
    const ready=()=>page.waitForFunction(()=>!document.querySelector('[data-as-start]').disabled);
    const shot=async(id,from,to)=>{
      await ui('file').selectOption(id);
      await ready();
      await ui('start').fill(from);
      await ui('end').fill(to);
      assert.ok(await ui('add').isEnabled());
      await ui('add').tap();
    };
    await ready();
    assert.equal(await ui('file').locator('option').count(),2);
    assert.equal(await ui('end').inputValue(),'3.000');
    assert.equal(await ui('save').isDisabled(),true);
    await fit();
    await shot(a,'0','1.5');
    await shot(a,'2','3.5');
    await shot(b,'0.5','3');
    await page.getByRole('button',{name:'Move up shot 3'}).tap();
    await page.getByRole('button',{name:'Remove shot 1'}).tap();
    assert.equal(await ui('order').locator('li').count(),2);
    await ui('undo').tap();
    await page.getByRole('button',{name:'Edit shot 2'}).tap();
    await ready();
    assert.equal(await ui('file').inputValue(),b);
    await ui('end').fill('0.599');
    assert.ok(await ui('add').isDisabled());
    await ui('end').fill('3.5');
    await ui('add').tap();
    assert.equal(await ui('order').locator('li').count(),3);
    await ui('title').fill('Ferry pass');
    await ui('review').tap();
    await page.locator('[data-cs-shot]').last().tap();
    await page.waitForFunction(()=>{
      const v=document.querySelector('[data-cs-film]');
      return v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime-2)<.04&&v.muted;
    });
    assert.equal(await page.locator('[data-cs-seek]').inputValue(),'4500');
    assert.equal(posts.length,0);
    for(const width of [1280,320]){
      await page.setViewportSize({width,height:875});
      await fit();
    }
    await ui('back').tap();
    assert.equal(await page.locator('[data-cs-film]').getAttribute('src'),null);
    const before=content.list(p).length;
    const pinned=store.library.projectAssets(p).find(row=>row.version_id===b);
    store.library.unpin(p,b);
    await ui('save').tap();
    await page.waitForFunction(()=>document.querySelector('[data-as-status]').textContent.includes('Pin'));
    assert.equal(content.list(p).length,before);
    assert.equal(await ui('order').locator('li').count(),3);
    store.library.pin(p,pinned.id,b);
    await ui('save').tap();
    await page.waitForURL(u=>u.hash==='#current-cut');
    assert.equal(posts.length,2);
    assert.equal(posts[0].request,posts[1].request);
    const {request}=posts[1];
    assert.deepEqual(content.details(p,request).clips.map(c=>[c.version_id,c.start_ms,c.end_ms]),
      [[a,0,1500],[b,500,3500],[a,2000,3500]]);
    assert.equal((await send(path,posts[1])).status,200);
    assert.equal((await send(path,{...posts[1],title:'Replace'})).status,409);
    const problem=(shots,id=uuid())=>send(path,{...posts[1],request:id,shots:JSON.stringify(shots)});
    assert.equal((await problem([[b,0,4100]])).status,409);
    assert.equal((await problem([[b,20,25]])).status,400);
    assert.equal((await problem(Array(33).fill([a,0,500]))).status,400);
    assert.equal((await send(path.replace(p,other),{...posts[1],request:uuid()})).status,400);
    assert.equal(content.list(p).length,before+1);
    assert.deepEqual(errors,[]);
  });


test('a Bloodshot order keeps fractional trims across a one frame boundary change and follows distant shots',()=>{
  const files=sourceList([{id:'one',preview:'video/mp4'}]);
  files.get('one').frames=14400;
  const clips=[142,144,145].map((d,i)=>({id:'clip'+i,version_id:'one',start_ms:i*1000,end_ms:i*1000+d}));
  const recipe={format:'landscape',clips};
  const kit=assembleCut(recipe,24,files,null,'key');
  const settings={move:{order:[1,0,2]},focus:1,aim:'control'};
  orderProjects(kit,recipe,files,'key',settings,'pack');
  const proposal=JSON.parse(kit.documents['proposal.json']);
  const results=compareReturn(proposal,kit.project,recipe,files);
  assert.ok(results.changes.some(r=>r.before.duration!==r.after.duration));
  assert.deepEqual(results.shots,[clips[1],clips[0],clips[2]]);
  const shifted=structuredClone(proposal);
  shifted.clips[1].at++;
  assert.throws(()=>compareReturn(shifted,kit.project,recipe,files),/gap/);
  const long=assembleCut({...recipe,clips:[0,1,2].map(n=>({...clips[n],start_ms:0,end_ms:45000}))},24,files);
  assert.deepEqual(orderWindow(long.project,0),{first:'0',until:'720'});
  assert.deepEqual(orderWindow(long.project,1),{first:'1008',until:'1728'});
  assert.deepEqual(orderWindow(long.project,2),{first:'2088',until:'2808'});
});

test('a Bloodshot order package preserves repeated placements with an explicit track choice and returns B',
  {skip:!ff},async t=>{
    const {id,content,route,send,p,other}=await cut(t);
    const {subject}=content.joins.recut.open(p,id,{aim:'control'});
    const target=route+'?order=pack';
    const fields={subject,choice:'open',tracks:'omit'};
    assert.equal((await send(target,fields,false)).status,401);
    assert.equal((await send(target.replace(p,other),fields)).status,404);
    const next=content.create(p,{title:'New source',format:'portrait'});
    const {version_id:versionId}=content.details(p,id).clips[0];
    for(const end of ['4.708','1.5'])content.addClip(p,next,{versionId,start:'0',end});
    const tools=content.joins.recut;
    const automatic=tools.open(p,next);
    assert.equal(automatic.rate,24);
    const manual=tools.open(p,next,{fps:'30',from:automatic.subject});
    assert.equal(manual.rate,30);
    assert.notEqual(manual.subject,automatic.subject);
    assert.throws(()=>tools.open(p,next,{fps:'25'}));
    assert.equal((await send(target.replace(id,next),fields)).status,400);
    for(const patch of [{choice:'payoff'},{choice:'keep'},{choice:'constructor'},{tracks:'all'},{rate:'30'}])
      assert.equal((await send(target,{...fields,...patch})).status,400);
    assert.equal((await send(target+'&crew=a',fields)).status,400);
    const {files,project}=await openZip(await send(target,fields),true);
    assert.deepEqual(Object.keys(files).sort(),['Compare.md','Read me.md','cut.json','media/source01.mp4','media/source02.mp4','proposal.json']);
    const b=JSON.parse(files['proposal.json']);
    assert.deepEqual(b.clips.map(c=>[c.id,c.at,c.in,c.src]),[
      ['shot02',0,15,'source02'],['shot01',90,0,'source01'],['shot03',150,60,'source01']
    ]);
    assert.deepEqual(b.markers,project.markers);
    const text=Object.entries(files).filter(([k])=>!k.startsWith('media/')).map(([,v])=>v.toString()).join('\n');
    for(const value of [id,p,subject,'-private','A signal from shore','Answer twice.'])assert.ok(!text.includes(value));
    const full=await openZip(await send(target,{...fields,tracks:'keep'}),true);
    assert.match(full.files['captions.srt'].toString(),/Answer twice/);
    const edited=full.files['proposal.json'].toString();
    assert.deepEqual(JSON.parse(edited).clips.slice(3),full.project.clips.slice(3));
    const {stamp}=content.joins.open(p,id);
    const input={stamp,project:edited};
    const preview=await send(route+'?return=preview',input);
    assert.equal(preview.status,200);
    const {review}=await preview.json();
    const response=await send(route+'?return=save',{...input,review,tracks:'keep',title:'Returned reaction first',request:uuid()});
    assert.equal(response.status,200);
    const saved=content.details(p,(await response.json()).id);
    assert.deepEqual(saved.clips.map(c=>c.start_ms),[500,0,2000]);
    assert.equal(saved.audioCues[0].at_ms,5000);
    assert.equal(saved.captions.cues.length,1);
    const direct=content.joins.recut.save(p,id,{...fields,tracks:'keep',title:'Direct with sound',request:uuid()});
    assert.deepEqual(content.details(p,direct).audioCues.map(c=>c.at_ms),[5000]);
    content.moveClip(p,id,content.details(p,id).clips[0].id,'down');
    assert.equal((await send(target,fields)).status,409);
});

test('a Bloodshot order pair plays two real sound edits on a phone and clears them when the mix changes',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:90000},async t=>{
    const {origin,path,accessKey,content,p,id,scratchRoot}=await cut(t,previewSettings.executable);
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(8500);
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{
      if(new URL(r.url()).origin!==origin)errors.push('Unexpected request');
      if(r.url().includes('?order='))requests.push([r.url().split('?order=')[1],r.postDataJSON().tracks]);
    });
    const el=k=>page.locator('[data-rc-'+k+']'),j=k=>page.locator('[data-jt-'+k+']');
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+path+'/recut');
    await el('option').first().tap();
    const tracks=el('save').locator('select');
    await tracks.selectOption('keep');
    await j('compare').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-jt-compare]').disabled,undefined,{timeout:70000});
    assert.ok(await j('pair').isVisible(),await j('ab-state').textContent());
    assert.ok(!await el('pass').isVisible());
    assert.deepEqual(requests,[['a','keep'],['b','keep']]);
    const urls=[];
    for(const key of ['a','b']){
      await j(key).tap();
      await page.waitForFunction(()=>{const v=document.querySelector('[data-jt-take]');return v.readyState>=2&&!v.paused&&v.currentTime>.05;});
      const [src,duration]=await j('take').evaluate(v=>{v.pause();return [v.src,v.duration];});
      assert.ok(Math.abs(duration-6.5)<.1);
      urls.push(src);
    }
    assert.notEqual(urls[0],urls[1]);
    for(const width of [1280,320]){
      await page.setViewportSize({width,height:855});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await tracks.selectOption('omit');
    assert.equal(await j('take').getAttribute('src'),null);
    assert.ok(await el('pass').isVisible());
    assert.equal(await el('print').locator('[name=tracks]').inputValue(),'omit');
    assert.equal(content.list(p).length,1);
    assert.deepEqual(content.details(p,id).clips.map(c=>c.start_ms),[0,500,2000]);
    assert.deepEqual(await readdir(scratchRoot),[]);
    assert.deepEqual(errors,[]);
  });


test('a crew request opens the selected cut at the right placement without sending the cut to Canvas',
  {skip:!previewSettings.executable||!ff||!chrome,timeout:70000},async t=>{
    const {origin,accessKey,p,content,id,store}=await cut(t,previewSettings.executable);
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(10000);
    const root=origin+'/studio/projects/'+p;
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const el=k=>page.locator('[data-ws-'+k+']');
    const field=page.locator('#ws-intent');
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(root+'/workspace');
    await page.waitForFunction(()=>!!document.querySelector('[data-ws-request]').onsubmit);
    async function ask(text,job){
      await field.fill(text);
      assert.ok(await el('footage').isHidden());
      await el('suggest').tap();
      await el('footage').waitFor();
      assert.equal(await page.locator('[data-workspace]').getAttribute('data-ws-job'),job);
      await fit();
      return el('screen').evaluate(a=>a.href);
    }
    assert.equal(await ask('Make a rough cut from my clips','cut'),root+'/content/assembly');
    assert.equal(await ask('Grade shot 92 in Bloodshot','grade'),root+'/content#project-cuts');
    assert.match(await el('prompt').textContent(),/Check the shot number/);
    const order=await ask('Try another shot order in Bloodshot for player control','cut');
    assert.match(order,/recut\?trial=recut\..*\.control\.1$/u);
    const stamp=content.shelf(p,id).stamp;
    const path=root+'/content/cuts/'+id+'/bloodshot';
    const sound=await ask('Balance the sound on shot 03 in Bloodshot','soundpost');
    assert.equal(sound,path+'#sound-2-0-'+stamp);
    const [tab]=await Promise.all([page.waitForEvent('popup'),el('screen').tap()]);
    tab.setDefaultTimeout(9000);
    try{
      await tab.waitForURL(sound);
      await tab.locator('[data-watch-cues]').waitFor();
      assert.ok(await tab.locator('[data-watch-cues]').isChecked());
      assert.equal(await tab.locator('[data-bs-shot]').last().getAttribute('aria-pressed'),'true');
    }finally{await tab.close();}
    const color=await ask('Compare the color on shot 2 in Bloodshot','grade');
    assert.equal(color,path+'#color-1-0-'+stamp);
    const [visit]=await Promise.all([page.waitForEvent('popup'),el('screen').tap()]);
    await visit.locator('[data-pair-run]').waitFor();
    assert.equal(await visit.locator('[data-bs-shot]').nth(1).getAttribute('aria-pressed'),'true');
    await visit.close();
    assert.match(await field.inputValue(),/color on shot 2/);
    await page.setViewportSize({width:320,height:820});
    await fit();
    const [pushed]=await Promise.all([page.waitForRequest(r=>r.url().endsWith('/workspace/save')),el('save').tap()]);
    const body=pushed.postDataJSON().data;
    for(const value of [id,stamp,'A signal from shore','Signal-private','Answer twice.'])assert.ok(!body.includes(value));
    await page.waitForURL(u=>/\/workspace\/[a-f0-9-]{36}$/u.test(u.pathname));
    assert.equal(await el('screen').evaluate(a=>a.href),color);
    const review=studioWorkReview(store,p,'workflow.'+page.url().split('/').at(-1));
    for(const value of [id,stamp,'A signal from shore','Signal-private','Answer twice.'])
      assert.ok(!JSON.stringify(review).includes(value));
    assert.deepEqual(errors,[]);
  });

test('a whole 113 frame import keeps the 24 fps edit grid from the cut to Bloodshot and a trimmed copy',
  {skip:!ff},async t=>{
    const {content,id,p,path,route,send,dir,a}=await cut(t,previewSettings.executable,false,113/24);
    const endings='/studio/projects/'+p+'/content/details/endings';
    const tail={source:a,first:'100',last:'112',rate:'24',sound:'silent'};
    const answer=await send(endings,tail);
    assert.equal(answer.status,200);
    assert.equal((await answer.json()).frames,13);
    assert.equal((await send(endings,{...tail,last:'113'})).status,400);
    const row=content.details(p,id).clips[2];
    content.trimClip(p,id,row.id,{start:'0',end:'4.708'});
    assert.equal(content.sourceFrameRate(p,id),undefined);
    const home=await(await send(path)).text();
    assert.ok(home.includes('data-bs-open href="'+route+'?rate=24"'));
    const html=await(await send(route)).text();
    assert.match(html,/233 frames/u);
    assert.match(html,/data-bs-deck data-rate="24"/u);
    assert.match(await(await send(route+'?rate=30')).text(),/data-bs-deck data-rate="30"/u);
    const {request,stamp,rate}=content.joins.open(p,id);
    assert.equal(rate,24);
    const order=content.joins.recut.open(p,id);
    assert.equal(order.rate,24);
    assert.equal(content.joins.recut.open(p,id,{fps:'30'}).rate,30);
    const {project,files}=await openZip(await send(route,{stamp,rate:String(rate)}));
    const original=join(dir,row.version_id);
    const bytes=await readFile(original);
    assert.ok(bytes.equals(files['media/source01.mp4']));
    const info=(await inspectMedia(original)).streams.find(s=>s.type==='video');
    if((info.durationSeconds+.00000051)*24<113)
      assert.match(files['Read me.md'].toString(),/-movie_timescale 24000 media\/source01-precise\.mp4/u);
    assert.deepEqual(project.clips.map(c=>[c.at,c.duration]),[[0,48],[48,72],[120,113]]);
    assert.equal((await send(route,{stamp,rate:'30'})).status,409);
    if(previewSettings.executable){
      const res=await send(route,{stamp,rate:'24',first:'0',until:'233'});
      if(res.status!==200)assert.fail((await res.text()).slice(-512));
      const file=join(dir,'all-frames.mp4');
      await writeFile(file,Buffer.from(await res.arrayBuffer()));
      const {stdout}=await run('ffprobe',['-v','error','-select_streams','v:0','-count_frames',
        '-show_entries','stream=nb_read_frames,avg_frame_rate','-of','json',file]);
      assert.deepEqual(JSON.parse(stdout).streams,[{avg_frame_rate:'24/1',nb_read_frames:'233'}]);
      assert.ok(bytes.equals(await readFile(original)));
    }
    const child=content.joins.save(p,id,{request,stamp,rate,copyTracks:false,title:'Keep this clock',trims:[[0,0],[0,1]]});
    assert.equal(content.details(p,child).sourceFrameRate,24);
    const last=content.details(p,child).clips[2];
    content.trimClip(p,child,last.id,{start:'0',end:'4.5'});
    assert.equal(content.joins.open(p,child).rate,24);
  });

test('a rounded MP4 duration preserves the last frame only with matching picture evidence',()=>{
  const picture={type:'video',frameCount:113,frameRate:'24/1'};
  assert.equal(sourceFrames(picture,4.708008,24),113);
  for(const patch of [{type:'audio'},{frameRate:'24000/1001'},{frameCount:null},{frameCount:114}])
    assert.equal(sourceFrames({...picture,...patch},4.708008,24),112);
  assert.equal(sourceFrames(picture,4.707,24),112);
  assert.equal(sourceFrames(picture,4.708008,30),141);
});

test('timing a printed choice preserves the original hit map, gaps and equal-length alternatives',()=>{
  const hits=[null,1,2,null,3,4,null];
  const timed=actionWindow(hits,[2,5]);
  assert.deepEqual(timed,{best:[1,2],playable:[null,null,2,null,3,4,null],count:3,longest:2,opportunities:2});
  assert.equal(actionWindow(hits,[3,3]).count,0);
  assert.deepEqual(timingTrial(hits,timed,0).span,[0,6]);
  assert.deepEqual(timingTrial(hits,timed,1).span,[1,2]);
  assert.deepEqual(timingTrial(hits,timed,2).span,[4,5]);
  assert.equal(timingTrial(hits,timed,3),undefined);
  assert.equal(timingTrial(hits,actionWindow(hits),0),undefined);
  assert.equal(actionWindow(hits,[2,2]).count,1);
  assert.deepEqual(actionWindow(hits).playable,[null,1,2,null,3,4,null]);
});

test('pin artwork on a clip and an edited placement, try a private PNG and hide lost frames',
  {skip:!ff||!previewSettings.executable||!chrome,timeout:100000},async t=>{
    const {p,content,origin,a,id,route,send,offer,accessKey,scratchRoot,dir,store}=await cut(t,previewSettings.executable);
    const url='/studio/projects/'+p+'/content/details/new',artwork=url+'?artwork=1';
    assert.equal((await send(artwork+'&artwork=1')).status,409);
    const fields={source:a,frame:'11',length:'2',rate:'24',area:'500,500,48',sound:'source',method:'surface'};
    assert.equal((await send(url,{...fields,keep:'{}'})).status,400);
    assert.equal((await send(route,{...await offer(),mark:'11',follow:'500,500,48,surface',keep:'{}'})).status,400);
    const before=content.details(p,id).clips;
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    page.setDefaultTimeout(16000);
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{
      if(!/^https?:/u.test(r.url()))return;
      if(new URL(r.url()).origin!==origin)errors.push('outside Studio');
      if(r.method()==='POST')requests.push(r.url());
    });
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+artwork);
    const el=k=>page.locator('[data-qs-'+k+']');
    const get=k=>page.locator('[data-su-'+k+']');
    await el('source').selectOption(a);
    await el('length').selectOption('2');
    await el('sound').selectOption('source');
    await el('time').fill('11');
    await el('run').tap();
    await page.waitForFunction(()=>document.querySelector('[data-su-clock]').textContent.includes('Reference'),null,{timeout:42000});
    const picture=()=>get('picture').evaluate(c=>c.toDataURL());
    const original=await picture();
    await get('original').check();assert.notEqual(await picture(),original);
    await get('original').uncheck();
    const count=requests.length;
    const png=await page.evaluate(()=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d');
      c.width=128;c.height=80;
      ctx.fillStyle='#f767ae';ctx.fillRect(0,10,80,60);
      return c.toDataURL().split(',')[1];
    });
    const file={name:'local-name.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
    await get('file').setInputFiles(file);
    await page.waitForFunction(()=>document.querySelector('[data-su-preset]').value==='local');
    assert.notEqual(await picture(),original);
    await get('file').setInputFiles({...file,buffer:Buffer.from('Not a PNG')});
    assert.match(await get('status').textContent(),/Choose a PNG/);
    await get('scale').fill('55');
    await get('grid').check();
    const [image]=await Promise.all([page.waitForEvent('download'),get('still').tap()]);
    assert.equal(image.suggestedFilename(),'print-f11.png');
    assert.equal((await readFile(await image.path())).toString('ascii',1,4),'PNG');
    await page.getByText('Take the track to Bloodshot').tap();
    const [download]=await Promise.all([page.waitForEvent('download'),get('mesh').tap()]);
    const mesh=JSON.parse(await readFile(await download.path(),'utf8'));
    assert.deepEqual([mesh.version,mesh.model,mesh.reference_frame,mesh.frames.length],[1,'surface',11,48]);
    assert.equal(JSON.stringify(mesh).includes('local-name'),false);
    const printable=async()=>{
      await get('movie').tap();
      await page.waitForFunction(()=>document.querySelector('[data-su-progress]').hidden,null,{timeout:40000});
      const report=await get('progress-note').textContent();
      assert.ok(await get('download').isVisible(),report);
      const [ready]=await Promise.all([page.waitForEvent('download'),get('download').tap()]);
      return {file:await ready.path(),name:ready.suggestedFilename(),report};
    };
    await get('movie').tap();await page.keyboard.press('Escape');
    assert.equal(await get('film').isVisible(),false);
    const print=await printable();
    assert.equal(print.name,'printed-f0-f47.mp4');
    const printed=await inspectMedia(print.file);
    assert.deepEqual(printed.streams.map(s=>s.codec),['h264','aac']);
    assert.deepEqual([printed.streams[0].frameCount,printed.streams[0].frameRate],[48,'24/1']);
    const [cleanPlate]=await Promise.all([page.waitForEvent('download'),get('source').evaluate(a=>a.click())]);
    const source=await cleanPlate.path();
    const audio=async file=>{
      const {stdout}=await run('ffprobe',['-v','error','-show_packets','-select_streams','a:0','-show_data_hash','sha256','-of','json',file]);
      return JSON.parse(stdout).packets.map(({pts,data_hash})=>[pts,data_hash]);
    };
    const originalPackets=await audio(source);
    assert.ok(originalPackets.length>80);
    assert.deepEqual(await audio(print.file),originalPackets);
    const region=async(file,frame)=>(await run('ffmpeg',['-v','error','-nostdin','-ss',String(frame/24),'-i',file,'-an',
      '-vf','crop=4:4:146:86,scale=1:1,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'],{encoding:'buffer'})).stdout;
    const patch=await region(print.file,11);
    assert.ok(patch[0]>220&&patch[1]<150&&patch[2]>150);
    assert.ok((await region(source,11))[0]<30);
    assert.ok(!(await readFile(print.file)).includes('local-name'));
    await get('choice').tap();
    await get('prompt').fill('Who stitched this mark?');
    await get('action').fill('Touch the mark');
    const ending='The door answers. </script><script>window.leak=1</script>';
    await get('found').fill(ending);
    await get('missed').fill(ending);
    await get('try').tap();
    assert.match(await get('hint').textContent(),/different outcome/u);
    await get('missed').fill('You walk on.');
    await get('try').tap();
    const view=k=>page.locator('[data-press-'+k+']');
    await page.waitForFunction(()=>!document.querySelector('[data-press-start]').disabled);
    assert.ok(await view('act').isDisabled());
    await view('time').fill('11');
    await page.waitForFunction(()=>!document.querySelector('[data-press-act]').disabled);
    const hit=async(x,y)=>{
      const rect=await view('movie').boundingBox();
      await page.touchscreen.tap(rect.x+rect.width*x/320,rect.y+rect.height*y/180);
    };
    await hit(186,90); // Transparent part of the PNG, inside the tracked quad.
    assert.equal(await view('outcome').textContent(),'Your choice');
    await hit(148,88);
    assert.equal(await view('notice').textContent(),ending);
    await get('revise').tap();
    await get('save').tap();
    const [offline]=await Promise.all([page.waitForEvent('download'),get('ready').tap()]);
    const html=await readFile(await offline.path(),'utf8');
    assert.ok(!html.includes('local-name')&&!html.includes(png)&&!html.includes(ending)&&!html.includes(origin));
    const directory=await mkdtemp(join(tmpdir(),'gb-symbol-'));
    t.after(()=>rm(directory,{recursive:true,force:true,maxRetries:3}));
    const copy=join(directory,'print.html');
    await writeFile(copy,html);
    const player=await browser.newPage({offline:true,viewport:{width:320,height:700},hasTouch:true});
    player.on('pageerror',e=>errors.push(e.message));
    player.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push('unexpected offline request');});
    await player.goto(pathToFileURL(copy).href);
    const pick=k=>player.locator('[data-press-'+k+']');
    await player.waitForFunction(()=>!document.querySelector('[data-press-start]').disabled);
    assert.equal(await player.evaluate(()=>window.leak),undefined);
    assert.equal(await pick('act').isDisabled(),true);
    await pick('sound').tap();
    assert.equal(await pick('movie').evaluate(v=>v.muted),true);
    await pick('time').fill('11');
    await player.waitForFunction(()=>!document.querySelector('[data-press-act]').disabled);
    await pick('act').press('Enter');
    assert.equal(await pick('notice').textContent(),ending);
    await pick('start').tap();
    await pick('pass').tap();
    assert.equal(await pick('notice').textContent(),'You walk on.');
    await pick('start').tap();
    await player.waitForFunction(()=>document.querySelector('[data-press-outcome]').textContent==='Passed by',null,{timeout:7000});
    assert.equal(await pick('notice').textContent(),'You walk on.');
    assert.ok(await player.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await player.close();
    await portablePrint(t,browser,page,true);
    await get('prompt').fill('A changed idea');
    assert.ok(await get('ready').isHidden());
    await get('back').tap();
    assert.equal(requests.length,count);
    await get('library').locator('summary').tap();
    await get('name').fill('A finished shot');
    const endpoint=origin+'/studio/projects/'+p+'/content/prints/pin';
    let first;
    // Lose the first reply after the Studio host saved it.
    await page.route(endpoint,async route=>{
      const post=route.request().postDataBuffer();
      for(const value of ['local-name','ink.rgba','Who stitched','A changed idea','You walk on','surface.json'])
        assert.ok(!post.includes(value));
      const res=await route.fetch();
      assert.equal(res.status(),200,await res.text());
      first=(await res.json()).saved;
      await route.abort();
    },{times:1});
    await get('retain').tap();
    await page.waitForFunction(()=>document.querySelector('[data-su-kept]').textContent.includes('Retrying'));
    await get('retain').tap();
    await get('open-assembly').waitFor();
    assert.equal(await get('open-assembly').getAttribute('href'),first.assembly);
    assert.match(first.film,/at=11&fps=24$/u);
    const clip=new URL(first.assembly,origin).searchParams.get('clip');
    assert.deepEqual(await readFile(join(dir,clip)),await readFile(print.file));
    assert.equal(store.library.videoSources(p).filter(f=>f.title==='A finished shot').length,1);
    assert.ok(await get('film').evaluate(e=>e.scrollWidth<=e.clientWidth));
    const [desk]=await Promise.all([page.waitForEvent('popup'),get('open-assembly').tap()]);
    await desk.locator('[data-as-add]:enabled').waitFor();
    assert.equal(await desk.locator('[data-as-file]').inputValue(),clip);
    assert.equal(await desk.locator('[data-as-end]').inputValue(),'2.000');
    await desk.close();
    await get('close').tap();
    const loss=mesh.frames.find(f=>f.status==='lost');
    assert.ok(loss);
    const beforeGap=await region(source,loss.frame),afterGap=await region(print.file,loss.frame);
    assert.ok(afterGap.every((v,i)=>Math.abs(v-beforeGap[i])<=12));
    if(loss){
      await get('grid').uncheck();
      await get('gap').tap();
      await page.waitForFunction(()=>document.querySelector('[data-su-clock]').textContent.includes('Hidden'));
      const blank=await picture();
      await get('original').check();
      assert.equal(await picture(),blank);
    }
    await get('ref').tap();
    await get('play').tap();
    await page.waitForFunction(()=>Number(document.querySelector('[data-su-time]').value)>12);
    assert.deepEqual(requests.slice(count),[endpoint,endpoint]);
    for(const width of [320,375,1250]){
      await page.setViewportSize({width,height:857});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await get('again').tap();
    assert.ok(await el('run').isVisible());
    await page.goto(origin+route+'?rate=24');
    await page.locator('[data-bs-shot]').nth(2).tap();
    await page.waitForFunction(()=>document.querySelector('[data-bs-play]').disabled===false);
    await page.locator('[data-bs-frame]').evaluate(el=>{el.value=127;el.dispatchEvent(new Event('input'));});
    await page.locator('[data-study-picker] > summary').tap();
    await page.locator('[data-bq-render]').tap();
    await page.locator('[data-dt] > summary').tap();
    await page.locator('[data-dt-method]').selectOption('surface');
    await page.locator('[data-dt-size]').selectOption('12');
    assert.match(await page.locator('[data-dt-box]').getAttribute('aria-label'),/128 × 128 pixels/u);
    await page.locator('[data-dt-track]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-dt-status]').textContent.includes('Too little texture'));
    assert.equal(await page.locator('[data-dt-method]').inputValue(),'surface');
    await page.locator('[data-dt-size]').selectOption('20');
    assert.match(await page.locator('[data-dt-box]').getAttribute('aria-label'),/144 × 144 pixels/u);
    await page.locator('[data-dt-track]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-su-clock]').textContent.includes('Reference'),null,{timeout:42000});
    assert.match(await get('clock').textContent(),/f127 /u);
    assert.match(await get('report').textContent(),/f120–155/u);
    const reprint=await printable();
    assert.ok(await get('open-assembly').isHidden());
    assert.equal(reprint.name,'printed-f120-f155.mp4');
    assert.equal((await inspectMedia(reprint.file)).streams[0].frameCount,36);
    await get('close').tap();
    await get('again').tap();
    assert.ok(await page.locator('[data-dt-track]').isVisible());
    assert.deepEqual(content.details(p,id).clips,before);
    assert.deepEqual(await readdir(scratchRoot),[]);
    assert.deepEqual(errors,[]);
  });

test('a choice ending extracts the exact frames of a project pin with sound only on request',{skip:!ff},async t=>{
  const {send,p,other,dir,a,b,sound,scratchRoot}=await cut(t);
  const path='/studio/projects/'+p+'/content/details/endings';
  const body={source:a,first:'12',last:'35',rate:'24',sound:'silent'};
  assert.equal((await send(path,body,false)).status,401);
  const {choices}=await (await send(path)).json();
  assert.deepEqual(choices.map(c=>c.source).sort(),[a,b].sort());
  assert.deepEqual(Object.keys(choices[0]).sort(),['label','preview','source','title']);
  assert.equal((await send(path+'?foo=1')).status,400);
  assert.equal((await send(path.replace(p,other),body)).status,409);
  assert.equal((await send(path,{...body,source:sound})).status,409);
  for(const change of [{first:'-1'},{last:'12'},{last:'120'},{first:'01'},{last:'156'},
    {last:'24.5'},{rate:'60'},{sound:'include'},{keep:'{}'}])
    assert.equal((await send(path,{...body,...change})).status,400);
  for(const keep of [false,true]){
    const response=await send(path,{...body,sound:keep?'source':'silent'});
    assert.equal(response.status,200);
    const {movie,...info}=await response.json();
    assert.deepEqual(info,{first:12,frames:24,fps:24,width:320,height:180,sound:keep});
    const file=join(dir,'ending-'+keep+'.mp4');
    await writeFile(file,Buffer.from(movie,'base64'));
    const {streams}=await inspectMedia(file,{formatWhitelist:'mov'});
    assert.equal(streams[0].frameCount,24);
    assert.deepEqual(streams.map(s=>s.codec),keep?['h264','aac']:['h264']);
    const frame=async(file,f)=>(await run('ffmpeg',['-nostdin','-v','error','-ss',String(f/24),'-i',file,
      '-frames:v','1','-an','-f','rawvideo','-pix_fmt','gray','pipe:1'],{encoding:'buffer'})).stdout;
    if(!keep)for(const f of [0,23]){
      const actual=await frame(file,f),expected=await frame(join(dir,a),12+f);
      assert.equal(actual.length,320*180);
      assert.ok(actual.reduce((n,c,i)=>n+Math.abs(c-expected[i]),0)/actual.length<2);
    }
  }
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('the print cuts to either film offline and skipping preserves the chosen consequence',
  {skip:!ff||!previewSettings.executable||!chrome,timeout:100000},async t=>{
    const {origin,p,accessKey,a,b,dir,store}=await cut(t,previewSettings.executable);
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const size={viewport:{width:320,height:736},hasTouch:true};
    const page=await browser.newPage(size);
    const errors=[],posts=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{
      if(r.method()==='POST')posts.push(r.postData());
      if(/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push(r.url());
    });
    page.setDefaultTimeout(15000);
    const first=origin+'/studio/projects/'+p+'/content/details/new?artwork=1';
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(first);
    const el=k=>page.locator('[data-qs-'+k+']'),get=k=>page.locator('[data-su-'+k+']');
    const text=k=>get(k).inputValue();
    await el('source').selectOption(a);
    await el('length').selectOption('1');
    await el('time').fill('11');
    await el('run').tap();
    await get('title').waitFor({timeout:35000});
    await get('movie').tap();
    await get('choice').tap();
    await get('found').fill('The bay lights up.');
    await get('missed').fill('The boats keep sailing.');
    const open=async(key,id)=>{
      await get(key+'-add').tap();
      await get('pin').selectOption(id);
      await page.waitForFunction(()=>!document.querySelector('[data-su-from]').disabled);
      assert.equal(await text('audio'),'silent');
      assert.ok(await get('film').evaluate(el=>el.scrollWidth<=el.clientWidth));
    };
    await open('found',a);
    await get('guide').tap();
    assert.equal(await page.locator('.gb-tutor option:checked').textContent(),'Choose an ending shot');
    await page.locator('.gb-tutor').getByText('Show me where').tap();
    assert.ok(await get('pin').evaluate(el=>el===document.activeElement));
    assert.equal(await text('pin'),a);
    await get('preview').evaluate(v=>{v.currentTime=.5;});
    await get('from').tap();
    assert.equal(await text('in'),'12');
    await get('out').fill('12');
    assert.ok(await get('cut').isDisabled());
    await get('out').fill('47');
    await get('audio').selectOption('source');
    await get('cut').tap();
    await get('change').tap();
    await get('out').fill('59');
    await get('cut').tap();
    await get('use').tap();
    assert.match(await get('found-note').textContent(),/f12–59.*With sound/);
    await open('found',b);
    await get('cancel').tap();
    assert.match(await get('found-note').textContent(),/f12–59/);
    await open('missed',b);
    await get('out').fill('23');
    await get('cut').tap();
    await get('use').tap();
    assert.match(await get('missed-note').textContent(),/f0–23.*Silent/);
    await get('try').tap();
    const view=k=>page.locator('[data-press-'+k+']');
    await view('pass').tap();
    await page.waitForFunction(()=>document.querySelector('[data-press-ending]').readyState>=2);
    assert.equal(await view('notice').textContent(),'The boats keep sailing.');
    await get('revise').tap();
    await get('save').tap();
    const [download]=await Promise.all([page.waitForEvent('download'),get('ready').tap()]);
    const filename=join(dir,'two.html');
    await download.saveAs(filename);
    const html=await readFile(filename,'utf8');
    for(const secret of [a,b,origin,'private.mp4','Take one','blob:'])assert.ok(!html.includes(secret));
    assert.equal(posts.length,4);
    assert.ok(posts.every(body=>!body.includes('boats')&&!body.includes('bay')));
    const player=await browser.newPage({...size,offline:true});
    player.on('pageerror',e=>errors.push(e.message));
    await player.goto(pathToFileURL(filename).href);
    const btn=k=>player.locator('[data-press-'+k+']');
    await player.waitForFunction(()=>!document.querySelector('[data-press-start]').disabled);
    await btn('time').fill('11');
    await player.waitForFunction(()=>!document.querySelector('[data-press-act]').disabled);
    await btn('act').press('Enter');
    await player.waitForFunction(()=>document.querySelector('[data-press-ending]').currentTime>0);
    assert.equal(await btn('ending').evaluate(v=>v.duration),2);
    await btn('skip').tap();
    assert.ok(await btn('ending').isHidden());
    assert.equal(await btn('notice').textContent(),'The bay lights up.');
    await btn('start').tap();
    await player.waitForFunction(()=>document.querySelector('[data-press-ending]').currentTime>0);
    assert.equal(await btn('ending').evaluate(v=>v.duration),1);
    assert.equal(await btn('notice').textContent(),'The boats keep sailing.');
    await player.waitForFunction(()=>document.querySelector('[data-press-ending]').ended);
    await btn('start').tap();
    await btn('pass').tap();
    assert.ok(await btn('ending').isVisible());
    assert.equal(await btn('notice').textContent(),'The boats keep sailing.');
    assert.ok(await player.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await player.close();
    await portablePrint(t,browser,page,false);
    const panel=get('drill').locator('summary');
    await panel.tap();
    await page.getByText(/Passes 1/u).waitFor();
    await get('practice').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-press-start]').disabled);
    await view('time').fill('11');
    await page.waitForFunction(()=>!document.querySelector('[data-press-act]').disabled);
    await view('movie').tap({position:{x:3,y:3}});
    await view('act').press('Enter');
    await get('revise').tap();
    assert.equal(await get('rounds').textContent(),'2 decisions');
    const brief=await get('report-text').textContent();
    assert.match(brief,/button 1, missed ink 1, inactive taps 0, pass 1/u);
    assert.ok(brief.length<=420);
    assert.equal(posts.length,4);
    await get('smallest').tap();
    assert.match(await get('at-frame').textContent(),/Can act/u);
    assert.ok(await get('frame').evaluate(el=>document.activeElement===el));
    assert.ok(await get('film').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await get('ask-qa').tap();
    await get('open-qa').waitFor();
    const id=(await get('open-qa').getAttribute('href')).split('/').at(-1);
    const saved=store.workflows.details(p,id);
    assert.deepEqual(saved.threads,[]);
    assert.equal(saved.entry.plan.brief,brief);
    assert.equal(saved.entry.plan.lead,'qa-playtest-lead');
    assert.deepEqual(saved.entry.plan.sequence.map(x=>x.read.length),[0,2,2,3]);
    const sent=JSON.parse(new URLSearchParams(posts.at(-1)).get('data'));
    for(const secret of [a,b,origin,'Take one','boats','bay','base64','blob:'])assert.ok(!JSON.stringify(sent).includes(secret));
    assert.equal(store.workflows.save(p,sent).id,id);
    await get('replies').tap();
    await page.getByText(/No complete connected handoff/).waitFor();
    await get('opportunity').locator('summary').tap();
    await panel.tap();
    await tryNative(page,get,dir,[a,b,origin,'private.mp4','Take one']);
    assert.ok(await get('open-qa').isHidden());
    await get('missed-remove').tap();
    assert.ok(await get('ready').isHidden());
    assert.equal(await get('missed-note').textContent(),'Text only');
    await get('back').tap();
    await get('close').tap();
    await get('movie').tap();
    await get('choice').tap();
    assert.match(await get('found-note').textContent(),/With sound/);
    await get('try').tap();
    await view('pass').tap();
    assert.equal(await view('notice').textContent(),'The boats keep sailing.');
    assert.ok(await view('ending').isHidden());
    assert.deepEqual(errors,[]);
  });

test('old r188 editors can reopen their streamed files without accepting invalid descriptors or flags',async()=>{
  const {Zip,ZipPassThrough,strToU8}=await import('three/addons/libs/fflate.module.js');
  const parts=[],signal=new AbortController().signal;
  const archive=new Zip((error,data)=>{assert.ifError(error);parts.push(data);});
  const names=['Read me.txt','clean.mp4','lettering.json','captions.srt','captions.vtt','layers.json'];
  const limits=new Map(names.map(name=>[name,64]));
  for(const name of names){
    const file=new ZipPassThrough(name);
    archive.add(file);
    file.push(strToU8(name),true);
  }
  archive.end();
  const bytes=Buffer.concat(parts);
  const base=bytes.readUInt32LE(bytes.length-6);
  const read=b=>readParts(new Blob([b]),signal,limits);
  for(const flag of [8,0]){
    let at=base;
    for(const name of names){
      bytes.writeUInt16LE(flag,at+8);
      at+=46+name.length;
    }
    const restored=await read(bytes);
    assert.deepEqual([...restored.keys()],names);
    assert.equal(await restored.get(names[0]).text(),names[0]);
  }
  for(const offset of [base+8,base+10,6,30+names[0].length,base-16,base-12]){
    const bad=Buffer.from(bytes);
    bad[offset]^=1;
    await assert.rejects(()=>read(bad),/Invalid project archive/u);
  }
  const mixed=Buffer.from(bytes);
  mixed[base+8]=8;
  await assert.rejects(()=>read(mixed),/Invalid project archive/u);
});

test('the Library checks printed footage, rejects mismatched copies and reopens only the right pinned shot',
  {skip:!ff},async t=>{
    const {send,origin,accessKey,p,other,dir,scratchRoot,store,a}=await cut(t);
    const route='/studio/projects/'+p+'/content/prints/pin';
    assert.equal((await send(route,{},false)).status,401);
    assert.equal((await send(route)).status,405);
    assert.equal((await send(route+'?keep=all',{})).status,400);
    assert.equal((await send(route,{})).status,415);
    assert.equal((await send(route,{},true,'https://invalid.test')).status,403);
    const login=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},body:new URLSearchParams({key:accessKey}),redirect:'manual'});
    const cookie=login.headers.get('set-cookie').split(';')[0];
    const shot=await readFile(join(dir,a));
    async function pin(fields={},bytes=shot){
      const body=new FormData();
      for(const [key,value] of Object.entries({title:'Whole shot',clock:'24/120/30',digest:hash(bytes),...fields}))body.append(key,value);
      body.append('media',new Blob([bytes],{type:'video/mp4'}),'printed.mp4');
      return fetch(origin+route,{method:'POST',body,headers:{origin,cookie,Accept:'application/json'}});
    }
    for(const fields of [{clock:'24/120/120'},{title:'  '},{clock:'24/119/14'},{digest:'!'},{extra:'guess'}])
      assert.equal((await pin(fields)).status,400);
    assert.equal((await pin({},Buffer.from('no video'))).status,400);
    assert.equal((await pin({digest:'0'.repeat(64)})).status,409);
    assert.equal(store.library.videoSources(p).length,2);
    const result=await pin();
    assert.equal(result.status,200);
    const {saved}=await result.json();
    const id=new URL(saved.assembly,origin).searchParams.get('clip');
    assert.deepEqual(await readFile(join(dir,id)),shot);
    assert.notEqual((await (await pin({title:'A second print'})).json()).saved.assembly,saved.assembly);
    assert.equal((await send(saved.assembly.replace(p,other))).status,409);
    assert.equal((await send(saved.assembly+'&clip='+a)).status,409);
    const markup=await (await send(saved.assembly)).text();
    assert.ok(markup.includes('value="'+id+'" selected'));
    assert.ok(markup.includes('data-whole'));
    assert.ok(!markup.includes('value="'+a+'" selected'));
    assert.deepEqual(await readdir(scratchRoot),[]);
  });

test('pin a trimmed first pass with an exact review frame, then edit the same file on a phone',
  {skip:!ff||!chrome,timeout:70000},async t=>{
  const {origin,accessKey,other,send,dir,store}=await cut(t);
  const p=store.exploreIdea({requestId:uuid(),brief:'A playable film in a signal room at night. Private phrase 231.'});
  const base='/studio/projects/'+p,route=base+'/content/prints/first';
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(20000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  await page.goto(origin+base+'/idea');
  const get=k=>page.locator('[data-ip-'+k+']');
  const frame=n=>get('scrub').evaluate((e,n)=>{e.value=n;e.dispatchEvent(new Event('input'))},n);
  await get('movie').locator(':scope > summary').tap();
  await frame(2);
  await get('movie-first').tap();
  await frame(24);
  await get('movie-last').tap();
  await get('movie-make').tap();
  await get('library').locator('summary').tap();
  await get('name').fill('A signal');
  await get('name').press('Enter');
  await frame(0);
  await get('mark').tap();
  assert.match(await get('ref').textContent(),/unchanged/);
  await frame(16);
  await get('mark').tap();
  assert.match(await get('ref').textContent(),/frame 17 · 15 of 23/);
  assert.deepEqual(posts,[]);
  const [file]=await Promise.all([page.waitForEvent('download'),get('movie-file').tap()]);
  const bytes=await readFile(await file.path());
  await file.delete();
  await get('retain').tap();
  await get('open-assembly').waitFor();
  const url=await get('open-assembly').getAttribute('href'),film=await get('open-film').getAttribute('href');
  const id=new URL(url,origin).searchParams.get('clip');
  assert.equal(store.library.videoSource(p,id).sha256,hash(bytes));
  assert.deepEqual(await readFile(join(dir,id)),bytes);
  assert.match(film,/at=14&fps=24/);
  assert.equal((await send(film)).status,200);
  assert.equal((await send(url.replace(p,other))).status,409);
  const take=await get('open-take').getAttribute('href');
  assert.equal(take,base+'/content/takes?from='+id+'.14.24.23');
  const asset=await send(await get('open-link').getAttribute('href'));
  const html=await asset.text();
  assert.match(html,/First pass · Reference f14/);
  assert.doesNotMatch(html,/Private phrase 231/);
  assert.equal((await send(take.replace(p,other))).status,409);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await get('movie-full').tap();
  assert.equal(await get('open-take').getAttribute('href'),null);
  assert.ok(await get('library').isHidden());
  assert.deepEqual(posts,[origin+route]);
  assert.ok(!store.production.latest(p));
  await page.goto(origin+take);
  assert.match(await page.locator('.tk-incoming').innerText(),/Frame 15 of 23/);
  await page.goto(origin+url);
  await page.locator('[data-as-add]').tap();
  await page.locator('[data-as-title]').fill('A first cut');
  await page.locator('[data-as-save]').tap();
  await page.waitForURL(url=>url.searchParams.has('cut'));
  const saved=store.content.details(p,new URL(page.url()).searchParams.get('cut'));
  assert.deepEqual(saved.clips.map(c=>[c.version_id,c.start_ms,c.end_ms]),[[id,0,958]]);
  assert.deepEqual(errors,[]);
});

test('keep the exact replay frames and return to the selected frame on mobile',{skip:!ff||!chrome,timeout:95000},async t=>{
  const {origin,accessKey,p,other,send,dir,store,scratchRoot}=await cut(t);
  const base='/studio/projects/'+p,route=base+'/content/prints/replay';
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  await page.goto(origin+base+'/landscape');
  const get=k=>page.locator('[data-ride-'+k+']');
  await page.locator('[data-ls-race]').tap();
  await get('boost').tap();
  await page.keyboard.down('w');
  await get('target').filter({hasText:'Gate 2'}).waitFor();
  await page.keyboard.up('w');
  await get('try').tap();
  await get('film').locator('summary').tap();
  await get('seek').fill('9');
  await get('in').tap();
  await get('seek').fill('32');
  await get('out').tap();
  await get('seek').fill('17');
  const pending=page.waitForEvent('download');
  await get('print').tap();
  const movie=await pending;
  const bytes=await readFile(await movie.path());
  await movie.delete();
  assert.deepEqual(posts,[]);
  await get('library').locator('summary').tap();
  assert.match(await get('receipt').innerText(),/review frame 9 of 24/);
  await get('seek').fill('45');
  await get('name').fill('Over the ridge');
  await get('retain').tap();
  await get('open-assembly').waitFor();
  const url=await get('open-assembly').getAttribute('href'),film=await get('open-film').getAttribute('href');
  const version=new URL(url,origin).searchParams.get('clip');
  assert.deepEqual(await readFile(join(dir,version)),bytes);
  assert.match(film,/at=8&fps=24/u);
  assert.equal((await send(film)).status,200);
  assert.equal((await send(url)).status,200);
  assert.notEqual((await send(film.replace(p,other))).status,200);
  assert.equal(store.library.videoSource(p,version).sha256,hash(bytes));
  assert.deepEqual(posts,[origin+route]);
  assert.ok(await page.locator('[data-trip]').evaluate(e=>e.scrollWidth<=e.clientWidth));
  const link=await get('open-take').getAttribute('href');
  assert.equal(link,base+'/content/takes?from='+version+'.8.24.24');
  assert.equal((await send(link.replace(p,other))).status,409);
  assert.equal((await send(link.replace('.8.24.24','.24.24.24'))).status,400);
  const field=n=>page.locator('[data-tk-first] [name='+n+']');
  await page.goto(origin+link);
  await page.setViewportSize({width:320,height:812});
  assert.match(await page.locator('.tk-incoming').innerText(),/Frame 9 of 24/);
  assert.equal(await field('name').inputValue(),'Over the ridge');
  assert.equal(store.storyboards.list(p).length,0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await field('title').fill('Finish');
  await field('intent').fill('A last turn');
  await field('picture').fill('Track up the slope.');
  await page.locator('[data-tk-first] button').tap();
  const record=n=>page.locator('[data-tk-save] [name='+n+']');
  await record('file').waitFor();
  assert.equal(await record('file').inputValue(),version);
  assert.equal(await record('end').inputValue(),'1');
  await record('start').fill('0.5');
  assert.match(await page.locator('[data-tk-within]').innerText(),/Outside the trim/);
  await record('start').fill('0.25');
  assert.match(await page.locator('[data-tk-within]').innerText(),/0\.084 s/);
  await page.locator('[data-tk-save] button.action').tap();
  await page.locator('[data-tk-suggested]').waitFor();
  const cuePage=page.url();
  const mark=page.locator('[data-note] [name=mark]');
  assert.equal(await mark.inputValue(),'0.084');
  assert.equal(store.takes.index(p).rows[0].review,0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('[data-jump="84"]').tap();
  assert.match(await page.locator('[data-clock]').innerText(),/0\.084/);
  await mark.fill('0.02');
  await page.locator('[data-note] button:not([type])').tap();
  await page.waitForURL(u=>!u.search&&u.hash.startsWith('#take-'));
  await page.goto(cuePage);
  assert.equal(await page.locator('[data-tk-suggested]').count(),0);
  assert.equal(await mark.inputValue(),'0.02');
  await page.goto(origin+link);
  assert.match(await page.locator('.tk-incoming').innerText(),/Already logged/);
  await page.locator('[data-choose-shot] button').tap();
  await record('file').waitFor();
  assert.equal(await record('file').inputValue(),version);
  assert.equal(store.takes.index(p).rows.length,1);
  assert.equal(store.storyboards.list(p)[0].version,1);
  assert.deepEqual(errors,[]);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('replay intake checks digest, clock and container before pinning once',{skip:!ff},async t=>{
  const {send,origin,accessKey,p,dir,scratchRoot,store}=await cut(t);
  const url='/studio/projects/'+p+'/content/prints/replay';
  assert.equal((await send(url,{},false)).status,401);
  assert.equal((await send(url,{},true,'https://invalid.test')).status,403);
  assert.equal((await send(url)).status,405);
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},body:new URLSearchParams({key:accessKey}),redirect:'manual'});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  for(const [ext,codec] of [['mp4','libx264'],['webm','libvpx-vp9']]){
    const path=join(dir,'replay.'+ext);
    await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=size=960x540:color=blue:rate=24',
      '-frames:v','24','-c:v',codec,'-threads','2',path]);
    const file=await readFile(path);
    async function pin(clock='24/24/8',digest=hash(file),path=url){
      const body=new FormData();
      for(const [key,value] of Object.entries({title:'A camera move',clock,digest}))body.append(key,value);
      body.append('media',new Blob([file],{type:'video/'+ext}),'replay.'+ext);
      return fetch(origin+path,{method:'POST',body,headers:{origin,cookie,Accept:'application/json'}});
    }
    for(const clock of ['30/24/0','24/22/1','24/720/720','24/721/2'])assert.equal((await pin(clock)).status,400);
    assert.equal((await pin(undefined,'0'.repeat(64))).status,409);
    const one=await pin();
    assert.equal(one.status,200);
    const body=await one.json();
    assert.deepEqual(await (await pin()).json(),body);
    assert.match(body.saved.play,/at=8&fps=24/u);
    assert.match(body.saved.take,/\.8\.24\.24$/u);
    assert.equal((await send(body.saved.take)).status,200);
    const first='/studio/projects/'+p+'/content/prints/first';
    assert.equal((await pin('24/24/24',undefined,first)).status,400);
    assert.equal((await pin(undefined,'0'.repeat(64),first)).status,409);
    const shot=await (await pin(undefined,undefined,first)).json();
    assert.match(shot.saved.take,/\.8\.24\.24$/u);
    assert.notEqual(shot.saved.link,body.saved.link);
    assert.deepEqual(await (await pin(undefined,undefined,first)).json(),shot);
  }
  assert.equal(store.library.videoSources(p).length,6);
  assert.deepEqual(await readdir(scratchRoot),[]);
});

test('captioned Library shots keep the full Studio clock and reject a different movie or range',{skip:!ff},async t=>{
  const {send,origin,accessKey,p,other,dir,scratchRoot,store}=await cut(t);
  const base='/studio/projects/'+p+'/content/prints/';
  const dest=base+'titles';
  assert.equal((await send(dest,{},false)).status,401);
  assert.equal((await send(dest,{},true,'https://invalid.test')).status,403);
  assert.equal((await send(dest+'?clip=outside',{})).status,400);
  assert.equal((await send(dest)).status,405);
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},body:new URLSearchParams({key:accessKey}),redirect:'manual'});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  async function pin(bytes,clock,digest=hash(bytes),url=dest){
    const body=new FormData();
    for(const [key,value] of Object.entries({title:'Two lines at dusk',clock,digest}))body.append(key,value);
    body.append('media',new Blob([bytes],{type:'video/mp4'}),'captioned.mp4');
    return fetch(origin+url,{method:'POST',body,headers:{origin,cookie,Accept:'application/json'}});
  }
  for(const fps of [24,25,30,48,50,60]){
    const path=join(dir,'titles-'+fps+'.mp4');
    const count=fps===60?1800:fps*7;
    const partial=fps===24?['-f','lavfi','-i','anullsrc=sample_rate=48000:cl=stereo:d=2','-c:a','aac']:[];
    await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=size=160x90:color=blue:rate='+fps,...partial,
      '-frames:v',String(count),'-c:v','libx264','-threads','2',path]);
    const bytes=await readFile(path);
    const clock=fps+'/'+count+'/'+(count-1);
    if(fps===60){
      for(const wrong of ['60/1801/1','60/1799/5','60/1800/1800','24/720/6','60/01800/0'])
        assert.equal((await pin(bytes,wrong)).status,400);
      assert.equal((await pin(bytes,clock,'0'.repeat(64))).status,409);
    }
    assert.equal((await pin(bytes,clock,hash(bytes),base+'pin')).status,400);
    const res=await pin(bytes,clock);
    assert.equal(res.status,200);
    const {saved}=await res.json();
    const id=new URL(saved.assembly,origin).searchParams.get('clip');
    assert.deepEqual(await readFile(join(dir,id)),bytes);
    assert.equal(Boolean(saved.play),[24,30].includes(fps));
    if(saved.play)assert.ok(saved.play.endsWith('&at='+(count-1)+'&fps='+fps));
    if(fps===60){
      assert.deepEqual((await (await pin(bytes,clock)).json()).saved,saved);
      assert.equal((await send(saved.assembly.replace(p,other))).status,409);
    }
  }
  assert.equal(store.library.videoSources(p).length,8);
  assert.equal(store.library.videoSources(other).length,0);
  assert.deepEqual(await readdir(scratchRoot),[]);
});
