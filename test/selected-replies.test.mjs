import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {studio} from './fixtures/scene-studio.mjs';
import {replyOffers,trialKey} from '../src/selected-replies.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const answers=[
  'Let the runner pause behind the arch. Unchosen camera note.',
  'Make the arch glow on approach. Unchosen play note.',
  'Hold the cut through the first step. Unchosen editing note.'
];
const direction='What changes if we keep the pause but shorten the glow?';

async function start(t,file,replies=answers){
  const packets=[];
  let runner;
  const host=await studio(t,db=>{
    const localText=createLocalTextRunner({jobs:db.ollamaJobs,backend:{
      provider:'ollama',model:'selection:fixture',async installedDigest(){return 'c'.repeat(64);},
      async complete({messages,format}){
        const packet=JSON.parse(messages[1].content);
        const content=format?.properties?.tradeoff ? JSON.stringify({
          change:'Let the runner pause as the arch lights up.',tradeoff:'The shorter glow might hide the step.',
          compare:'Try the same move after watching and after skipping.',
          observe:'Count the first steps that reach the arch.'}) : replies[packets.length%3];
        packets.push(packet);
        return {complete:true,message:{role:'assistant',content}};
      }
    }});
    runner=createProductionRunner({openBot:{async listAgents(){return [];}},localText});
    return {runner};
  },file);
  const {store,p,send}=host;
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();});
  const scope=mode=>({workspace:tmpdir(),mode,agentIds:[specialistConsultant.id],actions:['plan']});
  const scopeId=missions.saveScope(p,scope('mission'));
  const path='/studio/projects/'+p+'/canvas';
  const ask=async(fields,where=path)=>send(where,{askTeam:'yes',scopeId,brief:direction,id:randomUUID(),'role-project-lead':'yes',...fields});
  async function run(id){
    const draft=missions.details(p,id);
    assert.equal(draft.state,'draft');
    assert.equal((await send('/studio/projects/'+p+'/missions/'+id+'/authorize',{mode:'mission',reviewed:draft.reviewKey})).status,303);
    for(let i=0;i<draft.tasks.length*2;i++){
      assert.equal(await worker.tick(),true);
      await runner.stop();
    }
    for(const task of missions.details(p,id).tasks)assert.equal(task.run_state,'completed',task.last_error??task.answer);
  }
  async function seed(fields={}){
    const response=await ask({'role-project-lead':'no','role-animator':'yes','role-gameplay-designer':'yes','role-editor':'yes',
      brief:'Private first direction. How do we show the exit?',...fields});
    assert.equal(response.status,303);
    const id=response.headers.get('location').split('/').at(-1);
    await run(id);
    const rows=store.conversation(p).recent.filter(row=>row.mission_id===id);
    const [offer]=replyOffers(rows).values();
    return JSON.parse(offer).replies.map(row=>[row.id,0,row.stamp]);
  }
  return {...host,missions,worker,scopeId,scope,path,ask,seed,run,packets};
}

test('a reply reopens the original shot or level after a replacement pitch, with no private background in model input',async t=>{
  const {store,p,other,seed,ask,send,packets,missions,path,run}=await start(t);
  const brief='A fast stealth game. A six second film with two friends in a courtyard at night. Hidden screenplay.';
  const id=randomUUID();
  store.postBrief(p,{id,brief});
  const token=id+'.0.'+brief.length;
  const film=token+'/film/92',game=token+'/game/stealth';
  for(const firstLook of [token+'/film/120',token+'/film/-1',token+'/game/unknown',token+'/film/01',token])
    assert.equal((await ask({firstLook})).status,400);
  for(const extra of [{selectedLines:'[]'},{revisionId:randomUUID()},{replyTo:randomUUID()},{standalone:'yes'}])
    assert.equal((await ask({firstLook:film,...extra})).status,400);
  assert.equal((await ask({firstLook:film.replace(id,other)})).status,409);
  const request=randomUUID();
  const one=await seed({id:request,brief:direction,firstLook:film});
  const two=await seed({brief:direction,firstLook:game});
  assert.equal((await ask({id:request,brief:direction,firstLook:game})).status,409);
  store.postBrief(p,{id:randomUUID(),brief:'A different project pitch.'});
  assert.equal((await ask({firstLook:film})).status,409);
  assert.equal(missions.list(p).length,2);
  assert.equal(packets.length,6);
  for(const packet of packets){
    assert.equal(packet.missionGoal,direction);
    assert.doesNotMatch(JSON.stringify(packet),/Secret ending|Private author|Hidden screenplay|nightcourt|openingTake/);
  }
  const open=async (desk,picks,suffix='')=>{
    const link=path.slice(0,-'canvas'.length)+desk+'?lines='+encodeURIComponent(JSON.stringify(picks))+suffix;
    const response=await send(link);
    assert.equal(response.status,200);
    return response.text();
  };
  const html=await open('film-stage',one);
  const config=JSON.parse(html.match(/data-film-stage="([^"]+)"/u)[1].replaceAll('&quot;','"'));
  assert.equal(config.startingFrame,92);
  assert.equal(config.plan.set,'nightcourt');
  assert.ok(config.partner);
  assert.doesNotMatch(html,/Hidden screenplay|different project pitch/);
  const levels=await open('levels',{trial:two[0]});
  assert.match(levels,/Your rehearsal · Stealth/);
  assert.doesNotMatch(levels,/Hidden screenplay|different project pitch/);
  assert.match(await open('levels',two,'&genre=life'),/From Canvas · Household/);
  // Carry an exact take through another round even when the initial text has retired.
  for(const route of [{replyTo:one[0][0]},{selectedLines:JSON.stringify(one.slice(0,2))}]){
    const next=await ask(route);
    assert.equal(next.status,303);
    const mission=next.headers.get('location').split('/').at(-1);
    await run(mission);
    const row=store.conversation(p).recent.find(r=>r.mission_id===mission&&trialKey(r));
    const reopened=await open('film-stage',{trial:[row.id,0,trialKey(row)]});
    assert.match(reopened,/Rehearsal from frame 93/);
    assert.doesNotMatch(JSON.stringify(packets.at(-1)),/Secret ending|Hidden screenplay|openingTake/);
  }
});

