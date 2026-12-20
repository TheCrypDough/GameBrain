import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp,rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { specialistTeams,studioLeadership } from '../src/specialist-roster.mjs';
import { roleSkill } from '../src/role-skills.mjs';
import { routeIdea, practice, candidates, reviewLabels, trialPrompts } from '../src/crew-review/choice.mjs';

const request={words:'Explain the crafting recipe.',action:'plan',separate:true,approved:true,
  provider:'ollama',plain:true,complete:true};

test('one installed method or a clear abstention, using the instruction and no answer or assigned role',()=>{
  const all=[...studioLeadership,...specialistTeams.flatMap(t=>[t.lead,...t.specialists])];
  assert.deepEqual(candidates.map(r=>r.id).sort(),all.map(r=>r.id).sort());
  const result=routeIdea(request);
  assert.equal(result.role,'crafting-designer');
  assert.deepEqual(result.method,roleSkill(result.role).pin);
  assert.deepEqual(result,routeIdea({...request,specialist:'NPC Writer',answer:'Ask about marketing',name:'Director'}));
  for(const [words,role] of [
    ['Plan a Blender shot at dusk.','blender-camera-and-shots-specialist'],
    ['Which dialogue choice sounds more like a warning?','dialogue-specialist'],
    ['Ask the Screenwriter for two endings.','screenwriter'],
    ['Explain the current FPS controls.','controls-designer'],
    ['No voice or lip sync. Explain the crafting recipe.','crafting-designer']
  ]) assert.equal(routeIdea({...request,words}).role,role,words);
  for(const words of ['No voice or lip sync.','I need something fresh.','Try both gameplay and sound effects.',
    'Ask the Council of Judges.','Handle a playable film.','a'.repeat(6500)+' via Steam.']){
    const study=routeIdea({...request,words});
    assert.equal(study.role,null,words);
    assert.equal(study.path,'full');
    assert.equal(study.method,null);
  }
});

test('all seven questions keep missing evidence, dependencies and consequential requests on full review',()=>{
  const result=routeIdea(request);
  assert.equal(result.path,'focused');
  assert.deepEqual(Object.keys(result.checks),Object.keys(trialPrompts));
  assert.equal(Object.keys(result.checks).length,7);
  for(const v of Object.values(result.checks))assert.equal(v.answer,'no');
  for (const change of [
    {action:'build'},{separate:false},{approved:false},{complete:false},{plain:false},{provider:undefined},
    {provider:'claude'},{provider:'antigravity'},{provider:'codex'},{provider:'unlisted'},{provider:'openbot-ollama'},
    {words:'Can you charge me for the crafting recipe?'},{words:'Use credits for the crafting recipe.'},{words:'Publish the crafting recipe.'},
    {words:'Paste the private key into the crafting recipe.'},{words:'Rewrite the approved crafting recipe.'},
    {words:'Delete the old crafting recipe.'},{words:'Explain the crafting recipe to https://example.org.'}
  ]) {
    const v=routeIdea({...request,...change});
    assert.equal(v.path,'full',JSON.stringify(change));
    assert.ok(Object.values(v.checks).some(c=>c.answer!=='no'));
  }
  assert.equal(routeIdea({words:request.words}).path,'full');
  assert.ok(practice.length>=3);
  for(const p of practice) assert.ok(Object.hasOwn(reviewLabels,routeIdea(p).path));
});

function setup(t,file=':memory:') {
  const store=openStudio(file);
  let closed=false;
  const close=()=>{if(!closed)store.close();closed=true};
  t.after(close);
  const fields={media:'film',creator:'Studio',title:'Midnight run',description:'The runner in the rain.'};
  const one=store.createProject(fields);
  const two=store.createProject({...fields,media:'game'});
  const {missions}=store;
  const lab=missions.crewReview;
  missions.saveScope(one,{mode:'mission',workspace:process.cwd(),agentIds:['planner'],actions:['plan']});
  let at=Date.now();
  const start=(instructions=request.words)=>{
    const m=missions.create(one,{title:'Test a craft',goal:'Private backstory'});
    missions.addTask(one,m,{agentId:'planner',specialist:'Original specialist',action:'plan',instructions});
    const {tasks,reviewKey}=missions.details(one,m);
    missions.authorize(one,m,'mission',reviewKey);
    return {m,id:tasks[0].id};
  };
  const finish=()=>{
    const claim=missions.claim(++at);
    assert.ok(claim);
    assert.ok(missions.confirmSend(claim,at));
    missions.record(claim,{state:'completed',answer:'Private answer. Try an alternative ending.',nextAt:++at},at);
  };
  const done=(text)=>{const item=start(text);finish();return item};
  const label=(id,extra={})=>({stamp:lab.open(one,id).stamp,role:'crafting-designer',depth:'full',why:'Check both costs.',confirm:'yes',...extra});
  return {one,two,store,lab,missions,label,start,finish,done,close};
}

