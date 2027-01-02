import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {test} from 'node:test';
import {departments} from '../src/workspace/staff-store.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead,leadReviewTeam,roundtableTeam,reviewInvitations,focusedDepartment} from '../src/lead-review.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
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
const reviewSetup=t=>setup(t,{runner:{specialistTextConfigured:true,validateTask(){},
  listAgents:async()=>[specialistConsultant,...leadReviewTeam]}});
const permission={permission:'leads',mode:'mission'};
const allWorkers=[specialistConsultant.id,...leadReviewTeam.map(lead=>lead.id)].sort();

test('lead setup is explicit, plan only and cannot adopt another mode, permission record or worker',async t=>{
  const offline=await setup(t);
  assert.equal((await save(offline,permission)).status,409);
  assert.equal(offline.s.missions.scope(offline.p),undefined);
  const room=await reviewSetup(t);
  const {s,p}=room;
  const pending=await save(room,{...allow,mode:'yolo'});
  const basic=await pending.json();
  for(const request of [permission,{...permission,previous:basic.scopeId},
    {...allow,previous:basic.scopeId},{...permission,mode:'yolo',previous:randomUUID()},
    {...permission,mode:'yolo',previous:basic.scopeId,actions:'build'}]){
    assert.ok((await save(room,request)).status>=400);
  }
  assert.equal(s.missions.scope(p).id,basic.scopeId);
  const extra={...permission,previous:basic.scopeId,mode:'yolo'};
  const responses=await Promise.all([save(room,extra),save(room,extra)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
  const expanded=s.missions.scope(p);
  assert.notEqual(expanded.id,basic.scopeId);
  assert.equal(expanded.mode,'yolo');
  assert.deepEqual(expanded.agents,allWorkers);
  assert.deepEqual(expanded.actions,['plan']);
  assert.deepEqual(s.missions.list(p),[]);
  assert.equal(s.missions.productionSetup(p,'game').scopeId,expanded.id);
  assert.equal((await save(room,{...extra,previous:expanded.id})).status,409);
});

test('a custom setup or unfinished mission keeps the original authority',async t=>{
  for(const choice of ['workspace','actions','pending','automatic']){
    const room=await reviewSetup(t);
    const {s,p,tmp}=room;
    assert.equal((await save(room)).status,201);
    const scope=s.missions.scope(p);
    s.missions.saveScope(p,{mode:'mission',workspace:choice==='workspace'?tmp:scope.workspace,
      actions:choice==='actions'?['plan','test']:scope.actions,agentIds:scope.agents,automaticToolSearch:choice==='automatic'});
    if(choice==='pending')s.missions.create(p,{title:'Do this first',goal:'Check the next cut before changing the scene.'});
    const before=s.missions.scope(p);
    assert.equal((await save(room,{...permission,previous:before.id})).status,409,choice);
    assert.deepEqual(s.missions.scope(p),before);
  }
});

test('a lead review and a full roundtable are separate choices after setup on a phone',
  {skip:!chrome,timeout:40000},async t=>{
    const room=await reviewSetup(t);
    const {base,cookie,s,p}=room;
    const brief='How can a viewer spot the missing chair before choosing where to sit?';
    const id=s.postBrief(p,{id:randomUUID(),brief});
    const browser=await room.launch();
    const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:new URL(base).origin}]);
    page.setDefaultTimeout(7000);
    const errors=[],posts=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')posts.push([r.url(),r.postData()]);});
    await page.goto(base+'/canvas');
    const setup=page.locator('[data-setup-plan]'),box=page.locator('#lc-text');
    const secret='Keep this separate from the earlier brief.';
    await box.fill(secret);
    await page.locator('[data-setup-chat]').tap();
    await setup.locator('[data-plan-leads]').check();
    await setup.locator('[data-lead-option] > details > summary').tap();
    assert.ok(await setup.evaluate(d=>d.scrollWidth<=d.clientWidth));
    assert.equal(await setup.locator('ol li').count(),17);
    await setup.locator('[data-allow-plan]').tap();
    await page.locator('[data-meeting-hint]').waitFor();
    assert.deepEqual(posts,[[base+'/canvas/planning','permission=leads&mode=mission']]);
    assert.equal(await box.inputValue(),secret);
    assert.equal(s.missions.list(p).length,0);
    const tools=page.locator('[data-post="brief-'+id+'"] [data-leads]');
    await tools.locator('summary').tap();
    assert.match(await tools.innerText(),/three earlier briefs/);
    const convene=async(label,roles)=>{
      const wait=page.waitForResponse(r=>r.url()===base+'/missions/lead-review');
      await tools.getByRole('button',{name:label,exact:true}).tap();
      const response=await wait;
      assert.equal(response.status(),201,await response.text());
      const detail=s.missions.details(p,(await response.json()).id);
      assert.equal(detail.state,'draft');
      assert.deepEqual(detail.tasks.map(task=>task.agent_id),roles.map(role=>role.id));
      assert.ok(detail.tasks.every(task=>task.action==='plan'&&!task.run_state));
      assert.equal(JSON.stringify(detail).includes(secret),false);
      assert.equal(await box.inputValue(),secret);
    };
    await convene('Ask studio leads',leadReviewTeam);
    await convene('Convene roundtable',roundtableTeam);
    assert.deepEqual(errors,[]);
  });

