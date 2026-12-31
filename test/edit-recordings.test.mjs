import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import {editReview} from '../src/edits/review.mjs';
import { compileEdit,readTimedText,suggestWindows,clockAt,sourceAt,captionRows } from '../src/edits/timeline.mjs';

const request=(fields={})=>({title:'A better landing',fps:24,from:0,to:144,format:'landscape',
  main:randomUUID(),words:[],ranges:[],...fields});
const passage='0 0.5 I\n0.5 1 can\n1 1.5 not\n1.5 2 fly.\n3 4 Try\n4 5 again.';
const change=(kind,from,to,why='Clearer action',other={})=>({kind,from,to,why,...other});
test('the editor and sound designer share the first join, change or opening in that order',()=>{
  for(const [ranges,frame,source] of [
    [[change('mute',18,22),change('cut',36,48),change('cut',40,55)],24,55],
    [[change('cut',12,16),change('mute',18,22)],2,18],
    [[change('cut',12,16)],0,16],
    [[],0,12]
  ]){
    const edit=compileEdit(request({from:12,ranges})),{parts}=editReview({id:randomUUID(),version:1,edit},true);
    assert.equal(sourceAt(edit,frame),source);
    assert.ok(parts.shared.includes('edit frame '+frame+' · primary source frame '+source));
    assert.match(parts.asks.editor,/action and feedback/);
    assert.match(parts.asks['sound-effects-designer'],/listening test/);
  }
});

test('the source clock survives word removal, overlapping decisions and switching cameras without changing the original',()=>{
  const words=readTimedText(passage,24);
  assert.deepEqual(words.map(t=>[t.from,t.to]),[[0,12],[12,24],[24,36],[36,48],[72,96],[96,120]]);
  const script=request({words,screen:randomUUID(),screenOffset:-6,mic:randomUUID(),micOffset:4,
    ranges:[change('cut',24,36,'False start'),change('cut',46,58,'Tighten'),change('cut',54,72,'Trim pause'),
      change('screen',18,82),change('mute',92,120,'Unwanted voice')]});
  const before=JSON.stringify(script);
  const edit=compileEdit(script);
  assert.equal(JSON.stringify(script),before);
  assert.equal(edit.length,106);
  assert.equal(edit.removed,38);
  assert.deepEqual(edit.clips.map(({source,start,end,dest,videoStart,voiceStart})=>[source,start,end,dest,videoStart,voiceStart]),[
    ['main',0,18,0,0,4],['screen',18,24,18,12,22],['screen',36,46,24,30,40],
    ['screen',72,82,34,66,76],['main',82,92,44,82,86],['main',92,120,54,92,96],['main',120,144,82,120,124]]);
  assert.deepEqual(edit.clips.map(c=>c.muted),[false,false,false,false,false,true,false]);
  assert.equal(edit.risks.some(r=>r.text==='not'&&r.reason==='meaning'),true);
  assert.ok(edit.risks.some(r=>r.text==='fly.'&&r.reason==='partial'));
  assert.equal(clockAt(edit,24),null);
  assert.equal(clockAt(edit,36),24);
  assert.equal(sourceAt(edit,34),72);
  assert.equal(sourceAt(edit,edit.length),null);
  for(let i=0;i<edit.length;i++)assert.equal(clockAt(edit,sourceAt(edit,i)),i);
  const cues=captionRows(edit);
  assert.ok(cues.every(c=>c.end<=Math.round(106000/24)&&c.end>c.start));
  assert.doesNotMatch(cues.map(c=>c.text).join(' '),/\bnot\b|again/u);
});

test('imports real subtitle intervals, protects timing and offers three distinct clip candidates without inventing word times',()=>{
  const text='1\n00:00:00,000 --> 00:00:00,500\nGo.\n\n2\n00:00:01,000 --> 00:00:03,000\nStart the\nengine.';
  const words=[{from:0,to:12,text:'Go.'},{from:24,to:72,text:'Start the engine.'}];
  assert.deepEqual(readTimedText(text,24),words);
  assert.deepEqual(readTimedText('WEBVTT\n\n'+text.replaceAll(',','.'),24),words);
  for(const invalid of ['1.5 1.3 no','1:80 3:00 go','13..2 13..4 go','0 1 first\n0.5 0.9 second','5 5.001 empty']){
    assert.throws(()=>readTimedText(invalid,24));
  }
  const cut=compileEdit(request({words,screen:randomUUID(),ranges:[change('screen',0,48),change('cut',52,70)]}));
  const clips=suggestWindows(cut);
  assert.equal(clips.length,3);
  for(const c of clips){
    const variant=compileEdit({...cut.plan,from:c.from,to:c.to});
    assert.equal(variant.length,c.length);
  }
  assert.equal(new Set(clips.map(c=>c.from)).size,3);
  for(const input of [
    {fps:29.97},{main:'C:/media/owner.mp4'},{from:0,to:0},{ranges:[change('cut',0,144)]},
    {ranges:[change('screen',0,2)]},{screen:randomUUID(),screenOffset:-8,ranges:[change('screen',3,7)]},
    {ranges:[change('cut',0,1,'')]},{ranges:[change(['cut'],1,2)]},{format:['portrait']},
    {screen:randomUUID(),ranges:[change('screen',0,8),change('pip',7,10)]}
  ])assert.throws(()=>compileEdit(request(input)));
});

import { openStudio } from '../src/studio-store.mjs';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function setup(t){
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  return testProjects(store);
}
function testProjects(store){
  const make=media=>store.createProject({media,title:'Project name',description:'A test',creator:'Local'});
  const film=make('film'),game=make('game');
  function pin(title,bytes=Buffer.from(title),kind='video',project=film){
    const id=randomUUID();
    const snapshot={id,filename:'private-source-'+title+(kind==='audio'?'.wav':'.mp4'),kind,
      preview:kind==='audio'?'audio/wav':'video/mp4',size:bytes.length,sha256:digest(bytes)};
    const {assetId}=store.library.save(null,{title,label:'Take 1',credit:'Creator',rights:'Original'},snapshot);
    store.library.pin(project,assetId,id);
    return id;
  }
  return {store,edits:store.library.edits,film,game,pin};
}
test('every version keeps its own transcript and cut decisions. A later project pin cannot take its place',t=>{
  const {store,edits,film,game,pin}=setup(t);
  const main=pin('Speech'),screen=pin('Demo'),mic=pin('Voice',undefined,'audio');
  const fields={id:randomUUID(),...request({main,screen,mic,words:readTimedText(passage,24),
    ranges:[change('screen',14,20),change('cut',24,36,'Repetition')]})};
  const first=edits.save(film,fields);
  assert.equal(edits.save(film,fields).id,first.id);
  assert.equal(edits.open(film,first.id).edit.length,132);
  assert.throws(()=>edits.open(game,first.id),e=>e.status===404);
  assert.throws(()=>edits.save(film,{...fields,title:'Overwritten'}),e=>e.status===409);
  for(const extra of [{main:pin('Outside',undefined,'video',game)},{mic:screen},{screen:mic}]){
    assert.throws(()=>edits.save(film,{...fields,id:randomUUID(),...extra}),e=>e.status===409);
  }
  const revise={...fields,id:randomUUID(),parent:first.id,ranges:[change('mute',73,118,'Contact details')]};
  const second=edits.save(film,revise);
  assert.equal(second.version,2);
  assert.equal(second.edit.length,144);
  assert.equal(edits.open(film,first.id).edit.plan.ranges.at(-1).why,'Repetition');
  assert.throws(()=>edits.save(film,{...revise,id:randomUUID()}),e=>e.status===409);
  assert.throws(()=>edits.save(film,{...revise,parent:second.id,main:screen,screen:main,id:randomUUID()}),e=>e.status===409);
  assert.throws(()=>edits.save(film,{...revise,parent:second.id,fps:30,id:randomUUID()}),e=>e.status===409);
  assert.deepEqual(edits.list(film).map(e=>e.id),[second.id]);
  assert.deepEqual(edits.history(film,first.id).map(e=>e.id),[second.id,first.id]);
  assert.throws(()=>edits.ready(film,first.id,second.stamp),e=>e.status===409);
  store.library.unpin(film,main);
  assert.equal(edits.open(film,first.id).sources.main.pinned,0);
  assert.throws(()=>edits.ready(film,first.id,first.stamp),e=>e.status===409);
});

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp,readFile,writeFile,rm,readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createRecordingEditor } from '../src/edits/render.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
const ffmpeg=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const run=promisify(execFile);
const ff=async args=>(await run('ffmpeg',['-nostdin','-v','error','-threads','1',...args],
  {encoding:'buffer',maxBuffer:8*1024*1024,windowsHide:true,timeout:45000})).stdout;
async function sources(t){
  const info=setup(t),{pin}=info;
  const root=await mkdtemp(join(tmpdir(),'gb-trim-')),scratchRoot=join(root,'scratch');
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:root});
  const editor=createRecordingEditor({scratchRoot,libraryFiles,encode:true});
  async function add(name,kind,command){
    const target=join(root,name+(kind==='audio'?'.wav':'.mp4'));
    await ff([...command,target]);
    const data=await readFile(target);
    const version=pin(name,data,kind);
    await writeFile(join(root,version),data);
    return version;
  }
  const input=definition=>['-f','lavfi','-i',definition];
  const video=['-threads','1','-c:v','libx264','-pix_fmt','yuv420p'];
  const main=await add('Presenter','video',[...input('color=red:s=320x180:r=24:d=4'),...input('sine=f=440:r=48000:d=4'),
    ...video,'-c:a','aac']);
  const screen=await add('Screen','video',[...input('color=blue:s=320x180:r=24:d=2'),...input('color=lime:s=320x180:r=24:d=2'),
    '-filter_complex','[0][1]concat=n=2:v=1:a=0',...video]);
  const mic=await add('Microphone','audio',input('sine=f=880:r=48000:d=4'));
  const bed=await add('Room','audio',input('sine=f=250:r=48000:d=1'));
  return {...info,root,scratchRoot,libraryFiles,editor,main,screen,mic,bed};
}

test('local editing changes the picture, preserves the selected microphone, mutes exactly and never replaces an approved source',
 {skip:!ffmpeg},async t=>{
  const {edits,film,root,editor,main,screen,mic,scratchRoot,store}=await sources(t);
  const data=request({main,screen,mic,screenOffset:-24,to:96,words:readTimedText(passage,24),
    ranges:[change('cut',24,48,'Repetition'),change('screen',48,72),change('mute',72,84,'Silence')]});
  const saved=edits.save(film,{id:randomUUID(),...data});
  const job={edits,projectId:film,id:saved.id,stamp:saved.stamp,check(){}};
  await assert.rejects(editor.render({...job,stamp:'changed'}),{status:409});
  const result=await editor.render(job);
  assert.equal((await editor.render(job)).versionId,result.versionId);
  const record=edits.open(film,saved.id),movie=join(root,record.output.id);
  const report=await inspectMedia(movie);
  const picture=report.streams.find(s=>s.type==='video');
  assert.deepEqual([picture.width,picture.height,picture.frameRate,picture.frameCount],[1280,720,'24/1',72]);
  assert.ok(Math.abs(report.durationSeconds-3)<0.025);
  const pixels=await ff(['-i',movie,'-an','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-']);
  const colors=Array.from({length:72},(_,i)=>{const p=[...pixels.subarray(i*3,i*3+3)];return p.indexOf(Math.max(...p))});
  assert.deepEqual(colors,[...Array(24).fill(0),...Array(24).fill(2),...Array(24).fill(0)]);
  const pcm=await ff(['-i',movie,'-vn','-ar','48000','-ac','1','-f','s16le','-']);
  function energy(start,frequency){
    let a=0,b=0;
    for(let i=0;i<9600;i++){const angle=2*Math.PI*frequency*i/48000;
      const v=pcm.readInt16LE((start*48000+i)*2);a+=Math.sin(angle)*v;b+=Math.cos(angle)*v}
    return Math.hypot(a,b)/9600;
  }
  for(const time of [.25,1.25,2.625]){
    assert.ok(energy(time,880)>500);
    assert.ok(energy(time,440)<10);
  }
  assert.ok(energy(2.125,880)<10);
  assert.equal(record.output.pinned,1);
  assert.throws(()=>store.content.fromRecordingEdit(film,saved.id,'old'),{status:409});
  const cut=store.content.fromRecordingEdit(film,saved.id,saved.stamp);
  assert.equal(store.content.fromRecordingEdit(film,saved.id,saved.stamp),cut);
  assert.equal(edits.open(film,saved.id).cut_id,cut);
  const details=store.content.details(film,cut);
  assert.equal(details.sourceFrameRate,24);
  assert.equal(details.clips[0].version_id,record.output.id);
  assert.equal(details.clips[0].end_ms,3000);
  assert.deepEqual(details.captions.cues,captionRows(record.edit));
  assert.doesNotMatch(details.captions.cues.map(c=>c.text).join(' '),/not|fly|Try/u);
  assert.equal(digest(await readFile(join(root,main))),record.sources.main.sha256);
  assert.deepEqual(await readdir(scratchRoot),[]);
  store.library.unpin(film,record.output.id);
  assert.equal((await editor.render(job)).versionId,result.versionId);
  assert.equal(edits.open(film,saved.id).output.pinned,1);
  await writeFile(movie,'wrong');
  await assert.rejects(editor.render(job),{status:409});
});