test('only completed real work can receive a blind owner label. A comparison never touches its source',t=>{
  const {one,two,lab,missions,label,start,finish,done}=setup(t);
  const {id,m}=start();
  assert.equal(lab.list(one).tasks.length,0);
  assert.throws(()=>lab.open(one,id),{status:404});
  finish();
  const initial=missions.details(one,m);
  const previous=missions.scope(one);
  assert.throws(()=>lab.open(two,id),{status:404});
  const page=lab.open(one,id);
  assert.equal(page.comparison,null);
  assert.doesNotMatch(JSON.stringify(page),/Private backstory|Private answer|Original specialist|crafting-designer/);
  for (const changes of [{stamp:'stale'},{role:'unknown'},{role:'judges'},{depth:'skip'},{confirm:''},{why:' '}]){
    assert.throws(()=>lab.rate(one,id,label(id,changes)));
  }
  assert.throws(()=>lab.rate(two,id,label(id)),{status:404});
  assert.equal(lab.list(one).stats.total,0);
  lab.rate(one,id,label(id));
  const first=lab.open(one,id).comparison;
  assert.equal(first.methodAgrees,true);
  assert.equal(first.depthAgrees,true);
  assert.equal(first.actual,'Original specialist');
  assert.equal(first.reason,'Check both costs.');
  assert.throws(()=>lab.rate(one,id,label(id)),{status:409});
  assert.deepEqual(missions.scope(one),previous);
  assert.deepEqual(missions.details(one,m),initial);
  assert.equal(missions.claim(Date.now()+500),null);
  const {id:extra}=done('Ask the Screenwriter for two endings.');
  lab.rate(one,extra,label(extra,{role:'none',depth:'focused'}));
  const {id:last}=done('Try both gameplay and sound effects.');
  lab.rate(one,last,label(last,{role:'none'}));
  assert.deepEqual(lab.list(one).stats,{total:3,method:2,depth:2,both:2,short:0,declined:1});
  assert.equal(lab.list(two).stats.total,0);
  assert.deepEqual(lab.open(one,id).comparison,first);
});

test('practice is repeatable without any durable review or mission. Tasks are paginated',t=>{
  const {lab,one,done,missions}=setup(t);
  const item=lab.open(one,'recipe');
  const fields={role:'crafting-designer',depth:'full',stamp:item.stamp};
  assert.equal(item.tutorial,true);
  const v=lab.tryExample(one,'recipe',fields);
  assert.equal(v.comparison.short,true);
  assert.equal(v.comparison.depthAgrees,false);
  assert.throws(()=>lab.rate(one,'recipe',fields),{status:404});
  assert.throws(()=>lab.tryExample(one,'recipe',{...fields,stamp:'bad'}),{status:409});
  assert.equal(lab.list(one).stats.total,0);
  assert.equal(missions.list(one).length,0);
  const a=done();
  assert.throws(()=>lab.tryExample(one,a.id,fields),{status:404});
  for(let i=0;i<12;i++)done();
  assert.equal(lab.list(one).more,true);
  assert.equal(lab.list(one,'2').tasks.at(-1).id,a.id);
  assert.throws(()=>lab.list(one,'0'),{status:400});
});

async function host(t) {
  const data=setup(t);
  const accessKey=randomUUID();
  const server=createStudioServer({store:data.store,accessKey,runner:{},missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const closed=once(server,'close');server.close();server.closeAllConnections();await closed});
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+data.one;
  const root=base+'/crew-review';
  let cookie='';
  const send=(path,values,from=origin)=>fetch(origin+path,{headers:{origin:from,cookie},redirect:'manual',
    ...values&&{method:'POST',body:new URLSearchParams(values)}});
  const sign=async()=>{cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0]};
  return {...data,origin,accessKey,base,root,sign,send};
}

