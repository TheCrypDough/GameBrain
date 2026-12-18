import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { skillCalculation } from '../src/skill-calculation.mjs';
import { execFileSync } from 'node:child_process';
import { cueComparison } from '../src/skill-hear.mjs';
import { checkSheet, deliveryRequest, firstAttemptRequest, measureSkill } from '../src/skill-checks.mjs';
import { roleSkill } from '../src/role-skills.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const editor = 'editor';
const trailer = 'trailer-and-shorts-producer';
const frameQuestion = 'A 10s museum spot at 24 fps. My approved shots are a map and a locked case. Hold the map first for 96 frames. Give just the picture ranges in frames and keep them adjacent.';

test('the trailer worksheet rounds only once and numbers both sides of every join',()=>{
  const r=measure(trailer);
  assert.equal(r.headline,'240 frames · Last image 239 · Exclusive out 240');
  assert.equal(r.basis,'Shot 1 · 0–95 (96f) / Shot 2 · 96–239 (144f)');
  const fractional=measure(trailer,{fps:'24000/1001',lengths:'1 2 236',start:'1'});
  assert.equal(fractional.basis,'Shot 1 · 1–1 (1f) / Shot 2 · 2–3 (2f) / Shot 3 · 4–239 (236f) / Shot 4 · 240–240 (1f)');
  assert.match(fractional.note,/10\.01 seconds/u);
  assert.equal(measure(trailer,{seconds:'0.125',fps:'20',lengths:'1'}).basis,'Shot 1 · 0–0 (1f) / Shot 2 · 1–1 (1f)');
  assert.equal(measure(trailer,{seconds:'0.175',fps:'20',lengths:''}).basis,'Shot 1 · 0–3 (4f)');
  assert.match(measure(trailer,{fps:'23.976',start:'100',lengths:'  '}).headline,/Last image 339/u);
  assert.match(measure(trailer,{lengths:'1 '.repeat(11)}).basis,/Shot 12 · 11–239 \(229f\)/u);
  for(const vals of [{lengths:'1 '.repeat(12)},{lengths:'0 3'}, {lengths:'120 120'},{lengths:'239 2'},
    {lengths:'4, 5'}, {lengths:'-3'},{seconds:'0'}, {fps:'-30'},{fps:'30/0'},{seconds:'0.000001'},
    {seconds:'0.0000001'}, {seconds:undefined},{seconds:'1e9'},{start:'-1'}]){
    assert.throws(()=>measure(trailer,vals),RangeError);
  }
});
const sync = 'lip-sync-timing-specialist';
const analyst = 'campaign-analyst';
const sample = id=>Object.fromEntries(checkSheet(id).fields.map(([key,,value])=>[key,value]));
const measure = (role,change={})=>measureSkill(role,{...sample(role),...change});
const question = 'Cut k9 is at 25 fps. The first two shots run 41 and 32 frames. The third starts at source frame 60 and runs 25 frames. Place the cue at source frame 68. Could we shorten the previous shot by two frames?';
const picked = { previousDurations:['41','32'], sourceIn:'60', duration:'25', sourceCue:'68', earlierClipChange:'trim', changeBy:'two' };
const syncQuestion = 'At 48 kHz and 25 fps there are closures at samples 19,200 and 192,000. Trim 9,600 samples and place the take at sequence frame 100. Our export shows frames 108 and 198.';
const landmarks = { sampleRate:'48',unit:'kHz',fps:'25',frontTrimSamples:'9,600',sequenceStartFrame:'100',sourceSampleNumbers:['19,200','192,000'],exportFrameNumbers:['108','198'] };
const traffic = 'There are 80 tracked store visits, 20 distinct first starts from those visits and 6 purchases with no referring campaign.';
const links = {trackedVisits:'80',startsLinkedToThoseVisits:'20',unattributedPurchases:'6'};

test('the same source gesture stays fixed across edits, including the last permitted frame',()=>{
  assert.match(measure(editor).headline,/127 now and frame 125/u);
  const first=measure(editor,{previous:'0',sourceCue:'60',change:''});
  assert.match(first.headline,/frame 0\./u);
  assert.match(measure(editor,{sourceCue:'95',change:'+5'}).headline,/155 now and frame 160/u);
  assert.match(measure(editor,{change:'−1'}).headline,/frame 126/u);
  for (const change of [{sourceCue:'96'}, {sourceCue:'59'}, {duration:'0'}, {previous:'0 45'}, {change:'-121'}, {duration:'46.1'}])
    assert.throws(()=>measure(editor,change), RangeError);
  assert.throws(()=>measure(editor,{sourceCue:'96',previous:''}),/60 through 95/u);
});

test('audio uses exact ratios, signed shifts and sequence time, preserving the limits of a single marker',()=>{
  const a=measure(sync);
  assert.match(a.headline,/equally late/u);
  assert.match(a.basis,/frame 105 expected, 108 exported · \+3 fr \(120 ms\)/u);
  assert.match(a.basis,/frame 195 expected, 198 exported/u);
  const b=measure(sync,{hz:'44,100',fps:'30',start:'8',trim:'1470',samples:'4410 8820',frames:'9 15'});
  assert.match(b.headline,/offset changes/u);
  assert.match(b.basis,/frame 10 expected, 9 exported · -1 fr \(−33.333 ms\)/u);
  assert.match(b.basis,/frame 13 expected, 15 exported · \+2 fr \(66.667 ms\)/u);
  // Half of a frame after an odd start rounds up, then even rounds down.
  const c=measure(sync,{fps:'24000/1001',start:'1',trim:'0',samples:'1001 3003 5005',frames:'2 2 4'});
  assert.match(c.headline,/line up/u);
  const d=measure(sync,{fps:'29.97',samples:'9600',frames:'99'});
  assert.match(d.headline,/One marker/u);
  assert.match(d.basis,/−33.367 ms/u);
  for (const change of [{hz:'48.1'}, {fps:'1/0'}, {fps:'0'}, {trim:'19201'}, {frames:'190 122'}, {samples:'12000 12000'},
    {frames:'109'}, {samples:'10000 20000 30000 40000 50000 60000 70000'}]) assert.throws(()=>measure(sync,change), RangeError);
});

