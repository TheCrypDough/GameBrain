import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {readerCode} from '../src/production/first-impression.mjs';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {firstOutput,formats,keys} from '../src/production/plan.mjs';
import {startingAngles} from '../src/production/audiences.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {campaignText} from '../src/campaign-brief.mjs';

const concept=()=>({id:uuid(),parent:null,vision:'One story about a night crossing.',outputs:[
  {...firstOutput('book'),name:'Night crossing',feeling:'Who can I trust?'},
  {...firstOutput('film'),name:'Across the narrows',action:'A passenger hides a compass.',feeling:'Quiet suspense.'},
  {...firstOutput('game'),name:'Watch keeper'}
]});
const study=(kind='film',i=0,prior='')=>({id:uuid(),source:prior,prior,...campaignText(startingAngles(kind)[i])});
const apply=(target,draft,version='0')=>({target,draft,head:draft,action:'apply',version});
const place=(p,line)=>'/studio/projects/'+p+'/production/'+line.plan+'/'+line.id;

test('all first audience angles fit a private campaign without product text',()=>{
  for(const kind of Object.keys(formats)){
    const angles=startingAngles(kind);
    assert.equal(angles.length,2);
    assert.notDeepEqual(campaignText(angles[0]),campaignText(angles[1]));
    for(const a of angles)assert.ok(a.name&&a.goal&&a.positioning&&a.audience);
  }
});

test('a first audience and its first plan save together once and leave the campaign private',async t=>{
  const {store,other,send}=await studio(t),plans=store.production,desk=plans.audience;
  const p=store.exploreIdea({requestId:uuid(),brief:'A book and a game. Market them from day one.'});
  const here='/studio/projects/'+p+'/production/audience';
  const {stamp,plan}=desk.opening(p);
  assert.deepEqual(plan.outputs.map(o=>o.kind),['book','game']);
  const fields={stamp,plan:uuid(),piece:'1',id:uuid(),...campaignText(startingAngles('game')[1])};
  assert.equal((await send(here,undefined,false)).status,303);
  assert.equal((await send(here,fields,true,'https://example.invalid')).status,403);
  assert.throws(()=>desk.first(other,fields),{status:409});
  assert.throws(()=>desk.first(p,{...fields,stamp:'stale'}),{status:409});
  assert.throws(()=>desk.first(p,{...fields,piece:'2'}));
  assert.throws(()=>desk.first(p,{...fields,goal:''}));
  assert.equal(plans.latest(p),null);
  const response=await send(here,fields);
  assert.equal(response.status,303);
  const saved=plans.latest(p),[book,game]=saved.outputs,done={plan:saved.id,piece:game.id,draft:fields.id};
  assert.equal(response.headers.get('location'),place(p,game)+'/audience?draft='+fields.id+'#audience-team');
  assert.deepEqual(desk.first(p,fields),done);
  assert.throws(()=>desk.first(p,{...fields,id:uuid(),piece:'0'}),{status:409});
  assert.throws(()=>desk.first(p,{...fields,goal:'Another goal'}),{status:409});
  assert.throws(()=>desk.first(p,{...fields,plan:uuid()}),{status:409});
  assert.equal(plans.history(p).length,1);
  assert.equal(desk.open(p,book.id).drafts.length,0);
  assert.equal(desk.open(p,game.id).drafts.length,1);
  assert.equal(desk.recent(p),game.id);
  assert.equal(store.marketing.details(p).brief,undefined);
  assert.equal(store.missions.list(p).length,0);
});

