import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {measure,grid} from '../src/shot-review/measure.mjs';
import {cutProposal,manualMarks,limits} from '../src/shot-review/plan.mjs';
import {compileEdit,changedRanges} from '../src/edits/timeline.mjs';

function draw(count,pixel){
  const {width,height}=grid,data=Buffer.alloc(count*width*height*3);
  for(let k=0,at=0;k<count;k++)for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const color=pixel(k,x,y);
    for(const channel of color)data[at++]=channel;
  }
  return data;
}
const gold=[242,185,56],plum=[89,31,69],aqua=[32,211,181];
const window={from:120,to:192,fps:24};
const footage=()=>draw(72,k=>k<24?gold:k<48?plum:aqua);
test('cut estimates keep the source clock, palettes, confidence and exclusive end',()=>{
  const report=measure(footage(),window);
  assert.deepEqual(report.rows.map(r=>[r.from,r.to,r.join]),[
    [120,144,'Start'],[144,168,'Hard cut'],[168,192,'Hard cut']
  ]);
  assert.deepEqual(report.rows.map(r=>r.palette[0]),['#f2b938','#591f45','#20d3b5']);
  assert.equal(report.rows[0].luma>report.rows[1].luma,true);
  assert.equal(report.rows[1].confidence,'High');
  assert.equal(report.rows[1].motion,'Too little detail');
  assert.equal(report.rows[1].basis,'Estimate');
  assert.equal(report.rows[0].basis,'Window');
  assert.throws(()=>measure(footage().subarray(3),window));
});

test('a single flash is not two edits and a long fade through black is a review marker',()=>{
  const flash=measure(draw(72,k=>k===12?gold:plum),window);
  assert.equal(flash.rows.length,1);
  const fade=measure(draw(72,k=>{
    const alpha=Math.min(1,Math.abs(k-30)/11);
    return (k<30?gold:aqua).map(v=>Math.round(v*alpha));
  }),window);
  assert.equal(fade.rows.length,2);
  assert.ok(Math.abs(fade.rows[1].from-150)<=1);
  assert.equal(fade.rows[1].join,'Dip to dark');
  assert.equal(fade.rows[1].confidence,'Review');
});

test('moving image detail is distinguished from a held view without guessing a camera rig',()=>{
  const field=(x,y)=>{
    const c=45+((Math.floor((x+100)/4)*1987+Math.floor(y/4)*29)%149);
    return [c,c,c];
  };
  const marks=[{frame:156,basis:'Creator'}];
  const report=measure(draw(72,(f,x,y)=>field(x-Math.min(f,36),y)),window,marks);
  assert.deepEqual(report.rows.map(r=>r.motion),['Image shifts right','Mostly still']);
  assert.equal(report.rows[1].basis,'Creator');
  assert.equal(report.rows[1].confidence,'Marked');
  assert.equal(report.rows[1].join,'Marked boundary');
});

test('a film plan or creator correction wins over image heuristics, including a single uninterrupted shot',()=>{
  const marks=[{frame:130,basis:'Film plan'},{frame:148,basis:'Film plan'}];
  const report=measure(footage(),window,marks);
  assert.deepEqual(report.rows.map(r=>r.from),[120,130,148]);
  assert.equal(report.rows[1].basis,'Film plan');
  assert.equal(report.rows[1].confidence,'Known');
  assert.equal(measure(footage(),window,[]).rows.length,1);
  assert.deepEqual(manualMarks('145, 160 177',window).map(r=>r.frame),[145,160,177]);
  for(const bad of ['144 144','188,147','100','120','192','130.6','NaN','140 145!','+123']){
    assert.throws(()=>manualMarks(bad,window));
  }
  assert.deepEqual(limits({from:120,to:4000,fps:24},'120','1560'),{from:120,to:1560,fps:24});
  for(const args of [['0','130'],['120','120'],['143','192.4'],['120','1561'],['120','4001']]){
    assert.throws(()=>limits({from:120,to:4000,fps:24},...args));
  }
});


const plan=(data={})=>({title:'An edit',from:120,to:192,fps:24,main:randomUUID(),format:'landscape',
  words:[{from:141,to:146,text:'Please stay'}],...data});