test('an unknown link and zero successes lead to different reports',()=>{
  assert.match(measure(analyst).headline,/15%/u);
  assert.match(measure(analyst,{linked:'0'}).headline,/^0%/u);
  assert.doesNotMatch(measure(analyst,{linked:''}).headline,/%/u);
  assert.match(measure(analyst,{visits:'0',linked:'0'}).basis,/needs at least one/u);
  assert.match(measure(analyst,{visits:'999999999999',linked:'1'}).headline,/under 0.001%/u);
  assert.match(measure(analyst,{visits:'999999999999',linked:'999999999998'}).headline,/over 99\.999%/u);
  assert.match(measure(analyst,{visits:'24'}).headline,/^100%/u);
  for (const change of [{visits:'22'}, {visits:'1.6e2'}, {unlinked:'-2'}, {linked:42}, {visits:'160',action:'publish'}])
    assert.throws(()=>measure(analyst,change), RangeError);
});

test('removing a copy drops only its own flat contribution under each illustrated rule',()=>{
  const role='rpg-specialist';
  assert.match(measure(role).basis,/Additive · 16 → 13\nStrongest only · 13 → 13/u);
  assert.match(measure(role,{bonuses:'3 7 5',remove:'2'}).basis,/25 → 18\nStrongest only · 17 → 15/u);
  assert.match(measure(role,{bonuses:'2'}).basis,/12 → 10\nStrongest only · 12 → 10/u);
  assert.throws(()=>measure(role,{bonuses:'1 1',remove:'3'}),/slot/u);
});
test('cancellation, completion and shortage are mutually exclusive outcomes',()=>{
  const role='crafting-designer';
  const one=measure(role,{stock:'1',cost:'1'});
  assert.match(one.basis,/End with 1 unit and no output/u);
  assert.match(one.basis,/End with 0 units and 1 crafted/u);
  assert.match(measure(role,{stock:'1'}).headline,/Refuse/u);
  assert.throws(()=>measure(role,{cost:'0'}),/positive/u);
});
test('inventory triage keeps the actual rules separate from editable rehearsal values',()=>{
  const role='rpg-specialist';
  const stat=skillCalculation(role,'I have two charms that give the same bonus. Removing one loses both. Can I check the save?');
  const reply=stat.read('{"test":"reload"}');
  assert.match(reply.answer,/Illustrative numbers/u);
  assert.match(reply.answer,/16 → 13/u);
  assert.match(reply.answer,/13 → 13/u);
  const craft=skillCalculation('crafting-designer','What if I cancel crafting on the last tick?');
  assert.match(craft.read('{"test":"boundary"}').answer,/End with 1 unit and no output/u);
  assert.equal(craft.read('{"test":"boundary","action":"publish"}').data,undefined);
  assert.equal(stat.read('{"test":"constructor"}').data,undefined);
  assert.equal(skillCalculation(role,'How should I write the tavern keeper?'),undefined);
  assert.equal(skillCalculation(role,'How do I remove a 10% bonus?'),undefined);
});

test('a specialist can select only submitted numbers and a correction is visible',()=>{
  const take = skillCalculation(editor,question);
  const grant = obj=>take.read(JSON.stringify(obj));
  assert.deepEqual(take.format.properties.changeBy.enum,['two']);
  assert.deepEqual(take.format.properties.sourceIn.enum,['60']);
  const calculated=grant(picked);
  assert.match(calculated.answer,/frame 81 now and frame 79/u);
  assert.deepEqual(calculated.data.skillInputs,{previous:'41 32',sourceIn:'60',duration:'25',sourceCue:'68',change:'-2'});
  for (const fields of [{action:'publish'}, {changeBy:'25'}, {changeBy:'2'}, {changeBy:'?'}, {earlierClipChange:'none'},
    {earlierClipChange:'extend'}, {sourceIn:'32'}, {sourceCue:'300'}, {previousDurations:['41','41']}]) {
    assert.equal(grant({...picked,...fields}).data,undefined);
  }
  assert.equal(take.read('null').data,undefined);
  assert.equal(take.read('Use 70.').data,undefined);
  assert.equal(skillCalculation(editor,question+' It has a speed ramp.').read(JSON.stringify(picked)).data,undefined);
  const audio=skillCalculation(sync,syncQuestion);
  assert.match(audio.read(JSON.stringify(landmarks)).answer,/120 ms/u);
  assert.equal(audio.read(JSON.stringify({...landmarks,unit:'Hz'})).data,undefined);
  assert.equal(audio.read(JSON.stringify({...landmarks,sourceSampleNumbers:['9,600']})).data,undefined);
  const clicks=skillCalculation(analyst,traffic);
  assert.match(clicks.read(JSON.stringify(links)).answer,/^With .*?\n25%/u);
  for (const q of [traffic.replace('from those visits','in another app'),traffic+' These are different time periods.']) {
    assert.doesNotMatch(skillCalculation(analyst,q).read(JSON.stringify(links)).answer,/%/u);
  }
  for (const role of ['director','dreamer',editor,sync,analyst]) {
    assert.equal(skillCalculation(role,'How would you address an awkward line between 2 sisters?'),undefined);
  }
  const negative=traffic.replace('from those visits','did not come from those visits');
  assert.doesNotMatch(skillCalculation(analyst,negative).read(JSON.stringify(links)).answer,/%/u);
  const missing=grant({...picked,previousDurations:[]});
  assert.match(missing.answer,/81 now and frame 79/u);
  assert.equal(grant({...picked,previousDurations:['32']}).data,undefined);
  assert.equal(skillCalculation(editor,question+' This is 2x speed.').read(JSON.stringify(picked)).data,undefined);
  const edge=skillCalculation(editor,'Source frame 80 is the in point of our 20-frame hero shot. Before it are 29 frames. I want a cue at source frame 100. How far in is it?');
  assert.deepEqual(edge.format.properties.earlierClipChange.enum,['none']);
  const outside={previousDurations:[],sourceIn:'80',duration:'20',sourceCue:'100',earlierClipChange:'none',changeBy:'?'};
  assert.match(edge.read(JSON.stringify(outside)).answer,/80 through 99/u);
  assert.equal(clicks.read(JSON.stringify({...links,startsLinkedToThoseVisits:'6',unattributedPurchases:'20'})).data,undefined);
  assert.equal(skillCalculation('storyboard-artist',question),undefined);
  assert.equal(skillCalculation(editor,syncQuestion),undefined);
});