test('private pitches stay with their piece and never switch a stale or differently linked campaign',async t=>{
  const {store,p,other,send}=await studio(t),desk=store.production.audience,plans=store.production;
  const [book,film,game]=plans.save(p,concept()).outputs;
  const first=study(),next=study('film',1,first.id);
  const here=place(p,film);
  assert.equal((await send(here+'/audience',undefined,false)).status,303);
  assert.equal((await send(here+'/audience',first,true,'https://example.invalid')).status,403);
  assert.equal(desk.open(p,film.id).drafts.length,0);
  assert.equal(desk.save(p,film.id,first),first.id);
  assert.equal(desk.save(p,film.id,first),first.id);
  assert.throws(()=>desk.save(p,film.id,{...first,goal:'A different test.'}),{status:409});
  assert.throws(()=>desk.open(other,film.id),{status:404});
  assert.throws(()=>desk.open(p,book.id,first.id),{status:404});
  assert.throws(()=>desk.save(p,book.id,{...study('book'),source:first.id}),{status:404});
  assert.equal(desk.save(p,film.id,next),next.id);
  assert.throws(()=>desk.use(p,film.id,apply(p,first.id)),{status:409});
  assert.equal((await send(here+'/audience',study())).status,409);
  const child=plans.separate(p,film.id);
  assert.throws(()=>desk.use(p,film.id,apply(p,next.id)),{status:409});
  assert.equal(store.marketing.details(p).brief,undefined);
  assert.throws(()=>desk.use(p,film.id,{...apply(child,next.id),version:'2'}),{status:409});
  store.marketing.saveBrief(child,{version:'0',audience:'Prior audience',positioning:'Old promise',goal:'Original goal'});
  assert.throws(()=>desk.use(p,film.id,apply(child,next.id)),{status:409});
  desk.use(p,film.id,apply(child,next.id,'1'));
  const view=desk.open(p,film.id);
  assert.equal(view.attached,true);
  const source=await (await send('/studio/projects/'+child+'/marketing')).text();
  assert.ok(source.includes(here+'/audience?draft='+next.id+'#campaign'));
  assert.equal(view.previous.audience,'Prior audience');
  assert.equal(view.active.positioning,next.positioning);
  assert.equal(store.marketing.details(child).brief.version,2);
  assert.equal(store.marketing.details(p).brief,undefined);
  assert.equal(store.missions.list(child,10).length,0);
  assert.equal((await send(place(p,game)+'/audience?draft='+next.id)).status,404);
  assert.equal((await send(here+'/campaign',{...apply(child,next.id,'2'),action:'restore'})).status,303);
  assert.equal(store.marketing.details(child).brief.audience,'Prior audience');
  assert.equal(store.marketing.details(child).brief.version,3);
  assert.equal(desk.origin(child),undefined);
  const second=plans.save(p,{id:uuid(),parent:film.plan,vision:'New plan',
    outputs:[{...Object.fromEntries(keys.map(key=>[key,film[key]])),kind:'film',source:film.id}]});
  const changed=second.outputs[0];
  const latest=desk.open(p,changed.id);
  assert.equal(latest.head.id,next.id);
  assert.equal(latest.draft,null);
  assert.throws(()=>desk.save(p,film.id,study('film',0,next.id)),{status:409});
  assert.throws(()=>desk.use(p,changed.id,apply(child,next.id,'3')),{status:409});
  assert.equal(desk.open(p,changed.id,next.id).draft.version,2);
  const last=desk.save(p,changed.id,study('film',0,next.id));
  assert.throws(()=>desk.open(p,film.id,last),{status:404});
  assert.equal(desk.open(p,changed.id).draft.version,3);
  assert.doesNotMatch(JSON.stringify(plans.export(p,film.id,true)),/Viewers who discover films|Old promise|Prior audience/i);
});