test('a focused review freezes owner intent and excludes prior briefs unless the creator asks',async t=>{
  const room=await reviewSetup(t),{s,p,base,cookie}=room;
  const {scopeId}=await (await save(room,permission)).json();
  const earlier=Array.from({length:4},(_,i)=>'Earlier draft '+i);
  for (const brief of earlier) s.postBrief(p,{id:randomUUID(),brief});
  const briefId=s.postBrief(p,{id:randomUUID(),brief:'Which exit will the player pick?'});
  s.postBrief(p,{id:randomUUID(),brief:'Future edit.'});
  const goal='The player <b>recognizes</b> the flooded door.',guard='Leave the choice open.';
  const submit=fields=>fetch(base+'/missions/lead-review',{method:'POST',body:new URLSearchParams(fields),
    headers:{cookie,origin:new URL(base).origin,accept:'application/json'},redirect:'manual'});
  const form={briefId,expectedScopeId:scopeId,reviewGoal:goal,reviewGuard:guard};
  for(const change of [{reviewGoal:' '},{reviewGoal:'x'.repeat(241)},{reviewGuard:'x'.repeat(181)},{reviewGoal:'line\u0000'},
    {reviewHistory:'all'},{reviewHistory:'earlier'},{expectedScopeId:''},{expectedScopeId:randomUUID()},
    {group:'production-roundtable'},{group:'release-candidate-roundtable'}]){
    assert.ok([400,409].includes((await submit({...form,...change})).status));
  }
  assert.equal(s.missions.list(p).length,0);
  for(const fields of [{},{group:'roundtable'},{group:'roundtable',reviewHistory:'earlier'}]){
    const res=await submit({...form,...fields});
    assert.equal(res.status,201);
    const {id}=await res.json(),detail=s.missions.details(p,id);
    assert.equal(detail.state,'draft');
    assert.equal(detail.tasks.length,fields.group?17:3);
    for (const task of detail.tasks) {
      const review=JSON.parse(task.input).leadReview;
      assert.equal(review.intentReview,true);
      assert.deepEqual(review.reviewFocus,{goal,guard,history:fields.reviewHistory??'current'});
      assert.deepEqual(review.ownerContext??[],fields.reviewHistory?earlier.slice(1):[]);
      assert.doesNotMatch(task.input,/Future edit/);
    }
    const html=await (await fetch(base+'/missions/'+id,{headers:{cookie}})).text();
    assert.match(html,/data-review-focus/);
    assert.match(html,/&lt;b&gt;recognizes&lt;\/b&gt;/);
    assert.doesNotMatch(html,/<b>recognizes<\/b>/);
  }
});

