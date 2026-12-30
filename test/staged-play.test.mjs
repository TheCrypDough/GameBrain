import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {borrowedHour} from '../src/story-lab/borrowed-hour.mjs';
import {rubric} from '../src/story-lab/scene.mjs';
import {moonBoard} from '../src/moon/study.mjs';
import {firstPlay} from '../src/figure/inside-rules.mjs';
import {cueFor} from '../src/figure/stage-cues.mjs';

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const secret='Private draft only.';
const scene={...borrowedHour,title:'One more train',prose:secret,secret,
  actor:'Nia, the signal keeper',want:'Get the last train out before the line floods.',
  opening:'The last train waits for your signal.',clue:'Your brother is still in the tunnel.',
  line:'If I hold the train, the river could get here first.',reminder:'Signal now, or wait for your brother.',
  left:'Send the train',leftValue:'The train gets through. Your brother misses it.',
  leftReply:'The train pulls away. Someone knocks on the other side of the gate.',
  leftLater:'At the next station the driver hands you a second ticket. Still dry.',
  right:'Hold the gate',rightValue:'Your brother climbs aboard. The line goes under.',
  rightReply:'Your brother pulls himself through the doors. Then the lights go out.',
  rightLater:'All night the passengers pass buckets along the aisle. Your brother takes the first shift.',
  reaction:28,payoff:40};
const answers=Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds']));
function pair({store:s,p},chapter){
  let pin;
  if(chapter){
    const v=s.manuscript.save(p,{id:uuid(),parent:null,title:secret,body:secret+' '+scene.opening});
    pin={decision:uuid(),start:secret.length+1,end:v.body.length};
    s.manuscript.decide(p,{id:pin.decision,revision:v.id,prior:null,action:'approve'});
  }
  const entry={key:uuid(),heading:'EXT. RAIL STATION - SUNSET',body:scene.opening+'\n'+scene.clue,notes:secret,source:pin??null};
  const script=s.screenplays.save(p,{id:uuid(),parent:null,fork:false,title:secret,scenes:[entry]});
  const chosen=s.screenplays.decide(p,{id:uuid(),prior:null,action:'use',revision:script});
  const path=['script',chosen,entry.key,0,entry.body.length].join('.');
  const board=s.chapterFilms.saveShort(p,{...moonBoard,id:uuid(),format:'landscape',
    name1:'Two couriers',name2:'Signal',name3:'Reply',title:scene.title,
    picture1:'Two couriers wait above the platform.',picture2:'A hand goes up.',picture3:'A guard listens for a knock.',
    frames1:'21',frames2:'22',frames3:'24'},path);
  const {plan,source}=s.filmStage.fromBoard(p,'exact.'+board);
  plan.shots[0].frames=32;
  plan.shots[1].move='in';
  plan.b.delay=31;
  plan.cues=[{...cueFor('wind',0,78),volume:22},cueFor('steel',32,78)];
  const stage=s.filmStage.firstScene(p,null,{id:uuid(),partner:'stand-in',plan,board:source.key});
  const play=route=>s.storyLab.save(p,{id:uuid(),parent:null,scene,fact:null,path:route});
  const approve=id=>s.storyLab.review(p,id,{id:uuid(),prior:null,decision:'approve',answers,note:secret}).reviews[0].id;
  const game=play(path);
  return {film:'/studio/projects/'+p+'/actors/'+stage.take+'/stage/'+stage.id,stage,game,board,path,play,approve,pin};
}

test('only matching screenplay choices and ranges are suggested on either desk',async t=>{
  const ctx=await studio(t),{store:s,p,other,send,base}=ctx;
  const {film,stage,game,board,path,play,approve}=pair(ctx,false);
  const otherGame=play(path.replace('.0.','.1.'));
  const otherId=approve(otherGame.id);
  assert.equal(s.screenplays.playStages(p,otherGame.id).length,0);
  assert.deepEqual(s.screenplays.playStages(p,game.id).map(r=>r.id),[stage.id]);
  assert.equal(s.screenplays.playStages(other,game.id).length,0);
  const get=()=>s.screenplays.stagePlays(p,board,s.storyLab).takes;
  assert.equal(get().length,1);
  assert.equal(get()[0].review,null);
  assert.ok(!(await (await send(film)).text()).includes(otherId));
  assert.ok((await (await send(base+'/'+game.id)).text()).includes('data-play-stages'));
  const previous=approve(game.id);
  assert.equal(get()[0].review,previous);
  const next=s.storyLab.save(p,{id:uuid(),parent:game.id,scene,fact:null});
  assert.deepEqual(get().map(r=>[r.id,r.review]),[[next.id,null]]);
  const review=approve(next.id);
  assert.equal(get()[0].review,review);
});