async function makeStudio(t,focus) {
  const workspace=await realpath(await mkdtemp(join(tmpdir(),'gamebrain-measure-')));
  const store=openStudio(':memory:');
  const {missions}=store;
  const project=store.createProject({title:'Relay',media:'film',creator:'Studio',description:'A signal.'});
  const scopeId=missions.saveScope(project,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const jobs=[];
  const backend={ provider:'ollama',model:'test:check',async installedDigest(){return 'a'.repeat(64);},
    async complete({messages,format,structured}) {
      jobs.push({messages,format,structured});
      const reply=format?.properties?.focus ? {focus} : { [editor]:picked,[analyst]:links,[sync]:landmarks,'rpg-specialist':{test:'source'},'crafting-designer':{test:'reservation'},
        'mmorpg-specialist':{test:'committed'},'online-services-engineer':{test:'restart'},'multiplayer-engineer':{test:'restore'} }[thisRole];
      return {complete:true,message:{role:'assistant',content:format ? JSON.stringify(reply) : 'A small test.'}};
    }};
  let thisRole;
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{
    await runner.stop();
    store.close();
    await rm(workspace,{recursive:true,force:true,maxRetries:3});
  });
  async function ask(role,message,expectedCalls=1) {
    thisRole=role;
    const id=randomUUID();
    missions.consultations.ask(project,role,{id, message, scopeId});
    assert.ok(await worker.tick());
    await runner.stop();
    assert.ok(await worker.tick());
    assert.equal(jobs.length,expectedCalls);
    const [packet,...retries]=jobs.splice(0);
    const row=missions.consultations.thread(project,role,1).messages.find(m=>m.id===id);
    assert.equal(row.run_state,'completed',row.last_error);
    if(expectedCalls)assert.ok(packet.messages[0].content.includes(roleSkill(role).steps[0]));
    return {packet,row,retries};
  }
  return {store,project,ask};
}

test('a private frame-only brief gets exact shot numbers without asking a model to count', async t=>{
  const {ask}=await makeStudio(t);
  const {packet,row}=await ask(trailer,frameQuestion,0);
  assert.equal(packet,undefined);
  assert.equal(row.shared_at,null);
  assert.equal(row.answer,'Frames 0–95 · a map\nFrames 96–239 · a locked case');
  assert.deepEqual(JSON.parse(row.skill_inputs),sample(trailer));
  const after=await ask(trailer,frameQuestion);
  assert.equal(after.row.skill_inputs,null);
  assert.ok(after.packet.messages[0].content.includes(roleSkill(trailer).steps[0]));
});

test('real consultations store matching measurements privately and retain the open and short reply paths', async t=>{
  const {ask}=await makeStudio(t);
  for (const [role,q,expected] of [[editor,question,/81 now and frame 79/u],[analyst,traffic,/25%/u],[sync,syncQuestion,/120 ms/u]]) {
    const {row,packet}=await ask(role,q);
    assert.ok(packet.structured && packet.format.additionalProperties===false);
    assert.match(row.answer,expected);
    assert.equal(row.shared_at,null);
    const values=JSON.parse(row.skill_inputs);
    assert.ok(row.answer.includes(measureSkill(role,values).headline));
  }
  for (const prompt of ['What would make this cut less abrupt?', question+' Under 12 words.']) {
    const {row,packet}=await ask(editor,prompt);
    assert.ok(!packet.format);
    assert.equal(row.answer,'A small test.');
    assert.equal(row.skill_inputs,null);
  }
});