import { assembly } from '../src/edits/exchange.mjs';
test('a silent primary, timed inset and delayed music survive a trim and a portrait export',
 {skip:!ffmpeg},async t=>{
  const {edits,game,film,store,root,editor,main,screen,bed,scratchRoot}=await sources(t);
  for(const file of edits.pins(film))store.library.pin(game,file.asset_id,file.id);
  const make=(opts={})=>edits.save(game,{id:randomUUID(),...request({main:screen,screen:main,bed,bedOffset:-24,
    format:'portrait',from:12,to:84,ranges:[change('pip',24,48)],...opts})});
  const render=({id,stamp},check=()=>{})=>editor.render({edits,projectId:game,id,stamp,check});
  await assert.rejects(render(make({to:144})),/duration/u);
  const saved=make();
  const {versionId}=await render(saved);
  const movie=join(root,versionId);
  const screenCheck=await inspectMedia(movie);
  const v=screenCheck.streams.find(s=>s.type==='video');
  assert.deepEqual([v.width,v.height,v.frameCount],[720,1280,72]);
  const sample=await ff(['-ss','1','-i',movie,'-frames:v','1','-vf','scale=180:320','-pix_fmt','rgb24','-f','rawvideo','-']);
  const red=(x,y)=>sample[(y*180+x)*3],blue=(x,y)=>sample[(y*180+x)*3+2];
  assert.ok(red(90,160)>180);
  assert.ok(blue(142,260)>180);
  const pcm=await ff(['-i',movie,'-vn','-ar','48000','-ac','1','-f','s16le','-']);
  function peak(start){
    let p=0;
    for(let i=0;i<9600;i++)p=Math.max(p,Math.abs(pcm.readInt16LE((start*48000+i)*2)));
    return p;
  }
  assert.ok(peak(.1)<10&&peak(1)>250&&peak(2)<10);
  assert.deepEqual(await readdir(scratchRoot),[]);
});
test('the picture, voice and bed tracks travel in separate XML lanes and the full decision history survives',()=>{
  const files={};
  for(const [key,preview] of Object.entries({main:'video/mp4',screen:'video/webm',bed:'audio/wav',mic:'audio/mpeg'}))
    files[key]={id:randomUUID(),sha256:digest(key),filename:'private.mov',size:100,preview,credit:'Owner',rights:'Study only'};
  const data=request({title:'First <shot> & timing',...Object.fromEntries(Object.keys(files).map(k=>[k,files[k].id])),
    screenOffset:-12,micOffset:5,bedOffset:-8,to:96,words:readTimedText(passage,24),
    ranges:[change('cut',24,48,'Bad take'),change('screen',48,72),change('mute',72,84,'Remove name')]});
  const result=assembly({edit:compileEdit(data),sources:files,version:3,
    receipt:{fps:24,width:1280,height:720,tracks:Object.fromEntries(Object.keys(files).map(k=>[k,{seconds:k==='bed'?2:5,audio:true}]))}});
  const xml=result.documents['timeline.xml'],manifest=JSON.parse(result.documents['decisions.json']);
  assert.match(xml,/First &lt;shot&gt; &amp; timing/u);
  assert.match(xml,/media\/screen.webm/u);
  assert.ok(!xml.includes('private.mov'));
  assert.equal(manifest.decisions[0].why,'Bad take');
  assert.equal(manifest.length,72);
  assert.deepEqual(manifest.sources.map(s=>s.role),['main','screen','mic','bed']);
  assert.deepEqual(manifest.tracks.picture.map(t=>[t.role,t.start,t.end,t.in,t.out]),[
    ['main',0,24,0,24],['screen',24,48,36,60],['main',48,72,72,96]]);
  assert.deepEqual(manifest.tracks.voice.map(t=>[t.start,t.end,t.in,t.out]),[[0,24,5,29],[24,48,53,77],[60,72,89,101]]);
  assert.deepEqual(manifest.tracks.bed.map(t=>[t.start,t.end,t.in,t.out]),[[8,24,0,16],[24,32,40,48]]);
  assert.doesNotMatch(result.documents['captions.vtt'],/not|fly/u);
  for(const source of Object.values(files))assert.ok(!JSON.stringify(result.documents).includes(source.id));
});

import { localSpeechModel } from '../src/speech-captions.mjs';
const {GAMEBRAIN_TEST_WHISPER_PYTHON:python,GAMEBRAIN_TEST_WHISPER_MODEL:model,GAMEBRAIN_TEST_WHISPER_AUDIO:audio}=process.env;
test('the enabled local speech model produces a timed draft from the selected real recording without committing an edit',
 {skip:!python||!model||!audio||!ffmpeg},async t=>{
  const {edits,film,pin}=setup(t);
  const root=await mkdtemp(join(tmpdir(),'gb-words-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:root});
  const target=join(root,'line.wav');
  await ff(['-i',audio,'-vn','-ar','48000','-ac','1','-t','30',target]);
  const bytes=await readFile(target);
  const source=pin('Microphone',bytes,'audio');
  await writeFile(join(root,source),bytes);
  const speech=localSpeechModel({python,model});
  const editor=createRecordingEditor({scratchRoot:join(root,'scratch'),libraryFiles,encode:true,speech});
  const words=await editor.transcribe({edits,projectId:film,source,fps:24,offset:0,check(){}});
  assert.ok(words.length>1);
  const phrase=process.env.GAMEBRAIN_TEST_WHISPER_PHRASE;
  if(phrase)assert.ok(words.map(w=>w.text).join(' ').toLowerCase().includes(phrase.toLowerCase()));
  assert.ok(words.every((w,i)=>w.to>w.from&&w.from>=(words[i-1]?.to??0)));
  assert.deepEqual(edits.list(film),[]);
  assert.deepEqual(await readdir(join(root,'scratch')),[]);
});

import { once } from 'node:events';
import { createStudioServer } from '../src/studio-server.mjs';

async function serverFor(t,context,recordingEditor=context.editor){
  const {store,film,game,libraryFiles}=context,accessKey=randomUUID();
  const server=createStudioServer({store,accessKey,libraryFiles,recordingEditor,bloodshotPreview:context.bloodshotPreview,
    runner:{validateTask(){},async listAgents(){return [specialistConsultant]}}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close()});
  const origin='http://127.0.0.1:'+server.address().port,base='/studio/projects/'+film,home=base+'/content/recordings';
  const other='/studio/projects/'+game+'/content/recordings';
  let cookie='';
  function send(path,fields,auth=true,from=origin) {
    return fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:from,Accept:path.endsWith('/canvas')?'text/html':'application/json'},
      ...(fields?{method:'POST',body:new URLSearchParams(fields)}:{}),redirect:'manual'});
  }
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  return {...context,origin,cookie,home,other,base,send};
}

test('a private edit is isolated by project, always resolves exact pins and defaults to no native jobs',async t=>{
  const {home,other,send,pin,base,game}=await serverFor(t,setup(t));
  const main=pin('Night'),secret=pin('Other project',Buffer.from('other'),'video',game);
  const data=request({id:randomUUID(),main,words:[{from:2,to:7,text:'</script><b>private'}]});
  const save={data:JSON.stringify(data)};
  assert.match(await (await send(base+'/content')).text(),/content\/recordings/u);
  assert.equal((await send(home,undefined,false)).status,303);
  assert.equal((await send(home,save,false)).status,401);
  assert.equal((await send(home,save,true,'https://other.example')).status,403);
  assert.equal((await send(home,{data:JSON.stringify({...data,main:secret})})).status,409);
  assert.equal((await send(home+'?source='+secret)).status,409);
  assert.equal((await send(home+'?source='+main)).status,200);
  assert.equal((await send(home+'?source='+main+'&source='+main)).status,400);
  const response=await send(home,save);
  assert.equal(response.status,201);
  const {id}=await response.json();
  const path=home+'/'+id;
  assert.equal((await send(other+'/'+id)).status,404);
  const page=await send(path);
  assert.equal(page.status,200);
  const html=await page.text();
  assert.match(html,/Edit recordings/u);
  assert.doesNotMatch(html,/Other project|<\/script><b>private/u);
  assert.equal((await send(path+'/render',{stamp:'bad',review:'yes'})).status,409);
  assert.equal((await send(home+'/words',{source:main,fps:'24',offset:'0'})).status,409);
  assert.equal((await send(path+'/cut',{stamp:'bad'})).status,409);
  assert.equal((await send(path+'/package',{stamp:'bad'})).status,409);
});

test('a reviewed local edit opens a reusable cut and downloads exact verified originals only to the signed-in creator',
 {skip:!ffmpeg},async t=>{
  const {home,send,base,main,screen,root,edits,film}=await serverFor(t,await sources(t));
  const plan=request({id:randomUUID(),main,screen,to:90,words:readTimedText(passage,24),ranges:[change('cut',24,48)]});
  const response=await send(home,{data:JSON.stringify(plan)});
  assert.equal(response.status,201);
  const {id}=await response.json(),path=home+'/'+id,{stamp}=edits.open(film,id);
  assert.equal((await send(path+'/cut',{stamp})).status,409);
  assert.equal((await send(path+'/render',{stamp})).status,400);
  assert.equal((await send(path+'/render',{stamp,review:'yes'},false)).status,401);
  assert.equal((await send(path+'/render',{stamp,review:'yes'})).status,303);
  const result=edits.open(film,id);
  assert.ok(result.output?.pinned);
  assert.equal((await send(path+'/package',{stamp},false)).status,401);
  const zip=await send(path+'/package',{stamp});
  assert.equal(zip.headers.get('content-type'),'application/zip');
  const bytes=Buffer.from(await zip.arrayBuffer());
  assert.ok(bytes.includes(await readFile(join(root,main))));
  assert.ok(bytes.includes(Buffer.from('timeline.xml')));
  assert.ok(!bytes.includes(Buffer.from('private-source')));
  const cut=await send(path+'/cut',{stamp});
  assert.equal(cut.status,303);
  assert.equal(cut.headers.get('location'),base+'/content/cuts/'+edits.open(film,id).cut_id);
  await writeFile(join(root,main),'changed bytes');
  assert.equal((await send(path+'/package',{stamp})).status,409);
});

import { specialistConsultant } from '../src/specialist-roster.mjs';
const browserPath=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function openBrowser(t,{origin,cookie},hasTouch=false){
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:browserPath,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch});
  ui.setDefaultTimeout(5000);
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  ui.on('request',r=>{if(new URL(r.url()).origin!==origin)errors.push(r.url())});
  ui.on('pageerror',e=>errors.push(e.message));
  return {ui,errors,by:s=>ui.locator(s),fit:async()=>{
    await ui.waitForLoadState('load');
    await ui.locator('[data-recording-editor]').waitFor({state:'visible'});
    const wide=await ui.evaluate(()=>document.body.scrollWidth<=innerWidth?[]:
      [...document.querySelectorAll('body *')].filter(n=>n.getBoundingClientRect().right>innerWidth)
        .slice(0,8).map(n=>[n.tagName,n.className,n.getBoundingClientRect().right]));
    assert.deepEqual(wide,[]);
  }};
}

