import test from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openStudio} from '../src/studio-store.mjs';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {auditionSource} from '../src/figure/audition.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {firstOutput} from '../src/production/plan.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

async function production(t){
  const setup=await studio(t);
  const {store,p}=setup;
  const {actors,production}=store;
  const plan=production.save(p,{id:uuid(),parent:null,vision:'Hidden working brief.',
    outputs:[{...firstOutput('book'),name:'The keeper'},
      {...firstOutput('film'),name:'The last crossing',action:'A two-person scene at sunset.'},
      {...firstOutput('game'),name:'The signal islands'}]});
  const [book,film,game]=plan.outputs;
  const movie=production.separate(p,film.id),quest=production.separate(p,game.id);
  const costumes={...defaultFigure,suit:'mantle',motion:'greet',light:'amber',breeze:30,
    fabric:'#076968',trim:'#ffab40',name:'Iris · night watch'};
  const save=(project,data,previous=null)=>actors.save(project,{id:uuid(),previous,design:null,workflow:null,data});
  const take=save(movie,costumes);
  const at=r=>'/studio/projects/'+p+'/production/'+plan.id+'/'+r.id;
  const url=at(game)+'/cast',from=url+'?from='+movie+'&take='+take.id;
  const fields={from:movie,take:take.id,target:quest,name:'The navigator'};
  return {...setup,plan,book,film,game,quest,movie,take,at,save,actors,url,from,fields};
}

test('a take can cross between current pieces once, with separate names and independent versions',async t=>{
  const {store,p,actors,plan,game,quest,movie,take,save,fields,from,url,send}=await production(t);
  const changed=save(movie,{...take.data,name:'Unreleased revision',suit:'orbit'},take.id);
  const response=await send(from);
  assert.equal(response.status,200);
  const source=await response.text();
  assert.match(source,/earlier version/);
  assert.doesNotMatch(source,/Hidden working brief/);
  assert.equal(actors.page(quest).rows.length,0);
  const post=await send(url,fields);
  assert.equal(post.status,303);
  assert.equal(post.headers.get('location'),from+'#use-cast');
  assert.equal((await send(url,fields)).status,303);
  assert.equal((await send(url,{...fields,name:'Another name'})).status,409);
  const view=()=>store.production.cast.view(p,plan.id,game.id,fields);
  const {local}=view();
  assert.equal(actors.page(quest).rows.length,1);
  assert.deepEqual(local.data,{...take.data,name:fields.name});
  assert.deepEqual([local.previous,local.copyOf,local.workflow,local.design,local.credits],[null,null,null,null,[]]);
  const next=save(quest,{...local.data,motion:'run'},local.id);
  assert.equal(view().local.id,local.id);
  assert.equal(view().local.latest,next.id);
  assert.equal(actors.open(movie,take.id).data.name,take.name);
  assert.equal(actors.open(movie,take.id).latest,changed.id);
  assert.equal((await send(url,{...fields,take:changed.id})).status,303);
  assert.equal(actors.page(quest).rows.length,3);
  assert.equal(store.production.work.list(p,game.id).rows.length,0);
});

test('casting rejects outsiders, stale plan or target, tampered requests and unrelated role IDs',async t=>{
  const {store,p,other,actors,plan,game,quest,movie,take,save,fields,from,url,send}=await production(t);
  const stranger=save(other,{...defaultFigure,name:'Hidden outside performance'});
  for(const path of [from+'&take='+take.id,from+'&extra=1',from.replace(movie,other),from.replace(take.id,stranger.id),
    from.replace(movie,quest),from.replace(plan.id,uuid()),from.replace(game.id,uuid()),from+'&before=9',
    '/studio/projects/'+quest+'/levels?piece='+game.id+'&genre=quest&role=ally&performer='+take.id,
    '/studio/projects/'+quest+'/levels?piece='+game.id+'&genre=quest&role=bad&performer='+take.id,
    '/studio/projects/'+movie+'/actors/'+take.id+'/stage?startPiece='+game.id]){
    const res=await send(path);
    assert.ok([400,404,409].includes(res.status),path+' '+res.status);
    assert.doesNotMatch(await res.text(),/Hidden outside performance/);
  }
  for(const change of [{from:other,take:stranger.id},{take:stranger.id},{target:p},{name:' '},{name:'a\nb'},
    {name:'a'.repeat(81)},{data:'forged'},{from:quest}]){
    assert.ok([400,404,409].includes((await send(url,{...fields,...change})).status),JSON.stringify(change));
  }
  assert.ok((await send(url,fields,false)).status>=300);
  assert.equal(actors.page(quest).rows.length,0);
  store.production.save(p,{id:uuid(),parent:plan.id,vision:'New plan',outputs:[{...firstOutput('game'),source:game.id}]});
  assert.equal((await send(url,fields)).status,409);
  assert.equal((await send(from)).status,409);
  assert.equal(actors.page(quest).rows.length,0);
});