test('one question owns the quotes and only selected lines go to the next specialist',async t=>{
  const {missions,scope,store,other,p,ask,seed,run,worker,send,packets}=await start(t);
  const first=await seed(),second=await seed();
  const [a,b,c]=first;
  const combine=(keys,fields={},path)=>ask({selectedLines:JSON.stringify(keys),...fields},path);
  for(const selection of [[],[a],[a,a],[a,[a[0],1,a[2]]],[a,b,c,second[0]],[a,second[1]],
      [a,['no',0,b[2]]],[a,[b[0],-1,b[2]]],[a,[b[0],200,b[2]]],[a,[b[0],0,'a'.repeat(64)]],[b,{}]]){
    assert.equal((await combine(selection)).status,409);
  }
  for(const mix of [{replyTo:a[0]},{suggestCrew:'yes'},{teamPlan:'yes'},{revisionId:randomUUID()},
      {handoffLead:'producer'},{standalone:'yes'},{askTeam:''},{checkInTask:a[0]}]){
    assert.equal((await combine([a,b],mix)).status,400);
  }
  const another=store.missions.saveScope(other,scope('mission'));
  assert.equal((await combine([a,b],{scopeId:another},'/studio/projects/'+other+'/canvas')).status,409);
  assert.equal(missions.list(other).length,0);
  assert.equal(missions.list(p).length,2);
  const request={id:randomUUID()};
  const response=await combine([a,b],request);
  assert.equal(response.status,303);
  assert.equal((await combine([a,b],request)).headers.get('location'),response.headers.get('location'));
  assert.equal((await combine([a,c],request)).status,409);
  const id=response.headers.get('location').split('/').at(-1);
  assert.equal(await worker.tick(),false);
  const draft=missions.details(p,id);
  const selection=draft.canvasQuestion.source.selection;
  assert.equal(selection.quotes.length,2);
  assert.deepEqual(selection.quotes.map(q=>q.postId),[a[0],b[0]]);
  assert.equal(draft.title,'Combine replies');
  const page=await (await send('/studio/projects/'+p+'/missions/'+id)).text();
  for(const [task] of [a,b])assert.ok(page.includes('/missions/'+selection.missionId+'#task-'+task));
  assert.ok(!page.includes('#task-'+c[0]));
  await run(id);
  const reply=missions.details(p,id).tasks[0].answer;
  assert.match(reply,/Try · Let the runner.*\nTradeoff · The shorter.*\nCompare · Try the same.*\nWatch for · Count/);
  const last=packets.at(-1);
  assert.equal(last.missionGoal,direction);
  assert.equal(last.sourcePost.text,selection.quotes.map(q=>q.author+' · '+q.line).join('\n\n'));
  const printed=JSON.stringify(last);
  assert.doesNotMatch(printed,/Private first direction|Secret ending|Private book|Unchosen/);
  for(const token of [selection.missionId,a[0],b[0],a[2]])assert.ok(!printed.includes(token));
});

test('changed sources stop a quote at selection, approval and dispatch',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-selected-lines-'));
  const file=join(root,'studio.sqlite');
  const {seed,ask,send,worker,missions,p,packets}=await start(t,file);
  const picks=(await seed()).slice(0,2),fields={selectedLines:JSON.stringify(picks)};
  const db=new DatabaseSync(file);
  t.after(async()=>{
    db.close();
    await rm(root,{force:true,recursive:true,maxRetries:3});
  });
  const task=picks[0][0];
  const {answer}=db.prepare('SELECT answer FROM mission_run WHERE task_id=?').get(task);
  const change=value=>db.prepare('UPDATE mission_run SET answer=? WHERE task_id=?').run(value,task);
  change('A replacement suggestion.');
  assert.equal((await ask(fields)).status,409);
  change(answer);
  const url=(await ask(fields)).headers.get('location');
  const draft=()=>missions.details(p,url.split('/').at(-1));
  const approve=()=>send(url+'/authorize',{mode:'mission',reviewed:draft().reviewKey});
  change(answer+' Extra words.');
  assert.equal((await approve()).status,409);
  change(answer);
  assert.equal((await approve()).status,303);
  change('An answer from a later run.');
  assert.equal(await worker.tick(),true);
  assert.equal(draft().tasks[0].run_state,'failed');
  assert.match(draft().tasks[0].last_error,/selected replies/);
  assert.equal(packets.length,3);
});

