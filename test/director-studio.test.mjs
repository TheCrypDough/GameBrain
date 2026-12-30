import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {readFile,mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {sceneExample,rubric} from '../src/story-lab/scene.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {readSequence,locateNote,practice} from '../src/director/sequence.mjs';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {createStudioServer} from '../src/studio-server.mjs';

const original=await readFile(new URL('../fixtures/film/director/sequence.json',import.meta.url));
const expected=JSON.parse(await readFile(new URL('../fixtures/film/director/return.json',import.meta.url)));
const changed=edit=>{
  const value=JSON.parse(original);
  edit(value);
  return Buffer.from(JSON.stringify(value));
};
const status=code=>e=>e.status===code;
const project=(s,media='film')=>s.createProject({creator:'Private owner',title:'A hidden project',media,description:'Do not copy'});


async function host(t,disk=false,movie=false){
  const root=await mkdtemp(join(tmpdir(),'gb-director-preview-'));
  const file=disk?join(root,'studio.sqlite'):':memory:';
  const s=openStudio(file),p=project(s),q=project(s,'game'),key=uuid();
  const files=createLibraryFiles({storageDirectory:join(root,'library')});
  const webBuilds=createWebBuilds({storageDirectory:join(root,'web-builds')});
  const filmPrinter=createFilmPrinter({browser:browser||join(root,'browser'),enabled:true,scratchRoot:join(root,'scratch')});
  const server=createStudioServer({store:s,accessKey:key,runner:{},...(movie&&{libraryFiles:files,webBuilds,filmPrinter})}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();
    server.closeAllConnections();
    await done;
    s.close();
    await rm(root,{recursive:true,force:true});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+p+'/content/director';
  let cookie='';
  const call=(path,fields,auth=true,from=origin)=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,Cookie:auth?cookie:''},
    ...(fields?{method:'POST',body:fields instanceof FormData?fields:new URLSearchParams(fields)}:{})});
  cookie=(await call('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,root,file,base,origin,key,call,files,webBuilds};
}

test('the exact UTF-8 snapshot and source placement determine the note frame',async()=>{
  assert.deepEqual(await practice('r04'),original);
  const source=readSequence(original);
  assert.equal(source.sha256,expected.sha256);
  assert.deepEqual(source.shots.map(x=>[x.start,x.end]),[[0,48],[48,120],[120,156]]);
  assert.equal(locateNote(source,expected),127);
  const latest=readSequence(await practice('r05'));
  assert.equal(latest.shots[0].placement,expected.placement);
  assert.throws(()=>locateNote(latest,expected));
  assert.equal(locateNote(latest,{...expected,revision:'r05',sha256:latest.sha256}),7);
  for(const patch of [{placement:'plc_j4r'},{shot:'sh_p7d'},{offset:-1},{offset:36},{offset:1.1},{offset:'7'},
    {sha256:'0'.repeat(64)},{revision:'r05'}])assert.throws(()=>locateNote(source,{...expected,...patch}));
  const tiny=readSequence(changed(v=>v.placements.forEach(p=>p.frames=1)));
  assert.deepEqual(tiny.shots.map(x=>[x.startMs,x.endMs]),[[0,42],[42,83],[83,125]]);
  assert.equal(tiny.frames,3);
  assert.throws(()=>readSequence(Buffer.alloc(65537)),status(413));
  for(const bad of [Buffer.from(original.toString().replaceAll('\n','\r\n')),
    Buffer.from('\ufeff'+original),Buffer.from([0xff,0xfe]),Buffer.from('{}'),Buffer.from('null'),Buffer.from('[]'),Buffer.from('!'),
    Buffer.from(original.toString().replace('"revision":','"revi\\u0073ion":"r33","revision":')),
    Buffer.from(original.toString().replace('The lift','The \\ud800 lift')),
    ...[v=>v.placements=[],v=>v.placements.push(v.placements[0]),v=>v.placements[1].filename='private.jpg',
      v=>v.placements=Array.from({length:13},(_,i)=>({...v.placements[0],placement:'one_'+i})),
      v=>v.approved=true,v=>v.revision='../other',v=>v.format='portrait',v=>v.project=null,
      v=>v.fps.numerator=25,v=>v.fps.source='camera',v=>v.schema='director.sequence/2',
      v=>v.placements[0].frames=1.1,v=>v.placements[1].frames=1441,v=>v.placements[0].frames=0,
      v=>v.placements[0].title='t'.repeat(81),v=>v.placements[0].picture='p'.repeat(381),
      v=>v.placements[0].sound='s'.repeat(241),v=>v.placements[1].sound=null,
      v=>v.placements[1].picture='\0',v=>v.placements[1].shot='folder/name'].map(changed)])
    assert.throws(()=>readSequence(bad),status(400));
});

test('practice and upload respect sessions, reject extra fields and leave projects untouched',async t=>{
  const {s,p,q,base,call}=await host(t);
  const data=new FormData();
  data.append('sequence',new File([original],'no-source-name.json'));
  const page=await call(base+'/preview',data);
  assert.equal(page.status,200);
  assert.equal(page.headers.get('cache-control'),'no-store');
  const preview=await page.text();
  assert.doesNotMatch(preview,/no-source-name|data-dr-accept|data-dr-return/u);
  assert.match(preview,/data-dr-mark/u);
  assert.equal((await call(base+'/preview',data,false)).status,401);
  assert.equal((await call(base+'/preview',data,true,'https://other.invalid')).status,403);
  assert.equal((await call(base.replace(p,uuid())+'/r04')).status,404);
  assert.equal((await call(base.replace(p,q)+'/r05')).status,200);
  assert.equal((await call(base+'/r05?note=old')).status,400);
  data.append('private','no');
  assert.equal((await call(base+'/preview',data)).status,400);
  for(const path of ['/accept','/'+uuid()+'/note']){
    assert.equal((await call(base+path,{text:'test'})).status,404);
  }
  const lesson=await call(base+'/practice');
  assert.equal(lesson.status,200);
  assert.match(lesson.headers.get('content-disposition'),/^attachment/u);
  const html=await lesson.text();
  assert.ok(!html.includes(p));
  assert.doesNotMatch(html,/A hidden project|\/studio\/|Private owner|Do not copy/u);
  assert.deepEqual(s.storyboards.list(p),[]);
  assert.deepEqual(s.storyboards.list(q),[]);
  assert.deepEqual(s.missions.list(p,10),[]);
});

// Minimal synthetic receipt columns from the external Director host. The
// Studio under test must never create or update these tables itself.
async function linkedBoard({s,p,file}){
  const b=s.storyboards;
  const id=b.create(p,{requestId:uuid(),title:'A lift',format:'landscape',intent:'Choose a frame.'});
  const originalTake=readSequence(original);
  const ids=originalTake.shots.map(()=>uuid());
  originalTake.shots.forEach((x,i)=>b.update(p,id,'add',ids[i],{expected:String(i+1),
    title:x.title,picture:x.picture,notes:x.sound,stillId:'',videoId:''}));
  const take=b.get(p,id);
  assert.equal(s.directorTiming(p,take),undefined);
  const db=new DatabaseSync(file);
  const revision=take.version;
  db.exec(`CREATE TABLE director_bridge_project (source_project,project_id);
    CREATE TABLE director_bridge_sequence (board_id,source_project,source_sequence,board_token);
    CREATE TABLE director_bridge_snapshot (board_id,revision,sha256,native_version,source,version_token,review_token);
    CREATE TABLE director_bridge_placement (board_id,placement,shot,native_id);
    CREATE TABLE director_bridge_review (note,board_id,revision,brief_id,message)`);
  const n=expected;
  const insert=(table,...args)=>db.prepare('INSERT INTO '+table+' VALUES ('+args.map(()=>'?').join(',')+')').run(...args);
  insert('director_bridge_project',n.project,p);
  insert('director_bridge_sequence',id,n.project,n.sequence,n.storyboard);
  insert('director_bridge_snapshot',id,n.revision,n.sha256,revision,original.toString(),n.version,n.review);
  originalTake.shots.forEach((x,i)=>insert('director_bridge_placement',id,x.placement,x.shot,ids[i]));
  const brief=uuid();
  db.prepare('INSERT INTO project_brief(id,project_id,body,created_at) VALUES (?,?,?,?)').run(
    brief,p,`Director storyboard v${revision} · source frame 127 (zero-based)\n${n.text}`,new Date().toISOString());
  insert('director_bridge_review',n.note,id,n.revision,brief,JSON.stringify(n));
  b.update(p,id,'up',ids[2],{expected:String(revision)});
  b.update(p,id,'up',ids[2],{expected:String(revision+1)});
  const next=await practice('r05');
  insert('director_bridge_snapshot',id,'r05',readSequence(next).sha256,revision+2,next.toString(),'new_version','new_review');
  db.close();
  return {take,id,revision};
}

function savedScene(s,p){
  const scene={
    ...sceneExample,title:'The second bell',style:'cards',
    prose:'The lift stopped between floors. I held my thumb above the brass button. The bell rang before I touched it.',
    actor:'Ada, the night porter',want:'Find out who else has a key to the lift.',
    secret:'She has kept a letter meant for the missing operator.',
    pov:'Ada can hear the bell. She cannot see who pressed it.',voice:'First person. Very short sentences.',
    turn:'Suspicion to resolve',bridge:'A bell rings before she can signal.',
    theme:'How do you answer a stranger?',opening:'The lift has stopped between floors.',
    picture:'The doors begin to part.',sound:'A single bell.',reveal:48,handoff:128,
    clue:'The bell rang before Ada touched the button.',line:'Someone beat me to it.',
    reminder:'The bell rang by itself. Someone else can signal this lift.',echo:'One ring from the shaft.',
    left:'Answer with two rings',leftReply:'A small hand reaches through the opening.',leftValue:'The courier hears the reply.',
    leftLater:'A courier slips an envelope under the door.',
    right:'Hold the doors open',rightReply:'The empty shaft is lit from below.',rightValue:'Ada sees the ladder.',
    rightLater:'A missing rung explains the operator’s limp.'
  };
  const first=uuid(),decision=uuid(),review=uuid();
  const body=scene.prose+'\n\nDo not share this note.\n\n'+scene.prose;
  s.manuscript.save(p,{id:first,parent:null,title:'The night porter',body});
  s.manuscript.decide(p,{id:decision,revision:first,prior:null,action:'approve'});
  const take=s.storyLab.save(p,{id:uuid(),scene,parent:null,fact:null,
    passage:{decision,start:body.lastIndexOf(scene.prose),end:body.length}});
  s.storyLab.review(p,take.id,{id:review,prior:null,decision:'approve',note:'The private review.',
    answers:Object.fromEntries(Object.keys(rubric).map(key=>[key,'holds']))});
  return {take:take.id,review,scene,first,decision};
}

test('upgrading a saved chapter and board keeps the original approval and does not invent links',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-passage-upgrade-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
  const file=join(root,'studio.sqlite');
  const s=openStudio(file),p=project(s);
  let scene,board;
  try{
    scene=savedScene(s,p);
    board=await linkedBoard({s,p,file});
  }finally{s.close()}
  const old=new DatabaseSync(file);
  try{old.exec('DROP TABLE director_story_cue; PRAGMA user_version=233')}finally{old.close()}
  const studio=openStudio(file);
  try{
    assert.equal(studio.storyLab.approved(p,scene.take,scene.review).passage.decision,scene.decision);
    const take=studio.storyboards.get(p,board.id,board.revision);
    const {options,saved}=studio.directorCues.choices(p,take,studio.directorTiming(p,take));
    assert.deepEqual(options.map(x=>x.take),[scene.take]);
    assert.deepEqual(saved,[]);
  }finally{studio.close()}
});