test('review and change the inferred values in a narrow Studio without dispatching, sharing or changing a saved answer',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM}, async t=>{
    const { chromium }=await import('playwright-core');
    const {store,project,ask}=await makeStudio(t);
    const key=randomUUID();
    const app=createStudioServer({store,accessKey:key}).listen(0,'127.0.0.1');
    let browser;
    try {
      await once(app,'listening');
      const origin='http://127.0.0.1:'+app.address().port;
      const path=origin+'/studio/projects/'+project+'/team/';
      const response=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',
        headers:{Origin:origin},body:new URLSearchParams({key})});
      const [name,value]=response.headers.get('set-cookie').split(';')[0].split('=');
      browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
      const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
      await page.context().addCookies([{name,value,url:origin}]);
      page.setDefaultTimeout(6000);
      const requests=[];
      page.on('request',req=>{
        if (req.method()!=='GET' || new URL(req.url()).origin!==origin) requests.push(req.url());
      });
      const checks=[
        ['level-designer',attemptQuestion,'variant','4',/10 percentage points lower/u,0],
        ['audience-researcher',attemptQuestion,'variantTotal','8',/70 percentage points higher/u,0],
        [editor,question,'change','-5',/81 now and frame 76/u],
        [sync,syncQuestion,'frames','105 195',/line up/u],
        [delivery,deliveryQuestion,'file','10 10 10',/In playback, the offset moves in one direction/u,0],
        [analyst,traffic,'linked','0',/^0%/u],
        ['rpg-specialist','How should I track the bonus when I remove the second item?','bonuses','7 4',/21 → 14/u],
        ['crafting-designer','Can I cancel a crafting recipe at the last tick?','stock','4',/4 units and no output/u],
        ['mmorpg-specialist','Four crew members qualify for a lantern each. The server records a delivery for the fourth, loses the reply and gets two retries after reconnect. How many are owed and what should we keep track of?','open','3',/3 confirmed missing · 0 to check/u],
        ['online-services-engineer','Submitting a score times out, then retrying creates a duplicate leaderboard row. Specify one retry rule and a recovery test.','copies','0',/0 rows/u],
        ['multiplayer-engineer','Two clients touch the same bell at once. Everyone should hear one strike. How do we test this with latency and a reconnect?','a','21',/A wins at 21 ms/u]
      ];
      const sheet=page.locator('#skill-check');
      for (const [role,q,field,input,expected,expectedCalls=1] of checks) {
        const {row}=await ask(role,q,expectedCalls);
        const before=store.missions.list(project).length;
        await page.goto(path+role);
        await page.getByRole('button',{name:'Check or change these numbers'}).tap();
        const result=sheet.locator('.skill-result[role=status]');
        assert.ok(row.answer.includes(await result.locator('strong').innerText()));
        const value=sheet.locator(`[name="${field}"]`);
        assert.equal(await value.inputValue(),JSON.parse(row.skill_inputs)[field]);
        if (attemptRoles.includes(role)) {
          const trial=sheet.locator('[data-check-examples]');
          await trial.locator('summary').tap();
          const choices=trial.locator('button');
          await choices.first().tap();
          assert.match(await trial.getByRole('status').innerText(),/Your values/u);
          assert.equal(await value.inputValue(),JSON.parse(row.skill_inputs)[field]);
          await sheet.getByRole('button',{name:'Clear fields'}).tap();
          const expected=['10 percentage points higher','same observed rate','20 percentage points lower','20 percentage points higher'];
          assert.equal(await choices.count(),expected.length);
          for(const [i,phrase]of expected.entries()){
            await choices.nth(i).tap();
            assert.ok((await result.innerText()).includes(phrase));
          }
          await value.fill('17');
          await choices.first().tap();
          assert.equal(await value.inputValue(),'17');
          assert.equal(await result.textContent(),'');
          await page.getByRole('button',{name:'Check or change these numbers'}).tap();
          assert.equal(await value.inputValue(),JSON.parse(row.skill_inputs)[field]);
          for(const width of [320,375,768,1280]){
            await page.setViewportSize({width,height:812});
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          }
          await page.setViewportSize({width:375,height:812});
        }
        if (role===delivery) {
          const examples=sheet.locator('[data-check-examples]');
          await examples.locator('summary').tap();
          const pattern=examples.getByRole('button',{name:'Growing offset'});
          await pattern.tap();
          assert.match(await examples.getByRole('status').innerText(),/Your values/u);
          assert.equal(await value.inputValue(),'10 30 50');
          await sheet.getByRole('button',{name:'Clear fields'}).tap();
          const labels=['match the approved cut','35 ms later','one direction','unevenly','Only Player B'];
          const samples=examples.locator('button');
          assert.equal(await samples.count(),labels.length);
          for(const [i,phrase] of labels.entries()){
            await samples.nth(i).tap();
            assert.ok((await result.innerText()).includes(phrase),phrase);
            assert.equal(await examples.locator('button[aria-pressed="true"]').count(),1);
            assert.equal(await samples.nth(i).getAttribute('aria-pressed'),'true');
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          }
          const audio=sheet.locator('[data-delivery-listen]');
          const source=audio.getByRole('combobox',{name:'Compare timing'});
          const wider=audio.getByRole('button').last();
          assert.equal(await source.locator('option').count(),3);
          assert.ok(await wider.isDisabled());
          await source.selectOption('2');
          assert.equal(await samples.last().getAttribute('aria-pressed'),'true');
          assert.match(await result.innerText(),/Only Player B/u);
          assert.ok(await wider.isEnabled());
          assert.match(await audio.getByRole('status').innerText(),/Player B minus file · 0\s+\+20\s+\+40 ms/u);
          await wider.tap();
          assert.equal(await wider.innerText(),'Stop listening');
          await source.selectOption('0');
          assert.ok(await wider.isDisabled());
          assert.equal(await wider.innerText(),'Hear gaps at 5×');
          const normal=audio.getByRole('button',{name:'Hear timing'});
          await normal.tap();
          await audio.getByRole('button',{name:'Stop listening'}).tap();
          assert.equal(await normal.count(),1);
          await value.fill('-401 100 -5');
          assert.equal(await source.count(),0);
          await sheet.locator('[data-measure]').tap();
          assert.ok(await normal.isDisabled());
          assert.match(await audio.getByRole('status').innerText(),/exceeds 400 ms/u);
          await value.fill('0 5 0');
          await pattern.tap();
          assert.equal(await value.inputValue(),'0 5 0');
          assert.equal(await examples.locator('button[aria-pressed="true"]').count(),0);
          assert.equal(await result.textContent(),'');
          await page.getByRole('button',{name:'Check or change these numbers'}).tap();
          assert.equal(await value.inputValue(),'10 30 50');
        }
        await value.fill(input);
        assert.equal(await result.textContent(),'');
        await sheet.getByRole('button',{name:'Calculate'}).tap();
        assert.match(await result.innerText(),expected);
        assert.ok(await result.evaluate(el=>el.getBoundingClientRect().top < innerHeight));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if (role==='multiplayer-engineer') {
          const listen=sheet.locator('[data-bell]');
          const status=listen.getByRole('status');
          await listen.getByRole('button',{name:'Listen as B'}).tap();
          await status.filter({hasText:/strike → quiet → strike/u}).waitFor();
          await listen.getByRole('button',{name:'Try without history'}).tap();
          await status.filter({hasText:/strike → strike → strike/u}).waitFor();
          await listen.getByRole('button',{name:'Listen as B'}).tap();
          await listen.getByRole('button',{name:'Stop listening'}).tap();
          assert.match(await status.innerText(),/Compare the middle beat/u);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        }
        await value.fill('-1042');
        assert.equal(await sheet.locator('[data-bell] button').count(),0);
        await sheet.getByRole('button',{name:'Calculate'}).tap();
        assert.match(await result.innerText(),/Check|before sequence/u);
        await sheet.getByRole('button',{name:'Clear fields'}).tap();
        assert.equal(await value.inputValue(),'');
        assert.equal(await result.textContent(),'');
        assert.equal(store.missions.list(project).length,before);
        const saved=store.missions.consultations.thread(project,role,1).messages[0];
        assert.deepEqual(saved,row);
      }

      const role='godot-specialist';
      const queueBefore=store.missions.list(project).length;
      await page.goto(path+role);
      await sheet.locator('summary').tap();
      const button=sheet.getByRole('button',{name:'Compare observations'});
      await button.tap();
      assert.match(await sheet.getByRole('status').innerText(),/both columns/u);
      const draft=page.locator('.conversation-composer textarea[name="message"]');
      await draft.fill('My private draft is still mine.');
      const values={r0c0:'1',r0c1:'1',r1c0:'1',r1c1:'2',r2c0:'1',r2c1:'2'};
      for (const [key,v] of Object.entries(values)) await sheet.locator('[name="'+key+'"]').fill(v);
      await sheet.getByRole('textbox',{name:'Receiver calls · After reload'}).press('Enter');
      assert.match(await sheet.getByRole('status').innerText(),/receiver calls · 1 → 2/u);
      await sheet.locator('[name="r0c0"]').clear();
      assert.equal(await sheet.getByRole('status').textContent(),'');
      await button.tap();
      assert.match(await sheet.getByRole('status').innerText(),/unknown → 1/u);
      await sheet.getByRole('button',{name:'Clear fields'}).tap();
      assert.equal(await draft.inputValue(),'My private draft is still mine.');
      for (const next of ['blender-camera-and-shots-specialist','rpg-maker-specialist','gamemaker-specialist']) {
        await page.goto(path+next);
        await sheet.locator('summary').tap();
        assert.equal(await sheet.locator('input').count(),6);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      assert.equal(store.missions.list(project).length,queueBefore);
      const {row:cut}=await ask(trailer,frameQuestion,0);
      const frameJobs=store.missions.list(project).length;
      await page.goto(path+trailer);
      assert.match(await page.locator('body').innerText(),/Studio counted the frames from this request/u);
      await page.getByRole('button',{name:'Check or change these numbers'}).tap();
      assert.match(await sheet.getByRole('status').innerText(),/96–239/u);
      const strip=sheet.locator('.frame-strip');
      const marker=strip.locator('strong');
      assert.equal(await marker.innerText(),'Frame 95 · Shot 1 · 96 of 96');
      await strip.getByRole('button',{name:'Next frame'}).tap();
      assert.equal(await marker.innerText(),'Frame 96 · Shot 2 · 1 of 144');
      await strip.getByRole('button',{name:'Back 1 frame'}).press('Enter');
      assert.equal(await marker.innerText(),'Frame 95 · Shot 1 · 96 of 96');
      assert.equal(await strip.locator('rect.selected').count(),1);
      await strip.getByRole('button',{name:'Next shot'}).tap();
      assert.ok(await strip.getByRole('button',{name:'Next shot'}).isDisabled());
      await sheet.locator('[name="start"]').fill('1');
      assert.equal(await strip.count(),0);
      await sheet.locator('[name="lengths"]').fill('60 25');
      await sheet.getByRole('button',{name:'Calculate'}).tap();
      assert.match(await sheet.getByRole('status').innerText(),/Shot 3 · 86–240/u);
      for (const width of [320,375,768,1280]){
        await page.setViewportSize({width,height:812});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await page.setViewportSize({width:375,height:812});
      await page.getByRole('button',{name:'Check or change these numbers'}).tap();
      assert.equal(await sheet.locator('[name="start"]').inputValue(),'0');
      assert.match(await sheet.getByRole('status').innerText(),/96–239/u);
      assert.equal(store.missions.list(project).length,frameJobs);
      assert.equal(store.missions.consultations.thread(project,trailer,1).messages.at(-1).answer,cut.answer);
      await page.goto(path+'dreamer');
      assert.equal(await sheet.count(),0);
      assert.deepEqual(requests,[]);
    } finally {
      await browser?.close();
      await new Promise(resolve=>app.close(resolve));
    }
  });

