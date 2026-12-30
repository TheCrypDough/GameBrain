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
  const {movie,film,take,at,store,origin,accessKey}=await production(t);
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
  assert.deepEqual(errors,[]);
});