async function renderStudio(t){
  const temp=await mkdtemp(join(tmpdir(),'gb-stage-cut-'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(temp,'media')});
  const webBuilds=createWebBuilds({storageDirectory:join(temp,'builds')});
  const filmPrinter=createFilmPrinter({browser,scratchRoot:join(temp,'print'),enabled:true});
  const context=await studio(t,{libraryFiles,webBuilds,filmPrinter,missionDispatch:false});
  t.after(()=>rm(temp,{recursive:true,force:true,maxRetries:3}));
  return {...context,webBuilds};
}

test('follow the same approved words through an exact stage, private playable cut and branching film',async t=>{
  const ctx=await renderStudio(t),{store:s,p,send}=ctx,root='/studio/projects/'+p;
  const a=pair(ctx,true),b=pair(ctx,false),book=s.manuscript;
  const {revision}=book.passage(p,a.pin);
  const url=root+'/manuscript/'+revision+'/progress?'+new URLSearchParams(a.pin);
  const read=async path=>{
    const response=await send(path);
    assert.equal(response.status,200,path);
    return response.text();
  };
  async function make(path,body){
    const response=await send(path,{data:JSON.stringify({...body,include:true,request:uuid()})});
    const result=await response.json();
    assert.equal(response.status,201,result.error);
    return result.id;
  }
  const cut=({stage,film},label)=>make(film+'/inside',
    {label,settings:firstPlay(s.filmStage.open(p,stage.take,stage.id).plan)});
  const draft=uuid();
  assert.equal(await make(a.film+'/inside?rehearsal=save',{
    id:draft,parent:null,note:'Unsent message',department:'film',
    settings:{...firstPlay(s.filmStage.open(p,a.stage.take,a.stage.id).plan),question:''}
  }),draft);
  const one=await cut(a,'One step'),two=await cut(b,'A private duplicate');
  const rows=[{id:two,left:one,right:null},{id:one,left:null,right:null}];
  const branch=await make(root+'/branching-film',{rows,label:'Both platforms',title:'Two journeys'});
  const html=await read(url);
  assert.ok(html.includes(a.film+'/inside')&&html.includes(a.film+'/inside?revision='+one));
  assert.ok(html.includes(a.film+'/inside?rehearsal='+draft)&&!html.includes('Unsent message'));
  assert.ok(html.includes('Part 2 ·')&&html.includes('branching-film?revision='+branch));
  assert.ok(html.includes('film-stage?board=exact.'+a.board));
  for(const excluded of [b.stage.id,b.board,two,secret+' '+scene.opening,'A private duplicate'])assert.ok(!html.includes(excluded));
  const page=book.progress(p,revision,a.pin,s);
  assert.deepEqual(page.editions.map(v=>v.id),[branch,one]);
  for(const row of page.editions)await read(root+row.edit);
  for(const path of [a.film,a.film+'/inside?revision='+one]){
    const desk=await read(path);
    assert.ok(desk.includes(url.replaceAll('&','&amp;'))&&desk.includes('Script v1'));
    assert.ok(!desk.includes(secret));
  }
  const offline=await read(root+'/revisions/'+branch+'/play/export?format=html');
  for(const id of [one,two,a.board,a.pin.decision,revision])assert.ok(!offline.includes(id));
  const stop=uuid(),decision=uuid();
  book.decide(p,{id:stop,action:'withdraw',prior:a.pin.decision,revision});
  book.decide(p,{id:decision,action:'approve',prior:stop,revision});
  assert.equal(book.progress(p,revision,{...a.pin,decision},s).editions.length,0);
  assert.match(await read(url),/Earlier production choice/);
  assert.match(await read(a.film+'/inside?revision='+one),/Earlier passage/);
});

