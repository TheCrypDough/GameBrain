import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {test} from 'node:test';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';
import {chrome,stageHost} from './fixtures/stage-host.mjs';

const setup=(t,override={})=>stageHost(t,tmp=>({
  missionDispatch:true,prototypeWorkspace:join(tmp,'planning'),
  runner:{specialistTextConfigured:true,validateTask(){},listAgents:async()=>[specialistConsultant,studioLead]},...override
}));
const allow={permission:'plan',mode:'mission'};
const save=({base,cookie},data=allow,source={})=>fetch(base+'/canvas/planning',{
  method:'POST',redirect:'manual',body:new URLSearchParams(data),
  headers:{cookie,origin:new URL(base).origin,accept:'application/json',...source}
});

test('enabling chat never grants production work, sends a message, or replaces existing permissions',async t=>{
  const host=await setup(t),{base,p,s,tmp}=host;
  assert.equal((await host.send(base+'/canvas/planning')).status,405);
  for(const fields of [{mode:'mission'}, {...allow,actions:'build'}, {...allow,workspace:tmp},
    {...allow,mode:'now'},[...Object.entries(allow),['mode','yolo']]]){
    assert.ok((await save(host,fields)).status>=400);
  }
  assert.ok((await save(host,allow,{origin:'https://unrelated.invalid'})).status>=400);
  assert.notEqual((await save(host,allow,{cookie:''})).status,201);
  assert.equal(s.missions.scope(p),undefined);
  const results=await Promise.all([save(host),save(host,{...allow,mode:'yolo'})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  const index=results.findIndex(r=>r.status===201);
  const enabled=await results[index].json(),scope=s.missions.scope(p);
  assert.deepEqual(enabled,{scopeId:scope.id,mode:index?'yolo':'mission',compare:true});
  assert.deepEqual(scope.agents,[specialistConsultant.id,studioLead.id].sort());
  assert.deepEqual(scope.actions,['plan']);
  assert.equal(scope.automaticCouncil,false);
  assert.equal(scope.automaticToolSearch,false);
  assert.equal(scope.workspace,await realpath(join(tmp,'planning',p)));
  assert.equal(s.missions.list(p).length,0);
  assert.equal(s.conversation(p).recent.length,0);
  assert.doesNotMatch(await (await host.send(base+'/canvas')).text(),/data-setup-plan/);
  const custom=s.missions.saveScope(p,{workspace:tmp,agentIds:['artist'],actions:['build'],mode:'mission'});
  assert.equal((await save(host)).status,409);
  assert.equal(s.missions.scope(p).id,custom);
});
test('a tour or host without text planning cannot activate team chat',async t=>{
  for(const override of [{tour:true,missionDispatch:false,sheetWorker:{canRender:false}},{missionDispatch:false},{prototypeWorkspace:undefined},
    {runner:{specialistTextConfigured:false,validateTask(){}}}]){
    const host=await setup(t,override);
    assert.equal((await save(host)).status,409);
    assert.equal(host.s.missions.scope(host.p),undefined);
    assert.doesNotMatch(await (await host.send(host.base+'/canvas')).text(),/data-setup-plan/);
  }
});


test('a second device can accept changed permissions without overwriting them or losing a question',
  {skip:!chrome,timeout:20000},async t=>{
  const host=await setup(t);
  const page=await (await host.launch()).newPage({viewport:{width:320,height:590}});
  const [name,value]=host.cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(host.base).origin}]);
  page.setDefaultTimeout(6000);
  await page.goto(host.base+'/canvas');
  const box=page.locator('#lc-text');
  await box.fill('Hold the last word.');
  await page.getByRole('button',{name:'Set up team chat'}).click();
  const fresh=await save(host,{...allow,mode:'yolo'});
  assert.equal(fresh.status,201);
  const scope=await fresh.json();
  await page.getByRole('button',{name:'Enable planning with approval'}).click();
  const use=page.getByRole('button',{name:'Use existing Scoped YOLO'});
  await use.waitFor();
  assert.equal(await page.getByRole('dialog',{name:'Ask the team'}).count(),0);
  assert.equal(await box.inputValue(),'Hold the last word.');
  await use.click();
  await page.getByRole('dialog',{name:'Ask the team'}).waitFor();
  assert.match(await page.locator('[data-team-mode]').innerText(),/YOLO/);
  assert.equal(host.s.missions.scope(host.p).id,scope.scopeId);
  assert.equal(host.s.missions.list(host.p).length,0);
  assert.equal(await box.inputValue(),'Hold the last word.');
});

