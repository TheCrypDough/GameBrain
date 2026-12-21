import assert from 'node:assert/strict';
import test from 'node:test';
import {reviewClock, frameAt, frameTime, readExchange, sendExchange, cleanPass} from '../src/frame-notes/notes.mjs';

const hash='d'.repeat(64);
const movie={name:'clip.mp4',digest:hash,clock:{fps:24,frames:156,width:1280,height:720,duration:6.5}};
const note={id:'note-1',frame:127,category:'audio',text:'Delay the door until the step.',resolved:false,
  marks:[{kind:'circle',points:[{x:.1,y:.5},{x:.3,y:.8}]}]};

test('video review is zero-based and shares a usable timestamp even at a fractional frame rate',()=>{
  for(const fps of [24,25,30,48,50,60,24000/1001,30000/1001,60000/1001]){
    const clock=reviewClock({fps,width:720,height:1280,duration:156/fps});
    assert.equal(clock.frames,156);
    for(const frame of [0,1,17,58,127,155]){
      const seconds=frameTime(clock,frame);
      assert.equal(Math.floor(seconds*fps),frame);
      assert.equal(frameAt(clock,seconds),frame);
    }
    assert.equal(frameAt(clock,clock.duration),155);
  }
  for(const patch of [{fps:'24'},{fps:0},{duration:Infinity},{duration:0},{width:0},{height:-1},{frames:155}])
    assert.throws(()=>reviewClock({...movie.clock,...patch}));
});

test('a Vibe note carries a mark on the selected frame and leaves the Library identity and reference media out',()=>{
  const item=sendExchange({...movie,name:'private.mp4',project:'private'},[note]);
  assert.equal(item.format,'vibe-note');
  assert.equal(item.version,1);
  assert.equal(item.media.kind,'video');
  assert.equal(item.media.durationSec,6.5);
  assert.doesNotMatch(JSON.stringify(item),/private|frameImage|author/);
  assert.equal(Math.floor(item.notes[0].atSec*24),127);
  const read=readExchange(item,movie,[]);
  assert.deepEqual(read.pending,[note]);
  assert.deepEqual(read.warnings,[]);
  assert.deepEqual(readExchange(item,movie,[note]).pending,[]);
  const conflict=readExchange(item,movie,[{...note,text:'Keep the step.'}]);
  assert.equal(conflict.conflicts,1);
  assert.equal(conflict.pending.length,0);
  assert.throws(()=>readExchange(item,{...movie,digest:'c'.repeat(64)},[]),/another/i);
});

test('Vibe import isolates a comparison, honours a marked time, and treats external fields as untrusted data',()=>{
  const file={format:'vibe-note',version:1,media:{kind:'video',name:'foreign.mov',durationSec:8,fps:30,width:720,height:1280},
    compare:{kind:'video',name:'other.mp4'},goal:'private target',
    notes:[{id:'n',timestampSec:1,endTimestampSec:2,markedAtSec:1.5,text:'Exact frame',category:'missing',
      quote:'private words',author:'private person',frameImage:'private/file',rule:{note:'private instruction'},
      marks:[{tool:'pin',points:[{x:-.25,y:2}]},{kind:'circle',points:[{x:0,y:0}]}]},
      {...note,id:'other',atSec:1,sourceCut:'other.mp4'},{...note,id:'late',atSec:6.5},
      {...note,id:'no-time'},{...note,id:'resolved',atSec:4,resolved:true}]};
  const result=readExchange(file,movie,[]);
  assert.equal(result.pending.length,2);
  assert.equal(result.skipped,3);
  assert.ok(result.warnings.length);
  assert.doesNotMatch(JSON.stringify(result),/private/);
  assert.deepEqual(result.pending[0],{id:'n',frame:36,start:1,end:2,category:'other',text:'Exact frame',
    resolved:false,marks:[{kind:'point',points:[{x:0,y:1}]}]});
  const round=sendExchange(movie,result.pending).notes[0];
  assert.equal(round.atSec,1);
  assert.equal(round.endSec,2);
  assert.equal(Math.floor(round.markedAtSec*24),36);
  assert.equal(result.pending[1].resolved,true);
  for(const patch of [{version:2},{format:'gamebrain.review/1'},{media:{kind:'image'}},{notes:null}])
    assert.throws(()=>readExchange({...file,...patch},movie,[]));
});

test('private saves reject invalid drawings, duplicates and fractional or out-of-bounds frames',()=>{
  for(const patch of [{frame:-1},{frame:1.5},{frame:156},{start:6,end:6.4},{resolved:'no'},
    {marks:[{kind:'arrow',points:[{x:.1,y:.1}]}]},{category:'wrong'},{text:' '},{text:'x'.repeat(1001)},
    {marks:[{kind:'point',points:[{x:2,y:1}]}]},{marks:[{kind:'freehand',points:Array(2050).fill({x:0,y:0})}]}])
    assert.throws(()=>cleanPass(movie.clock,[{...note,...patch}]));
  assert.throws(()=>cleanPass(movie.clock,[note,note]));
  assert.throws(()=>cleanPass(movie.clock,[]));
  assert.deepEqual(cleanPass(movie.clock,[note,{...note,id:'n2',frame:0}]).map(n=>n.frame),[0,127]);
});

import {createHash,randomUUID} from 'node:crypto';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const project=(store,media)=>store.createProject({media,title:'First shoot',description:'Identify a cut.',creator:'Studio'});
const video=(bytes=Buffer.from('test bytes'))=>({id:randomUUID(),filename:'private-desk.mp4',
  kind:'video',preview:'video/mp4',size:bytes.length,sha256:sha(bytes)});
function pinned(store,p,file=video()){
  const {assetId}=store.library.save(null,{title:'Private cut',label:'Take 1',rights:'Local rehearsal',credit:'Stage crew',source:'https://example.org/credit'},file);
  store.library.pin(p,assetId,file.id);
  return {...file,assetId};
}
const payload=(file,notes=[note],parent=null)=>({digest:file.sha256,clock:movie.clock,notes,parent});