test('cast one actor in two projects from a phone, then open the saved scene and quest',{skip:!chrome,timeout:60000},async t=>{
  const {store,p,at,film,movie,game,quest,take,fields,actors,origin,accessKey}=await production(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(8000);
  const el=s=>ui.locator(s),errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  const last=piece=>store.production.work.list(p,piece.id).rows[0];
  const fits=async()=>assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await ui.goto(origin+at(film));
  await el('[data-cast-piece]').tap();
  await el('[data-reel]').waitFor();
  await fits();
  await el('[data-reel]').tap();
  await el('[data-closeup]').tap();
  assert.equal(await el('[data-closeup]').getAttribute('aria-pressed'),'true');
  assert.equal(await el('[data-reel]').textContent(),'Pause');
  await el('[data-cast-lead]').tap();
  const stage=el('[data-film-stage]:not([inert])');
  await stage.waitFor();
  assert.equal(JSON.parse(await stage.getAttribute('data-film-stage')).lead.id,take.id);
  await el('[data-fs-save]').tap();
  await ui.waitForURL('**/actors/*/stage/*');
  assert.equal(store.filmStage.open(movie,take.id,last(film).versionId).cast[0].id,take.id);
  await ui.goto(origin+at(film)+'/cast?take='+take.id);
  await el('.pp-cast-move a').filter({hasText:game.name}).tap();
  const keep=el('[data-cast-keep]');
  await keep.waitFor();
  await fits();
  assert.equal(actors.page(quest).rows.length,0);
  await keep.locator('[name=name]').fill(fields.name);
  await keep.locator('button').tap();
  const gameForm=el('[data-cast-quest]');
  await gameForm.waitFor();
  await fits();
  const local=actors.page(quest).rows[0].id;
  await gameForm.locator('select').selectOption('ally');
  await gameForm.locator('button').tap();
  await el('[data-lv-game]:not([inert])').waitFor();
  assert.equal(await el('[data-q-cast=ally]').inputValue(),local);
  assert.equal(await el('[data-keep-piece]').isChecked(),true);
  await el('[data-lv-save]').tap();
  await el('[data-lv-html]').waitFor();
  assert.deepEqual(store.levels.open(quest,last(game).versionId).questCast,{maker:null,envoy:null,ally:local});
  assert.equal(actors.open(quest,local).data.suit,take.data.suit);
  assert.deepEqual(errors,[]);
});

test('schema 251 gains casting, keeps old performances and recovers only complete copies',t=>{
  const dir=mkdtempSync(join(tmpdir(),'gb-production-cast-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}));
  const file=join(dir,'studio.sqlite');
  let store=openStudio(file),p,plan,game,book,from,take,target;
  try{
    p=store.createProject({title:'Constellation',description:'A production',creator:'Author',media:'content'});
    plan=store.production.save(p,{id:uuid(),parent:null,vision:'One performance',outputs:[firstOutput('book'),firstOutput('game')]});
    [book,game]=plan.outputs;
    from=store.production.separate(p,book.id);
    take=store.actors.save(from,{id:uuid(),previous:null,design:null,workflow:null,data:defaultFigure}).id;
  }finally{store.close()}
  const db=new DatabaseSync(file);
  try{db.exec('DROP TABLE production_cast; PRAGMA user_version=251;')}finally{db.close()}
  const fields={from,take,target:p,name:'An independent role'};
  const keep=()=>store.production.cast.keep(p,plan.id,game.id,fields);
  const row=()=>store.production.cast.view(p,plan.id,game.id,{from,take});
  store=openStudio(file);
  try{
    assert.equal(row().performance.id,take);
    target=store.production.separate(p,game.id);
    assert.throws(keep,/destination/);
    assert.equal(store.actors.page(p).rows.length,0);
    fields.target=target;
  }finally{store.close()}
  function trigger(sql){
    const inspect=new DatabaseSync(file);
    try{inspect.exec(sql)}finally{inspect.close()}
  }
  trigger("CREATE TRIGGER fail_cast BEFORE INSERT ON production_cast BEGIN SELECT RAISE(ABORT, 'interrupted casting'); END;");
  store=openStudio(file);
  try{
    assert.throws(keep,/interrupted casting/);
    assert.equal(store.actors.page(target).rows.length,0);
  }finally{store.close()}
  trigger('DROP TRIGGER fail_cast;');
  let local;
  store=openStudio(file);
  try{local=keep().id}finally{store.close()}
  store=openStudio(file);
  try{
    assert.equal(row().local.id,local);
    assert.equal(keep().id,local);
    assert.equal(store.actors.page(target).rows.length,1);
  }finally{store.close()}
});

test('preview an audition on a phone, fix a gesture and open the untouched take from the team',
  {skip:!chrome,timeout:42000},async t=>{
  const {p,movie,film,game,take,at,store,origin,accessKey,plan:productionPlan}=await production(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(8000);
  const errors=[],el=s=>ui.locator(s);
  ui.on('pageerror',e=>errors.push(e.message));
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await ui.goto(origin+at(film)+'/cast');
  await el('[data-cast-audition]').tap();
  await el('[data-reel]').waitFor();
  const focus=el('select[name=direction]'),note=el('[name=note]');
  await focus.selectOption('own');
  assert.equal(await note.evaluate(el=>el.required),true);
  await note.fill('She needs him to pass without recognizing her.');
  await focus.selectOption('game');
  assert.match(await el('[data-direction-share]').textContent(),/game distance/);
  await el('input[name=gesture]').check();
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('.pp-audition button.action').tap();
  await ui.waitForURL('**/workspace/*');
  const id=ui.url().split('/').at(-1);
  const {plan}=store.workflows.open(movie,id);
  assert.equal(plan.castTake,take.id);
  assert.equal(plan.castPiece,film.id);
  assert.ok(!JSON.stringify(studioWorkReview(store,movie,'workflow.'+id)).includes(film.id));
  assert.match(plan.brief,/without recognizing/);
  assert.equal(plan.locks[0].value,'Wave');
  assert.equal(store.missions.list(movie,1).length,0);
  await el('a[href$="/actors?from='+id+'"]').first().tap();
  await el('[data-ac-fallback]').waitFor({state:'hidden'});
  assert.equal(await el('[data-ac-choose]').count(),0);
  assert.equal(store.actors.page(movie).rows.length,1);
  await el('[data-ac-save]').tap();
  await el('[data-ac-model]').waitFor();
  const local=store.actors.page(movie).rows[0].id;
  assert.equal(store.actors.open(movie,local).copyOf,take.id);
  assert.match(await el('[data-ac-audition]').getAttribute('href'),new RegExp('piece='+film.id+'$'));
  const picker=el('[data-ac-places]'),roles=picker.locator('[data-ac-role]');
  await el('[data-ac-place]').tap();
  assert.ok(await picker.evaluate(node=>node.scrollWidth<=node.clientWidth));
  assert.equal(await roles.first().getAttribute('data-ac-role'),film.id);
  assert.match(await roles.first().textContent(),/Audition piece/);
  assert.equal(await el('[data-ac-place-dirty]').isHidden(),true);
  await ui.keyboard.press('Escape');
  const name=el('[data-actor=name]');
  await name.fill('An unsaved name');
  await el('[data-ac-place]').tap();
  assert.ok(await el('[data-ac-place-dirty]').isVisible());
  const [other]=await Promise.all([ui.context().waitForEvent('page'),el('[data-ac-role="'+game.id+'"]').tap()]);
  await other.waitForURL(origin+at(game)+'/cast?from='+movie+'&take='+local);
  assert.equal(await other.locator('[data-cast-keep] [name=take]').inputValue(),local);
  await other.close();
  await el('[data-ac-close]').tap();
  assert.equal(await name.inputValue(),'An unsaved name');
  await name.fill(store.actors.open(movie,local).name);
  const revised=store.production.save(p,{id:uuid(),parent:productionPlan.id,vision:'Updated.',
    outputs:[{...firstOutput('film'),source:film.id,name:'A new cut'}]});
  await ui.reload();
  await el('[data-ac-place]').tap();
  assert.equal(await roles.count(),1);
  assert.match(await roles.first().textContent(),/A new cut/);
  assert.equal(await roles.first().getAttribute('data-ac-role'),revised.outputs[0].id);
  assert.equal(store.workflows.open(movie,id).plan.castPiece,film.id);
  await el('[data-ac-close]').tap();
  store.production.save(p,{id:uuid(),parent:revised.id,vision:'Separate plans.',outputs:[firstOutput('book')]});
  await ui.reload();
  assert.equal(await el('[data-ac-place]').count(),0);
  assert.doesNotMatch(await el('[data-ac-audition]').getAttribute('href'),/piece=/);
  assert.deepEqual(errors,[]);
});

async function guidance(t){
  const fixture=await production(t);
  const {store,p,other,movie,film,book,take}=fixture;
  const from=store.production.separate(p,book.id);
  const reading=store.manuscript,desk=reading.continuity;
  const body='The fisher takes a silver punch card out of a boot.';
  const draft=reading.save(from,{id:uuid(),parent:null,title:'Unshared chapter title',body});
  const make=(text,medium='all',owner=from,follows=null,active=true,anchor=null)=>{
    const id=desk.save(owner,{id:uuid(),parent:null,medium,name:'Iris at the checkpoint',note:'Private author reasoning',
      guidance:text,kind:follows?'turn':'motive',anchor,follows});
    if(!active)return {id};
    const {review,prior}=desk.desk(owner,id);
    const pick=uuid();
    desk.decide(owner,{id:pick,reference:id,action:'use',review,prior});
    return {id,pick};
  };
  const hero=make('She needs the last ferry to wait.','all',from,null,true,
    {revision:draft.id,start:0,end:body.length,approval:null});
  const cue=make('The second bell means that her sister is safe.','all',from,hero.pick);
  const prose=make('Book words only.','book'),game=make('Game words only.','game');
  const shot=make('Let the reaction happen before the cut.','film');
  const outside=make('An unrelated production.','all',other);
  const own=make('An actor in this project.','film',movie);
  make('Draft words only.','all',from,null,false);
  const direct='/studio/projects/'+movie+'/actors/'+take.id+'/audition';
  const url=direct+'?piece='+film.id;
  const fields={request:uuid(),baseline:auditionSource(take).baseline,direction:'reaction',note:'Watch her eyes.',
    storyProject:from,storyPick:cue.pick};
  const advance=()=>reading.save(from,{id:uuid(),parent:draft.id,title:'An edit',body:'One more line.'});
  return {...fixture,from,hero,cue,direct,url,fields,own,shot,outside,prose,onlyGame:game,advance};
}

test('story guidance stays private until a linked source is chosen and rejects mismatched editions',async t=>{
  const {store,other,movie,direct,url,fields,own,shot,prose,onlyGame,outside,send,from,cue}=await guidance(t);
  const initial=await (await send(url)).text();
  assert.doesNotMatch(initial,/second bell|last ferry to wait|Game words only|Private author reasoning/);
  const response=await send(url+'&guides='+from);
  assert.equal(response.status,200);
  const body=await response.text();
  assert.match(body,/second bell/);
  assert.doesNotMatch(body,/silver punch|Unshared chapter|Private author reasoning|Book words only|Draft words only|unrelated production/);
  for(const path of [url+'&guides='+other,direct+'?guides='+from,url+'&guides='+from+'&guides='+from,url+'&x=1']){
    assert.ok([400,404,409].includes((await send(path)).status));
  }
  for(const bad of [{storyPick:prose.pick},{storyPick:onlyGame.pick},{storyPick:shot.pick,direction:'return'},
    {storyProject:other,storyPick:outside.pick},{storyProject:movie},{storyPick:own.pick},{guidance:'override'}]){
    assert.ok([400,404,409].includes((await send(url,{...fields,...bad})).status),JSON.stringify(bad));
  }
  assert.equal((await send(direct,fields)).status,409);
  assert.equal((await send(direct,{...fields,request:uuid(),storyProject:movie,storyPick:own.pick})).status,303);
  assert.equal((await send(url,{...fields,request:uuid(),direction:'game',storyPick:onlyGame.pick})).status,303);
  const posted=await send(url,fields),work=posted.headers.get('location').split('/').at(-1);
  assert.equal(posted.status,303);
  const payload=studioWorkReview(store,movie,'workflow.'+work);
  assert.match(payload.question,/Author guidance · Shared · Emotional turn · The second bell/);
  assert.doesNotMatch(JSON.stringify(payload),/Iris at the checkpoint|Private author|last ferry|silver punch|Unshared chapter|Game words only/);
  assert.ok(!JSON.stringify(payload).includes(cue.pick));
  assert.equal(store.missions.list(movie,1).length,0);
});

test('a revised chapter blocks a dependent audition at approval and before dispatch without moving an earlier note',async t=>{
  const {store,p,movie,film,book,plan,from,url,fields,send,advance}=await guidance(t);
  const posted=await send(url,fields);
  assert.equal(posted.status,303);
  const path=posted.headers.get('location'),id=path.split('/').at(-1),subject='workflow.'+id;
  const {missions,workflows}=store;
  const draft=studioWorkReview(store,movie,subject);
  const root=mkdtempSync(join(tmpdir(),'gb-audition-'));
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:4}));
  const scopeId=missions.saveScope(movie,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const start=()=>missions.draftCanvasQuestion(movie,{kind:'direct',scopeId,requestId:uuid(),roleIds:draft.crew,
    handoffLead:draft.lead,studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  const queued=start(),waiting=start();
  const approve=id=>missions.authorize(movie,id,'mission',missions.details(movie,id).reviewKey);
  approve(queued);
  const claim=missions.claim(Date.now());
  assert.equal(claim.mission_id,queued);
  assert.equal(missions.dispatchInput(claim).blockedReason,undefined);
  advance();
  assert.match(missions.dispatchInput(claim).blockedReason,/casting reference/);
  assert.throws(()=>approve(waiting),/story note/);
  assert.throws(()=>studioWorkReview(store,movie,subject),{status:409});
  assert.equal((await send(url,fields)).status,409);
  assert.ok(workflows.open(movie,id).revised);
  const page=await (await send(path)).text();
  assert.match(page,/The note or production has changed/);
  assert.match(page,/second bell/);
  assert.doesNotMatch(page,/data-ws-canvas|silver punch/);
  const retry=html=>html.match(/href="([^"]+\/audition[^"]*)">Direct a new audition/)[1];
  assert.equal(retry(page),url);
  const later=store.production.save(p,{id:uuid(),parent:plan.id,vision:'One crew',
    outputs:[{...firstOutput('film'),source:film.id},{...firstOutput('book'),source:book.id}]});
  const reopened=retry(await (await send(path)).text());
  assert.equal(reopened,url.replace(film.id,later.outputs[0].id));
  const refs=await send(reopened+'&guides='+from);
  assert.equal(refs.status,200);
  assert.doesNotMatch(await refs.text(),/second bell/);
  assert.equal(workflows.open(movie,id).plan.castGuide.piece,film.id);
  assert.equal((await send(url,fields)).status,409);
  const tried=await (await send('/studio/projects/'+movie+'/actors?from='+id)).text();
  assert.match(tried,/Earlier guidance/);
  assert.match(tried,/second bell/);
});

test('choose guidance from a linked book on a phone and see exactly what the crew can use',
  {skip:!chrome,timeout:45000},async t=>{
  const {store,movie,origin,accessKey,cue,from,shot,url,onlyGame}=await guidance(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(8500);
  const el=s=>ui.locator(s),errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await ui.goto(origin+url);
  await el('[data-reel]').waitFor();
  await el('[data-audition-guide] summary').tap();
  const selected=el('select[name=storyPick]'),direction=el('select[name=direction]');
  await el('[name=note]').fill('Let the audience notice before the guard does.');
  await el('select[name=storyProject]').selectOption(from);
  await selected.selectOption(shot.pick);
  assert.equal(await selected.locator('option[value="'+onlyGame.pick+'"]').count(),0);
  await direction.selectOption('return');
  assert.equal(await selected.inputValue(),'');
  assert.match(await el('[data-guide-preview]').textContent(),/Choose again/);
  await selected.selectOption(cue.pick);
  assert.match(await el('[data-guide-preview]').textContent(),/second bell/);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('.pp-audition button.action').tap();
  await ui.waitForURL('**/workspace/*');
  await el('[data-cast-story]').waitFor();
  assert.match(await el('[data-cast-story]').innerText(),/second bell/);
  const plan=store.workflows.open(movie,ui.url().split('/').at(-1)).plan;
  assert.equal(plan.castGuide.id,cue.id);
  assert.equal(plan.castGuide.from,from);
  assert.match(plan.brief,/before the guard/);
  assert.equal(store.missions.list(movie,1).length,0);
  assert.deepEqual(errors,[]);
});

async function repertory(t){
  const env=await production(t);
  const {store,p,save,movie,film,quest,game,fields,plan}=env;
  const {coverage}=await import('../src/figure/stage.mjs');
  const {initial}=await import('../src/quest/track.mjs');
  const lead=save(movie,{...defaultFigure,name:'The first watch',motion:'walk'});
  const partner=save(movie,{...defaultFigure,name:'The second watch',motion:'run'});
  const scene={...coverage(true),title:'Two keepers at dusk'};
  scene.a.finish='enter';
  const {work}=store.production;
  work.keep(movie,'scene',{id:uuid(),partner:partner.id,plan:scene,production:film.id},
    (body,token)=>({id:store.filmStage.save(movie,lead.id,body,token)}));
  const actor=store.production.cast.keep(p,plan.id,game.id,fields);
  const ally=save(quest,{...defaultFigure,name:'A visitor'});
  work.keep(quest,'level',{id:uuid(),production:game.id,previous:null,copied:null,workflow:null,sources:[],
    data:{...initial,title:'Harbor lights'},questCast:{maker:null,envoy:null,ally:ally.id}},
  (body,token)=>store.levels.save(quest,body,token));
  const last=piece=>work.list(p,piece.id).rows[0];
  return {...env,lead,partner,actor,ally,last,scene:last(film),level:last(game)};
}

test('a casting offer stays on a specific version, current piece and eligible local project',async t=>{
  const {store,p,movie,other,film,game,take,lead,save,scene,level,actor,plan,send,at}=await repertory(t);
  const secret=save(other,{...defaultFigure,name:'Another project'});
  const link=scene.href+'?recast='+film.id+'.'+scene.id+'.'+take.id;
  const gameLink=level.href+'?recast='+game.id+'.'+level.id+'.'+actor.id;
  assert.equal((await send(link)).status,200);
  assert.equal((await send(gameLink)).status,200);
  for(const path of [link+'.other',link.replace(take.id,secret.id),link.replace(film.id,game.id),link.replace(movie,other),
    link.replace(scene.id,level.id),link.replace(lead.id,take.id),gameLink.replace(actor.id,take.id),
    gameLink.replace(level.id,scene.id),link+'&trySetting=1',gameLink+'&recast=']){
    const response=await send(path);
    assert.ok([400,404,409].includes(response.status),path+' '+response.status);
    assert.doesNotMatch(await response.text(),/Another project/);
  }
  const next=store.production.save(p,{id:uuid(),parent:plan.id,vision:'New plan',
    outputs:[{...firstOutput('film'),source:film.id}]});
  assert.equal((await send(link)).status,404);
  assert.equal((await send(gameLink)).status,404);
  const piece=next.outputs[0];
  assert.equal((await send(link.replace(film.id,piece.id))).status,200);
  const html=await (await send(at(film).replace(plan.id,next.id).replace(film.id,piece.id)+'/cast?take='+take.id)).text();
  assert.match(html,new RegExp('data-recast-save="'+scene.id+'"'));
});

test('try a replacement on a saved scene and a saved RPG, undo and keep both originals on a phone',
  {skip:!chrome,timeout:55000},async t=>{
  const {origin,accessKey,at,store,take,movie,film,quest,game,actor,ally,scene,level,lead,partner,last,save}=await repertory(t);
  // An explicit version must work even when it is off the first page.
  for(let i=0;i<26;i++)for(const target of [quest,movie])save(target,{...defaultFigure,name:'Other '+i});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  const errors=[],el=k=>page.locator('[data-'+k+']');
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const open=async(piece,actor,source)=>{
    await page.goto(origin+at(piece)+'/cast?take='+actor.id);
    const option=el('recast-save="'+source.id+'"');
    await option.waitFor();await fits();
    await option.tap();
    await el('recast').waitFor();
    await fits();
  };
  const cast=role=>el('recast-role="'+role+'"').tap();
  const original=store.filmStage.open(movie,lead.id,scene.versionId);
  await open(film,take,scene);
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  await cast('b');
  await el('recast-undo').waitFor();
  assert.equal(await el('fs-partner').inputValue(),take.id);
  await el('recast-undo').tap();
  assert.equal(await el('fs-partner').inputValue(),partner.id);
  assert.equal(await el('fs-save').isDisabled(),true);
  await cast('a');
  await el('recast-undo').waitFor();
  assert.equal(await el('fs-lead').inputValue(),take.id);
  assert.equal(await el('fs-finish=a').inputValue(),'hold');
  assert.equal(await el('fs-save').isEnabled(),true);
  await fits();
  await el('fs-play').tap();
  await el('fs-next').tap();
  await el('fs-save').tap();
  await page.waitForURL('**/actors/'+take.id+'/stage/*');
  const filmed=store.filmStage.open(movie,take.id,last(film).versionId);
  assert.deepEqual(filmed.cast.map(c=>c.id),[take.id,partner.id]);
  assert.deepEqual(filmed.plan,{...original.plan,a:{...original.plan.a,finish:'hold'}});
  assert.deepEqual(store.filmStage.open(movie,lead.id,scene.versionId),original);
  await open(game,actor,level);
  const portrait=page.locator('[data-recast-role=maker] canvas');
  const image=()=>portrait.evaluate(c=>c.toDataURL());
  await portrait.waitFor();
  const initialPortrait=await image();
  await cast('envoy');
  assert.equal(await el('q-cast=envoy').inputValue(),actor.id);
  await el('recast-undo').tap();
  assert.equal(await el('q-cast=envoy').inputValue(),'');
  await cast('maker');
  assert.equal(await el('q-cast=maker').inputValue(),actor.id);
  assert.equal(await image()===initialPortrait,false);
  assert.equal(await el('q-cast=ally').inputValue(),ally.id);
  await fits();
  await el('lv-fork').tap();
  await page.waitForURL(url=>!url.pathname.endsWith(level.versionId));
  const before=store.levels.open(quest,level.versionId),after=store.levels.open(quest,last(game).versionId);
  assert.deepEqual(before.questCast,{maker:null,envoy:null,ally:ally.id});
  assert.deepEqual(after.questCast,{...before.questCast,maker:actor.id});
  assert.deepEqual(after.data,before.data);
  assert.deepEqual(errors,[]);
});
