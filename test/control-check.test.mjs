import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { researchReply } from '../fixtures/engine-investigation.mjs';
import { inputDirection } from '../src/control-direction.mjs';
import { inputLesson, observedHandoff } from '../src/control-feedback.mjs';
import { controlAnswer, controlFiles, controlReading, controlSummary } from '../src/control-measure.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { studyAdvice } from '../src/study-advice.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const executable = process.env.GAMEBRAIN_TEST_GODOT;
const question = 'Skip sometimes turns the player as soon as the film ends.';
const target = 'Handheld gamepad';
const docs = 'Godot 4.8 · Input.is_action_pressed reads global input state. PRIVATE SOURCE NOTE.';
const report = ['keyboard', 'gamepad'].flatMap(device => [false, true].map(rapid => ({
  device, rapid, global: [true, true, rapid, true, false], poll: ['skip'], skips: 1,
  wait: rapid ? [] : ['press'], unhandled: [0, 0, Number(rapid), 1, 1]
})));
const read = (rows = report, extra = {}) => controlReading({ version: '4.8.stable.official.6b1d9928d', fixedFps: 60,
  output: 'Unrelated line.\nGAMEBRAIN_HANDOFF ' + JSON.stringify(rows) + '\n', ...extra }, 'linux');

test('input evidence distinguishes fresh action, early action, a missed rapid tap and repeated movement', () => {
  const record = read();
  const control = controlSummary(record);
  assert.deepEqual(control.counts, { poll: 0, wait: 2, event: 4 });
  assert.deepEqual(control.results[1], { device: 'keyboard', rapid: true, poll: 'Early', wait: 'Missed', event: 'Fresh press' });
  assert.match(controlAnswer(record), /project and physical devices were not tested/u);
  const broken = structuredClone(report);
  broken[3].unhandled = [1,1,2,2,2];
  broken[2].unhandled = [0,0,0,0,0];
  const unexpected = controlSummary(read(broken));
  assert.equal(unexpected.results[3].event, 'Repeated');
  assert.equal(unexpected.results[2].event, 'Missed');
  const advisor = studyAdvice({ stage: 'control-result', control: unexpected }, 'godot-specialist');
  assert.match(advisor.read('{"pick":"trace"}').answer, /Keep the original input code/u);
  assert.throws(() => advisor.read('{"pick":"fixed"}'));
  for (const question of ['The new route always works.', 'Does this pass 9 more tests?', 'Could it be confirmed?', 'Which link https://example.com?']) {
    assert.equal(advisor.read(JSON.stringify({ pick: 'order', question })).data.controlDecision.question, '');
  }
  assert.throws(() => controlSummary({ ...record, digest: 'x' }));
  assert.throws(() => read(report.slice(0,3)));
  assert.throws(() => read(report.toReversed()));
  for (const extra of [{ fixedFps: 30 }, { version: 'godot' }, { output: 'GAMEBRAIN_HANDOFF {}\nGAMEBRAIN_HANDOFF []' }]) {
    assert.throws(() => read(report, extra));
  }
  for (const change of [{ global: [true,true,true,true,false] }, { unhandled: [0,0,1,1,1] }, { unhandled: [0,0,0,2,2] },
    { wait: [] }, { skips: 2 }, { poll: ['press'] }, { personal: 'PRIVATE STRING' }]) {
    assert.throws(() => read([{ ...report[0], ...change }, ...report.slice(1)]));
  }
});

async function verifyKit(response) {
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /godot-input-sample\.zip/u);
  const archive = await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()), { strictFileNames: true });
  const found = [];
  try {
    for await (const entry of archive.eachEntry()) {
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const parts = [];
      for await (const part of stream) parts.push(part);
      assert.equal(Buffer.concat(parts).toString('utf8'), controlFiles[entry.fileName]);
      found.push(entry.fileName);
    }
  } finally { archive.close(); }
  assert.deepEqual(found.sort(), ['README.md', 'handoff.gd', 'project.godot']);
}

