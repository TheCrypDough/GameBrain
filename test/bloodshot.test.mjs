import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {buffer} from 'node:stream/consumers';
import {mkdtemp,realpath,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import yauzl from 'yauzl';
import {chromium} from 'playwright-core';
import {studio,extract} from './fixtures/scene-studio.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {assembleCut,cutPlan,sourceList} from '../src/bloodshot/project.mjs';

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

async function cut(t){
  const dir=await realpath(await mkdtemp(join(tmpdir(),'gb-bloodshot-')));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const libraryFiles=createLibraryFiles({storageDirectory:dir});
  const host=await studio(t,{libraryFiles});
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
  const a=await source('Signal-private.mp4',['-f','lavfi','-i','testsrc2=size=320x180:rate=24',...tone],[...picture,'-c:a','aac'],5);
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
  return {...host,content,id,dir,a,b,sound,path,route,offer,libraryFiles};
}

async function openZip(res){
  if(res.status!==200)assert.fail((await res.text()).slice(-680));
  assert.equal(res.headers.get('content-type'),'application/zip');
  assert.match(res.headers.get('cache-control'),/no-store/);
  const bytes=Buffer.from(await res.arrayBuffer());
  const zip=await yauzl.fromBufferPromise(bytes,{strictFileNames:true});
  const files={};
  try{
    for await(const entry of zip.eachEntry()){
      const path=entry.fileName;
      assert.match(path,/^(?:media\/source\d{2}\.(?:mp4|webm|mp3|wav)|cut\.json|Read me\.md|captions\.(?:vtt|srt))$/u);
      assert.ok(!Object.hasOwn(files,path));
      files[path]=await buffer(await zip.openReadStreamPromise(entry));
    }
  }finally{zip.close();}
  return {files,project:JSON.parse(files['cut.json'].toString()),bytes};
}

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
    assert.deepEqual(checked.markers,{shot01:0,shot02:48,shot03:120});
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
    const {origin,path,route,accessKey}=await cut(t);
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