test('department invitations keep a complete leadership chain and cannot fall back to a full meeting',async t=>{
  const room=await reviewSetup(t),{s,p,base,cookie}=room;
  const {scopeId}=await (await save(room,permission)).json();
  s.postBrief(p,{id:randomUUID(),brief:'Unrelated experiment.'});
  const briefId=s.postBrief(p,{id:randomUUID(),brief:'When should control come back?'});
  const submit=fields=>fetch(base+'/missions/lead-review',{method:'POST',redirect:'manual',
    headers:{cookie,origin:new URL(base).origin,accept:'application/json'},body:new URLSearchParams(fields)});
  const form={briefId,expectedScopeId:scopeId,group:'invited',reviewGoal:'Make the player turn.',reviewHistory:'current'};
  for(const heads of [undefined,'','qa-playtest-lead,qa-playtest-lead','qa-playtest-lead,project-lead',
    'npc-writer','main-studio-agent','unknown','producer-coordinator','qa-playtest-lead,']){
    assert.equal((await submit({...form,...(heads!==undefined&&{reviewHeads:heads})})).status,400);
  }
  const valid={...form,reviewHeads:'qa-playtest-lead,game-systems-lead'};
  for(const changes of [{group:'roundtable'},{group:'production-roundtable'},{reviewHistory:'earlier'},{reviewGoal:''}]){
    assert.equal((await submit({...valid,...changes})).status,400);
  }
  assert.equal((await submit([...Object.entries(valid),['group','roundtable']])).status,400);
  assert.equal((await submit({...valid,expectedScopeId:randomUUID()})).status,409);
  assert.equal(s.missions.list(p).length,0);
  assert.equal(reviewInvitations.length,6);
  for(const [,label,...ids] of reviewInvitations){
    const response=await submit({...form,reviewHeads:ids.toReversed().join(',')});
    assert.equal(response.status,201,label);
    const mission=s.missions.details(p,(await response.json()).id);
    assert.equal(mission.title,'Department review');
    assert.equal(mission.state,'draft');
    const team=roundtableTeam.filter(role=>!role.nominate||ids.includes(role.roleId));
    assert.equal(team.length,4+ids.length);
    assert.deepEqual(mission.tasks.map(t=>t.specialist),team.map(role=>role.name));
    const reviews=mission.tasks.map(t=>JSON.parse(t.input).leadReview);
    assert.deepEqual(reviews.map(r=>r.priorReports),team.map((_,i)=>i<team.length-2?0:i));
    for(const review of reviews){
      assert.deepEqual(review.ownerContext,[]);
      assert.deepEqual(review.reviewFocus.departments,team.filter(r=>r.nominate).map(r=>r.roleId));
    }
  }
});

test('on a phone saved crews change Canvas recipients without the old brief, approvals or model requests',
  {skip:!chrome,timeout:35000},async t=>{
    const room=await setup(t),{base,s,p,cookie}=room;
    await save(room);
    const people=departments.flatMap(team=>team.people.map(role=>role.id));
    const keep=(title,ids)=>s.workflows.staff.save(p,{kind:'staff',request:randomUUID(),title,brief:'Private ending.',
      reviews:['judges'],people:ids});
    keep('Rain on glass',['npc-writer','film-director','editor']);
    for(let i=0;i<11;i++)keep('Older crew '+i,['cinematographer']);
    keep('Full production',people);
    const page=await (await room.launch()).newPage({viewport:{width:320,height:700},hasTouch:true,isMobile:true});
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:new URL(base).origin}]);
    const errors=[],posts=[],el=selector=>page.locator(selector);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')posts.push([r.url(),r.postData()])});
    page.setDefaultTimeout(5000);
    await page.goto(base+'/canvas');
    const draft='How much time for the reveal?';
    await el('#lc-text').fill(draft);
    await el('[data-address]').tap();
    const browse=el('[data-browse-crews]'),preview=el('.lc-crew-book');
    const roles=()=>el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort());
    await browse.tap();
    await preview.getByText('Full production').tap();
    assert.ok(await preview.evaluate(d=>d.scrollWidth<=d.clientWidth));
    await preview.locator('[data-book-pick]').tap();
    assert.equal((await roles()).length,people.length);
    assert.ok(await el('[data-apply]').isDisabled());
    await el('[data-view=all]').tap();
    await browse.tap();
    await preview.getByText('Full production').tap();
    await preview.locator('select').selectOption({index:1});
    await preview.locator('[data-book-pick]').tap();
    assert.equal((await roles()).length,17);
    await browse.tap();
    await el('[data-book-more]').tap();
    await preview.getByText('Rain on glass').waitFor();
    await page.keyboard.press('Escape');
    assert.equal((await roles()).length,17);
    await browse.tap();
    await preview.getByRole('searchbox').fill('NPC');
    const old=preview.getByText('Rain on glass');
    await old.tap();
    assert.equal(await preview.locator('details').count(),2); // Full production also includes the NPC Writer.
    assert.doesNotMatch(await preview.innerText(),/Private ending|judges/iu);
    await preview.locator('[data-book-pick]').tap();
    assert.deepEqual(await roles(),['editor','film-director','npc-writer']);
    await el('[data-member=editor]').tap();
    await el('[data-apply]').tap();
    assert.equal(await el('#lc-text').inputValue(),draft);
    assert.match(await el('[data-selected]').innerText(),/Film Director/);
    assert.ok(posts.length>=4);
    for(const [url,body] of posts){
      assert.equal(url,base+'/workspace/lineups');
      assert.equal(JSON.parse(new URLSearchParams(body).get('data')).kind,'crew-rosters');
      assert.ok(!body.includes('reveal'));
    }
    assert.deepEqual(s.missions.list(p),[]);
    assert.deepEqual(errors,[]);
  });