test('a cue pins one use of a repeated shot, the selected line and the author approval across edits',async t=>{
  const room=await host(t,true),{s,p,q,call,file}=room;
  const {id,revision,take:board}=await linkedBoard(room);
  const {take,review,first,decision}=savedScene(s,p);
  const {revision:source,sha256,placement,shot,offset}=expected;
  const data={id:uuid(),take,review,board:id,version:revision,revision:source,sha256,placement,shot,offset,
    native:board.shots[2].id,frame:127};
  const cues=s.directorCues;
  const path='/studio/projects/'+p+'/story-lab/director-cue';
  assert.equal((await call(path,{data:JSON.stringify(data)},false)).status,401);
  for(const bad of [{review:uuid()},{version:revision+2},{revision:'r05'},{sha256:'0'.repeat(64)},{placement:'plc_k8q'},
    {offset:36},{offset:7.1},{frame:7},{native:board.shots[0].id},{shot:'sh_p7d'},{note:'private'}])
    assert.throws(()=>cues.save(p,{...data,...bad}));
  const link=cues.save(p,data);
  assert.equal(link.id,data.id);
  assert.equal(cues.save(p,{...data,id:uuid()}).id,link.id);
  assert.throws(()=>cues.save(q,data));
  assert.throws(()=>cues.open(q,link.id),status(404));
  assert.equal(link.index,2);
  assert.equal(link.frame,127);
  assert.equal(link.notes[0].body,expected.text);
  assert.equal(link.take.passage.revision,first);
  assert.equal(link.current,true);
  assert.equal(cues.forTake(p,take).length,1);
  assert.equal(cues.forTake(q,take).length,0);
  const latest=s.storyboards.get(p,id);
  assert.equal(cues.choices(p,latest,s.directorTiming(p,latest)).saved.length,0);
  s.manuscript.decide(p,{id:uuid(),revision:first,prior:decision,action:'withdraw'});
  assert.equal(cues.open(p,link.id).current,false);
  assert.throws(()=>cues.save(p,{...data,id:uuid(),offset:5,frame:125}));
  assert.equal(cues.choices(p,board,s.directorTiming(p,board)).options.length,0);
  const db=new DatabaseSync(file);
  db.prepare('UPDATE director_bridge_snapshot SET sha256=? WHERE revision=?').run('0'.repeat(64),'r04');
  db.close();
  assert.throws(()=>cues.open(p,link.id),status(409));
  assert.ok(s.storyLab.open(p,take));
});

