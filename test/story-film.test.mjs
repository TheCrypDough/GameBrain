import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,readdir,writeFile} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {filmOutcomes} from '../src/film-outcomes.mjs';
import {sceneExample,rubric} from '../src/story-lab/scene.mjs';
import {filmPlan,filmCaptions,filmScore,filmStamp} from '../src/story-lab/film.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const enabled=!!chrome&&process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const invalid=status=>e=>e.status===status;
const approve=()=>({id:randomUUID(),prior:null,answers:Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds'])),
  note:'Internal note',decision:'approve'});
const scene=(changes={})=>({...sceneExample,prose:'Private prose',want:'Keep to the channel',secret:'Interview notes',...changes});
const draft=changes=>({id:randomUUID(),parent:null,fact:null,scene:scene(changes)});
const start=store=>store.createProject({title:'Lanterns',media:'film',creator:'Studio',description:'An original signal.'});
const shot={reveal:9,handoff:26,reaction:17,payoff:29,film:'right'};
function prepare(store,p,changes=shot){
  const id=store.storyLab.save(p,draft(changes)).id;
  const review=approve();
  return store.storyLab.review(p,id,review);
}
async function folder(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-film-print-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  return dir;
}

test('four shots use the selected film cut only, with exact boundaries, matching subtitles and no private notes',()=>{
  const sceneA=scene({...shot,line:'Two <chimes> & one.\n\n00:12 --> 00:31'});
  const film=filmPlan(sceneA);
  assert.deepEqual(film.shots.map(s=>[s.stage,s.start,s.end]),[
    ['opening',0,9],['reveal',9,26],['reaction',26,43],['payoff',43,72]]);
  assert.equal(film.shots[3].line,sceneA.rightLater);
  assert.equal(film.frames,72);
  assert.equal(film.fps,24);
  assert.doesNotMatch(JSON.stringify(film),/Interview notes|Private prose|Keep to the channel|Lift the bar|Wind floods|harbor lamp is exposed|old signal again/);
  const vtt=filmCaptions(film);
  assert.equal(vtt.split(' --> ').length,5);
  assert.ok(vtt.startsWith('WEBVTT\n\n'));
  assert.match(vtt,/00:00:00\.375 --> 00:00:01\.083/);
  assert.match(vtt,/00:00:03\.000/);
  assert.ok(vtt.includes('&lt;chimes&gt; &amp; one.'));
  assert.doesNotMatch(vtt,/\n\n00:12/);
  const other=filmPlan({...sceneA,secret:'Old thought',leftReply:'Another unused line',reminder:'Changed recovery'});
  assert.equal(filmStamp(other),filmStamp(film));
  assert.notEqual(filmStamp(filmPlan({...sceneA,film:'left'})),filmStamp(film));
  assert.equal(film.canPlace,true);
  assert.equal(filmPlan(scene({reveal:2})).canPlace,false);
  assert.throws(()=>filmPlan(scene({handoff:10})),invalid(400));
});

test('score sample counts and end fades follow the cut even on very short shots',()=>{
  for(const data of [scene(),scene(shot),scene({reveal:1,handoff:12,reaction:12,payoff:12})]){
    const plan=filmPlan(data);
    const pcm=filmScore(plan);
    assert.ok(pcm instanceof Int16Array);
    assert.equal(pcm.length,plan.frames*2000);
    assert.equal(pcm.at(-1),0);
    assert.equal(hash(pcm),hash(filmScore(plan)));
    for(const part of plan.shots){
      const samples=pcm.slice(part.start*2000,part.end*2000);
      assert.ok(samples.some(n=>Math.abs(n)>350));
      assert.ok(samples.every(n=>Math.abs(n)<32000));
    }
  }
  assert.notEqual(hash(filmScore(filmPlan(scene()))),hash(filmScore(filmPlan(scene({film:'right'})))));
});

test('a disabled printer and an occupied printer both fail before saving anything',async t=>{
  const root=await folder(t);
  const key=randomUUID(),plan=filmPlan(scene(shot));
  const printer=createFilmPrinter({scratchRoot:root,browser:chrome,enabled:false});
  assert.equal(printer.ready,false);
  assert.equal(printer.progress(key),null);
  const intent={key,plan,check(){throw Error('disabled')},save(){throw Error('unreachable')}};
  await assert.rejects(printer.print(intent),invalid(409));
  const isolated=createFilmPrinter({scratchRoot:root,browser:join(root,'no-browser'),enabled:true});
  assert.equal(isAbsolute(join(root,'no-browser')),true);
  const onceStarted=isolated.print({...intent,check(){}});
  assert.ok(isolated.progress(key));
  assert.equal(isolated.progress(randomUUID()),null);
  await assert.rejects(isolated.print(intent),invalid(409));
  await assert.rejects(onceStarted,invalid(409));
  assert.deepEqual(await readdir(root),[]);
  assert.equal(isolated.progress(key),null);
});