test('choose a starting team, customize and reopen it on a phone without sending earlier briefs',
  {skip:!chrome,timeout:35000},async t=>{
    const room=await reviewSetup(t),{base,s,p,cookie}=room;
    await save(room,permission);
    const id=s.postBrief(p,{id:randomUUID(),brief:'Where will the player look?'});
    const page=await (await room.launch()).newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:new URL(base).origin}]);
    page.setDefaultTimeout(6000);
    await page.goto(base+'/canvas');
    const button=page.locator('[data-post="brief-'+id+'"] [data-frame-review]');
    const modal=page.locator('[data-focus-review]'),choose=modal.locator('[data-review-preset]');
    const count=modal.locator('[data-review-count]'),submit=modal.locator('[data-submit-review]');
    await button.tap();
    await modal.locator('[name=reviewGoal]').fill('Find the opening after the cut.');
    await modal.locator('[value=roundtable]').check();
    await modal.locator('[name=reviewHistory]').check();
    await modal.locator('[value=invited]').check();
    assert.match(await count.innerText(),/^7 contributors/);
    await choose.selectOption('control');
    assert.match(await count.innerText(),/^8 contributors/);
    await choose.selectOption('custom');
    assert.ok(await submit.isDisabled());
    const qa=modal.locator('[value=qa-playtest-lead]');
    await qa.check();
    await modal.locator('[value=game-systems-lead]').check();
    assert.match(await count.innerText(),/^6 contributors/);
    assert.ok(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth));
    await modal.locator('[data-leave-review]').tap();
    await button.tap();
    assert.equal(await choose.inputValue(),'custom');
    assert.equal(await qa.isChecked(),true);
    const wait=page.waitForResponse(res=>res.url()===base+'/missions/lead-review');
    await submit.tap();
    const response=await wait;
    assert.equal(response.status(),201,await response.text());
    const fields=new URLSearchParams(response.request().postData());
    assert.equal(fields.get('group'),'invited');
    assert.equal(fields.get('reviewHistory'),'current');
    assert.equal(fields.get('reviewHeads'),'game-systems-lead,qa-playtest-lead');
    const details=s.missions.details(p,(await response.json()).id);
    assert.equal(details.tasks.length,6);
    assert.equal(details.state,'draft');
  });

async function focusedReview(t){
  const room=await reviewSetup(t),{base,cookie,s,p}=room;
  const {scopeId}=await (await save(room,{...permission,mode:'yolo'})).json();
  const briefId=s.postBrief(p,{id:randomUUID(),brief:'Will they recognize the hidden exit in the entry hall?'});
  const goal='Recognize the open door.',guard='Keep the room unlit.';
  const response=await fetch(base+'/missions/lead-review',{method:'POST',headers:{cookie,origin:new URL(base).origin,
    accept:'application/json'},body:new URLSearchParams({briefId,expectedScopeId:scopeId,group:'roundtable',
    reviewGoal:goal,reviewGuard:guard})});
  const {id}=await response.json();
  const seen=[],ask='What did you notice first?',listenFor='I noticed the <glow> near the handle.';
  const backend={provider:'ollama',model:'studio:fixture',installedDigest:async()=>'a'.repeat(64),
    async complete({messages,format}){
      const data=JSON.parse(messages[1].content);
      seen.push(data);
      let content='Compare the two compositions.';
      if(data.eligibleSpecialists){
        const qa=data.roleId==='qa-playtest-lead';
        assert.equal(data.intendedExperience,goal);
        assert.equal(data.preserve,guard);
        if(qa)assert.deepEqual(format.properties.ask.enum,data.questionOptions);
        content=JSON.stringify(qa?{ask,listenFor,nominee:''}:{proposal:'Try the door in silhouette.',
          check:'Ask which side feels open.',nominee:data.roleId==='art-assets-lead'?data.eligibleSpecialists[0].id:''});
      }else if(data.assignments){
        const options=['Low angle','Wide shot'].map((title,i)=>({title,goal,tradeoff:'Lose the 100 mm shot.',
          tasks:[{assignment:data.assignments[0].number,action:'plan',instructions:i?
            'Use a platformer in the rainforest with a 28 mm lens. Glance at the arch.':'Try stealth in a gallery with one guard and an 85 mm lens.'}]}));
        content=JSON.stringify({recommendation:2,rationale:'Show the space.',options});
      }
      return {complete:true,message:{role:'assistant',content}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:s.ollamaJobs,backend})});
  const worker=createMissionWorker({missions:s.missions,runner,interval:0});
  t.after(()=>worker.stop());
  for(const task of s.missions.details(p,id).tasks){
    for(let i=0;i<2;i++){assert.equal(await worker.tick(),true);await runner.stop();}
    const result=s.missions.details(p,id).tasks.find(row=>row.id===task.id);
    assert.equal(result.run_state,'completed',result.last_error);
  }
  return {room,id,seen,ask,listenFor,goal,guard};
}