test('only an exact imported version and complete review receipt show a note, with no second writer',async t=>{
  const room=await host(t,true);
  const {s,p,q,base,call,file}=room;
  const {take,id,revision}=await linkedBoard(room);
  const db=new DatabaseSync(file);
  try{
    const schema=db.prepare('PRAGMA user_version').get().user_version;
    const before=db.prepare('PRAGMA data_version').get().data_version;
    const path=base.replace('/director','/storyboards/')+id+'/';
    const first=await (await call(path+revision)).text();
    assert.match(first,/data-dr-jump="127"/u);
    assert.ok(first.includes(expected.text));
    assert.ok(!first.includes(expected.review));
    assert.equal(s.directorTiming(q,take),undefined);
    const local=await (await call(path+(revision+1))).text();
    assert.ok(local.includes(path+revision+'#director-timing'));
    assert.doesNotMatch(local,/data-dr-jump|data-director-player/u);
    const newer=await (await call(path+(revision+2))).text();
    assert.match(newer,/Doors open · 7</u);
    assert.doesNotMatch(newer,/data-dr-jump/u);
    assert.equal(db.prepare('PRAGMA data_version').get().data_version,before);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,schema);
    for(const patch of [{review:'other'},{version:'v80'},{shot:'no'},{offset:36},{offset:8},{note:'bogus'},
      {text:'wrong'},{placement:'plc_k8q'},{revision:'r05'},{project:'other'},{local:'secret'}]){
      db.prepare('UPDATE director_bridge_review SET message=?').run(JSON.stringify({...expected,...patch}));
      assert.deepEqual(s.directorTiming(p,take).notes,[]);
    }
    db.prepare('UPDATE director_bridge_review SET message=?').run(JSON.stringify(expected));
    db.prepare('UPDATE project_brief SET project_id=?').run(q);
    assert.deepEqual(s.directorTiming(p,take).notes,[]);
    db.prepare('UPDATE director_bridge_snapshot SET source=source||?').run(' ');
    assert.equal(s.directorTiming(p,take),undefined);
    db.prepare('UPDATE director_bridge_snapshot SET source=? WHERE revision=?').run(original.toString(),expected.revision);
    db.prepare('UPDATE director_bridge_placement SET native_id=? WHERE placement=?').run(uuid(),expected.placement);
    assert.equal(s.directorTiming(p,take),undefined);
    db.exec('DROP TABLE director_bridge_project');
    assert.equal((await call(path+revision)).status,200);
    assert.equal(s.directorTiming(p,take),undefined);
  }finally{db.close()}
});