test('a saved pass stays on the exact project and movie, including when the same bytes are repinned',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const p=project(s,'game'),q=project(s,'film'),file=pinned(s,p),copy=pinned(s,p);
  s.library.pin(q,file.assetId,file.id);
  const book=s.frameNotes;
  const save=fields=>book.save(p,file.id,{...payload(file),...fields});
  const a=save({});
  assert.equal(save({}).id,a.id);
  assert.equal(a.version,1);
  assert.deepEqual(book.open(p,file.id).pass.notes,[note]);
  assert.equal(book.open(q,file.id).pass,null);
  assert.throws(()=>book.open(q,file.id,a.id));
  assert.throws(()=>book.open(p,copy.id,a.id));
  for(const change of [{digest:hash},{notes:[]},{parent:randomUUID()},{notes:[{...note,frame:156}]}])
    assert.throws(()=>save(change));
  const done=[{...note,resolved:true}];
  const b=save({parent:a.id,notes:done});
  assert.equal(b.version,2);
  assert.equal(save({parent:a.id,notes:done}).id,b.id);
  assert.equal(save({parent:b.id,notes:done}).id,b.id);
  assert.throws(()=>save({parent:a.id,notes:[{...note,text:'A stale change'}]}),/newer/i);
  assert.throws(()=>save({parent:b.id,clock:{...movie.clock,frames:195,fps:30}}),/clock/i);
  assert.equal(book.open(p,file.id,a.id).pass.notes[0].resolved,false);
  assert.deepEqual(book.open(p,file.id).pass.notes,done);
  const subject='notes.'+a.id,review=studioWorkReview(s,p,subject);
  assert.equal(review.version,1);
  assert.match(review.question,/127/);
  assert.match(review.question,/Sound/);
  assert.match(review.link,new RegExp(file.id+'/'+a.id));
  assert.doesNotMatch(review.question,/private|door|desk|note-1|[a-f0-9]{64}/i);
  assert.throws(()=>studioWorkReview(s,q,subject));
  const post={id:randomUUID(),brief:'Listen to the timing.'};
  assert.equal(s.postBrief(p,post,undefined,undefined,{studioWork:subject}),post.id);
  assert.throws(()=>s.postBrief(p,post,undefined,undefined,{studioWork:'notes.'+b.id}));
  s.library.unpin(p,file.id);
  assert.throws(()=>book.open(p,file.id,a.id),/pin/i);
  assert.throws(()=>save({parent:b.id,notes:[note]}),/pin/i);
  s.library.pin(p,file.assetId,file.id);
  assert.equal(book.open(p,file.id).pass.id,b.id);
});

test('a printed edit locks its review clock and maps screen time through a removed section',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const p=project(s,'film'),main=pinned(s,p),out=video(Buffer.from('edited movie'));
  const edit=s.library.edits.save(p,{id:randomUUID(),title:'Draft one',main:main.id,fps:24,from:0,to:180,
    format:'landscape',ranges:[{kind:'cut',from:48,to:72,why:'A private reason'}]});
  s.library.edits.pin(p,edit.id,edit.stamp,out,movie.clock);
  const book=s.frameNotes;
  const view=book.open(p,out.id);
  assert.deepEqual(view.clock,movie.clock);
  assert.throws(()=>book.save(p,out.id,{...payload(out),clock:{...movie.clock,frames:195,fps:30}}),/clock/i);
  const pass=book.save(p,out.id,payload(out));
  const draft=studioWorkReview(s,p,'notes.'+pass.id);
  assert.match(draft.question,/127.*151/);
  for(const ask of Object.values(draft.parts.asks)){
    assert.match(ask,/Replay cue button at review frame 127/);
    assert.doesNotMatch(ask,/151/);
  }
  assert.doesNotMatch(draft.question,/draft one|private|door|desk/i);
});

import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm,writeFile,readFile,readdir} from 'node:fs/promises';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';