test('a focused roundtable sends a blind question separately from its prediction and defers unused nominees',async t=>{
  const {room:{base,cookie},id,seen,ask,listenFor}=await focusedReview(t);
  assert.equal(seen.length,17);
  assert.equal(seen.at(-1).assignments.filter(row=>row.roleId).length,1);
  assert.ok(seen.at(-2).reports.some(report=>report.report.includes(ask)&&report.report.includes(listenFor)));
  const page=await (await fetch(base+'/missions/'+id,{headers:{cookie}})).text();
  const question=page.match(/download="audience-question.txt" href="data:text\/plain;charset=utf-8,([^"]+)"/u);
  assert.equal(decodeURIComponent(question[1]),ask);
  assert.match(page,/Proposed tests · 1 <span>Can wait · 11/);
  assert.match(page,/&lt;glow&gt;/);
  assert.doesNotMatch(page,/<glow>/);
  const qa=focusedDepartment('qa-playtest-lead');
  assert.throws(()=>qa.read(JSON.stringify({ask:'Did you see the secret exit?',listenFor,nominee:''})));
  assert.throws(()=>qa.read(JSON.stringify({ask,listenFor,nominee:'npc-writer'})));
});

test('rehearse a completed proposal in four private editors without drafting another mission',async t=>{
  const {room:{base,p,other,s,cookie},id,guard,goal}=await focusedReview(t);
  const project=new URL(base).pathname;
  const get=async path=>fetch(new URL(path,base),{headers:{cookie}});
  const links=html=>Array.from(html.matchAll(/href="([^"]+\?lines=%7B%22option%22[^"]+)"/gu),m=>m[1]);
  const urls=links(await (await get(base+'/missions/'+id)).text());
  assert.equal(urls.length,8);
  assert.deepEqual(links(await (await get(base+'/canvas')).text()),urls);
  assert.deepEqual(links(await (await get(base)).text()),urls);
  for(const [i,path] of urls.entries()){
    const second=i>=4;
    assert.ok(path.startsWith(project+'/'));
    assert.doesNotMatch(decodeURIComponent(path),/guard|stealth|framing|platformer|angle|room/iu);
    const response=await get(path);
    assert.equal(response.status,200,path);
    const html=await response.text();
    assert.ok(html.includes(guard)&&html.includes(goal));
    assert.ok(html.includes(second?'rainforest':'85 mm lens'));
    assert.ok(!html.includes(second?'85 mm lens':'rainforest'));
    assert.ok(html.includes(urls[(i+4)%8]));
    if(i%4<2){
      const settings=html.match(i%4===0?/data-film-stage="([^"]+)"/u:/data-lv-game="([^"]+)"/u)[1];
      assert.doesNotMatch(settings,/85 mm lens|rainforest with|hidden exit|Tradeoff|Lose the|room unlit|open door/iu);
      const config=JSON.parse(settings.replaceAll('&quot;','"'));
      if(i%4===0){
        assert.equal(config.plan.shots[0].lens,second?28:85);
        assert.ok(config.plan.dressing.some(o=>o.kind==='arch'));
        assert.doesNotMatch(settings,/entry hall/iu);
      }
      else if(second)assert.equal(config.data.theme,'Rainforest');
      else assert.deepEqual([config.data.genre,config.data.route,config.data.guards],['stealth','Gallery','One']);
    }
  }
  const query=new URL(urls[0],base).searchParams.get('lines');
  const {option}=JSON.parse(query);
  const wrong=[...option];wrong[2]=1;
  for(const value of [{option:wrong},{option:[...option,0]},{option,trial:option},{option:option.slice(0,-1)}]){
    assert.throws(()=>s.missions.canvasLines(p,JSON.stringify(value)),/original planning review/u);
  }
  assert.equal((await get(urls[0].replace(p,other))).status,409);
  assert.equal(s.missions.list(p).length,1);
});