for(const mode of ['mission','yolo'])test('keep an unsent Canvas draft through '+mode+' setup on a phone',
  {skip:!chrome,timeout:25000},async t=>{
  const host=await setup(t),{base,cookie,s,p}=host;
  const browser=await host.launch();
  const page=await browser.newPage({viewport:{width:360,height:790},hasTouch:true,isMobile:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  page.setDefaultTimeout(6000);
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')posts.push([r.url(),r.postData()]);});
  await page.goto(base+'/canvas');
  const open=page.getByRole('button',{name:'Set up team chat',exact:true});
  const question='Should we hear the bell before the bridge rises?';
  const box=page.locator('#lc-text');
  const form=page.locator('[data-setup-plan]');
  const teams=page.getByRole('dialog',{name:'Ask the team'});
  const guide=page.locator('.lc-guide');
  await page.locator('[data-field-guide]').tap();
  await guide.locator('[data-exit]').tap();
  await box.fill(question);
  await open.tap();
  await form.locator('[data-leave-plan]').tap();
  assert.equal(await box.inputValue(),question);
  assert.deepEqual(posts,[]);
  await open.tap();
  assert.ok(await form.evaluate(e=>e.scrollWidth<=e.clientWidth));
  if(mode==='yolo')await form.getByText('Scoped YOLO',{exact:true}).tap();
  await form.locator('[data-allow-plan]').tap();
  await teams.waitFor();
  assert.equal(await box.inputValue(),question);
  assert.deepEqual(posts,[[base+'/canvas/planning','permission=plan&mode='+mode]]);
  assert.equal(s.missions.scope(p).mode,mode);
  assert.equal(s.missions.list(p).length,0);
  assert.match(await teams.locator('[data-team-mode]').innerText(),mode==='yolo'?/YOLO/:/Approve/);
  await teams.locator('[data-suggest-crew]').tap();
  assert.equal(await box.inputValue(),question);
  const send=page.locator('[data-send]');
  assert.match(await send.innerText(),mode==='yolo'?/YOLO/:/Draft request/);
  const result=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===base+'/canvas');
  await send.tap();
  const response=await result;
  assert.equal(response.status(),201,await response.text());
  await page.waitForFunction(()=>document.querySelector('#lc-text').value==='');
  assert.equal(s.missions.list(p).length,1);
  assert.equal(s.missions.list(p)[0].state,mode==='yolo'?'ready':'draft');
  await page.locator('[data-field-guide]').tap();
  assert.equal(await guide.locator('[data-prepare]').innerText(),'Draft and review crew');
  assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

test('from the pitch review the actual engine and target crew without altering the project', {skip:!chrome},async t=>{
  const host=await setup(t),{s,cookie}=host;
  const brief='Build an MMORPG in Unreal 5.9 for Steam, PC and Android';
  const p=s.exploreIdea({requestId:randomUUID(),brief});
  const base=new URL(host.base).origin+'/studio/projects/'+p;
  const page=await (await host.launch()).newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(4400);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  const errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()!=='GET')writes.push(r.url());});
  await page.goto(base+'/idea');
  await page.locator('[data-idea-targets]').tap();
  const dialog=page.getByRole('dialog',{name:'Draft for a crew'});
  await dialog.waitFor();
  assert.equal(page.url(),base+'/canvas');
  assert.match(await dialog.locator('h3').textContent(),/Unreal · Steam · Android · Desktop/);
  assert.ok((await dialog.locator('textarea').inputValue()).startsWith(brief));
  assert.equal(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth),true);
  await dialog.locator('[data-key=online]').tap();
  assert.equal(await dialog.locator('li strong').first().textContent(),'MMORPG Specialist');
  await dialog.getByText('Cancel',{exact:true}).tap();
  assert.equal(s.missions.scope(p),undefined);
  await page.goBack();
  await page.locator('[data-idea-chat]').tap();
  await dialog.waitFor();
  assert.equal(await dialog.locator('[data-key=online]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(writes,[]);
  assert.equal(s.missions.list(p).length,0);
  assert.deepEqual(errors,[]);
});

const idea='A book, an animated film and a playable game set in a mountain town that floods every night.';
test('draft from one pitch, change the crew and review the actual ordered mission on a phone',
  {skip:!chrome,timeout:30000},async t=>{
  const host=await setup(t),{cookie,s}=host;
  const requestId=randomUUID(),p=s.exploreIdea({requestId,brief:idea});
  const base=new URL(host.base).origin+'/studio/projects/'+p;
  const route='/canvas/starters?brief='+requestId;
  assert.equal((await host.send(host.base+route)).status,409);
  assert.equal((await host.send(base+route+'&brief='+requestId)).status,409);
  const {teams}=await (await host.send(base+route)).json();
  assert.deepEqual(teams.map(c=>c.key),['adaptation','fiction','board','design','takeover']);
  assert.ok(!JSON.stringify(teams).includes(idea));
  const film=teams[2];
  const page=await (await host.launch()).newPage({viewport:{width:360,height:791},isMobile:true,hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  page.setDefaultTimeout(5000);
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.postData());});
  await page.goto(base+'/canvas');
  const box=page.locator('#lc-text'),open=page.locator('[data-pitch-draft]');
  const dialog=page.getByRole('dialog',{name:'Draft for a crew'});
  const review=dialog.locator('.action'),draft=dialog.locator('textarea');
  const plan=page.locator('[data-setup-plan]'),picker=page.getByRole('dialog',{name:'Ask the team'});
  await box.fill('My other question.');
  await open.tap();
  assert.equal(await dialog.isVisible(),false);
  assert.equal(await box.inputValue(),'My other question.');
  await box.fill('');
  await open.tap();
  await dialog.locator('[data-key=board]').tap();
  await dialog.locator('summary').tap();
  assert.equal(await dialog.locator('ol li').count(),film.members.length);
  assert.ok(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth));
  await dialog.locator('summary').tap();
  assert.ok((await draft.inputValue()).includes(film.check));
  await draft.fill('a'.repeat(1601));
  assert.ok(await review.isDisabled());
  assert.match(await dialog.locator('[role=status]').innerText(),/Shorten/);
  const question='How should we see the first flood without a cut?';
  await draft.fill(question);
  await dialog.locator('[data-key=fiction]').tap();
  assert.ok((await draft.inputValue()).includes(idea));
  await dialog.locator('[data-key=board]').tap();
  assert.equal(await draft.inputValue(),question);
  await review.tap();
  await plan.locator('[data-leave-plan]').tap();
  assert.equal(await box.inputValue(),'');
  await open.tap();
  await dialog.waitFor();
  assert.equal(await draft.inputValue(),question);
  assert.deepEqual(posts,[]);
  await review.tap();
  await plan.locator('[data-allow-plan]').tap();
  await picker.waitFor();
  assert.equal(await picker.locator('[data-lead]').inputValue(),film.leadId);
  assert.equal(await box.inputValue(),question);
  await picker.locator('[data-apply]').tap();
  assert.deepEqual(posts,['permission=plan&mode=mission']);
  assert.equal(s.missions.list(p).length,0);
  const result=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===base+'/canvas');
  await page.locator('[data-send]').tap();
  const response=await result;
  assert.equal(response.status(),201,await response.text());
  assert.equal(new URLSearchParams(posts[1]).get('brief'),question);
  assert.ok(!decodeURIComponent(posts[1]).includes('mountain'));
  const [mission]=s.missions.list(p);
  assert.equal(mission.state,'draft');
  assert.deepEqual(s.missions.details(p,mission.id).tasks.map(task=>task.specialist),
    [film.lead,...film.members.map(person=>person.name)]);
  assert.deepEqual(errors,[]);
});