test('hands-on checks preserve speech, frame edges and private drafts before any send',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM}, async t=>{
    const {chromium}=await import('playwright-core');
    const {store,project}=await makeStudio(t);
    const key=randomUUID();
    const app=createStudioServer({store,accessKey:key}).listen(0,'127.0.0.1');
    let browser;
    try {
      await once(app,'listening');
      const origin='http://127.0.0.1:'+app.address().port;
      const path=origin+'/studio/projects/'+project+'/team/';
      const response=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',
        headers:{Origin:origin},body:new URLSearchParams({key})});
      const [name,value]=response.headers.get('set-cookie').split(';')[0].split('=');
      browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
      const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
      await page.context().addCookies([{name,value,url:origin}]);
      page.setDefaultTimeout(5000);
      const unexpected=[],errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(!r.ok())errors.push([r.status(),r.url()])});
      page.on('request',r=>{if (r.method()!=='GET' || new URL(r.url()).origin!==origin)unexpected.push(r.url())});
      const bench=page.locator('details[data-screen]');
      const item=k=>bench.locator('[data-'+k+']');
      const message=page.locator('textarea[name="message"]');
      const open=async id=>{
        await page.goto(path+id);
        assert.deepEqual(errors,[]);
        assert.ok(await bench.isVisible(), 'Practice did not load for '+id);
        await bench.locator(':scope > summary').tap();
      };
      const fit=async()=>{
        for(const width of [320,375,768,1280]){
          await page.setViewportSize({width,height:812});
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Width '+width);
        }
        await page.setViewportSize({width:375,height:812});
      };
      const queue=store.missions.list(project).length;
      await open('menu-and-hud-specialist');
      await bench.locator('[data-wait]').waitFor();
      assert.equal(await item('map').isVisible(),false);
      assert.equal(await item('words').textContent(),await item('caption').inputValue());
      await item('light').tap();
      await item('full').locator('summary').focus();
      await page.keyboard.press('Enter');
      assert.equal(await item('full').locator('p').innerText(),await item('hint').inputValue());
      await page.keyboard.press('Escape');
      assert.equal(await item('full').evaluate(e=>!e.open&&e.querySelector('summary')===document.activeElement),true);
      assert.equal(await item('light').getAttribute('aria-pressed'),'true');
      await item('dialogue').tap();
      assert.equal(await item('map').isVisible(),true);
      await item('dialogue').tap();
      await item('scale').selectOption('100%');
      assert.ok(await item('map').isVisible());
      assert.ok((await item('map').boundingBox()).y+(await item('map').boundingBox()).height<=(await item('words').boundingBox()).y);
      await item('device').selectOption('wide');
      await item('scale').selectOption('200%');
      await item('caption').fill('É'.repeat(200));
      assert.match(await item('room').textContent(),/Caption needs more room/u);
      assert.equal((await item('words').textContent()).length,200);
      await fit();
      await item('reset').tap();
      await item('prepare').tap();
      const captionDraft=await message.inputValue();
      assert.ok(captionDraft.includes('200%') && captionDraft.includes('fréquence'));
      await item('hint').fill('A new hint.');
      await item('prepare').tap();
      assert.equal(await message.inputValue(),captionDraft);
      await open('trailer-and-shorts-producer');
      await fit();
      const image=item('image').first();
      await image.setInputFiles({name:'wrong.png',mimeType:'image/png',buffer:Buffer.from('<svg/>')});
      await item('image-state').first().filter({hasText:'Choose a JPEG'}).waitFor();
      const large=Buffer.from('89504e470d0a1a0a0000000d494844520000200000002000','hex');
      await image.setInputFiles({name:'too-big.png',mimeType:'image/png',buffer:large});
      await item('image-state').first().filter({hasText:'24 megapixels'}).waitFor();
      const pixels=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=100;c.height=30;
        const g=c.getContext('2d');g.fillStyle='red';g.fillRect(0,0,50,30);
        g.fillStyle='blue';g.fillRect(50,0,50,30);
        return c.toDataURL().split(',')[1];
      });
      await image.setInputFiles({name:'private-name.png',mimeType:'image/png',buffer:Buffer.from(pixels,'base64')});
      await item('pan').first().waitFor();
      const pixel=()=>bench.locator('canvas').evaluate(c=>Array.from(c.getContext('2d').getImageData(180,320,1,1).data));
      await item('pan').first().focus();
      await page.keyboard.press('Home');
      assert.deepEqual(await pixel(),[255,0,0,255]);
      await page.keyboard.press('End');
      assert.deepEqual(await pixel(),[0,0,255,255]);
      await item('duration').fill('5');
      await item('split').fill('60');
      await item('join').tap();
      assert.equal(await item('shot').textContent(),'Shot B');
      await item('scrub').fill('59');
      assert.equal(await item('shot').textContent(),'Shot A');
      await item('save').tap();
      assert.ok(await item('swap').isDisabled());
      await item('split').fill('52');
      assert.equal(await item('swap').innerText(),'Use frame 60');
      await item('swap').tap();
      assert.equal(await item('split').inputValue(),'60');
      assert.equal(await item('scrub').inputValue(),'0');
      assert.equal(await item('swap').innerText(),'Use frame 52');
      const lengths=item('available');
      await lengths.first().fill('59');
      await item('prepare').tap();
      assert.equal(await message.inputValue(),'');
      assert.match(await item('notice').textContent(),/both shots/u);
      await lengths.last().fill('60');
      assert.match(await item('inventory').textContent(),/Short by 1 frame\./u);
      assert.equal(await item('fit').isVisible(),false);
      await lengths.last().fill('61');
      assert.match(await item('inventory').textContent(),/1 frame earlier.*frame 59 fits/u);
      await item('fit').tap();
      assert.equal(await item('split').inputValue(),'59');
      assert.equal(await item('scrub').inputValue(),'59');
      assert.equal(await item('shot').textContent(),'Shot B');
      assert.match(await item('inventory').textContent(),/timing fits/u);
      assert.equal(await item('fit').isVisible(),false);
      await lengths.first().fill('70');
      await item('split').fill('60');
      await fit();
      await item('order').selectOption('B');
      assert.ok(await item('swap').isHidden());
      await item('play').tap();
      await bench.locator(':scope > summary').tap();
      await page.waitForFunction(()=>document.querySelector('[data-play]').textContent==='Play cut');
      await bench.locator(':scope > summary').tap();
      await item('prepare').tap();
      const cut=await message.inputValue();
      assert.match(cut,/First shot · A light across the water.*\nSecond shot · An empty radio chair.*\nThe second shot begins at frame 60/u);
      assert.doesNotMatch(cut,/private-name|base64/u);
      assert.match(cut,/Usable frames · first 61, second 70/u);
      await item('duration').fill('61');
      assert.equal(await item('play').isDisabled(),true);
      await item('reset').tap();
      assert.equal(await item('pan').first().isVisible(),false);
      assert.equal(await lengths.first().inputValue(),'');
      assert.equal(await item('inventory').textContent(),'');
      assert.equal(await message.inputValue(),cut);
      assert.deepEqual(unexpected,[]);
      assert.deepEqual(errors,[]);
      assert.equal(store.missions.list(project).length,queue);
    }finally{
      await browser?.close();
      await new Promise(resolve=>app.close(resolve));
    }
  });