test('a private trim removes exactly the selected side and reports overlapping captions and sound',()=>{
  const report=measure(footage(),window);
  const source=compileEdit(plan({bed:randomUUID(),mic:randomUUID(),ranges:[{kind:'mute',from:160,to:170,why:'Quiet'}]}));
  const before=structuredClone(source);
  const choose=(frame,side,count)=>cutProposal(source,report,frame,side,count);
  const left=choose(144,'tail',5);
  const edited=compileEdit(left.plan);
  assert.deepEqual(changedRanges(source,edited),[{from:139,to:144,kind:'Edit'}]);
  assert.deepEqual(left.wordCount,1);
  assert.equal(left.bed,true);
  assert.equal(left.mic,true);
  assert.equal(edited.length,source.length-5);
  assert.deepEqual(edited.plan.ranges[0],source.plan.ranges[0]);
  assert.deepEqual(source,before);
  const right=choose(168,'head',3);
  assert.deepEqual(changedRanges(source,compileEdit(right.plan)),[{from:168,to:171,kind:'Edit'}]);
  assert.equal(right.wordCount,0);
  for(const args of [[120,'tail',3],[192,'head',2],[168,'next',1],[144,'head',24],[144,'tail',0],[144,'tail',23.1],[123,'tail',1]]){
    assert.throws(()=>choose(...args));
  }
  for(const kind of ['cut','screen','pip']){
    const edit=compileEdit(plan({screen:randomUUID(),ranges:[{kind,from:142,to:143,why:'Covered'}]}));
    assert.throws(()=>cutProposal(edit,report,144,'tail',4));
  }
});


import {openStudio} from '../src/studio-store.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';

const wrong=status=>error=>error.status===status;
function scene(store,bytes=Buffer.from('Primary')){
  const create=media=>store.createProject({title:'Cue',description:'Rehearsal',creator:'Film unit',media});
  const p=create('game'),other=create('film');
  const main=randomUUID();
  const {assetId}=store.library.save(null,{title:'PRIVATE SCREEN',label:'Late',rights:'Original'},
    {id:main,kind:'video',filename:'PRIVATE.mp4',preview:'video/mp4',size:bytes.length,
      sha256:createHash('sha256').update(bytes).digest('hex')});
  store.library.pin(p,assetId,main);
  const edits=store.library.edits,shots=edits.shots;
  const original=edits.save(p,{...plan({main}),id:randomUUID()});
  const scan={id:randomUUID(),stamp:original.stamp,from:'120',to:'192',mode:'measure',marks:''};
  return {p,other,main,edits,shots,original,scan};
}

test('a private scan, director corrections and one changed join survive schema 122 upgrade and restart',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-join-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const file=join(dir,'studio.sqlite');
  const old=openStudio(file);
  const {p,other,main,original,scan}=scene(old);
  old.close();
  const d=new DatabaseSync(file);
  d.exec('DROP TABLE recording_shot_copy; DROP TABLE recording_shot_note; DROP TABLE recording_shots; PRAGMA user_version=122;');
  d.close();
  const edit=original.id,s=scan.id,source=structuredClone(original.edit);
  const store=openStudio(file),edits=store.library.edits,shots=edits.shots;
  const take={id:randomUUID(),stamp:scan.stamp,frame:'144',camera:'Low dolly',
    transition:'Hard cut',note:'Private note on the prop.',prior:''};
  const trim={id:randomUUID(),stamp:scan.stamp,frame:'144',side:'tail',count:'5',review:'trim'};
  try{
    assert.equal(shots.sourcePlan(p,original),null);
    assert.equal(shots.prepare(p,edit,scan).existing,false);
    const report=measure(footage(),window),saved=shots.save(p,edit,scan,report);
    assert.deepEqual(saved.report,report);
    assert.equal(shots.prepare(p,edit,scan).existing,true);
    assert.equal(shots.history(p,edit).length,1);
    assert.equal(shots.history(other,edit).length,0);
    assert.throws(()=>shots.find(other,edit,s),wrong(404));
    assert.throws(()=>shots.prepare(p,edit,{...scan,from:'121'}),wrong(409));
    assert.throws(()=>shots.prepare(p,edit,{...scan,mode:'plan'}),wrong(400));
    assert.throws(()=>shots.prepare(p,edit,{...scan,stamp:'changed'}),wrong(409));
    shots.direct(p,edit,s,take);
    shots.direct(p,edit,s,take);
    const latest={...take,id:randomUUID(),camera:'Hold',prior:take.id};
    shots.direct(p,edit,s,latest);
    assert.throws(()=>shots.direct(p,edit,s,{...take,id:randomUUID()}),wrong(409));
    assert.throws(()=>shots.direct(p,edit,s,{...latest,frame:'143'}),wrong(404));
    const review=studioWorkReview(store,p,'shots.'+s);
    assert.doesNotMatch(JSON.stringify(review),/Private note|Please stay|PRIVATE/);
    assert.ok(review.crew.includes('editor'));
    assert.throws(()=>studioWorkReview(store,other,'shots.'+s),wrong(404));
    assert.throws(()=>shots.duplicate(p,edit,s,{...trim,review:'no'}),wrong(400));
    assert.throws(()=>shots.duplicate(p,edit,s,{...trim,frame:'121'}),wrong(400));
    assert.throws(()=>shots.duplicate(p,edit,s,{...trim,id:edit}),wrong(409));
    const copy=shots.duplicate(p,edit,s,trim);
    assert.equal(shots.duplicate(p,edit,s,trim).id,copy.id);
    assert.throws(()=>shots.duplicate(p,edit,s,{...trim,count:'4'}),wrong(409));
    assert.deepEqual(edits.open(p,edit).edit,source);
    assert.equal(copy.edit.length,original.edit.length-5);
    assert.equal(copy.origin_id,edit);
    assert.equal(edits.copies(p,edit).length,1);
  }finally{store.close()}
  const recovered=openStudio(file);
  try{
    const {shots}=recovered.library.edits;
    const again=shots.find(p,edit,s);
    assert.deepEqual(again.notes.map(n=>n.camera),['Hold','Low dolly']);
    assert.equal(again.copies.length,1);
    const copy=recovered.library.edits.open(p,trim.id);
    assert.equal(shots.origin(p,copy).from,139);
    recovered.library.unpin(p,main);
    assert.throws(()=>shots.active(p,edit,s,scan.stamp),wrong(409));
    assert.throws(()=>shots.duplicate(p,edit,s,{...trim,id:randomUUID()}),wrong(409));
    assert.equal(shots.find(p,edit,s).notes.length,2);
  }finally{recovered.close()}
});