const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function movieHost(t){
  const room=await host(t,true,true);
  const {s,p}=room;
  const {id:board,take:originalBoard,revision:version}=await linkedBoard(room);
  const sample=savedScene(s,p);
  function mark(index,offset){
    const sequence=readSequence(original),{placement,shot,start}=sequence.shots[index];
    return s.directorCues.save(p,{id:uuid(),take:sample.take,review:sample.review,board,version,offset,
      revision:expected.revision,sha256:expected.sha256,placement,shot,native:originalBoard.shots[index].id,frame:start+offset});
  }
  const cue=mark(2,7);
  const path='/studio/projects/'+p+'/story-lab/'+cue.id+'/director-cue';
  return {...room,sample,mark,cue,path};
}
const single=(clip,from=0,sound=false)=>({mode:'one',choices:[{placement:null,picture:{clip,from,sound}}]});
const posted=(data,stamp='')=>({data:JSON.stringify(data),stamp});
const videoPin=(s,p,file)=>{
  const pin=s.library.save(null,{title:'South landing',label:'Camera two',rights:'Original'},file);
  s.library.pin(p,pin.assetId,pin.versionId);
  return pin.versionId;
};

test('a Director movie binds a review, each placement and only selected project sources',async t=>{
  const {s,p,q,path,call,cue,mark,sample}=await movieHost(t);
  const movie=s.directorMovies;
  const file={id:uuid(),filename:'landing.mp4',kind:'video',preview:'video/mp4',sha256:'f'.repeat(64),size:4000};
  const clip=videoPin(s,p,file);
  const edit=single(clip,12),prepare=data=>movie.prepare(p,cue.id,data);
  const {job}=prepare(edit);
  assert.equal(job.plan.frames,128);
  assert.equal(job.plan.shots[0].clip.sound,false);
  assert.equal(job.plan.shots[0].clip.from,12);
  assert.notEqual(job.stamp,prepare(single(clip,12,true)).job.stamp);
  assert.notEqual(job.stamp,prepare(single(clip,11)).job.stamp);
  assert.doesNotMatch(JSON.stringify(job),/landing|Camera|Do not share|private review/iu);
  assert.equal(movie.prepare(p,mark(0,0).id,edit).job.plan.frames,1);
  const shots={mode:'shots',choices:cue.source.shots.map(({placement},i)=>({placement,picture:{clip,from:2*i,sound:false}}))};
  assert.deepEqual(prepare(shots).job.plan.shots.map(x=>[x.start,x.end]),[[0,48],[48,120],[120,128]]);
  for(const bad of [null,{},single(clip,-1),single(clip,0,'on'),single('https://example.com'),single(uuid()),
    {...edit,path:'private'},{mode:'shots',choices:shots.choices.toReversed()},{...shots,choices:shots.choices.slice(1)}])
    assert.throws(()=>prepare(bad));
  assert.throws(()=>movie.prepare(q,cue.id,edit),status(404));
  assert.equal((await call(path,posted(edit),false)).status,401);
  assert.equal((await call(path,posted(edit,'wrong'))).status,409);
  assert.equal((await call(path,{...posted(edit),extra:'path'})).status,400);
  s.library.unpin(p,clip);
  assert.throws(()=>prepare(edit));
  assert.throws(()=>movie.save(p,cue.id,edit,job.stamp,{}));
  s.manuscript.decide(p,{id:uuid(),revision:sample.first,prior:sample.decision,action:'withdraw'});
  assert.throws(()=>prepare(edit),status(409));
  assert.equal(movie.history(p,cue.id).length,0);
});