test('local rendering checks exact 24 fps video, score, branch, long captions and shutdown on stale approval',
  {skip:!enabled,timeout:150000},async t=>{
  const root=await folder(t);
  const key=randomUUID();
  const printer=createFilmPrinter({scratchRoot:root,browser:chrome,enabled:true});
  assert.equal(printer.ready,true);
  for(const style of ['door','cards']){
    const plan=filmPlan(scene({...shot,style,
      line:'<button>Private?</button> '.repeat(5),clue:'吹'.repeat(135),rightLater:'W'.repeat(220)}));
    let checked=0;
    const output=await printer.print({key,plan,check(){checked++},async save(file,report){
      const media=await inspectMedia(file.path);
      assert.equal(media.streams[0].frameCount,72);
      assert.equal(media.streams[0].width,1280);
      assert.equal(media.streams[0].height,720);
      assert.equal(media.streams[1].sampleRate,48000);
      assert.equal(report.stamp,filmStamp(plan));
      assert.equal(report.frames,72);
      assert.equal(report.branch,'right');
      assert.equal(report.status,'verified');
      assert.equal(report.closed,true);
      assert.ok(report.elapsed>0);
      assert.ok(report.runtime.length>0);
      assert.doesNotMatch(JSON.stringify(report),/Interview|\\.exe|[pP]rivate|[Ss]tudio\\.invalid/);
      assert.equal(printer.progress(key).done,72);
      const bytes=await readFile(file.path);
      assert.equal(bytes.length,report.bytes);
      return hash(bytes);
    }});
    assert.match(output,/^[a-f0-9]{64}$/);
    assert.ok(checked>=4);
    assert.deepEqual(await readdir(root),[]);
  }
  let aborted=false;
  await assert.rejects(printer.print({key,plan:filmPlan(scene(shot)),check(){
    if(printer.progress(key).done>5){aborted=true;throw Error('stop')}
  },save(){assert.fail('Approval went stale before saving')}}),invalid(409));
  assert.ok(aborted);
  assert.deepEqual(await readdir(root),[]);
  assert.equal(printer.progress(key),null);
});

function receipt(take,extra={}){
  const plan=filmPlan(take.scene);
  return {version:1,status:'verified',closed:true,elapsed:1200,runtime:'Chromium 159.0',budget:100800,stamp:filmStamp(plan),
    frames:plan.frames,fps:24,branch:take.scene.film,bytes:3400,...extra};
}
const snapshot=()=>({id:randomUUID(),kind:'video',preview:'video/mp4',filename:'story-film.mp4',size:3400,sha256:'c'.repeat(64)});
test('a print is bound to its current approval, pins once, and fills four placements without trampling the original board',t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const p=start(store),other=start(store);
  const lab=store.storyLab,take=prepare(store,p);
  const key=take.id,approval=take.reviews[0].id,report=receipt(take);
  const commit=(more={},id=approval)=>lab.print(p,key,id,snapshot(),{...report,...more});
  assert.throws(()=>lab.print(other,key,approval,snapshot(),report),invalid(404));
  assert.throws(()=>commit({frames:70}),invalid(409));
  assert.throws(()=>commit({stamp:'0'.repeat(64)}),invalid(409));
  assert.throws(()=>commit({closed:false}),invalid(409));
  assert.throws(()=>commit({},randomUUID()),invalid(409));
  assert.throws(()=>lab.place(p,key,approval),invalid(409));
  const first=commit();
  assert.deepEqual(commit(),first);
  assert.equal(store.library.details(first.assetId).versions.length,1);
  const current=lab.open(p,key);
  assert.equal(current.print.versionId,first.versionId);
  assert.deepEqual(current.print.report,report);
  assert.equal(current.print.pinned,true);
  const original=lab.board(p,key);
  const board=lab.place(p,key,approval);
  assert.equal(board.id,original.id);
  assert.equal(board.version,2);
  assert.deepEqual(lab.place(p,key,approval),board);
  store.library.unpin(p,first.versionId);
  assert.throws(()=>lab.place(p,key,approval),invalid(409));
  assert.equal(lab.open(p,key).print.pinned,false);
  const one=store.storyboards.get(p,board.id,1).shots;
  const placed=store.storyboards.get(p,board.id,2).shots;
  assert.ok(one.every(s=>!s.video));
  assert.deepEqual(one.map(s=>s.id),placed.map(s=>s.id));
  assert.ok(placed.every(s=>s.video.id===first.versionId));
  assert.deepEqual(placed.map(s=>[s.video.start,s.video.end]),[[0,375],[375,1083],[1083,1792],[1792,3000]]);
  assert.equal(lab.open(p,key).print.boardVersion,2);
  lab.review(p,key,{...approve(),decision:'revise',prior:approval});
  assert.throws(()=>commit(),invalid(409));
  assert.throws(()=>lab.place(p,key,approval),invalid(409));
  assert.equal(lab.open(p,key).print.review,approval);
  assert.equal(store.storyboards.get(p,board.id).version,2);
  const flash=prepare(store,p,{...shot,reveal:2});
  lab.print(p,flash.id,flash.reviews[0].id,snapshot(),receipt(flash));
  assert.throws(()=>lab.place(p,flash.id,flash.reviews[0].id),invalid(409));
  assert.equal(lab.open(p,flash.id).board,null);
});