test('Canvas selections stay private and cannot mix questions, projects or scene sources',async t=>{
  const {p,other,seed,send,missions,packets}=await start(t);
  const first=await seed(),second=await seed();
  const selected=lines=>'?lines='+encodeURIComponent(JSON.stringify(lines));
  for(const desk of ['short','moment','levels','film-stage']){
    const open=(keys,owner=p,extra='')=>send('/studio/projects/'+owner+
      (['levels','film-stage'].includes(desk)?'/'+desk:'/story-lab/'+desk)+selected(keys)+extra);
    const one=await open({trial:first[0]});
    assert.equal(one.status,200);
    const body=await one.text();
    assert.match(body,desk==='levels'?/data-lv-advice/:desk==='film-stage'?/data-fs-advice/:/data-canvas-lines/);
    assert.doesNotMatch(body,/Unchosen|Private first direction|How do we show the exit/);
    assert.equal((await open([first[0],second[1]])).status,409);
    assert.equal((await open([first[0],first[0]])).status,409);
    assert.equal((await open({trial:first[0]},other)).status,409);
    assert.equal((await open({trial:[first[0][0],0,'1'.repeat(64)]})).status,409);
    for(const extra of ['&path=other','&view=game','&lines=','&crew='+randomUUID()])
      assert.equal((await open(first,p,extra)).status,400);
  }
  assert.equal(missions.list(p).length,2);
  assert.equal(packets.length,6);
});

test('try chosen Canvas settings in all six game editors and save only the move that worked',{skip:!chrome,timeout:60000},async t=>{
  const {chromium}=await import('playwright-core');
  const sample=['Try a fast platformer with high jumps at night by a winter garden. Private map.',
    'Try a slow museum patrol at sunset and a forest on the rooftop. Private cast.',
    'Use an early lunch and a wide angle on the neon greenhouse. Private location.'];
  const {seed,origin,path,store,p,send,packets,accessKey}=await start(t,undefined,sample);
  const picks=await seed(),base=path.slice(0,-'canvas'.length)+'levels';
  const lines=base+'?lines='+encodeURIComponent(JSON.stringify(picks));
  for(const suffix of ['&genre=unsupported','&from=job','&genre=quest&drawing=1','&genre=quest&genre=voxel'])
    assert.equal((await send(lines+suffix)).status,400);
  const wrong=base+'?lines='+encodeURIComponent(JSON.stringify([[picks[0][0],0,'0'.repeat(64)]]));
  assert.equal((await send(wrong)).status,409);
  const browser=await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
  await ctx.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin}});
  const errors=[],posts=[];
  ctx.on('weberror',event=>errors.push(event.error().message));
  ctx.on('request',r=>{if(r.method()==='POST')posts.push(r.postData())});
  const page=await ctx.newPage();
  await page.goto(origin+path);
  await page.locator('[data-combine]').last().tap();
  const box=page.getByRole('dialog',{name:'Combine replies'});
  for(const group of await box.locator('fieldset').all())await group.getByRole('checkbox').first().check();
  await box.locator('select').selectOption('level');
  const [game]=await Promise.all([ctx.waitForEvent('page'),box.locator('[data-rehearse-lines]').tap()]);
  ctx.setDefaultTimeout(6000);
  const root=game.locator('[data-lv-game]:not([inert])');
  const panel=root.locator('[data-lv-advice]');
  await panel.waitFor();
  assert.equal(await game.evaluate(()=>window.opener),null);
  assert.doesNotMatch(decodeURIComponent(game.url()),/platformer|winter|Private/);
  assert.doesNotMatch(await panel.textContent(),/Private|Unchosen|Animator/);
  assert.equal(await panel.locator('article').count(),3);
  for(const line of sample)assert.ok((await panel.innerText()).includes(line.split('. ')[0]));
  for(const [genre,attr,key,value] of [
    ['quest','q-field','theme','Snow'],['life','life-key','home','Skyline'],
    ['voxel','vx-option','biome','Snow'],['stealth','lv-setting','theme','Orchid'],
    ['shooter','lv-setting','fov','85']
  ]){
    const tab=await ctx.newPage();
    const url=await panel.locator('a[href$="genre='+genre+'"]').getAttribute('href');
    await tab.goto(origin+url);
    const draft=tab.locator('[data-lv-game]:not([inert])');
    const button=draft.locator('[data-lv-try="'+key+'"][data-value="'+value+'"]').first();
    await button.waitFor();
    const field=draft.locator('[data-'+attr+'="'+key+'"]'),before=await field.inputValue();
    assert.notEqual(before,value,genre);
    await button.tap();
    assert.equal(await field.inputValue(),value,genre);
    await button.tap();
    assert.equal(await field.inputValue(),before,genre);
    assert.ok(await tab.evaluate(()=>innerWidth>=document.documentElement.scrollWidth),genre);
    await tab.close();
  }
  const rise=root.locator('[data-lv-setting=rise]'),tryRise=panel.locator('[data-lv-try=rise]');
  await tryRise.tap();
  assert.equal(await rise.inputValue(),'4.5');
  assert.match(await tryRise.innerText(),/Undo.*3.5/);
  await root.locator('[data-lv-start]').tap();
  await root.locator('[data-lv-back]').tap();
  await tryRise.tap();
  assert.equal(await rise.inputValue(),'3.5');
  assert.ok(await game.evaluate(()=>innerWidth>=document.documentElement.scrollWidth));
  await tryRise.tap();
  assert.equal(posts.length,0);
  await root.locator('[data-lv-save]').tap();
  const link=game.locator('[data-lv-html]');
  await link.waitFor();
  assert.equal(await game.locator('[data-lv-advice]').count(),0);
  assert.equal(await rise.inputValue(),'4.5');
  assert.equal(posts.length,1);
  const html=await (await ctx.request.get(origin+await link.getAttribute('href'))).text();
  const exported=await game.evaluate(markup=>JSON.parse(new DOMParser().parseFromString(markup,'text/html')
    .querySelector('[data-lv-game]').dataset.lvGame),html);
  assert.equal(exported.level.rise,4.5);
  for(const text of [decodeURIComponent(posts[0]),html]){
    assert.ok(!/high jumps|winter garden|early lunch|Private map|Private cast|Private location/.test(text));
    for(const [key,,stamp] of picks)assert.ok(!text.includes(key)&&!text.includes(stamp));
  }
  assert.equal(packets.length,3);
  assert.equal(store.missions.list(p).length,1);
  assert.deepEqual(errors,[]);
});

