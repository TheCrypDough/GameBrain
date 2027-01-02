import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studio} from './fixtures/scene-studio.mjs';
import {gameKit} from './fixtures/game-kit.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {firstOutput,suggestOutputs} from '../src/production/plan.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';

import {chromium} from 'playwright-core';
import {leadPath} from '../src/production/starter-lead.mjs';
import {starterKey,starterPath} from '../src/production/starter-crew.mjs';
import {starterExercise,choiceResult} from '../src/production/choice-exercise.mjs';
import {fromPiece,preparedChoices} from '../src/production/starters.mjs';
import {teamCombinations,changePicture,variations} from '../src/production/variation.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {player} from '../src/rule-lab/play.mjs';
import {reviewPart} from '../src/review-questions.mjs';

async function saved(t,runner={}){
  const info=await studio(t,{runner});
  const {store,p}=info;
  const base='/studio/projects/'+p;
  const vision='A playable film. Two guards search a signal room. Anime at night. A locked message at number 8712.';
  const piece={...firstOutput('interactive'),name:'Unannounced chapter'};
  const plan=store.production.save(p,{id:uuid(),parent:null,vision,outputs:[piece]});
  const link=base+'/production/'+plan.id+'/'+plan.outputs[0].id;
  const {rows}=await (await info.send(link+'/setup')).json();
  return {...info,link,base,plan,rows};
}