test('schema 120 upgrades in place. A print reopens with its pinned film, take and shot links',async t=>{
  const path=join(await folder(t),'studio.sqlite');
  const original=openStudio(path),p=start(original),take=prepare(original,p);
  const id=take.id,review=take.reviews[0].id;
  original.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE beat_film; PRAGMA user_version=120;');
  db.close();
  const upgrade=openStudio(path);
  const film=upgrade.storyLab.print(p,id,review,snapshot(),receipt(take));
  const board=upgrade.storyLab.place(p,id,review);
  upgrade.close();
  const final=openStudio(path);
  try{
    const again=final.storyLab.open(p,id);
    assert.equal(again.print.versionId,film.versionId);
    assert.equal(again.print.boardVersion,2);
    assert.equal(again.board.id,board.id);
    const edits=final.library.edits;
    const input={title:'Story pass',main:film.versionId,from:0,to:72,fps:24,format:'landscape'};
    const print=edits.save(p,{...input,id:randomUUID()});
    assert.deepEqual(edits.shots.sourcePlan(p,print),[0,9,26,43]);
    const pass=edits.shots.prepare(p,print.id,{id:randomUUID(),stamp:print.stamp,mode:'plan',from:'9',to:'44'});
    assert.deepEqual(pass.cuts,[{frame:26,basis:'Film plan'},{frame:43,basis:'Film plan'}]);
    const converted=edits.save(p,{...input,id:randomUUID(),fps:30});
    assert.equal(edits.shots.sourcePlan(p,converted),null);
    assert.ok(studioSchemaVersion>=121);
  }finally{final.close()}
});