const run=promisify(execFile);
async function movieSources({root,files,s,p}){
  const path=join(root,'confidential.mp4');
  await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','testsrc2=s=320x180:r=24:d=6',
    '-f','lavfi','-i','anoisesrc=color=pink:amplitude=0.2:r=48000:seed=28:d=6',
    '-c:v','libx264','-c:a','aac','-metadata','title=private-slates',path]);
  const [{versionId:clip}]=await files.retainGeneratedFiles([{path,filename:'confidential.mp4'}],
    ([file])=>[{versionId:videoPin(s,p,file)}]);
  const image=join(root,'hall.png');
  await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=c=teal:s=320x180','-frames:v','1','-threads','1',image]);
  const [{versionId:still}]=await files.retainGeneratedFiles([{path:image,filename:'hall.png'}],([file])=>{
    const pin=s.library.save(null,{title:'Empty hall',label:'Wide shot',rights:'Original'},file);
    s.library.pin(p,pin.assetId,pin.versionId);
    return [pin];
  });
  return {clip,still};
}

test('a marked Director cut renders once, carries only opted-in sound and plays both ways offline',
  {skip:!browser||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:120000},async t=>{
    const room=await movieHost(t);
    const {origin,key,call,root,path,p,s,cue,sample,webBuilds,mark}=room;
    const {clip,still}=await movieSources(room);
    const check=await call(path,posted(single(clip,20)));
    assert.equal(check.status,409);
    assert.match((await check.json()).error,/cover the whole shot/);
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
    page.setDefaultTimeout(12000);
    const failures=[];
    page.on('pageerror',e=>failures.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(origin+path);
    const el=selector=>page.locator(selector);
    await el('#movie summary').tap();
    await el('[data-dm-mode="shots"]').tap();
    const needsWarning=()=>page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true})));
    assert.equal(await needsWarning(),false);
    const rows=el('.dm-slot');
    assert.equal(await rows.count(),3);
    for(const [i,item] of [clip,still,clip].entries())await rows.nth(i).locator('select').selectOption(item);
    await rows.first().locator('input[type=number]').fill('4');
    await rows.first().locator('input[type=checkbox]').check();
    await rows.last().locator('input[type=number]').fill('96');
    assert.equal(await rows.last().locator('input[type=checkbox]').isChecked(),false);
    await el('[data-dm-mode="one"]').tap();
    assert.equal(await needsWarning(),true);
    await el('[data-dm-mode="shots"]').tap();
    assert.equal(await rows.last().locator('input[type=number]').inputValue(),'96');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('[data-dm-check]').tap();
    await el('[data-dm-make]:visible').waitFor();
    await rows.last().locator('input[type=number]').fill('95');
    assert.equal(await el('[data-dm-make]').isVisible(),false);
    await el('[data-dm-check]').tap();
    await el('[data-dm-make]').tap();
    await page.waitForURL('**/revisions/*/play',{timeout:80000});
    const [row]=s.directorMovies.history(p,cue.id);
    const {build}=s.revisionWebBuild(p,row.id);
    assert.equal(s.catalog().length,0);
    assert.equal(s.storyMovies.desk(p,row.id).frame,127);
    const {decision,start,end}=s.storyLab.open(p,sample.take).passage;
    const progress=s.manuscript.progress(p,sample.first,{decision,start,end},s);
    assert.equal(progress.scenes[0].cues.find(item=>item.id===cue.id).offset,7);
    assert.equal(progress.editions.find(x=>x.id===row.id).sources[0].part,'Director · F127');
    await webBuilds.verify(build);
    assert.equal(await el('[data-source-desk] a').getAttribute('href'),path+'#movie');
    const bodies=await Promise.all(build.files.map(f=>readFile(join(root,'web-builds',build.id,f.path))));
    for(const value of [expected.text,cue.id,cue.source.sha256,clip,still,sample.scene.prose,sample.scene.secret,
      'private-slates','Do not share','confidential.mp4','The private review.',cue.source.shots[2].picture])
      assert.ok(!bodies.some(b=>b.includes(value)));
    const video=build.files.filter(f=>f.path.endsWith('.mp4'));
    assert.equal(video.length,3);
    let film;
    for(const f of video){
      const path=join(root,'web-builds',build.id,f.path);
      const info=await inspectMedia(path,{formatWhitelist:'mov'});
      if(info.streams[0].frameCount===128)film=path;
    }
    assert.ok(film);
    const {stdout}=await run('ffmpeg',['-v','error','-nostdin','-i',film,'-f','s16le','-ar','48000','-ac','1','-'],{encoding:'buffer'});
    assert.ok(stdout.subarray(4800,180000).some(Boolean));
    assert.ok(!stdout.subarray(208000,508000).some(Boolean));
    const file=join(root,'audience.html');
    const download=await call(await page.getByRole('link',{name:'Download offline movie'}).getAttribute('href'));
    assert.equal(download.status,200);
    await writeFile(file,Buffer.from(await download.arrayBuffer()));
    await el('[data-source-desk] a').click();
    await el('[data-dm-reuse]').tap();
    assert.equal(await needsWarning(),false);
    assert.equal(await rows.last().locator('input[type=number]').inputValue(),'95');
    await el('[data-dm-check]').tap();
    await page.waitForURL('**/revisions/'+row.id+'/play');
    assert.equal(s.directorMovies.history(p,cue.id).length,1);
    await page.close();

    const offline=await app.newPage({offline:true,viewport:{width:360,height:812}});
    offline.setDefaultTimeout(14000);
    const url=pathToFileURL(file).href;
    offline.on('pageerror',e=>failures.push(e.message));
    offline.on('request',r=>{if(r.url()!==url&&!r.url().startsWith('blob:'))failures.push('Network request');});
    for(const [side,skip] of [['left',true],['right',false]]){
      await offline.goto(url);
      await offline.locator('#untimed').check();
      await offline.locator('#start-film').click();
      if(skip)await offline.locator('#skip-opening').click();
      await offline.locator('#decision:visible').waitFor();
      assert.equal(await offline.locator('#picture-text p').innerText(),skip?sample.scene.reminder:sample.scene.line);
      await offline.getByRole('button',{name:sample.scene[side],exact:true}).click();
      await offline.getByRole('button',{name:'Start over'}).waitFor();
      assert.equal(await offline.locator('#picture-text p').innerText(),sample.scene[side+'Later']);
    }
    assert.deepEqual(failures,[]);
    const first=mark(0,0);
    const next=path.replace(cue.id,first.id);
    const selection=single(clip,11),ready=await call(next,posted(selection));
    assert.equal(ready.status,200);
    const {stamp}=await ready.json();
    const response=await call(next,posted(selection,stamp));
    assert.equal(response.status,303);
    const [one]=s.directorMovies.history(p,first.id);
    assert.equal(s.storyMovies.desk(p,one.id).frame,0);
    s.library.unpin(p,still);
    assert.equal(s.storyMovies.desk(p,row.id).changed,'film');
    assert.equal(s.storyMovies.desk(p,one.id).changed,undefined);
    assert.equal((await call('/studio/projects/'+p+'/revisions/'+row.id+'/play')).status,200);
    s.manuscript.decide(p,{id:uuid(),revision:sample.first,prior:sample.decision,action:'withdraw'});
    assert.equal(s.storyMovies.desk(p,one.id).changed,'take');
    assert.equal(s.directorMovies.history(p,first.id)[0].selection,undefined);
  });