async function host(t,bytes,media='film',source=video(bytes)){
  const dir=await mkdtemp(join(tmpdir(),'gb-frame-notes-'));
  const store=openStudio(':memory:'),accessKey=randomUUID();
  const p=project(store,media),q=project(store,media==='film'?'game':'film');
  const file=pinned(store,p,source),libraryFiles=createLibraryFiles({storageDirectory:dir});
  await writeFile(join(dir,file.id),bytes);
  const sheetWorker=createSheetWorker({libraryFiles,scratchRoot:join(dir,'scratch'),encode:stillTarget});
  const server=createStudioServer({store,accessKey,libraryFiles,sheetWorker,runner:{validateTask(){}},missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();server.close();store.close();await rm(dir,{recursive:true,force:true})});
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+p,path=base+'/content/frame-notes/'+file.id;
  let cookie='';
  const send=(route,fields,auth=true,from=origin)=>fetch(origin+route,{redirect:'manual',headers:{
    cookie:auth?cookie:'',origin:from,accept:'application/json'},...(fields&&{method:'POST',body:new URLSearchParams(fields)})});
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  return {store,p,q,file,dir,base,path,origin,send,cookie};
}
test('the review page and writes need a session, matching project pin and unchanged bytes',async t=>{
  const {store,p,q,file,dir,path,send}=await host(t,Buffer.from('view this'));
  const fields={data:JSON.stringify(payload(file))};
  assert.equal((await send(path)).status,200);
  assert.notEqual((await send(path,null,false)).status,200);
  assert.notEqual((await send(path,fields,false)).status,201);
  assert.notEqual((await send(path,fields,true,'https://wrong.example')).status,201);
  assert.equal((await send(path.replace(p,q),fields)).status,404);
  assert.equal((await send(path,{data:'{}'})).status,409);
  assert.equal((await send(path,{data:'{'})).status,400);
  assert.equal(store.frameNotes.open(p,file.id).pass,null);
  const res=await send(path,fields);
  assert.equal(res.status,201);
  const {id}=await res.json();
  assert.equal(id,store.frameNotes.open(p,file.id).pass.id);
  const exact=await send(path+'/'+id);
  assert.equal(exact.status,200);
  assert.match(await exact.text(),/Delay the door/);
  const draft=await send('/studio/projects/'+p+'/canvas?studioWork=notes.'+id);
  assert.equal(draft.status,200);
  const page=await draft.text();
  assert.match(page,/Open the marked frame/);
  assert.doesNotMatch(page,/Delay the door|private-desk/);
  await writeFile(join(dir,file.id),'other cut');
  assert.equal((await send(path,fields)).status,409);
  assert.equal((await send(path+'/'+id)).status,409);
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const target=browser&&process.env.GAMEBRAIN_TEST_FFMPEG==='1';
async function recording(t,portrait=false){
  const resolution=portrait?'180x320':'384x216';
  const {stdout}=await promisify(execFile)('ffmpeg',['-nostdin','-loglevel','error','-f','lavfi','-i',
    'testsrc2=s='+resolution+':r=24:d=6.5','-f','lavfi','-i','sine=f=440:r=48000:d=6.5',
    '-c:v','libx264','-threads','1','-preset','ultrafast','-pix_fmt','yuv420p','-bf','0','-c:a','aac',
    '-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],{encoding:'buffer',windowsHide:true,maxBuffer:3*1024*1024});
  return host(t,stdout,portrait?'game':'film');
}
async function viewer(t,ctx){
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=ctx.cookie.split('=');
  await ui.context().addCookies([{name,value,url:ctx.origin}]);
  const errors=[];
  ui.on('request',r=>{if(!r.url().startsWith(ctx.origin)&&!r.url().startsWith('blob:'))errors.push(r.url());});
  ui.on('pageerror',err=>errors.push(err.message));
  ui.setDefaultTimeout(8000);
  const el=name=>ui.locator('[data-'+name+']');
  await ui.goto(ctx.origin+ctx.path);
  const settled=async()=>{
    await ui.waitForFunction(()=>!document.querySelector('[data-listen]')?.disabled);
    assert.deepEqual(errors,[]);
  };
  return {ui,el,errors,settled,save:async button=>{
    const prior=ui.url();
    await Promise.all([ui.waitForURL(url=>url.href!==prior),el(button).click()]);
    await settled();
  }};
}
test('a creator can mark a frame, replay the cue, exchange notes and reopen the same correction from Canvas',
  {skip:!target,timeout:65000},async t=>{
    const ctx=await recording(t);
    const {ui,el,errors,settled,save}=await viewer(t,ctx);
    await settled();
    for(const width of [320,375,768,1240,375]){
      await ui.setViewportSize({width,height:812});
      assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'fit '+width);
      const v=await ui.locator('[data-frame-notes] video').boundingBox(),d=await el('draw').boundingBox();
      assert.ok(Math.abs(d.width/v.width-1)<.01&&Math.abs(d.height/v.height-1)<.01);
    }
    await el('save').click();
    assert.equal(await ui.locator('#fn-text').getAttribute('aria-invalid'),'true');
    await el('seek').evaluate(slider=>{slider.value=127;slider.dispatchEvent(new Event('input'));});
    await settled();
    await el('draw').focus();
    await ui.keyboard.press('Enter');await ui.keyboard.press('Shift+ArrowRight');await ui.keyboard.press('Shift+ArrowDown');
    await ui.keyboard.press('Enter');
    assert.equal(await el('count').textContent(),'1 mark');
    assert.equal(await el('seek').isDisabled(),true);
    await ui.locator('#fn-text').fill('Hold the reveal one beat.');
    await save('save');
    const first=ui.url();
    assert.equal(await el('jump').inputValue(),'127');
    assert.equal(await el('message').textContent(),'Hold the reveal one beat.');
    const arrived=()=>ui.evaluate(()=>document.querySelector('[data-frame-notes] video').currentTime);
    await el('listen').tap();
    await ui.waitForFunction(()=>!document.querySelector('[data-frame-notes] video').paused);
    await settled();
    assert.equal(Math.floor((await arrived())*24),127);
    await el('crew').click();
    assert.doesNotMatch(await ui.locator('body').textContent(),/Hold the reveal/);
    await ui.getByText('Open the marked frame',{exact:true}).first().click();
    await settled();
    assert.equal(ui.url(),first);
    await ui.locator('.fn-exchange summary').click();
    const [download]=await Promise.all([ui.waitForEvent('download'),el('export').click()]);
    const blob=await readFile(await download.path()),data=JSON.parse(blob);
    assert.equal(data.notes[0].marks[0].kind,'circle');
    assert.equal(data.notes[0].frame,127);
    assert.equal(data.media.name.includes('private'),false);
    const load=body=>el('upload').setInputFiles({name:'notes.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(body))});
    await load(data);
    await ui.getByText(/1 already here/).waitFor();
    assert.equal(await el('preview').isVisible(),false);
    await load({...data,version:2});
    await ui.getByText(/Select Vibe Note v1/).waitFor();
    const imported={id:'next',atSec:2,text:'<img src="https://outside.invalid/"> heard',category:'audio'};
    await load({...data,notes:[...data.notes,imported]});
    await el('incoming').locator('input').check();
    assert.equal(ctx.store.frameNotes.open(ctx.p,ctx.file.id).versions.length,1);
    await save('accept');
    assert.equal(await el('message').textContent(),imported.text);
    assert.equal(await el('jump').inputValue(),'48');
    await save('resolve');
    assert.equal(await el('resolved').textContent(),'Done');
    await ui.goto(first);await settled();
    assert.equal(await el('total').textContent(),'1');
    assert.equal(await el('new').isVisible(),false);
    assert.equal(await el('resolved').textContent(),'Open');
    assert.deepEqual(errors,[]);
  });

test('a portrait playtest places taps on the picture, keeps the final frame and rejects a mismatched import',
  {skip:!target,timeout:40000},async t=>{
    const ctx=await recording(t,true);
    const {ui,el,settled,errors,save}=await viewer(t,ctx);
    await settled();
    const r=await el('draw').boundingBox();
    assert.ok(Math.abs(r.width/r.height-9/16)<.01);
    await el('seek').press('End');await settled();
    await el('draw').tap({position:{x:r.width*.25,y:r.height*.75}});
    await ui.locator('#fn-text').fill('Watch this hand');
    await save('save');
    const saved=ctx.store.frameNotes.open(ctx.p,ctx.file.id).pass;
    const item=saved.notes[0],point=item.marks[0].points[0];
    assert.ok(Math.abs(point.x-.25)<.02&&Math.abs(point.y-.75)<.02);
    assert.equal(item.frame,saved.clock.frames-1);
    await ui.locator('.fn-exchange summary').click();
    await el('upload').setInputFiles({name:'bad.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(sendExchange(movie,[note])))});
    await ui.getByText(/another render/).waitFor();
    assert.deepEqual(errors,[]);
  });

import {mkdir} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';

test('a schema 152 upgrade preserves the exact version, review history and cue across a stopped relocated restore',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-review-restore-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const original=join(root,'original'),archive=join(root,'backup'),newRoot=join(root,'new');
  await mkdir(join(original,'library'),{recursive:true});
  const db=join(original,'studio.sqlite'),s=openStudio(db);
  const p=project(s,'film'),file=pinned(s,p);
  await writeFile(join(original,'library',file.id),'test bytes');
  s.close();
  const old=new DatabaseSync(db);
  old.exec('DROP TABLE frame_note_pass; PRAGMA user_version=152;');old.close();
  const before=join(root,'before');
  await backupStudio(original,before);
  const updated=openStudio(db);
  const a=updated.frameNotes.save(p,file.id,payload(file));
  const b=updated.frameNotes.save(p,file.id,payload(file,[{...note,resolved:true}],a.id));
  updated.close();
  const saved=await backupStudio(original,archive);
  assert.equal(saved.schema,studioSchemaVersion);
  await restoreStudioBackup(archive,newRoot);
  const dest=join(newRoot,'studio.sqlite'),fresh=openStudio(dest);
  try{
    const opened=fresh.frameNotes.open(p,file.id);
    assert.equal(opened.pass.id,b.id);
    assert.equal(opened.versions.length,2);
    assert.deepEqual(fresh.frameNotes.review(p,a.id).pass.notes,[note]);
    assert.equal(sha(await readFile(join(newRoot,'library',file.id))),file.sha256);
  }finally{fresh.close();}
  const tamper=new DatabaseSync(dest);
  tamper.prepare("UPDATE frame_note_pass SET record=json_set(record,'$.notes[0].frame',5) WHERE id=?").run(a.id);
  tamper.close();
  const reread=openStudio(dest);
  try{assert.throws(()=>reread.frameNotes.review(p,a.id),/changed/);}
  finally{reread.close();}
  const prior=join(root,'before-upgrade');
  await restoreStudioBackup(before,prior);
  const originalDB=new DatabaseSync(join(prior,'studio.sqlite'),{readOnly:true});
  try{
    assert.equal(originalDB.prepare('PRAGMA user_version').get().user_version,152);
    assert.equal(originalDB.prepare('SELECT sha256 FROM library_version WHERE id=?').get(file.id).sha256,file.sha256);
    assert.equal(sha(await readFile(join(prior,'library',file.id))),file.sha256);
  }finally{originalDB.close();}
});

import {createRecordingEditor} from '../src/edits/render.mjs';

test('exchanging conflicting IDs holds both versions and keeps ranges sorted by start',()=>{
  const header=sendExchange(movie,[note]);
  const [a]=header.notes;
  const read=readExchange({...header,notes:[a,{...a,text:'Do the opposite.'},{...a,id:'b',unmapped:true}]},movie,[]);
  assert.deepEqual(read.pending,[]);
  assert.equal(read.skipped,1);
  assert.equal(read.conflicts,2);
  const other={...note,frame:60,id:'earlier'};
  const ranged={...note,start:1,end:6};
  const result=sendExchange(movie,[other,ranged]);
  assert.equal(result.notes[0].id,ranged.id);
  assert.deepEqual(readExchange(result,movie,[]).pending,[other,ranged]);
  assert.throws(()=>readExchange({...header,media:{...header.media,fps:'24'}},movie,[]),/timing/);
});

test('a local MP4 render links a drawing to the source after a cut, including the last frame',
  {skip:!target,timeout:60000},async t=>{
    const ctx=await recording(t);
    const {dir,store,p,file,base}=ctx,edits=store.library.edits;
    const editor=createRecordingEditor({libraryFiles:createLibraryFiles({storageDirectory:dir}),
      scratchRoot:join(dir,'scratch'),encode:true});
    const edit=edits.save(p,{id:randomUUID(),title:'Across the door',main:file.id,fps:24,from:0,to:144,
      format:'landscape',ranges:[{kind:'cut',from:48,to:72,why:'Trim a beat'}]});
    const {versionId}=await editor.render({edits,projectId:p,id:edit.id,stamp:edit.stamp,check(){}});
    const {ui,el,errors,settled,save}=await viewer(t,{...ctx,path:base+'/content/frame-notes/'+versionId});
    await settled();
    assert.equal(await el('rate').count(),0);
    assert.match(await el('clock').textContent(),/Render.*Frames 0–119/);
    await el('jump').fill('80');await el('jump').press('Enter');await settled();
    await el('centre').click();
    await ui.locator('#fn-text').fill('Hold this motion.');
    await save('save');
    const path=ui.url();
    await el('return').click();
    await ui.waitForURL(/#source-frame-104$/);
    await ui.getByText(/Source 104 +·/).waitFor();
    assert.match(await el('kept').textContent(),/Edit 80 \/ 120/);
    await ui.getByText('Draw a frame note').click();await settled();
    assert.equal(ui.url().split('/').at(-1),versionId);
    assert.equal(await el('jump').inputValue(),'80');
    assert.equal(await el('message').textContent(),'Hold this motion.');
    await ui.goto(path+'#frame-119');await settled();
    assert.equal(await el('jump').inputValue(),'119');
    assert.match(await el('return').getAttribute('href'),/#source-frame-143$/);
    assert.equal(await el('next').isDisabled(),true);
    assert.deepEqual(errors,[]);
  });

test('an editor can recover unsaved words and marks after a conflicting save in another window',
  {skip:!target,timeout:35000},async t=>{
    const ctx=await recording(t);
    const {ui,el,errors,settled}=await viewer(t,ctx);
    await settled();
    await el('jump').fill('48');await el('jump').press('Enter');await settled();
    await el('rate').selectOption(String(30000/1001));await settled();
    const position=Number(await el('jump').inputValue());
    assert.ok(position>=59&&position<=60);
    await el('centre').click();
    await ui.locator('#fn-text').fill('My unsaved draft');
    const other=ctx.store.frameNotes.save(ctx.p,ctx.file.id,payload(ctx.file));
    await el('save').click();
    await el('rescue').waitFor();
    assert.match(await ui.locator('#fn-error').textContent(),/clock|newer/i);
    const [download]=await Promise.all([ui.waitForEvent('download'),el('rescue').click()]);
    const {notes,gamebrain}=JSON.parse(await readFile(await download.path()));
    assert.equal(gamebrain.sha256,ctx.file.sha256);
    assert.equal(notes[0].text,'My unsaved draft');
    assert.equal(notes[0].frame,position);
    assert.equal(notes[0].marks[0].kind,'point');
    assert.equal(ctx.store.frameNotes.open(ctx.p,ctx.file.id).pass.id,other.id);
    assert.deepEqual(errors,[]);
  });

test('a delayed or unavailable client never submits private corrections in the URL',
  {skip:!target,timeout:30000},async t=>{
    const ctx=await recording(t);
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({javaScriptEnabled:false});
    const [name,value]=ctx.cookie.split('=');
    await page.context().addCookies([{name,value,url:ctx.origin}]);
    await page.goto(ctx.origin+ctx.path);
    const form=page.locator('[data-correction]');
    assert.equal(await form.getAttribute('method'),'post');
    assert.ok(await form.evaluate(e=>e.inert));
    for(const selector of ['[data-save]','#fn-text','[name=category]','[data-upload]'])
      assert.ok(await page.locator(selector).isDisabled(),selector);
    assert.equal(page.url(),ctx.origin+ctx.path);
  });

import {inflateSync} from 'node:zlib';
import {createSheetWorker} from '../src/frames/render.mjs';
const stillTarget=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const sendFrame=(ctx,frame,clock,extra={})=>({data:JSON.stringify({mode:'preview',frame,clock,digest:ctx.file.sha256,...extra})});

async function cutFilm(t,variable=false){
  const filters='color=red:s=320x180:r=24:d=1[r];color=lime:s=320x180:r=24:d=1[g];'+
    '[r][g]concat=n=2:v=1:a=0,fps=24'+(variable?',select=not(between(n\\,21\\,32))':'');
  const {stdout}=await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',filters,
    '-c:v','libx264','-threads','1','-bf','0','-fps_mode','vfr','-pix_fmt','yuv420p',
    '-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],{encoding:'buffer',windowsHide:true});
  return host(t,stdout);
}

const grid=reviewClock({width:320,height:180,fps:24,duration:2});
async function stillAt(ctx,frame,clock=grid){
  const r=await ctx.send(ctx.path+'/still',sendFrame(ctx,frame,clock));
  assert.equal(r.status,200);
  assert.equal(r.headers.get('content-type'),'image/png');
  assert.match(r.headers.get('cache-control'),/no-store/);
  const proof=r.headers.get('x-still-proof'),bytes=Buffer.from(await r.arrayBuffer());
  assert.match(proof,/^[a-f0-9]{64}$/);
  assert.ok(bytes.length<4*1024*1024);
  return {proof,bytes};
}
const pinFrame=(ctx,frame,proof,clock=grid)=>ctx.send(ctx.path+'/still',sendFrame(ctx,frame,clock,{mode:'pin',proof}));

test('the still follows the visible picture at both sides of an edit and across a variable-rate hold',
  {skip:!stillTarget},async t=>{
  for(const variable of [false,true]){
    const ctx=await cutFilm(t,variable),cut=variable?33:24;
    for(const frame of new Set([0,23,cut-1,cut,47])){
      const {bytes}=await stillAt(ctx,frame);
      assert.equal(bytes.readUInt32BE(16),320);
      assert.equal(bytes.readUInt32BE(20),180);
      const [filter,r,g]=inflateSync(bytes.subarray(41,41+bytes.readUInt32BE(33)));
      assert.equal(filter,0);
      assert.ok(frame<cut?r>235&&g<15:g>235&&r<15,JSON.stringify({frame,variable,r,g}));
    }
    assert.equal(ctx.store.library.projectAssets(ctx.p).length,1);
  }
});

test('previewing adds nothing and pinning rechecks the project, clock, time and every source byte',
  {skip:!stillTarget},async t=>{
  const ctx=await cutFilm(t),{store,dir,p,q,file,path,send}=ctx;
  const url=path+'/still',preview=sendFrame(ctx,4,grid);
  assert.notEqual((await send(url,preview,false)).status,200);
  assert.notEqual((await send(url,preview,true,'https://other.example')).status,200);
  assert.equal((await send(url.replace(p,q),preview)).status,404);
  assert.equal((await send(url)).status,405);
  for(const frame of [-1,1.5,48,'4',null])
    assert.equal((await send(url,sendFrame(ctx,frame,grid))).status,400);
  assert.equal((await send(url,sendFrame(ctx,4,grid,{digest:'a'.repeat(64)}))).status,409);
  assert.equal((await send(url,sendFrame(ctx,4,{...grid,width:400}))).status,409);
  assert.equal((await send(url,sendFrame(ctx,4,{...grid,frames:47}))).status,400);
  const {proof,bytes}=await stillAt(ctx,4);
  assert.ok(bytes.equals((await stillAt(ctx,5)).bytes),'adjacent frames are the same colour');
  assert.equal((await pinFrame(ctx,5,proof)).status,409);
  assert.equal((await pinFrame(ctx,4,proof,reviewClock({...grid,frames:50,fps:25}))).status,409);
  assert.equal((await pinFrame(ctx,4,'')).status,400);
  assert.equal(store.library.projectAssets(p).length,1);
  const saved=await pinFrame(ctx,4,proof);
  assert.equal(saved.status,201);
  const result=await saved.json(),{assetId,versionId}=result;
  assert.deepEqual(result,{assetId,versionId});
  const [pin]=store.library.details(assetId).versions;
  assert.equal(pin.id,versionId);
  assert.equal(pin.sha256,sha(bytes));
  assert.equal(pin.preview,'image/png');
  assert.match(pin.label,/24 fps · 0\.167 s/);
  assert.equal(store.library.projectAssets(p).find(a=>a.version_id===versionId).title,'Private cut · Frame 4');
  assert.equal(pin.rights,'Local rehearsal');
  assert.equal(pin.credit,'Stage crew');
  assert.equal(pin.source,'https://example.org/credit');
  assert.ok(bytes.equals(await readFile(join(dir,versionId))));
  assert.equal(store.frameNotes.open(p,file.id).pass,null);
  assert.equal(store.coverTrials.options(p).some(o=>o.id===versionId),true);
  assert.deepEqual(store.coverTrials.options(q),[]);
  assert.deepEqual(await (await pinFrame(ctx,4,proof)).json(),result);
  store.library.unpin(p,versionId);
  assert.deepEqual(await (await pinFrame(ctx,4,proof)).json(),result);
  assert.equal(store.library.projectAssets(p).length,2);
  assert.deepEqual((await readdir(dir)).filter(name=>name!=='scratch').sort(),[file.id,versionId].sort());
  assert.deepEqual(await readdir(join(dir,'scratch')),[]);
  store.library.unpin(p,file.id);
  assert.equal((await pinFrame(ctx,4,proof)).status,404);
  store.library.pin(p,file.assetId,file.id);
  await writeFile(join(dir,versionId),'changed picture');
  assert.equal((await pinFrame(ctx,4,proof)).status,409);
  await writeFile(join(dir,file.id),'changed video');
  assert.equal((await send(url,preview)).status,409);
  assert.equal(store.library.projectAssets(p).length,2);
});

test('a paused movie leads to two clean cover options without carrying over the frame note',
  {skip:!target,timeout:45000},async t=>{
  const ctx=await cutFilm(t),{ui,el,settled,errors}=await viewer(t,ctx);
  await settled();
  const draft=ui.locator('textarea[name=correction]');
  await draft.fill('Do not put these words on the cover');
  assert.ok(await el('still').isDisabled());
  await el('discard').click();
  const dialog=ui.getByRole('dialog');
  await el('still').tap();
  await dialog.waitFor();
  await el('keep-still').waitFor();
  assert.equal(ctx.store.library.projectAssets(ctx.p).length,1);
  await ui.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await el('still').evaluate(n=>document.activeElement===n),true);
  for(const frame of [23,24]){
    await el('jump').fill(String(frame));
    await el('jump').press('Enter');
    await settled();
    await el('still').click();
    await el('keep-still').waitFor();
    assert.match(await dialog.innerText(),new RegExp('Frame '+frame+'\\b'));
    assert.equal(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth),true);
    const img=el('still-image');
    assert.equal(await img.evaluate(n=>n.naturalWidth),320);
    await el('keep-still').tap();
    await el('compare-stills').waitFor();
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
    if(frame===23){
      await el('close-still').click();
      await settled();
      assert.equal(await el('jump').inputValue(),'23');
    }
  }
  await el('compare-stills').tap();
  await ui.waitForURL(url=>url.pathname===ctx.base+'/content/covers');
  await el('ct-title').nth(1).waitFor();
  const body=await ui.locator('body').innerText();
  assert.doesNotMatch(body,/Do not put these words/);
  assert.match(body,/Frame 23/);
  assert.match(body,/Frame 24/);
  assert.ok(await el('ct-shuffle').isEnabled());
  assert.deepEqual(errors,[]);
  assert.equal(ctx.store.library.projectAssets(ctx.p).length,3);
  await el('ct-shuffle').tap();
  await el('ct-pick').first().tap();
  await el('ct-reason').fill('The first image caught my eye.');
  await Promise.all([ui.waitForURL(u=>u.pathname.startsWith(ctx.base+'/content/covers/')),el('ct-save').tap()]);
  const choice=ui.url(),id=choice.split('/').at(-1);
  const trial=ctx.store.coverTrials.open(ctx.p,id),winner=trial.cards[trial.pick].version;
  const pinned=ctx.store.library.projectAssets(ctx.p).find(a=>a.version_id===winner);
  const n=Number(pinned.title.split(' ').at(-1));
  assert.ok([23,24].includes(n));
  await el('ct-frame').tap();
  await ui.waitForURL(u=>u.pathname===ctx.path);
  await settled();
  assert.equal(await el('jump').inputValue(),String(n));
  await el('cover-back').tap();
  await ui.waitForURL(choice);
  await el('ct-frame').waitFor();
  assert.equal((await ctx.send(ctx.path+'?cover='+randomUUID())).status,404);
  assert.equal((await ctx.send(ctx.path+'?cover='+id+'&cover='+id)).status,400);
  ctx.store.library.unpin(ctx.p,ctx.file.id);
  assert.equal((await ctx.send(ctx.path+'?cover='+id)).status,404);
  await ui.reload();
  await el('ct-sheet').waitFor();
  assert.equal(await el('ct-frame').count(),0);
  ctx.store.library.pin(ctx.p,ctx.file.assetId,ctx.file.id);
  const differentRate=reviewClock({...grid,frames:50,fps:25});
  ctx.store.frameNotes.save(ctx.p,ctx.file.id,{digest:ctx.file.sha256,parent:null,clock:differentRate,notes:[{...note,frame:20}]});
  assert.equal((await ctx.send(ctx.path+'?cover='+id)).status,409);
  await ui.reload();
  await el('ct-sheet').waitFor();
  assert.equal(await el('ct-frame').count(),0);
  assert.deepEqual(errors,[]);
});

import {movieFrame} from '../src/frame-notes/stills.mjs';

test('a schema 154 backup restores the movie and its exact cover pin together and an older copy remains usable',
  {skip:!stillTarget},async t=>{
  const ctx=await cutFilm(t);
  const root=await mkdtemp(join(tmpdir(),'gb-still-check-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=join(root,'src'),dir=join(input,'library'),db=join(input,'studio.sqlite');
  await mkdir(dir,{recursive:true});
  const first=openStudio(db),p=project(first,'game'),file=pinned(first,p,ctx.file);
  first.close();
  await writeFile(join(dir,file.id),await readFile(join(ctx.dir,file.id)));
  const old=new DatabaseSync(db);
  old.exec('DROP TABLE frame_still; PRAGMA user_version=154;');old.close();
  await backupStudio(input,join(root,'original'));
  const source=openStudio(db);
  const files=createLibraryFiles({storageDirectory:dir});
  const sheetWorker=createSheetWorker({libraryFiles:files,scratchRoot:join(root,'work'),encode:true});
  const key={p,file:source.frameNotes.file(p,file.id),clock:grid,frame:24};
  let versionId,bytes;
  try{
    const args={store:source,libraryFiles:files,sheetWorker,check(){}};
    const value={mode:'preview',frame:key.frame,clock:grid,digest:file.sha256};
    const preview=await movieFrame(p,file.id,value,args);
    bytes=preview.bytes;
    const saved=await movieFrame(p,file.id,{...value,mode:'pin',proof:preview.proof},args);
    versionId=saved.versionId;
    assert.equal(source.library.stills.cached(key).id,versionId);
  }finally{source.close();}
  const archive=join(root,'backup'),restored=join(root,'relocated');
  assert.equal((await backupStudio(input,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,restored);
  const copied=join(restored,'studio.sqlite'),dest=openStudio(copied);
  try{
    const picture=dest.library.stills.cached(key);
    assert.equal(picture.id,versionId);
    assert.equal(picture.sha256,sha(bytes));
    assert.equal(dest.coverTrials.options(p)[0].id,versionId);
    for(const f of [file,picture])assert.equal(sha(await readFile(join(restored,'library',f.id))),f.sha256);
  }finally{dest.close();}
  const corrupt=new DatabaseSync(copied);
  corrupt.exec("UPDATE frame_still SET frame=25; PRAGMA user_version=154;");corrupt.close();
  const changed=openStudio(copied);
  try{assert.throws(()=>changed.library.stills.cached({...key,frame:25}),{status:409});}
  finally{changed.close();}
  const prior=join(root,'rollback');
  await restoreStudioBackup(join(root,'original'),prior);
  const previous=new DatabaseSync(join(prior,'studio.sqlite'),{readOnly:true});
  try{
    assert.equal(previous.prepare('PRAGMA user_version').get().user_version,154);
    assert.equal(previous.prepare('SELECT count(*) AS n FROM library_version').get().n,1);
    assert.equal(sha(await readFile(join(prior,'library',file.id))),file.sha256);
  }finally{previous.close();}
});

test('a rotated phone movie can start after the audio without advancing the selected picture',
  {skip:!stillTarget},async t=>{
  const original=await cutFilm(t),path=join(original.dir,'phone.mp4');
  await promisify(execFile)('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','sine=f=200:d=2.25',
    '-itsoffset','0.25','-display_rotation:v:0','90','-i',join(original.dir,original.file.id),
    '-map','1:v:0','-map','0:a:0','-c:v','copy','-c:a','aac',path],{windowsHide:true});
  const ctx=await host(t,await readFile(path),'game');
  const clock=reviewClock({width:180,height:320,fps:24,duration:2.25});
  for(const frame of [24,29,30,53]){
    const {bytes}=await stillAt(ctx,frame,clock);
    assert.equal(bytes.readUInt32BE(16),180);
    assert.equal(bytes.readUInt32BE(20),320);
    const [,r,g]=inflateSync(bytes.subarray(41,41+bytes.readUInt32BE(33)));
    assert.ok(frame<30?r>235&&g<15:g>235&&r<15);
  }
});

test('a fractional-rate WebM holds the prior picture across a long seek and downsizes a full HD image',
  {skip:!stillTarget},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-frame-hold-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'recording.webm');
  const filters='color=red:s=160x90:r=30:d=2[r];color=lime:s=160x90:r=30:d=3[g];'+
    '[r][g]concat=n=2:v=1:a=0,fps=30000/1001,select=not(between(n\\,5\\,131)),scale=1920:1080';
  await promisify(execFile)('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i',filters,
    '-fps_mode','vfr','-c:v','libvpx-vp9','-g','100','-deadline','realtime','-threads','2',path],{windowsHide:true});
  const bytes=await readFile(path);
  const ctx=await host(t,bytes,'game',{...video(bytes),filename:'screen.webm',preview:'video/webm'});
  const clock=reviewClock({width:1920,height:1080,fps:30000/1001,duration:150*1001/30000});
  for(const frame of [131,132]){
    const {bytes}=await stillAt(ctx,frame,clock);
    assert.equal(bytes.readUInt32BE(16),1280);
    assert.equal(bytes.readUInt32BE(20),720);
    const [,r,g]=inflateSync(bytes.subarray(41,41+bytes.readUInt32BE(33)));
    assert.ok(frame===131?r>235&&g<15:g>235&&r<15);
  }
});


test('only a retained render in the same edit history can check a saved note, with no text or marks copied',async t=>{
  const {file,store,p,q,dir,base,send}=await host(t,Buffer.from('timing source'),'game');
  const edits=store.library.edits,book=store.frameNotes;
  const print=async (fields,bytes,project=p)=>{
    const saved=edits.save(project,{id:randomUUID(),title:'Do not forward my private title',main:file.id,
      fps:24,from:0,to:180,ranges:[],format:'landscape',...fields});
    const out=video(Buffer.from(bytes));
    const frames=saved.edit.length;
    edits.pin(project,saved.id,saved.stamp,out,{...movie.clock,frames,duration:frames/24});
    await writeFile(join(dir,out.id),bytes);
    return {id:saved.id,movie:out.id};
  };
  const cut=(from,to)=>({kind:'cut',from,to,why:'An unpublished reason'});
  const original=await print({ranges:[cut(48,72)]},'original');
  const a=book.save(p,original.movie,payload(book.file(p,original.movie),
    [0,31,80,81,155].map((frame,i)=>({...note,frame,id:'private-id-'+i}))));
  const page=base+'/content/frame-notes/'+original.movie+'/'+a.id;
  const next=await print({parent:original.id,from:12,to:172,ranges:[cut(24,48),{kind:'mute',from:105,to:107,why:'draft'}]},'alternative');
  const last=await print({parent:next.id},'same bytes');
  const other=await print({copyOf:original.id},'same bytes');
  const again=await print({},'same bytes');
  store.library.pin(q,file.assetId,file.id);
  const foreign=await print({},'same bytes',q);
  const nextClock=book.open(p,next.movie).clock;
  const unrelated=book.save(p,next.movie,{...payload(book.file(p,next.movie),[{...note,frame:2,text:'Keep separate'}]),clock:nextClock});
  book.save(p,original.movie,payload(book.file(p,original.movie),[{...note,frame:18}],a.id));
  const html=await (await send(page)).text();
  assert.match(html,/Check another cut/);
  for(const print of [next,last])assert.ok(html.includes(print.movie));
  for(const print of [other,again,foreign])assert.ok(!html.includes(print.movie));
  const path=(b,n)=>page+'?compare='+b.movie+'&at='+n;
  const moment=async (b,n)=>{
    const res=await send(path(b,n));
    assert.equal(res.status,200);
    const text=await res.text();
    assert.doesNotMatch(text,/private|unpublished|door|separate|mark|circle|\.mp4|\.wav|\.webm/i);
    return JSON.parse(text);
  };
  const kept=await moment(next,2);
  assert.equal(kept.version,2);
  assert.equal(kept.source,104);
  assert.equal(kept.frame,68);
  assert.equal(kept.join,null);
  assert.equal(kept.change,null);
  assert.equal((await moment(next,3)).change,'Sound');
  assert.equal((await moment(next,3)).reviewEdit,next.id);
  assert.equal(kept.reviewEdit,undefined);
  assert.equal((await moment(last,3)).reviewEdit,undefined);
  assert.equal((await moment(last,2)).frame,104);
  assert.equal((await moment(last,0)).frame,0);
  const removed=await moment(next,1);
  assert.equal(removed.frame,null);
  assert.deepEqual(removed.join,{first:24,last:47,frame:12});
  for(const n of [0,4]){
    const gone=await moment(next,n);
    assert.equal(gone.frame,null);
    assert.equal(gone.join,null);
  }
  assert.equal((await send(path(next,0),null,false)).status,303);
  for(const url of [path(original,0),path(other,0),path(again,0),path(foreign,0),path({movie:file.id},0),
    path(next,5),path(next,'0.0'),path(next,'-1'),path(next,''),path(next,'0&at=1'),path(next,'0&name=1'),
    path(next,0).replace('/'+a.id,''),path(next,0).replace(a.id,unrelated.id),path(next,0).replace(p,q)]){
    assert.ok([400,404,409].includes((await send(url)).status),url);
  }
  assert.equal(book.open(p,next.movie).pass.id,unrelated.id);
  assert.equal(book.open(p,original.movie,a.id).pass.notes[2].resolved,false);
  store.library.unpin(p,last.movie);
  assert.ok([404,409].includes((await send(path(last,0))).status));
  assert.ok(!(await (await send(page)).text()).includes(last.movie));
  await writeFile(join(dir,next.movie),'changed file');
  assert.equal((await send(path(next,0))).status,409);
  assert.equal((await send(page)).status,200);
});

test('check the same moment or hear a removal without moving a correction to another game cut',
  {skip:!target,timeout:75000},async t=>{
    const ctx=await recording(t,true);
    const {dir,store,p,file,base}=ctx,edits=store.library.edits;
    const editor=createRecordingEditor({libraryFiles:createLibraryFiles({storageDirectory:dir}),
      scratchRoot:join(dir,'scratch'),encode:true});
    async function render(parent,from,start,end,format){
      const saved=edits.save(p,{id:randomUUID(),title:'Over the ridge',main:file.id,fps:24,from,to:144,
        parent,format,ranges:[{kind:'cut',from:start,to:end,why:'Make room'}]});
      const out=await editor.render({edits,projectId:p,id:saved.id,stamp:saved.stamp,check(){}});
      return {id:saved.id,movie:out.versionId};
    }
    const a=await render(null,0,48,72,'landscape'),b=await render(a.id,12,24,48,'portrait');
    const book=store.frameNotes,original=book.open(p,a.movie);
    const notes=[{...note,frame:0,id:'intro'},{...note,frame:31,id:'cut'},
      {...note,frame:80,id:'first'},{...note,frame:80,id:'last',text:'Private last correction.'}];
    const pass=book.save(p,a.movie,{...payload(original.file,notes),clock:original.clock,focus:'last'});
    const path=base+'/content/frame-notes/'+a.movie+'/'+pass.id;
    const {ui,el,errors,settled}=await viewer(t,{...ctx,path});
    await settled();
    const calls=[];
    ui.on('request',r=>{if(r.url().includes('compare=')||r.method()!=='GET')calls.push(r.url());});
    const first=el('match-original'),other=el('match-other');
    const at=async (player,frame)=>{
      await player.locator('button:enabled').waitFor();
      const n=await player.locator('video').evaluate(v=>Math.floor(v.currentTime*24));
      assert.equal(n,frame);
    };
    await el('check-cut').tap();
    await at(first,80);await at(other,68);
    assert.match(await el('match-source').innerText(),/Source frame 104/);
    assert.match(await el('match-note').innerText(),/Private last/);
    assert.match(await el('match-open').getAttribute('href'),new RegExp(b.movie+'#frame-68$'));
    assert.equal(await other.locator('canvas').count(),0);
    assert.ok(await first.locator('canvas').isVisible());
    for(const width of [320,375,768,1280]){
      await ui.setViewportSize({width,height:812});
      assert.ok(await el('match').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    }
    const running=async box=>ui.waitForFunction(n=>!n.paused,await box.locator('video').elementHandle());
    await first.locator('button').click();await running(first);
    await other.locator('button').click();await running(other);
    assert.ok(await first.locator('video').evaluate(v=>v.paused));
    await ui.waitForFunction(()=>document.querySelector('[data-match-other] video').paused);
    await at(first,80);await at(other,68);
    await ui.keyboard.press('Escape');
    await el('match').waitFor({state:'hidden'});
    assert.ok(await el('check-cut').evaluate(n=>document.activeElement===n));
    assert.equal(await el('jump').inputValue(),'80');
    assert.match(await el('message').innerText(),/Private last/);
    assert.deepEqual(calls,[ctx.origin+path+'?compare='+b.movie+'&at=3']);
    const choose=async id=>{
      await el('list').locator('button[value="'+id+'"]').click();await settled();
      await el('check-cut').click();
    };
    await choose('cut');
    await at(other,12);
    assert.match(await el('match-source').innerText(),/31.*removed/i);
    assert.match(await other.innerText(),/join/i);
    await el('match-close').click();
    await choose('intro');
    await el('match-source').filter({hasText:/removed/i}).waitFor();
    assert.equal(await other.locator('video').count(),0);
    assert.equal(await el('match-open').isVisible(),false);
    await el('match-close').click();
    assert.equal(book.open(p,b.movie).pass,null);
    assert.deepEqual(book.open(p,a.movie).pass,pass);

    // Another pass changes the focus. The original still checks exactly the
    // selected comment, even as different renders become available.
    const c=await render(b.id,0,12,24,'landscape');
    const latest=book.save(p,a.movie,{...payload(original.file,notes,pass.id),clock:original.clock,focus:'first'});
    await ui.reload();await settled();
    await el('check-cut').click();
    await at(other,92);
    assert.equal(await el('match-version').inputValue(),c.movie);
    assert.match(await el('match-note').innerText(),/Private last/);
    await el('match-version').selectOption(b.movie);
    await at(other,68);
    await el('match-open').click();
    await ui.waitForURL('**/'+b.movie+'#frame-68');await settled();
    assert.equal(await el('jump').inputValue(),'68');
    assert.equal(await el('total').textContent(),'0');
    assert.equal(book.open(p,a.movie).pass.id,latest.id);
    assert.equal(book.open(p,b.movie).pass,null);

    const long=book.save(p,a.movie,{...payload(original.file,[{...notes[2],text:'Listen for the third beat. '.repeat(30)}],latest.id),clock:original.clock});
    const deep=base+'/content/frame-notes/'+a.movie+'/'+long.id;
    await ui.setViewportSize({width:320,height:660});
    await ui.goto(ctx.origin+deep+'#check-cut-'+b.movie);
    await at(other,68);
    assert.equal(await el('match-version').inputValue(),b.movie);
    await el('match-note').filter({hasText:'third beat'}).waitFor();
    await ui.waitForFunction(()=>document.querySelector('[data-match-note]').tabIndex===0);
    await el('match-note').focus();
    await ui.keyboard.press('End');
    await ui.waitForFunction(()=>document.querySelector('[data-match-note]').scrollTop>0);
    await el('match-close').click();
    assert.equal(ui.url(),ctx.origin+deep);
    await ui.goto(ctx.origin+path+'#check-cut-'+file.id);
    await settled();
    assert.equal(await el('match').isVisible(),false);
    assert.deepEqual(errors,[]);
  });