test('specialists can question a choice without changing the action or asserting a test result', () => {
  const job = inputDirection({ roleId:'godot-specialist', creatorHandoff:{
    watchPlay:{film:'Cut to the ferry',play:'Fresh press'}, next:'independent-evidence-reviewer' },
    delegatedTask:{ lead:'Project Lead',previous:{author:'Controls Designer',text:'Does the glow disappear?'} } });
  const pick = (question, extra) => job.read(JSON.stringify({response:'change',pick:'rapid',question,...extra}));
  for (const value of ['Does Input.is_action_pressed work?', 'Which frame 50?', 'Could we say we tested this?', 'Could Mina have missed the cue?',
    'Does the glow disappear?', 'Use this new API.']) assert.throws(()=>pick(value));
  const good = 'Would a held button count twice?';
  assert.throws(()=>pick(good,{pick:'globalState'}));
  assert.throws(()=>pick(good,{timer:'fixed'}));
  const choice = pick(good);
  assert.equal(choice.data.inputDecision.pick,'rapid');
  assert.match(choice.answer,/Adjust Controls Designer/u);
  assert.match(choice.answer,/Play · Fresh press/u);
  assert.match(choice.answer,/For Independent Evidence Reviewer/u);
});

test('the crew gets the sequence of events without borrowing the sample clock', () => {
  const handover = { cause:'skip', handover:'0' };
  const lesson = (turn,through) => inputLesson({sample:observedHandoff({...handover,turn,through})});
  assert.match(lesson('wait','0').response,/No action yet/u);
  assert.match(lesson('wait','144').response,/after the film ending/u);
  assert.match(lesson('0','0').response,/fresh press in the same frame/u);
  assert.match(lesson('53','55').response,/before the authored cue/u);
  assert.match(lesson('54','55').response,/after control returned/u);
  assert.match(lesson('220','235').response,/fresh press after the film ending/u);
  assert.throws(()=>lesson('00','0'));
  assert.throws(()=>lesson('wait','-1'));
});