test('compare crew directions in Film stage and save the chosen camera without the prose',{skip:!chrome,timeout:60000},async t=>{
  const {chromium}=await import('playwright-core');
  const sample=['Pull back with a high angle in the moonlit courtyard for the sailor and add two ivory chairs on the right. Other note.',
    'Try a low angle with an 85 mm or 90 mm lens, shallow focus and an anime look and place 2 white chairs to the right and turn the clock back on frame 7 for 12 frames. Private detail.',
    'The child never answers the letter. Extra line.'];
  const {origin,path,seed,accessKey,packets}=await start(t,undefined,sample);
  await seed();
  const browser=await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
  ctx.setDefaultTimeout(8000);
  await ctx.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin}});
  const errors=[],posts=[];
  ctx.on('weberror',event=>errors.push(event.error().message));
  ctx.on('request',r=>{if(r.method()==='POST')posts.push(r.postData())});
  const page=await ctx.newPage();
  await page.goto(origin+path);
  await page.locator('[data-combine]').last().tap();
  const box=page.getByRole('dialog',{name:'Combine replies'});
  for(const group of await box.locator('fieldset').all())await group.getByRole('checkbox').first().check();
  await box.locator('select').selectOption('stage');
  const [film]=await Promise.all([ctx.waitForEvent('page'),box.locator('[data-rehearse-lines]').tap()]);
  const root=film.locator('[data-film-stage]:not([inert])'),panel=root.locator('[data-fs-advice]');
  await panel.waitFor();
  assert.equal(await film.evaluate(()=>window.opener),null);
  assert.equal(await film.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.doesNotMatch(decodeURIComponent(film.url()),/sailor|angle|anime/);
  assert.doesNotMatch(await panel.textContent(),/Private|Other note|Extra line/);
  assert.doesNotMatch(await root.getAttribute('data-film-stage'),/sailor|letter/);
  const line=async phrase=>{
    const texts=await panel.locator('article p').allTextContents();
    const at=texts.findIndex(text=>text.includes(phrase));
    assert.ok(at>=0,phrase);
    await panel.locator('[data-fs-line-index]').nth(at).tap();
  };
  const choose=async value=>{
    const button=panel.locator('article:visible [data-option="'+value+'"]');
    await button.tap();
    assert.equal(await button.getAttribute('aria-pressed'),'true',value);
  };
  await line('sailor');
  const add=panel.getByRole('button',{name:'Try set change'});
  assert.match(await panel.locator('article:visible [data-fs-set-preview]').textContent(),/Add Ivory Chair × 2 · right/u);
  const count=root.locator('[data-dress-count]');
  await add.tap();
  assert.equal(await add.isDisabled(),true);
  assert.equal(await count.textContent(),'· 2');
  await panel.locator('[data-fs-undo-setting]').tap();
  assert.equal(await count.textContent(),'');
  assert.equal(await add.isEnabled(),true);
  await add.tap();
  await choose('nightcourt');await choose('out');await choose('high');
  await line('anime');
  assert.equal(await add.isDisabled(),true);
  assert.equal(await count.textContent(),'· 2');
  await choose('low');
  const height=root.locator('[data-fs-shot="height"]');
  assert.equal(await height.inputValue(),'low');
  await panel.locator('[data-fs-undo-setting]').tap();
  assert.equal(await height.inputValue(),'high');
  await choose('anime');await choose('85');
  const mode=panel.locator('article:visible [data-fs-lens-trial]');
  const lens=root.locator('[data-fs-shot="lens"]');
  await mode.selectOption('distance');
  await choose('90');
  assert.equal(await lens.inputValue(),'90');
  assert.equal(await root.locator('[data-fs-distance]').inputValue(),'distance');
  await panel.locator('[data-fs-undo-setting]').tap();
  assert.equal(await lens.inputValue(),'85');
  await mode.selectOption('dolly');
  await choose('90');
  assert.equal(await lens.inputValue(),'85');
  assert.equal(await root.locator('[data-fs-end-lens]').inputValue(),'90');
  assert.match(await root.locator('[data-fs-lens-tip]').textContent(),/Dolly zoom/);
  await root.locator('[data-fs-time]').fill('16');
  const paused=await root.locator('[data-fs-lens-now]').textContent();
  assert.ok(!['85 mm','90 mm'].includes(paused));
  await root.locator('[data-fs-distance]').selectOption('distance');
  await root.locator('[data-fs-end-lens]').selectOption('');
  assert.ok((await root.locator('[data-fs-lens-tip]').textContent()).includes(paused));
  await panel.locator('[data-fs-undo-setting]').tap();
  await panel.locator('[data-fs-undo-setting]').tap();
  await mode.selectOption('distance');
  await choose('90');
  assert.ok((await root.locator('[data-fs-lens-tip]').textContent()).includes(paused));
  await panel.locator('[data-fs-undo-setting]').tap();
  await root.locator('[data-fs-jump="1"]').tap();
  assert.equal(await panel.locator('[data-fs-for-shot]').textContent(),'Shot 2');
  assert.equal(await panel.locator('[data-option="anime"]').getAttribute('aria-pressed'),'false');
  const motion=what=>panel.locator('article:visible [data-motion-'+what+']');
  assert.match(await motion('preview').innerText(),/Frames 7–18/);
  assert.equal(await motion('apply').innerText(),'Add and animate');
  await motion('apply').tap();
  assert.equal(await count.textContent(),'· 3');
  await motion('play').tap();
  await film.waitForFunction(()=>document.querySelector('[data-fs-time]').value==='18');
  await motion('when').selectOption('control');
  assert.match(await motion('preview').innerText(),/Replaces the existing/);
  await motion('apply').tap();
  assert.equal(await motion('play').innerText(),'Play the choice');
  await panel.locator('[data-fs-undo-setting]').tap();
  await motion('when').selectOption('suggestion');
  assert.equal(await motion('apply').isDisabled(),true);
  assert.equal(await count.textContent(),'· 3');
  await line('letter');
  assert.match(await panel.innerText(),/No setting matched/);
  assert.deepEqual(posts,[]);
  await root.locator('[data-fs-save]').tap();
  await film.waitForURL(/\/stage\/[a-f0-9-]{36}$/u);
  const {plan}=JSON.parse(await root.getAttribute('data-film-stage'));
  assert.equal(plan.set,'nightcourt');
  assert.deepEqual(plan.dressing.slice(0,2).map(p=>[p.kind,p.paint,p.x>0]),[['chair','ivory',true],['chair','ivory',true]]);
  assert.equal(plan.dressing.length,3);
  assert.equal(plan.dressing[2].kind,'clock');
  assert.deepEqual(plan.dressing[2].cue,{at:6,span:12});
  assert.equal(plan.shots[0].move,'out');
  assert.equal(plan.shots[0].height,'high');
  assert.equal(plan.shots[0].look.source,'anime');
  assert.equal(plan.shots[0].lens,85);
  assert.equal(plan.shots[0].endLens,90);
  assert.ok(!plan.shots[0].distanceLens);
  assert.ok(!plan.shots[1].look);
  assert.equal(posts.length,1);
  assert.doesNotMatch(posts[0],/sailor|letter|high angle|Private detail|ivory chairs|turn the clock back/);
  assert.equal(packets.length,3);
  assert.deepEqual(errors,[]);
});

