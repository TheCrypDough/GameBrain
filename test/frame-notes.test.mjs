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
  const {assetId}=store.library.save(null,{title:'Private cut',label:'Take 1',rights:'Local rehearsal'},file);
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
  assert.doesNotMatch(draft.question,/draft one|private|door|desk/i);
});

import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';

async function host(t,bytes,media='film'){
  const dir=await mkdtemp(join(tmpdir(),'gb-frame-notes-'));
  const store=openStudio(':memory:'),accessKey=randomUUID();
  const p=project(store,media),q=project(store,media==='film'?'game':'film');
  const file=pinned(store,p,video(bytes)),libraryFiles=createLibraryFiles({storageDirectory:dir});
  await writeFile(join(dir,file.id),bytes);
  const server=createStudioServer({store,accessKey,libraryFiles,runner:{validateTask(){}},missionDispatch:false}).listen(0,'127.0.0.1');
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