test('a first pass invites three specialists to each of fifteen private setups without carrying the story or a solution',async t=>{
  const {store,p,other,rows,link,plan,base,send}=await saved(t);
  assert.equal(rows.length,15);
  const home=await (await send(link)).text();
  for(const {subject,team,changes,picture} of rows){
    if(picture.genre==='tactics'||picture.genre==='squad'){
      for(const {patch} of changes){
        const play=player({...picture.game,...patch});
        const actions=events=>play(events).actions.map(([id])=>id);
        if(picture.genre==='squad'){
          assert.ok(actions([]).includes('recall-1'));
          assert.ok(!actions(['advance']).includes('recall-1'));
        }else{
          for(const cell of ['C1','C2']){
            assert.ok(actions([cell]).includes('back'));
            assert.equal(actions([cell]).includes('confirm'),patch.settings.budget>=(cell==='C1'?2:3));
          }
        }
      }
    }
    assert.ok(home.includes(team));
    assert.equal(team,link+'?starter='+subject);
    assert.equal((await send(team)).status,200);
    const review=studioWorkReview(store,p,subject);
    assert.equal(review.version,1);
    assert.equal(review.crew.length,3);
    if(starterKey(subject).starter==='stealth'){
      assert.match(review.parts.asks['playability-specialist'],/running step carries/);
      assert.match(review.parts.asks['gameplay-designer'],/how far a guard can see/);
    }
    assert.doesNotMatch(review.question,/Unannounced|8712|locked message|guards search|signal room|solution|undefined|\/studio\//iu);
    for(const role of review.crew){
      assert.equal(reviewPart(review,review.question+' edit',role),undefined);
      const {menu,kind,exercises}=reviewPart(review,review.question,role);
      assert.equal(kind,'starter');
      assert.equal(new Set(menu).size,menu.length);
      assert.ok(menu.length);
      for(const side of menu){
        assert.ok(changes.some(c=>(c.proposal??c.summary)===side),side);
        const model=starterExercise(menu,exercises);
        if(exercises){
          for(const trial of ['first','boundary']){
            const result=choiceResult(model.read(JSON.stringify({side,trial})),menu);
            assert.equal(result.why,exercises[side].fact);
            assert.equal(result.check,exercises[side][trial]);
            assert.ok(result.check.length>20);
          }
          assert.equal(model.read(JSON.stringify({side,trial:'invent'})),undefined);
          continue;
        }
        const output={side,why:'A useful comparison.',check:'Repeat the same input.'};
        const note=model.read(JSON.stringify(output));
        assert.deepEqual(choiceResult(note,menu),output);
        assert.equal(model.read(JSON.stringify({...output,side:side+'!'})),undefined);
      }
    }
    assert.throws(()=>studioWorkReview(store,other,subject));
  }
  const {subject,team}=rows[0];
  assert.throws(()=>starterKey(subject+'.x'));
  assert.throws(()=>studioWorkReview(store,p,subject.replace(/.{32}$/u,'a'.repeat(32))));
  assert.equal((await send(team+'&reply=bad')).status,404);
  assert.equal((await send(team+'&starter='+subject)).status,400);
  const token='brief.'+uuid(),body={id:token.slice(6),studioWork:subject,brief:'Keep the lighting test private.'};
  assert.equal((await send(base+'/canvas',body)).status,303);
  const path=base+starterPath(subject,token);
  assert.match(await (await send(path)).text(),/Keep the lighting test private/);
  assert.equal((await send(base+starterPath(rows[1].subject,token))).status,404);
  store.production.save(p,{id:uuid(),parent:plan.id,vision:'A different game.',outputs:[firstOutput('game')]});
  const earlier=await (await send(path)).text();
  assert.match(earlier,/Keep the lighting test private/);
  assert.doesNotMatch(earlier,/data-ip-frame|data-starter-ask/);
});

test('a green-screen crew protects key color and gives the compositor an edge test',async t=>{
  const {store,p,send}=await studio(t);
  const vision='A green screen film in anime style.';
  const plan=store.production.save(p,{id:uuid(),parent:null,vision,outputs:suggestOutputs(vision,'content')});
  const link='/studio/projects/'+p+'/production/'+plan.id+'/'+plan.outputs[0].id+'/setup';
  const {rows}=await (await send(link)).json();
  const {subject,picture}=rows.find(row=>row.picture.kind==='scene');
  assert.equal(picture.plan.set,'key');
  const {crew,question,parts}=studioWorkReview(store,p,subject);
  assert.deepEqual(crew,['compositor','lighting-artist','cinematographer']);
  assert.doesNotMatch(question,/Art direction|Anime/);
  assert.match(parts.asks.compositor,/silhouette/);
  assert.ok(parts.starter.compositor.every(s=>/^(Lighting|Framing)/u.test(s)));
});

test('team combinations only change distinct controls and rebuild from the same plan',async t=>{
  const {store,send,plan,p,link}=await saved(t);
  const [piece]=plan.outputs;
  const choices=preparedChoices(plan,piece);
  for(const [i,{preview}] of choices.entries()){
    const menu=variations(preview);
    const fields=[...new Set(menu.map(v=>v.field))];
    const suggestions=fields.slice(0,3).map(field=>menu.find(v=>v.field===field));
    const combinations=teamCombinations(preview,suggestions);
    assert.throws(()=>changePicture(preview,menu[0].key+'.'+menu[0].key));
    assert.throws(()=>changePicture(preview,menu[0].key+'.missing-2'));
    if(fields.length===1){
      assert.deepEqual(teamCombinations(preview,menu.slice(0,2)),[]);
      continue;
    }
    assert.ok(combinations.length,preview.genre??preview.kind);
    const {kind,genre}=preview;
    const editor={rules:'rules',level:'levels',scene:'stage',drawing:'cels',landscape:'landscape'}[kind];
    for(const entry of combinations){
      const {part,key}=entry;
      const result=changePicture(preview,key);
      const draft=fromPiece(store,p,piece.id+'~'+key,editor,genre);
      for(const suggestion of suggestions.filter(c=>key.split('.').includes(c.key))){
        const {field,patch}=suggestion;
        const value=kind==='rules'?draft.game.settings[field]:kind==='drawing'?draft[field]:draft[part][field];
        assert.deepEqual(value,kind==='rules'?patch.settings[field]:patch[field]);
      }
      if(kind!=='drawing')assert.deepEqual(draft[part],result[part]);
    }
    const {key}=combinations[0];
    assert.equal((await send(link+'/setup?offline='+i+'~'+key)).status,200);
    assert.equal((await send(link+'/setup?offline='+i+'~'+key+'.'+key)).status,400);
  }
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const live=process.env.GAMEBRAIN_TEST_STARTER_OPENBOT;
for(const key of ['scene','stealth'])test('an approved '+key+' team returns settings you can try against the original',
  {skip:!chrome,timeout:live?240000:60000},async t=>{
  const runner={},packets=[];
  const {store,p,other,send,base,link,rows,origin,accessKey}=await saved(t,runner);
  const row=rows.find(r=>starterKey(r.subject).starter===key);
  const {subject}=row;
  const root=await mkdtemp(join(tmpdir(),'gb-starter-advice-'));
  const model=live?createOllamaBackend({model:live}):{
    provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete({format}){
      const side=format.properties.side.enum.at(-1);
      const answer=format.properties.focus?{side,focus:'repeat'}:format.properties.trial?{side,trial:'boundary'}:{side,why:'Look for the clearest version.',check:'Try it twice. <script>bad()</script>'};
      return {complete:true,message:{role:'assistant',content:JSON.stringify(answer)}};
    }
  };
  const watched={...model,async complete(args){
    packets.push(args.messages[1].content);
    return model.complete(args);
  }};
  const backend=live?createOpenBotTextBackend({backend:watched,scratchRoot:root,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  Object.assign(runner,createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})}));
  const {missions,production}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();await rm(root,{recursive:true,force:true,maxRetries:3});});
  const scope=missions.saveScope(p,{workspace:await realpath(root),mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const review=studioWorkReview(store,p,subject);
  const fields={id:uuid(),scopeId:scope,studioWork:subject,brief:review.question,askTeam:'yes',
    ...Object.fromEntries(review.crew.map(role=>['role-'+role,'yes']))};
  const result=await send(base+'/canvas',fields);
  assert.equal(result.status,303,result.status!==303?(await result.text()).slice(-500):'');
  const mission=result.headers.get('location').split('/').at(-1);
  const details=missions.details(p,mission);
  assert.equal(details.state,'draft');
  assert.equal(packets.length,0);
  missions.authorize(p,mission,'mission',details.reviewKey);
  for(let i=0;i<10&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,mission);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(3).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  for(const msg of packets){
    assert.doesNotMatch(msg,/Unannounced|8712|locked message|guards search|signal room/iu);
    assert.equal(Object.values(review.parts.asks).filter(q=>msg.includes(q)).length,1);
  }
  const {suggestions}=production.starterDiscussion(p,subject,'mission.'+mission);
  assert.equal(suggestions.length,3);
  for(const {key,body} of suggestions)assert.ok(row.changes.some(c=>c.key===key),body);
  if(key==='stealth'){
    assert.ok(suggestions.every(item=>item.exercise));
    for(const item of suggestions.filter(item=>item.side.startsWith('Footsteps')))assert.match(item.why,/running step carries/);
  }
  const film=key==='scene',desk=film?'scene':'level';
  const {replies}=JSON.parse(store.crewInbox.combination(p,mission));
  const selection=i=>JSON.stringify(replies.map(r=>[r.id,i,r.stamp]));
  const quoted=missions.canvasLines(p,selection(0),desk);
  const menuSettings=replies.map(r=>{
    const suggestion=suggestions.find(s=>s.sourceTask===r.id);
    const {field,patch}=row.changes.find(c=>c.key===suggestion.key);
    return {field,value:field==='style'?patch.style.source:patch[field]};
  });
  assert.deepEqual(quoted.settings,menuSettings);
  assert.deepEqual(film?quoted.take.plan:quoted.take.data,film?row.picture.plan:row.picture.data);
  assert.equal(missions.canvasLines(p,selection(0),film?'level':'scene').settings,undefined);
  assert.equal(missions.canvasLines(p,selection(1),desk).settings,undefined);
  assert.equal(missions.canvasLines(p,selection(0)).settings,undefined);
  assert.throws(()=>missions.canvasLines(other,selection(0),desk));
  const path=base+starterPath(subject,'mission.'+mission);
  const feed=await (await send(base+'/canvas')).text();
  assert.ok(feed.includes(path.replaceAll('&','&amp;')));
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
  const page=await ctx.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const workshop=await ctx.newPage();
  workshop.setDefaultTimeout(8000);
  workshop.on('pageerror',e=>errors.push(e.message));
  await workshop.goto(origin+base+(film?'/film-stage':'/levels')+'?lines='+encodeURIComponent(selection(0)));
  const viewDraft=workshop.locator(film?'[data-film-stage]:not([inert])':'[data-lv-game]:not([inert])');
  const panel=viewDraft.locator(film?'[data-fs-advice]':'[data-lv-advice]');
  await panel.waitFor();
  assert.match(await panel.locator('summary').innerText(),/First pass/);
  for(const [i,{field,value}] of menuSettings.entries()){
    if(film)await panel.locator('[data-fs-line-index]').nth(i).tap();
    const btn=panel.locator('article').nth(i).locator(film?'[data-fs-try]':'[data-lv-try]');
    const control=viewDraft.locator(film?(field==='style'?'[data-fs-style]':'[data-fs-plan="'+field+'"]'):'[data-lv-setting="'+field+'"]');
    const before=await control.inputValue();
    assert.notEqual(before,String(value));
    await btn.tap();
    assert.equal(await control.inputValue(),String(value));
    if(film)await panel.locator('[data-fs-undo-setting]').tap();
    else await btn.tap();
    assert.equal(await control.inputValue(),before);
  }
  await workshop.close();
  await page.goto(origin+base+'/inbox/'+mission);
  const returned=page.locator('[data-crew-inbox]');
  assert.equal(await returned.locator('.ci-stream li').count(),3);
  assert.equal(await returned.locator('.ci-brief[open]').count(),0);
  const use=await returned.getByRole('link',{name:'Use in a decision'}).first().getAttribute('href');
  assert.equal((await send(use)).status,200);
  assert.ok(await returned.locator('h2').first().evaluate(el=>el.getBoundingClientRect().bottom<innerHeight));
  await returned.getByRole('link',{name:/First pass · v/}).tap();
  await page.waitForURL(origin+path);
  const ui=k=>page.locator('[data-ip-'+k+']');
  const tryOne=page.locator('[data-starter-try]');
  await page.locator('[data-ip-kind]').waitFor();
  assert.equal(await tryOne.count(),3);
  if(key==='scene')await ui('scrub').press('End');
  const clock=await ui('clock').textContent();
  for(const [n,reply] of suggestions.entries()){
    await tryOne.nth(n).tap();
    await page.locator('[data-ip-kind]').waitFor();
    assert.equal(await ui('variation').inputValue(),reply.key);
    assert.equal(await ui('clock').textContent(),clock);
    assert.equal(await page.locator('[data-piece-go]').getAttribute('href'),row.changes.find(c=>c.key===reply.key).href);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await ui('compare').tap();
    await page.locator('[data-ip-kind]').waitFor();
    assert.equal(await ui('variation').inputValue(),'');
    assert.equal(await page.locator('[data-piece-go]').getAttribute('href'),row.href);
  }
  const together=page.locator('[data-starter-combine]');
  assert.equal(await together.count(),4);
  await together.first().tap();
  await page.locator('[data-ip-kind]').waitFor();
  const keys=suggestions.map(r=>r.key).join('.');
  assert.equal(await ui('variation').inputValue(),keys);
  assert.equal(await ui('clock').textContent(),clock);
  const mark=await page.locator('[data-starter-view]').getAttribute('href');
  assert.ok(mark.endsWith('#preview.'+(key==='scene'?119:0)+'.'+keys),mark);
  assert.ok(mark.includes('reply=mission.'+mission));
  await page.goto(origin+link);
  assert.equal(new URL(mark,origin).origin,origin);
  await page.goto(new URL(mark,origin).href);
  await page.locator('[data-ip-kind]').waitFor();
  assert.equal(await ui('variation').inputValue(),keys);
  assert.equal(await ui('clock').textContent(),clock);
  const editor=await page.locator('[data-piece-go]').getAttribute('href');
  assert.ok(editor.includes('~'+keys));
  assert.equal((await send(editor)).status,200);
  const response=page.waitForResponse(r=>r.url().includes('offline='));
  await Promise.all([page.waitForEvent('download'),ui('download').tap()]);
  const file=await response;
  assert.ok(decodeURIComponent(file.url()).endsWith('~'+keys));
  const html=await file.text();
  assert.doesNotMatch(html,/Unannounced|locked message|guards search|Studio playtest|Try this change/iu);
  const combined=changePicture(production.starterDiscussion(p,subject).choice.preview,keys);
  if(key==='scene'){
    const match=html.match(/<script [^>]*id="picture"[^>]*>([^<]+)<\/script>/u);
    assert.deepEqual(JSON.parse(match[1]).plan,combined.plan);
  }else{
    const data=html.match(/data-lv-game="([^"]+)"/u)[1];
    assert.deepEqual(JSON.parse(data.replaceAll('&quot;','"').replaceAll('&amp;','&')),levelKind('stealth').pack(combined.data));
    await ui('try').tap();
    await page.frameLocator('[data-ip-game] iframe').locator('[data-lv-stats]').waitFor();
    await ui('back').tap();
  }
  await ui('compare').tap();
  await page.locator('[data-ip-kind]').waitFor();
  assert.equal(await ui('variation').inputValue(),'');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const leadLink=page.locator('[data-lead-ask]');
  const {supervision}=production.starterDiscussion(p,subject,'mission.'+mission);
  assert.equal(supervision.role,key==='scene'?'cinematics-editorial-lead':'game-systems-lead');
  const leadSubject=supervision.subject;
  assert.equal(await leadLink.getAttribute('href'),base+'/canvas?studioWork='+leadSubject);
  assert.throws(()=>studioWorkReview(store,other,leadSubject));
  assert.throws(()=>studioWorkReview(store,p,leadSubject.replace(mission,uuid())));
  const draft=studioWorkReview(store,p,leadSubject);
  assert.equal(draft.crew.length,1);
  assert.equal(Object.keys(draft.parts.leadTests).length,12);
  assert.doesNotMatch(draft.question,/Unannounced|8712|locked message|guards search|signal room|<script>|clearest version/iu);
  for(const r of suggestions)assert.ok(draft.question.includes(r.side));
  assert.equal(reviewPart(draft,draft.question+' changed',draft.crew[0]),undefined);
  const before=packets.length;
  const proposed=await send(base+'/canvas',{id:uuid(),scopeId:scope,studioWork:leadSubject,brief:draft.question,
    askTeam:'yes',['role-'+draft.crew[0]]:'yes'});
  assert.equal(proposed.status,303,proposed.status!==303?(await proposed.text()).slice(-330):'');
  const leadMission=proposed.headers.get('location').split('/').at(-1);
  const info=missions.details(p,leadMission);
  assert.equal(info.state,'draft');
  assert.equal(packets.length,before);
  missions.authorize(p,leadMission,'mission',info.reviewKey);
  for(let i=0;i<4&&await worker.tick();i++)await runner.stop();
  const leadTasks=missions.details(p,leadMission).tasks;
  assert.deepEqual(leadTasks.map(r=>r.run_state),['completed'],leadTasks.map(r=>r.last_error).join(' '));
  assert.ok(packets.length>before);
  for(const body of packets.slice(before)){
    assert.doesNotMatch(body,/Unannounced|8712|locked message|guards search|signal room|<script>|clearest version/iu);
    for(const r of suggestions)assert.ok(body.includes(r.side));
  }
  const token='mission.'+leadMission;
  const selected=production.starterDiscussion(p,subject,'mission.'+mission,token).supervision;
  assert.ok(selected.test,selected.discussion?.replies[0]?.body);
  const trial=selected.test;
  assert.ok(trial.reason.startsWith('Change only “'+trial.setting.split(' · ')[0]+'”. '));
  const earlier=starterExercise([trial.side],null,{[trial.side]:trial.check});
  assert.equal(choiceResult(earlier.read(JSON.stringify({side:trial.side,focus:'notice'})),[trial.side]).check,trial.check);
  assert.equal(draft.parts.leadTests[trial.side].check,trial.check);
  const pathToTest=base+leadPath(leadSubject,token);
  const updates=await (await send(base+'/canvas')).text();
  assert.ok(updates.includes(pathToTest.replaceAll('&','&amp;')));
  assert.equal((await send(base+leadPath(leadSubject,'mission.'+mission))).status,404);
  await page.goto(origin+base+'/inbox/'+leadMission);
  await returned.getByRole('link',{name:/Lead comparison · v/}).tap();
  await page.waitForURL(origin+pathToTest);
  await page.locator('[data-lead-try]:enabled').waitFor();
  if(key==='scene')await ui('scrub').press('End');
  await page.locator('[data-lead-try]').tap();
  await page.locator('[data-ip-kind]').waitFor();
  assert.equal(await ui('variation').inputValue(),trial.before);
  assert.equal(await ui('clock').textContent(),clock);
  await ui('compare').tap();
  await page.locator('[data-ip-kind]').waitFor();
  assert.equal(await ui('variation').inputValue(),trial.after);
  assert.equal(await ui('clock').textContent(),clock);
  assert.ok((await ui('look').textContent()).includes(trial.check));
  assert.equal(await ui('godot').isVisible(),key!=='scene');
  if(key==='stealth'){
    const [file]=await Promise.all([page.waitForEvent('download'),ui('godot').tap()]);
    const copies=await gameKit(await file.path());
    assert.equal(file.suggestedFilename(),'GameBrain-level.zip');
    const viewed=JSON.parse(await ui('choice').locator('option:checked').getAttribute('data-setup'));
    const expected={...viewed.picture.data,...viewed.changes.find(c=>c.key===trial.after).patch};
    assert.deepEqual(JSON.parse(copies['level.json']),levelKind('stealth').pack(expected));
    assert.ok(!copies['index.html'].includes('Unannounced'));
  }
  const bookmark=await page.locator('[data-starter-view]').getAttribute('href');
  assert.ok(bookmark.endsWith('!pair')&&bookmark.includes('judge='+token));
  await page.goto(origin+link);
  await page.goto(new URL(bookmark,origin).href);
  await page.locator('[data-ip-kind]').waitFor();
  assert.equal(await ui('variation').inputValue(),trial.after);
  await ui('compare').tap();
  await page.locator('[data-ip-kind]').waitFor();
  assert.equal(await ui('variation').inputValue(),trial.before);
  await ui('end').tap();
  await page.locator('[data-ip-kind]').waitFor();
  assert.equal(await ui('end').isVisible(),false);
  assert.equal(await ui('variation').inputValue(),trial.before);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('[data-starter-ask]').tap();
  await page.waitForURL(origin+base+'/canvas?studioWork='+subject);
  assert.equal(production.work.list(p,starterKey(subject).piece).rows.length,0);
  assert.equal((await send(link)).status,200);
  assert.deepEqual(errors,[]);
});