async function launch(t,options={}){
  const dir=await mkdtemp(join(tmpdir(),'gb-film-print-')),store=openStudio(join(dir,'studio.sqlite'));
  const p=start(store),other=start(store),lab=store.storyLab;
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const scratchRoot=join(dir,'work');
  const filmPrinter=options.worker||createFilmPrinter({scratchRoot,browser:chrome,enabled:options.enabled});
  const key=randomUUID();
  const webBuilds=createWebBuilds({storageDirectory:join(dir,'builds')});
  const server=createStudioServer({store,libraryFiles,webBuilds,runner:{},accessKey:key,filmPrinter}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();await done;store.close();
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port,root='/studio/projects/'+p;
  const home=root+'/story-lab';
  let cookie='';
  const send=(url,fields,auth=true,from=origin)=>fetch(origin+url,{method:fields?'POST':'GET',
    headers:{cookie:auth?cookie:'',Origin:from},redirect:'manual',body:fields&&new URLSearchParams(fields)});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {store,p,other,origin,key,home,root,lab,send,dir,filmPrinter,webBuilds};
}

test('an approved take builds both outcomes as one private playable movie with its own review link',async t=>{
  const cuts=[];
  const worker={ready:true,progress:()=>null,async print({plan,range,check,save}){
    check();
    const {start,end}=range;
    cuts.push([plan.branch,start,end,range.offset,range.total]);
    const path=join(dir,'clip-'+cuts.length+'.mp4');
    const data=Buffer.from('0000ftyp'+plan.branch+'-'.repeat(cuts.length*100));
    await writeFile(path,data);
    return save({path},{version:1,closed:true,status:'verified',stamp:filmStamp(plan),
      frames:end-start,start,end,fps:24,branch:plan.branch,bytes:data.length});
  }};
  const {dir,p,other,root,store,lab,webBuilds,send,home}=await launch(t,{worker});
  const take=prepare(store,p,{...shot,film:'right',title:'The last <boat>',
    reminder:'</script><script>alert("story")</script> & silence.'}),url=home+'/'+take.id;
  const path=url+'/playable',data={review:take.reviews[0].id};
  assert.equal((await send(path,data,false)).status,401);
  assert.equal((await send(path,data,true,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(path.replace(p,other),data)).status,404);
  assert.equal((await send(path,{...data,branch:'left'})).status,400);
  assert.equal((await send(path,{review:randomUUID()})).status,409);
  assert.equal((await send(path)).status,405);
  assert.match(await (await send(url)).text(),/Make playable movie/);
  assert.equal(cuts.length,0);
  const response=await send(path,data);
  assert.equal(response.status,303);
  const location=response.headers.get('location'),revision=location.split('/').at(-2);
  assert.equal(location,root+'/revisions/'+revision+'/play');
  const desk=()=>store.storyMovies.desk(p,revision);
  assert.deepEqual(desk(),{path:'/story-lab/'+take.id,version:1});
  assert.equal(store.storyMovies.desk(other,revision),undefined);
  assert.equal(store.storyMovies.desk(p,randomUUID()),undefined);
  const signed=await (await send(location)).text();
  assert.ok(signed.includes('href="'+url+'">Open take 1</a>'));
  assert.doesNotMatch(signed,/Return to frame|no longer current/);
  const guest=await send(location,undefined,false);
  assert.notEqual(guest.status,200);
  assert.doesNotMatch(await guest.text(),/data-source-desk|Open take/);
  assert.deepEqual(cuts,[['right',0,26,0,118],['left',26,72,26,118],['right',26,72,72,118]]);
  const {build}=store.revisionWebBuild(p,revision);
  assert.equal(build.playableFilm.scenes,3);
  assert.deepEqual(build.playableFilm.sourceRenders,[]);
  await webBuilds.verify(build);
  const paths=await filmOutcomes(build,webBuilds);
  assert.deepEqual([...paths.keys()],['s1-s2','s1-s3','s1-s3-wait']);
  assert.equal(paths.get('s1-s2').reference.action,take.scene.left);
  assert.equal(paths.get('s1-s3').reference.action,take.scene.right);
  assert.equal(paths.get('s1-s3-wait').to.sha256,paths.get('s1-s3').to.sha256);
  const player=await readFile(join(dir,'builds',build.id,'index.html'),'utf8');
  for(const secret of [p,take.id,data.review,take.scene.prose,take.scene.secret,'Internal note'])assert.ok(!player.includes(secret));
  assert.doesNotMatch(player,/<boat>/);
  const download=location+'/export?format=html';
  assert.equal((await send(download,undefined,false)).status,401);
  const single=await send(download);
  assert.equal(single.status,200);
  assert.equal(single.headers.get('content-type'),'application/octet-stream');
  const packed=await single.text();
  assert.match(packed,/default-src 'none'; media-src blob:/);
  assert.ok(!packed.includes('src="player.js"'));
  for(const secret of [p,take.id,data.review,take.scene.prose,take.scene.secret,'Internal note','<script>alert'])
    assert.ok(!packed.includes(secret));
  assert.ok(packed.includes((await readFile(join(dir,'builds',build.id,'player.js'),'utf8')).replaceAll('\r\n','\n')));
  const embedded=[...packed.matchAll(/<script type="application\/octet-stream" data-media="([^"]+)">([^<]+)<\/script>/gu)];
  assert.equal(embedded.length,3);
  for(const [,name,body] of embedded){
    const file=build.files.find(f=>f.path===name);
    assert.equal(hash(Buffer.from(body,'base64')),file.sha256);
  }
  const stored=JSON.parse(packed.match(/<script type="application\/json" id="film">([^<]+)</u)[1]);
  assert.equal(stored.scenes[0].pictureText.afterSkip,take.scene.reminder);
  assert.equal(stored.scenes[0].pictureText.cues[1].start,9);
  assert.equal(stored.scenes[1].pictureText.cues[1].start,17);
  assert.equal(stored.scenes[2].pictureText.cues[1].line,take.scene.rightLater);
  assert.ok(!stored.scenes[2].pictureText.afterSkip);

  assert.equal((await send(path,data)).headers.get('location'),location);
  assert.equal(cuts.length,3);
  assert.ok((await (await send(url)).text()).includes(location));
  assert.equal(lab.open(p,take.id).print,null);
  const again=lab.review(p,take.id,{...approve(),prior:data.review});
  assert.equal((await send(path,data)).status,409);
  assert.equal(cuts.length,3);
  const second=await send(path,{review:again.reviews[0].id});
  assert.equal(second.status,303);
  assert.notEqual(second.headers.get('location'),location);
  assert.deepEqual(desk(),{path:'/story-lab/'+take.id,version:1,changed:'take'});
  assert.match(await (await send(location)).text(),/original approval is no longer current/);
  const fresh=second.headers.get('location').split('/').at(-2);
  assert.equal(store.storyMovies.desk(p,fresh).changed,undefined);
  await webBuilds.verify(build);
  assert.equal(await (await send(download)).text(),packed);
  const db=new DatabaseSync(join(dir,'studio.sqlite'));
  try{
    const change=db.prepare(`UPDATE revision_web_build SET build=json_set(build,'$.playableFilm.studioSource',?) WHERE revision_id=?`);
    // An older build can have no return target. A valid later decision
    // cannot substitute for this film's original review either.
    for(const target of [null,'cut.invalid',store.revisionWebBuild(p,fresh).build.playableFilm.studioSource]){
      change.run(target,revision);
      assert.equal(desk(),undefined);
      const legacy=await send(location);
      assert.equal(legacy.status,200);
      assert.doesNotMatch(await legacy.text(),/data-source-desk/);
      assert.equal(await (await send(download)).text(),packed);
    }
  }finally{db.close()}
  const clip=build.files.find(f=>f.path.endsWith('.mp4'));
  await writeFile(join(dir,'builds',build.id,clip.path),Buffer.alloc(clip.bytes+1));
  assert.equal((await send(download)).status,409);
});

test('a changed approval during the second clip cancels the whole playable movie',async t=>{
  let cuts=0;
  const worker={ready:true,async print({plan,range,check,save}){
    check();
    if(++cuts===2){
      lab.review(p,take.id,{...approve(),prior:take.reviews[0].id});
      check();
      assert.fail('Stale work cannot continue');
    }
    const path=join(dir,'opening.mp4'),data=Buffer.from('0000ftyp'+'A'.repeat(128));
    await writeFile(path,data);
    return save({path},{version:1,closed:true,status:'verified',stamp:filmStamp(plan),
      frames:range.end-range.start,start:range.start,end:range.end,fps:24,branch:plan.branch,bytes:data.length});
  }};
  const {store,lab,p,dir,home,send}=await launch(t,{worker}),take=prepare(store,p);
  assert.equal((await send(home+'/'+take.id+'/playable',{review:take.reviews[0].id})).status,409);
  assert.equal(cuts,2);
  assert.ok(!(await readdir(dir)).includes('builds'));
  assert.equal(lab.open(p,take.id).print,null);
});

test('printing is never triggered by read, wrong scope, a retired approval or a cross-origin form',async t=>{
  const {store,p,other,lab,home,send}=await launch(t);
  const take=prepare(store,p),url=home+'/'+take.id;
  const data={review:take.reviews[0].id};
  assert.equal((await send(url+'/render',data,false)).status,401);
  assert.equal((await send(url+'/render',data,true,'https://wrong.invalid')).status,403);
  assert.equal((await send(url+'/render')).status,405);
  assert.equal((await send(url+'/render',{...data,file:'unexpected'})).status,400);
  assert.equal((await send(url+'/render',data)).status,409);
  assert.equal((await send(url+'/captions')).status,409);
  assert.equal((await send(url+'/progress',undefined,false)).status,303);
  assert.equal((await send(url.replace(p,other)+'/render',data)).status,404);
  assert.equal((await send(url+'/place',data)).status,409);
  assert.doesNotMatch(await (await send(url)).text(),/data-print-film/);
  lab.review(p,take.id,{...approve(),prior:data.review,decision:'revise'});
  assert.equal((await send(url+'/render',data)).status,409);
  assert.equal(lab.open(p,take.id).print,null);
});

test('a new take while rendering rolls the file back and preserves the proposal',async t=>{
  let invalidate,calls=0;
  const worker={ready:true,progress:()=>null,async print({save,plan}){
    calls++;
    assert.doesNotMatch(JSON.stringify(plan),/Interview|Private|Wind floods/);
    invalidate();
    const data=Buffer.alloc(3400);
    const path=join(dir,'clock.mp4');
    await writeFile(path,data);
    return save({path,filename:'story-film.mp4'},receipt(take));
  }};
  const {store,p,lab,home,send,dir}=await launch(t,{worker});
  const take=prepare(store,p),url=home+'/'+take.id,review=take.reviews[0].id;
  invalidate=()=>lab.save(p,{...draft(shot),parent:take.id});
  const transfer=await send(url+'/render',{review});
  assert.equal(transfer.status,409);
  assert.equal(calls,1);
  assert.equal(lab.open(p,take.id).print,null);
  assert.equal(lab.list(p)[0].version,2);
  assert.deepEqual(await readdir(join(dir,'library')).catch(e=>e.code==='ENOENT'?[]:Promise.reject(e)),[]);
});

test('a directed location renders the approved film choice and carries exact shot boundaries into both editors',
  {skip:!enabled,timeout:180000},async t=>{
  const {store,p,lab,home,send,dir}=await launch(t,{enabled:true});
  const original=prepare(store,p,{...shot,style:'cards'});
  const take=lab.direct(p,original.id,{id:randomUUID(),source:'tide',control:'3',left:'4',right:'2',light:'sunset',event:'ferries'});
  const path=home+'/'+take.id;
  assert.equal((await send(path+'/render',{review:original.reviews[0].id})).status,409);
  const author=approve();
  lab.review(p,take.id,author);
  const response=await send(path+'/render',{review:author.id});
  assert.equal(response.status,303,(await response.text()).slice(-450));
  const current=lab.open(p,take.id);
  const film=current.print;
  assert.equal(film.report.frames,72);
  assert.equal(film.report.branch,'right');
  assert.equal(film.report.stamp,filmStamp(filmPlan(take.scene,take.location)));
  assert.notEqual(film.report.stamp,filmStamp(filmPlan(take.scene)));
  const captions=await (await send(path+'/captions')).text();
  assert.ok(captions.includes(take.scene.rightLater));
  assert.ok(!captions.includes(take.scene.leftLater));
  const edits=store.library.edits;
  const cut=edits.save(p,{title:'On location',id:randomUUID(),main:film.versionId,from:0,to:72,fps:24,format:'landscape'});
  assert.deepEqual(edits.shots.sourcePlan(p,cut),[0,9,26,43]);
  const pass=edits.shots.prepare(p,cut.id,{id:randomUUID(),stamp:cut.stamp,mode:'plan',from:'9',to:'44'});
  assert.deepEqual(pass.cuts.map(c=>c.frame),[26,43]);
  assert.equal((await send(path+'/place',{review:author.id})).status,303);
  const board=lab.open(p,take.id).board;
  assert.match(store.storyboards.get(p,board.id,2).shots[2].notes,/school boat returns/u);
  assert.deepEqual(store.storyboards.get(p,board.id,2).shots.map(s=>s.video.id),Array(4).fill(film.versionId));
  assert.deepEqual(await readdir(join(dir,'work')),[]);
});

test('Stop rendering on a phone disconnects the movie and cannot save a late result',{skip:!chrome,timeout:30000},async t=>{
  const begun=Promise.withResolvers(),cancelled=Promise.withResolvers();
  const worker={
    ready:true,
    progress:()=>({done:10,total:118}),
    async print({check}){
      begun.resolve();
      for(let i=0;i<120;i++){
        await new Promise(resolve=>setTimeout(resolve,50));
        try{check()}catch(error){cancelled.resolve(error.status);throw error}
      }
      throw Error('No cancellation');
    }
  };
  const {key,p,store,origin,home}=await launch(t,{worker}),take=prepare(store,p);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:812},hasTouch:true});
  ui.setDefaultTimeout(8000);
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+home+'/'+take.id);
  await ui.locator('[data-make-movie]').tap();
  await begun.promise;
  await ui.locator('[data-print-movie] progress[value="10"]').waitFor();
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await ui.locator('[data-stop-movie]').tap();
  assert.equal(await cancelled.promise,409);
  assert.equal(await ui.locator('[data-make-movie]').isEnabled(),true);
  assert.match(await ui.locator('[data-print-movie] p').innerText(),/Stop requested/);
  assert.equal(store.projectDetails(p).revisions.length,0);
});