test('a restored passage and Director mark return control after either watching or skipping',
  {skip:!browser,timeout:60000},async t=>{
    const root=await mkdtemp(join(tmpdir(),'gb-director-link-'));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
    const source=join(root,'original'),archive=join(root,'archive'),restored=join(root,'relocated');
    await mkdir(source);
    const file=join(source,'studio.sqlite');
    const s=openStudio(file),p=project(s);
    let board,revision,sample;
    try{
      ({id:board,revision}=await linkedBoard({s,p,file}));
      sample=savedScene(s,p);
    }finally{s.close()}
    const {take,review,scene}=sample;
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
    page.setDefaultTimeout(9000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const el=q=>page.locator(q);
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    async function visit(dir,run){
      const store=openStudio(join(dir,'studio.sqlite')),key=uuid();
      const server=createStudioServer({store,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
      try{
        await once(server,'listening');
        const origin='http://127.0.0.1:'+server.address().port;
        await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
        await run(origin,store);
      }finally{
        await page.goto('about:blank');
        const closed=once(server,'close');
        server.close();
        server.closeAllConnections();
        await closed;
        store.close();
      }
    }
    const path='/studio/projects/'+p+'/content/storyboards/'+board+'/'+revision;
    let href;
    await visit(source,async origin=>{
      await page.goto(origin+path+'#director-timing');
      await el('[data-dr-jump="127"]').tap();
      await el('[data-dr-mark]').tap();
      await el('[data-link-panel]>summary').tap();
      await el('[data-link-choice]').selectOption(take+'.'+review);
      await el('[data-link-hold]').tap();
      await el('[data-dr-prev]').tap();
      await el('[data-link-save]').tap();
      const anchor=el('[data-link-list] a');
      await anchor.waitFor();
      assert.match(await anchor.textContent(),/Frame 127/);
      href=await anchor.getAttribute('href');
      assert.equal(await el('[data-dr-frame]').inputValue(),'126');
      assert.equal(await el('[data-dr-editor]').getAttribute('data-offset'),'7');
      await fits();
    });
    await backupStudio(source,archive);
    await restoreStudioBackup(archive,restored);
    await visit(restored,async(origin,store)=>{
      assert.equal(store.directorCues.forTake(p,take).length,1);
      await page.goto(origin+href);
      await el('[data-link-play]:enabled').waitFor();
      assert.equal(await el('[data-link-frame]').textContent(),'Frame 127');
      assert.match(await el('[data-link-shot]').textContent(),/Shot 3 · \+7/);
      assert.equal(await el('[data-linked-passage]').textContent(),scene.prose);
      assert.equal(await el('[data-linked-note]').textContent(),expected.text);
      assert.match(await el('.sl-info').textContent(),/Line 5/);
      assert.doesNotMatch(await page.content(),/Do not share this note|The private review/);
      await fits();
      for(const side of ['left','right']){
        const skip=side==='left';
        await el(skip?'[data-link-skip]':'[data-link-play]').tap();
        await el('[data-control]').waitFor();
        assert.equal(await el('[data-line]').textContent(),skip?scene.reminder:scene.line);
        assert.equal(await el('[data-clue]').textContent(),scene.clue);
        await fits();
        await el('[data-choice='+side+']').tap();
        assert.equal(await el('[data-line]').textContent(),scene[side+'Reply']);
        await el('[data-next-beat]').tap();
        assert.equal(await el('[data-line]').textContent(),scene[side+'Later']);
        await el('[data-link-return]').tap();
        assert.equal(await el('[data-link-frame]').textContent(),'Frame 127');
      }
      await el('a[href$="#director-frame-127"]').tap();
      await el('[data-dr-play]:enabled').waitFor();
      assert.equal(await el('[data-dr-frame]').inputValue(),'127');
      await page.goto(origin+'/studio/projects/'+p+'/story-lab/'+take);
      await el('.sl-bookmarks summary').tap();
      assert.equal(await el('.sl-bookmarks a').getAttribute('href'),href);
    });
    assert.deepEqual(errors,[]);
  });

test('the two timing previews leave the note, playhead and focus intact on a phone and desktop',
  {skip:!browser,timeout:90000},async t=>{
    const {p,s,origin,base,key,root,call}=await host(t);
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812}});
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('external request')});
    await page.addInitScript(()=>{
      window.strikes=[];
      const start=OscillatorNode.prototype.start;
      OscillatorNode.prototype.start=function(at){
        if(this.frequency.value===1052)window.strikes.push(Math.round((at-this.context.currentTime)*24));
        return start.call(this,at);
      };
    });
    const el=q=>page.locator(q);
    const fit=async w=>{
      await page.setViewportSize({width:w,height:812});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),w);
    };
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(origin+base.replace('/director','/storyboards'));
    await el('a[href$="/content/director"]').click();
    await el('[data-dr-example]').click();
    await el('[data-dr-door]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    assert.equal(s.storyboards.list(p).length,0);
    for(const width of [320,375,1280]){
      await fit(width);
      const r=await el('[data-dr-door]').boundingBox();
      assert.ok(r.y+r.height<=812,'The two timing controls should be visible at '+width);
      const bell=await el('[data-dr-try]').last().boundingBox();
      assert.ok(bell.y+bell.height<=812,'Both choices should be visible at '+width);
    }
    await fit(375);
    await el('[data-dr-door]').click();
    await el('[data-dr-mark]').click();
    const text=el('[data-dr-editor] textarea');
    await text.fill(expected.text);
    await el('.dr-listen summary').click();
    for(const i of [0,1]){
      const button=el('[data-dr-try]').nth(i);
      await button.click();
      await page.waitForFunction(()=>document.querySelector('[data-dr-result]').textContent==='Back at frame 127.');
      assert.equal(await button.evaluate(b=>document.activeElement===b),true);
      assert.equal(await text.inputValue(),expected.text);
      assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    }
    assert.deepEqual(await page.evaluate(()=>window.strikes),[12,19]);
    await el('[data-dr-frame]').press('ArrowRight');
    assert.equal(await el('[data-dr-editor]').getAttribute('data-offset'),'7');
    await el('[data-dr-move]').click();
    assert.equal(await el('[data-dr-editor]').getAttribute('data-offset'),'8');
    await el('[data-dr-door]').click();
    await el('[data-dr-move]').click();
    await el('[data-dr-cut]').click();
    await el('[data-dr-back]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>window.copied=t}}));
    await el('[data-dr-copy]').click();
    assert.equal(await page.evaluate(()=>window.copied),expected.text);
    assert.deepEqual(s.storyboards.list(p),[]);
    await el('a[href$="/r05"]').click();
    await el('[data-dr-door]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'7');
    assert.equal(await el('[data-dr-jump]').count(),0);
    assert.equal(await text.inputValue(),'');
    const path=join(root,'practice.html');
    await writeFile(path,await (await call(base+'/practice')).text());
    page.removeAllListeners('request');
    page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push('offline network request')});
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(path).href);
    await el('[data-dr-door]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    await el('a[href="#r05"]').click();
    await el('[data-dr-door]').filter({hasText:'Doors open · 7'}).click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'7');
    await fit(320);
    assert.deepEqual(errors,[]);
  });