const delivery='film-delivery-specialist';
const deliveryQuestion='Compare sync in ms. Master 10 10 10. File 10 30 50. Player A 10 30 50. Player B 10 30 50.';

test('film delivery preserves deliberate offsets, measures each cue once and isolates playback',()=>{
  const match=measureSkill(delivery,{master:'100/75 200/210 330/330',file:'−25 10 0'});
  assert.match(match.headline,/match the approved cut/u);
  assert.match(match.basis,/File minus master · 0  0  0 ms · match/u);
  assert.match(match.note,/three|sampled/u);
  assert.match(match.note,/two players/u);
  const drift=measure(delivery);
  assert.match(drift.headline,/encoded file.+one direction/u);
  assert.match(drift.basis,/0  \+20  \+40 ms/u);
  assert.match(drift.note,/Possible drift/u);
  const early=measureSkill(delivery,{master:'10.562 +6.009 -5',file:'10.561 6.008 -5.001'});
  assert.match(early.headline,/0\.001 ms earlier/u);
  assert.match(early.basis,/-0\.001  -0\.001  -0\.001 ms/u);
  const reverse=measureSkill(delivery,{master:'100/100 200/200 300/300',file:'10 0 -10'});
  assert.match(reverse.headline,/one direction/u);
  const cut=measureSkill(delivery,{master:'-3 5 0',file:'-3 7 0'});
  assert.match(cut.headline,/unevenly/u);
  assert.match(cut.note,/nearby cuts/u);
  const alone=measureSkill(delivery,{master:'1 0 1',file:'1 0 1',playerA:'1 0 1',playerB:'10 9 10'});
  assert.match(alone.headline,/playback.+9 ms later/u);
  assert.match(alone.note,/Only Player B/u);
  const separate=measureSkill(delivery,{master:'0 0 0',file:'0 0 0',playerA:'0 2 5',playerB:'5 5 5'});
  assert.match(separate.headline,/different ways/u);
  const both=measure(delivery,{playerA:'10 10 10',playerB:'10 10 10'});
  assert.match(both.headline,/encoded file/u);
  assert.match(both.note,/Playback also/u);
});

test('mixed units, out-of-order slates and impossible cue sets are refused',()=>{
  for(const bad of ['','20 ms 30 50','0 10','1e2 0 0','0.0001 0 0','1 2 3 4','1/1 0 4/4',
    '1/1 1/2 2/3','0/2 1/1 2/3','0/1 2/2 3/3/4','9999999999 0 0','NaN 0 0','0 1/2 3']){
    for(const key of ['master','file','playerA','playerB']){
      if(bad===''&&key.startsWith('player'))continue;
      assert.throws(()=>measure(delivery,{[key]:bad}),RangeError,key+' · '+bad);
    }
  }
  assert.throws(()=>measureSkill(delivery,{file:'0 0 0'}),RangeError);
  assert.throws(()=>measure(delivery,{slates:'0 0 0'}),RangeError);
  assert.throws(()=>measure(delivery,{file:' '.repeat(241)}),RangeError);
});