test('rehearse selected answers as a film and play both sides of a decision without sending', {skip:!chrome},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,path,seed,accessKey,packets}=await start(t);
  await seed();
  const browser=await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(5200);
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin}});
  const ctx=page.context(),errors=[],posts=[];
  ctx.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).origin!==origin)posts.push(r.url());});
  ctx.on('weberror',event=>errors.push(event.error().message));
  const next=async link=>{
    const [tab]=await Promise.all([ctx.waitForEvent('page'),link.tap()]);
    tab.setDefaultTimeout(5200);
    await tab.locator('[data-canvas-lines]').waitFor();
    assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await tab.evaluate(()=>window.opener),null);
    assert.doesNotMatch(decodeURIComponent(tab.url()),/Unchosen|arch|pause|Private first/);
    return tab;
  };
  await page.goto(origin+path);
  await page.locator('[data-combine]').last().tap();
  const box=page.getByRole('dialog',{name:'Combine replies'});
  for(const group of await box.locator('fieldset').all())await group.getByRole('checkbox').first().check();
  await box.locator('select').selectOption({label:'Try as a short film'});
  const text=await box.locator('fieldset label:has(:checked)').allTextContents();
  assert.equal(text.length,3);
  const film=await next(box.locator('[data-rehearse-lines]'));
  const source=film.locator('[data-canvas-lines]');
  assert.equal(await source.locator('textarea').inputValue(),text.join('\n\n'));
  await source.locator('[data-pair]').tap();
  for(const [i,line] of text.entries())assert.equal(await film.locator('[name=picture'+(i+1)+']').inputValue(),line);
  await source.locator('[data-lines-brief]').tap();
  assert.equal(await film.locator('[data-crew-script]').inputValue(),text.join('\n\n'));
  await film.locator('[data-short-form] [name=title]').fill('The Arch');
  await film.locator('[data-short-form] [name=intent]').fill('A little uneasy.');
  await film.locator('[data-reel-open]').tap();
  await film.locator('dialog[open] [data-cut="2"]').tap();
  assert.equal(await film.locator('dialog[open] [data-shot-line]').textContent(),text[2]);
  await film.keyboard.press('Escape');
  await page.bringToFront();
  await box.locator('fieldset').last().getByRole('checkbox').first().uncheck();
  await box.locator('select').selectOption({label:'Try as a playable scene'});
  const scene=await next(box.locator('[data-rehearse-lines]'));
  const card=scene.locator('[data-canvas-lines]');
  await card.locator('[data-pair]').tap();
  assert.equal(await scene.locator('[name=opening]').inputValue(),text[0]);
  assert.equal(await scene.locator('[name=clue]').inputValue(),text[1]);
  scene.once('dialog',d=>d.dismiss());
  await card.locator('[data-place]').tap();
  assert.equal(await scene.locator('[name=opening]').inputValue(),text[0]);
  await card.locator('[data-lines-brief]').tap();
  assert.equal(await scene.locator('[data-crew-brief]').inputValue(),text.slice(0,2).join('\n\n'));
  const own={left:'Run',leftLater:'The arch goes dark.',right:'Wait',rightLater:'A second runner emerges.'};
  for(const [key,value] of Object.entries(own))await scene.locator('[data-lines] [name='+key+']').fill(value);
  for(const side of ['left','right']){
    await scene.locator('[data-lines] [data-try=play]').tap();
    const screen=scene.locator('[data-viewer=cards]');
    await screen.locator('[data-skip]').tap();
    await screen.locator('[data-choice='+side+']').tap();
    await screen.locator('[data-next-beat]').tap();
    assert.equal(await screen.locator('[data-line]').textContent(),own[side+'Later']);
    await scene.locator('[data-screen] [data-close]').tap();
  }
  await page.bringToFront();
  await box.locator('[data-close]').tap();
  await page.locator('#lc-text').fill('Do not copy this question.');
  await page.locator('[data-check-advice]').first().tap();
  await page.locator('.lc-advice').getByLabel('Recommendation').selectOption('2');
  await page.getByText('Try it here',{exact:true}).tap();
  const trial=page.locator('.lc-try');
  await trial.locator('[name=observed]').fill('A private viewing note.');
  const [stage]=await Promise.all([ctx.waitForEvent('page'),trial.locator('[data-try-stage]').tap()]);
  assert.equal(await stage.locator('[data-fs-suggestion] p').innerText(),'Unchosen camera note.');
  assert.doesNotMatch(await stage.locator('[data-fs-advice]').innerText(),/Private|viewing note|copy this question/);
  await stage.close();
  await page.bringToFront();
  const [level]=await Promise.all([ctx.waitForEvent('page'),trial.locator('[data-try-level]').tap()]);
  assert.equal(await level.locator('[data-lv-advice] article p').innerText(),'Unchosen camera note.');
  assert.doesNotMatch(await level.locator('[data-lv-advice]').innerText(),/Private|viewing note|copy this question/);
  await level.close();
  await page.bringToFront();
  const single=await next(trial.locator('[data-try-film]'));
  const selected=single.locator('[data-canvas-lines]');
  assert.equal(await selected.locator('textarea').inputValue(),'Unchosen camera note.');
  await selected.locator('select').selectOption('notes2');
  await selected.locator('[data-place]').tap();
  assert.equal(await single.locator('[name=notes2]').inputValue(),'Unchosen camera note.');
  assert.equal(await page.locator('#lc-text').inputValue(),'Do not copy this question.');
  assert.equal(await trial.locator('[name=observed]').inputValue(),'A private viewing note.');
  assert.deepEqual(posts,[]);
  assert.equal(packets.length,3);
  assert.deepEqual(errors,[]);
});