import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {createRecordingEditor} from '../src/edits/render.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
const ff=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function local(t){
  const root=await mkdtemp(join(tmpdir(),'gb-shot-review-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const scratchRoot=join(root,'scratch');
  const libraryFiles=createLibraryFiles({storageDirectory:root});
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const input=color=>['-f','lavfi','-i','color='+color+':s=320x180:r=24:d=1'];
  const {stdout}=await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-threads','1',
    ...['white','orange','red','lime','blue','maroon','yellow','purple'].flatMap(input),
    '-f','lavfi','-i','sine=f=440:r=48000:d=8',
    '-filter_complex',Array.from({length:8},(_,i)=>'['+i+':v]').join('')+'concat=n=8:v=1:a=0[p]',
    '-map','[p]','-map','8:a','-c:v','libx264','-threads','1','-pix_fmt','yuv420p',
    '-c:a','aac','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],
    {windowsHide:true,encoding:'buffer',maxBuffer:1024*1024,timeout:30000});
  const ctx=scene(store,stdout);
  await writeFile(join(root,ctx.main),stdout);
  const editor=createRecordingEditor({scratchRoot,libraryFiles,encode:true});
  const key=randomUUID();
  const server=createStudioServer({store,libraryFiles,recordingEditor:editor,runner:{},accessKey:key}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const closed=once(server,'close');
    server.close();server.closeAllConnections();await closed;
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const home='/studio/projects/'+ctx.p+'/content/recordings/'+ctx.original.id;
  let cookie='';
  const send=(path,data,signed=true,from=origin)=>fetch(origin+path,{redirect:'manual',method:data?'POST':'GET',
    body:data?new URLSearchParams(data):undefined,headers:{Origin:from,cookie:signed?cookie:''}});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,home,send,base:home+'/shots',key,origin,store,root,scratchRoot,editor};
}

test('a private shot review samples only the source window, explains its cuts and exports no dialogue',
  {skip:!ff,timeout:45000},async t=>{
  const {base,send,other,p,scan,shots,original,store,scratchRoot,root,main}=await local(t);
  assert.equal((await send(base,undefined,false)).status,303);
  assert.equal((await send(base,scan,false)).status,401);
  assert.equal((await send(base,scan,true,'https://other.invalid')).status,403);
  assert.equal((await send(base,{...scan,report:'spoof'})).status,400);
  assert.equal((await send(base,{...scan,to:'193'})).status,400);
  assert.equal((await send(base,{...scan,mode:'manual',marks:'179 132'})).status,400);
  const link=base+'/'+scan.id;
  const first=await send(base,scan);
  assert.equal(first.status,303);
  assert.equal(first.headers.get('location'),link);
  assert.equal((await send(base,scan)).headers.get('location'),link);
  assert.equal(shots.history(p,original.id).length,1);
  assert.equal((await send(link.replace(p,other))).status,404);
  const result=shots.find(p,original.id,scan.id);
  // The test muxer starts the primary track two frames after audio.
  assert.equal(Math.round(24*result.report.videoStart),2);
  assert.deepEqual(result.report.rows.map(r=>r.from),[120,144,168]);
  const newId=randomUUID();
  assert.equal((await send(base,{...scan,id:newId,mode:'manual',marks:'140 161'})).status,303);
  const custom=shots.find(p,original.id,newId);
  assert.deepEqual(custom.report.rows.map(r=>r.from),[120,140,161]);
  assert.equal(custom.report.rows[1].basis,'Creator');
  const compare={stamp:scan.stamp,frame:'144',side:'tail',count:'3'};
  assert.equal((await send(link+'/frames')).status,405);
  assert.equal((await send(link+'/frames',compare,false)).status,401);
  assert.equal((await send(link+'/frames',compare,true,'https://other.invalid')).status,403);
  assert.equal((await send(link+'/frames',{...compare,frame:'143'})).status,400);
  assert.equal((await send(link+'/frames',{...compare,stamp:'wrong'})).status,409);
  const exact=await send(link+'/frames',compare);
  assert.equal(exact.status,200);
  assert.match(exact.headers.get('Cache-Control'),/no-store/);
  assert.equal(exact.headers.get('Content-Type'),'application/octet-stream');
  const pixels=Buffer.from(await exact.arrayBuffer());
  const size=352*198*4;
  assert.equal(pixels.length,size*4);
  assert.ok(pixels[0]>95&&pixels[1]<35&&pixels[2]<35);
  assert.ok(pixels[size]>215&&pixels[size+1]>210&&pixels[size+2]<35);
  assert.deepEqual(pixels.subarray(size,2*size),pixels.subarray(3*size));
  const fields={id:randomUUID(),stamp:scan.stamp,frame:'144',prior:'',camera:'Fixed',
    transition:'Cut',note:'Watch the PRIVATE line <script>run()</script>'};
  assert.equal((await send(link+'/direct',fields)).headers.get('location'),link+'#frame-144');
  const html=await (await send(link)).text();
  assert.doesNotMatch(html,/<script>run/);
  assert.match(html,/PRIVATE line &lt;script&gt;/);
  assert.equal((await send(link+'/table')).status,405);
  const file=await send(link+'/table',{stamp:scan.stamp});
  const download=await file.text();
  assert.match(file.headers.get('content-disposition'),/attachment/);
  assert.doesNotMatch(download,/PRIVATE|\\.mp4|Please stay/);
  assert.ok(![scan.stamp,p,original.id,main].some(v=>download.includes(v)));
  assert.equal(JSON.parse(download).shots.length,3);
  assert.deepEqual(await readdir(scratchRoot),[]);
  await writeFile(join(root,main),'changed');
  const change={id:randomUUID(),stamp:scan.stamp,frame:'144',side:'tail',count:'3',review:'trim'};
  assert.equal((await send(link+'/copy',change)).status,409);
  assert.equal(shots.find(p,original.id,scan.id).copies.length,0);
  store.library.unpin(p,main);
  assert.equal((await send(link+'/table',{stamp:scan.stamp})).status,409);
  assert.equal((await send(base,{...scan,id:randomUUID()})).status,409);
});


test('on a phone the director marks a shot, checks both joins, saves a private copy and compares the printed cuts',
  {skip:!ff||!chrome,timeout:85000},async t=>{
  const {origin,key,p,home,base,edits,original,editor,store}=await local(t);
  await editor.render({edits,projectId:p,id:original.id,stamp:original.stamp,check(){}});
  const {chromium}=await import('playwright-core');
  const b=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>b.close());
  const ui=await b.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(7000);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  const el=s=>ui.locator(s);
  await ui.goto(origin+home);
  await el('a[href="'+base+'"]').first().tap();
  await el('[data-run-scan]').tap();
  await el('[data-shot-list]').waitFor();
  const url=ui.url(),id=url.split('/').at(-1);
  assert.equal(await el('[data-pick]').count(),3);
  await el('[data-pick="144"]').tap();
  await el('[data-pictures][data-ready="144"]').waitFor();
  assert.equal(await el('[data-source]').evaluate(n=>n.controls),false);
  await el('[data-controls]').tap();
  assert.equal(await el('[data-source]').evaluate(n=>n.controls),true);
  await el('[data-controls]').tap();
  assert.match(await el('[data-listen]').innerText(),/brighter/);
  const colorAt=async key=>el('[data-still="'+key+'"]').evaluate(n=>[...n.getContext('2d').getImageData(50,40,1,1).data]);
  const end=await colorAt('left'),start=await colorAt('right');
  assert.ok(end[0]>95&&end[1]<30&&end[2]<30,'outgoing should be maroon');
  assert.ok(start[0]>215&&start[1]>210&&start[2]<35,'incoming should be yellow');
  await el('[data-direct] summary').tap();
  await el('[data-note-form] [name=camera]').fill('Hold still');
  await el('[data-note-form] [name=transition]').fill('Match on the light');
  await el('[data-note-form] [name=note]').fill('Private view of the lamp');
  await el('[data-save-note]').tap();
  await el('[data-saved-note]').waitFor();
  assert.equal(await el('[data-saved-note]').innerText().then(s=>s.includes('Private view')),true);
  await el('[data-trim] [name=count]').fill('5');
  await el('[data-trim] [name=side]').selectOption('tail');
  await el('[data-pictures][data-ready="144"][data-cut="139-144"]').waitFor();
  await el('[data-frames]').tap();
  await el('[data-pictures][data-checked="true"][data-cut="139-144"]').waitFor();
  const exactEnd=await colorAt('left'),exactStart=await colorAt('right');
  assert.ok(exactEnd[0]>95&&exactEnd[1]<30&&exactEnd[2]<30);
  assert.ok(exactStart[0]>215&&exactStart[1]>210&&exactStart[2]<35);
  assert.equal(await el('[data-frame="trim-left"]').textContent(),'138');
  assert.equal(await el('[data-frame="trim-right"]').textContent(),'144');
  await el('[data-join]').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));
  await ui.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const buried=await ui.evaluate(()=>{
    const button=document.querySelector('.gb-coach').getBoundingClientRect();
    return [...document.querySelectorAll('[data-trim-note],[data-image-note]')].some(node=>{
      const r=node.getBoundingClientRect();
      return r.left<button.right&&r.right>button.left&&r.top<button.bottom&&r.bottom>button.top;
    });
  });
  assert.equal(buried,false);
  assert.match(await el('[data-trim-note]').innerText(),/1 timed/);
  assert.equal(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  await el('[data-trim] [name=review]').check();
  await el('[data-trim] [name=count]').fill('4');
  assert.equal(await el('[data-trim] [name=review]').isChecked(),false);
  assert.equal(await el('[data-pictures][data-checked]').count(),0);
  await el('[data-trim] [name=review]').check();
  await el('[data-save-trim]').tap();
  await el('[data-source-review]').waitFor();
  const [copy]=edits.copies(p,original.id);
  assert.equal(edits.open(p,copy.id).edit.length,68);
  assert.equal(edits.open(p,original.id).edit.length,72);
  await el('#print form[action$="/render"] input[type=checkbox]').check();
  await el('#print form[action$="/render"] button').tap();
  await el('[data-play-join=A]').waitFor();
  await el('[data-play-join=A]').tap();
  await ui.waitForFunction(()=>!document.querySelectorAll('.ed-players video')[0].paused);
  await el('[data-play-join=B]').tap();
  await ui.waitForFunction(()=>!document.querySelectorAll('.ed-players video')[1].paused);
  assert.match(await el('[data-note]').innerText(),/140|144/);
  await el('[data-source-review] a').first().click();
  await el('[data-shot-list]').waitFor();
  await el('[data-shot-crew]').tap();
  await el('[data-reference-crew]').tap();
  assert.match(await el('#lc-text').inputValue(),/Continuity editor/i);
  assert.doesNotMatch(await el('#lc-text').inputValue(),/PRIVATE|Private view|Please stay/);
  assert.equal(store.missions.list(p,4).length,0);
  assert.equal(edits.shots.find(p,original.id,id).copies.length,1);
  assert.deepEqual(errors,[]);
});