test('only complete labelled comparisons can become editable delivery measurements',()=>{
  const precise=deliveryRequest(delivery,'Check sync in milliseconds.\nMaster 100/105 200/205 300/305\nFile: 120/125 240/245 300/305');
  assert.match(precise.answer,/match the approved cut/u);
  assert.deepEqual(precise.values,{master:'100/105 200/205 300/305',file:'120/125 240/245 300/305',playerA:'',playerB:''});
  assert.equal(deliveryRequest('editor',deliveryQuestion),undefined);
  for(const q of ['Measure sync in seconds. Master 2 3 4. File 5 6 7.',
    'Check sync in ms. File 1 2 3.',deliveryQuestion+' File 1 2 3.',deliveryQuestion+' Also change my master.',
    deliveryQuestion+' Keep the previous decision.',deliveryQuestion+' Show only a table.',
    'Estimate playback timing from my 24 fps file.', 'Compare sync in ms. Master 0 0 0. File 2 3 4 frames.']){
      assert.equal(deliveryRequest(delivery,q),undefined,q);
  }
  const incomplete=deliveryRequest(delivery,'Check sync in ms. Master 1 2. File 3 4 5.');
  assert.equal(incomplete.values,undefined);
  assert.match(incomplete.answer,/three offsets/u);
});

test('a first private delivery check records its inputs and a follow-up stays in conversation', async t=>{
  const {ask}=await makeStudio(t);
  const {packet,row}=await ask(delivery,deliveryQuestion,0);
  assert.equal(packet,undefined);
  assert.equal(row.shared_at,null);
  assert.equal(row.answer,deliveryRequest(delivery,deliveryQuestion).answer);
  assert.deepEqual(JSON.parse(row.skill_inputs),sample(delivery));
  const after=await ask(delivery,deliveryQuestion);
  assert.equal(after.row.skill_inputs,null);
  assert.ok(after.packet.messages[0].content.includes(roleSkill(delivery).steps[0]));
});

test('incomplete delivery clocks explain the missing values without fabricating a measurement',async t=>{
  const {ask}=await makeStudio(t);
  const {row}=await ask(delivery,'Check sync in ms. Master 0 0 0. File 0 10.',0);
  assert.match(row.answer,/three offsets/u);
  assert.equal(row.shared_at,null);
  assert.equal(row.skill_inputs,null);
});

function clockReadings(offsets) {
  // A slate flashes on three frames. Each corresponding tap begins at a
  // known sample. Decode both tracks to find the cues again after muxing.
  const times=[250,1000,1750];
  const samples=Buffer.alloc(48000*2*2.25);
  for(let j=0;j<times.length;j++){
    const start=(times[j]+offsets[j])*48;
    for(let i=0;i<480;i++)samples.writeInt16LE(Math.round(20000*Math.cos(2*Math.PI*i/48)),(start+i)*2);
  }
  const run=(program,args,input)=>execFileSync(program,['-v','error',...args],{input,timeout:15000,windowsHide:true});
  const clip=run('ffmpeg',['-f','lavfi','-i','color=black:s=64x36:r=24:d=2.25',
    '-f','s16le','-ar','48000','-ac','1','-i','pipe:0',
    '-vf',"drawbox=color=white:t=fill:enable='eq(n,6)+eq(n,24)+eq(n,42)'",
    '-threads','1','-c:v','ffv1','-c:a','flac','-f','matroska','pipe:1'],samples);
  const info=JSON.parse(run('ffprobe',['-show_streams','-show_frames','-of','json','pipe:0'],clip));
  const video=info.frames.filter(f=>f.media_type==='video');
  const audio=info.frames.filter(f=>f.media_type==='audio');
  assert.equal(info.streams.find(s=>s.codec_type==='video').r_frame_rate,'24/1');
  const frames=run('ffmpeg',['-i','pipe:0','-an','-pix_fmt','gray','-f','rawvideo','pipe:1'],clip);
  assert.equal(video.length*64*36,frames.length);
  const picture=video.flatMap((f,i)=>frames[64*36*i]>200?[Math.round(Number(f.pts_time)*1000)]:[]);
  assert.deepEqual(picture,times);
  const decoded=run('ffmpeg',['-i','pipe:0','-vn','-f','s16le','pipe:1'],clip);
  let at=0,last=-480;
  const sound=[];
  for(const block of audio){
    const base=Number(block.pts_time)*1000;
    for(let i=0;i<block.nb_samples;i++) {
      const tap=decoded.readInt16LE(at)!==0;at+=2;
      if(tap){
        if(at-last>480)sound.push(Math.round(base+i/48));
        last=at;
      }
    }
  }
  assert.equal(at,decoded.length);
  assert.deepEqual(sound,times.map((t,i)=>t+offsets[i]));
  return picture.map((p,i)=>p+'/'+sound[i]).join(' ');
}

test('decoded flash and tap times separate a fixed delay from drift at the same nominal rate',
  {skip:!process.env.GAMEBRAIN_TEST_FFMPEG},()=>{
    const master=clockReadings([10,10,10]);
    for(const [delays,pattern,offsets] of [
      [[45,45,45],/35 ms later/u,'+35  +35  +35'],
      [[10,30,50],/one direction/u,'0  +20  +40'],
      [[-10,10,-10],/unevenly/u,'-20  0  -20']
    ]){
      const file=clockReadings(delays);
      const output=measureSkill(delivery,{master,file});
      assert.match(output.headline,pattern);
      assert.ok(output.basis.includes('File minus master · '+offsets+' ms'));
    }
  });

test('the audio example uses the reported differences and keeps both taps in their own cue',()=>{
  const offsets=measureSkill(delivery,{master:'0 5 10',file:'-80 25 90',playerB:'-80 25 90'}).comparisons;
  assert.deepEqual(offsets.map(row=>row.name),['File','Player B']);
  assert.deepEqual(offsets[0].values,[-80000,20000,80000]);
  assert.deepEqual(offsets[1].values,[0,0,0]);
  const rate=48000;
  const sample=cueComparison(offsets[0].values);
  const enlarged=cueComparison(offsets[0].values,5);
  assert.equal(enlarged.length,3*rate);
  const start=(buffer,i,ms)=>{
    const n=rate*(i+.5)+Math.round(rate*ms/1000);
    return buffer.subarray(n,n+32);
  };
  const low=start(enlarged,0,0);
  const high=start(enlarged,0,-400);
  assert.ok(high[1]>0&&low[1]>0&&high[1]>low[1]);
  for(const [i,ms] of [-80,20,80].entries()){
    assert.deepEqual(start(enlarged,i,ms*5),high);
    const actual=start(sample,i,ms);
    // At a short offset the higher tap overlaps the ring of the lower one.
    const reference=start(enlarged,i,ms);
    assert.ok(actual.every((n,k)=>Math.abs(n-reference[k]-high[k])<1e-7));
    assert.deepEqual(start(enlarged,i,0),low);
    assert.ok(enlarged.subarray(i*rate,i*rate+4000).every(n=>n===0));
  }
  const together=cueComparison(offsets[1].values);
  assert.ok(together.every(n=>Math.abs(n)<.51));
  assert.ok(Math.abs(together[rate/2+1]-low[1]-high[1])<1e-7);
  assert.deepEqual(start(cueComparison([70001,-70001,1]),0,70),high);
  for (const [values,scale] of [[[1,2],1],[[0,,2],1],[[0,0,NaN],1],[[0,1.1,2],1],[[1,-400001,0],1],[[0,0,80001],5],[[0,0,0],-1]])
    assert.throws(()=>cueComparison(values,scale),RangeError);
});