test('try one line privately and pass only that suggestion and edited observations to the chosen reader',{skip:!chrome},async t=>{
  const {chromium}=await import('playwright-core');
  const {seed,origin,accessKey,path,missions,packets,p,ask,run}=await start(t);
  const [first,second]=await seed();
  for(const keys of [{trial:first,extra:second},{trial:[first]},[first],{trial:[first[0],0,second[2]]}]){
    assert.equal((await ask({selectedLines:JSON.stringify(keys)})).status,409);
  }
  const browser=await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true});
  page.setDefaultTimeout(6800);
  const errors=[],writes=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin}});
  page.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).origin!==origin)writes.push(r);});
  await page.goto(origin+path);
  const text=page.locator('#lc-text'),panel=page.locator('.lc-try'),dialog=page.locator('.lc-advice');
  const checks=page.locator('[data-check-advice]');
  await text.fill('Unsent direction.');
  await checks.first().tap();
  await dialog.getByLabel('Recommendation').selectOption('2');
  await dialog.getByText('Try it here').tap();
  assert.equal(await panel.locator('[data-try-line]').textContent(),'Unchosen camera note.');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
  const observed=panel.locator('textarea[name=observed]');
  await observed.fill('Private first impression.');
  await panel.getByText('Prepare reply').tap();
  assert.match(await panel.locator('[role=status]').innerText(),/Finish or clear/);
  assert.equal(await text.inputValue(),'Unsent direction.');
  await checks.last().tap();
  await dialog.getByText('Try it here').tap();
  await dialog.getByText('Return to my notes').tap();
  assert.equal(await observed.inputValue(),'Private first impression.');
  await text.fill('');
  await observed.fill('The light drew my eye beyond the arch.');
  await panel.getByText('Prepare reply').tap();
  assert.equal(await panel.isHidden(),true);
  assert.match(await text.inputValue(),/The light drew my eye/);
  assert.equal(writes.length,0);
  await text.fill('The light hid the exit. How can I test a different cue?');
  await page.locator('[data-send]').tap();
  await page.getByText('Selected suggestion',{exact:true}).first().waitFor();
  const [latest]=missions.list(p);
  const draft=missions.details(p,latest.id);
  assert.equal(draft.title,'Try a suggestion');
  assert.equal(draft.canvasQuestion.source.selection.trial,true);
  assert.deepEqual(draft.canvasQuestion.recipients,['Animator']);
  assert.equal(draft.state,'draft');
  assert.equal(writes.length,1);
  assert.doesNotMatch(writes[0].postData(),/Unsent|impression|beyond/);
  await run(latest.id);
  assert.equal(packets.length,4);
  const last=packets.at(-1);
  assert.equal(last.sourcePost.text,'Animator · Unchosen camera note.');
  assert.equal(last.missionGoal,'The light hid the exit. How can I test a different cue?');
  assert.doesNotMatch(JSON.stringify(last),/Private|Secret|Unchosen play|Unchosen editing|Let the runner|impression|beyond/);
  assert.deepEqual(errors,[]);
});