test('a phone renders a playable movie and can choose, replay or let the film run through',{skip:!enabled,timeout:150000},async t=>{
  const {store,p,home,dir,root,send,origin,key,webBuilds}=await launch(t,{enabled:true});
  const take=prepare(store,p,{...shot,style:'cards',film:'left'}),url=home+'/'+take.id;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  ui.setDefaultTimeout(13000);
  const errors=[];
  ui.on('pageerror',error=>errors.push(error.message));
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+url);
  const progress=ui.waitForResponse(r=>r.url().endsWith('/movie-progress')&&r.ok());
  await ui.locator('[data-make-movie]').tap();
  await progress;
  await ui.waitForURL('**/revisions/*/play',{timeout:85000});
  const revisions=store.projectDetails(p).revisions;
  assert.equal(revisions.length,1);
  const path=root+'/revisions/'+revisions[0].id;
  assert.equal(ui.url(),origin+path+'/play');
  assert.equal((await send(path+'/play',undefined,false)).headers.get('location'),'/studio/sign-in');
  assert.equal(store.catalog().length,0);
  const {build}=store.revisionWebBuild(p,revisions[0].id);
  const paths=await filmOutcomes(build,webBuilds);
  assert.deepEqual([...paths.keys()],['s1-s2','s1-s2-wait','s1-s3']);
  const video=(await Promise.all(build.files.filter(f=>f.path.endsWith('.mp4')).map(f=>
    inspectMedia(join(dir,'builds',build.id,f.path),{formatWhitelist:'mov'})))).map(v=>v.streams);
  assert.deepEqual(video.map(([v])=>v.frameCount).sort((a,b)=>a-b),[26,46,46]);
  assert.ok(video.every(([v,a])=>v.frameRate==='24/1'&&v.codec==='h264'&&a.codec==='aac'));
  assert.notEqual(paths.get('s1-s2').to.sha256,paths.get('s1-s3').to.sha256);
  const link=await ui.getByRole('link',{name:'Download offline movie'}).getAttribute('href');
  assert.equal(link,path+'/play/export?format=html');
  const film=ui.frameLocator('iframe'),btn=name=>film.getByRole('button',{name,exact:true});
  await film.locator('#untimed').check();
  await btn('Start film').tap();
  for(const [choice,id] of [[take.scene.left,'s2'],[take.scene.right,'s3'],[null,'s2']]){
    if(choice)await btn(choice).tap();
    else await film.locator('#choice-timer:visible').waitFor();
    await film.locator('#screen[data-scene="'+id+'"]').waitFor();
    await btn('Start over').waitFor();
    if(choice){
      if(id==='s3')await film.locator('#untimed').uncheck();
      await btn('Start over').tap();
    }
  }
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const exported=await send(link);
  assert.equal(exported.status,200);
  const file=join(dir,'private-movie.html');
  await writeFile(file,Buffer.from(await exported.arrayBuffer()));
  const offline=await browser.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true,offline:true});
  offline.setDefaultTimeout(9000);
  const urlToOpen=pathToFileURL(file).href;
  offline.on('pageerror',error=>errors.push(error.message));
  offline.on('request',r=>{if(r.url()!==urlToOpen&&!r.url().startsWith('blob:'))errors.push(r.url())});
  await offline.goto(urlToOpen);
  const el=selector=>offline.locator(selector);
  await el('#untimed').check();
  await el('#start-film').tap();
  await el('video').evaluate(v=>v.pause());
  await el('#skip-opening').tap();
  await el('#decision:visible').waitFor();
  assert.equal(await el('#picture-text p').textContent(),take.scene.reminder);
  assert.equal(await el('#picture-text strong').textContent(),take.scene.clue);
  assert.equal(await el('#skip-opening').isVisible(),false);
  assert.equal(await el('#choice-timer').isVisible(),false);
  assert.ok(await offline.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await offline.getByRole('button',{name:take.scene.right,exact:true}).tap();
  await offline.getByRole('button',{name:'Start over'}).waitFor();
  assert.equal(await el('#picture-text p').textContent(),take.scene.rightLater);
  assert.equal(await el('#picture-text strong').textContent(),'');
  await offline.getByRole('button',{name:'Start over'}).tap();
  await el('#decision:visible').waitFor();
  assert.equal(await el('#picture-text p').textContent(),take.scene.line);
  assert.equal(await el('#picture-text strong').textContent(),take.scene.clue);
  assert.ok(await el('video').evaluate(v=>v.ended&&!v.error&&v.src.startsWith('blob:')));
  await offline.close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(await readdir(join(dir,'work')),[]);
});