const attemptRoles=['level-designer','player-researcher','playability-specialist','onboarding-designer','audience-researcher','marketing-audience-lead'];
const attemptQuestion='Compare first attempts. Original 3 of 10. Variant 8 of 20.';
test('first attempts compare exact shares across different groups, including measured zeros',()=>{
  const help=new Set();
  for(const role of attemptRoles) {
    const sheet=checkSheet(role);
    assert.equal(sheet.title,'Compare first attempts');
    help.add(sheet.help);
    const basic=measure(role);
    assert.equal(basic.headline,'The variant was 10 percentage points higher.');
    assert.equal(basic.basis,'Original · 3 of 10 (30%) / Variant · 8 of 20 (40%)');
    assert.match(basic.note,/cannot establish a cause/u);
    for(const [i,pattern] of [/10 percentage points higher/,/same observed rate/,/20 percentage points lower/,/20 percentage points higher/].entries())
      assert.match(measureSkill(role,sheet.examples.sets[i][1]).headline,pattern);
  }
  assert.equal(help.size,attemptRoles.length);
  const id=attemptRoles[0];
  assert.equal(measure(id,{original:'1',originalTotal:'2',variant:'49',variantTotal:'100'}).headline,
    'The variant was 1 percentage point lower.');
  assert.match(measure(id,{original:'8',originalTotal:'12',variant:'5',variantTotal:'10'}).headline,/16.67 percentage points lower/);
  assert.match(measure(id,{original:'1,001',originalTotal:'1,001'}).basis,/100%/);
  const big={original:'999999999997',originalTotal:'999999999998',variant:'999999999998',variantTotal:'999999999999'};
  const small=measure(id,big);
  assert.match(small.basis,/over 99.99%/);
  assert.match(small.headline,/less than 0.01 percentage points higher/);
  for(const patch of [{originalTotal:'0'},{original:'11'},{original:'3.0'},{variant:'-5'},
    {variant:'021,'},{variant:'0%'},{original:''},{originalTotal:' '},{variantTotal:'0'},
    {variant:'21'},{variant:'4 of 5'},{variantTotal:'1234567890123'},{name:'someone'}])
    assert.throws(()=>measure(id,patch),RangeError);
});

test('counting requires two labelled groups and consumes no prose, targets or extra question',()=>{
  const id='player-researcher';
  const check=firstAttemptRequest(id,'Compare first attempts;\nVariant: 13 of 20; Original: 12 of 20.');
  assert.match(check.answer,/5 percentage points higher/);
  assert.equal(check.values.variant,'13');
  for(const q of ['Compare first attempts. Original 3 of 10.',attemptQuestion+' Also draft a newsletter.',
    'Only count the goals. Original 3 of 10. Variant 8 of 20.',attemptQuestion+' Keep it short.',
    'Compare first attempts. Original 3 of 10. Original 5 of 15.',
    'Compare first attempts. Original 3 of 10. Variant target 8 of 20.',
    'Compare first attempts. Original 3 of 10. Variant 8 of 20 viewers.'])
    assert.equal(firstAttemptRequest(id,q),undefined,q);
  assert.equal(firstAttemptRequest('editor',attemptQuestion),undefined);
  for(const q of [attemptQuestion.replace('3 of 10','3 of 0'),attemptQuestion.replace('8 of 20','21 of 20'),
    attemptQuestion.replace('3 of 10','-3 of 10')]) {
    const invalid=firstAttemptRequest(id,q);
    assert.ok(invalid.answer && !invalid.values);
    assert.doesNotMatch(invalid.answer,/%/u);
  }
});

test('only direct first messages save the two groups and no model gets the counts on that path', async t=>{
  const {ask}=await makeStudio(t);
  for(const id of attemptRoles) {
    const {packet,row}=await ask(id,attemptQuestion,0);
    assert.equal(packet,undefined);
    assert.equal(row.shared_at,null);
    assert.deepEqual(JSON.parse(row.skill_inputs),sample(id));
    assert.equal(row.answer,firstAttemptRequest(id,attemptQuestion).answer);
    const next=await ask(id,attemptQuestion);
    assert.equal(next.row.skill_inputs,null);
  }
});

test('the private model can pick the study, decline it or answer a follow-up normally',async t=>{
  const question='I want viewers to distrust the messenger. How can we compare the two opening shots?';
  const role='audience-researcher';
  const {ask}=await makeStudio(t,'Meaning');
  const {packet,row}=await ask(role,question);
  assert.equal(packet.structured,true);
  assert.deepEqual(packet.format.properties.focus.enum,['Meaning','Expectation','Answer separately']);
  assert.match(row.answer,/What do you think is happening here\?/u);
  assert.match(row.answer,/For the observer only.*distrust the messenger/u);
  assert.equal(row.skill_inputs,null);
  assert.equal(row.shared_at,null);
  assert.equal((await ask(role,question)).packet.format,null);

  const decline=await makeStudio(t,'Answer separately');
  const ordinary=await decline.ask(role,question,2);
  assert.equal(ordinary.row.answer,'A small test.');
  assert.equal(ordinary.retries.length,1);
  assert.equal(ordinary.retries[0].format,null);
  assert.doesNotMatch(JSON.stringify(ordinary.retries[0].messages),/Answer separately/u);
});

test('observed rates agree with direct division for every pair of groups up to eighteen people',()=>{
  for(let a=1;a<=18;a++)for(let b=1;b<=18;b++)for(let x=0;x<=a;x++)for(let y=0;y<=b;y++){
    const {headline}=measureSkill('level-designer',{original:String(x),originalTotal:String(a),variant:String(y),variantTotal:String(b)});
    const diff=100*y/b-100*x/a;
    if(Math.abs(diff)<1e-10)assert.match(headline,/same observed rate/u);
    else{
      const result=/^The variant was ([0-9.]+) percentage points? (higher|lower)\.$/u.exec(headline);
      assert.equal(result[2],diff>0?'higher':'lower');
      assert.ok(Math.abs(Number(result[1])-Math.abs(diff))<=.00500000001);
    }
  }
});