test('an older filed conversation combines two specialists without the new revision or recent chat',
  {skip:!chrome,timeout:45000},async t=>{
  const {store,p,other,seed,path,scope,missions,origin,accessKey,run,send,packets}=await start(t);
  const choices=await seed();
  const {id,stamp}=store.crewInbox.open(p,missions.list(p)[0].id);
  store.crewInbox.change(p,id,'file',stamp);
  for(let i=0;i<32;i++)store.postBrief(p,{id:randomUUID(),brief:'Different pitch '+i});
  const revision=store.addRevision(p,{label:'Unrelated result',notes:'Do not combine.',destination:'browser',url:'https://example.org/other'});
  assert.ok(store.conversation(p).recent.every(row=>row.mission_id!==id));
  const base=path.slice(0,-'/canvas'.length),link=path+'?combine='+id;
  for(const extra of ['&revision='+revision,'&combine='+id,'&note='+randomUUID()])
    assert.equal((await send(link+extra)).status,400);
  assert.equal((await send(link,{})).status,400);
  assert.equal((await send(link,undefined,false)).status,303);
  assert.equal((await send(path+'/feed?combine='+id)).status,400);
  store.missions.saveScope(other,scope('mission'));
  assert.equal((await send(link.replace(p,other))).status,404);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(7500);
  const errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin}});
  page.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).origin!==origin)writes.push(r.url());});
  await page.goto(origin+base+'/inbox/'+id);
  await page.getByRole('link',{name:'Combine replies'}).tap();
  await page.waitForURL(origin+link);
  const box=page.getByRole('dialog',{name:'Combine replies'});
  await box.waitFor();
  const launch=page.locator('[data-inbox-combine]');
  assert.equal(await page.locator('.lc').getAttribute('data-revision'),'');
  await box.getByRole('button',{name:'Cancel'}).tap();
  assert.ok(await launch.evaluate(el=>document.activeElement===el));
  await launch.tap();
  const lines=box.locator('fieldset');
  assert.equal(await lines.count(),3);
  for(const i of [0,1])await lines.nth(i).getByRole('checkbox').first().check();
  await box.locator('[data-use]').tap();
  const text=page.locator('#lc-text');
  const question=await text.inputValue();
  assert.match(question,/tradeoff/);
  await launch.tap();
  assert.equal(await box.count(),0);
  assert.equal(await text.inputValue(),question);
  assert.deepEqual(writes,[]);
  await page.locator('[data-send]').tap();
  await page.getByText('Selected from 2 replies').first().waitFor();
  const follow=missions.list(p)[0].id;
  const draft=missions.details(p,follow);
  assert.equal(draft.state,'draft');
  const source=draft.canvasQuestion.source;
  assert.deepEqual(source.selection.quotes.map(q=>q.postId),choices.slice(0,2).map(k=>k[0]));
  assert.equal(source.selection.missionId,id);
  assert.equal(writes.length,1);
  assert.equal(packets.length,3);
  await run(follow);
  assert.doesNotMatch(JSON.stringify(packets.at(-1)),/Unrelated result|Different pitch|Unchosen|Secret ending|Private first direction/);
  assert.ok(store.crewInbox.open(p,id).filed);
  assert.deepEqual(errors,[]);
});