test('compare the two proposals on a phone and take a chosen camera or playtest into the editor',
  {skip:!chrome,timeout:40000},async t=>{
  const {room,id}=await focusedReview(t);
  const {base,p,other,s,cookie}=room;
  const browser=await room.launch();
  const c=await browser.newContext({viewport:{width:320,height:780},isMobile:true,hasTouch:true});
  c.setDefaultTimeout(7500);
  const [name,value]=cookie.split('=');
  await c.addCookies([{name,value,url:new URL(base).origin}]);
  const m=await c.newPage(),errors=[],posts=[];
  c.on('weberror',error=>errors.push(error.error().message));
  c.on('request',r=>{if(r.method()==='POST')posts.push(r.url())});
  await m.goto(base+'/canvas');
  const target=await m.locator('.compare-options').getAttribute('href');
  const pair=new URL(target,base);
  const [mission,task,first,second]=JSON.parse(pair.searchParams.get('pair'));
  assert.equal(mission,id);
  assert.equal((await room.send(pair.href.replace(p,other))).status,409);
  const stale=new URL(pair);
  stale.searchParams.set('pair',JSON.stringify([mission,task,second,first]));
  assert.equal((await room.send(stale.href)).status,409);
  const r=await m.goto(pair.href);
  assert.equal(r.status(),200);
  const fit=async()=>assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await m.locator('.oc-transport:not([inert])').waitFor();
  await fit();
  const caption=m.locator('[data-oc-shot]').first(),clock=m.locator('[data-oc-time]');
  assert.match(await m.locator('[data-oc-diff]').innerText(),/A glances in option 2 at frame 19/u);
  await m.locator('[data-oc-glance="19"]').tap();
  assert.equal(await clock.innerText(),'19 / 120');
  assert.equal(await m.locator('[data-oc-shot]').last().innerText(),'A glances');
  assert.equal(await caption.innerText(),'Shot 1');
  await m.locator('[data-oc-frame]').evaluate(el=>{el.value='36';el.dispatchEvent(new Event('input'));});
  assert.equal(await caption.innerText(),'Shot 1');
  await m.locator('[data-oc-next]').tap();
  assert.equal(await caption.innerText(),'Shot 2');
  await m.locator('[data-oc-prev]').tap();
  assert.equal(await caption.innerText(),'Shot 1');
  await m.locator('[data-oc-opening]').last().selectOption('dolly');
  assert.equal(await clock.innerText(),'1 / 120');
  await m.locator('[data-oc-play]').tap();
  await m.waitForFunction(()=>Number(document.querySelector('[data-oc-frame]').value)>1);
  await m.locator('[data-oc-play]').tap();
  const open=async (link,attr)=>{
    const [tab]=await Promise.all([c.waitForEvent('page'),m.locator(link).last().tap()]);
    const el=tab.locator('['+attr+']:not([inert])');
    const data=JSON.parse(await el.getAttribute(attr));
    assert.equal(await tab.evaluate(()=>window.opener),null);
    await tab.close();
    return data;
  };
  const film=await open('[data-oc-edit-film]','data-film-stage');
  assert.equal(film.plan.a.glance.at,18);
  assert.deepEqual(film.plan.shots.map(shot=>[shot.lens,shot.endLens]),[[35,85],[65,undefined],[65,undefined]]);
  await m.locator('[data-oc-mode=game]').tap();
  const diff=m.locator('[data-oc-diff]');
  assert.match(await diff.textContent(),/Different genres/u);
  await m.locator('[data-oc-genre]').last().selectOption('stealth');
  await m.locator('[data-oc-test]').last().selectOption('first');
  assert.match(await diff.textContent(),/1 → 1.5/u);
  const swap=m.locator('[data-oc-try="1"]');
  const pending=m.waitForResponse(r=>r.url().includes('/canvas/rehearse?type=player'));
  await swap.tap();
  const player=await pending;
  assert.equal(player.status(),200);
  assert.match(player.headers()['content-security-policy'],/sandbox allow-scripts/u);
  assert.doesNotMatch(await player.text(),/Try stealth|85 mm lens|rainforest with|Recognize the open|hidden exit|room unlit/u);
  await m.frameLocator('iframe').locator('[data-lv-game]:not([inert])').waitFor();
  await fit();
  await m.locator('[data-oc-test]').last().selectOption('second');
  assert.equal(await m.locator('iframe').count(),0);
  const game=await open('[data-oc-edit-game]','data-lv-game');
  assert.equal(game.data.exposure,.5);
  assert.equal(game.data.genre,'stealth');
  await m.locator('[data-oc-mode=film]').tap();
  assert.equal(await m.locator('[data-oc-opening]').last().inputValue(),'dolly');
  assert.equal(s.missions.list(p).length,1);
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[]);
  await c.close();
});