test('a phone can render a reviewed take on the host, play it, download captions and place the shots',
  {skip:!enabled,timeout:120000},async t=>{
  const {store,p,lab,home,send,origin,key,dir,root}=await launch(t,{enabled:true});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  const take=prepare(store,p),url=home+'/'+take.id,review=take.reviews[0].id;
  const el=selector=>page.locator(selector);
  await page.goto(origin+url);
  assert.equal(await el('[data-film-output]').count(),0);
  await el('[data-print-film] button').scrollIntoViewIfNeeded();
  const sawProgress=page.waitForResponse(r=>r.url().endsWith('/progress')&&r.ok());
  await el('[data-print-film] button').tap();
  await sawProgress;
  await el('[data-film-output] video').waitFor({timeout:50000});
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  const film=lab.open(p,take.id).print;
  assert.ok(film.pinned);
  assert.equal(film.report.frames,72);
  const video=el('[data-film-output] video');
  await video.evaluate(v=>{v.muted=true;return v.play()});
  await page.waitForFunction(()=>document.querySelector('[data-film-output] video').currentTime>.1);
  assert.ok(Math.abs(await video.evaluate(v=>v.duration)-3)<.03);
  const file='/studio/library/assets/'+film.assetId+'/versions/'+film.versionId;
  const download=await send(file+'/download');
  assert.equal(download.status,200);
  assert.equal(hash(Buffer.from(await download.arrayBuffer())),film.sha256);
  const captions=await send(url+'/captions');
  assert.equal(captions.status,200);
  assert.equal(await captions.text(),filmCaptions(filmPlan(take.scene)));
  assert.deepEqual(await readdir(join(dir,'work')),[]);
  assert.equal((await send(url+'/render',{review})).status,303);
  assert.equal(lab.open(p,take.id).print.versionId,film.versionId);
  assert.deepEqual(await readdir(join(dir,'library')),[film.versionId]);
  await el('[data-film-frame="43"]').scrollIntoViewIfNeeded();
  await el('[data-film-frame="43"]').tap();
  await page.waitForFunction(()=>{const v=document.querySelector('[data-film-output] video');return v.paused&&!v.seeking&&Math.floor(v.currentTime*24)===43});
  assert.equal(await el('[data-quote]:visible').innerText(),take.scene.rightLater);
  assert.equal(await el('[data-film-frame][aria-pressed=true]').getAttribute('data-film-frame'),'43');
  assert.ok(await el('[data-film-frame]').evaluateAll(items=>items.every(i=>i.clientHeight<=60)));
  await el('a[href="'+root+'/content/recordings?source='+film.versionId+'"]').click();
  await el('[data-recording-editor]').waitFor();
  await page.waitForFunction(()=>document.querySelector('[name="to"]').value==='72');
  assert.equal(await el('[name="main"]').inputValue(),film.versionId);
  assert.equal(await el('[name="fps"]').inputValue(),'24');
  await page.goto(origin+url);
  await el('[data-place-film] button').scrollIntoViewIfNeeded();
  await el('[data-place-film] button').tap();
  await page.waitForURL('**/content/storyboards/*/2');
  const current=lab.open(p,take.id);
  const placed=store.storyboards.get(p,current.board.id,2);
  assert.deepEqual(placed.shots.map(s=>s.video.id),Array(4).fill(film.versionId));
  assert.equal(placed.shots[3].video.end,3000);
  await page.goto(origin+url);
  assert.ok(await el('a[href$="/'+current.board.id+'/2"]').count());
  assert.equal(await el('[data-place-film]').count(),0);
  assert.deepEqual(errors,[]);
  lab.review(p,take.id,{...approve(),prior:review,decision:'revise'});
  assert.equal((await send(url+'/captions')).status,409);
  assert.equal((await send(url+'/place',{review})).status,409);
});