test('combine on a phone, preserve the draft and confirm the new scope', {skip:!chrome},async t=>{
  const {chromium}=await import('playwright-core');
  const {seed,origin,accessKey,path,missions,scope,p}=await start(t);
  const older=await seed();
  const browser=await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(6800);
  const errors=[],writes=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin}});
  page.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).origin!==origin)writes.push(r);});
  await page.goto(origin+path);
  const text=page.locator('#lc-text'),open=page.locator('[data-combine]').last();
  const box=page.getByRole('dialog',{name:'Combine replies'});
  const picked=page.locator('[data-picked-lines]');
  await text.fill('Hold this question');
  await open.tap();
  assert.equal(await box.count(),0);
  assert.equal(await text.inputValue(),'Hold this question');
  await text.fill('');
  await open.tap();
  const lines=box.locator('fieldset');
  await box.getByLabel('Hide names while choosing').check();
  assert.equal(await lines.first().locator('legend').textContent(),'Reply 1');
  assert.doesNotMatch(await lines.first().innerText(),/Animator|Gameplay Designer|Editor/);
  const use=box.locator('[data-use]');
  await lines.first().getByRole('checkbox').first().check();
  assert.ok(await use.isDisabled());
  await lines.nth(1).getByRole('checkbox').first().check();
  assert.ok(await use.isEnabled());
  assert.equal(await box.evaluate(d=>d.scrollWidth<=d.clientWidth),true);
  await seed();
  await page.locator('[data-combine]').nth(1).waitFor({state:'attached'});
  assert.equal(await lines.locator(':checked').count(),2);
  await box.locator('select').selectOption({label:'Make it playable'});
  await use.tap();
  assert.match(await text.inputValue(),/player action/);
  await picked.locator('summary').tap();
  const summary=await picked.locator('p').innerText();
  assert.doesNotMatch(summary,/Unchosen/);
  assert.match(summary,/Editor|Animator|Gameplay Designer/);
  assert.match(await page.locator('[data-selected]').textContent(),/Gameplay Designer/);
  await page.locator('[data-address]').click();
  const picker=page.locator('.lc-picker');
  assert.ok(await picker.locator('[data-suggest-crew]').isHidden());
  await picker.getByText('Clear',{exact:true}).tap();
  await picker.getByRole('searchbox').fill('animator');
  await picker.locator('[data-member=animator]').check();
  await picker.getByRole('searchbox').fill('editor');
  await picker.locator('[data-member=editor]').check();
  assert.ok(await picker.locator('[data-arrange]').isHidden());
  assert.ok(await picker.locator('[data-compare]').isHidden());
  await picker.locator('[data-apply]').tap();
  await text.fill(direction);
  assert.equal(writes.length,0);
  missions.saveScope(p,scope('yolo'));
  const send=page.locator('[data-send]');
  await send.tap();
  await page.locator('[data-result]').getByText(/Permissions changed/).waitFor();
  assert.equal(await text.inputValue(),direction);
  assert.equal(await picked.locator('p').textContent(),summary);
  assert.equal(missions.list(p).length,2);
  await page.locator('[data-address]').tap();
  await picker.getByText(/Scoped YOLO/).waitFor();
  await picker.locator('[data-apply]').tap();
  assert.match(await send.innerText(),/Scoped YOLO/);
  assert.equal(writes.length,1);
  await send.tap();
  await page.getByText('Selected from 2 replies').first().waitFor();
  assert.equal(writes.length,2);
  const [latest]=missions.list(p);
  const work=missions.details(p,latest.id);
  assert.equal(work.tasks.length,2);
  assert.deepEqual(work.canvasQuestion.source.selection.quotes.map(q=>q.postId),older.slice(0,2).map(k=>k[0]));
  assert.equal(work.canvasQuestion.source.body,summary);
  assert.equal(await picked.isHidden(),true);
  assert.equal(await text.inputValue(),'');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});