test('schema 248 gains audience drafts and a stopped reopen retains the prior campaign',t=>{
  const dir=mkdtempSync(join(tmpdir(),'gb-pitch-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const path=join(dir,'studio.sqlite');
  let store=openStudio(path),p,book;
  try{
    p=store.createProject({title:'A book',creator:'Writer',description:'Opening',media:'content'});
    [book]=store.production.save(p,concept()).outputs;
    store.marketing.saveBrief(p,{audience:'Before',positioning:'A question',goal:'One reader',version:'0'});
  }finally{store.close()}
  const db=new DatabaseSync(path);
  try{db.exec('DROP TABLE production_work; DROP TABLE audience_credit; DROP TABLE audience_handoff; DROP TABLE audience_study; PRAGMA user_version=248;')}finally{db.close()}
  store=openStudio(path);
  try{
    const desk=store.production.audience;
    const id=desk.save(p,book.id,study('book'));
    desk.use(p,book.id,apply(p,id,'1'));
  }finally{store.close()}
  store=openStudio(path);
  try{
    const desk=store.production.audience;
    const {draft,previous,attached}=desk.open(p,book.id);
    assert.equal(attached,true);
    assert.equal(previous.audience,'Before');
    desk.use(p,book.id,{...apply(p,draft.id,'2'),action:'restore'});
    assert.equal(store.marketing.details(p).brief.audience,'Before');
  }finally{store.close()}
  const check=new DatabaseSync(path,{readOnly:true});
  try{
    assert.equal(check.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{check.close()}
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('start Marketing from the pitch on a phone and return to the same game draft before building',{skip:!chrome},async t=>{
  const {store,origin,accessKey}=await studio(t);
  const brief='A book, a feature animation, a playable movie and a platformer about clouds. Market it from day one.';
  const p=store.exploreIdea({requestId:uuid(),brief}),root=origin+'/studio/projects/'+p;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(6000);
  const el=s=>page.locator(s),errors=[],posts=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  page.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push(r.url());if(r.method()==='POST')posts.push(r.postData())});
  await page.goto(root+'/idea');
  await el('[data-idea-start="launch"]').tap();
  assert.match(await el('[data-idea-current]').textContent(),/Marketing & Audience Lead/);
  await el('[data-idea-editor]').tap();
  await el('.au-pieces a').filter({hasText:/^Game$/u}).tap();
  await el('[data-au-tools]').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const choose=i=>el('[data-au-angle]').nth(i).tap();
  await choose(1);
  const goal=el('textarea[name="goal"]');
  await goal.fill('Would you play a second time?');
  await choose(0);
  await el('[data-au-undo]').tap();
  assert.equal(await goal.inputValue(),'Would you play a second time?');
  assert.equal(store.production.latest(p),null);
  assert.deepEqual(posts,[]);
  await el('[data-au-editor] .action').tap();
  await page.waitForURL(u=>u.hash==='#audience-team');
  assert.equal(posts.length,1);
  assert.doesNotMatch(posts[0],/clouds/u);
  assert.equal(await el('#audience-team').isVisible(),true);
  await page.goto(root+'/marketing');
  await page.getByRole('link',{name:'First audience',exact:true}).click();
  await el('[data-au-tools]').waitFor();
  assert.equal(await el('.au-pieces a[aria-current]').innerText(),'Game');
  assert.equal(await goal.inputValue(),'Would you play a second time?');
  assert.equal(store.marketing.details(p).brief,undefined);
  assert.deepEqual(errors,[]);
});

test('only the invitation travels, the reader can answer offline and identical lines in other drafts cannot take the reply',
  {skip:!chrome,timeout:45000},async t=>{
  const {store,p,other,origin,accessKey,send}=await studio(t),desk=store.production.audience;
  const [book,film]=store.production.save(p,concept()).outputs;
  const first={...study('film'),positioning:'A tune comes from a radio with no batteries.\n</script> <img src="secret"> & "Wait!"',
    audience:'Private audience',goal:'Private goal'};
  const a=desk.save(p,film.id,first),b=desk.save(p,film.id,{...first,id:uuid(),source:a,prior:a});
  const here=place(p,film),route=here+'/invitation',code=readerCode({id:a,...first});
  const grant={draft:a,code,include:'yes'};
  assert.equal((await send(route,grant,false)).status,401);
  assert.equal((await send(route,grant,true,'https://other.invalid')).status,403);
  assert.notEqual((await send(route.replace(p,other),grant)).status,200);
  assert.notEqual((await send(route.replace(film.id,book.id),grant)).status,200);
  assert.notEqual((await send(route,{...grant,draft:b})).status,200);
  assert.notEqual((await send(route,{...grant,include:'no'})).status,200);
  assert.notEqual((await send(route,{...grant,extra:'example'})).status,200);
  const tmp=mkdtempSync(join(tmpdir(),'gb-reader-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  ui.setDefaultTimeout(6000);
  const errors=[],updates=[];
  ui.on('pageerror',err=>errors.push(err.message));
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  ui.on('request',req=>{if(req.method()!=='GET')updates.push(req.url())});
  const go=id=>ui.goto(origin+here+'/audience?draft='+id+'#first-impression');
  await go(a);
  const panel=ui.locator('[data-au-test]'),get=s=>panel.locator(s);
  await get('[data-au-export] summary').tap();
  const agree=get('[name=include]'),download=get('button[type=submit]');
  await agree.check();
  const goal=ui.locator('[data-au-editor] textarea[name=goal]');
  await goal.fill('Unsaved thought.');
  assert.ok(await download.isDisabled()&&!await agree.isChecked());
  await goal.fill(first.goal);
  await agree.check();
  const [reader]=await Promise.all([ui.waitForEvent('download'),download.tap()]);
  assert.ok(reader.suggestedFilename().includes(code.slice(0,8)));
  const file=join(tmp,'review.html');
  await reader.saveAs(file);
  const html=readFileSync(file,'utf8');
  for(const secret of [p,a,b,first.audience,first.goal,'Across the narrows','<img','Night crossing',origin])
    assert.ok(!html.includes(secret),secret);
  const guest=await browser.newPage({viewport:{width:320,height:630},isMobile:true,hasTouch:true});
  guest.setDefaultTimeout(5000);
  guest.on('pageerror',e=>errors.push(e.message));
  const net=[];
  guest.on('request',req=>{if(!req.url().startsWith('file:'))net.push(req.url())});
  await guest.context().setOffline(true);
  await guest.goto(pathToFileURL(file).href);
  assert.equal(await guest.locator('#invitation').textContent(),first.positioning);
  assert.equal(await guest.locator('img').count(),0);
  await guest.locator('#continue').tap();
  assert.ok(await guest.locator('#words').isHidden());
  const words='I expect the town to wake up. <script>bad()</script>';
  await guest.locator('#answer').fill(words);
  await guest.locator('#why').fill('no batteries');
  const [reply]=await Promise.all([guest.waitForEvent('download'),guest.locator('#save').tap()]);
  const buffer=readFileSync(await reply.path());
  assert.deepEqual(JSON.parse(buffer),{type:'gamebrain-reader-v1',code,answer:words,why:'no batteries'});
  await guest.locator('#clear').tap();
  assert.equal(await guest.locator('#answer').inputValue(),'');
  assert.deepEqual(net,[]);
  const attach=()=>get('input[type=file]').setInputFiles({name:'answer.json',mimeType:'application/json',buffer});
  await go(b);
  await get('[data-au-return] summary').tap();
  await attach();
  await get('[role=status]').filter({hasText:'different invitation'}).waitFor();
  assert.ok(await get('[data-au-reaction]').isHidden());
  await go(a);
  await get('[data-au-return] summary').tap();
  await attach();
  await get('[data-au-answer]').waitFor();
  assert.equal(await get('[data-au-answer]').textContent(),words);
  assert.equal(await get('[data-au-reason] p').textContent(),'no batteries');
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await get('[data-au-clear]').tap();
  assert.equal(await get('[data-au-answer]').textContent(),'');
  assert.deepEqual(updates,[origin+route]);
  assert.deepEqual(errors,[]);
  assert.equal(store.marketing.details(p).brief,undefined);
  assert.equal(desk.open(p,film.id).drafts.length,2);
});

test('the mobile audience desk saves alternatives, protects a stale draft and switches a linked campaign deliberately',{skip:!chrome},async t=>{
  const {store,p,origin,accessKey}=await studio(t);
  const {production:plans}=store;
  const [,film]=plans.save(p,concept()).outputs;
  const child=plans.separate(p,film.id);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const path=origin+place(p,film);
  const el=s=>ui.locator(s),errors=[];
  ui.setDefaultTimeout(5500);
  ui.on('request',req=>{if(!req.url().startsWith(origin+'/'))errors.push(req.url())});
  ui.on('pageerror',err=>errors.push(err.message));
  const fits=()=>ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await ui.goto(path);
  await el('[data-steps] a[href$="/audience"]').tap();
  await el('[data-au-tools]').waitFor();
  assert.equal(await el('h1').innerText(),'First audience');
  const angle=i=>el('[data-au-angle]').nth(i).tap();
  const field=k=>el('textarea[name="'+k+'"]');
  await angle(0);
  const chosen=await field('audience').inputValue();
  await field('goal').fill('Ask who they trust before the ferry docks.');
  await angle(2);
  assert.equal(await field('audience').inputValue(),'');
  await el('[data-au-undo]').tap();
  assert.equal(await field('audience').inputValue(),chosen);
  assert.equal(await field('goal').inputValue(),'Ask who they trust before the ferry docks.');
  const save=async()=>{
    const url=ui.url();
    await el('[data-au-editor] .action').tap();
    await ui.waitForURL(u=>u.href!==url&&u.hash==='#campaign');
    await el('[data-au-tools]').waitFor();
  };
  await save();
  assert.equal(store.marketing.details(child).brief,undefined);
  assert.equal(await fits(),true);
  await el('[data-au-transfer] button').tap();
  await el('[data-au-transfer]').waitFor({state:'detached'});
  assert.equal(store.marketing.details(child).brief.audience,chosen);
  assert.equal(store.marketing.details(p).brief,undefined);
  await angle(1);
  await save();
  await ui.setViewportSize({width:1440,height:1000});
  assert.equal(await el('.au-compare>div').count(),2);
  await ui.setViewportSize({width:320,height:720});
  assert.equal(await fits(),true);
  await el('[data-au-transfer] button').tap();
  await ui.getByText('Restore the previous brief',{exact:true}).waitFor();
  await angle(0);
  assert.equal(await el('[data-au-transfer] button').isDisabled(),true);
  await el('[data-au-undo]').tap();
  await el('[data-au-transfer] button').tap();
  await ui.getByText(/Replace active brief/).waitFor();
  assert.equal(store.marketing.details(child).brief.audience,chosen);
  const desk=plans.audience;
  desk.save(p,film.id,study('film',0,desk.open(p,film.id).head.id));
  await field('audience').fill('Do not discard this draft.');
  await el('[data-au-editor] .action').tap();
  await el('[data-au-status]').getByText(/another tab/).waitFor();
  assert.equal(await field('audience').inputValue(),'Do not discard this draft.');
  assert.equal(await field('audience').isEditable(),true);
  assert.equal(desk.origin(child).version,1);
  assert.deepEqual(errors,[]);
  assert.equal(store.missions.list(p,1).length,0);
  assert.equal(store.missions.list(child,1).length,0);
});