test('a private Godot study hands its question to a separate, approval-bound sample and review crew', { timeout: 90000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-control-trial-'));
  const file = join(root, 'studio.sqlite');
  const scratchRoot = join(root, 'tests');
  const store = openStudio(file);
  const calls = [];
  const { missions } = store;
  const backend = { provider: 'ollama', model: 'test:input', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages, format }) {
      const request = JSON.parse(messages[1].content);
      calls.push(request);
      const p = format.properties;
      const assignment = { editor:'picture', 'controls-designer':'timing', 'godot-specialist':'owner', 'independent-evidence-reviewer':'carry' };
      const craft = { response:'keep', pick:p.pick?.enum.includes('skip')?'skip':p.pick?.enum[0],
        question:'Could the player notice the change proposed by the '+(request.delegatedTask?.previous?.author ?? 'Project Lead')+'?' };
      const answer = p.editor ? assignment : p.response ? craft : p.weakestSource ? { weakestSource: 'docs', nextCheck: 'isolate' }
        : p.contrast ? { contrast: p.contrast.enum[0], observe: p.observe.enum[0], question: 'Does each new press reach exactly one handler?' }
        : p.pick ? { pick: p.pick.enum[0], question: 'Does Mina turn again on release?' } : researchReply(p);
      assert.ok(answer);
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(answer) } };
    } };
  const godot = executable
    ? createGodotRunner({ jobs: store.godotJobs, executable, outputRoot: join(root, 'builds'),
      desktopChecks: { scratchRoot }, playerGames: { store } })
    : { canCheckControls: true, ...createLocalWorker({ jobs: store.godotJobs, async perform(job) {
      missions.controlChecks.verifyJob(job);
      const control = read();
      return { status: 'completed', answer: controlAnswer(control), data: { control } };
    } }) };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot,
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  const accessKey = randomUUID();
  const app = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await new Promise(done => { app.close(done); app.closeAllConnections(); });
    await worker.stop();
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  });
  await once(app, 'listening');
  const origin = 'http://127.0.0.1:' + app.address().port;
  let cookie = '';
  const send = (path, data, guest = false) => fetch(origin + path, { method: data ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, Cookie: guest ? '' : cookie }, body: data ? new URLSearchParams(data) : undefined });
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Private title', media: 'game', creator: 'Studio', description: 'Private plot' });
  const other = store.createProject({ title: 'Other project', media: 'film', creator: 'Studio', description: 'Other plot' });
  const base = '/studio/projects/' + project;
  const scope = (mode, test = true) => missions.saveScope(project, { workspace: root, mode,
    agentIds: test ? [specialistConsultant.id, godotSpecialist.id] : [specialistConsultant.id], actions: test ? ['test','plan'] : ['plan'] });
  const route = base + '/team/godot-specialist/research';
  const original = { problem: question, target, docs, reddit: '', forum: '', repository: '', version: '4.8', requestId: randomUUID(), scopeId: scope('mission',false), handoff: 'yes' };
  const draft = await send(route, original);
  assert.equal(draft.status, 303);
  const location = draft.headers.get('location');
  const id = location.split('/').at(-1);
  const get = missionId => missions.details(project, missionId);
  const approve = async missionId => {
    const reviewed = get(missionId).reviewKey;
    assert.equal((await send(base + '/missions/' + missionId + '/authorize', { mode: 'mission', reviewed })).status, 303);
  };
  const finish = async missionId => {
    for (const task of get(missionId).tasks) {
      for (let i = 0; i < 2; i++) {
        assert.ok(await worker.tick());
        await runner.stop();
      }
      const finished = get(missionId).tasks.find(row => row.id === task.id);
      assert.equal(finished.run_state, 'completed', finished.last_error ?? finished.answer);
    }
    return get(missionId);
  };
  const offer = () => missions.controlChecks.offer(project, id);
  assert.throws(offer);
  await approve(id);
  const source = await finish(id);
  assert.ok(source.complete);
  const { key, allowed } = offer();
  assert.equal(allowed, false);
  const start = location + '/check-controls';
  const download = location + '/control-kit';
  assert.equal((await send(download, { key }, true)).status, 401);
  assert.equal((await send(download, { key: 'wrong' })).status, 409);
  assert.equal((await send(download, { key, file: 'secret.txt' })).status, 400);
  assert.equal((await send(download.replace(project,other), { key })).status, 404);
  await verifyKit(await send(download, { key }));
  const old = { requestId: randomUUID(), key, scopeId: original.scopeId };
  assert.equal((await send(start, old)).status, 409);
  const values = { ...old, scopeId: scope('mission') };
  assert.equal((await send(start, old)).status, 409);
  assert.equal((await send(start, { ...values, key: 'other' })).status, 409);
  assert.equal((await send(start, { ...values, executable: 'arbitrary' })).status, 400);
  const otherScope = missions.saveScope(other, { workspace: root, mode: 'mission',
    agentIds: [specialistConsultant.id, godotSpecialist.id], actions: ['test','plan'] });
  assert.equal((await send(start.replace(project,other), { ...values, scopeId: otherScope })).status, 404);
  assert.equal((await send(start, values, true)).status, 401);
  const page = await (await send(location)).text();
  assert.match(page, /Draft a Godot input test/u);
  const created = await send(start, values);
  assert.equal(created.status, 303);
  const child = created.headers.get('location');
  const checkId = child.split('/').at(-1);
  assert.equal((await send(start, values)).headers.get('location'), child);
  assert.equal(offer().latest, checkId);
  const pending = get(checkId);
  assert.equal(pending.state, 'draft');
  assert.equal(pending.controlTrial.sourceId, id);
  assert.equal((await send(child + '/second-bell')).status, 409);
  assert.deepEqual(pending.tasks.map(task => task.specialist),
    ['Local Godot worker','Controls Designer','Godot Specialist','Independent Evidence Reviewer']);
  assert.equal(await worker.tick(), false);
  assert.throws(() => missions.removeTask(project, checkId, pending.tasks.at(-1).id));
  const placeholder = 'This is the creator workspace. It is intentionally not a valid Godot project.';
  await writeFile(join(root, 'project.godot'), placeholder, { flag: 'wx' });
  await approve(checkId);
  const first = pending.tasks[0];
  const job = { task_id: first.id, workspace: root, input: JSON.parse(first.input) };
  missions.controlChecks.verifyJob(job);
  assert.throws(() => missions.controlChecks.verifyJob({ ...job, workspace: tmpdir() }));
  assert.throws(() => missions.controlChecks.verifyJob({ ...job, input: { ...job.input, script: 'custom' } }));
  const complete = await finish(checkId);
  assert.ok(complete.complete);
  assert.equal(missions.researchOptions(project,checkId), undefined, 'A sample must never count as a project smoke test');
  assert.equal(await readFile(join(root, 'project.godot'), 'utf8'), placeholder);
  if (executable) assert.deepEqual(await readdir(scratchRoot), []);
  const { result } = complete.controlTrial;
  assert.deepEqual(result.counts, { poll: 0, wait: 2, event: 4 });
  assert.equal(calls.length, 8);
  const review = calls.slice(5);
  assert.deepEqual(review.map(call => call.specialistReports.length), [1,2,3]);
  for (const request of review) {
    assert.equal(request.engineStudy.problem, question);
    assert.equal(request.engineStudy.initialProposal, 'Try · Shift one cue.\nWatch for · Look for one signal.');
    assert.equal(request.engineStudy.target, target);
    assert.deepEqual(request.engineStudy.control, result);
    assert.doesNotMatch(JSON.stringify(request), /PRIVATE SOURCE NOTE|Private title|Private plot/u);
  }
  assert.match(complete.tasks[1].answer, /Does Mina turn again on release\?/u);
  assert.match(complete.tasks[2].answer, /_unhandled_input/u);
  assert.match(complete.tasks[3].answer, /physical keyboard/u);
  assert.match(await (await send(child)).text(), /Use unhandled events/u);
  const practice = child + '/second-bell';
  const unsigned = await send(practice, null, true);
  assert.equal(unsigned.status, 303);
  assert.match(unsigned.headers.get('location'), /^\/studio(?:\/sign-in)?(?:\?|$)/u);
  assert.equal((await send(practice.replace(project, other))).status, 404);
  assert.equal((await send(practice, {})).status, 400);
  const example = await (await send(practice)).text();
  assert.match(example, /Watch &amp; play/u);
  assert.doesNotMatch(example, /Private title|PRIVATE SOURCE NOTE|Private plot/u);
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome });
    const tab = await browser.newPage({ viewport: { width: 320, height: 812 }, hasTouch: true });
    const [name, value] = cookie.split('=');
    await tab.context().addCookies([{ name, value, url: origin }]);
    for (const width of [320, 768, 1280]) {
      await tab.setViewportSize({ width, height: 812 });
      await tab.goto(origin + child + '#control-check');
      const traces = tab.getByText('See all four input traces', { exact: true });
      await traces.tap();
      await tab.locator('.control-readings dd').first().waitFor({ timeout: 2500 });
      assert.equal(await tab.locator('.control-readings dd:visible').count(),12);
      await tab.getByText('Compare with the original proposal', { exact: true }).tap();
      await tab.getByText('Try · Shift one cue.', { exact: false }).first().waitFor({ timeout: 2500 });
      await tab.getByText('Compare with the original proposal', { exact: true }).tap();
      await traces.tap();
      await tab.locator('.control-readings dd').first().waitFor({ state: 'hidden', timeout: 2500 });
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await tab.setViewportSize({width:375, height:812});
    await tab.getByRole('link', { name: 'Try Watch & play in The Second Bell' }).tap();
    await tab.waitForURL(origin + practice);
    const live = tab.locator('#takeover');
    await live.evaluate(el=>{
      window.phases=[];
      el.addEventListener('handoff', e=>window.phases.push(e.detail));
    });
    await live.tap();
    await tab.keyboard.down('Space');
    await tab.getByText('Turn now', { exact:true }).filter({ visible:true }).waitFor({ timeout:5000 });
    await tab.keyboard.down('Space');
    assert.equal(await tab.locator('#records button').count(), 0);
    await tab.keyboard.up('Space');
    assert.equal(await tab.locator('#records button').count(), 0, 'Releasing Skip must not turn the character');
    assert.deepEqual(await tab.evaluate(()=>window.phases.map(e=>[e.phase,e.cause??null])),[['watch',null],['control','skip']]);
    const mark=tab.locator('#input-mark');
    await mark.tap();
    const note=tab.locator('#input-note [name=note]');
    const summary=tab.locator('#selected-input');
    const selected=await summary.innerText();
    assert.match(selected,/No turn through frame/u);
    await note.fill('The bell sounds before I know I can move.');
    await tab.locator('#pause').tap();
    await live.tap();
    await tab.locator('#records').getByText(/F\d+ · Turn F\d+/u).waitFor();
    assert.equal(await summary.innerText(),selected);
    await mark.tap();
    assert.match(await summary.innerText(),/Turn · Frame/u);
    assert.equal(await note.inputValue(),'The bell sounds before I know I can move.');
    await tab.locator('#records button').first().tap();
    assert.ok(await mark.isHidden());
    assert.ok(await tab.locator('#capture-input').isDisabled());
    await tab.setViewportSize({ width:320, height:812 });
    await tab.getByText('Review what goes to the team').tap();
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const draftReview=tab.getByRole('button',{name:'Draft a team debrief'});
    let returned;
    await tab.route(origin+practice,async route=>{
      const response=await route.fetch();
      returned=await response.json();
      await route.abort();
    },{times:1});
    await draftReview.tap();
    await tab.locator('#input-status').filter({hasText:'Retry'}).waitFor({timeout:5000});
    assert.equal(await note.inputValue(),'The bell sounds before I know I can move.');
    assert.equal(get(returned.id).state,'draft');
    await draftReview.tap();
    await tab.waitForURL(origin+base+'/missions/'+returned.id);
    await tab.getByRole('link', {name:'Original Godot input report'}).tap();
    await tab.waitForURL(origin + child + '#control-check');
    assert.deepEqual(get(checkId).controlTrial.result, result);
    assert.equal(await tab.getByRole('link', { name:'Open the latest crew debrief' }).getAttribute('href'), base+'/missions/'+returned.id);
    await tab.getByRole('link', { name: 'Original investigation and sample files' }).tap();
    await tab.waitForURL(origin + location + '#control-check');
    assert.equal(await tab.getByRole('link', { name: 'Open the latest test' }).getAttribute('href'), child + '#control-check');
  }

  const ticket = missions.controlChecks.review(project,checkId);
  const info = { requestId:randomUUID(), scopeId:values.scopeId, key:ticket.key, cause:'bell', handover:'54', turn:'wait',
    through:'310', note:'I could not tell that the controls were live.', film:'The film fades to black', play:'A deliberate fresh press' };
  assert.equal(ticket.scene.placement,'deck');
  assert.match(ticket.scene.revision,/^[a-f0-9]{64}$/u);
  for (const [change, code] of [[{handover:'53'},400], [{cause:'skip'},400], [{through:'52'},400], [{turn:'53'},400],
    [{turn:'311'},400], [{turn:'110'},400], [{key:'wrong'},409], [{scopeId:randomUUID()},409],
    [{through:'1.0'},400], [{role:'editor'},400], [{cue:'50'},400], [{note:' '},400]]) {
    assert.equal((await send(practice, { ...info, ...change })).status, code, JSON.stringify(change));
  }
  const waiting = await send(practice,info);
  assert.equal(waiting.status,303);
  const waitingPath = waiting.headers.get('location');
  const waitId = waitingPath.split('/').at(-1);
  assert.equal((await send(practice,info)).headers.get('location'),waitingPath);
  assert.equal((await send(practice,{...info, note:'Updated answer.'})).status,409);
  assert.equal((await send(practice,{...info, through:'311'})).status,409);
  const waitDetails = get(waitId);
  assert.equal(waitDetails.state, 'draft');
  assert.equal(get(checkId).controlTrial.latestDebrief,waitId);
  assert.equal(waitDetails.canvasQuestion.inputReview,checkId);
  assert.equal(waitDetails.tasks.length,5);
  assert.match(waitDetails.goal,/No turn through frame 310/u);
  assert.match(waitDetails.goal,/film cue was frame 54/u);
  assert.ok((await (await send(waitingPath)).text()).includes('Original Godot input report'));
  assert.equal(await worker.tick(),false);
  await approve(waitId);
  const debrief = await finish(waitId);
  assert.equal(calls.length,13);
  assert.deepEqual(debrief.tasks.slice(1).map(t=>t.specialist),['Editor','Controls Designer','Godot Specialist','Independent Evidence Reviewer']);
  for (const [i,call] of calls.slice(8).entries()) {
    const saved = JSON.parse(debrief.tasks[i].input).specialistWork.creatorHandoff.practice;
    assert.equal(saved.sample.turn,null);
    assert.equal(saved.sample.through,310);
    assert.equal(saved.scene.filmCue,54);
    assert.equal(saved.scene.revision,ticket.scene.revision);
    assert.equal(call.practice.control,'Automatic at the authored cue');
    assert.equal(call.practice.response,'No action even after the film ending');
    assert.doesNotMatch(JSON.stringify(call), /frame 54|frame 310|24 fps/iu);
    assert.equal(call.practice.note,info.note);
    assert.doesNotMatch(JSON.stringify(call), /PRIVATE SOURCE NOTE|Private title|Private plot/u);
    if (i>1) assert.equal(call.delegatedTask.previous.author,debrief.tasks[i-1].specialist);
  }
  assert.match(debrief.tasks.at(-1).answer,/Hold Skip across the cut/u);
  const compare = waitingPath+'/second-bell';
  assert.equal((await send(compare,{})).status,400);
  const view = await (await send(compare)).text();
  assert.match(view,/Editor and Controls Designer/u);
  assert.match(view,/data-shape="corners"/u);
  assert.doesNotMatch(view,/PRIVATE SOURCE NOTE|Private title|Private plot/u);
  const comparison = view.match(/name="comparison" value="([a-f0-9]{64})"/u)[1];
  assert.equal((await send(compare,{comparison:'wrong'})).status,409);
  assert.equal((await send(compare,{comparison,prompt:'short'})).status,400);
  assert.equal((await send(compare,{comparison},true)).status,401);
  const fileResponse = await send(compare,{comparison});
  assert.equal(fileResponse.status,200);
  assert.match(fileResponse.headers.get('content-disposition'),/the-second-bell-cues.html/u);
  const sceneBytes = Buffer.from(await fileResponse.arrayBuffer());
  for (const value of [project, checkId, waitId, info.note, info.film, info.play, ticket.scene.revision, comparison,
      question, debrief.tasks[1].id, 'Private title', 'PRIVATE SOURCE NOTE', '/studio/projects/', 'crew debrief']) {
    assert.equal(sceneBytes.includes(value),false,value);
  }
  const copyName = join(root,'comparison.html');
  await writeFile(copyName,sceneBytes);
  if (browser) {
    const tab = await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    const [name,value] = cookie.split('=');
    await tab.context().addCookies([{name,value,url:origin}]);
    const faults=[], external=[];
    tab.setDefaultTimeout(7500);
    tab.on('pageerror',error=>faults.push(error.message));
    tab.on('request',request=>{if(/^https?:/u.test(request.url())) external.push(request.url());});
    await tab.goto(origin+waitingPath);
    await tab.getByRole('link',{name:'Try the crew’s picture and button'}).tap();
    await tab.waitForURL(origin+compare);
    for(const offline of [false,true]){
      if(offline){
        external.length=0;
        await tab.context().setOffline(true);
        await tab.goto(pathToFileURL(copyName).href);
      }
      const control=tab.locator('#takeover');
      const cue=tab.locator('#crew-cue');
      assert.equal(await tab.locator('.look-notes').count(),offline?0:1);
      assert.equal(await tab.locator('.studio form').count(),offline?0:1);
      assert.equal(await tab.locator('#input-note').count(),0);
      assert.ok(await cue.isHidden());
      await control.tap();
      await tab.keyboard.press('Space');
      await tab.getByText('Turn when ready',{exact:true}).waitFor();
      const option = id => tab.locator('[data-view="'+id+'"]');
      for (const [id,picture,button] of [['both',true,true],['original',false,false],['prompt',false,true],['picture',true,false]]) {
        await option(id).tap();
        assert.equal(await cue.evaluate(el=>!el.hidden),picture);
        assert.equal(await control.innerText(),button?'Turn when ready':'Turn now');
        assert.equal(await option(id).getAttribute('aria-pressed'),'true');
        assert.equal(await tab.locator('#records button').count(),0);
      }
      for (const [width,height] of [[320,698],[844,390],[1280,800],[375,812]]) {
        await tab.setViewportSize({width,height});
        assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await control.tap();
      assert.equal(await tab.locator('#records button').count(),1);
      assert.ok(await cue.isHidden());
      if (offline) assert.deepEqual(external,[]);
      else {
        const decision = tab.getByRole('link',{name:'Review the Editor’s cue'});
        assert.equal(await decision.getAttribute('href'),base+'/decisions?reply='+debrief.tasks[1].id);
        await decision.tap();
        await tab.waitForURL(origin+base+'/decisions?reply='+debrief.tasks[1].id);
        await tab.locator('input[name=digest]').waitFor({state:'attached'});
        assert.match(await tab.locator('body').innerText(),/viewfinder corners/u);
        assert.deepEqual(store.projectDecisions.context(project),[]);
      }
    }
    assert.deepEqual(faults,[]);
    await tab.close();
  }
  const edited = new DatabaseSync(file);
  try {
    const row = edited.prepare('SELECT id,result FROM local_job WHERE task_id=?').get(debrief.tasks[1].id);
    edited.prepare("UPDATE local_job SET result=json_set(result,'$.inputDecision.pick','border') WHERE id=?").run(row.id);
    assert.equal((await send(compare)).status,409);
    assert.equal((await send(compare,{comparison})).status,409);
    edited.prepare('UPDATE local_job SET result=? WHERE id=?').run(row.result,row.id);
  } finally { edited.close(); }
  assert.deepEqual(get(checkId).controlTrial.result,result);
  const zero = await send(practice,{ ...info, requestId:randomUUID(), cause:'skip', handover:'0', turn:'0', through:'0' });
  assert.equal(zero.status,303);
  const zeroId=zero.headers.get('location').split('/').at(-1);
  const immediate=JSON.parse(get(zeroId).tasks[0].input).specialistWork.creatorHandoff.practice;
  assert.deepEqual(immediate.sample, { cause:'skip', handover:0, turn:0, through:0 });
  assert.match(get(zeroId).goal,/separate press/u);
  const altered = new DatabaseSync(file);
  try {
    altered.prepare("UPDATE mission_task SET input=json_set(input,'$.specialistWork.creatorHandoff.practice.sample.through',4) WHERE id=?")
      .run(get(zeroId).tasks[2].id);
    assert.equal((await send(zero.headers.get('location')+'/authorize',{mode:'mission', reviewed:get(zeroId).reviewKey})).status,409);
    assert.equal(get(zeroId).state, 'draft');
  } finally { altered.close(); }
  const rapid = { ...values, scopeId: scope('yolo'), requestId: randomUUID() };
  const auto = await send(start, rapid);
  assert.equal(auto.status, 303);
  const autoId = auto.headers.get('location').split('/').at(-1);
  assert.equal(get(autoId).state, 'ready');
  assert.equal((await send(start, rapid)).headers.get('location'), auto.headers.get('location'));
  assert.equal((await send(start, { ...rapid, requestId: values.requestId })).status, 409);
  const direct = { ...info, requestId:randomUUID(), scopeId:rapid.scopeId };
  const queued = await send(practice,direct);
  assert.equal(queued.status,303);
  const queuedId = queued.headers.get('location').split('/').at(-1);
  assert.equal(get(queuedId).state, 'ready');
  assert.equal((await send(practice,direct)).headers.get('location'),queued.headers.get('location'));
  const db = new DatabaseSync(file);
  try {
    db.prepare('UPDATE mission_run SET answer=? WHERE task_id=?').run('Edited answer',source.tasks[1].id);
  } finally { db.close(); }
  assert.throws(offer);
  assert.ok(get(checkId).controlTrial.unavailable);
  assert.equal((await send(download, { key })).status, 409);
  assert.equal((await send(start, { ...rapid, requestId: randomUUID() })).status, 409);
  assert.ok(await worker.tick());
  await runner.stop();
  assert.ok(await worker.tick());
  await runner.stop();
  assert.match(get(autoId).tasks[0].last_error ?? '', /Godot study/u);
  assert.match(get(queuedId).tasks[0].last_error ?? '',/original input report/u);
  assert.equal(calls.length, 13);
});