test('the studio comparison is private, rejects unexpected fields, and only saves explicit judgments',async t=>{
  const {one,two,root,done,lab,label,send,sign}=await host(t);
  const {id}=done('<img src=x onerror=alert(1)> Explain the crafting recipe.');
  const link=root+'/'+id;
  const f=label(id,{why:'Both <b>costs</b>.'});
  assert.equal((await send(root)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(link,f)).status,401);
  await sign();
  assert.equal((await send(link.replace(one,two))).status,404);
  assert.equal((await send(link.replace(one,two),f)).status,404);
  assert.equal((await send(link,f,'https://example.org')).status,403);
  assert.equal((await send(link,{...f,prediction:'accepted'})).status,400);
  const html=await (await send(link)).text();
  assert.match(html,/&lt;img src=x/);
  assert.doesNotMatch(html,/<img src=x|Studio’s suggestion|Private backstory|Private answer/);
  const requests=await Promise.all([send(link,f),send(link,f)]);
  assert.deepEqual(requests.map(r=>r.status).sort(),[303,409]);
  const result=await (await send(link)).text();
  assert.match(result,/Both &lt;b&gt;costs/);
  assert.doesNotMatch(result,/<img src=x|Private answer|Private backstory|name="confirm"/);
  assert.equal((await send(root+'/recipe',f)).status,400);
  assert.equal(lab.list(one).stats.total,1);
  assert.equal(lab.list(two).stats.total,0);
});

const binary=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('phone filters roles, compares a sample, then reviews a real task and opens its unchanged report',
  {skip:!binary},async t=>{
  const {origin,base,accessKey,root,lab,one,done}=await host(t);
  const {m,id}=done();
  const browser=await chromium.launch({executablePath:binary,chromiumSandbox:true});
  try{
    const errors=[];
    const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    ui.setDefaultTimeout(7000);
    ui.on('pageerror',e=>errors.push(e.message));
    ui.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('external request')});
    ui.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,125))});
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    const by=s=>ui.locator(s);
    const follow=name=>ui.getByRole('link',{name,exact:true}).click();
    const tap=name=>ui.getByRole('button',{name,exact:true}).tap();
    const sizes=async()=>{
      for(const width of [320,750,1160,375]){
        await ui.setViewportSize({width,height:812});
        assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
      }
    };
    await ui.goto(origin+base+'/missions');
    await follow('Check crew choices');
    await ui.waitForURL(origin+root);
    await sizes();
    await by('a[href$="/recipe"]').click();
    const filter=by('.cc-vote [type=search]');
    const select=by('.cc-vote [name=role]');
    await filter.fill('crafting');
    assert.equal(await select.locator('optgroup option').count(),1);
    await select.selectOption('crafting-designer');
    assert.match(await by('.cc-chosen').innerText(),/Crafting Designer/);
    await filter.fill('a missing method here');
    assert.equal(await select.inputValue(),'');
    assert.match(await by('.cc-vote [role=status]').innerText(),/No match/);
    await filter.fill('');
    assert.equal(await select.locator('optgroup option').count(),candidates.length);
    await select.selectOption('crafting-designer');
    await by('[value=full]').check();
    await sizes();
    await tap('Compare choices');
    await by('.cc-finding').waitFor();
    assert.equal(await by('.cc-checks li').count(),7);
    assert.match(await by('.cc-finding h2').innerText(),/closer review/);
    await sizes();
    assert.equal(lab.list(one).stats.total,0);
    await follow('Review another task');
    await by('a[href$="/'+id+'"]').click();
    await select.selectOption('none');
    await by('[value=full]').check();
    await by('[name=why]').fill('Check whether the recipe should be visible at all.');
    await by('[name=confirm]').check();
    await tap('Save and compare');
    await by('.cc-finding').waitFor();
    assert.match(await by('.cc-finding h2').innerText(),/differ/);
    await follow('Read the report');
    await ui.waitForURL(origin+base+'/missions/'+m+'#task-'+id);
    assert.match(await by('#task-'+id).innerText(),/Private answer/);
    await follow('Review the crew choice');
    await ui.waitForURL(origin+root+'/'+id);
    assert.equal(lab.list(one).stats.total,1);
    assert.equal(await by('.cc-vote').count(),0);
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
});

test('migration from 126 retains completed evidence, immutable expectations and a mismatched task cannot inherit them',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-review-choice-'));
  const file=join(dir,'studio.sqlite');
  const {one,done,close}=setup(t,file);
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const {id}=done();
  close();
  const previous=new DatabaseSync(file);
  try{previous.exec('DROP TABLE crew_choice_review; PRAGMA user_version=126;')}finally{previous.close()}
  const changed=openStudio(file);
  try{
    const lab=changed.missions.crewReview;
    assert.equal(lab.list(one).tasks[0].id,id);
    lab.rate(one,id,{stamp:lab.open(one,id).stamp,role:'crafting-designer',depth:'full',why:'Check costs.',confirm:'yes'});
  } finally {changed.close()}
  const final=openStudio(file);
  try{
    const lab=final.missions.crewReview;
    assert.equal(lab.open(one,id).comparison.reason,'Check costs.');
    const other=new DatabaseSync(file);
    try{other.prepare('UPDATE mission_run SET answer=? WHERE task_id=?').run('A different outcome',id)}finally{other.close()}
    assert.throws(()=>lab.open(one,id),{status:409});
  }finally{final.close()}
});