test('a phone keeps the focus separate by brief and scope and submits only the chosen team',
  {skip:!chrome,timeout:35000},async t=>{
    const room=await reviewSetup(t),{base,s,p,cookie}=room;
    const {scopeId}=await (await save(room,{...permission,mode:'yolo'})).json();
    const earlier=s.postBrief(p,{id:randomUUID(),brief:'Earlier idea.'});
    const id=s.postBrief(p,{id:randomUUID(),brief:'Should we follow the rider?'});
    const page=await (await room.launch()).newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:new URL(base).origin}]);
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/canvas');
    const box=page.locator('#lc-text');
    await box.fill('Unrelated message in progress.');
    const open=brief=>page.locator('[data-post="brief-'+brief+'"] [data-frame-review]').tap();
    const modal=page.locator('[data-focus-review]'),submit=modal.locator('[data-submit-review]');
    const goal=modal.locator('[name=reviewGoal]'),history=modal.locator('[name=reviewHistory]');
    await open(id);
    await modal.locator('[data-read-brief] summary').tap();
    assert.match(await modal.innerText(),/follow the rider/);
    await goal.fill('Let the viewer hesitate.');
    await modal.locator('[name=reviewGuard]').fill('Keep the rider in sight.');
    await modal.locator('[value=roundtable]').check();
    await history.check();
    assert.ok(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth));
    await page.keyboard.press('Escape');
    await open(earlier);
    assert.equal(await goal.inputValue(),'');
    assert.equal(await history.isVisible(),false);
    await modal.locator('[data-leave-review]').tap();
    await open(id);
    assert.equal(await goal.inputValue(),'Let the viewer hesitate.');
    assert.equal(await history.isChecked(),true);
    assert.equal(await submit.innerText(),'Run review · Scoped YOLO');
    await modal.locator('input[type=radio]').first().check();
    assert.equal(await history.isVisible(),false);
    const sent=page.waitForResponse(res=>res.url()===base+'/missions/lead-review');
    await submit.tap();
    const response=await sent;
    assert.equal(response.status(),201,await response.text());
    const fields=Object.fromEntries(new URLSearchParams(response.request().postData()));
    assert.deepEqual(fields,{briefId:id,expectedScopeId:scopeId,reviewGoal:'Let the viewer hesitate.',
      reviewGuard:'Keep the rider in sight.',reviewHistory:'current'});
    await modal.waitFor({state:'hidden'});
    assert.equal(s.missions.details(p,(await response.json()).id).tasks.length,3);
    assert.equal(await box.inputValue(),'Unrelated message in progress.');
    assert.deepEqual(errors,[]);
  });

test('a creator adds the roundtable to an existing chat without sending a draft or changing approval mode',
  {skip:!chrome,timeout:36000},async t=>{
    const room=await reviewSetup(t);
    const {base,cookie,s,p}=room;
    const basic=await (await save(room,{...allow,mode:'yolo'})).json();
    const browser=await room.launch();
    const page=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,isMobile:true});
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:new URL(base).origin}]);
    page.setDefaultTimeout(6000);
    const errors=[],posts=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')posts.push([r.url(),r.postData()]);});
    await page.goto(base+'/canvas');
    const open=page.locator('[data-more-planning]'),modal=page.locator('[data-expand-plan]');
    const box=page.locator('#lc-text');
    await box.fill('A separate unsent idea for this room.');
    await open.tap();
    assert.match(await modal.innerText(),/Scoped YOLO/);
    await modal.locator('[data-close-extra]').tap();
    assert.equal(s.missions.scope(p).id,basic.scopeId);
    await open.tap();
    await modal.locator('[data-add-extra]').tap();
    await page.locator('[data-meeting-hint]').waitFor();
    assert.deepEqual(posts,[[base+'/canvas/planning','permission=leads&mode=yolo&previous='+basic.scopeId]]);
    assert.equal(s.missions.scope(p).mode,'yolo');
    assert.deepEqual(s.missions.scope(p).agents,allWorkers);
    assert.deepEqual(s.missions.list(p),[]);
    assert.equal(await box.inputValue(),'A separate unsent idea for this room.');
    await page.locator('[data-address]').tap();
    assert.match(await page.locator('[data-team-mode]').innerText(),/Scoped YOLO/);
    await page.goto(base+'/canvas');
    assert.equal(await open.count(),0);
    assert.deepEqual(errors,[]);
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