test('opening a return keeps the exact frame and only reuses the matching link supplied by Director',
  {skip:!browser,timeout:40000},async t=>{
    const room=await host(t,true);
    const {origin,base,key}=room;
    const {take,id,revision}=await linkedBoard(room);
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812}});
    page.setDefaultTimeout(7000);
    const el=q=>page.locator(q);
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    const path=origin+base.replace('/director','/storyboards/')+id+'/'+revision+'#director-timing';
    await page.goto(path);
    await el('[data-dr-jump="127"]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    const link='http://127.0.0.1:3902/#gamebrain/'+expected.sha256+'/'+expected.placement;
    const anchor='#shot-'+take.shots[2].id;
    await el(anchor).evaluate(node=>{
      const a=document.createElement('a');
      a.dataset.directorReview='';
      node.prepend(a);
    });
    for(const url of [link+'x',link.replace(expected.sha256,'aaa'),link.replace('127.0.0.1','other.invalid'),link]){
      await el(anchor+' a[data-director-review]').evaluate((a,url)=>a.href=url,url);
      await el('[data-dr-cut]').click();
      if(await el('[data-dr-mark]').isVisible())await el('[data-dr-mark]').click();
      else await el('[data-dr-move]').click();
      await el('[data-dr-door]').click();
      await el('[data-dr-move]').click();
      assert.equal(await el('[data-dr-return]').getAttribute('href'),url===link?url:null);
    }
    await el('[data-dr-next]').click();
    assert.equal(await el('[data-dr-anchor]').textContent(),'Frame 127 · Shot 3 · Offset 7');
    await el('[data-dr-shot]').first().click();
    await el('[data-dr-move]').click();
    assert.equal(await el('[data-dr-return]').getAttribute('href'),null);
  });