test('select words, correct a risky cut, sync a second picture, pick a short and retain the previous edit on small screens',
 {skip:!browserPath||!ffmpeg},async t=>{
  const ctx=await serverFor(t,await sources(t));
  const {home,origin,main,screen,mic,edits,film}=ctx;
  const {ui,by,errors,fit}=await openBrowser(t,ctx);
  await ui.goto(origin+home+'?source='+main);
  if(await ui.evaluate(()=>document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')!==''))
    await ui.waitForFunction(()=>document.querySelector('[name=to]').value==='96');
  else await by('[name=to]').fill('96');
  await fit();
  await by('[name=title]').fill('Final approach');
  await by('[data-import] summary').click();
  await by('[data-paste]').fill(passage);
  await by('[data-apply]').click();
  const word=by('[data-word="2"]');
  await word.click();
  assert.match(await by('[data-status]').innerText(),/12 frames removed/u);
  assert.match(await by('[data-risks]').innerText(),/meaning.*not/u);
  assert.equal(await word.getAttribute('aria-pressed'),'true');
  await by('[data-undo]').click();
  assert.equal(await word.getAttribute('aria-pressed'),'false');
  // An interrupted word is still available on the original, never in edited captions.
  await by('[name=start]').fill('6');
  await by('[name=end]').fill('12');
  await by('[data-change]').click();
  await by('[data-time]').fill('2');
  assert.equal(await by('[data-sub]').isVisible(),false);
  await by('[data-raw]').check();
  assert.equal(await by('[data-sub]').innerText(),'I');
  await by('[data-raw]').uncheck();
  assert.equal(await by('[data-sub]').isVisible(),false);
  await by('[data-undo]').click();
  assert.equal(await by('[data-sub]').innerText(),'I');
  await by('[data-word="3"]').click();
  await by('[data-stems] summary').click();
  await by('[name=mic]').selectOption(mic);
  await by('[name=screen]').selectOption(screen);
  await by('[name=screenOffset]').fill('-24');
  await by('[name=start]').fill('48');
  await by('[name=end]').fill('72');
  await by('[name=kind]').selectOption('pip');
  await by('[name=why]').fill('Show instruments');
  await by('[data-change]').click();
  await by('[data-changes] button').first().click();
  assert.equal(await by('[name=why]').inputValue(),'Show instruments');
  await by('[name=end]').fill('71');
  await by('[data-change]').click();
  assert.equal(await by('[data-changes]>div').count(),2);
  assert.match(await by('[data-changes]').innerText(),/48–71/u);
  await by('[data-time]').fill('55');
  assert.equal(await by('[data-view]').getAttribute('data-display'),'pip');
  assert.match(await by('[data-kept]').innerText(),/Edit 43 \/ 84/u);
  await by('[data-raw]').check();
  assert.equal(await by('[data-view]').getAttribute('data-display'),'main');
  await by('[data-raw]').uncheck();
  await fit();
  await by('[data-save]').click();
  await ui.waitForURL('**/recordings/*#print');
  const first=edits.list(film)[0];
  assert.equal(edits.open(film,first.id).edit.length,84);
  const more=by('summary').filter({hasText:'Find three'});
  await more.click();
  assert.equal(await by('[data-candidates] button').count(),3);
  await by('[data-candidates] button').last().click();
  assert.ok(await by('[data-print] button').first().isDisabled());
  await by('[data-revert]').click();
  assert.equal(await by('[name=to]').inputValue(),'96');
  await by('[data-candidates] button').first().click();
  await by('[data-copy]').click();
  await ui.waitForFunction(id=>!location.href.includes(id),first.id);
  assert.equal(edits.list(film).length,2);
  const second=edits.open(film,edits.list(film)[0].id);
  assert.equal(second.edit.length,37);
  assert.equal(second.origin_id,first.id);
  assert.equal(second.edit.plan.words.length,6);
  assert.equal(edits.open(film,first.id).edit.length,84);
  for(const width of [320,768,1024,1366]){
    await ui.setViewportSize({width,height:812});
    await fit();
  }
  assert.deepEqual(errors,[]);
});

test('crew questions stay on the exact saved edit with no transcript, source path, title or approval hidden in the prompt',
 {skip:!browserPath},async t=>{
  const ctx=await serverFor(t,setup(t)),{home,base,origin,store,edits,film,pin,send,game}=ctx;
  const root=await mkdtemp(join(tmpdir(),'gb-crew-edit-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  store.missions.saveScope(film,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const direction=crewDecision();
  store.projectDecisions.record(film,direction);
  const data=request({main:pin('Private footage'),words:readTimedText(passage,24),
    ranges:[change('cut',24,48,'Private thoughts'),change('mute',82,88)]});
  const record=edits.save(film,{id:randomUUID(),...data});
  const {ui,by,errors}=await openBrowser(t,ctx);
  await ui.goto(origin+home+'/'+record.id);
  await by('[data-discuss-edit]').click();
  const url=base+'/canvas?recordingEdit='+record.id;
  await ui.waitForURL(origin+url);
  await by('[data-review-questions] summary').click();
  assert.match(await by('[data-review-questions]').innerText(),/Check edit frame 24 · primary source frame 48/);
  assert.doesNotMatch(await by('[data-review-questions]').innerText(),/Private|landing|fly|footage|\.mp4/u);
  assert.equal(await by('[data-review-for]').count(),2);
  await by('[data-reference-crew]').click();
  const question=await by('#lc-text').inputValue();
  assert.match(question,/24–48/u);
  assert.match(question,/Check edit frame 24 · primary source frame 48 · zero-based/u);
  assert.doesNotMatch(question,/Private|landing|fly|footage|\.mp4/u);
  assert.ok(!question.includes(record.id)&&!question.includes(data.main));
  assert.deepEqual(await by('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
    ['editor','sound-effects-designer']);
  assert.equal(store.missions.list(film,4).length,0);
  const post={id:randomUUID(),brief:question,recordingEdit:record.id};
  assert.equal((await send('/studio/projects/'+game+'/canvas',post)).status,404);
  assert.equal((await send(base+'/canvas',{...post,revisionId:randomUUID()})).status,400);
  assert.equal((await send(base+'/canvas',post)).status,303);
  assert.equal((await send(base+'/canvas',{id:post.id,brief:question})).status,409);
  const ask={...post,id:randomUUID(),scopeId:store.missions.scope(film).id,askTeam:'yes','role-editor':'yes'};
  assert.equal((await send(base+'/canvas',ask)).status,303);
  const [job]=store.missions.list(film,4);
  const edited=JSON.parse(store.missions.details(film,job.id).tasks[0].input);
  assert.deepEqual(edited.specialistWork.project,{media:'film'});
  assert.equal(edited.projectDecisions,undefined);
  assert.ok(!JSON.stringify(edited).includes(direction.direction));
  assert.match(edited.canvasQuestion.part.shared,/edit frame 24 · primary source frame 48/);
  assert.match(edited.canvasQuestion.part.ask,/^Editor,/);
  assert.doesNotMatch(edited.canvasQuestion.part.ask,/Sound Effects/);
  assert.equal(edited.canvasQuestion.part.ask,await by('[data-review-for=editor] p').innerText());
  const newer=edits.save(film,{...data,id:randomUUID(),parent:record.id,to:80});
  assert.equal((await send(base+'/canvas',{...ask,recordingEdit:newer.id})).status,409);
  for(const page of [base,base+'/canvas']){
    const html=await(await send(page)).text();
    assert.equal(html.split('href="'+url+'"').length-1,2);
  }
  assert.deepEqual(errors,[]);
});

test('a real browser renders both versions, aligns a loop to the source, reports absent frames and starts the selected film cut',
 {skip:!browserPath||!ffmpeg},async t=>{
  const ctx=await serverFor(t,await sources(t)),{home,base,origin,main,edits,film}=ctx;
  const {ui,by,errors,fit}=await openBrowser(t,ctx);
  const plan=request({main,to:96,words:readTimedText(passage,24)});
  const first=edits.save(film,{id:randomUUID(),...plan});
  await ui.goto(origin+home+'/'+first.id+'#print');
  const render=async()=>{
    await by('[name=review]').check();
    await by('[data-print] form[action$="/render"] button').click();
    await by('[data-print] form[action$="/cut"] button').waitFor({timeout:30000});
  };
  await render();
  await by('[data-word="2"]').click();
  await by('[data-save]').click();
  await ui.waitForFunction(id=>!location.href.includes(id),first.id);
  await render();
  const second=edits.list(film)[0],path=origin+home+'/'+second.id;
  assert.equal(await by('.ed-players video').count(),2);
  await fit();
  if(await ui.evaluate(()=>document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')!=='')){
    const seek=async second=>by('.ed-players video').first().evaluate((v,t)=>new Promise(resolve=>{
      v.addEventListener('seeked',()=>resolve(),{once:true});v.currentTime=t;
    }),second);
    await seek(1.25);
    await by('[data-b]').click();
    assert.match(await by('[data-note]').innerText(),/frame 30 is absent/u);
    await seek(2);
    await by('[data-loop]').check();
    await by('[data-b]').click();
    assert.match(await by('[data-note]').innerText(),/Source frame 48 · Edit frame 36/u);
    await by('[data-a]').click();
    assert.match(await by('[data-note]').innerText(),/Source frame 48 · Edit frame 48/u);
  }
  await by('#preference [name=choice]').selectOption('A');
  await by('#preference [name=reason]').fill('Keep the warning about the landing.');
  await by('#preference button').click();
  await ui.waitForURL('**/recordings/*#preference');
  assert.match(await by('#preference').innerText(),/Keep the warning/u);
  await by('#shorts button').click();
  await ui.waitForURL('**/recordings/*#shorts');
  assert.equal(await by('#shorts nav a').count(),3);
  assert.equal(edits.copies(film,second.id).length,3);
  await by('[data-print] form[action$="/cut"] button').click();
  await ui.waitForURL('**/content/cuts/*');
  const cut=edits.open(film,second.id).cut_id;
  assert.equal(ui.url(),origin+base+'/content/cuts/'+cut);
  await ui.goto(path);
  assert.equal(await by('[data-print] a[href$="/'+cut+'"]').getAttribute('href'),base+'/content/cuts/'+cut);
  assert.deepEqual(errors,[]);
});

test('transcribe a selected local microphone to an editable draft before the creator chooses to save',
 {skip:!browserPath||!ffmpeg||!process.env.GAMEBRAIN_TEST_WHISPER_AUDIO},async t=>{
  const source=await sources(t),{root,libraryFiles,scratchRoot,pin}=source;
  const speech=localSpeechModel({python:process.env.GAMEBRAIN_TEST_WHISPER_PYTHON,model:process.env.GAMEBRAIN_TEST_WHISPER_MODEL});
  const editor=createRecordingEditor({libraryFiles,scratchRoot,encode:true,speech});
  const audio=await readFile(process.env.GAMEBRAIN_TEST_WHISPER_AUDIO),mic=pin('Test microphone',audio,'audio');
  await writeFile(join(root,mic),audio);
  const context=await serverFor(t,source,editor),{origin,home,edits,film,main}=context;
  const {ui,by,errors}=await openBrowser(t,context);
  await ui.goto(origin+home+'?source='+main);
  await by('[name=title]').fill('The waiting room');
  await by('[data-stems] summary').click();
  await by('[name=mic]').selectOption(mic);
  await by('[data-import] summary').click();
  await by('[data-transcribe]').click();
  await ui.waitForFunction(()=>document.querySelector('[data-paste]').value.length>0,null,{timeout:60000});
  assert.equal(edits.list(film).length,0);
  const text=await by('[data-paste]').inputValue();
  assert.match(text,/^\d+(?:\.\d+)? \d+(?:\.\d+)? /u);
  await by('[data-save]').click();
  assert.match(await by('[data-status]').innerText(),/Apply or discard/u);
  await by('[data-paste]').fill(text.replace(/^(\S+\s+\S+\s+)[^\n]*/u,'$1Corrected'));
  await by('[data-apply]').click();
  assert.equal(await by('[data-word="0"]').innerText(),'Corrected');
  assert.equal(edits.list(film).length,0);
  await by('[data-save]').click();
  await ui.waitForURL('**/recordings/*#print');
  assert.equal(edits.open(film,edits.list(film)[0].id).edit.plan.words[0].text,'Corrected');
  assert.deepEqual(errors,[]);
});

import { DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import { backupStudio,restoreStudioBackup } from '../src/studio-recovery.mjs';

test('schema 115 keeps the original pin and a relocated backup recovers rendered media, transcript and film cut',
 {skip:!ffmpeg},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-edit-upgrade-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const root=join(dir,'studio'),path=join(root,'studio.sqlite'),storageDirectory=join(root,'library');
  await mkdir(storageDirectory,{recursive:true});
  const assets=await sources(t);
  const data=await readFile(join(assets.root,assets.main));
  await writeFile(join(storageDirectory,assets.main),data);
  const initial=openStudio(path);
  let projectId;
  try{
    projectId=initial.createProject({title:'Night',description:'Set',creator:'Local',media:'game'});
    const {assetId}=initial.library.save(null,{title:'Original',label:'Camera',credit:'In house',rights:'Original'},
      {id:assets.main,filename:'scene.mp4',kind:'video',preview:'video/mp4',size:data.length,sha256:digest(data)});
    initial.library.pin(projectId,assetId,assets.main);
  }finally{initial.close()}
  const prior=new DatabaseSync(path);
  try{
    prior.exec('DROP TABLE recording_choice; DROP TABLE recording_copy; DROP TABLE recording_discussion; DROP TABLE recording_cut; DROP TABLE recording_print; DROP TABLE recording_source; DROP TABLE recording_edit; PRAGMA user_version=115;');
  }finally{prior.close()}
  const studio=openStudio(path);
  const id=randomUUID();
  let cut,print,stamp;
  try{
    const {edits}=studio.library;
    const edit=edits.save(projectId,{...request({id,main:assets.main,to:75,fps:25,words:readTimedText(passage,25)})});
    stamp=edit.stamp;
    const editor=createRecordingEditor({libraryFiles:createLibraryFiles({storageDirectory}),scratchRoot:join(dir,'work'),encode:true});
    print=await editor.render({edits,id,projectId,stamp,check(){}});
    cut=studio.content.fromRecordingEdit(projectId,id,stamp);
    studio.postBrief(projectId,{id:randomUUID(),brief:'Watch at the door.'},undefined,undefined,{recordingEdit:id});
  }finally{studio.close()}
  const backup=join(dir,'snapshot'),restored=join(dir,'second-host');
  await backupStudio(root,backup);
  await restoreStudioBackup(backup,restored);
  const opened=openStudio(join(restored,'studio.sqlite'));
  try{
    const saved=opened.library.edits.ready(projectId,id,stamp);
    assert.equal(saved.cut_id,cut);
    assert.equal(saved.receipt.fps,25);
    assert.equal(saved.output.id,print.versionId);
    assert.equal(saved.sources.main.id,assets.main);
    assert.deepEqual(opened.content.details(projectId,cut).captions.cues,captionRows(saved.edit));
    const files=createLibraryFiles({storageDirectory:join(restored,'library')});
    for(const f of [saved.sources.main,saved.output])await files.verify(f);
  }finally{opened.close()}
});

import { changedRanges } from '../src/edits/timeline.mjs';
test('three short openings keep exact parentage. A creator verdict must point at a changed picture, speech or sound range',t=>{
  const {edits,film,game,pin}=setup(t),main=pin('Long take'),bed=pin('Bed',Buffer.from('sound'),'audio');
  const data=request({main,bed,words:readTimedText(passage,24),to:1440});
  const first=edits.save(film,{...data,id:randomUUID()});
  assert.throws(()=>edits.candidates(film,first.id,'earlier'),{status:409});
  const options=edits.candidates(film,first.id,first.stamp);
  assert.equal(options.length,3);
  assert.deepEqual(edits.candidates(film,first.id,first.stamp),options);
  assert.equal(edits.list(film).length,4);
  const second=edits.open(film,options[1].id);
  assert.equal(second.origin_id,first.id);
  assert.equal(second.edit.plan.main,main);
  assert.ok(second.edit.plan.to<1440);
  assert.throws(()=>edits.open(game,second.id),{status:404});
  const changed=edits.save(film,{...data,id:randomUUID(),parent:first.id,
    ranges:[change('cut',10,24),change('mute',36,48)]});
  const delta=changedRanges(first.edit,changed.edit);
  assert.deepEqual(delta,[{from:10,to:24,kind:'Edit'},{from:36,to:48,kind:'Sound'}]);
  const note={id:randomUUID(),stamp:changed.stamp,previous:first.stamp,choice:'B',reason:'A cleaner pause.',from:'36',to:'48'};
  assert.throws(()=>edits.decide(film,changed.id,note),{status:409});
  const print=(saved)=>{
    const bytes=Buffer.from('movie'+saved.version);
    edits.pin(film,saved.id,saved.stamp,{id:randomUUID(),filename:'print.mp4',kind:'video',preview:'video/mp4',
      size:bytes.length,sha256:digest(bytes)},{frames:saved.edit.length,fps:24});
  };
  print(first);print(changed);
  for(const other of [{previous:second.stamp},{from:'24',to:'36'},{choice:'publish'},{reason:' '}])
    assert.throws(()=>edits.decide(film,changed.id,{...note,...other}));
  edits.decide(film,changed.id,note);
  edits.decide(film,changed.id,note);
  assert.throws(()=>edits.decide(film,changed.id,{...note,choice:'A'}),{status:409});
  const [verdict]=edits.decisions(film,changed.id);
  assert.equal(verdict.reason,note.reason);
  assert.equal(verdict.choice,'B');
  assert.equal(verdict.kind,'Sound');
  assert.equal(edits.decisions(film,first.id).length,0);
  const third=edits.save(film,{...data,id:randomUUID(),parent:changed.id,bedGain:0});
  assert.equal(edits.decisions(film,third.id).length,0);
  assert.equal(edits.decisions(film,changed.id).length,1);
});

const pausePlan=(main,extra={})=>request({id:randomUUID(),main,to:96,
  words:readTimedText('0.5 1 Go.\n2.5 3.25 Wait.',24),...extra});

test('listen to a verified local pause in the saved speech and music mix without printing or changing it',
  {skip:!ffmpeg},async t=>{
    const ctx=await serverFor(t,await sources(t));
    const {main,screen,mic,bed,film,edits,store,home,other,send,root,scratchRoot}=ctx;
    const saved=edits.save(film,pausePlan(main,{mic,micGain:82,bed,bedGain:100,bedOffset:-48}));
    const path='/'+saved.id+'/listen',fields={stamp:saved.stamp,at:24};
    assert.equal((await send(home+path,fields,false)).status,401);
    assert.equal((await send(other+path,fields)).status,404);
    assert.equal((await send(home+path,fields,true,'https://example.test')).status,403);
    assert.equal((await send(home+path,{...fields,stamp:'another'})).status,409);
    for(const at of [25,0,-1,1.5,'24s','0024']){
      assert.equal((await send(home+path,{...fields,at})).status,400);
    }
    const response=await send(home+path,fields);
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/^application\/octet-stream/);
    assert.match(response.headers.get('cache-control'),/no-store/);
    const audio=Buffer.from(await response.arrayBuffer());
    assert.equal(audio.byteLength,84*2000*4);
    const energy=(time,hz)=>{
      let x=0,y=0;
      for(let i=0;i<4800;i++){
        const angle=2*Math.PI*hz*i/48000;
        const sample=audio.readInt16LE(4*(Math.round(time*48000)+i));
        x+=sample*Math.cos(angle);y+=sample*Math.sin(angle);
      }
      return Math.hypot(x,y)/2400;
    };
    assert.ok(energy(.42,880)>700);
    assert.ok(energy(.42,440)<10&&energy(.42,250)<10);
    assert.ok(energy(2.32,250)>700&&energy(2.32,880)>700);
    assert.equal(edits.open(film,saved.id).output,null);
    assert.equal(edits.history(film,saved.id).length,1);
    const silent=edits.save(film,pausePlan(screen));
    assert.equal((await send(home+'/'+silent.id+'/listen',{stamp:silent.stamp,at:24})).status,409);
    store.library.unpin(film,mic);
    assert.equal((await send(home+path,fields)).status,409);
    const m=edits.open(film,saved.id).sources.mic;
    store.library.pin(film,m.asset_id,m.id);
    await writeFile(join(root,mic),'changed audio');
    assert.equal((await send(home+path,fields)).status,409);
    assert.deepEqual(await readdir(scratchRoot),[]);
  });

test('pause comparison plays the local mix, lets the creator shorten or undo and refuses stale audio',
  {skip:!browserPath||!ffmpeg,timeout:65000},async t=>{
    const ctx=await serverFor(t,await sources(t)),{home,origin,main,edits,film}=ctx;
    const {ui,by,errors,fit}=await openBrowser(t,ctx,true);
    const saved=edits.save(film,pausePlan(main));
    const path=origin+home+'/'+saved.id;
    await ui.goto(path);
    const el=k=>by('[data-pause-'+k+']');
    await by('[data-pauses] summary').click();
    await el('prepare').waitFor();
    assert.match(await el('words').textContent(),/Go.*Wait/);
    assert.ok(await el('apply').isDisabled());
    await el('prepare').tap();
    await el('original').waitFor();
    await fit();
    assert.equal(await el('wave').evaluate(e=>e.width>100),true);
    assert.match(await el('status').textContent(),/peaks at .+ dBFS/);
    assert.match(await el('times').textContent(),/1\.50.*0\.50/);
    for(const key of ['original','short']){
      await el(key).click();
      await ui.waitForFunction(k=>document.querySelector('[data-pause-'+k+']').getAttribute('aria-pressed')==='true',key);
      await el('stop').click();
    }
    await el('pace').selectOption('quick');
    assert.match(await el('times').textContent(),/1\.50.*0\.25/);
    await el('apply').click();
    assert.match(await by('[data-changes]').textContent(),/Shorten a pause/);
    assert.ok(await el('apply').isHidden()||await el('apply').isDisabled());
    assert.equal(edits.open(film,saved.id).edit.length,96);
    await by('[data-undo]').tap();
    await el('prepare').waitFor();
    assert.doesNotMatch(await by('[data-changes]').textContent(),/Shorten a pause/);
    let received,go;
    const requestSent=new Promise(r=>received=r),resume=new Promise(r=>go=r);
    await ui.route('**/listen',async route=>{
      const result=await route.fetch();received();await resume;
      await route.fulfill({response:result}).catch(()=>{});
    },{times:1});
    await el('prepare').click();await requestSent;
    await by('[name=micGain]').evaluate(e=>{e.value='90';e.dispatchEvent(new Event('input',{bubbles:true}))});
    go();
    await el('blocked').waitFor();
    assert.ok(await el('original').isHidden());
    assert.ok(await el('apply').isHidden()||await el('apply').isDisabled());
    await by('[name=micGain]').evaluate(e=>{e.value='100';e.dispatchEvent(new Event('input',{bubbles:true}))});
    await el('prepare').click();
    await el('short').waitFor();
    await el('pace').selectOption('quick');
    await el('apply').tap();await by('[data-save]').tap();
    await ui.waitForURL(u=>u.hash==='#print'&&!u.pathname.endsWith(saved.id));
    const after=edits.open(film,new URL(ui.url()).pathname.split('/').at(-1));
    assert.equal(after.parent,saved.id);
    assert.deepEqual(after.edit.plan.ranges.map(r=>[r.kind,r.from,r.to]),[['cut',27,57]]);
    assert.deepEqual(after.edit.kept.map(r=>r.text),['Go.','Wait.']);
    assert.equal(after.edit.length,66);
    assert.equal(after.output,null);
    await fit();assert.deepEqual(errors,[]);
  });

import {channelWindow,channelLevels,routeSamples} from '../src/edits/channels.mjs';

test('a channel check stays on audible primary frames through a camera change and stops at a cut or mute',()=>{
  for(const fps of [24,25,30,48,50,60]){
    const fields=request({fps,from:5,to:11*fps,screen:randomUUID(),mic:randomUUID(),micOffset:-5,
      ranges:[change('mute',fps,2*fps),change('screen',3*fps,4*fps),change('cut',5*fps,6*fps)]});
    const edit=compileEdit(fields);
    assert.deepEqual(channelWindow(edit,5),{from:5,to:fps});
    assert.deepEqual(channelWindow(edit,3*fps),{from:2*fps,to:5*fps});
    assert.deepEqual(channelWindow(edit,11*fps-1),{from:7*fps,to:11*fps});
    assert.deepEqual(channelWindow(edit,8*fps),{from:6*fps,to:10*fps});
    for(const at of [null,'0',NaN,Infinity,7.4,0,4,fps,5*fps,11*fps])assert.throws(()=>channelWindow(edit,at));
    assert.throws(()=>channelWindow(compileEdit({...fields,micGain:0}),2*fps));
  }
});

test('choose the left or right input explicitly without changing existing edit fingerprints, offsets and muted spans',()=>{
  const fields=request({main:randomUUID(),mic:randomUUID(),micOffset:8,ranges:[change('mute',24,48),change('cut',72,96)]});
  const old=compileEdit(fields),direct=compileEdit({...fields,micChannel:''});
  assert.equal(Object.hasOwn(old.plan,'micChannel'),false);
  assert.equal(JSON.stringify(direct.plan),JSON.stringify(old.plan));
  for(const side of ['left','right']){
    const routed=compileEdit({...fields,micChannel:side});
    assert.equal(routed.plan.micChannel,side);
    assert.deepEqual(compileEdit(routed.plan),routed);
    assert.deepEqual(routed.clips,old.clips);
    assert.deepEqual(changedRanges(old,routed),[[0,24],[48,72],[96,144]].map(([from,to])=>({from,to,kind:'Sound'})));
  }
  for(const micChannel of ['middle','0','Left',null,false,['left'],{}])assert.throws(()=>compileEdit({...fields,micChannel}));
});

test('stereo measurements report both inputs without changing them or choosing which to keep',()=>{
  const left=new Float32Array([.5,-.5,.5,-.5]),right=new Float32Array(4),original=[left,right];
  const strong={peak:-6,rms:-6},silent={peak:null,rms:null};
  assert.deepEqual(channelLevels(original),{left:strong,right:silent,state:'left'});
  assert.deepEqual(channelLevels([right,left]),{left:silent,right:strong,state:'right'});
  assert.equal(channelLevels([left,left]).state,'both');
  assert.equal(channelLevels([right,right]).state,'quiet');
  assert.equal(channelLevels([new Float32Array([.0001,0,0,0]),right]).state,'quiet');
  assert.equal(channelLevels([left,new Float32Array([.01,-.01,.01,-.01])]).state,'left');
  assert.equal(channelLevels([left,new Float32Array([.22,-.22,.22,-.22])]).state,'both');
  assert.deepEqual(routeSamples(original,'left'),[left,left]);
  assert.deepEqual(routeSamples(original,'right'),[right,right]);
  assert.deepEqual(routeSamples(original,''),[left,right]);
  assert.throws(()=>routeSamples(original,'not a side'));
  assert.deepEqual([...right],[0,0,0,0]);
});

async function splitInputs(t){
  const ctx=await sources(t);
  async function sound(name,graph){
    const data=await ff(['-f','lavfi','-i',graph,'-c:a','pcm_s16le','-f','wav','pipe:1']);
    const id=ctx.pin(name,data,'audio');
    await writeFile(join(ctx.root,id),data);
    return id;
  }
  const split=await sound('Single input','aevalsrc=0.19*sin(2*PI*if(lt(t\\,1)\\,630\\,880)*t)|0:s=48000:d=6');
  const room=await sound('Stereo space','aevalsrc=0.09*sin(2*PI*250*t)|0.09*sin(2*PI*400*t):s=48000:d=5');
  const backing=await ff(['-i',join(ctx.root,ctx.main),'-i',join(ctx.root,split),'-map','0:v:0','-map','1:a:0','-c:v','copy',
    '-c:a','aac','-t','4','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1']);
  const onboard=ctx.pin('Camera input',backing);
  await writeFile(join(ctx.root,onboard),backing);
  return serverFor(t,{...ctx,split,room,onboard});
}

function tone(audio,channel,hz,start=.28){
  let x=0,y=0;
  for(let i=0;i<4800;i++){
    const phase=2*Math.PI*hz*i/48000;
    const value=audio.readInt16LE(4*(Math.round(start*48000)+i)+2*channel);
    x+=value*Math.cos(phase);y+=value*Math.sin(phase);
  }
  return Math.hypot(x,y)/2400;
}

test('the private channel check hears only the selected raw input with offset, before gains, routing and stereo music',
  {skip:!ffmpeg},async t=>{
    const {film,edits,home,other,send,store,main,mic,split,screen,room,onboard,root,scratchRoot}=await splitInputs(t);
    const item=edits.save(film,request({main,to:96,id:randomUUID(),bed:room,bedGain:100,
      mic:split,micChannel:'right',micOffset:24,micGain:35,
      ranges:[change('mute',48,60),change('cut',60,72)]}));
    const path='/'+item.id+'/channels',fields={stamp:item.stamp,at:12};
    assert.equal((await send(home+path,fields,false)).status,401);
    assert.equal((await send(other+path,fields)).status,404);
    assert.equal((await send(home+path,fields,true,'https://example.test')).status,403);
    assert.equal((await send(home+path,{...fields,stamp:'another'})).status,409);
    for(const at of [-1,'024','1.5','9s',48,60,96,999999])
      assert.equal((await send(home+path,{...fields,at})).status,400);
    const res=await send(home+path,fields);
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control'),/no-store/);
    const raw=Buffer.from(await res.arrayBuffer());
    assert.equal(raw.length,48000*4*2);
    assert.ok(tone(raw,0,880)>6000);
    for(const k of [0,1])for(const hz of [250,400,440,630])assert.ok(tone(raw,k,hz)<20);
    assert.ok(tone(raw,1,880)<1);
    assert.equal(edits.open(film,item.id).output,null);
    assert.equal(edits.history(film,item.id).length,1);
    for(const [source,expect] of [[{main,mic},/mono/i],[{main:screen},/sound/i]]){
      const other=edits.save(film,request({id:randomUUID(),...source,to:96}));
      const issue=await send(home+'/'+other.id+'/channels',{stamp:other.stamp,at:0});
      assert.equal(issue.status,409);
      assert.match((await issue.json()).error,expect);
    }
    const camera=edits.save(film,request({id:randomUUID(),main:onboard,to:96}));
    const reply=await send(home+'/'+camera.id+'/channels',{stamp:camera.stamp,at:24});
    assert.equal(reply.status,200);
    const audio=Buffer.from(await reply.arrayBuffer());
    assert.ok(tone(audio,0,630)>5200&&tone(audio,1,630)<30);
    const source=edits.open(film,item.id).sources.mic;
    store.library.unpin(film,split);
    assert.equal((await send(home+path,fields)).status,409);
    store.library.pin(film,source.asset_id,split);
    await writeFile(join(root,split),'changed');
    assert.equal((await send(home+path,fields)).status,409);
    assert.deepEqual(await readdir(scratchRoot),[]);
  });

test('centering one microphone side keeps the separate room stereo in rendered cuts, pause audition and the edit package',
  {skip:!ffmpeg},async t=>{
    const {film,edits,main,mic,split,screen,room,onboard,root,scratchRoot,editor}=await splitInputs(t);
    const base=edits.save(film,pausePlan(main,{mic:split,micOffset:24,micGain:80,bed:room,bedGain:100}));
    const job=item=>({edits,projectId:film,id:item.id,stamp:item.stamp,check(){}});
    const play=async item=>{
      const {versionId}=await editor.render(job(item));
      return ff(['-i',join(root,versionId),'-map','0:a:0','-f','s16le','pipe:1']);
    };
    const draft=edits.save(film,{...base.edit.plan,id:randomUUID(),parent:base.id,micChannel:'left'});
    const mixed=await play(draft),heard=await editor.listen({...job(draft),at:24});
    for(const data of [mixed,heard]){
      for(const channel of [0,1]){
        assert.ok(tone(data,channel,880)>4100);
        assert.ok(tone(data,channel,channel?400:250)>2300);
        assert.ok(tone(data,channel,channel?250:400)<90);
      }
    }
    const original=await play(base);
    assert.ok(tone(original,0,880)>4200&&tone(original,1,880)<90);
    const saved=edits.open(film,draft.id);
    const out=assembly(saved);
    assert.equal(JSON.parse(out.documents['decisions.json']).settings.micChannel,'left');
    assert.match(out.documents['Read me.txt'],/left.*both/i);
    assert.equal(out.files.find(v=>v.path==='media/mic.wav').version.id,split);
    const dropped=edits.save(film,{...draft.edit.plan,parent:draft.id,id:randomUUID(),micChannel:'right'});
    const right=await play(dropped);
    assert.ok(tone(right,0,880)<90&&tone(right,1,880)<90);
    assert.ok(tone(right,0,250)>2300&&tone(right,1,400)>2300);
    const swapped=edits.save(film,request({id:randomUUID(),main:onboard,to:96,mic:room,micChannel:'right',
      ranges:[change('mute',24,48),change('cut',48,72)]}));
    const chosen=await play(swapped);
    for(const channel of [0,1]){
      assert.ok(tone(chosen,channel,400)>2300&&tone(chosen,channel,250)<90);
      assert.ok(tone(chosen,channel,400,1.32)<90);
      assert.ok(tone(chosen,channel,400,2.36)>2300);
    }
    const native=edits.save(film,request({id:randomUUID(),main:onboard,to:96,micChannel:'left'}));
    const primary=await play(native);
    for(const channel of [0,1])assert.ok(tone(primary,channel,630)>5100);
    for(const fields of [{main,mic},{main:screen}]){
      const invalid=edits.save(film,request({...fields,id:randomUUID(),to:96,micChannel:'left'}));
      await assert.rejects(editor.render(job(invalid)),{status:409});
    }
    assert.deepEqual(await readdir(scratchRoot),[]);
  });

test('auditioning one side is private and reversible before saving a correction on a phone',
  {skip:!browserPath||!ffmpeg,timeout:65000},async t=>{
    const ctx=await splitInputs(t),{home,origin,main,split,room,edits,film}=ctx;
    const {ui,by,errors,fit}=await openBrowser(t,ctx,true);
    const saved=edits.save(film,pausePlan(main,{mic:split,micOffset:24,bed:room,bedGain:100}));
    const path=origin+home+'/'+saved.id;
    const urls=[];
    ui.on('request',r=>{if(r.url().endsWith('/channels'))urls.push(r.url())});
    await ui.goto(path);
    const el=k=>by('[data-ear-'+k+']'),summary=by('[data-channels] summary');
    const side=()=>by('[name=micChannel]').inputValue();
    await summary.tap();
    await el('prepare').waitFor();
    assert.deepEqual(urls,[]);
    await el('prepare').tap();
    await el('original').waitFor();
    assert.match(await el('status').textContent(),/Left/);
    assert.equal(await side(),'');
    for(const width of [320,375,820,1280]){
      await ui.setViewportSize({width,height:812});await fit();
    }
    await ui.setViewportSize({width:375,height:812});
    const audition=async key=>{
      await el(key).tap();
      await ui.waitForFunction(k=>document.querySelector('[data-ear-'+k+']').getAttribute('aria-pressed')==='true',key);
    };
    await audition('original');
    assert.ok(await el('use').isDisabled());
    await audition('right');
    assert.ok(await el('use').isDisabled());
    assert.match(await el('status').textContent(),/silent/i);
    await audition('left');
    assert.ok(await el('use').isEnabled());
    assert.equal(urls.length,1);
    assert.equal(await side(),'');
    await el('stop').click();
    await el('use').click();
    assert.equal(await side(),'left');
    assert.match(await summary.textContent(),/Left in both/);
    assert.equal(edits.history(film,saved.id).length,1);
    assert.equal(edits.open(film,saved.id).edit.plan.micChannel,undefined);
    await by('[data-undo]').tap();
    assert.equal(await side(),'');
    await el('prepare').click();await el('left').waitFor();
    await audition('left');await el('use').tap();
    await by('[data-save]').click();
    await ui.waitForURL(url=>url.href!==path&&url.hash==='#print');
    await fit();
    const id=new URL(ui.url()).pathname.split('/').at(-1),current=edits.open(film,id);
    assert.equal(current.parent,saved.id);assert.equal(current.edit.plan.micChannel,'left');
    assert.equal(current.edit.plan.bed,room);
    assert.equal(current.output,null);
    assert.equal(await side(),'left');
    assert.ok(await by('[name=main]').isDisabled());
    assert.match(await by('[data-routed]').innerText(),/Left in both/);
    const {parts}=editReview(current,false);
    assert.match(parts.shared,/Left in both/);
    assert.match(parts.asks['sound-effects-designer'],/right/);
    assert.doesNotMatch(parts.shared,/Go\.|Wait\.|Single input|Stereo space/);
    await summary.tap();await el('reset').click();
    assert.equal(await side(),'');
    await by('[data-undo]').tap();assert.equal(await side(),'left');
    let signal,release;
    const sent=new Promise(r=>signal=r),held=new Promise(r=>release=r);
    await ui.route('**/channels',async route=>{
      const res=await route.fetch();signal();await held;
      await route.fulfill({response:res}).catch(()=>{});
    },{times:1});
    await el('prepare').tap();await sent;
    await by('[data-next]').tap();release();
    await el('prepare').waitFor();
    assert.ok(await el('original').isHidden());
    await el('prepare').tap();await el('original').waitFor();
    await by('[data-stems] summary').tap();
    await by('[name=screen]').selectOption({value:ctx.screen});
    assert.equal(await side(),'left');
    await by('[name=mic]').selectOption({value:''});
    assert.equal(await side(),'');
    assert.ok(await el('original').isHidden());
    assert.ok(await el('blocked').isVisible());
    assert.deepEqual(errors,[]);
  });

test('live edit playback centers the chosen input and the original keeps its recorded channels',
  {skip:!browserPath||!ffmpeg,timeout:48000},async t=>{
    const ctx=await splitInputs(t),{home,origin,main,onboard,split,edits,film}=ctx;
    const {ui,by,errors}=await openBrowser(t,ctx);
    if(!await ui.evaluate(()=>!!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E,mp4a.40.2"')))
      return t.skip('H.264/AAC unavailable in this browser');
    // Observe both outputs of the actual monitor, without system capture.
    await ui.addInitScript(()=>{
      const connect=AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(dest,...rest){
        if(dest===this.context.destination){
          const split=this.context.createChannelSplitter(2);
          connect.call(this,split);
          window.sides=[0,1].map(i=>{
            const meter=this.context.createAnalyser();
            connect.call(split,meter,i);
            return meter;
          });
        }
        return connect.call(this,dest,...rest);
      };
      window.levels=()=>window.sides?.map(m=>{
        const data=new Float32Array(m.fftSize);
        m.getFloatTimeDomainData(data);
        return data.reduce((p,v)=>Math.max(p,Math.abs(v)),0);
      })??[0,0];
    });
    const play=by('[data-play]');
    const hear=async center=>{
      await play.click();
      await ui.waitForFunction(center=>{
        const [l,r]=window.levels();
        return l>.07&&(center?Math.abs(l-r)<.001:r<.001);
      },center);
      await play.click();
    };
    for(const fields of [{main:onboard},{main,mic:split}]){
      const saved=edits.save(film,pausePlan(fields.main,{...fields,micChannel:'left'}));
      await ui.goto(origin+home+'/'+saved.id);
      await ui.waitForFunction(()=>document.querySelector('[data-media=main]').readyState>=1);
      await hear(true);
      if(!fields.mic){
        await by('[data-raw]').check();
        await hear(false);
        await by('[data-raw]').uncheck();
        await hear(true);
      }
      await by('[data-channels] summary').click();
      await by('[data-ear-reset]').click();
      await hear(false);
      await by('[data-undo]').click();
      await hear(true);
      assert.deepEqual(errors,[]);
    }
  });

import {createFilmPrinter} from '../src/film-print/printer.mjs';
const lowerThird=(from,to,overrides={})=>({name:'Penryn Sound',detail:'APPROACH · 05:40',corner:'lower-left',
  look:'editorial',entry:'slide',from,to,...overrides});
function withLettering(ctx){
  const {scratchRoot,libraryFiles}=ctx;
  const printer=createFilmPrinter({scratchRoot,enabled:true,browser:browserPath});
  return createRecordingEditor({scratchRoot,libraryFiles,encode:true,labelPrinter:printer.labels});
}

test('on-screen labels reach the exact retained frames of both shapes and stay out of captions, filenames and editor XML',
  {skip:!browserPath||!ffmpeg,timeout:95000},async t=>{
    const ctx=await sources(t),{film,edits,editor,main,root,scratchRoot}=ctx;
    const printer=withLettering(ctx);
    const labels=[lowerThird(10,52),lowerThird(64,83,{corner:'upper-right',entry:'still',look:'signal',
      name:"L'écho <1> 100% [\\] & α",detail:'ARRIVAL'})];
    for(const format of ['landscape','portrait']){
      const saved=edits.save(film,pausePlan(main,{labels,format,ranges:[change('cut',0,14),change('cut',36,48)]}));
      const job={edits,projectId:film,id:saved.id,stamp:saved.stamp,check(){}};
      await assert.rejects(editor.render(job),e=>e.status===409&&/browser/i.test(e.message));
      assert.equal(edits.open(film,saved.id).output,null);
      await printer.render(job);
      const done=edits.open(film,saved.id),{documents,files}=assembly(done);
      const manifest=JSON.parse(documents['decisions.json']);
      assert.deepEqual(manifest.settings.labels,labels);
      assert.deepEqual(manifest.onScreen.map(t=>[t.start,t.end]),[[0,26],[38,57]]);
      assert.match(documents['Read me.txt'],/on-screen labels/i);
      assert.doesNotMatch(documents['timeline.xml']+documents['captions.vtt']+files.map(f=>f.path),/Penryn|ARRIVAL/);
      assert.deepEqual(done.receipt.labels,2);
      const movie=join(root,done.output.id),portrait=format==='portrait';
      const [w,h]=portrait?[108,192]:[192,108];
      const pixels=await ff(['-i',movie,'-an','-vf','scale='+w+':'+h,'-pix_fmt','rgb24','-f','rawvideo','-']);
      assert.equal(pixels.length,w*h*3*70);
      const minX=[];
      for(let i=0;i<70;i++){
        let min=w,top=0,low=0;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          if(pixels[((i*h+y)*w+x)*3+1]<112)continue;
          if(y<h/2)top++;
          else{low++;min=Math.min(min,x);}
        }
        minX.push(min);
        assert.equal(low>4,i<26,format+' lower '+i);
        assert.equal(top>4,i>=38&&i<57,format+' upper '+i);
      }
      assert.ok(minX[0]<minX[8]);
      assert.ok(Math.abs(minX[9]-minX[24])<=1);
    }
    assert.deepEqual(await readdir(scratchRoot),[]);
  });

test('a creator can preview, reuse, export, revise and undo a label on a phone without sending its text',
  {skip:!browserPath||!ffmpeg,timeout:70000},async t=>{
    const base=await sources(t),ctx=await serverFor(t,base,withLettering(base));
    const {ui,by,errors,fit}=await openBrowser(t,ctx,true);
    const {main,film,edits,origin,home}=ctx;
    const original=edits.save(film,pausePlan(main,{}));
    const path=origin+home+'/'+original.id;
    await ui.goto(path);
    const root=by('[data-labels]'),open=root.locator('summary'),el=k=>root.locator('[data-label-'+k+']');
    const plate=by('[data-label-overlay]');
    const count=()=>el('row').count();
    const seek=async n=>by('[data-time]').evaluate((node,n)=>{node.value=n;node.dispatchEvent(new Event('input'));},n);
    await open.tap();
    await el('name').fill('Penryn Sound');
    await el('detail').fill('APPROACH · 05:40');
    await el('from').fill('4');await el('to').fill('32');
    await el('entry').selectOption('slide');
    await el('sample').waitFor();
    const sketch=el('sample').locator('canvas');
    if(await ui.evaluate(()=>!!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'))){
      await ui.waitForFunction(()=>{
        const c=document.querySelector('[data-label-sample] canvas');
        return c&&c.getContext('2d').getImageData(c.width-5,c.height-5,1,1).data[0]>240;
      });
      const left=async()=>sketch.evaluate(n=>n.getContext('2d').getImageData(42,176,1,1).data[0]);
      await el('corner').selectOption('middle-left');
      await ui.waitForFunction(()=>{
        const c=document.querySelector('[data-label-sample] canvas');
        return c.getContext('2d').getImageData(42,176,1,1).data[0]<70;
      });
      assert.ok(await left()<70);
      await el('corner').selectOption('lower-left');
    }
    await by('[data-save]').click();
    assert.equal(ui.url(),path);
    assert.match(await by('[data-status]').innerText(),/label/i);
    await el('apply').tap();await el('row').waitFor();await plate.waitFor();
    assert.equal(await count(),1);
    assert.equal(await plate.getAttribute('aria-label'),'Penryn Sound · APPROACH · 05:40');
    await seek(3);assert.ok(await plate.isHidden());
    await seek(4);await plate.waitFor();
    const edge=await plate.evaluate(n=>n.getBoundingClientRect().left);
    await seek(16);
    assert.ok(await plate.evaluate(n=>n.getBoundingClientRect().left)>edge);
    await by('[data-raw]').check();
    assert.ok(await plate.isHidden());
    await by('[data-raw]').uncheck();await plate.waitFor();
    await seek(32);assert.ok(await plate.isHidden());
    const [png]=await Promise.all([ui.waitForEvent('download'),el('png').tap()]);
    assert.equal(png.suggestedFilename(),'label-1.png');
    const file=await readFile(await png.path());
    assert.equal(file.toString('ascii',1,4),'PNG');
    assert.equal(file[25],6); // RGBA
    await seek(44);await el('reuse').tap();
    assert.equal(await el('from').inputValue(),'44');
    assert.equal(await el('entry').inputValue(),'slide');
    assert.equal(await el('name').inputValue(),'');
    await el('name').fill('Unit <2> & "R&D"');
    await el('look').selectOption('signal');
    await el('corner').selectOption('upper-right');
    await el('from').fill('24');
    await el('apply').tap();
    assert.match(await el('status').innerText(),/overlap/i);
    await el('from').fill('44');await el('apply').tap();
    await el('row').nth(1).waitFor();
    for(const width of [320,375,820,1280]){
      await ui.setViewportSize({width,height:812});await fit();
    }
    await ui.setViewportSize({width:375,height:812});
    await el('edit').last().tap();
    await el('name').fill('New wording');
    await el('apply').tap();
    assert.match(await el('row').last().innerText(),/New wording/);
    await by('[data-undo]').click();
    assert.match(await el('row').last().innerText(),/Unit <2>/);
    await el('remove').first().tap();
    assert.equal(await count(),1);
    await by('[data-undo]').click();assert.equal(await count(),2);
    await by('[data-save]').click();
    await ui.waitForURL(url=>url.href!==path&&url.hash==='#print');
    const id=new URL(ui.url()).pathname.split('/').at(-1),saved=edits.open(film,id);
    assert.equal(saved.parent,original.id);
    assert.equal(saved.edit.plan.labels[1].name,'Unit <2> & "R&D"');
    assert.equal(edits.open(film,original.id).edit.plan.labels,undefined);
    assert.match(await by('[data-print-labels]').innerText(),/2 on-screen/);
    await open.tap();await el('see').last().tap();await plate.waitFor();
    assert.match(await plate.getAttribute('aria-label'),/Unit <2>/);
    await by('[name=format]').selectOption('portrait');
    await plate.waitFor();await fit();
    assert.ok(await plate.evaluate(n=>{
      const r=n.getBoundingClientRect(),b=n.parentElement.getBoundingClientRect();
      return r.left>=b.left-1&&r.right<=b.right+1&&r.bottom<=b.bottom+1&&r.top>=b.top-1;
    }));
    assert.deepEqual(errors,[]);
  });

test('a title started before the first recording can be placed once the picture arrives',
  {skip:!browserPath||!ffmpeg,timeout:55000},async t=>{
    const ctx=await serverFor(t,await sources(t)),{origin,home,main}=ctx;
    const {ui,by,errors}=await openBrowser(t,ctx);
    await ui.goto(origin+home);
    await by('[data-recording-editor]').waitFor();
    // Opening and typing can complete before the asynchronous toggle event.
    await by('[data-labels]').evaluate(panel=>{
      panel.open=true;
      const name=panel.querySelector('[data-label-name]');
      name.value='Bell Hill';name.dispatchEvent(new Event('input'));
    });
    assert.equal(await by('[data-label-from]').inputValue(),'0');
    assert.equal(await by('[data-label-to]').inputValue(),'72');
    assert.ok(await by('[name=main]').isEnabled());
    await by('[name=main]').selectOption(main);
    await by('[data-label-apply]').click();
    await by('[data-label-row]').waitFor();
    assert.ok(await by('[name=main]').isDisabled());
    await by('[data-undo]').click();
    assert.ok(await by('[name=main]').isEnabled());
    assert.deepEqual(errors,[]);
  });

test('the placement sample shows the full rendered presenter inset when judging a label over a game',
  {skip:!browserPath||!ffmpeg,timeout:47000},async t=>{
    const ctx=await serverFor(t,await sources(t));
    const {main,screen,home,edits,film,origin}=ctx;
    const {ui,by,errors}=await openBrowser(t,ctx);
    if(!await ui.evaluate(()=>!!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')))
      return t.skip('No H.264 preview');
    const saved=edits.save(film,pausePlan(main,{screen,ranges:[change('pip',0,48)]}));
    await ui.goto(origin+home+'/'+saved.id);
    await ui.waitForFunction(()=>['main','screen'].every(k=>document.querySelector('[data-media='+k+']').readyState>=2));
    await by('[data-labels] summary').click();
    await by('[data-label-name]').fill('Rescue');
    const c=by('[data-label-sample] canvas');
    await c.waitFor();
    const colors=await c.evaluate(node=>{
      const pixel=(x,y)=>[...node.getContext('2d').getImageData(x,y,1,1).data].slice(0,3);
      // In a 640 × 360 sample the inset starts at (415,228), 213 × 120.
      return [pixel(408,240),pixel(432,245),pixel(618,339),pixel(635,355)];
    });
    assert.deepEqual(colors.map(c=>c.indexOf(Math.max(...c))),[2,0,0,2]);
    await by('[name=format]').selectOption('portrait');
    await ui.waitForFunction(()=>{
      const canvas=document.querySelector('[data-label-sample] canvas');
      return canvas.width===360&&canvas.getContext('2d').getImageData(245,519,1,1).data[0]>215;
    });
    const printer=withLettering(ctx);
    for(const [format,w,h,x,y] of [['landscape',640,360,432,245],['portrait',360,640,245,519]]){
      const label=lowerThird(0,24,{name:'Rescue',detail:'',entry:'still'});
      const edit=edits.save(film,{...saved.edit.plan,labels:[label],format,id:randomUUID(),to:24});
      await printer.render({projectId:film,edits,id:edit.id,stamp:edit.stamp,check(){}});
      const movie=join(ctx.root,edits.open(film,edit.id).output.id);
      const pixels=await ff(['-i',movie,'-vf','scale='+w+':'+h,'-frames:v','1','-an','-pix_fmt','rgb24','-f','rawvideo','-']);
      assert.ok(pixels[(w*y+x)*3]>215,format+' presenter');
    }
    assert.deepEqual(errors,[]);
  });

function comparedRecording({edits,film,pin}, project=film){
  const main=pin('Unused secret',Buffer.from('original'),'video',project);
  const first=edits.save(project,request({id:randomUUID(),main,to:96,title:'Unsent title A'}));
  const second=edits.save(project,{...first.edit.plan,id:randomUUID(),parent:first.id,title:'Unsent title B',
    ranges:[change('cut',10,24),change('mute',36,48)]});
  for(const saved of [first,second]){
    const bytes=Buffer.from('movie'+saved.version);
    edits.pin(project,saved.id,saved.stamp,{id:randomUUID(),filename:'private.mp4',kind:'video',preview:'video/mp4',
      size:bytes.length,sha256:digest(bytes)},{frames:saved.edit.length,fps:24});
  }
  function review(from='36',to='48',choice='B'){
    const id=randomUUID();
    edits.decide(project,second.id,{id,from,to,choice,stamp:second.stamp,previous:first.stamp,
      reason:'Private rehearsal <directives> & rough speech.'});
    return id;
  }
  return {first,second,review};
}

const crewDecision=()=>({id:randomUUID(),title:'Hold for the clue',outcome:'accepted',
  direction:'Leave a breath before revealing the clue.',rationale:'Give the player time to look up.'});

test('a private edit review only teaches the creator’s own direction, once, for this project',t=>{
  const ctx=setup(t),{film,game,store,edits}=ctx,decisions=store.projectDecisions;
  const {review,first,second}=comparedRecording(ctx,game),id=review(),cut=review('10','24','retry');
  assert.deepEqual(decisions.context(game),[]);
  const source=decisions.fromReview(game,id);
  assert.deepEqual([source.a.at,source.b.at],[36,22]);
  assert.deepEqual([source.a.id,source.b.id],[first.id,second.id]);
  assert.equal(source.current,undefined);
  assert.equal(decisions.fromReview(game,cut).b.at,null);
  assert.throws(()=>decisions.fromReview(film,id),{status:404});
  const input={...crewDecision(),review:id,digest:source.digest};
  for(const wrong of [{review:cut},{digest:'changed'},{reply:randomUUID()},{digest:undefined},{outcome:''},{direction:''}])
    assert.throws(()=>decisions.record(game,{...input,...wrong}));
  assert.throws(()=>decisions.record(film,input),{status:404});
  assert.equal(decisions.context(game).length,0);
  assert.equal(decisions.record(game,input),input.id);
  assert.equal(decisions.record(game,input),input.id);
  assert.throws(()=>decisions.record(game,{...input,id:randomUUID()}),{status:409});
  assert.throws(()=>decisions.record(game,{...input,review:undefined,digest:undefined}),{status:409});
  const {id:directionId,title,outcome,direction,rationale}=input;
  const safe={id:directionId,title,outcome,direction,rationale};
  assert.deepEqual(decisions.context(game),[safe]);
  const old=decisions.context(game);
  const next={...crewDecision(),supersedes:input.id,outcome:'rejected'};
  assert.throws(()=>decisions.record(game,{...next,review:cut,digest:decisions.fromReview(game,cut).digest}));
  decisions.record(game,next);
  assert.deepEqual(old,[safe]);
  assert.equal(decisions.fromReview(game,id).current.id,next.id);
  assert.throws(()=>decisions.record(game,{...input,id:randomUUID()}),{status:409});
  assert.equal(decisions.record(game,input),input.id);
  assert.deepEqual(decisions.history(game,1).decisions.map(d=>d.origin.review),[id,id]);
  assert.equal(decisions.context(game)[0].outcome,'rejected');
  assert.deepEqual(decisions.context(film),[]);
  assert.equal(edits.decisions(game,second.id).length,2);
  assert.equal(edits.decisions(game,second.id).find(d=>d.id===id).choice,'B');
  assert.equal(decisions.fromReview(game,id).recent,true);
  for(let n=0;n<8;n++)decisions.record(game,crewDecision());
  assert.equal(decisions.fromReview(game,id).recent,false);
});

test('only a signed-in creator can turn an exact recording comparison into a project decision',async t=>{
  const ctx=await serverFor(t,setup(t)),{base,home,game,send,store,film}=ctx;
  const {review,second}=comparedRecording(ctx),id=review(),other=review('10','24','A');
  const path=base+'/decisions?review='+id,target=home+'/'+second.id+'#review-'+id;
  const source=await (await send(home+'/'+second.id)).text();
  assert.ok(source.includes('href="'+path+'"'));
  assert.ok(source.includes('id="review-'+id+'"'));
  const signedOut=await send(path,null,false);
  assert.equal(signedOut.status,303);
  assert.equal(signedOut.headers.get('location'),'/studio/sign-in');
  assert.equal((await send('/studio/projects/'+game+'/decisions?review='+id)).status,404);
  assert.equal((await send(path+'&review='+other)).status,400);
  assert.equal((await send(path+'&reply='+id)).status,400);
  const page=await (await send(path)).text();
  assert.match(page,/Private rehearsal &lt;directives&gt; &amp; rough speech/u);
  assert.ok(page.includes(target));
  assert.match(page,/source frames 36–47/iu);
  const form=page.split('action="'+path+'"')[1].split('</form>')[0];
  assert.doesNotMatch(form,/Private|Unsent|directives|\.mp4|selected/u);
  const input={...crewDecision(),digest:form.match(/name="digest" value="([a-f0-9]{64})"/u)[1]};
  assert.equal((await send(path,input,false)).status,401);
  assert.equal((await send(path,input,true,'https://example.test')).status,403);
  assert.equal((await send(path,{...input,review:id})).status,400);
  assert.equal((await send(base+'/decisions',{...input,review:id})).status,400);
  assert.equal((await send(base+'/decisions?review='+other,input)).status,409);
  assert.deepEqual(store.projectDecisions.context(film),[]);
  const posted=await send(path,input);
  assert.equal(posted.status,303);
  assert.ok(posted.headers.get('location').endsWith('#decision-'+input.id));
  const history=await (await send(base+'/decisions')).text();
  assert.ok(history.includes('href="'+path+'"'));
  assert.doesNotMatch(history,/directives|Unsent|\.mp4/);
  const linked=await (await send(path)).text();
  assert.ok(linked.includes('?saved='+input.id+'#decision-'+input.id));
  assert.doesNotMatch(linked,/Record decision/);
  assert.equal((await send(path,input)).status,303);
  assert.equal((await send(path,{...input,id:randomUUID()})).status,409);
});

test('the creator hears both source-aligned edits on a phone and the Editor gets only the rule they chose',
 {skip:!browserPath||!ffmpeg},async t=>{
  const ctx=await serverFor(t,await sources(t));
  const {home,base,origin,edits,film,main,store,editor,send,root}=ctx;
  const {ui,by,errors,fit}=await openBrowser(t,ctx,true);
  const {missions}=store;
  missions.saveScope(film,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const first=edits.save(film,request({id:randomUUID(),main,to:96,title:'Hidden picture'}));
  const second=edits.save(film,{...first.edit.plan,id:randomUUID(),parent:first.id,
    ranges:[change('cut',10,24),change('mute',36,48)]});
  for(const edit of [first,second])await editor.render({edits,projectId:film,id:edit.id,stamp:edit.stamp,check(){}});
  const privateReview='The wrong take was in the rehearsal.';
  const view=origin+home+'/'+second.id;
  await ui.goto(view+'#preference');
  const mark=by('[data-cue-here]'),entry=by('#preference [name=cue]');
  assert.ok(await mark.isVisible());
  await entry.fill('48');
  await by('#preference [name=window]').selectOption('36-48');
  assert.equal(await entry.evaluate(n=>n.checkValidity()),false);
  await entry.fill('');
  assert.equal(await entry.evaluate(n=>n.checkValidity()),true);
  if(await ui.evaluate(()=>document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')!=='')){
    const seek=async (i,time)=>by('.ed-players video').nth(i).evaluate((v,s)=>new Promise(resolve=>{
      v.addEventListener('seeked',()=>resolve(),{once:true});v.currentTime=s;
    }),time);
    await seek(0,.5);
    await mark.tap();
    assert.equal(await entry.inputValue(),'12');
    assert.equal(await by('#preference [name=window]').inputValue(),'10-24');
    await seek(1,1);
    await mark.tap();
    assert.equal(await entry.inputValue(),'38');
    assert.equal(await by('#preference [name=window]').inputValue(),'36-48');
    await seek(1,2);
    await mark.tap();
    assert.match(await by('[data-note]').innerText(),/unchanged/);
    assert.equal(await entry.inputValue(),'38');
    await entry.fill('');
  }
  await by('#preference [name=choice]').selectOption('B');
  await by('#preference [name=reason]').fill(privateReview);
  await by('#preference button').tap();
  await by('[data-teach]').waitFor();
  const [review]=edits.decisions(film,second.id);
  assert.deepEqual(store.projectDecisions.context(film),[]);
  await by('[data-teach]').tap();
  const decision=origin+base+'/decisions?review='+review.id;
  await ui.waitForURL(decision);
  const desk='[data-edit-decision] ';
  assert.equal(await by(desk+'[name=outcome]').inputValue(),'');
  for(const key of ['title','direction','rationale'])assert.equal(await by(desk+'[name='+key+']').inputValue(),'');
  await by('[data-compare-edits] summary').tap();
  await by(desk+'video').first().waitFor();
  if(await ui.evaluate(()=>document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')!=='')){
    await ui.waitForFunction(()=>[...document.querySelectorAll('[data-edit-decision] video')].every((v,i)=>
      v.readyState>=1&&!v.seeking&&Math.abs(v.currentTime*24-[36,22][i])<.01));
    for(const i of [0,1,0]){
      await by(desk+'details button').nth(i).tap();
      await ui.waitForFunction(n=>[...document.querySelectorAll('[data-edit-decision] video')].every((v,i)=>
        i===n?!v.paused:v.paused),i);
    }
    await by('[data-compare-edits] summary').tap();
    await ui.waitForFunction(()=>[...document.querySelectorAll('[data-edit-decision] video')].every(v=>v.paused));
  }
  for(const width of [320,1280,375]){
    await ui.setViewportSize({width,height:812});
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await by('.back').first().tap();
  await ui.waitForURL(view+'#review-'+review.id);
  await fit();
  assert.deepEqual(store.projectDecisions.context(film),[]);
  await by('[data-teach]').tap();
  await ui.waitForURL(decision);
  const rule=crewDecision();
  rule.id=await by(desk+'[name=id]').inputValue();
  await by(desk+'[name=outcome]').selectOption(rule.outcome);
  for(const key of ['title','direction','rationale'])await by(desk+'[name='+key+']').fill(rule[key]);
  await by(desk+'form button').tap();
  await ui.waitForURL(origin+base+'/decisions#decision-'+rule.id);
  assert.equal(missions.list(film,4).length,0);
  await by('a[href*="?review="]').tap();
  await ui.waitForURL(decision);
  assert.equal(await by(desk+'form').count(),0);
  assert.equal(await by(desk+'a[href$="/team/editor"]').count(),1);
  assert.ok((await by(desk+'section').last().innerText()).includes(rule.direction));
  const ask=await send(base+'/team/editor',{id:randomUUID(),message:'How can I test the clue timing?'});
  assert.equal(ask.status,303);
  const [job]=missions.list(film,4);
  const input=()=>JSON.parse(missions.details(film,job.id).tasks[0].input);
  assert.deepEqual(input().projectDecisions,[rule]);
  for(const secret of [privateReview,'Hidden picture',review.id,first.id,second.id,main])
    assert.ok(!JSON.stringify(input()).includes(secret));
  store.projectDecisions.record(film,{...crewDecision(),outcome:'rejected',supersedes:rule.id});
  assert.deepEqual(input().projectDecisions,[rule]);
  await ui.reload();
  assert.match(await by(desk+'section').last().innerText(),/Rejected/u);
  assert.deepEqual(errors,[]);
});

test('schema 157 keeps one-off feedback private and a changed review cannot silently replace its decision source',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-edit-decision-')),path=join(dir,'studio.sqlite');
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  let store=openStudio(path);
  const prior=crewDecision(),next=crewDecision();
  let project,id,original;
  try{
    const ctx=testProjects(store);
    project=ctx.film;
    id=comparedRecording(ctx).review();
    store.projectDecisions.record(project,prior);
  }finally{store.close()}
  const old=new DatabaseSync(path);
  try{old.exec('DROP TABLE project_decision_review; DROP TABLE recording_review_cue; PRAGMA user_version = 157;')}finally{old.close()}
  store=openStudio(path);
  try{
    assert.deepEqual(store.projectDecisions.context(project),[prior]);
    const review=store.projectDecisions.fromReview(project,id);
    assert.equal(review.current,undefined);
    original=review.digest;
    store.projectDecisions.record(project,{...next,digest:original,review:id});
  }finally{store.close()}
  store=openStudio(path);
  try{
    assert.deepEqual(store.projectDecisions.context(project),[next,prior]);
    assert.equal(store.projectDecisions.history(project,1).decisions[0].origin.review,id);
    assert.equal(store.projectDecisions.fromReview(project,id).digest,original);
  }finally{store.close()}
  const changed=new DatabaseSync(path);
  try{
    assert.deepEqual(changed.prepare('PRAGMA foreign_key_check').all(),[]);
    changed.prepare('UPDATE recording_choice SET reason=? WHERE id=?').run('Changed after backup',id);
  }finally{changed.close()}
  store=openStudio(path);
  try{
    assert.throws(()=>store.projectDecisions.fromReview(project,id),{status:409});
    assert.equal(store.projectDecisions.history(project,1).decisions[0].origin.unavailable,true);
    assert.deepEqual(store.projectDecisions.context(project),[next,prior]);
  }finally{store.close()}
});

test('comparison cues keep exact zero-based frames inside one changed range',async t=>{
  const ctx=await serverFor(t,setup(t)),{home,film,edits,send}=ctx;
  const {first,second}=comparedRecording(ctx);
  const path=home+'/'+second.id;
  const fields={id:randomUUID(),stamp:second.stamp,previous:first.stamp,choice:'A',
    from:'36',to:'48',cue:'47',reason:'Hold the moment.'};
  for(const cue of ['35','48','046','-1','37.5','9e0','-0','+4','38&cue=39']){
    assert.throws(()=>edits.decide(film,second.id,{...fields,cue}));
    assert.ok([400,409].includes((await send(path+'?cue='+cue)).status));
  }
  const target=await send(path+'?cue=47');
  assert.equal(target.status,200);
  assert.match(await target.text(),/value="36-48" selected/);
  edits.decide(film,second.id,fields);
  edits.decide(film,second.id,fields);
  assert.throws(()=>edits.decide(film,second.id,{...fields,cue:'44'}),{status:409});
  const review=edits.review(film,fields.id);
  assert.deepEqual([review.a.at,review.b.at],[47,33]);
  const zero=edits.save(film,{...first.edit.plan,id:randomUUID(),copyOf:first.id,from:1});
  const file=Buffer.from('skip the opening');
  edits.pin(film,zero.id,zero.stamp,{id:randomUUID(),filename:'short.mp4',kind:'video',preview:'video/mp4',
    size:file.length,sha256:digest(file)},{frames:zero.edit.length,fps:24});
  const id=randomUUID();
  edits.decide(film,zero.id,{...fields,id,from:'0',to:'1',cue:'0',stamp:zero.stamp});
  assert.equal(edits.review(film,id).cue,0);
  assert.equal(edits.review(film,id).b.at,null);
});

test('the review shows the frame question only while the accepted interval can reach the crew',async t=>{
  const ctx=await serverFor(t,setup(t)),{base,send,store,film}=ctx;
  const id=comparedRecording(ctx).review(),path=base+'/decisions?review='+id;
  const ask='Give me the approved frame count and one quick check.';
  const read=async()=>(await send(path)).text();
  const form=await read();
  assert.ok(!form.includes(ask));
  const rule={...crewDecision(),direction:'Wait three frames after the lights dim.'};
  const input={...rule,digest:form.match(/name="digest" value="([a-f0-9]{64})"/u)[1]};
  assert.equal((await send(path,input)).status,303);
  assert.ok((await read()).includes(ask));
  const revise=(prev,outcome)=>{
    const next={...rule,id:randomUUID(),supersedes:prev.id,outcome};
    store.projectDecisions.record(film,next);
    return next;
  };
  const dropped=revise(rule,'rejected');
  assert.ok(!(await read()).includes(ask));
  revise(dropped,'accepted');
  assert.ok((await read()).includes(ask));
  for(let i=0;i<8;i++)store.projectDecisions.record(film,crewDecision());
  assert.ok(!(await read()).includes(ask));
  assert.equal(store.missions.list(film,10).length,0);
});

import {openZip,previewSettings} from './fixtures/bloodshot.mjs';
import {extract} from './fixtures/scene-studio.mjs';
import {recordingProject} from '../src/edits/bloodshot.mjs';
import {createBloodshotPreview} from '../src/bloodshot/preview.mjs';

test('a recording keeps its full edit clock, silent camera and lower right inset at every project rate',()=>{
  for(const fps of [24,25,30,48,50,60]){
    const main=randomUUID(),screen=randomUUID();
    const edit=compileEdit(request({main,screen,fps,format:'portrait',from:12,to:75,micGain:0,
      ranges:[change('cut',21,30),change('pip',30,42)]}));
    const file=id=>({id,preview:'video/mp4'});
    const saved={edit,sources:{main:file(main),screen:file(screen)},version:2,output:{pinned:true},
      receipt:{width:720,height:1280,tracks:{main:{seconds:4,audio:true},screen:{seconds:4,audio:false}}}};
    const result=recordingProject(saved,'separate',false);
    const p=JSON.parse(result.documents['cut.json']);
    assert.deepEqual([p.rate,p.size],[String(fps),[720,1280]]);
    assert.ok(p.clips.every(c=>c.audio===false));
    assert.deepEqual(p.clips.filter(c=>!c.track).map(c=>[c.at,c.in,c.duration]),[[0,12,9],[9,30,12],[21,42,33]]);
    assert.deepEqual(p.clips.at(-1).rect,[456,830,240,426]);
    assert.equal(result.files.length,2);
    assert.throws(()=>recordingProject(saved,'separate',true),/spoken/);
    saved.receipt.tracks.screen.seconds=.1;
    assert.throws(()=>recordingProject(saved,'separate',false),/picture frame/);
  }
});

test('a private Bloodshot recording keeps a camera switch, detached speech, muted gap and separate background',
  {skip:!ffmpeg,timeout:60000},async t=>{
    const ctx=await serverFor(t,await sources(t));
    const {edits,main,screen,mic,bed,send,film,home,other,root}=ctx;
    const {id,stamp}=edits.save(film,request({id:randomUUID(),main,screen,mic,bed,to:90,micGain:80,bedGain:50,
      words:readTimedText(passage,24),screenOffset:-12,micOffset:4,bedOffset:-3,
      ranges:[change('cut',24,48,'Try a better line'),change('pip',48,72),change('mute',72,84)]}));
    const path=home+'/'+id,route=path+'/bloodshot';
    const form={stamp,sound:'separate'};
    assert.equal((await send(route,form,false)).status,401);
    assert.equal((await send(other+'/'+id+'/bloodshot',form)).status,404);
    assert.equal((await send(route,form)).status,409);
    assert.equal((await send(path+'/render',{stamp,review:'yes'})).status,303);
    assert.equal((await send(route,{...form,stamp:'old'})).status,409);
    assert.equal((await send(route,{...form,sound:'other'})).status,400);
    const track=route+'?lettering=1';
    assert.equal((await send(track,{stamp:'old'})).status,409);
    assert.equal((await send(track,{stamp},false)).status,401);
    const result=await send(track,{stamp});
    assert.match(result.headers.get('cache-control'),/no-store/u);
    assert.deepEqual(await result.json(),{frames:true,cues:[{start:0,end:24,text:'I can'}]});
    const {project,files}=await openZip(await send(route,{...form,captions:'include'}));
    assert.deepEqual(project.clips.map(c=>[c.track,c.at,c.in,c.duration]),[
      [0,0,0,24],[0,24,36,24],[0,48,72,18],[1,24,48,24],
      [2,0,4,24],[2,24,52,24],[2,60,88,6],[3,3,0,21]
    ]);
    assert.ok(project.clips.slice(0,4).every(c=>c.audio===false));
    assert.ok(project.clips.slice(4).every(c=>c.video===false));
    assert.equal(project.clips.at(-1).gain_db,-6.021);
    const mixPack='export';
    const balanced=await openZip(await send(route,{...form,mixPack,balance:'voice=3,bed=-4'}));
    assert.equal(balanced.project.clips.at(-1).gain_db,-10.021);
    assert.ok(balanced.project.clips.filter(c=>c.track===2).every(c=>c.gain_db===1.062));
    assert.deepEqual(balanced.project.clips.slice(0,4),project.clips.slice(0,4));
    assert.equal((await send(route,{...form,mixPack,sound:'mix',balance:'voice=3'})).status,400);
    assert.deepEqual(project.clips[3].rect,[830,456,426,240]);
    assert.equal(project.clips[0].src,project.clips[3].src);
    assert.equal(Object.keys(project.media).length,4);
    assert.match(files['captions.srt'].toString(),/I can/);
    assert.doesNotMatch(files['captions.vtt'].toString(),/not|fly|Try/);
    const guide=files['Read me.md'].toString();
    assert.doesNotMatch(guide,/studio_|Try a better line|private-source/);
    assert.match(guide,/presenter/);
    for(const key of [main,screen,mic,bed,id,stamp])assert.ok(!JSON.stringify(project).includes(key));
    const original=await openZip(await send(route,{stamp,sound:'mix'}));
    assert.equal(original.files['captions.srt'],undefined);
    assert.equal(Object.keys(original.project.media).length,3);
    assert.deepEqual(original.project.clips.filter(c=>c.video===false).map(c=>[c.track,c.duration]),[[2,66]]);
    if(browserPath){
      const {ui,by,fit,errors}=await openBrowser(t,ctx,true);
      await ui.goto(ctx.origin+path+'#print');
      await by('[data-ed-bloodshot] > summary').tap();
      await fit();
      await by('[data-study-picker] > summary').tap();
      await by('[data-study-link][href]').waitFor();
      await by('[data-study-options]').selectOption('audio-mixer');
      assert.match(await by('[data-study-link]').getAttribute('href'),/\/team\/audio-mixer#bloodshot-r-24-0-66$/);
      await fit();
      await by('[data-ed-bloodshot] [name=captions]').check();
      const [download]=await Promise.all([ui.waitForEvent('download'),by('[data-ed-bloodshot] form button').tap()]);
      assert.match(download.suggestedFilename(),/recording-v1-bloodshot\.zip/);
      assert.equal(await download.failure(),null);
      assert.deepEqual(errors,[]);
    }
    const bin=process.env.GAMEBRAIN_TEST_BLOODSHOT;
    if(bin){
      const {root:cwd}=await extract(t,files);
      const cli=async(...args)=>JSON.parse((await run(bin,['project',...args],{cwd,timeout:30000})).stdout);
      assert.equal((await cli('validate','cut.json')).frames,66);
      const peek=await cli('inspect','cut.json','--at','f35');
      assert.deepEqual(peek.active.map(c=>c.track).sort(),[0,1,2]);
      assert.equal((await cli('render','cut.json','-o','out.mp4')).frames,66);
      const movie=join(cwd,'out.mp4');
      const pixels=await ff(['-ss','1.2','-i',movie,'-frames:v','1','-vf','scale=320:180','-pix_fmt','rgb24','-f','rawvideo','-']);
      assert.ok(pixels[(90*320+110)*3+2]>180,'screen behind the presenter');
      assert.ok(pixels[(145*320+255)*3]>180,'presenter inside lower right');
      const audio=await ff(['-i',movie,'-vn','-ac','2','-ar','48000','-f','s16le','pipe:1']);
      assert.ok(tone(audio,0,880)>1200&&tone(audio,0,440)<90&&tone(audio,0,250)>500);
      assert.ok(tone(audio,1,880,2.12)<90,'speech remains muted');
    }
    assert.equal(edits.open(film,id).cut_id,null);
    await writeFile(join(root,bed),'replaced');
    assert.equal((await send(route,form)).status,409);
  });

test('a left-only speech edit exports the rendered mix and never reopens both inputs for playback',
  {skip:!ffmpeg},async t=>{
    const {edits,main,split,room,send,film,home,root}=await splitInputs(t);
    const {id,stamp}=edits.save(film,request({id:randomUUID(),main,to:72,mic:split,micChannel:'left',bed:room}));
    const path=home+'/'+id,route=path+'/bloodshot';
    assert.equal((await send(path+'/render',{stamp,review:'yes'})).status,303);
    assert.equal((await send(route,{stamp,sound:'separate'})).status,400);
    const {files,project}=await openZip(await send(route,{stamp,sound:'mix'}));
    const audio=project.clips.find(c=>c.video===false);
    assert.deepEqual(files[project.media[audio.src]],await readFile(join(root,edits.open(film,id).output.id)));
    assert.equal(Object.keys(project.media).length,2);
    assert.ok(project.clips.find(c=>c.track===0).audio===false);
  });

test('native recording preview uses the saved screen change and current sound choice on a phone',
  {skip:!previewSettings.executable||!ffmpeg||!browserPath,timeout:50000},async t=>{
    const input=await sources(t);
    const bloodshotPreview=createBloodshotPreview({...input,...previewSettings});
    const ctx=await serverFor(t,{...input,bloodshotPreview});
    const {main,screen,film,edits,send,home,scratchRoot}=ctx;
    const {id,stamp}=edits.save(film,request({id:randomUUID(),main,screen,to:90,ranges:[change('pip',12,36)]}));
    const path=home+'/'+id;
    assert.equal((await send(path+'/render',{stamp,review:'yes'})).status,303);
    const {ui,by,fit,errors}=await openBrowser(t,ctx,true);
    ui.setDefaultTimeout(12000);
    await ui.goto(ctx.origin+path+'#print');
    await by('[data-ed-bloodshot] > summary').tap();
    await by('[data-study-picker] > summary').tap();
    await by('[data-bq-render]').tap();
    await ui.waitForFunction(()=>!document.querySelector('[data-bq-render]').disabled);
    assert.equal(await by('[data-bq-status]').innerText(),'');
    assert.match(await by('[data-bq-title]').innerText(),/Around f0/);
    assert.ok(await by('[data-bq-play]').isVisible());
    await by('[data-dt] > summary').tap();
    await by('[data-dt-track]').tap();
    await by('[data-dt-title]').waitFor();
    await by('[data-dt-x]').press('ArrowRight');
    await by('[data-dt-keep]').tap();
    await ui.waitForFunction(()=>!document.querySelector('[data-dt-keep]').hasAttribute('aria-busy'));
    assert.match(await by('[data-dt-notice]').textContent(),/Saved in Studio/);
    const link=await by('[data-dt-link]').getAttribute('href');
    const clip=await (await send(link+'/edit')).json();
    assert.equal(clip.frames,12);
    assert.equal(clip.path[0][2],'pin');
    assert.equal(ctx.store.library.playable.list(film)[0].origin.id,id);
    await by('[data-watch] > summary').tap();
    await by('[data-ed-bloodshot] [name=sound]').selectOption('mix');
    assert.ok(await by('[data-bq-review]').isHidden());
    await by('[data-watch-first]').fill('16');
    await by('[data-watch-cues]').check();
    await by('[data-watch-render]').tap();
    await ui.waitForFunction(()=>!document.querySelector('[data-watch-render]').disabled);
    assert.match(await by('[data-watch-status]').innerText(),/Preview ready/);
    await ui.waitForFunction(()=>document.querySelector('[data-watch-video]').readyState>=2);
    await fit();
    await by('[data-watch-map]').waitFor();
    const mix=by('[data-watch-mixer]');
    await mix.locator('summary').tap();
    assert.equal(await mix.locator('input').count(),1);
    await mix.locator('input').press('ArrowLeft');
    await by('[data-watch-try-levels]').tap();
    await by('[data-watch-ab]').waitFor();
    assert.match(await by('[data-watch-readout]').innerText(),/Recording mix -1 dB/u);
    await by('[data-watch-original]').tap();
    await ui.waitForFunction(()=>document.querySelector('[data-watch-video]').readyState>=2);
    await fit();
    await by('[data-watch-later]').tap();
    await by('[data-watch-move]').tap();
    assert.equal(await by('.ed-players figure:last-child video').evaluate(v=>Math.floor(v.currentTime*24)),17);
    await by('[data-watch-action]').tap();
    await by('[data-watch-create]').tap();
    const choice=by('[data-watch-workshop]');
    await choice.locator('[data-dt-keep]').tap();
    await choice.locator('[data-dt-saved]').waitFor();
    const cueId=(await choice.locator('[data-dt-link]').getAttribute('href')).split('/').at(-1);
    const {track,row}=ctx.store.library.playable.source(film,cueId);
    assert.deepEqual([track.first,track.mark,row.origin.kind,row.origin.sound],[16,17,'recording','mix']);
    await by('[data-ed-bloodshot] [name=sound]').selectOption('separate');
    assert.ok(await by('[data-watch-previous]').isVisible());
    assert.equal((await choice.locator('[data-dt-link]').getAttribute('href')).split('/').at(-1),cueId);
    assert.ok(await by('[data-watch-video]').isHidden());
    assert.deepEqual(errors,[]);
    assert.deepEqual(await readdir(scratchRoot),[]);
  });