test('ask the crew from a paused rehearsal, cancel to the same frame and draft just one observation',
  {skip:!chrome,timeout:45000},async t=>{
  const routed=[];
  const host=await setup(t,{runner:{specialistTextConfigured:true,listAgents:async()=>[specialistConsultant,studioLead],
    validateTask(task,input){if(input?.specialistWork)routed.push(input);}}}),{cookie,s,p,base}=host;
  s.postBrief(p,{id:randomUUID(),brief:'A fast platformer with high jumps. A six second anime film in a moonlit courtyard. Add two lamps. Secret name.'});
  const page=await (await host.launch()).newPage({viewport:{width:360,height:812},isMobile:true,hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  page.setDefaultTimeout(7600);
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.postData());});
  await page.goto(base+'/canvas');
  const desk=page.locator('[data-first-desk]'),ask=desk.locator('[data-consult]');
  const box=page.locator('#lc-text'),dialog=page.locator('.lc-pitch');
  const picker=page.getByRole('dialog',{name:'Ask the team'}),note=dialog.locator('#lc-pitch-note'),question=dialog.locator('textarea');
  const review=dialog.locator('.action');
  await page.locator('[data-rehearse=game]').tap();
  await box.fill('My other question.');
  await ask.tap();
  assert.equal(await dialog.isVisible(),false);
  assert.equal(await box.inputValue(),'My other question.');
  await box.fill('');
  await ask.tap();
  assert.match(await question.inputValue(),/Jump height 4.5 tiles/);
  assert.doesNotMatch(await question.inputValue(),/Secret|anime/);
  await dialog.locator('[data-key=solo]').tap();
  assert.match(await dialog.locator('h3').innerText(),/Sidescroller/);
  await note.fill('I missed the first gap.');
  await dialog.locator('[data-leave-plan]').tap();
  await ask.focus();
  await desk.locator('[data-return-brief]').tap();
  await page.locator('[data-rehearse=film]').tap();
  const clock=desk.locator('input[type=range]');
  await clock.fill('93');
  await ask.tap();
  assert.equal(await note.inputValue(),'');
  const initial=await question.inputValue();
  assert.match(initial,/Frame 93 of 120 at 24 fps. Shot 3 starts on frame 85/);
  assert.match(initial,/scene 92, shot 8/);
  assert.doesNotMatch(initial,/Secret|platformer|first gap/);
  const observation='The left edge cuts through the hand.';
  await note.fill('a'.repeat(1590));
  assert.equal(await review.isDisabled(),true);
  await note.fill(observation);
  await dialog.locator('[data-key=staging]').tap();
  assert.equal(await note.inputValue(),observation);
  assert.notEqual(await question.inputValue(),initial);
  await dialog.locator('[data-key=designsheet]').tap();
  assert.match(await dialog.locator('summary').innerText(),/Art.+5 specialists/u);
  assert.match(await question.inputValue(),/2 Standing lamp/u);
  assert.doesNotMatch(await question.inputValue(),/Secret|platformer|Add two lamps/);
  assert.equal(await review.isDisabled(),false);
  await dialog.locator('[data-key=coverage]').tap();
  assert.equal(await question.inputValue(),initial);
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.deepEqual(posts,[]);
  await review.tap();
  await page.locator('[data-setup-plan] [data-allow-plan]').tap();
  await picker.waitFor();
  assert.equal(await picker.locator('[data-lead]').inputValue(),'cinematics-editorial-lead');
  await picker.locator('[data-cancel]').tap();
  assert.equal(await box.inputValue(),'');
  assert.equal(await clock.inputValue(),'93');
  await ask.tap();
  assert.equal(await note.inputValue(),observation);
  await dialog.locator('[data-key=solo]').tap();
  await review.tap();
  await picker.locator('[data-apply]').tap();
  const draft=await box.inputValue();
  await box.fill('');
  assert.ok(await page.locator('[data-test-context]').isVisible());
  await box.fill(draft);
  assert.ok(draft.includes(observation)&&draft.includes('Frame 93'));
  assert.equal(s.missions.list(p).length,0);
  const sent=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===base+'/canvas');
  await page.locator('[data-send]').tap();
  const result=await sent;
  assert.equal(result.status(),201,await result.text());
  assert.equal(posts.length,2);
  assert.equal(new URLSearchParams(posts[1]).get('brief'),draft);
  assert.doesNotMatch(decodeURIComponent(posts[1]),/Secret|other question|first gap/);
  const [mission]=s.missions.list(p);
  assert.equal(mission.state,'draft');
  assert.deepEqual(s.missions.details(p,mission.id).tasks.map(t=>t.specialist),['Cinematographer']);
  assert.ok(routed.length);
  for(const input of routed){
    assert.equal(input.reviewOnly,true);
    assert.deepEqual(input.specialistWork.project,{media:'film'});
    assert.deepEqual(input.specialistGuides,[]);
    assert.ok(!input.projectDecisions&&!input.specialistWork.gameDesign);
    assert.equal(input.canvasQuestion.openingTake.frame,92);
    assert.deepEqual(input.canvasQuestion.openingTake.plan.dressing.map(o=>o.kind),['lamp','lamp']);
    assert.doesNotMatch(JSON.stringify(input),/Secret name|My other question|Private notes|Private scene/);
  }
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