test('an uploaded cue list stays readable without example art or sound, even on one-frame shots',
  {skip:!browser,timeout:55000},async t=>{
    const {p,s,origin,base,key}=await host(t);
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:320,height:812}});
    page.setDefaultTimeout(7000);
    const el=q=>page.locator(q);
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(origin+base);
    const bytes=changed(v=>{
      v.format='9:16';
      v.placements.forEach(x=>x.frames=1);
      v.placements[0].title='X'.repeat(80);
      v.placements[1].sound='🎙 <a>Pause & listen</a>';
    });
    await el('input[name=sequence]').setInputFiles({name:'private-words.json',mimeType:'application/json',buffer:bytes});
    await el('form[action$="/preview"] button').click();
    await el('[data-dr-play]:enabled').waitFor();
    assert.equal(await el('[data-dr-audio],.dr-lift').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    const sizes=await el('[data-dr-title]').evaluate(h=>[h.getBoundingClientRect().bottom,h.closest('.dr-screen').getBoundingClientRect().bottom]);
    assert.ok(sizes[0]<=sizes[1]);
    await el('[data-dr-next]').click();
    assert.ok((await el('[data-dr-sound]').textContent()).includes('<a>Pause & listen</a>'));
    assert.equal(await el('[data-dr-sound] a').count(),0);
    assert.deepEqual(s.storyboards.list(p),[]);
    await el('[data-dr-play]').click();
    await page.waitForFunction(()=>document.querySelector('[data-dr-play]').textContent==='Replay');
    assert.equal(await el('[data-dr-frame]').inputValue(),'2');
    await el('[data-dr-mark]').click();
    assert.equal(await el('[data-dr-editor]').getAttribute('data-offset'),'0');
  });