test('a saved stage movie hands off to a reviewed choice on the edited camera clock',
  {skip:!browser||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:155000},async t=>{
  const context=await renderStudio(t);
  const {store:s,p,base,origin,accessKey,webBuilds,send}=context;
  const {stage,film,game,board,path,play,approve}=pair(context,true);
  const review=approve(game.id);
  const other=play(path.replace('.0.','.1.')),wrong=approve(other.id);
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const at=k=>page.locator('[data-fs-'+k+']');
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+film+'#story-frame-36');
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  assert.ok(await at('pass-link').isHidden());
  assert.equal(await at('time').inputValue(),'37');
  assert.match(await at('clock').textContent(),/Shot 2 \+4/);
  await at('render').tap();
  await at('pass-link').waitFor({timeout:58000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const version=s.filmStage.find(p,stage.take,stage.id).id;
  const cut={board,version,review,frame:36};
  const link=base+'/'+game.id+'/cut?'+new URLSearchParams(cut);
  assert.equal(await at('pass-link').getAttribute('href'),link);
  const open=()=>s.storyMovies.opening(p,game.id,review,cut);
  assert.equal(open().offset,4);
  assert.equal(open().sound,true);
  assert.equal(open().stage.id,stage.id);
  assert.throws(()=>s.storyMovies.opening(p,other.id,wrong,{...cut,review:wrong}));
  assert.throws(()=>s.storyMovies.opening(p,game.id,review,{...cut,frame:78}));
  assert.throws(()=>s.storyMovies.opening(p,game.id,review,{...cut,board:uuid()}));
  await at('play').tap();
  assert.ok(await at('pass-link').isHidden());
  await at('play').tap();
  await page.goto(origin+link);
  const html=await page.textContent('main');
  assert.ok(!html.includes(secret));
  assert.match(html,/Shot 2 · F36 · \+4/u);
  assert.ok((await page.getByRole('link',{name:/Original movie/}).getAttribute('href')).endsWith(film+'#story-frame-36'));
  await page.locator('[data-make-movie]').tap();
  await page.waitForURL('**/revisions/*/play',{timeout:80000});
  const id=page.url().split('/').at(-2);
  const {build}=s.revisionWebBuild(p,id);
  await webBuilds.verify(build);
  const {chapterCut:receipt}=build.playableFilm;
  assert.deepEqual([receipt.shot,receipt.frame,receipt.offset],[2,36,4]);
  assert.equal(s.storyMovies.find(p,game.id,review,cut),id);
  assert.ok(s.storyMovies.desk(p,id).path.includes(version));
  const movie=page.frameLocator('.saved-movie iframe');
  await movie.locator('#untimed').check();
  await movie.locator('#start-film').tap();
  await movie.locator('#skip-opening').tap();
  await movie.getByRole('button',{name:scene.right,exact:true}).tap();
  await movie.getByRole('button',{name:'Start over'}).waitFor();
  assert.deepEqual(errors,[]);
  s.library.unpin(p,version);
  assert.throws(open);
  assert.equal((await send(link)).status,409);
  assert.equal(s.storyMovies.desk(p,id).changed,'film');
  await webBuilds.verify(build);
});

test('bring the cast and look into a vertical board without the old script, sound or camera edits',
  {skip:!browser,timeout:52000},async t=>{
  const context=await studio(t);
  const {store:s,p,origin,accessKey,send,other}=context;
  const {stage}=pair(context,false);
  const {stageProfile}=await import('../src/figure/stage-style.mjs');
  const {cast,plan}=s.filmStage.open(p,stage.take,stage.id);
  const match=s.filmStage.save(p,stage.take,{id:uuid(),partner:cast[1].id,
    plan:{...plan,set:'arcade',light:'frost',style:stageProfile('comic'),gap:143,title:'A private first shot'}});
  const board=s.chapterFilms.saveShort(p,{...moonBoard,id:uuid(),title:'Second scene',
    format:'portrait',frames1:'19',frames2:'26',frames3:'43'});
  const root='/studio/projects/'+p,key='exact.'+board,route=root+'/film-stage?board='+key;
  const value=stage.take+'.'+match;
  const test=url=>send(route+'&match='+url);
  assert.equal((await test('bad')).status,400);
  assert.equal((await test(stage.take+'.'+uuid())).status,404);
  const {source}=s.filmStage.fromBoard(p,key);
  assert.throws(()=>s.filmStage.matched(other,source,value));
  const solo=s.filmStage.firstScene(p,null,{id:uuid(),partner:null,plan:{...plan,shots:plan.shots.slice(0,2)}});
  const single=s.filmStage.matched(p,source,solo.take+'.'+solo.id);
  assert.equal(single.standby,null);
  assert.ok(single.plan.shots.every(v=>v.view!=='b'));
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(13000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const loaded=()=>page.locator('[data-film-stage]:not([inert])').waitFor();
  await page.goto(origin+route);
  await loaded();
  const menu=page.locator('[data-fs-match]');
  await menu.locator('summary').tap();
  await menu.locator('select').selectOption(value);
  await menu.locator('button').tap();
  await page.waitForURL(origin+route+'&match='+value);
  await loaded();
  const setup=await page.locator('[data-film-stage]').evaluate(el=>JSON.parse(el.dataset.filmStage));
  assert.equal(setup.lead.id,cast[0].id);
  assert.equal(setup.partner.id,cast[1].id);
  assert.equal(setup.plan.format,'tall');
  assert.equal(setup.plan.style.source,'comic');
  assert.equal(setup.plan.light,'frost');
  assert.equal(setup.plan.gap,143);
  assert.equal(setup.plan.set,'arcade');
  assert.deepEqual(setup.plan.shots.map(v=>v.frames),[19,26,43]);
  assert.equal(setup.plan.shots[1].move,'fixed');
  assert.equal(setup.plan.b.delay,19);
  for(const field of ['sound','balance','cues','title'])assert.ok(!(field in setup.plan));
  assert.equal(await page.locator('[data-fs-fresh]').getAttribute('href'),route);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(s.filmStage.stagesFor(p,board).length,0);
  await page.locator('[data-fs-save]').tap();
  await page.locator('[data-fs-inside]').waitFor();
  const [saved]=s.filmStage.stagesFor(p,board);
  assert.equal(saved.take,stage.take);
  assert.deepEqual(s.filmStage.open(p,saved.take,saved.id).plan,setup.plan);
  assert.deepEqual(s.filmStage.open(p,stage.take,match).plan.cues,plan.cues);
  assert.deepEqual(errors,[]);
});

test('play two staged performances from the first action through each payoff',
  {skip:!browser||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:183000},async t=>{
  const context=await renderStudio(t);
  const {store:s,p,base,origin,accessKey,webBuilds,send}=context;
  const {stage,game,board,approve,path}=pair(context,true);
  const review=approve(game.id),root='/studio/projects/'+p;
  const print=async scene=>{
    const res=await send(root+'/actors/'+scene.take+'/stage/'+scene.id,{action:'print'});
    assert.ok(res.ok,await res.text());
    return s.filmStage.find(p,scene.take,scene.id).id;
  };
  const version=await print(stage);
  const cut={board,version,review,frame:36};
  const desk=base+'/'+game.id+'/cut';
  const link=desk+'?'+new URLSearchParams(cut);
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+link);
  const panel=page.locator('[data-staged-endings]');
  await panel.locator('summary').tap();
  assert.equal(await panel.locator('[data-block]').count(),2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  async function shoot(arm,lengths){
    const a=arm==='left',side=a?'A':'B';
    const form=panel.locator('[data-block='+side+']');
    if(!a)await form.locator('[name=carry]').uncheck();
    const fields=await form.evaluate(el=>Object.fromEntries(new FormData(el)));
    assert.deepEqual(fields,{...cut,frame:String(cut.frame),request:fields.request,...(a&&{carry:'yes'})});
    const route=await form.getAttribute('action');
    const prepare=await send(route,fields);
    assert.equal(prepare.status,303,await prepare.text());
    const dest=prepare.headers.get('location');
    assert.equal((await send(route,fields)).headers.get('location'),dest);
    assert.equal(new URL(dest,origin).searchParams.get('match'),a?stage.take+'.'+stage.id:null);
    assert.equal((await send(dest)).status,200);
    const key=new URL(dest,origin).searchParams.get('board');
    const {plan,source}=s.filmStage.fromBoard(p,key);
    assert.equal(source.board,fields.request);
    assert.equal(source.cues[2].picture,scene[arm+'Later']);
    assert.ok(!JSON.stringify(source).includes(scene[(a?'right':'left')+'Later']));
    assert.ok(!JSON.stringify(source).includes(secret));
    plan.shots.forEach((shot,i)=>shot.frames=lengths[i]);
    plan.b.delay=lengths[0];
    plan.cues=[cueFor(a?'steel':'rush',lengths[0],lengths.reduce((a,b)=>a+b))];
    const sceneEnd=s.filmStage.firstScene(p,null,{id:uuid(),partner:'stand-in',plan,board:key});
    return print(sceneEnd);
  }
  const endingA=await shoot('left',[9,16,28]);
  const endingB=await shoot('right',[12,21,19]);
  const both={...cut,endingA,endingB};
  const view=v=>s.storyMovies.opening(p,game.id,review,v);
  const opened=view(both);
  assert.deepEqual(opened.endings.map(v=>[v.fromFrame,v.frame,v.frame-v.offset-v.fromFrame]),[[9,52,16],[12,51,21]]);
  assert.throws(()=>view({...cut,endingA:endingB,endingB:endingA}));
  assert.throws(()=>view({...both,review:uuid()}));
  await panel.locator('[data-refresh-stages]').tap();
  const pick=page.locator('[data-pick-stages]');
  await pick.locator('[name=endingA]').selectOption(endingA);
  await pick.locator('[name=endingB]').selectOption(endingB);
  await pick.locator('button').tap();
  await page.locator('[data-selected-endings]').waitFor();
  const left=page.locator('[data-cut-outcome=left]');
  await page.locator('[data-choose-cut=left]').tap();
  await left.locator('video').evaluate(v=>{v.currentTime=0});
  await page.waitForFunction(()=>document.querySelector('[data-cut-outcome=left] video').currentTime>=9/24-.0001);
  await left.locator('video').evaluate(v=>{v.currentTime=25/24});
  await left.locator('[data-payoff]').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('[data-make-movie]').tap();
  await page.waitForURL('**/revisions/*/play',{timeout:80000});
  const id=page.url().split('/').at(-2);
  const {build}=s.revisionWebBuild(p,id);
  await webBuilds.verify(build);
  const res=await send(root+'/revisions/'+id+'/play/export?format=html');
  assert.equal(res.status,200);
  const packed=await res.text();
  for(const hidden of [p,path,secret,board,stage.id,game.id,review,version,endingA,endingB])assert.ok(!packed.includes(hidden));
  const clips=JSON.parse(packed.match(/<script type="application\/json" id="film">([^<]+)</u)[1]).scenes;
  assert.deepEqual(clips.slice(1).map(c=>c.pictureText.cues[1].start),[16,21]);
  assert.equal(s.storyMovies.find(p,game.id,review,both),id);
  assert.ok(s.storyMovies.desk(p,id).path.includes(endingA));
  const movie=page.frameLocator('.saved-movie iframe');
  await movie.locator('#untimed').check();
  await movie.locator('#start-film').tap();
  await movie.locator('#skip-opening').tap();
  await movie.getByRole('button',{name:scene.right,exact:true}).tap();
  await movie.getByRole('button',{name:'Start over'}).waitFor();
  assert.deepEqual(errors,[]);
  s.library.unpin(p,endingA);
  assert.throws(()=>view(both));
  assert.equal(s.storyMovies.desk(p,id).changed,'film');
  assert.equal((await send(desk+'?'+new URLSearchParams(both))).status,409);
  await webBuilds.verify(build);
});
