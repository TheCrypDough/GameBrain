import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { checkPlayerStep } from '../src/agent-playtest.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createModelTrial, modelTrialSpecialist } from '../src/model-trial.mjs';
import { matchesSceneTeam, sceneRoles } from '../src/scene-team.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createGameplayIntake } from '../src/gameplay-footage.mjs';
import { createPlaytestFootage } from '../src/playtest-footage.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { preferredPrototypeTest, prototypeRepairInput, readPrototypePatch, repairablePrototype } from '../src/prototype-repair.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { readStory, storyGame, storySounds } from '../src/story-game.mjs';
import { firstStory } from '../src/idea-rehearsal.mjs';
import { matchesChoices, withSetback } from '../src/kept-decisions.mjs';
import { repeatedMoves } from '../src/story-review.mjs';
import { courierGame, courierVersion, validateCourier } from '../src/sky-courier.mjs';
import { changeThreeGame, threeDirection, threeGame, threeSource, threeVersion } from '../src/three-game.mjs';
import { threeStarters } from '../src/three-starters.mjs';
import { storyChecks } from '../src/story-playtest.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const executable = process.env.GAMEBRAIN_TEST_CHROMIUM || undefined;
const realModel = process.env.GAMEBRAIN_TEST_IDEA_MODEL;
const game = `<!doctype html><html><body><style>button{min-width:80px;min-height:48px}</style>
<button id="action">Row</button><button id="reset">Restart</button><output id="moves">0</output>
<script>const count = document.querySelector('#moves');
document.querySelector('#action').onclick = () => count.textContent = Number(count.textContent) + 1;
document.querySelector('#reset').onclick = () => count.textContent = 0;</script></body></html>`;

async function studio(t, { offline, model, retryPlan = false, html = game, story, patches = [], repairModel, duringRepair, record, pick, clues, scenes, writing } = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-idea-')));
  const store = openStudio(':memory:');
  const builds = join(root, 'builds');
  const webBuilds = createWebBuilds({ storageDirectory: builds });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'review-media') });
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const footage = record && createPlaytestFootage({ scratchRoot: join(root, 'scratch'), reviewMedia,
    ...(record === 'missing' && { executable: join(root, 'no-ffmpeg') }) });
  const requests = [];
  let digest = 'f'.repeat(64);
  const installed = model && createOllamaBackend({ model });
  const backend = { ...installed, provider: 'ollama', model: model || 'studio:7b',
    installedDigest: installed?.installedDigest ?? (async () => digest),
    async complete(request) {
      requests.push(request);
      if (request.writingReview && writing) {
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(await writing(request)) } };
      }
      if (request.clueRead && typeof clues === 'function') {
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(await clues(request)) } };
      }
      if (retryPlan && requests.length === 2) {
        assert.ok(!request.prototype);
        return {complete:false,truncated:true,message:{role:'assistant',content:'A clipped suggestion'}};
      }
      if (installed) return installed.complete(request);
      if (scenes && request.prototype) {
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(await scenes(request, this.model)) } };
      }
      if (request.format?.properties?.choice) {
        const state = JSON.parse(request.messages.at(-1).content);
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(await pick(state)) } };
      }
      const repair = request.format?.properties?.before || request.format?.properties?.layout ||
        (request.prototype && request.format?.required?.length === 1 && !request.format.properties.html);
      if (repair) await duringRepair?.();
      const content = repair ? JSON.stringify(patches.shift())
        : request.prototype ? JSON.stringify(story ?? { html }) : 'Specialist handoff ' + requests.length;
      return { complete: true, message: { role: 'assistant', content } };
    } };
  let clock = Date.now();
  const localText = offline ? undefined : createLocalTextRunner({ jobs: store.ollamaJobs, backend, webBuilds: clues && webBuilds, clock: () => clock });
  const backends = new Map([['studio', backend]]);
  if (scenes) backends.set('writer', { ...backend, model: 'writer:3b', installedDigest: async () => scenes.digest ?? 'b'.repeat(64) });
  if (repairModel) backends.set('developer', createOllamaBackend({ model: repairModel }));
  const modelTrial = offline ? undefined : createModelTrial({ jobs: store.modelTrialJobs, webBuilds, backends, clock: () => clock });
  const browserQa = executable && createBrowserQaRunner({ jobs: store.browserQaJobs, workbenchFiles, executable, webBuilds, footage, backends,
    getRevision: (projectId, revisionId) => store.revisionWebBuild(projectId, revisionId) });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, modelTrial, localText, browserQa });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const accessKey = 'only-for-local-idea-testing';
  const server = createStudioServer({ store, runner, accessKey, webBuilds, workbenchFiles, reviewMedia, libraryFiles,
    gameplay: record && createGameplayIntake({ scratchRoot: join(root, 'scratch'), libraryFiles }),
    prototypeWorkspace: join(root, 'prototype-work') }).listen(0, '127.0.0.1');
  t.after(async () => {
    await runner.stop();
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { redirect: 'manual', headers: { Cookie: cookie, Origin: origin },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const reply = await send(path, fields);
    assert.equal(reply.status, 303, await reply.text());
    return reply.headers.get('location');
  };
  const page = async path => {
    const reply = await send(path);
    const body = await reply.text();
    assert.equal(reply.status, 200, body.slice(-500));
    return body;
  };
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const form = await page('/studio/idea?starter=tide');
  assert.match(form,/formaction="\/studio\/idea\?example=tide">Save and play Moon Ferry/);
  const fields = { requestId: form.match(/name="requestId" value="([^"]+)"/u)[1], title: 'Moon ferry',
    brief: form.match(/name="brief"[^>]*>([^<]+)</u)[1], description: 'Light the harbor.', creator: 'Night crew',
    scopeId: '', style: model ? 'story' : 'custom', model: 'studio', crew: 'solo', action: 'mission' };
  async function run(count) {
    for (let i = 0; i < count * 2; i++) {
      assert.equal(await worker.tick(), true, 'Worker step ' + i);
      await runner.stop();
      clock += 4000;
    }
  }
  return { root, store, origin, cookie, post, page, send, form, fields, worker, run, builds, requests, change: () => { digest = 'a'.repeat(64); },
    advance: ms => { clock += ms; } };
}

const customThree = { title: 'Aurora 🌙', goal: 'Slide left and light the moon.', palette: 'space',
  left: 'West', action: 'Light', right: 'East',
  setup: "const moon = g.ball(0,2,0,.6,0xffaa88); g.say('Turn left');",
  onLeft: 'moon.position.x = -2;', onRight: 'moon.position.x = 2;',
  onAction: "g.score(1); if (moon.position.x < 0) g.win('Lit!'); else g.lose('Miss');",
  update: 'moon.position.y = 2 + .1 * Math.sin(t);', tap: 'moon.position.x = x;' };
const twoPoints = { before: 'g.score(1)', after: 'g.score(2)', summary: 'Award two points.', check: 'Check the score.' };

test('Custom Three.js validates the scene without running it and keeps the player out of patches', async () => {
  for (const patch of [{ palette: 'constructor' }, { right: 'west' }, { setup: 'let x=;' }, { onLeft: '' },
    { setup: 'window.location = "</ScRiPt>"' }, { setup: 'import("x")' }, { update: '/*<!--*/' }, { setup: 'let w; let w;' },
    { setup: 'let s="' + 'x'.repeat(24576) + '";' }, { setup: '} function other(){' }]) {
    await assert.rejects(threeGame({ ...customThree, ...patch }));
  }
  const html = await threeGame({ ...customThree, goal: '</script>', setup: "throw Error('never run on Studio');" });
  const source = await threeSource(html);
  assert.match(source, /Aurora 🌙/u);
  assert.doesNotMatch(source, /<\/script>|WebGLRenderer/u);
  assert.ok(html.includes('WebGLRenderer') && html.includes('MIT License'));
  await assert.rejects(threeSource(html.replace('WebGLRenderer', 'Different')), /approved/u);
  const file = { path: 'index.html', bytes: Buffer.byteLength(html), sha256: createHash('sha256').update(html).digest('hex') };
  const change = patch => JSON.stringify({ ...twoPoints, ...patch });
  await assert.rejects(changeThreeGame(file, source, change({ before: 'WebGLRenderer' })), /exactly once/u);
  await assert.rejects(changeThreeGame(file, source, change({ after: '</script>' })), /boundaries/u);
  const edited = await changeThreeGame(file, source, change());
  assert.ok(edited.html === html.replace(twoPoints.before, twoPoints.after));
  await assert.rejects(changeThreeGame(file, source, change(), [edited.change.resultHash]), /previously tried/u);
});

test('Custom Three.js gives the developer only the requested working example', () => {
  for (const { game, brief } of Object.values(threeStarters)) {
    const prompt = threeDirection(brief);
    assert.ok(prompt.includes(JSON.stringify(game)));
    assert.ok(!prompt.includes('Midnight Switch'));
    for (const other of Object.values(threeStarters)) if (game !== other.game) assert.ok(!prompt.includes(other.game.title));
  }
  assert.match(threeDirection('Make an observatory.'), /Midnight Switch/u);
});

test('Custom Three.js offline player tracks held input, blur, taps in 3D space and restart',
  { skip: !executable }, async t => {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable });
    t.after(() => browser.close());
    const p = await browser.newPage({ offline: true, hasTouch: true, viewport: { width: 800, height: 600 } });
    p.setDefaultTimeout(5000);
    const html = await threeGame({ ...customThree, update: "g.say(g.held.left ? 'Held' : 'Released');",
      tap: "moon.position.x=x; if(x<0 && y>0) g.score(4);" });
    await p.setContent(html);
    const wait = text => p.waitForFunction(text => document.getElementById('status').textContent === text, text);
    await wait('Released');
    await p.keyboard.down('a');
    await wait('Held');
    await p.keyboard.up('a');
    await wait('Released');
    await p.hover('#left');
    await p.mouse.down();
    await wait('Held');
    await p.evaluate(() => window.dispatchEvent(new Event('blur')));
    await wait('Released');
    await p.mouse.up();
    await p.keyboard.press('r');
    await p.touchscreen.tap(270,240);
    assert.equal(await p.textContent('#score'), '4');
    assert.equal(await p.textContent('#moves'), '1');
    await p.keyboard.press('Space');
    assert.equal(await p.textContent('#result'), 'Won');
    await p.tap('#reset');
    assert.equal(await p.textContent('#score'), '0');
    assert.equal(await p.textContent('#moves'), '0');
  });

test('Custom Three.js Studio examples work without a model, require sign-in and follow the posted routes',
  { skip: !executable }, async t => {
    const { origin, cookie, send, page, requests } = await studio(t, { offline: true });
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable });
    t.after(() => browser.close());
    const p = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
    const [name,value] = cookie.split('=');
    await p.context().addCookies([{ name, value, url: origin }]);
    p.setDefaultTimeout(6000);
    for (const [id, { game, route }] of Object.entries(threeStarters)) {
      const path = '/studio/idea/example/' + id;
      assert.ok((await page('/studio/idea?starter=' + id)).includes('href="' + path + '"'));
      assert.equal((await fetch(origin + path, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
      assert.equal((await send(path, {})).status, 405);
      const response = await p.goto(origin + path);
      assert.match(response.headers()['content-security-policy'], /sandbox allow-scripts;/u);
      assert.equal(await p.title(), game.title);
      for (const key of id === 'rain' ? ['a', 'a'] : ['Space']) await p.keyboard.press(key);
      assert.equal(await p.textContent('#result'), 'Lost');
      await p.keyboard.press('r');
      assert.equal(await p.textContent('#result'), 'Ready');
      for (const item of route.split('\n')) {
        if (item.startsWith('tap ')) await p.tap(item.slice(4));
        else assert.equal(await p.textContent('#scene'), item.split(' | ')[1]);
      }
      assert.equal(await p.textContent('#score'), '2');
      assert.equal(await p.textContent('#result'), 'Won');
    }
    assert.deepEqual(requests, []);
  });

test('Custom Three.js team creates a game, loses, restarts and wins, then revises the same scene from Canvas',
  { skip: !executable }, async t => {
    const { store, fields, run, post, page, send, worker, requests, builds } = await studio(t, {
      story: customThree, patches: [twoPoints] });
    for (const starter of ['rain','wind']) assert.match(await page('/studio/idea?starter=' + starter), /value="three" selected/u);
    const checks = 'tap #action\nexpect text #result | Lost\ntap #reset\ntap #left\ntap #action\nexpect text #result | Won';
    const path = await post('/studio/idea', { ...fields, title: customThree.title, brief: customThree.goal,
      crew: 'team', style: 'three', phone: 'yes', threeChecks: checks, checks: 'tap #unused' });
    const [, , , project, , id] = path.split('/');
    const details = () => store.missions.details(project, id);
    assert.equal(await worker.tick(), false);
    assert.deepEqual(details().tasks.map(task => task.action), ['plan', 'plan', 'build', 'test']);
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    await run(4);
    assert.ok(details().complete, JSON.stringify(details().tasks.map(task => task.answer)));
    assert.match(requests[2].messages[1].content, /Specialist handoff 1[\s\S]+Specialist handoff 2[\s\S]+Slide left/u);
    const revisionId = details().prototype.revisionId;
    const { build } = store.revisionWebBuild(project, revisionId);
    assert.equal(build.modelTrial.threeVersion, threeVersion);
    assert.ok(repairablePrototype(build));
    const read = build => readFile(join(builds, build.id, 'index.html'), 'utf8');
    const original = await read(build);
    assert.ok(original === await threeGame(customThree));
    const [report] = store.browserQaJobs.list(project, revisionId);
    assert.equal(report.outcome, 'passed', JSON.stringify([report.errors, report.firstFailed, report.layoutProblem]));
    assert.equal(report.passed, 14);
    const base = '/studio/projects/' + project;
    const qa = await page(base + '/workbench/browser-qa');
    assert.match(qa, /value="#result"/u);
    assert.match(qa, /value="Won"/u);
    const note = randomUUID();
    await post(base + '/canvas', { id: note, brief: 'Make each light worth two points.', revisionId, source: 'web' });
    const revise = base + '/prototype/' + note;
    assert.match(await page(revise), /name="style" value="three"/u);
    const request = { requestId: randomUUID(), style: 'three', model: 'studio', crew: 'solo', action: 'mission',
      scopeId: store.missions.scope(project).id, sourceId: revisionId, sourceSha256: build.files[0].sha256, target: 'code',
      phone: 'yes', threeChecks: 'tap #left\ntap #action\nexpect text #score | 2' };
    assert.equal((await send(revise, { ...request, style: 'custom' })).status, 409);
    const edit = await post(revise, request);
    const revised = () => store.missions.details(project, edit.split('/').at(-1));
    await post(edit + '/authorize', { mode: 'mission', reviewed: revised().reviewKey });
    await run(2);
    assert.equal(revised().tasks.at(-1).browser_qa_outcome, 'passed', JSON.stringify(revised().tasks.map(t => t.answer)));
    const copy = store.revisionWebBuild(project, revised().prototype.revisionId).build;
    assert.ok(await read(copy) === original.replace(twoPoints.before, twoPoints.after));
    assert.ok(await read(build) === original);
    assert.match(await page(edit), /Inspect game logic on line/u);
    assert.doesNotMatch(requests.at(-1).messages[1].content, /WebGLRenderer/u);
  });

test('Custom Three.js animated sets survive a blind playtest, team edit and independent replay',
  { skip: !executable }, async t => {
    const story = { ...customThree, title: 'Rain over the pass', left: 'Rain', action: 'Rise', right: 'Bloom',
      goal: 'Rain then rise.', setup: "g.island.water=0; g.say('Rain');", update: '', tap: '',
      onLeft: "g.island.water=1; g.island.leaves=1; g.say('Rise');", onRight: "g.island.flowers=true;",
      onAction: "g.flight.height=1; if(g.island.water) g.win('Clear'); else g.lose('Dry');" };
    const { store, fields, run, post, requests } = await studio(t, { story, patches: [
      { before: 'Rain then rise.', after: 'Rain once, then rise.', summary: 'Clarify the order.', check: 'Play again.' }
    ], pick: state => ({ choice: state.choices.find(c => c.text === (state.previous.length ? 'Rise' : 'Rain')).number }) });
    const path = await post('/studio/idea', { ...fields, style: 'three', crew: 'team', action: 'yolo', phone: 'yes',
      threeChecks: 'tap #left\nexpect text #scene | Rain · 1 leaf\ntap #right\nexpect text #scene | Rain · In bloom\n' +
        'tap #action\nexpect text #scene | Rain · In bloom / Center · Level 1 · Beacon West' });
    const project = path.split('/')[3];
    const details = path => store.missions.details(project, path.split('/').at(-1));
    await run(4);
    const revisionId = details(path).prototype.revisionId;
    assert.equal(details(path).tasks.at(-1).browser_qa_outcome, 'passed', details(path).tasks.at(-1).answer);
    const { build } = store.revisionWebBuild(project, revisionId);
    const qa = '/studio/projects/' + project + '/workbench/browser-qa';
    const ref = { scopeId: store.missions.scope(project).id, manifestSha256: webBuildFingerprint(build), model: 'studio' };
    const play = await post(qa, { ...ref, intent: 'player', revisionId, requestId: randomUUID(), profile: 'phone',
      control: 'buttons', limit: '3', objective: 'Follow the visible goal.', goalId: '#result', goalText: 'Won' });
    await run(1);
    const first = details(play).tasks[0];
    assert.equal(first.browser_qa_outcome, 'passed', first.answer);
    const edit = await post(qa + '/' + first.delivery_id + '/improve', { ...ref, requestId: randomUUID(),
      action: 'edit', target: 'code', direction: 'Tell the player exactly how often to rain.' });
    await run(5);
    const after = details(edit);
    assert.deepEqual(after.tasks.slice(-2).map(t => t.browser_qa_outcome), ['passed', 'passed']);
    assert.equal(store.revisionWebBuild(project, after.prototype.revisionId).build.modelTrial.threeVersion, threeVersion);
    const freshPlayer = JSON.parse(requests.at(-2).messages[1].content);
    assert.deepEqual(freshPlayer.previous, []);
    assert.match(freshPlayer.screen.join(' '), /Rain once, then rise/u);
  });

test('Custom Three.js automatic repair repeats the failed gameplay sequence on a new private build',
  { skip: !executable }, async t => {
    const { store, fields, run, post, requests } = await studio(t, { story: customThree, patches: [twoPoints] });
    const path = await post('/studio/idea', { ...fields, style: 'three', action: 'yolo', phone: 'yes',
      repairAttempts: '1', threeChecks: 'tap #left\ntap #action\nexpect text #score | 2' });
    const [, , , project, , id] = path.split('/');
    await run(4);
    const mission = store.missions.details(project, id);
    const [bad, good] = mission.tasks.filter(t => t.action === 'test').map(t => store.browserQaJobs.get(project, t.delivery_id));
    assert.equal(bad.outcome, 'failed');
    assert.equal(bad.observedText, '1');
    assert.equal(good.outcome, 'passed');
    assert.deepEqual(good.steps, bad.steps);
    assert.notEqual(good.revisionId, bad.revisionId);
    const copy = store.revisionWebBuild(project, good.revisionId).build;
    assert.equal(copy.modelTrial.repair.revisionId, bad.revisionId);
    assert.equal(copy.modelTrial.threeVersion, threeVersion);
    assert.equal(requests.length, 2);
    assert.match(requests[1].messages[1].content, /g.score\(1\)/u);
    assert.doesNotMatch(requests[1].messages[1].content, /WebGLRenderer/u);
  });

const courier = { title: 'Ember Post', delivery: 'Fly a miniature sun to the greenhouse.',
  world: 'city', sky: 'polar', gates: ['left', 'center', 'right', 'left', 'right', 'center'],
  ending: 'A single crocus opens beneath the glass.' };

test('Sky courier constrains the route and keeps the model out of the game script', async () => {
  for (const patch of [{ world: 'toString' }, { sky: 'midnight' }, { ending: '' }, { title: 4 },
    { gates: Array(6).fill('left') }, { gates: courier.gates.slice(1) }, { gates: [...courier.gates.slice(1), 'up'] }]) {
    assert.throws(() => validateCourier({ ...courier, ...patch }));
  }
  const title = '</script><script>throw 42</script>';
  const game = await courierGame({ ...courier, title, code: 'runUntrusted()' });
  assert.doesNotMatch(game, /<script>throw 42|runUntrusted\(\)/u);
  assert.equal(JSON.parse(game.match(/id="route">(.+)<\/script>/u)[1]).title, title);
  assert.match(game, /Three\.js[\s\S]+MIT License/u);
});

test('Sky courier team builds a private 3D game, checks missed gates and completes the recorded route',
  { skip: !executable }, async t => {
    const { store, fields, run, post, page, send, worker, builds, requests } = await studio(t, { story: { ...courier, world: 'glacier', sky: 'sunrise' },
      pick(state) {
        const lane = state.screen.join(' ').match(/Gold ring (left|center|right)/iu)?.[1];
        assert.ok(lane, JSON.stringify(state.screen));
        return { choice: state.choices.find(item => item.text.toLowerCase().endsWith(lane)).number };
      }
    });
    const form = await page('/studio/idea?starter=sky');
    assert.match(form, /value="courier" selected/u);
    assert.match(form, /value="city" selected/u);
    assert.match(form, /value="polar" selected/u);
    const options = { ...fields, title: courier.title, brief: form.match(/name="brief"[^>]*>([^<]+)</u)[1],
      courierWorld: 'city', courierSky: 'polar', crew: 'team', style: 'courier', phone: 'yes', repairAttempts: '2', checks: 'tap #fake' };
    assert.equal((await send('/studio/idea', { ...options, courierWorld: 'forest' })).status, 400);
    const mission = await post('/studio/idea', options);
    assert.equal(await post('/studio/idea', options), mission);
    assert.equal((await send('/studio/idea', { ...options, courierSky: 'sunset' })).status, 409);
    const [, , , project, , id] = mission.split('/');
    const details = () => store.missions.details(project, id);
    assert.equal(await worker.tick(), false);
    assert.deepEqual(details().tasks.map(task => task.action), ['plan', 'plan', 'build', 'test', 'test']);
    assert.match(await page(mission), /Missed gates and restart/u);
    assert.match(await page(mission), /Use the City landscape. Set the sky to Polar night/u);
    await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    await run(5);
    const result = details();
    assert.ok(result.complete, JSON.stringify(result.tasks.map(item => [item.answer, item.last_error])));
    assert.equal(requests.length, 3);
    assert.match(requests[2].messages[1].content, /Specialist handoff 1[\s\S]+Specialist handoff 2[\s\S]+Ember Post/u);
    const revision = result.prototype.revisionId;
    const { build } = store.revisionWebBuild(project, revision);
    assert.equal(build.modelTrial.courierVersion, courierVersion);
    assert.deepEqual(build.modelTrial.courier, courier);
    assert.equal(repairablePrototype(build), false);
    const html = await readFile(join(builds, build.id, 'index.html'), 'utf8');
    assert.ok(html === await courierGame(courier));
    const reports = store.browserQaJobs.list(project, revision);
    assert.deepEqual(reports.map(r => [r.courierRun, r.outcome, r.passed]), [['delivery', 'passed', 15], ['restart', 'passed', 14]]);
    assert.deepEqual(reports[0].steps.filter(s => s.operation === 'tap').map(s => s.selector), courier.gates.map(lane => '#' + lane));
    const qa = '/studio/projects/' + project + '/workbench/browser-qa';
    const formHtml = await page(qa);
    assert.match(formHtml, /value="DELIVERED"/u);
    const play = await post(qa, { intent: 'player', revisionId: revision, requestId: randomUUID(), profile: 'phone',
      model: 'studio', manifestSha256: webBuildFingerprint(build), scopeId: store.missions.scope(project).id,
      control: 'buttons', limit: '7', objective: 'Fly six gates.', goalId: '#status', goalText: 'DELIVERED' });
    const player = () => store.missions.details(project, play.split('/').at(-1));
    await post(play + '/authorize', { mode: 'mission', reviewed: player().reviewKey });
    await run(1);
    const task = player().tasks[0];
    assert.equal(task.browser_qa_outcome, 'passed', JSON.stringify([task.answer, task.last_error, task.player_trace]).slice(0, 640));
    assert.equal(JSON.parse(task.player_trace).moves.length, 6);
    assert.match(await page(qa + '/' + task.delivery_id + '/improve'), /value="gates" selected/u);
    assert.equal(store.projects().find(item => item.id === project).release_id, null);
  });

test('Sky courier checks the exact source and limits the Canvas edit to the chosen flight setting', async t => {
  const gates = ['center','center','right','center','left','right'];
  const { store, fields, run, post, page, send, builds } = await studio(t, {
    story: courier, patches: [{ gates, sky: 'sunrise' }, { gates: courier.gates }, { gates }, { title: 'Firelight' }, { sky: 'sunset' }]
  });
  const original = await post('/studio/idea', { ...fields, style: 'courier', action: 'yolo' });
  await run(1);
  const project = original.split('/')[3];
  const base = '/studio/projects/' + project;
  const revisionId = store.latestRevision(project).id;
  const { build } = store.revisionWebBuild(project, revisionId);
  const note = randomUUID();
  await post(base + '/canvas', { id: note, brief: 'Start in the center.', revisionId, source: 'web' });
  const path = base + '/prototype/' + note;
  assert.match(await page(path), /Gate sequence/u);
  const request = { style: 'courier', model: 'studio', crew: 'solo', action: 'yolo', scopeId: store.missions.scope(project).id,
    sourceId: revisionId, sourceSha256: build.files[0].sha256, target: 'gates' };
  for (const change of [{ style: 'custom' }, { sourceSha256: 'b'.repeat(64) }, { target: 'code' }]) {
    assert.ok([400,409].includes((await send(path, { ...request, ...change, requestId: randomUUID() })).status));
  }
  for (const expected of [/only the selected/u, /unchanged/u, null]) {
    const mission = await post(path, { ...request, requestId: randomUUID() });
    await run(1);
    const result = store.missions.details(project, mission.split('/').at(-1));
    if (expected) {
      assert.match(result.tasks[0].answer, expected);
      assert.equal(store.latestRevision(project).id, revisionId);
    } else {
      assert.ok(result.complete, result.tasks[0].answer);
      const { build: next } = store.revisionWebBuild(project, result.prototype.revisionId);
      assert.deepEqual(next.modelTrial.courier, { ...courier, gates });
      assert.equal(next.modelTrial.edit.sourceSha256, build.files[0].sha256);
    }
  }
  const rename = await post(path, { ...request, target: 'title', requestId: randomUUID() });
  await run(1);
  const result = store.missions.details(project, rename.split('/').at(-1));
  const renamed = store.revisionWebBuild(project, result.prototype.revisionId).build;
  const source = await readFile(join(builds, build.id, 'index.html'), 'utf8');
  assert.ok(source === await courierGame(courier));
  assert.ok(await readFile(join(builds, renamed.id, 'index.html'), 'utf8') === source.replace('Ember Post', 'Firelight'));
  const nextNote = randomUUID();
  await post(base + '/canvas', { id: nextNote, brief: 'Switch to sunset.', revisionId: result.prototype.revisionId, source: 'web' });
  const followUp = await post(base + '/prototype/' + nextNote, { ...request, target: 'sky', requestId: randomUUID(),
    sourceId: result.prototype.revisionId, sourceSha256: renamed.files[0].sha256 });
  await run(1);
  const sunset = store.missions.details(project, followUp.split('/').at(-1));
  const second = store.revisionWebBuild(project, sunset.prototype.revisionId).build;
  assert.ok(await readFile(join(builds, second.id, 'index.html'), 'utf8') ===
    source.replace('Ember Post', 'Firelight').replace('"sky":"polar"', '"sky":"sunset"'));
});

test('Save a private idea without a model or any permissions', async t => {
  const { store, post, send, page, form, fields } = await studio(t, { offline: true });
  assert.match(await page('/studio'), /Start a game/u);
  assert.match(form, /GAMEBRAIN_OMARCHY_MODEL/u);
  assert.doesNotMatch(form, /Review mission/u);
  assert.equal((await send('/studio/idea', fields)).status, 409);
  fields.action = 'save';
  fields.brief = '<script>private</script>';
  const canvas = await post('/studio/idea', fields);
  assert.equal(await post('/studio/idea', fields), canvas);
  assert.equal((await send('/studio/idea', { ...fields, brief: 'changed' })).status, 409);
  const [project] = store.projects();
  assert.equal(store.projects().length, 1);
  assert.equal(project.release_id, null);
  assert.equal(store.missions.scope(project.id), undefined);
  assert.equal(store.missions.list(project.id).length, 0);
  assert.match(await page(canvas), /&lt;script&gt;private/u);
  assert.match(await page(canvas), /Build prototype/u);
  const guide = '/studio/projects/' + project.id + '/conversation/question/brief/' + fields.requestId + '?guide=game';
  assert.ok((await page(canvas)).includes(guide));
  const plan = await page(guide);
  assert.match(plan, /What will the player try first\?/u);
  assert.match(plan, /Start the local text model/u);
  assert.match(plan, /Build a prototype/u);
  assert.doesNotMatch(plan, /<script>private|name="role-|Draft Canvas question/u);
  assert.equal(store.missions.list(project.id).length, 0);
  assert.doesNotMatch(await page('/'), /Night crew|Moon ferry|private&lt;/u);
});

test('one idea can become a film without a local model, project permissions or a second brief', async t => {
  const { store, post, page, send } = await studio(t, { offline: true });
  const requestId = randomUUID();
  const room = await post('/studio/idea/explore', { requestId, brief: 'The lantern dims. The sea answers.' });
  const project = room.split('/')[3];
  assert.match(await page(room), /needs a local text model/u);
  assert.doesNotMatch(await page(room), /value="team"|Recommendation/u);
  assert.equal((await send(room, { intent: 'team', requestId: store.studioIdea(project).intro_id,
    scopeId: '', mode: 'yolo' })).status, 409);
  assert.equal(await post(room, { intent: 'choose', briefId: requestId, direction: 'film', title: 'Answer',
    creator: 'Sea glass', description: 'A short film.' }), room);
  assert.equal(store.project(project).media, 'film');
  assert.equal(store.missions.scope(project), undefined);
  assert.equal(store.missions.list(project).length, 0);
  const boards = '/studio/projects/' + project + '/content/storyboards?brief=' + requestId;
  assert.ok((await page(room)).includes(boards));
  assert.match(await page(boards), /The lantern dims. The sea answers./u);
  const second = room + '?view=interactive';
  const pair = { intent: 'pair', direction: 'interactive', briefId: requestId };
  assert.equal((await send(second)).status, 404);
  assert.equal((await send(room, { ...pair, direction: 'game' })).status, 409);
  assert.equal((await send(room, { ...pair, briefId: randomUUID() })).status, 409);
  assert.equal(await post(room, pair), second);
  const planId = store.studioIdea(project, 'interactive').plan_id;
  assert.equal(await post(room, pair), second);
  assert.equal(store.studioIdea(project, 'interactive').plan_id, planId);
  assert.notEqual(store.studioIdea(project).plan_id, planId);
  assert.match(await page(second), /Create a choice/u);
  const editor = '/studio/projects/' + project + '/content/playable-film';
  assert.ok((await page(editor)).includes(second));
  const stage = await post(editor + '/opening', { requestId: randomUUID(), briefId: requestId,
    opening: 'A light', action1: 'Answer', action2: 'Listen', outcome1: 'Dawn', outcome2: 'Night', waitChoice: '2', mode: 'during' });
  assert.ok((await page(stage)).includes(second));
  assert.ok((await page(second)).includes(stage));
  assert.ok(!(await page(room)).includes(stage));
  assert.equal(store.missions.scope(project), undefined);
  assert.equal(store.missions.list(project).length, 0);
});

test('one idea retains its private revision on upgrade and adds a standalone cut only on request', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-paired-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'studio.sqlite');
  const briefId = randomUUID();
  const store = openStudio(file);
  let project, before, revision;
  try {
    project = store.exploreIdea({ requestId: briefId, brief: 'The lift stops between floors.' });
    store.chooseIdea(project, { briefId, direction: 'interactive', title: 'The lift', creator: 'Us', description: 'Short.' });
    store.addRevision(project, { label: 'First', destination: 'watch', url: 'https://example.com/first', notes: 'Private.' });
    before = store.studioIdea(project);
    revision = store.latestRevision(project);
  } finally { store.close(); }
  const old = new DatabaseSync(file);
  try { old.exec('DROP TABLE paired_idea; PRAGMA user_version = 98;'); } finally { old.close(); }
  const saved = openStudio(file);
  try {
    assert.deepEqual(saved.studioIdea(project), before);
    assert.equal(saved.studioIdea(project, 'film'), undefined);
    saved.pairIdea(project, { briefId, direction: 'film' });
    assert.equal(saved.studioIdea(project, 'film').brief_id, briefId);
    assert.equal(saved.studioIdea(project).direction, 'interactive');
    assert.deepEqual(saved.latestRevision(project), revision);
  } finally { saved.close(); }
  const check = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { check.close(); }
});

test('an open idea from schema 159 can keep a private direction through a restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-direction-'));
  t.after(() => rm(root, { recursive:true, force:true, maxRetries:3 }));
  const file = join(root, 'studio.sqlite'), briefId = randomUUID();
  const first = openStudio(file);
  let project;
  try { project = first.exploreIdea({requestId:briefId, brief:'The station has moved.'}); }
  finally { first.close(); }
  const old = new DatabaseSync(file);
  try { old.exec('DROP TABLE idea_direction_note; PRAGMA user_version = 159;'); }
  finally { old.close(); }
  const migrated = openStudio(file);
  const directionNote = 'Leave one ticket in the machine.';
  try {
    assert.equal(migrated.studioIdea(project).body, 'The station has moved.');
    migrated.chooseIdea(project,{direction:'game', briefId, title:'Ticket', creator:'Studio', description:'One stop.', directionNote});
  } finally { migrated.close(); }
  const restored = openStudio(file);
  try {
    assert.equal(restored.ideaDirectionNote(project,restored.studioIdea(project).plan_id), directionNote);
  } finally { restored.close(); }
  const check = new DatabaseSync(file, { readOnly:true });
  try {
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
  } finally { check.close(); }
});

test('a direction note belongs only to the chosen crew and stays private until deliberately copied', async t => {
  const { store, post, send, page } = await studio(t, { offline: true });
  const briefId = randomUUID();
  const path = await post('/studio/idea/explore', { requestId: briefId, brief:'A vanishing street.' });
  const project = path.split('/')[3];
  const choose = { intent:'choose', briefId, direction:'film', title:'Still here', creator:'Studio', description:'A mystery.' };
  for (const bad of ['a'.repeat(601), 'text\0control']) {
    assert.equal((await send(path, { ...choose, directionNote:bad })).status, 400);
    assert.equal(store.studioIdea(project).direction, null);
  }
  const directionNote = 'Private cut <b>fade</b> & hide the reveal.';
  await post(path, { ...choose, directionNote });
  const privateIdea = await page(path);
  assert.match(privateIdea, /Private cut &lt;b&gt;fade&lt;\/b&gt;/);
  assert.doesNotMatch(privateIdea, /Use in team note|<b>fade/);
  const second = await post(path, { intent:'pair', briefId, direction:'interactive' });
  assert.doesNotMatch(await page(second), /Private cut/);
  assert.equal(store.ideaDirectionNote(project, store.studioIdea(project,'interactive').plan_id), '');
  assert.equal(store.ideaDirectionNote(randomUUID(), store.studioIdea(project).plan_id), '');
  assert.equal(store.missions.list(project).length, 0);
});

test('a creator choice works offline, stays in one project and cannot replace another draft', async t => {
  const { store, post, page, send } = await studio(t, { offline: true });
  const briefId = randomUUID(), brief = 'A key turns in the empty house.';
  const room = await post('/studio/idea/explore', { requestId: briefId, brief });
  const project = room.split('/')[3], film = '/studio/projects/' + project + '/content/playable-film';
  const choose = { intent: 'choose', briefId, direction: 'interactive', title: 'Caller', creator: 'Studio', description: 'One door.' };
  await post(room, choose);
  const first = await page(film);
  assert.ok(first.includes(brief));
  assert.doesNotMatch(first, /Render a cut before|Use finished footage/);
  const requestId = first.match(/name="requestId" value="([^"]+)"/u)[1];
  const fields = { requestId, briefId, opening: 'A knock <twice>', action1: 'Answer', action2: 'Listen',
    outcome1: 'The cat', outcome2: 'The wind', waitChoice: '0', mode: 'during' };
  const start = film + '/opening';
  assert.equal((await send(start, { ...fields, action2: ' ANSWER ' })).status, 400);
  assert.equal((await send(start, { ...fields, outcome2: fields.opening })).status, 400);
  assert.equal((await send(start, { ...fields, waitChoice: '3' })).status, 400);
  assert.equal((await send(start, { ...fields, mode: 'later' })).status, 400);
  assert.equal((await send(start, { ...fields, briefId: randomUUID() })).status, 409);
  const path = await post(start, fields);
  assert.equal(await post(start, fields), path);
  assert.equal((await send(start, { ...fields, action2: 'Hide' })).status, 409);
  const id = path.split('/').at(-1);
  const stage = await page(path);
  assert.match(stage, /A knock &lt;twice&gt;/);
  assert.match(stage, /data-mode="after" data-wait="0"/);
  assert.doesNotMatch(stage, /Allow planning and draft crew rehearsal|<twice>/);
  assert.equal((await send(path, { intent: 'team', allow: 'plan', scopeId: '', requestId: randomUUID() })).status, 409);
  assert.equal(store.ideaPlans(project).length, 1);
  assert.ok((await page(room)).includes(path));
  assert.ok((await page(film)).includes(path));

  const otherId = randomUUID();
  const other = await post('/studio/idea/explore', { requestId: otherId, brief });
  const second = other.split('/')[3];
  await post(other, { ...choose, briefId: otherId, direction: 'film' });
  assert.equal((await send(path.replace(project, second))).status, 404);
  assert.equal((await send(start.replace(project, second), { ...fields, briefId: otherId, requestId: randomUUID() })).status, 409);
  const alternative = await post(start, { ...fields, opening: 'A bell', waitChoice: '1', mode: 'after', requestId: randomUUID() });
  assert.match(await page(alternative), /data-mode="after" data-wait="1"/);
  const stale = film + '?fromPlan=' + alternative.split('/').at(-1);
  const draft = { version: '0', intent: 'save', title: 'Edited', opening: 's1', 'scene-s1-label': 'My door' };
  await post(film + '?fromPlan=' + id, draft);
  assert.ok((await page(film)).includes('My door'));
  assert.match(await page(alternative), /Current film draft/);
  assert.equal((await send(stale)).status, 409);
  assert.equal((await send(stale, draft)).status, 409);
  assert.equal((await send(stale, { ...draft, version: '1' })).status, 409);
  assert.equal((await send(start, { ...fields, requestId: randomUUID() })).status, 409);
  assert.equal(await post(start, fields), path);
  const saved = store.playableFilms.draft(project);
  assert.equal(saved.direction.choiceId, id);
  assert.equal(saved.scenes[0].label, 'My door');
  assert.equal(saved.version, 1);
  assert.equal(store.missions.scope(project), undefined);
  assert.equal(store.missions.list(project).length, 0);
});

test('a standalone video brief leads to a private storyboard or cut without a game or model', async t => {
  const { store, post, page, send, origin, cookie } = await studio(t, { offline: true });
  const video = '/studio/idea/video';
  assert.match(await page('/studio'), /href="\/studio\/idea\/video" aria-label="Start a film or video"/u);
  const form = await page(video);
  assert.doesNotMatch(form, /Browser prototype|Build prototype/u);
  const fields = { requestId: form.match(/name="requestId" value="([^"]+)"/u)[1],
    title: 'Last Light', creator: 'Studio', description: 'A portrait.', brief: 'Open on <the projector>.' };
  const canvas = await post(video, fields);
  assert.equal(await post(video, fields), canvas);
  assert.equal((await send('/studio/idea', { ...fields, action: 'save' })).status, 409);
  assert.equal((await send(video, { ...fields, brief: 'Changed' })).status, 409);
  const [project] = store.projects();
  assert.equal(project.media, 'film');
  assert.equal(project.release_id, null);
  assert.equal(store.missions.scope(project.id), undefined);
  assert.equal(store.missions.list(project.id).length, 0);
  const html = await page(canvas);
  assert.doesNotMatch(html, /Build prototype|Game Design Document/u);
  assert.match(html, /Storyboard this brief/u);
  assert.match(html, /Start a cut/u);
  const base = '/studio/projects/' + project.id + '/content';
  const boards = base + '/storyboards';
  const prefill = await page(boards + '?brief=' + fields.requestId);
  assert.match(prefill, /name="intent"[^>]*>Open on &lt;the projector&gt;\.<\/textarea>/u);
  assert.equal((await send(boards + '?brief=' + randomUUID())).status, 404);
  assert.match(await page(base), /id="new-cut"/u);
  assert.doesNotMatch(await page('/'), /Last Light|projector/u);
  if (!executable) return;
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: executable, chromiumSandbox: true });
  t.after(() => browser.close());
  const screen = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  screen.setDefaultTimeout(6500);
  const [name, value] = cookie.split('=');
  await screen.context().addCookies([{ name, value, url: origin }]);
  await screen.goto(origin + '/studio');
  await screen.getByRole('link', { name: 'Start a film or video' }).tap();
  await screen.getByLabel('Working title').fill('Light in the hall');
  await screen.getByLabel('Private Canvas brief').fill('Begin in silence.');
  assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await screen.getByRole('button', { name: 'Save video brief' }).tap();
  const open = async label => {
    const [tab] = await Promise.all([screen.context().waitForEvent('page', { timeout: 8000 }),
      screen.getByRole('link', { name: label }).tap()]);
    tab.setDefaultTimeout(6500);
    return tab;
  };
  const board = await open('Storyboard this brief');
  assert.equal(await board.locator('[name="intent"]').inputValue(), 'Begin in silence.');
  await board.getByRole('button', { name: 'Create storyboard' }).tap();
  await board.getByRole('heading', { name: 'Light in the hall' }).first().waitFor();
  await board.close();
  const cut = await open('Start a cut');
  await cut.getByLabel('Cut title').fill('Opening');
  await cut.getByRole('button', { name: 'Create cut' }).tap();
  await cut.waitForURL('**/content/cuts/*');
});

async function play(t, model, retryPlan = false, keep = false) {
  const { store, post, page, send, fields, worker, run, requests, builds } = await studio(t, { model, retryPlan });
  const choices = keep && firstStory('Moon Ferry',true).turns;
  const payload = { ...fields, crew: 'team', ...(keep && keepMoves(choices)), ...(executable && { phone: 'yes' }) };
  const mission = await post('/studio/idea', payload);
  const [, , , project, , id] = mission.split('/');
  const base = '/studio/projects/' + project;
  assert.equal(await post('/studio/idea', payload), mission);
  assert.equal((await send('/studio/idea', { ...payload, action: 'yolo' })).status, 409);
  assert.equal(store.projects().length, 1);
  assert.equal(store.missions.list(project).length, 1);
  const planned = store.missions.details(project, id);
  assert.equal(planned.state, 'draft');
  assert.deepEqual(planned.tasks.map(task => task.action), ['plan', 'plan', 'build', ...(executable ? model ? ['test', 'test'] : ['test'] : [])]);
  assert.equal(await worker.tick(), false);
  assert.equal(requests.length, 0);
  assert.match(await page(mission), /Open live Canvas/u);
  assert.equal((await send(mission + '/tasks/' + planned.tasks[0].id + '/remove', {})).status, 409);
  await post(mission + '/authorize', { mode: 'mission', reviewed: planned.reviewKey });
  await run(planned.tasks.length);
  const done = store.missions.details(project, id);
  assert.equal(done.complete, true, JSON.stringify(done.tasks.map(task => [task.run_state, task.last_error])));
  assert.equal(done.prototype.saved, true);
  const [designer, playability, build] = done.tasks;
  // A planning handoff may need a shorter second attempt. Check the actual
  // recipients and the one build, irrespective of where a retry occurred.
  const plans = requests.filter(request => !request.prototype);
  const buildsSent = requests.filter(request => request.prototype);
  assert.equal(buildsSent.length, 1);
  const [builder] = buildsSent;
  assert.equal(requests.at(-1), builder);
  assert.ok(plans.length >= 2 && plans.length <= 4);
  if (retryPlan) {
    assert.equal(plans.length, 3);
    assert.match(plans.at(-1).messages[0].content, /at most 80 words/);
    assert.doesNotMatch(builder.messages[1].content, /A clipped suggestion/);
  }
  assert.ok(plans.at(-1).messages[1].content.includes(JSON.stringify(designer.answer.slice(0, 100)).slice(1, -1)));
  for (const text of [designer.answer, playability.answer, fields.brief]) {
    assert.ok(builder.messages[1].content.includes(text.slice(0, 1100)));
  }
  const { revisionId } = done.prototype;
  const saved = store.revisionWebBuild(project, revisionId).build;
  assert.equal(saved.modelTrial.promptSha256, createHash('sha256').update(JSON.stringify(builder.messages)).digest('hex'));
  assert.equal(JSON.parse(build.model_trial_result).digest, saved.modelTrial.digest);
  assert.equal(store.projectDetails(project).revisions.length, 1);
  assert.equal(store.browserBuildJobs.list(project).length, 0);
  assert.equal(store.projects()[0].release_id, null);
  assert.match(await page(mission), /Play on Canvas/u);
  assert.match(await page(base + '/canvas'), /sandbox="allow-scripts allow-pointer-lock"/u);
  if (executable) {
    const report = store.browserQaJobs.get(project, done.tasks.at(-1).delivery_id);
    assert.equal(report.outcome, 'passed');
    if (model) {
      assert.equal(report.storyRun, 'victory');
      assert.equal(store.browserQaJobs.get(project, done.tasks.at(-2).delivery_id).outcome, 'passed');
    } else assert.equal(report.passed, 7);
    assert.equal(report.manifestSha256, webBuildFingerprint(saved));
    const result = await page(mission);
    assert.match(result, /Browser checks passed/u);
    assert.ok(result.includes('#report-' + report.id));
  }
  if (model) {
    // The scripted routes can still win when the model copies the ending over every clue.
    const game = await readStory(createWebBuilds({ storageDirectory: builds }), saved);
    assert.equal(game.turns.length, 3);
    assert.equal(new Set(game.turns.map(turn => turn.scene)).size, 3);
    if (keep) {
      assert.deepEqual(keepMoves(game.turns), keepMoves(choices));
      for (const { scene, setback } of game.turns) {
        assert.ok(!setback.includes(scene));
        assert.doesNotMatch(setback, /[\p{Cc}]|\*\*|(?:mistake|advance):/iu);
      }
      assert.equal(game.turns[2].sound, 'two-bells');
    } else {
      t.diagnostic('Free draft. Check the crew proposals against the final clue. ' + game.turns[2].sound);
    }
    t.diagnostic('Builder ' + saved.modelTrial.model + ' · ' + saved.files[0].sha256);
    const output = keep ? process.env.GAMEBRAIN_TEST_KEPT_HTML : process.env.GAMEBRAIN_TEST_IDEA_HTML;
    if (output) await writeFile(output,
      await readFile(join(builds, saved.id, 'index.html')), { flag: 'wx' });
  }
}

test('One installed model plans, builds and saves a private Canvas revision after approval', t => play(t));
test('a shorter planning retry still hands both completed replies to exactly one game build', t => play(t, undefined, true));
test('Installed Ollama builds Moon ferry from both studio handoffs', { skip: !realModel }, t => play(t, realModel));
test('Installed Ollama keeps all three creator decisions through both handoffs', { skip: !realModel }, t => play(t,realModel,false,true));

test('Installed Ollama directs three scene builders around the creator’s decisions', { skip: !realModel }, async t => {
  const { store, post, fields, run, requests, builds } = await studio(t, { model: realModel, clues: true });
  const choices = firstStory('Moon Ferry', true).turns;
  const path = await post('/studio/idea', { ...fields, ...keepMoves(choices), crew: 'team', sceneTeam: 'yes',
    style: 'story', action: 'yolo' });
  const [, , , project, , id] = path.split('/');
  await run(4);
  const mission = store.missions.details(project, id);
  assert.ok(mission.complete, JSON.stringify(mission.tasks.map(task => task.answer)));
  const { build } = store.revisionWebBuild(project, mission.prototype.revisionId);
  const game = await readStory(createWebBuilds({ storageDirectory: builds }), build);
  assert.deepEqual(keepMoves(game.turns), keepMoves(choices));
  assert.equal(requests.filter(r => r.format?.properties?.setback).length, 3);
  assert.equal(requests.filter(r => r.clueRead).length, 10);
  assert.ok(matchesSceneTeam({ ...JSON.parse(mission.tasks[2].input).modelTrial, messages: requests[2].messages }, build));
  t.diagnostic('Parallel builders ' + build.modelTrial.model + ' · ' + build.files[0].sha256);
});

const story = { title: 'Moon Ferry', objective: 'Bring three lights home.', theme: 'harbor',
  turns: ['Foam marks the reef.', 'A gust hits the lantern.', 'The harbor lies due east.'].map((scene, i) =>
    ({ scene, advance: 'Safe course ' + i, mistake: 'Unsafe course ' + i, setback: 'Lost a light.' })), ending: 'Harbor lit' };

async function noteOnGame(t, options, brief, settings = {}) {
  const app = await studio(t, options);
  const { store, fields, post, run } = app;
  const style = options.story ? 'story' : 'custom';
  const path = await post('/studio/idea', { ...fields, style, action: 'yolo', ...settings });
  const project = path.split('/')[3];
  const base = '/studio/projects/' + project;
  await run(store.missions.details(project, path.split('/').at(-1)).tasks.length);
  const sourceId = store.latestRevision(project).id;
  const { build } = store.revisionWebBuild(project, sourceId);
  const note = randomUUID();
  await post(base + '/canvas', { id: note, brief, revisionId: sourceId, source: 'web' });
  const request = { style, model: 'studio', crew: 'solo', action: 'yolo', requestId: randomUUID(), scopeId: store.missions.scope(project).id,
    sourceId, sourceSha256: build.files[0].sha256, target: options.story ? 'ending' : 'code' };
  return { ...app, project, base, build, note, path: base + '/prototype/' + note, request };
}

const clueStory = { ...story, endingSound: 'wave',
  turns: story.turns.map((turn, index) => index === 0 ? { ...turn, sound: 'wind' } : turn) };
function clueReader({ messages }) {
  const input = JSON.parse(messages[1].content);
  if (input.ending) return { sound: 'knock' };
  if (!input.A) return { sound: 'bell', action: 'Look for <land>.' };
  const i = story.turns.findIndex(t => t.scene === input.scene);
  return { pick: i === 0 ? input.A === story.turns[i].mistake ? 'A' : 'B' : i === 1 ? 'A' : 'X',
    reason: 'Check <script>clue()</script> here.' };
}

const outline = { title: story.title, theme: story.theme, objective: story.objective, ending: story.ending, endingSound: 'wave',
  opening: 'Avoid the reef.', turningPoint: 'Shield the lantern.', finale: 'Steer east.' };
const sceneIndex = request => sceneRoles.findIndex(role => request.messages[0].content.includes(role.name));
const sceneTurn = i => ({ sound: 'none', ...clueStory.turns[i] });

test('private story exports pin the selected game and keep project notes, model choices and the browser player out', async t => {
  const original = { ...clueStory, title: 'The <shore> 🌕', turns: clueStory.turns.map((turn, i) =>
    ({ ...turn, scene: i === 0 ? '🌊' : turn.scene })) };
  const { project, base, send, page, post, builds, build, request, store, origin } =
    await noteOnGame(t, { story: original }, 'Unpublished owner note.');
  const route = base + '/revisions/' + request.sourceId;
  const play = route + '/play', url = play + '/export?format=godot-story';
  const noAuth = await fetch(origin + url, { redirect: 'manual' });
  assert.notEqual(noAuth.status, 200);
  assert.match(await page(play), /Download Godot story project/u);
  assert.match(await page(base + '/canvas'), /format=godot-story/u);
  const fields = { sha256: build.files[0].sha256, title: 'Revised', objective: original.objective, theme: original.theme,
    ending: original.ending, label: 'A later revision' };
  for (const [i, item] of original.turns.entries()) for (const [key, value] of Object.entries(item)) fields[key + i] = value;
  await post(route + '/story', fields);
  assert.notEqual(store.latestRevision(project).id, request.sourceId);
  const data = await send(play + '/export?format=story-json');
  assert.equal(data.headers.get('content-type'), 'application/json');
  const raw = await data.text();
  const portable = JSON.parse(raw);
  assert.deepEqual(portable, { schema: 1, ...original, turns: original.turns.map((turn, i) =>
    ({ ...turn, advanceButton: (turn.scene.length + i) % 2 ? 'B' : 'A' })), chances: 2 });
  assert.equal(portable.turns[0].advanceButton, 'A');
  const response = await send(url);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  assert.match(response.headers.get('content-disposition'), /attachment; filename="gamebrain-story-.*\.zip"/u);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.deepEqual(Buffer.from(await (await send(url)).arrayBuffer()), bytes);
  const zip = await promisify(yauzl.fromBuffer)(bytes, { lazyEntries: true });
  const files = {};
  try {
    for await (const entry of zip.eachEntry()) {
      const input = await promisify(zip.openReadStream.bind(zip))(entry);
      const parts = [];
      for await (const chunk of input) parts.push(chunk);
      files[entry.fileName] = Buffer.concat(parts);
    }
  } finally { zip.close(); }
  assert.deepEqual(Object.keys(files).sort(), ['story.tscn','story.gd','illustration.gd','story.json','story-build.json',
    'gamebrain-godot.json','smoke.gd','project.godot','player-icon.svg','player-symbol.svg','player-sky.svg','player-themed.svg',
    'export_presets.cfg','README.md','sounds/wind.wav','sounds/wave.wav'].sort());
  for (const name of ['player-icon.svg','player-symbol.svg','player-sky.svg','player-themed.svg']) {
    assert.match(files[name].toString(), /^<svg .*width="512" height="512"/u);
    assert.doesNotMatch(files[name].toString(), /\bhref=|<script/iu);
  }
  assert.equal(files['story.json'].toString(), raw);
  const receipt = JSON.parse(files['story-build.json']);
  assert.equal(receipt.browserFingerprint, webBuildFingerprint(build));
  assert.equal(receipt.sourceSha256, build.files[0].sha256);
  for (const [name, buffer] of Object.entries(files)) {
    if (name !== 'story-build.json') assert.equal(createHash('sha256').update(buffer).digest('hex'), receipt.files[name]);
    if (!name.endsWith('.wav')) assert.doesNotMatch(buffer.toString(), /Unpublished owner note|studio:7b|promptSha256|<!doctype html>/iu);
  }
  assert.doesNotMatch(files['project.godot'].toString(), /shore/u);
  assert.equal(store.projects()[0].release_id, null);
  const other = await post('/studio/idea', { requestId: randomUUID(), title: 'Other', brief: 'Elsewhere', creator: 'Test', description: 'Test', action: 'save' });
  assert.notEqual((await send(url.replace(project, other.split('/')[3]))).status, 200);
  await writeFile(join(builds, build.id, 'index.html'), 'edited after approval');
  for (const target of [url, play + '/export?format=story-json']) assert.notEqual((await send(target)).status, 200);
});

test('non-story games cannot request a native story project', async t => {
  const { post, send, run, fields, store } = await studio(t);
  const path = await post('/studio/idea', { ...fields, action: 'yolo' });
  await run(1);
  const project = path.split('/')[3], revision = store.latestRevision(project);
  const play = '/studio/projects/' + project + '/revisions/' + revision.id + '/play/export?format=';
  for (const format of ['story-json', 'godot-story']) assert.equal((await send(play + format)).status, 404);
});

test('three approved scene builders start together, finish out of order and deliver one editable game for a blind read', async t => {
  const pending = [], started = [], finished = [];
  const scenes = async (request, model) => {
    if (request.format.properties.opening) return outline;
    const i = sceneIndex(request);
    started.push([i, model]);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Scene requests did not overlap.')), 1500);
      pending[i] = () => { clearTimeout(timer); resolve(); };
      if (started.length === 3) for (const j of [2, 0, 1]) queueMicrotask(pending[j]);
    });
    finished.push(i);
    return sceneTurn(i);
  };
  const { form, send, fields, post, page, requests, worker, run, store, builds } = await studio(t, { scenes, clues: clueReader });
  assert.match(form, /Build three scenes in parallel/u);
  const settings = { ...fields, style: 'story', crew: 'team', sceneTeam: 'yes', turningPointModel: 'writer', finaleDirection: 'Waves <break> here' };
  assert.equal((await send('/studio/idea', { ...settings, openingDirection: 'a'.repeat(241) })).status, 400);
  assert.equal((await send('/studio/idea', { ...settings, openingModel: 'unconfigured' })).status, 400);
  assert.deepEqual(store.projects(), []);
  const path = await post('/studio/idea', settings);
  assert.equal(await post('/studio/idea', settings), path);
  assert.equal((await send('/studio/idea', { ...settings, finaleModel: 'writer' })).status, 409);
  assert.equal((await send('/studio/idea', { ...settings, finaleDirection: 'Changed' })).status, 409);
  const [, , , project, , id] = path.split('/');
  const details = () => store.missions.details(project, id);
  const draft = await page(path);
  assert.match(draft, /Turning point · Encounter Designer[\s\S]*writer:3b/u);
  assert.match(draft, /Waves &lt;break&gt; here/u);
  assert.match(draft, /Blind clue review/u);
  assert.equal(await worker.tick(), false);
  assert.equal(requests.length, 0);
  await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await run(4);
  assert.ok(details().complete, JSON.stringify(details().tasks.map(t => [t.run_state, t.answer])));
  assert.deepEqual(started, [[0, 'studio:7b'], [1, 'writer:3b'], [2, 'studio:7b']]);
  assert.deepEqual(finished, [2, 0, 1]);
  const revisionId = details().prototype.revisionId;
  const { build } = store.revisionWebBuild(project, revisionId);
  assert.equal(await readFile(join(builds, build.id, 'index.html'), 'utf8'), storyGame(clueStory));
  assert.equal(store.projectDetails(project).revisions.length, 1);
  assert.equal(store.projects()[0].release_id, null);
  assert.equal(store.missions.clueReport(project, revisionId).decisions.length, 3);
  const team = build.modelTrial.sceneTeam;
  assert.doesNotMatch(JSON.stringify(team), /Waves <break>/u);
  assert.deepEqual(requests.filter(r => JSON.stringify(r.messages).includes(settings.finaleDirection)), [requests[5]]);
  assert.deepEqual(team.builders.map(b => b.turn), [0, 1, 2].map(sceneTurn));
  assert.equal(team.builders[1].ref.digest, 'b'.repeat(64));
  for (const [i, request] of requests.slice(3, 6).entries()) {
    assert.match(request.messages[1].content, /Specialist handoff 1[\s\S]*Specialist handoff 2/u);
    assert.ok(request.messages[1].content.includes(fields.brief));
    assert.ok(request.messages[1].content.includes(JSON.stringify(outline)));
    assert.equal(team.builders[i].promptSha256, createHash('sha256').update(JSON.stringify(request.messages)).digest('hex'));
  }
  for (const read of requests.filter(r => r.clueRead)) {
    assert.doesNotMatch(JSON.stringify(read.messages), /Specialist handoff|Shield the lantern|Shared outline|"mistake"/u);
  }
  assert.match(await page(path), /Foam marks the reef[\s\S]*A gust hits the lantern/u);
  const expected = { sceneTeam: structuredClone(team), messages: requests[2].messages };
  expected.sceneTeam.builders[2].note = settings.finaleDirection;
  assert.ok(matchesSceneTeam(expected, build));
  for (const mutate of [b => b.ref.digest = 'f'.repeat(64), b => b.turn.scene = 'Other scene', b => b.promptSha256 = '0'.repeat(64)]) {
    const copy = structuredClone(build);
    mutate(copy.modelTrial.sceneTeam.builders[1]);
    assert.equal(matchesSceneTeam(expected, copy), false);
  }
});

const keepMoves = turns => Object.assign({ keepChoices: 'yes' }, ...turns.map((turn, i) => Object.fromEntries(
  ['scene','advance','mistake','sound'].map(key => ['keep-' + i + '-' + key, turn[key] ?? 'none']))));

const contribution = { title: 'North Star', theme: 'ridge', objective: 'Find the signal.',
  setback1: 'The north antenna buckles.', setback2: 'A light goes dark.', setback3: 'The path disappears.',
  ending: 'Light fills the valley.', endingSound: 'chime' };

test('creator decisions reject copied clues and planning notes in a setback', () => {
  const turn = firstStory('Moon Ferry', true).turns[0];
  for (const bad of [turn.scene, turn.scene + ' The keel scrapes.', turn.mistake, 'x'.repeat(111), 'Mistake: reef',
    'The keel cracks.\nAdvance:', '**Outcome** The keel cracks.', ' ']) assert.throws(() => withSetback(turn, bad));
  assert.deepEqual(withSetback(turn, '  The keel cracks.\n'), { ...turn, setback: 'The keel cracks.' });
});

test('creator decisions keep private instructions separate and bind each approved choice to the playable bytes', async t => {
  const { store, form, post, page, send, fields, worker, run, requests, builds } = await studio(t, { story: contribution });
  assert.match(form, /Keep my three decisions/);
  const sample = firstStory('Moon Ferry', true);
  const held = keepMoves(sample.turns);
  const direction = 'This is a private experiment.';
  const clue = 'The wall reads <lantern> & leaves no shadow.';
  const request = { ...fields, style:'story', ...held, brief:direction, 'keep-1-scene':clue, 'keep-0-sound':'none' };
  for (const change of [{ 'keep-0-scene':' ' }, { 'keep-0-advance':'STEER LEFT' }, { 'keep-0-sound':'ringring' },
    { 'keep-2-mistake':'x'.repeat(71) }, { 'keep-1-scene':'hidden\nline' }]) {
    assert.equal((await send('/studio/idea', { ...request, ...change })).status, 400);
  }
  assert.deepEqual(store.projects(), []);
  const path = await post('/studio/idea', request);
  assert.equal(await post('/studio/idea', request), path);
  assert.equal((await send('/studio/idea', { ...request, 'keep-1-scene':'A different clue.' })).status, 409);
  const [, , , project, , id] = path.split('/');
  const details = () => store.missions.details(project,id);
  const manual = await page('/studio/projects/' + project + '/idea/rehearse');
  assert.match(manual, /name="scene1"[^>]*>The wall reads &lt;lantern&gt; &amp; leaves no shadow\./);
  const draft = await page(path);
  assert.match(draft, /Your three decisions/);
  assert.match(draft, /&lt;lantern&gt; &amp; leaves/);
  assert.match(draft, /Two bell strikes/);
  assert.equal(await worker.tick(), false);
  assert.equal(requests.length, 0);
  await post(path + '/authorize', { mode:'mission', reviewed:details().reviewKey });
  await run(1);
  assert.ok(details().complete, JSON.stringify(details().tasks.map(x => x.answer)));
  assert.equal(requests.length, 1);
  assert.ok(requests[0].messages[1].content.includes(clue));
  assert.equal(requests[0].format.properties.turns, undefined);
  const { build } = store.revisionWebBuild(project,details().prototype.revisionId);
  const game = await readStory(createWebBuilds({storageDirectory:builds}),build);
  assert.equal(game.turns[0].sound, undefined);
  assert.equal(game.turns[1].scene, clue);
  assert.equal(game.turns[1].setback, contribution.setback2);
  assert.equal(game.turns[2].sound, 'two-bells');
  assert.equal(game.turns[2].advance, sample.turns[2].advance);
  assert.equal(game.ending, contribution.ending);
  assert.ok(!JSON.stringify(game).includes(direction));
  const approved = JSON.parse(details().tasks[0].input).modelTrial;
  assert.equal(matchesChoices(approved,build), true);
  for (const change of [c => c.modelTrial.storyContribution.ending = 'Changed',
    c => c.files[0].sha256 = '0'.repeat(64), c => delete c.modelTrial.storyContribution]) {
    const copy = structuredClone(build);
    change(copy);
    assert.equal(matchesChoices(approved,copy), false);
  }
  approved.decisions[2].mistake = 'Follow the lights';
  assert.equal(matchesChoices(approved,build), false);
});

test('a three-person scene team supplies only consequences around creator decisions', async t => {
  const scenes = request => {
    if (request.format.properties.opening) return outline;
    assert.deepEqual(request.format.required, ['setback']);
    const i = sceneIndex(request);
    const {decision} = JSON.parse(request.messages[1].content);
    assert.equal(decision.scene, story.turns[i].scene);
    return { setback: contribution['setback' + (i + 1)] };
  };
  const { store, post, fields, run, requests, builds } = await studio(t, { scenes, clues:clueReader });
  const request = { ...fields, ...keepMoves(story.turns), crew:'team', sceneTeam:'yes', style:'story', action:'yolo' };
  const path = await post('/studio/idea',request);
  const [, , , project, , id] = path.split('/');
  await run(4);
  const mission = store.missions.details(project,id);
  assert.ok(mission.complete, JSON.stringify(mission.tasks.map(x => x.answer)));
  const { build } = store.revisionWebBuild(project,mission.prototype.revisionId);
  const game = await readStory(createWebBuilds({storageDirectory:builds}),build);
  const expected = { ...JSON.parse(mission.tasks[2].input).modelTrial, messages:requests[2].messages };
  assert.equal(matchesSceneTeam(expected, build), true);
  for (const [i, turn] of game.turns.entries()) {
    assert.equal(turn.scene, story.turns[i].scene);
    assert.equal(turn.advance, story.turns[i].advance);
    assert.equal(turn.setback, contribution['setback'+(i+1)]);
  }
  assert.equal(requests.filter(r=>r.clueRead).length,10);
  for (const read of requests.filter(r=>r.clueRead)) assert.doesNotMatch(JSON.stringify(read.messages), /Creator decisions|antenna buckles/);
  const replaced = structuredClone(build);
  replaced.modelTrial.sceneTeam.builders[1].turn.advance = 'Turn back';
  const team = replaced.modelTrial.sceneTeam;
  replaced.files[0].sha256 = createHash('sha256').update(storyGame({ ...team.outline, turns:team.builders.map(b=>b.turn) })).digest('hex');
  assert.equal(matchesSceneTeam(expected,replaced), false);
});

test('Save idea only keeps each choice on its original brief and restores the rehearsal with no mission', async t => {
  const { fields, send, post, page, requests, store } = await studio(t);
  const request = { ...fields, ...keepMoves(firstStory('Moon Ferry',true).turns), style:'story',
    action:'save', 'keep-2-scene':'Star <wind> & shadow', 'keep-2-sound':'radio' };
  const canvas = await post('/studio/idea', request);
  assert.equal(await post('/studio/idea', request),canvas);
  assert.equal((await send('/studio/idea', { ...request, 'keep-2-sound':'wind' })).status,409);
  const reopened = await page(canvas.replace('/canvas','/prototype/'+fields.requestId));
  assert.match(reopened,/name="keepChoices" value="yes" checked/);
  assert.match(reopened,/Star &lt;wind&gt; &amp; shadow/);
  assert.match(reopened,/value="radio" selected/);
  const rehearsal = await post('/studio/idea?example=tide',{ ...request,requestId:randomUUID(),action:'rehearse' });
  assert.match(await page(rehearsal),/name="scene2"[^>]*>Star &lt;wind&gt; &amp; shadow/);
  assert.equal(requests.length,0);
  assert.ok(store.projects().every(p=>store.missions.list(p.id).length===0));
});

test('Save idea only can reopen the original choices without installing a model', async t => {
  const { fields, post, page, requests, store } = await studio(t, { offline: true });
  const request = { ...fields, ...keepMoves(firstStory('Moon Ferry', true).turns), style: 'story',
    action: 'save', 'keep-2-scene': 'Watch the moon.', 'keep-2-sound': 'radio' };
  const canvas = await post('/studio/idea', request);
  const next = canvas.replace('/canvas', '/prototype/' + fields.requestId);
  const play = canvas.replace('/canvas', '/idea/rehearse');
  assert.ok((await page(canvas)).includes(next));
  assert.ok((await page(next)).includes(`href="${play}">Play my saved decisions`));
  assert.match(await page(play), /name="scene2"[^>]*>Watch the moon\./);
  assert.match(await page(play), /value="radio" selected/);
  assert.equal(requests.length, 0);
  assert.equal(store.missions.list(store.projects()[0].id).length, 0);
});

test('schema 170 upgrades, keeps older briefs and recovers decisions in a relocated Studio', async t => {
  const root = await mkdtemp(join(tmpdir(),'gamebrain-decisions-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:4}));
  const working=join(root,'original'),file=join(working,'studio.sqlite');
  await mkdir(working);
  const old = { requestId:randomUUID(), title:'First idea', creator:'Story crew', description:'A lesson',
    brief:'Find the path', action:'save', style:'story' };
  const store=openStudio(file);
  let before;
  try { before=store.startIdea(old); } finally { store.close(); }
  const db=new DatabaseSync(file);
  try { db.exec('DROP TABLE idea_decisions; PRAGMA user_version = 170;'); } finally { db.close(); }
  const next = { ...old, requestId:randomUUID(), title:'Three paths',
    ...keepMoves(firstStory('Moon Ferry',true).turns), 'keep-1-scene':'A stranger knocks.', 'keep-1-sound':'knock' };
  const migrated=openStudio(file);
  let saved;
  try {
    assert.equal(migrated.ideaDecisions(before.projectId,old.requestId),undefined);
    assert.equal(migrated.startIdea(old).projectId,before.projectId);
    saved=migrated.startIdea(next);
  } finally { migrated.close(); }
  const copy=join(root,'backup'),target=join(root,'relocated');
  await backupStudio(working,copy);
  await restoreStudioBackup(copy,target);
  const restored=openStudio(join(target,'studio.sqlite'));
  try {
    assert.equal(restored.projectBrief(before.projectId,old.requestId).body,old.brief);
    assert.equal(restored.ideaDecisions(before.projectId,next.requestId),undefined);
    const choices=restored.ideaDecisions(saved.projectId,next.requestId);
    assert.deepEqual(keepMoves(choices),Object.fromEntries(Object.entries(next).filter(([k])=>k.startsWith('keep'))));
    assert.equal(restored.projectBrief(saved.projectId,next.requestId).body,next.brief);
    assert.equal(restored.studioIdea(saved.projectId).brief_id, next.requestId);
    assert.equal(restored.missions.list(saved.projectId).length,0);
  } finally { restored.close(); }
});

test('phone authors can try their own choices and cues before installing a model', {
  skip: !executable, timeout: 45000
}, async t => {
  const { origin, cookie, store, requests } = await studio(t, { offline: true });
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: executable });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true });
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  page.setDefaultTimeout(6000);
  await page.goto(origin + '/studio/idea?starter=tide');
  await page.getByRole('checkbox', { name: 'Keep my three decisions' }).check();
  const last = page.getByRole('group', { name: 'Decision 3' });
  const clue = 'Three streaks of light cross the tide.';
  await last.getByLabel('Clue').fill(clue);
  await last.getByLabel('Sound').selectOption('radio');
  await page.getByRole('button', { name: 'Save and play Moon Ferry' }).tap();
  await page.waitForURL('**/idea/rehearse?example=tide');
  assert.equal(await page.locator('[name=scene2]').inputValue(), clue);
  assert.equal(await page.locator('[name=sound2]').inputValue(), 'radio');
  assert.equal(store.projects().length, 1);
  assert.equal(store.missions.list(store.projects()[0].id).length, 0);
  assert.equal(requests.length, 0);
});

test('phone authors can lock three edited decisions before approving a build', {
  skip:!executable, timeout:45000
}, async t => {
  const { origin, cookie, store, run, requests, builds } = await studio(t, { story:contribution });
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({executablePath:executable});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  const [name,value] = cookie.split('=');
  await page.context().addCookies([{ name,value,url:origin }]);
  page.setDefaultTimeout(6000);
  const response = await page.goto(origin+'/studio/idea?starter=tide');
  const policy = response.headers()['content-security-policy'];
  const hash = await page.locator('script[src="/story-fields.js"]').getAttribute('integrity');
  assert.ok(hash.startsWith('sha256-') && policy.includes("'" + hash + "'"));
  assert.doesNotMatch(policy, /script-src[^;]*'self'/);
  const choose = page.getByRole('checkbox',{name:'Keep my three decisions'});
  const first = page.getByRole('group',{name:'Decision 1',exact:true});
  const fits = () => page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth);
  assert.ok(!await choose.isChecked());
  assert.ok(!await first.isVisible());
  const keptNames = () => page.locator('.idea-form').evaluate(form =>
    [...new FormData(form).keys()].filter(key => key.startsWith('keep')));
  assert.deepEqual(await keptNames(), []);
  await choose.check();
  assert.equal((await keptNames()).length, 13);
  const listen = first.getByRole('button', { name: 'Listen' });
  await first.getByLabel('Sound').selectOption('none');
  assert.ok(await listen.isDisabled());
  await first.getByLabel('Sound').selectOption('two-bells');
  await listen.tap();
  assert.ok(await listen.isEnabled());
  const review = page.getByRole('button', { name: 'Review mission' });
  await first.getByLabel('Clue').fill('Keep this\non a single line');
  await review.tap();
  assert.ok(await first.getByLabel('Clue').evaluate(node => node.validity.customError));
  assert.deepEqual(store.projects(), []);
  const clue = 'A white light crosses the pier. A second one goes dark.';
  await first.getByLabel('Clue').fill(clue);
  await first.getByLabel('Move that advances').fill('Signal twice');
  const miss = first.getByLabel('Move that costs a chance');
  await miss.fill(' SIGNAL TWICE ');
  await review.tap();
  assert.ok(await miss.evaluate(node => node.validity.customError));
  assert.equal(await first.getByLabel('Clue').inputValue(), clue);
  await miss.fill('Switch off');
  await first.getByLabel('Sound').selectOption('radio');
  await page.locator('[name=phone]').uncheck();
  assert.ok(await first.isVisible());
  assert.ok(await fits());
  await page.locator('[name=style]').selectOption('custom');
  assert.ok(!await choose.isVisible());
  assert.deepEqual(await keptNames(), []);
  await page.locator('[name=style]').selectOption('story');
  assert.equal(await first.getByLabel('Clue').inputValue(),clue);
  await page.getByRole('link', { name: 'Continue to build settings' }).tap();
  await page.waitForURL('**#game-settings');
  await review.tap();
  await page.waitForURL('**/missions/*');
  const path = new URL(page.url()).pathname;
  const [, , , project, , id] = path.split('/');
  await page.getByText('Your three decisions',{exact:true}).tap();
  const card = page.locator('details').filter({has:page.getByText('Your three decisions',{exact:true})}).last();
  assert.ok((await card.innerText()).includes(clue));
  assert.ok((await card.innerText()).includes('Signal twice'));
  assert.ok((await card.innerText()).includes('Radio call'));
  assert.ok(await fits());
  const details = () => store.missions.details(project,id);
  assert.equal(requests.length,0);
  const approved=page.waitForResponse(r=>r.url()===origin+path+'/authorize' && r.request().method()==='POST');
  await page.getByRole('button',{name:'Approve mission and queue work'}).tap();
  assert.equal((await approved).status(),303);
  await run(details().tasks.length);
  assert.ok(details().complete,JSON.stringify(details().tasks.map(x=>x.answer)));
  const { build } = store.revisionWebBuild(project,details().prototype.revisionId);
  const game = await readStory(createWebBuilds({storageDirectory:builds}),build);
  assert.deepEqual(game.turns[0],{scene:clue, advance:'Signal twice', mistake:'Switch off',
    setback:contribution.setback1, sound:'radio'});
  assert.equal(game.turns[2].sound,'two-bells');
});

test('a phone creator assigns scene models, approves a private build and reveals solutions on demand', { skip: !executable }, async t => {
  const { origin, cookie, run, store, requests } = await studio(t, { clues: clueReader,
    writing: () => ({ suggestions: [{ field: 'scene1', kind: 'continuity', quote: 'Gust hits lantern!', reason: 'Clarify the danger.', replacement: 'A gale threatens the lantern.' },
      { field: 'setback0', kind: 'spoiler', quote: 'Lost a light.', reason: 'Hints at the answer.', replacement: 'The light fades.' }] }),
    scenes: request => request.format.properties.opening ? outline : sceneTurn(sceneIndex(request)) });
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: executable });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true });
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  page.setDefaultTimeout(6000);
  await page.goto(origin + '/studio/idea?starter=tide');
  await page.locator('[name=sceneTeam]').check();
  assert.ok(await page.locator('[name=reviewWriting]').isChecked());
  await page.locator('[name=turningPointModel]').selectOption('writer');
  await page.locator('[name=turningPointDirection]').fill('Watch the flame.');
  await page.locator('[name=phone]').uncheck();
  await page.getByRole('button', { name: 'Review mission' }).tap();
  await page.waitForURL('**/missions/*');
  const path = page.url();
  const assignments = page.locator('.scene-assignments');
  assert.ok(await page.getByText('Writing review', { exact: true }).isVisible());
  assert.match(await assignments.innerText(), /Watch the flame\.[\s\S]*writer:3b/u);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const approved = page.waitForResponse(response => response.url() === path + '/authorize' && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Approve mission and queue work' }).tap();
  assert.equal((await approved).status(), 303);
  await run(5);
  await page.goto(path);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.doesNotMatch(await assignments.innerText(), /Safe course 1/u);
  await assignments.getByText('Reveal solution and setback').nth(1).tap();
  assert.match(await assignments.innerText(), /Safe course 1/u);
  const { id } = store.projects()[0];
  const revision = store.latestRevision(id).id;
  assert.equal(store.missions.clueReport(id, revision).decisions.length, 3);
  assert.equal(store.missions.clueReport(id, revision, null, 'writing').count, 1);
  assert.equal(store.missions.clueReport(id, revision, null, 'writing').suggestions[0].quote, story.turns[1].scene);
  const editorInput = JSON.parse(requests.at(-1).messages[1].content);
  assert.equal(editorInput.ownerDirection, store.missions.details(id, path.split('/').at(-1)).brief.body);
  assert.doesNotMatch(JSON.stringify(editorInput), /Watch the flame/u);
  assert.equal(editorInput.decisions[1].mistake, 'Unsafe course 1');
  await page.getByRole('link', { name: 'Review the wording in Edit decisions' }).tap();
  await page.waitForURL('**/story?writing=*#writing');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('#writing nav a').first().tap();
  const tryEdit = page.locator('[data-rewrite="scene1"]');
  const field = page.locator('[name=scene1]');
  await tryEdit.tap();
  assert.equal(await field.inputValue(), 'A gale threatens the lantern.');
  await page.locator('[data-try="1"]').tap();
  const preview = page.frameLocator('iframe[title="Playable draft"]');
  await preview.getByText('A gale threatens the lantern.').waitFor();
  assert.ok(await page.locator('#writing button').isDisabled());
  await page.locator('[data-return]').tap();
  await page.waitForURL('**#decision-2');
  await tryEdit.tap();
  assert.equal(await field.inputValue(), story.turns[1].scene);
  assert.ok(await page.locator('#writing button').isEnabled());
  await field.fill('My own edit.');
  assert.ok(await tryEdit.isDisabled());
  await field.fill(story.turns[1].scene);
  await tryEdit.tap();
  await page.getByText('Save and play revision').tap();
  await page.waitForURL('**/canvas?revision=*');
  assert.equal(store.projectDetails(id).revisions.length, 2);
  assert.equal(store.missions.clueReport(id, store.latestRevision(id).id, null, 'writing'), undefined);
  assert.equal(store.projects()[0].release_id, null);
});

test('parallel YOLO refuses malformed scenes, stale assignments and incomplete outlines without saving a partial game', async t => {
  for (const fault of ['extra', 'invalid', 'stale', 'drift', 'outline']) {
    let settled = 0;
    const scenes = async request => {
      if (request.format.properties.opening) return fault === 'outline' ? { ...outline, finale: '' } : outline;
      const i = sceneIndex(request);
      if (i === 1) {
        if (fault === 'drift') scenes.digest = 'c'.repeat(64);
        if (fault === 'invalid') return { ...sceneTurn(i), mistake: sceneTurn(i).advance };
        if (fault === 'extra') return { ...sceneTurn(i), title: 'Replace the whole game' };
      }
      await new Promise(resolve => setTimeout(resolve, 15));
      settled++;
      return sceneTurn(i);
    };
    const { store, fields, run, post, requests } = await studio(t, { scenes, clues: clueReader });
    const path = await post('/studio/idea', { ...fields, action: 'yolo', style: 'story', crew: 'team', sceneTeam: 'yes', turningPointModel: 'writer' });
    const [, , , project, , id] = path.split('/');
    if (fault === 'stale') scenes.digest = 'a'.repeat(64);
    await run(3);
    const failed = store.missions.details(project, id);
    assert.equal(failed.tasks[2].run_state, 'failed', fault);
    assert.match(failed.tasks[2].answer ?? failed.tasks[2].last_error, fault === 'outline' ? /director/u : /Encounter Designer/u);
    assert.equal(settled, fault === 'drift' ? 3 : ['outline', 'stale'].includes(fault) ? 0 : 2);
    assert.equal(failed.prototype.saved, false);
    assert.equal(store.projectDetails(project).revisions.length, 0);
    assert.equal(requests.some(r => r.clueRead), false);
  }
});

test('clue review withholds answers and previous plans, scores both orders and stays on the approved game', async t => {
  const { store, fields, run, post, page, form, requests, worker } = await studio(t, { story: clueStory, clues: clueReader });
  assert.match(form, /name="reviewClues" value="yes" checked/u);
  const path = await post('/studio/idea', { ...fields, style: 'story', crew: 'team', reviewClues: 'yes' });
  const [, , , project, , id] = path.split('/');
  const details = () => store.missions.details(project, id);
  assert.match(await page(path), /Blind clue review/u);
  assert.deepEqual(details().tasks.map(task => task.action), ['plan','plan','build','plan']);
  assert.equal(await worker.tick(), false);
  await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await run(4);
  assert.ok(details().complete, JSON.stringify(details().tasks.map(task => [task.run_state, task.answer])));
  const revision = details().prototype.revisionId;
  const report = store.missions.clueReport(project, revision);
  assert.equal(report?.missionId, id);
  assert.deepEqual(report.decisions.map(d => d.finding), ['conflict','split','unclear']);
  assert.deepEqual(report.decisions.map(d => d.checkCue), [true, false, false]);
  assert.equal(report.ending.checkCue, true);
  assert.equal(report.count, 4);
  const reads = requests.filter(r => r.clueRead);
  assert.equal(reads.length, 10);
  for (const r of reads) {
    assert.equal(r.messages.length, 2);
    assert.doesNotMatch(JSON.stringify(r.messages), /Specialist handoff|Lost a light|Check <script>|"advance"|"mistake"/u);
  }
  const packets = reads.map(r => JSON.parse(r.messages[1].content));
  for (const [i, turn] of story.turns.entries()) {
    const [blind, first, reversed] = packets.slice(i * 3);
    assert.deepEqual(blind, { objective: story.objective, scene: turn.scene });
    const [guess, a, b] = reads.slice(i * 3);
    assert.ok(guess.messages[0].content.includes('two-bells = ' + storySounds['two-bells']));
    assert.deepEqual(guess.format.properties.sound.enum, Object.keys(storySounds));
    for (const vote of [a, b]) {
      assert.doesNotMatch(JSON.stringify(vote.messages), /Look for <land>|Check <script>/u);
      assert.deepEqual(Object.keys(vote.format.properties), ['reason', 'pick']);
      assert.deepEqual(vote.format.properties.pick.enum, ['A', 'B', 'X']);
    }
    assert.deepEqual(first, { objective: story.objective, scene: turn.scene, A: first.A, B: first.B });
    assert.deepEqual([first.A, first.B].sort(), [turn.advance, turn.mistake].sort());
    assert.equal(report.decisions[i].action, 'Look for <land>.');
    assert.deepEqual(reversed, { ...first, A: first.B, B: first.A });
  }
  assert.deepEqual(packets.at(-1), { ending: story.ending });
  const base = '/studio/projects/' + project, link = base + '/revisions/' + revision;
  assert.match(await page(path), /See findings and edit decisions/u);
  const editor = await page(link + '/story?review=' + id);
  assert.match(editor, /4 spots to review/u);
  assert.match(editor, /&lt;script&gt;clue/u);
  assert.doesNotMatch(editor, /<script>clue/u);
  assert.match(await page(base + '/canvas'), /Clue review · 4 flagged/u);
  assert.match(await page(link + '/listing-preview'), /Clue review · 4 flagged/u);
});

test('clue review keeps the default reader approved before dispatch even across a model change', async t => {
  const { store, fields, run, post, page, requests, change } = await studio(t, { story: clueStory, clues: clueReader });
  const path = await post('/studio/idea', { ...fields, style: 'story', crew: 'team', reviewClues: 'yes' });
  const [, , , project, , id] = path.split('/');
  const details = () => store.missions.details(project, id);
  const approved = { provider: 'ollama', model: 'studio:7b', digest: 'f'.repeat(64) };
  assert.deepEqual(JSON.parse(details().tasks.at(-1).input).specialistModel, approved);
  assert.ok((await page(path)).includes(approved.digest));
  await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await run(3);
  change();
  await run(1);
  const task = details().tasks.at(-1);
  assert.equal(task.run_state, 'failed');
  assert.match(task.answer, /approved local model or assignment changed/u);
  assert.equal(requests.filter(r => r.clueRead).length, 0);
  assert.equal(store.missions.clueReport(project, details().prototype.revisionId), undefined);
});

test('writing review checks answer phrases, stray settings and private rewrite targets independently of blind readings', async t => {
  const sample = { ...story, objective: 'Lift the sail, TURN to PORT and follow the gull.',
    turns: story.turns.map((turn, i) => ({ ...turn, advance: ['Lift your sail', 'Turn to port', 'Follow a gull'][i],
      ...(i === 2 && { setback: 'You lose the last flower in the garden.' }) })) };
  assert.deepEqual(repeatedMoves(sample).map(note => note.decision), [1, 2, 3]);
  assert.deepEqual(repeatedMoves({ ...sample, objective: 'Sailing into the harbor.' }), []);
  let behavior = 'normal';
  const change = { field: 'setback2', kind: 'continuity', quote: 'the garden', reason: 'An unrelated setting <ship>.', replacement: 'The tide pushes you back.' };
  const app = await noteOnGame(t, { story: sample, clues: true, writing: request => {
    if (behavior === 'changed') app.change();
    if (behavior === 'unknown') return { suggestions: [{ ...change, field: 'advance2' }] };
    if (behavior === 'invented') return { suggestions: [{ ...change, quote: 'Never said' }] };
    if (behavior === 'missing') return { suggestions: [{ ...change, reason: '' }] };
    if (behavior === 'duplicates') return { suggestions: [change, change] };
    if (request.format.properties.setback2) return { setback2: '' };
    if (!request.format.properties.suggestions) {
      if (behavior === 'extra') return { objective: 'Find the harbor.', ending: 'A different story.' };
      return { objective: behavior === 'repeat' ? 'Turn to port!' : 'Return to the harbor at dawn.' };
    }
    return { suggestions: [change, { field: 'objective', kind: 'spoiler', quote: 'Lift', reason: 'Spells out the route.', replacement: 'Lift the sail again.' }] };
  } }, 'Check the world.', { crew: 'team' });
  const { base, build, project, store, request, post, send, page, run, requests } = app;
  const route = base + '/revisions/' + request.sourceId + '/story';
  const review = { scopeId: request.scopeId, requestId: randomUUID(), intent: 'writing', direction: 'Keep the gull <aboard>.',
    manifestSha256: webBuildFingerprint(build) };
  const report = id => store.missions.clueReport(project, request.sourceId, id, 'writing');
  for (const bad of [{ scopeId: randomUUID() }, { manifestSha256: '0'.repeat(64) }, { requestId: '' }]) {
    assert.equal((await send(route, { ...review, ...bad })).status, 409);
  }
  assert.equal((await send(route, { ...review, direction: 'x'.repeat(1801) })).status, 400);
  const path = await post(route, review);
  assert.equal(await post(route, review), path);
  for (const bad of [{ direction: 'Another note.' }, { intent: 'clues' }]) {
    assert.equal((await send(route, { ...review, ...bad })).status, 409);
  }
  await run(1);
  const id = path.split('/').at(-1);
  const task = store.missions.details(project, id).tasks[0];
  assert.equal(task.run_state, 'completed', task.answer);
  assert.equal(task.specialist, 'Narrative Continuity Specialist');
  assert.deepEqual(report().settings, [{ field: 'setback2', word: 'garden' }]);
  assert.equal(report().count, 2);
  assert.equal(report().suggestions.length, 2);
  assert.equal(report().suggestions[1].replacement, 'Return to the harbor at dawn.');
  const calls = requests.filter(r => r.writingReview);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].format.required, ['objective']);
  assert.equal(JSON.parse(calls[0].messages[1].content).ownerDirection, review.direction);
  const retry = JSON.parse(calls[1].messages[1].content);
  assert.equal(retry.ownerDirection, review.direction);
  assert.deepEqual(retry.decisions, JSON.parse(calls[0].messages[1].content).decisions);
  assert.deepEqual(retry.text, JSON.parse(calls[0].messages[1].content).text);
  assert.equal(store.missions.clueReport(project, request.sourceId), undefined);
  assert.equal(store.missions.clueReport(randomUUID(), request.sourceId, null, 'writing'), undefined);
  assert.match(await page(path), /Keep the gull &lt;aboard&gt;/u);
  assert.match(await page(route), /An unrelated setting &lt;ship&gt;/u);
  assert.match(await page(base + '/canvas'), /Writing review · 2 flagged/u);
  const preview = await page(base + '/revisions/' + request.sourceId + '/listing-preview');
  assert.match(preview, /Writing review · 2 flagged/u);
  assert.doesNotMatch(preview, /Keep the gull|Return to the harbor at dawn/u);
  assert.equal(store.projectDetails(project).revisions.length, 1);
  behavior = 'repeat';
  const repeat = await post(route, { ...review, direction: 'Mention the garden.', requestId: randomUUID() });
  await run(1);
  assert.deepEqual(report().settings, []);
  assert.deepEqual(report().suggestions, []);
  assert.equal(report(id).suggestions.length, 2);
  for (behavior of ['unknown', 'invented', 'missing', 'duplicates', 'extra', 'changed']) {
    const failed = await post(route, { ...review, requestId: randomUUID() });
    await run(1);
    const failedId = failed.split('/').at(-1);
    assert.equal(store.missions.details(project, failedId).tasks[0].run_state, 'failed', behavior);
    assert.equal(report(failedId), undefined);
    assert.equal(report().missionId, repeat.split('/').at(-1));
  }
});

test('continuity review accepts a losing move label as evidence of a contradictory outcome', async t => {
  const sample = { ...story, turns: story.turns.map((turn, i) => i === 1 ? { ...turn, advance: 'Ring the bell',
    mistake: 'Blow the whistle', setback: 'The bell wakes the watchman.' } : turn) };
  const { store, run, post, base, project, build, request } = await noteOnGame(t, { story: sample, clues: true,
    writing: req => req.format.properties.suggestions ? { suggestions: [{ kind: 'continuity', field: 'setback1',
      quote: 'The bell', reason: 'The losing button plays a whistle.', replacement: 'The whistle wakes the watchman.' }] } :
      { setback1: 'Blow the whistle' } }, 'Check the outcome.', { crew: 'team' });
  await post(base + '/revisions/' + request.sourceId + '/story', { scopeId: request.scopeId,
    requestId: randomUUID(), intent: 'writing', manifestSha256: webBuildFingerprint(build) });
  await run(1);
  const report = store.missions.clueReport(project, request.sourceId, null, 'writing');
  assert.equal(report.suggestions[0].evidence, 'Blow the whistle');
  assert.equal(report.suggestions[0].replacement, 'The whistle wakes the watchman.');
});

test('continuity review requires evidence from another passage and withholds a swap of losing and winning actions', async t => {
  const sample = { ...story, turns: story.turns.map((turn, i) => i === 1 ? { ...turn, advance: 'Ring the bell',
    mistake: 'Blow the whistle', setback: 'The whistle wakes the sleeping watchman.' } : turn) };
  const { store, run, post, requests, base, project, build, request, page } = await noteOnGame(t,
    { story: sample, clues: true, writing: req => {
      if (req.format.properties.suggestions) return { suggestions: [
        { kind: 'continuity', field: 'setback1', quote: 'whistle', reason: 'Check the choice.', replacement: 'The bell wakes the watchman.' },
        { kind: 'continuity', field: 'setback0', quote: 'Lost', reason: 'Verify the consequence.', replacement: 'The boat drifts.' },
        { kind: 'continuity', field: 'ending', quote: 'Harbor lit', reason: 'The lamps must stay dark.', replacement: 'We arrive safely in darkness.' }
      ] };
      return { setback0: 'A made-up reference', ending: 'lamps must stay dark' };
    } }, 'Check continuity.', { crew: 'team' });
  const route = base + '/revisions/' + request.sourceId + '/story';
  await post(route, { scopeId: request.scopeId, requestId: randomUUID(), intent: 'writing',
    direction: 'The lamps must stay dark.', manifestSha256: webBuildFingerprint(build) });
  await run(1);
  const support = JSON.parse(requests.at(-1).messages[1].content);
  assert.deepEqual(support.checkOutcomes, ['setback0', 'ending']);
  assert.doesNotMatch(JSON.stringify(support), /Check the choice|arrive safely|Verify the consequence/u);
  const report = store.missions.clueReport(project, request.sourceId, null, 'writing');
  assert.deepEqual(report.suggestions.map(item => item.field), ['ending']);
  assert.match(await page(route), /Compare with “lamps must stay dark”/u);
});

test('YOLO clue review pins each request and rejects malformed or interrupted readings without replacing the last report', async t => {
  let behavior = 'normal';
  const app = await noteOnGame(t, { story: clueStory, clues: r => {
    const reply = clueReader(r);
    if (behavior === 'invalid') return { ...reply, unknown: true };
    if (behavior === 'changed') app.change();
    if (behavior === 'cue' && reply.sound) return { ...reply, sound: 'bell\n' };
    if (reply.action) return { ...reply, action: '  ' + reply.action + '\t' };
    if (reply.reason) {
      if (behavior === 'pick') return { ...reply, pick: reply.pick + ' ' };
      if (behavior === 'control') return { ...reply, reason: 'Look\nhere' };
      if (behavior === 'blank') return { ...reply, reason: ' \r\n' };
      if (behavior === 'long') return { ...reply, reason: 'A'.repeat(400) + '\n' };
      return { ...reply, reason: 'The reef is dangerous.\r\n' };
    }
    return reply;
  } }, 'Clarify the light.', { crew: 'team' });
  const { base, build, project, store, request, post, send, run } = app;
  const route = base + '/revisions/' + request.sourceId + '/story';
  const review = { scopeId: request.scopeId, requestId: randomUUID(), intent: 'clues', manifestSha256: webBuildFingerprint(build) };
  for (const bad of [{ scopeId: randomUUID() }, { manifestSha256: '0'.repeat(64) }, { requestId: '' }]) {
    assert.equal((await send(route, { ...review, ...bad })).status, 409);
  }
  const initial = await post(route, review);
  assert.equal(await post(route, review), initial);
  await run(1);
  const first = initial.split('/').at(-1);
  assert.equal(JSON.parse(store.missions.details(project, first).tasks[0].input).specialistModel.digest, 'f'.repeat(64));
  assert.equal(store.missions.clueReport(project, request.sourceId)?.missionId, first);
  assert.equal(store.missions.clueReport(randomUUID(), request.sourceId), undefined);
  const firstDecision = store.missions.clueReport(project, request.sourceId).decisions[0];
  assert.equal(firstDecision.action, 'Look for <land>.');
  assert.equal(firstDecision.readings[0].reason, 'The reef is dangerous.');
  for (behavior of ['invalid','cue','pick','control','blank','long','changed']) {
    const path = await post(route, { ...review, requestId: randomUUID() });
    await run(1);
    const id = path.split('/').at(-1);
    const task = store.missions.details(project, id).tasks[0];
    assert.equal(task.run_state, 'failed', task.answer);
    assert.equal(store.missions.clueReport(project, request.sourceId, id), undefined);
    assert.equal(store.missions.clueReport(project, request.sourceId).missionId, first);
  }
});

test('Phone clue review runs alongside route tests, swaps outcomes and starts the revision with a clean record',
  { skip: !executable }, async t => {
    const { base, project, store, request, origin, cookie, run } = await noteOnGame(t, { story: clueStory, clues: clueReader },
      'Clarify the lantern.', { crew: 'team', phone: 'yes', reviewClues: 'yes' });
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    page.setDefaultTimeout(6000);
    await page.goto(origin + '/studio/idea?starter=tide');
    const option = page.locator('[name=reviewClues]');
    assert.ok(await option.isVisible());
    await page.locator('[name=sceneTeam]').check();
    assert.ok(await page.locator('[name=turningPointModel]').isVisible());
    assert.equal(await option.isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('[name=crew]').selectOption('solo');
    assert.equal(await page.locator('[name=finaleDirection]').isVisible(), false);
    assert.equal(await option.isVisible(), false);
    await page.goto(origin + base + '/revisions/' + request.sourceId + '/story');
    await page.getByText('4 spots to review').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByText('Decision 1 · check').tap();
    const player = page.frameLocator('iframe[title="Playable draft"]');
    await page.locator('[data-try="1"]').tap();
    await player.getByText(story.turns[1].scene).waitFor();
    await player.getByRole('button', { name: story.turns[1].mistake, exact: true }).tap();
    assert.equal(await player.locator('#feedback').textContent(), story.turns[1].setback);
    await player.getByRole('button', { name: story.turns[1].advance, exact: true }).tap();
    assert.equal(await player.locator('#scene').textContent(), story.turns[2].scene);
    assert.equal(await page.locator('#clues button').isDisabled(), false);
    await page.getByRole('link', { name: 'Edit decision 2' }).press('Enter');
    await page.waitForURL('**/story#decision-2');
    await page.locator('[name=theme]').selectOption('ridge');
    await player.getByText(story.turns[1].scene).waitFor();
    await page.locator('[data-swap="0"]').press('Enter');
    await player.getByRole('button', { name: story.turns[0].mistake, exact: true }).tap();
    await player.getByText(story.turns[1].scene).waitFor();
    assert.equal(await page.locator('[name=advance0]').inputValue(), story.turns[0].mistake);
    assert.equal(await page.locator('[name=mistake0]').inputValue(), story.turns[0].advance);
    assert.ok(await page.locator('#clues button').isDisabled());
    const ending = page.locator('[name=ending]');
    await ending.fill('The lantern');
    await player.getByText('The lantern', { exact: true }).waitFor();
    assert.equal(await ending.evaluate(el => el === document.activeElement), true);
    await ending.press('End');
    await page.keyboard.type(' is lit.');
    await player.getByText('The lantern is lit.', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'Save options' }).press('Enter');
    await page.waitForURL('**/story#ending');
    await page.getByText('Save and play revision').tap();
    await page.waitForURL('**/canvas?revision=*');
    const next = new URL(page.url()).searchParams.get('revision');
    assert.equal(store.missions.clueReport(project, next), undefined);
    assert.equal(store.missions.clueReport(project, request.sourceId).count, 4);
    await page.goto(origin + base + '/revisions/' + next + '/story');
    await page.locator('#clues button').tap();
    await page.waitForURL('**/missions/*');
    await run(1);
    assert.equal(store.missions.clueReport(project, next)?.decisions[0].finding, 'match');
  });

async function playerGame(t, settings) {
  const app = await noteOnGame(t, settings, 'Play it without hints.', { crew: 'team', phone: 'yes' });
  const qa = app.base + '/workbench/browser-qa';
  const revisionId = app.request.sourceId;
  const fields = { intent: 'player', profile: 'phone', requestId: randomUUID(), revisionId, scopeId: app.request.scopeId,
    manifestSha256: webBuildFingerprint(app.build), limit: '7', model: 'studio' };
  const task = path => app.store.missions.details(app.project, path.split('/').at(-1)).tasks[0];
  const reports = () => app.store.browserQaJobs.list(app.project, revisionId);
  return { ...app, qa, fields, task, reports };
}

test('Agent player sees only the current clue, recovers from a mistake and proves the win without another model call',
  { skip: !executable }, async t => {
    const seen = [];
    const { qa, fields, task, run, page, send, post, reports, base, change } = await playerGame(t, { story, pick(state) {
      seen.push(state);
      return { choice: state.choices.find(item => item.text.startsWith(state.previous.length ? 'Safe' : 'Unsafe')).number };
    } });
    assert.match(await page(base + '/canvas'), /#agent-player/u);
    assert.match(await page(qa), /Queue agent playtest/u);
    assert.equal((await send(qa, { ...fields, limit: '200' })).status, 400);
    assert.equal((await send(qa, { ...fields, manifestSha256: '0'.repeat(64) })).status, 409);
    const mission = await post(qa, fields);
    assert.equal(await post(qa, fields), mission);
    assert.equal((await send(qa, { ...fields, profile: 'desktop' })).status, 409);
    await run(1);
    const result = task(mission);
    assert.equal(result.browser_qa_outcome, 'passed', JSON.stringify([result.answer, result.last_error, result.player_trace]));
    assert.equal(seen.length, 4);
    assert.match(JSON.stringify(seen[0]), /Foam marks the reef/u);
    assert.doesNotMatch(JSON.stringify(seen[0]), /Lost a light|gust hits|Harbor lit|action|other|advance|mistake|<script|#turn/u);
    assert.match(JSON.stringify(seen[1]), /Lost a light/u);
    assert.deepEqual(JSON.parse(result.player_trace).moves.map(move => move.picked), ['Unsafe course 0', 'Safe course 0', 'Safe course 1', 'Safe course 2']);
    assert.match(await page(mission), /What the player saw/u);
    const [report] = reports();
    assert.equal(report.id, result.delivery_id);
    assert.equal(report.steps.filter(step => step.operation === 'tap').length, 4);
    assert.equal(report.playerModel.digest, 'f'.repeat(64));
    assert.match(await page(qa), /Independent replay/u);
    const stale = await post(qa, { ...fields, requestId: randomUUID() });
    change();
    await run(1);
    assert.equal(task(stale).run_state, 'failed');
    assert.equal(seen.length, 4);
  });

test('Agent player keeps losses and invalid replies out of QA reports', { skip: !executable }, async t => {
  let invalid = false;
  const { qa, fields, task, run, page, post, reports } = await playerGame(t, { story, pick(state) {
    return invalid ? { choice: 1, selector: '#reset' } : { choice: state.choices.find(item => item.text.startsWith('Unsafe')).number };
  } });
  const before = reports();
  const mission = await post(qa, fields);
  await run(1);
  assert.equal(JSON.parse(task(mission).player_trace).moves.length, 2);
  assert.match(await page(mission), /Out of chances/u);
  assert.match(await page(mission), /No QA verdict/u);
  invalid = true;
  const rejected = await post(qa, { ...fields, requestId: randomUUID() });
  await run(1);
  assert.equal(JSON.parse(task(rejected).player_trace).moves.length, 0);
  assert.deepEqual(reports(), before);
});

test('Agent player can remember one defeat and record only the independently replayed route', { skip: !executable }, async t => {
  const decisions = [];
  const { qa, fields, task, run, page, post, reports } = await playerGame(t, { story, record: recordTests, pick(state) {
    decisions.push(state);
    return { choice: state.choices.find(item => item.text.startsWith(state.previous.length < 2 ? 'Unsafe' : 'Safe')).number };
  } });
  const mission = await post(qa, { ...fields, retry: 'yes', ...(recordTests && { record: 'yes' }) });
  await run(1);
  assert.equal(task(mission).browser_qa_outcome, 'passed', task(mission).answer);
  assert.equal(decisions.length, 5);
  assert.equal(decisions[2].lostChanceWith, 'Unsafe course 0');
  assert.match(await page(mission), /First attempt · Out of chances in 2 moves/u);
  const [report] = reports();
  assert.equal(report.steps.filter(step => step.operation === 'tap').length, 3);
  assert.doesNotMatch(JSON.stringify(report.steps), /Unsafe|reset/u);
  if (recordTests) assert.equal(report.clip?.width, 390, report.recordingError);
});

test('Agent player checks its authority again when a delayed replay control becomes available', async () => {
  let reads = 0, paused = false;
  const frame = { async evaluate() {
    paused = ++reads === 2;
    return { status: paused ? '1' : '0', controls: [{ selector: '#action', text: 'Row' }] };
  } };
  const step = { selector: '#action', operation: 'tap', playerCheck: { goalId: '#moves', button: 'Row', before: '1' } };
  await assert.rejects(checkPlayerStep(frame, step, () => {
    if (paused) throw new Error('Paused during replay');
  }), /Paused during replay/u);
  assert.equal(reads, 2);
});

test('Agent player stops when paused mid-decision and refuses approval under a replaced scope', { skip: !executable }, async t => {
  let mission, calls = 0;
  const { store, project, fields, qa, send, post, run, task, worker } = await playerGame(t, { story, pick() {
    calls++;
    store.missions.setPaused(project, mission.split('/').at(-1), true);
    return { choice: 1 };
  } });
  mission = await post(qa, fields);
  await run(1);
  assert.equal(calls, 1);
  assert.equal(task(mission).browser_qa_outcome, null);
  const current = store.missions.scope(project);
  const config = { workspace: current.workspace, mode: 'mission', agentIds: current.agents, actions: current.actions };
  store.missions.saveScope(project, config);
  const request = { ...fields, requestId: randomUUID(), scopeId: store.missions.scope(project).id };
  const draft = await post(qa, request);
  const details = store.missions.details(project, draft.split('/').at(-1));
  assert.equal(details.state, 'draft');
  assert.equal(await worker.tick(), false);
  store.missions.saveScope(project, { ...config, actions: ['test'] });
  assert.equal((await send(draft + '/authorize', { mode: 'mission', reviewed: details.reviewKey })).status, 409);
  assert.equal((await send(qa, { ...request, scopeId: store.missions.scope(project).id })).status, 409);
  assert.equal(calls, 1);
});

test('Agent player waits for approval and discards a choice after the control changes', { skip: !executable }, async t => {
  let calls = 0;
  const { store, project, qa, fields, worker, post, run, task } = await playerGame(t, {
    html: game.replace('</script>', 'setInterval(() => document.querySelector("#action").textContent = "Row " + performance.now(), 80);</script>'),
    async pick() {
      calls++;
      await new Promise(resolve => setTimeout(resolve, 350));
      return { choice: 1 };
    }
  });
  const current = store.missions.scope(project);
  store.missions.saveScope(project, { workspace: current.workspace, mode: 'mission', agentIds: current.agents, actions: current.actions });
  const path = await post(qa, { ...fields, scopeId: store.missions.scope(project).id, objective: 'Row once', goalId: '#moves', goalText: '1' });
  assert.equal(await worker.tick(), false);
  assert.equal(calls, 0);
  const reviewed = store.missions.details(project, path.split('/').at(-1)).reviewKey;
  await post(path + '/authorize', { mode: 'mission', reviewed });
  await run(1);
  assert.equal(calls, 1);
  const trace = JSON.parse(task(path).player_trace);
  assert.match(trace.reason, /screen changed/u);
  assert.equal(trace.moves.length, 0);
  assert.equal(task(path).browser_qa_outcome, null);
});

const playerModel = process.env.GAMEBRAIN_TEST_LIVE_PLAYER_MODEL;
async function customPlayer(t, live) {
  const seen = [];
  const { qa, fields, task, run, send, post, reports, page } = await playerGame(t, {
    html: game.replace('<body>', '<body><p hidden>Hidden clue</p><button disabled id="skip">Skip</button><p style="opacity:0">Invisible</p>')
      .replace('>Row</button>', '>Row<span style="opacity:0">Hidden button hint</span></button>')
      .replace('>0</output>', '>0<span style="position:fixed;left:-900px">Hidden score</span></output>')
      .replace('count.textContent = Number(count.textContent) + 1', 'setTimeout(() => count.textContent = Number(count.firstChild.data) + 1, 225)'),
    repairModel: live, pick(state) { seen.push(state); return { choice: 1 }; }
  });
  assert.match(await page(qa), /Exact winning text/u);
  const test = { ...fields, profile: 'desktop', objective: 'Click Row three times in a row.', goalId: '#moves', goalText: '3',
    limit: '3', model: live ? 'developer' : 'studio' };
  assert.equal((await send(qa, { ...test, goalId: '#moves, #action' })).status, 400);
  const mission = await post(qa, test);
  await run(1);
  const result = task(mission);
  assert.equal(result.browser_qa_outcome, 'passed', JSON.stringify([result.answer, result.last_error, result.player_trace]));
  assert.equal(reports()[0].steps.filter(step => step.operation === 'click').length, 3);
  if (live) return t.diagnostic(live + ' · ' + result.player_trace);
  assert.deepEqual(seen.map(state => state.status), ['0', '1', '2']);
  assert.doesNotMatch(JSON.stringify(seen), /Hidden|Invisible|Skip|#action/u);
  const limited = await post(qa, { ...test, goalText: '4', requestId: randomUUID() });
  await run(1);
  assert.match(task(limited).player_trace, /Move limit reached/u);
  assert.equal(task(limited).browser_qa_outcome, null);
  const already = await post(qa, { ...test, goalText: '0', requestId: randomUUID() });
  await run(1);
  assert.match(task(already).player_trace, /already visible/u);
  assert.equal(seen.length, 6);
}
test('Agent player can use a custom game goal and skips hidden text and disabled controls', { skip: !executable }, t => customPlayer(t));
test('Installed local model plays a custom game in Chromium', { skip: !executable || !playerModel }, t => customPlayer(t, playerModel));

test('Improve from playtest transfers setbacks to the team, edits one decision and runs a fresh blind comparison',
  { skip: !executable }, async t => {
    const decision = { ...story.turns[1], scene: 'A gust hits. Turn the lantern out of the wind.' };
    const app = await playerGame(t, { story, patches: [{ scene: story.turns[1].scene }, { scene: decision.scene }], pick(state) {
      const wrong = state.screen.includes(story.turns[1].scene);
      return { choice: state.choices.find(c => c.text.startsWith(wrong ? 'Unsafe' : 'Safe')).number };
    } });
    const { project, fields, qa, task, run, page, post, send, base, store, requests, builds } = app;
    const initial = await post(qa, fields);
    await run(1);
    const lost = task(initial);
    assert.equal(lost.browser_qa_outcome, null);
    const path = qa + '/' + lost.delivery_id + '/improve';
    assert.ok((await page(initial)).includes(path));
    const ui = await page(path);
    assert.match(ui, /value="clue2" selected/u);
    assert.match(ui, /Unsafe course 1/u);
    const ask = base + '/conversation/question/handoff/' + lost.id;
    assert.match(await page(ask), /role-playability-specialist" value="yes" checked/u);
    assert.match(await page(ask), /role-gameplay-designer" value="yes" checked/u);
    assert.match(await page(ask), /Moves shared with the team/u);
    const question = await post(ask, { requestId: randomUUID(), scopeId: fields.scopeId,
      'role-playability-specialist': 'yes', question: 'Where did we lose the player?' });
    await run(1);
    const evidence = JSON.parse(requests.at(-1).messages[1].content).playtest;
    assert.equal(evidence.result.replay, null);
    assert.equal(evidence.result.setbacks, 2);
    assert.equal(evidence.attempts[0][1].consequence, story.turns[1].setback);
    assert.equal(task(question).run_state, 'completed');
    const edit = { action: 'edit', scopeId: fields.scopeId, manifestSha256: fields.manifestSha256,
      requestId: randomUUID(), model: 'studio', direction: 'Clarify the wind clue.', target: 'clue2' };
    assert.equal((await send(path, { ...edit, target: 'turn8' })).status, 400);
    assert.equal((await send(path, { ...edit, manifestSha256: 'a'.repeat(64) })).status, 409);
    const improvement = await post(path, edit);
    assert.equal(await post(path, edit), improvement);
    assert.equal((await send(path, { ...edit, direction: 'Something else' })).status, 409);
    const mission = () => store.missions.details(project, improvement.split('/').at(-1));
    assert.deepEqual(mission().tasks.map(item => item.action), ['plan', 'plan', 'build', 'test', 'test', 'test']);
    assert.doesNotMatch(await page(improvement), /prototype\/null/u);
    const start = requests.length;
    await run(6);
    const result = mission();
    assert.ok(result.complete, JSON.stringify(result.tasks.map(t => [t.answer, t.last_error])));
    assert.deepEqual(result.tasks.slice(-3).map(item => item.browser_qa_outcome), ['passed', 'passed', 'passed']);
    for (const handoff of requests.slice(start, start + 2)) {
      assert.deepEqual(JSON.parse(handoff.messages[1].content).playtest, evidence);
    }
    const developer = requests[start + 2].messages[1].content;
    assert.match(developer, /Recorded playtest/u);
    assert.match(developer, /Unsafe course 1/u);
    assert.match(developer, /Clarify the wind clue/u);
    assert.equal(requests.length, start + 7);
    assert.match(requests[start + 3].messages[1].content, /copied the original/u);
    assert.match(store.revisionWebBuild(project, result.prototype.revisionId).build.modelTrial.edit.unchangedPromptSha256, /^[0-9a-f]{64}$/u);
    const fresh = requests[start + 4].messages[1].content;
    assert.deepEqual(JSON.parse(fresh).previous, []);
    assert.doesNotMatch(fresh, /Unsafe course 1|Clarify the wind|Recorded playtest|Lost a light/u);
    const html = await page(improvement);
    assert.match(html, /Compare player runs/u);
    assert.match(html, /2 setbacks/u);
    assert.match(html, /0 setbacks/u);
    assert.match(html, /No QA verdict/u);
    assert.match(html, /Replay passed/u);
    const gameAt = id => readFile(join(builds, store.revisionWebBuild(project, id).build.id, 'index.html'), 'utf8');
    assert.equal(await gameAt(fields.revisionId), storyGame(story));
    const updated = structuredClone(story);
    updated.turns[1] = decision;
    assert.equal(await gameAt(result.prototype.revisionId), storyGame(updated));
    assert.equal(store.browserQaJobs.list(project, result.prototype.revisionId).length, 3);
    const repeat = { ...edit, requestId: randomUUID(), action: 'repeat', revisionId: result.prototype.revisionId,
      goalText: 'Anything', profile: 'desktop', limit: '100' };
    assert.equal((await send(path, { ...repeat, revisionId: fields.revisionId })).status, 409);
    const compared = await post(path, repeat);
    assert.equal(await post(path, repeat), compared);
    const approved = JSON.parse(task(compared).input).browserQa;
    assert.equal(approved.profile, 'phone');
    assert.deepEqual(approved.player, JSON.parse(lost.input).browserQa.player);
    await run(1);
    assert.equal(task(compared).browser_qa_outcome, 'passed');
    assert.match(await page(compared), /Compare player runs/u);
  });

test('Improve from playtest respects approval, scope and model identity for a private code change', { skip: !executable }, async t => {
  const patch = { before: '>Row</button>', after: '>Paddle</button>', summary: 'Clarify the action.', check: 'Read the new label.' };
  const { qa, fields, post, page, project, store, run, send, task, worker, requests, change } =
    await playerGame(t, { patches: [patch], pick: () => ({ choice: 1 }) });
  const first = await post(qa, { ...fields, profile: 'desktop', objective: 'Reach two moves.', goalId: '#moves', goalText: '2' });
  await run(1);
  const path = qa + '/' + task(first).delivery_id + '/improve';
  const prior = store.missions.scope(project);
  store.missions.saveScope(project, { workspace: prior.workspace, mode: 'mission', agentIds: prior.agents, actions: prior.actions });
  const edit = { scopeId: fields.scopeId, manifestSha256: fields.manifestSha256, requestId: randomUUID(),
    action: 'edit', target: 'code', direction: 'Use Paddle on the main button.', model: 'studio' };
  assert.equal((await send(path, edit)).status, 409);
  edit.scopeId = store.missions.scope(project).id;
  assert.match(await page(path), /Review revision and retest/u);
  const count = requests.length;
  const mission = await post(path, edit);
  const details = () => store.missions.details(project, mission.split('/').at(-1));
  assert.equal(await worker.tick(), false);
  assert.equal(requests.length, count);
  await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await run(5);
  const result = details();
  assert.ok(result.complete, JSON.stringify(result.tasks.map(item => [item.answer, item.last_error])));
  assert.deepEqual(result.tasks.slice(-2).map(item => JSON.parse(item.input).browserQa.profile), ['phone', 'desktop']);
  assert.equal(result.tasks.at(-1).browser_qa_outcome, 'passed');
  const state = JSON.parse(requests.at(-2).messages[1].content);
  assert.deepEqual(state.previous, []);
  assert.equal(state.choices[0].text, 'Paddle');
  change();
  assert.equal((await send(path, { ...edit, requestId: randomUUID() })).status, 409);
  assert.equal((await send(path, { ...edit, action: 'repeat', requestId: randomUUID(), revisionId: result.prototype.revisionId })).status, 409);
});

test('Canvas questions give the specialist verified playtest summaries for the noted game', { skip: !executable }, async t => {
  const { store, project, base, note, request, run, post, page, requests } = await noteOnGame(t,
    { story }, 'Could the second decision be fairer?', { crew: 'team', phone: 'yes' });
  const path = await post(base + '/conversation/question/brief/' + note, { scopeId: request.scopeId,
    requestId: randomUUID(), 'role-qa-playtest-lead': 'yes', question: 'What has been checked?' });
  const reports = store.browserQaJobs.list(project, request.sourceId);
  const overview = await page(path);
  for (const report of reports) assert.ok(overview.includes('#report-' + report.id));
  await run(1);
  const { canvasReference } = JSON.parse(requests.at(-1).messages[1].content);
  assert.match(await page(base + '/canvas'), /victory passed · setbacks passed/u);
  assert.match(requests.at(-1).messages[0].content, /only their recorded checks/u);
  assert.equal(canvasReference.revisionId, request.sourceId);
  assert.match(canvasReference.evidence, /Browser results · victory passed, setbacks passed/u);
  assert.deepEqual(canvasReference.tests.map(test => [test.storyRun, test.outcome]), [['victory', 'passed'], ['setbacks', 'passed']]);
  assert.ok(canvasReference.tests.every(test => !test.steps && !test.clip && test.passed > 0));
});

test('the developer can score the clues, targeted story changes preserve the owner’s cue and silent games stay portable', async t => {
  assert.doesNotMatch(storyGame(story), /AudioContext/u);
  assert.throws(() => storyGame({ ...story, endingSound: 'constructor' }), /sound cue/u);
  const scored = structuredClone(story);
  scored.turns[0].sound = 'wave';
  scored.endingSound = 'bell';
  const decision = { ...story.turns[0], advance: 'Stay near shore', sound: 'knock' };
  const { project, store, run, post, request, path, requests, builds, build } =
    await noteOnGame(t, { story: scored, patches: [{ decision }] }, 'Keep the ferry close to shore.');
  const schema = requests[0].format.properties;
  assert.deepEqual(schema.turns.items.properties.sound.enum, Object.keys(storySounds));
  for (const [key,max] of Object.entries({scene:165,advance:64,mistake:64,setback:110})) {
    assert.deepEqual(schema.turns.items.properties[key],{type:'string',minLength:1,maxLength:max});
  }
  assert.match(requests[0].messages[1].content,/two to four words/);
  assert.deepEqual(schema.endingSound.enum, Object.keys(storySounds));
  assert.equal(await readFile(join(builds, build.id, 'index.html'), 'utf8'), storyGame(scored));
  await post(path, { ...request, target: 'turn1' });
  await run(1);
  const next = store.revisionWebBuild(project, store.latestRevision(project).id).build;
  scored.turns[0].advance = decision.advance;
  assert.equal(await readFile(join(builds, next.id, 'index.html'), 'utf8'), storyGame(scored));
});

test('offline story audio produces nine distinct non-clipping cues, replay, mute and silence after loss',
  { skip: !executable }, async t => {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable, chromiumSandbox: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 320, height: 718 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5500);
    const game = structuredClone(story);
    game.turns[0].sound = 'bell';
    game.turns[2].sound = 'two-bells';
    game.endingSound = 'knock';
    await page.setContent(storyGame(game));
    const rendered = await page.evaluate(async ids => {
      const results = [];
      for (const id of ids) {
        const ctx = new OfflineAudioContext(1, 48000 * 4, 48000);
        createStoryAudio(ctx).play(id);
        const wave = (await ctx.startRendering()).getChannelData(0);
        let peak = 0, energy = 0;
        for (const sample of wave) {
          peak = Math.max(peak, Math.abs(sample));
          energy += sample ** 2;
        }
        const rms = from => Math.sqrt(wave.slice(from, from+960).reduce((sum,n)=>sum+n*n,0) / 960);
        results.push({ id, peak, energy: Math.round(energy * 100), attacks: [rms(1400),rms(36200),rms(37880)] });
      }
      return results;
    }, Object.keys(storySounds));
    const [one, gap, two] = rendered.find(item => item.id === 'two-bells').attacks;
    assert.ok(one > .05 && two > .05 && gap < two / 6);
    assert.equal(rendered[0].peak, 0);
    assert.equal(new Set(rendered.map(result => result.energy)).size, rendered.length);
    for (const { id, peak } of rendered.slice(1)) assert.ok(peak > .04 && peak < 1, id + ' peak ' + peak);
    const toggle = page.locator('#sound'), replay = page.locator('#replay');
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    assert.ok(await replay.isHidden());
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    await replay.click();
    const move = name => page.getByRole('button', { name, exact: true }).click();
    await move('Safe course 0');
    assert.ok(await replay.isHidden());
    await move('Safe course 1');
    await replay.click();
    await move('Safe course 2');
    await replay.click();
    await page.locator('#reset').click();
    await move('Unsafe course 0');
    await move('Unsafe course 0');
    assert.ok(await replay.isHidden());
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
    assert.deepEqual(errors, []);
  });

test('Canvas edits use the exact noted game, even with newer versions, and preserve every other decision', async t => {
  const ending = 'Three lights return to <shore>.';
  const decision = { ...story.turns[1], advance: 'Shield the lantern' };
  const { project, base, store, run, send, page, post, request, path, requests, builds, build } =
    await noteOnGame(t, { story, patches: [{ decision }, { ending }] }, 'Bring the ferry home.', { crew: 'team' });
  assert.match(await page(base), /Revise this game/u);
  assert.match(await page(base + '/canvas'), /Revise this game/u);
  assert.match(await page(path), /The harbor lies due east/u);
  for (const changes of [{ target: 'turn4' }, { target: 'code' }, { style: 'custom' }, { sourceId: randomUUID() },
    { sourceSha256: 'a'.repeat(64) }]) assert.ok([400, 409].includes((await send(path, { ...request, ...changes })).status));
  const first = { ...request, crew: 'team', target: 'turn2' };
  const mission = await post(path, first);
  assert.equal(await post(path, first), mission);
  assert.equal((await send(path, request)).status, 409);
  await run(3);
  const gameAt = async id => readFile(join(builds, store.revisionWebBuild(project, id).build.id, 'index.html'), 'utf8');
  const changed = structuredClone(story);
  changed.turns[1] = decision;
  assert.equal(await gameAt(store.latestRevision(project).id), storyGame(changed));
  const prompt = requests.at(-1).messages[1].content;
  for (const advice of requests.slice(-3, -1)) assert.ok(advice.messages[1].content.includes('A gust hits the lantern.'));
  assert.deepEqual(JSON.parse(prompt.split('\n')[1]), story);
  assert.ok(prompt.includes('Specialist handoff') && prompt.includes('Decision 2'));
  const path2 = await post(path, { ...request, requestId: randomUUID() });
  await run(1);
  const newId = store.latestRevision(project).id;
  const { modelTrial } = store.revisionWebBuild(project, newId).build;
  assert.equal(modelTrial.edit.revisionId, request.sourceId);
  assert.equal(modelTrial.edit.sourceSha256, build.files[0].sha256);
  assert.equal(await gameAt(newId), storyGame({ ...story, ending }));
  assert.equal(await gameAt(request.sourceId), storyGame(story));
  const history = await page(path2);
  assert.match(history, /Compare story change/u);
  assert.match(history, /Three lights return to &lt;shore&gt;/u);
  assert.match(history, /Play original game/u);
  assert.equal(store.projectDetails(project).revisions.length, 3);
  assert.equal(store.projects()[0].release_id, null);
});

test('Canvas edit rejects unchanged results, extra fields and a file changed during generation', async t => {
  let file;
  const { store, run, project, build, builds, post, request, path, send, base, note } =
    await noteOnGame(t, { story, patches: [{ ending: story.ending }, { ending: 'Moonrise', title: 'Other' }, { ending: 'Moonrise' }],
      duringRepair: async () => { if (file) await writeFile(file, 'changed'); } }, 'Give it a new ending.');
  const other = store.startIdea({ ...request, title: 'Another game', brief: 'A puzzle', description: 'Try it', creator: 'Tester' });
  assert.equal((await send('/studio/projects/' + other.projectId + '/prototype/' + note)).status, 404);
  const unsupported = randomUUID();
  await post(base + '/canvas', { id: unsupported, source: 'revision', revisionId: request.sourceId, brief: 'A note' });
  assert.equal((await send(base + '/prototype/' + unsupported, request)).status, 409);
  for (const reason of [/unchanged/u, /selected part/u, /changed/u]) {
    const target = await post(path, { ...request, requestId: randomUUID() });
    if (reason.source === 'changed') file = join(builds, build.id, 'index.html');
    await run(1);
    const details = store.missions.details(project, target.split('/').at(-1));
    assert.equal(details.tasks[0].run_state, 'failed');
    assert.match(details.tasks[0].answer, reason);
    assert.equal(store.projectDetails(project).revisions.length, 1);
  }
});

test('Canvas edit changes one matching snippet in a generated HTML game and tests the private copy', async t => {
  const patch = { before: '>Row</button>', after: '>Paddle</button>', summary: 'Rename the action.', check: 'Read the new label.' };
  const phone = executable ? { phone: 'yes' } : {};
  const { build, project, store, requests, builds, post, page, request, path, run } =
    await noteOnGame(t, { patches: [patch] }, 'Rename Row to Paddle.', phone);
  const mission = await post(path, { ...request, ...phone, ...(executable && { checks: 'expect text #action | Paddle' }) });
  await run(executable ? 2 : 1);
  assert.ok(requests.at(-1).messages[1].content.includes(game));
  const latest = store.latestRevision(project);
  const copy = store.revisionWebBuild(project, latest.id).build;
  assert.equal(await readFile(join(builds, build.id, 'index.html'), 'utf8'), game);
  assert.equal(await readFile(join(builds, copy.id, 'index.html'), 'utf8'), game.replace(patch.before, patch.after));
  assert.match(await page(mission), /Inspect replacement on line/u);
  if (executable) assert.equal(store.browserQaJobs.list(project, latest.id)[0].outcome, 'passed');
});

test('Installed Ollama edits only the ending of a saved game from a Canvas note', { skip: !realModel }, async t => {
  const { project, store, run, post, request, path, builds } = await noteOnGame(t, { story, repairModel: realModel },
    'End with the three lanterns reflecting in the water, in one short sentence.', executable ? { phone: 'yes' } : {});
  const mission = await post(path, { ...request, model: 'developer', ...(executable && { phone: 'yes' }) });
  await run(executable ? 3 : 1);
  const details = store.missions.details(project, mission.split('/').at(-1));
  assert.equal(details.complete, true, JSON.stringify(details.tasks.map(task => task.answer)));
  const { build } = store.revisionWebBuild(project, details.prototype.revisionId);
  const change = JSON.parse(details.tasks[0].prototype_change);
  assert.notEqual(change.after, story.ending);
  assert.equal(await readFile(join(builds, build.id, 'index.html'), 'utf8'), storyGame({ ...story, ending: change.after }));
  t.diagnostic('New ending · ' + change.after);
});

test('Phone creator posts a note, reviews an edit mission, approves, then plays the tested revision', { skip: !executable }, async t => {
  const ending = 'One lantern for every crossing.';
  const { origin, cookie, run, store, post, fields, worker } = await studio(t, { story, patches: [{ ending }] });
  const initial = await post('/studio/idea', { ...fields, style: 'story', phone: 'yes' });
  const project = initial.split('/')[3];
  const first = store.missions.details(project, initial.split('/').at(-1));
  await post(initial + '/authorize', { mode: 'mission', reviewed: first.reviewKey });
  await run(3);
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: executable });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  const [name, value] = cookie.split('=');
  await page.context().addCookies([{ name, value, url: origin }]);
  await page.goto(origin + '/studio/projects/' + project + '/canvas');
  await page.locator('.lc-queue [data-state]').filter({ hasText: /^Live$/u }).waitFor();
  await page.locator('#lc-text').fill('Give each crossing a lantern in the last line.');
  // Scrolling down from the game and tapping in a single action can
  // deliver a touch to the old viewport. Exercise one visible button.
  const postNote = page.getByRole('button', { name: 'Post to chat', exact: true });
  await postNote.scrollIntoViewIfNeeded();
  const bounds = await postNote.boundingBox();
  assert.ok(bounds && bounds.y >= 0 && Math.round(bounds.y + bounds.height) <= page.viewportSize().height);
  await postNote.tap();
  const opened = page.waitForEvent('popup', { timeout: 6500 });
  await page.locator('[data-result] a').tap({ timeout: 5500 });
  const form = await opened;
  form.setDefaultTimeout(6500);
  await form.getByRole('radio', { name: 'Decision 2' }).check();
  assert.equal(await form.locator('.edit-before:visible').count(), 1);
  assert.match(await form.locator('.edit-before:visible').textContent(), /A gust hits the lantern/u);
  await form.getByRole('radio', { name: 'Ending' }).check();
  assert.match(await form.locator('.edit-before:visible').textContent(), /Harbor lit/u);
  assert.equal(await form.locator('.idea-repair').isVisible(), false);
  assert.equal(await form.evaluate(() => document.body.scrollWidth), 390);
  await form.getByText('Review mission').tap();
  await form.getByText('Play source revision').waitFor({ state: 'attached' });
  assert.equal(await worker.tick(), false);
  await form.getByText('Approve mission and queue work').tap();
  await form.locator('form[action$="/pause"]').first().waitFor({ state: 'attached' });
  await run(3);
  await form.reload();
  await form.getByText('Play on Canvas').tap();
  const player = form.frameLocator('iframe.web-player');
  for (let i = 0; i < 3; i++) await player.getByRole('button', { name: 'Safe course ' + i, exact: true }).tap();
  assert.equal(await player.locator('#scene').textContent(), ending);
  const reports = store.browserQaJobs.list(project, store.latestRevision(project).id);
  assert.deepEqual(reports.map(r => [r.storyRun, r.outcome]), [['victory', 'passed'], ['setbacks', 'passed']]);
  assert.ok(reports[0].steps.some(s => s.selector === '#scene' && s.value === ending));
});

test('Illustrated games reject broken choices and treat model output as inert data', () => {
  const hostile = '</script><script>alert(1)</script>$&';
  const markup = storyGame({ ...story, title: hostile });
  assert.ok(!markup.includes(hostile));
  assert.equal(JSON.parse(markup.match(/application\/json">(.+)<\/script>/u)[1]).title, hostile);
  assert.throws(() => storyGame({ ...story, turns: [] }));
  assert.throws(() => storyGame({ ...story, turns: story.turns.map(turn => ({ ...turn, mistake: turn.advance })) }));
});

test('Story checks keep player text out of the commands, even for six decisions with multiline labels', () => {
  const label = 'Choose | turn\ntap #reset\n<script>🚢';
  const turns = [...story.turns, ...story.turns].map(turn => ({ ...turn, advance: label, scene: turn.scene + '🚢' }));
  const winning = storyChecks({ ...story, turns }, 'victory', 'phone');
  assert.equal(winning.filter(step => step.operation === 'tap').length, 6);
  assert.equal(winning.filter(step => step.operation === 'expect text' && step.value === label).length, 6);
  assert.ok(winning.every(step => !step.selector.includes(label) && !step.selector.includes('|')));
  assert.ok(!winning.some(step => step.operation === 'tap' && step.selector === '#reset'));
  assert.throws(() => storyChecks(story, 'invented', 'desktop'));
});

test('Phone-width Studio builds an illustrated game, detects defeat, restarts and reaches the ending on Canvas',
  { skip: !executable }, async t => {
    const { origin, cookie, run, store, send, requests } = await studio(t, { story });
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(6500);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + '/studio');
    await page.getByRole('link', { name: 'Start a game', exact: true }).tap();
    await page.getByRole('link', { name: 'Moon Ferry' }).tap();
    await page.waitForURL('**/studio/idea?starter=tide');
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    await page.getByText('Review mission').tap();
    await page.getByText('Approve mission and queue work').tap();
    await page.locator('form[action$="/pause"]').first().waitFor({ state: 'attached' });
    await run(5);
    await page.reload();
    await page.getByText('Play on Canvas').tap();
    const player = page.frameLocator('iframe.web-player');
    const move = label => player.getByRole('button', { name: label, exact: true }).tap();
    await move('Unsafe course 0');
    await move('Unsafe course 0');
    assert.equal(await player.locator('#turn').textContent(), 'Game over');
    await player.locator('#reset').tap();
    for (let i = 0; i < 3; i++) await move('Safe course ' + i);
    assert.equal(await player.locator('#scene').textContent(), 'Harbor lit');
    assert.equal(await player.locator('#moves').textContent(), '3');
    assert.equal(await player.locator('body').evaluate(body => body.scrollWidth <= body.clientWidth), true);
    const project = store.projects()[0].id;
    const reports = store.browserQaJobs.list(project, store.latestRevision(project).id);
    assert.deepEqual(reports.map(r => [r.storyRun, r.outcome]), [['victory', 'passed'], ['setbacks', 'passed']]);
    assert.equal(reports[0].steps.filter(s => s.operation === 'expect touch').length, 6);
    assert.ok(reports[0].steps.some(s => s.selector === '#scene' && s.value === story.ending));
    assert.equal(reports[1].steps.filter(s => s.selector === '#feedback' && s.value === 'Lost a light.').length, 3);
    assert.ok(reports[1].steps.some(s => s.value === 'Game over'));
    await page.locator('#lc-text').fill('Explore an ice cave under the harbor.');
    await page.getByText('Post as new brief').tap();
    await page.locator('[data-result] a').waitFor();
    const briefId = (await page.locator('[data-result] a').getAttribute('href')).split('/').at(-1);
    assert.equal(store.projectBrief(project, briefId).body, 'Explore an ice cave under the harbor.');
    assert.equal(await player.locator('#moves').textContent(), '3');
    const before = store.latestRevision(project).id;
    const editor = await page.getByText('Edit decisions').getAttribute('href');
    assert.equal((await send(editor, { sha256: '0'.repeat(64) })).status, 409);
    await page.goto(origin + editor);
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    await page.getByLabel('Scene and clue').first().fill('The tide is rising.');
    await page.getByLabel('Move that advances').first().fill('Cross at dawn');
    await page.getByLabel('Illustration').selectOption('ridge');
    await page.getByLabel('Sound for decision 1').selectOption('radio');
    await page.locator('[data-sound-picker]').first().getByRole('button', { name: 'Listen' }).tap();
    await page.getByLabel('Ending sound').selectOption('chime');
    await page.getByText('Save and play revision').tap();
    await page.waitForURL('**/canvas?revision=*');
    assert.equal(await player.locator('#scene').textContent(), 'The tide is rising.');
    await player.locator('#sound').tap();
    await player.locator('#replay').tap();
    await move('Cross at dawn');
    assert.equal(await player.locator('#moves').textContent(), '1');
    const after = store.latestRevision(project).id;
    assert.notEqual(before, after);
    const original = store.revisionWebBuild(project, before).build;
    const edited = store.revisionWebBuild(project, after).build;
    assert.equal(edited.storyEdit.revisionId, before);
    assert.equal(edited.storyEdit.sha256, original.files[0].sha256);
    assert.equal(edited.modelTrial, undefined);
    assert.deepEqual(store.browserQaJobs.list(project, after), []);
    const checks = await page.getByText('Test both endings').getAttribute('href');
    await page.goto(origin + checks);
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    assert.equal(await page.locator('#story-checks').count(), 1, (await page.locator('body').innerText()).slice(0, 400));
    await page.getByRole('combobox', { name: 'Playtest on' }).selectOption('desktop');
    await page.getByText('Review both playtests').tap();
    await page.getByText('Approve mission and queue work').tap();
    await page.locator('form[action$="/pause"]').first().waitFor({ state: 'attached' });
    await run(2);
    const retests = store.browserQaJobs.list(project, after);
    assert.deepEqual(retests.map(r => [r.profile, r.outcome]), [['desktop', 'passed'], ['desktop', 'passed']]);
    assert.ok(retests[0].steps.some(s => s.value === 'Cross at dawn'));
    assert.equal(retests[0].manifestSha256, webBuildFingerprint(edited));
    assert.deepEqual(store.browserQaJobs.list(project, before), reports);
    await page.goto(origin + checks);
    await page.getByText('Winning route passed', { exact: false }).waitFor();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    assert.equal(requests.length, 3);
    await page.goto(origin + editor);
    assert.equal(await page.getByLabel('Scene and clue').first().inputValue(), story.turns[0].scene);
    assert.equal(store.projects()[0].release_id, null);
  });

test('Failed phone QA records a finding and keeps the exact private build available for inspection', { skip: !executable }, async t => {
  const { store, post, page, fields, run } = await studio(t, { html: game.replace('count.textContent = 0', 'count.textContent = 2') });
  const path = await post('/studio/idea', { ...fields, phone: 'yes', action: 'yolo' });
  const project = path.split('/')[3];
  await run(2);
  const done = store.missions.details(project, path.split('/').at(-1));
  const report = store.browserQaJobs.get(project, done.tasks[1].delivery_id);
  assert.equal(report.outcome, 'failed');
  assert.equal(report.passed, 6);
  const ready = await page(path);
  assert.match(ready, /A browser check failed/u);
  assert.ok(ready.includes('#report-' + report.id) && ready.includes('canvas?revision=' + report.revisionId));
  assert.match(await page('/studio/projects/' + project + '/canvas'), /Phone check failed/u);
  assert.equal(report.revisionId, done.prototype.revisionId);
  assert.equal(store.workbench.finding(project, report.finding_id).revision_id, report.revisionId);
  assert.equal(store.latestRevision(project).id, report.revisionId);
  assert.equal(store.projects()[0].release_id, null);
});

const badReset = game.replace('count.textContent = 0', 'count.textContent = 2');
const resetPatch = (before, after) => ({ summary: 'Reset starts at the wrong count.', check: 'Tap restart.',
  before: 'count.textContent = ' + before, after: 'count.textContent = ' + after });

test('a quiet browser still records the visible result between two moves', async () => {
  // The compositor never sends a screencast frame. The middle screen must
  // survive even though the final screen is back at the start.
  const sent = [];
  const session = { on() {}, async send(method) { sent.push(method); }, async detach() { sent.push('detach'); } };
  let screen = 'Start';
  const page = {
    context: () => ({ newCDPSession: async () => session }),
    evaluate: async () => {},
    viewportSize: () => ({ width: 390, height: 844 }),
    async screenshot() {
      if (screen === 'late') throw new Error('Late sample');
      return Buffer.from(screen);
    }
  };
  const recording = await createPlaytestFootage({}).capture(page);
  screen = 'Crew aboard';
  await recording.hold(480);
  screen = 'late';
  await recording.hold(480);
  screen = 'Start';
  const { frames } = await recording.stop();
  assert.deepEqual([...frames.values()].map(value => value.toString()), ['Start', 'Crew aboard', 'Start']);
  assert.deepEqual(sent, ['Page.startScreencast', 'Page.stopScreencast', 'detach']);
});

const recordTests = Boolean(executable && process.env.GAMEBRAIN_TEST_FFMPEG === '1');
test('Illustrated games record a complete six-move win without retries and protect the saved mission inputs',
  { skip: !recordTests }, async t => {
    const turns = [...story.turns, ...story.turns].map((turn, i) => ({ ...turn,
      scene: '✨ ' + turn.scene + ' ' + i, setback: 'Miss ' + i + ' | </code><script>inert</script>' }));
    const { store, post, send, page, fields, run, worker } = await studio(t, { story: { ...story, turns }, record: true });
    const path = await post('/studio/idea', { ...fields, style: 'story', phone: 'yes', record: 'yes', storyClip: 'full', action: 'yolo' });
    const project = path.split('/')[3];
    const qa = '/studio/projects/' + project + '/workbench/browser-qa';
    assert.match(await page(path), /Record the winning route only/u);
    await run(3);
    const revisionId = store.latestRevision(project).id;
    const [win, mistakes] = store.browserQaJobs.list(project, revisionId);
    assert.equal(mistakes.outcome, 'passed', JSON.stringify(mistakes.firstFailed));
    assert.equal(mistakes.clip, undefined);
    assert.equal(win.outcome, 'passed', JSON.stringify(win.firstFailed));
    assert.equal(win.clip?.width, 390, win.recordingError);
    assert.equal(win.pauseMs, 1800);
    assert.ok(win.clip.durationSeconds >= 12.5 && win.clip.durationSeconds <= 25);
    assert.equal(win.steps.filter(step => step.operation === 'tap').length, 6);
    const report = await page(qa + '?revision=' + revisionId);
    assert.match(report, /Winning route passed/u);
    assert.doesNotMatch(report, /<script>inert<\/script>/u);
    assert.match(report, /&lt;script&gt;inert/u);
    const scope = store.missions.scope(project);
    const payload = { intent: 'story', scopeId: scope.id, revisionId, profile: 'desktop', requestId: randomUUID(), manifestSha256: win.manifestSha256 };
    assert.equal((await send(qa + '/' + mistakes.id + '/record', payload)).status, 409);
    const second = await post(qa, payload);
    assert.equal(await post(qa, payload), second);
    assert.equal((await send(qa, { ...payload, record: 'yes' })).status, 409);
    assert.equal((await send(qa, { ...payload, profile: 'phone' })).status, 409);
    assert.equal((await send(qa, { ...payload, requestId: randomUUID(), scopeId: randomUUID() })).status, 409);
    assert.equal((await send(qa, { ...payload, requestId: randomUUID(), manifestSha256: '1'.repeat(64) })).status, 409);
    assert.equal(store.missions.details(project, second.split('/').at(-1)).state, 'ready');
    await run(2);
    assert.equal(await worker.tick(), false);
    assert.equal(store.browserQaJobs.list(project, revisionId).length, 4);
    assert.equal(store.projects()[0].release_id, null);
  });

test('The opening clip stops before move two, then the specialist finishes the game off camera',
  { skip: !recordTests }, async t => {
    const { store, post, send, page, fields, run, form } = await studio(t, { story, record: true });
    const payload = { ...fields, style: 'story', phone: 'yes', record: 'yes', action: 'yolo' };
    assert.match(form, /Opening move · hide the ending/u);
    assert.equal((await send('/studio/idea', { ...payload, storyClip: 'bogus' })).status, 400);
    const path = await post('/studio/idea', payload);
    const project = path.split('/')[3];
    assert.equal(await post('/studio/idea', { ...payload, storyClip: 'opening' }), path);
    assert.equal((await send('/studio/idea', { ...payload, storyClip: 'full' })).status, 409);
    assert.match(await page(path), /Stop before the second move/u);
    await run(3);
    const revisionId = store.latestRevision(project).id;
    const [result] = store.browserQaJobs.list(project, revisionId);
    assert.equal(result.outcome, 'passed');
    assert.equal(result.opening, true);
    assert.equal(result.pauseMs, 3500);
    assert.equal(result.steps.filter(step => step.operation === 'tap').length, 3);
    assert.ok(result.steps.some(step => step.value === story.ending));
    assert.ok(result.clip, result.recordingError);
    assert.ok(result.clip.durationSeconds >= 6.9 && result.clip.durationSeconds < 10.5);
    const qa = '/studio/projects/' + project + '/workbench/browser-qa';
    assert.match(await page(qa + '?revision=' + revisionId), /Private opening move/u);
    assert.equal((await send(qa + '/' + result.id + '/record', { scopeId: store.missions.scope(project).id,
      requestId: randomUUID() })).status, 409);
    await post(qa + '/' + result.id + '/pin', { sha256: result.clip.media.sha256 });
    const { clip_version: versionId } = store.browserQaJobs.get(project, result.id);
    const cut = await post(qa + '/' + result.id + '/cut', { versionId });
    assert.equal(store.content.details(project, cut.split('/').at(-1)).clips[0].sha256, result.clip.media.sha256);
  });

test('A later unreachable decision fails the winning run and records the exact phone finding',
  { skip: !executable }, async t => {
    const turns = story.turns.map((turn, i) => i === 2 ? { ...turn, scene: 'W'.repeat(279) } : turn);
    const { store, post, send, page, fields, run, worker, root } = await studio(t, { story: { ...story, turns }, record: recordTests });
    const path = await post('/studio/idea', { ...fields, style: 'story', phone: 'yes', action: 'yolo' });
    await run(3);
    const project = path.split('/')[3];
    const revisionId = store.latestRevision(project).id;
    const [win, mistakes] = store.browserQaJobs.list(project, revisionId);
    assert.equal(mistakes.outcome, 'passed');
    assert.equal(win.outcome, 'failed');
    assert.equal(win.firstFailed.operation, 'expect touch');
    assert.equal(win.layoutIssue, 'overflow');
    assert.equal(win.steps.filter((s, i) => i < win.passed && s.operation === 'tap').length, 2);
    assert.equal(store.workbench.finding(project, win.finding_id).revision_id, revisionId);
    const qa = '/studio/projects/' + project + '/workbench/browser-qa';
    const scope = store.missions.scope(project);
    const payload = { intent: 'story', scopeId: scope.id, revisionId, profile: 'phone', requestId: randomUUID(), manifestSha256: win.manifestSha256 };
    assert.match(await page(qa + '?revision=' + revisionId), /story#decision-3">Edit decision 3/u);
    if (!recordTests) assert.equal((await send(qa, { ...payload, record: 'yes' })).status, 409);
    const check = await post(qa, { ...payload, ...(recordTests && { record: 'yes', storyClip: 'opening' }) });
    await run(2);
    const repeated = store.browserQaJobs.list(project, revisionId)[0];
    assert.equal(repeated.mission_id, check.split('/').at(-1));
    assert.ok(repeated.finding_id);
    assert.equal(repeated.outcome, 'failed');
    if (recordTests) {
      assert.equal(repeated.opening, true);
      assert.equal(repeated.clip, undefined);
      assert.deepEqual(await readdir(join(root, 'review-media')).catch(error => {
        if (error.code === 'ENOENT') return [];
        throw error;
      }), []);
    }
    assert.equal(await worker.tick(), false);
  });

test('Saved decision tests reject other projects, custom builds and a scope replaced after drafting',
  { skip: !executable }, async t => {
    const { store, post, send, page, fields, run, worker, builds } = await studio(t, { story });
    const build = await post('/studio/idea', { ...fields, style: 'story', action: 'yolo' });
    await run(1);
    const project = build.split('/')[3];
    const qa = '/studio/projects/' + project + '/workbench/browser-qa';
    const revisionId = store.latestRevision(project).id;
    const current = store.missions.scope(project);
    const payload = { intent: 'story', revisionId, requestId: randomUUID(), profile: 'phone',
      manifestSha256: webBuildFingerprint(store.revisionWebBuild(project, revisionId).build), scopeId: current.id };
    assert.equal((await send(qa, payload)).status, 409);
    const config = { workspace: current.workspace, mode: 'mission', agentIds: ['gamebrain-browser-qa'], actions: ['test'] };
    store.missions.saveScope(project, config);
    payload.scopeId = store.missions.scope(project).id;
    assert.equal((await send(qa, { ...payload, record: 'yes' })).status, 409);
    const path = await post(qa, payload);
    const reviewed = store.missions.details(project, path.split('/').at(-1)).reviewKey;
    store.missions.saveScope(project, { ...config, actions: ['test', 'plan'] });
    assert.notEqual(store.missions.scope(project).id, payload.scopeId);
    assert.equal((await send(path + '/authorize', { mode: 'mission', reviewed })).status, 409);
    assert.equal(await worker.tick(), false);
    const other = await post('/studio/idea', { ...fields, requestId: randomUUID(), action: 'save' });
    const otherId = other.split('/')[3];
    store.missions.saveScope(otherId, config);
    const otherQa = '/studio/projects/' + otherId + '/workbench/browser-qa';
    payload.scopeId = store.missions.scope(otherId).id;
    assert.equal((await send(otherQa, payload)).status, 404);
    const buildFiles = createWebBuilds({ storageDirectory: builds });
    const custom = await buildFiles.assemble([{ path: 'index.html', content: Buffer.from(game) }], candidate =>
      store.addRevision(otherId, { label: 'Custom', destination: 'browser', notes: 'Other project' }, null, null, candidate));
    assert.doesNotMatch(await page(otherQa), /Test both endings/u);
    assert.equal((await send(otherQa, { ...payload, revisionId: custom,
      manifestSha256: webBuildFingerprint(store.revisionWebBuild(otherId, custom).build) })).status, 409);
  });

test('A saved desktop playtest records under a new approval with its original checks and revision',
  { skip: !recordTests }, async t => {
    const { store, post, send, page, fields, run, worker } = await studio(t, { record: true });
    const path = await post('/studio/idea', { ...fields, phone: 'yes' });
    const [, , , project] = path.split('/');
    const api = '/studio/projects/' + project + '/workbench/browser-qa';
    const mission = url => store.missions.details(project, url.split('/').at(-1));
    const approve = url => post(url + '/authorize', { mode: 'mission', reviewed: mission(url).reviewKey });
    await approve(path);
    await run(2);
    const revisionId = mission(path).prototype.revisionId;
    const desktop = await post(api, { revisionId, profile: 'desktop', plan: 'click #action\nexpect text #moves | 1' });
    await approve(desktop);
    await run(1);
    const original = store.browserQaJobs.get(project, mission(desktop).tasks[0].delivery_id);
    assert.equal(original.clip, undefined);
    assert.match(await page(api + '?revision=' + revisionId), /Draft recording mission/u);
    const action = api + '/' + original.id + '/record';
    const current = store.missions.scope(project);
    const payload = { requestId: randomUUID(), scopeId: current.id, pauseMs: '1800', plan: 'click #forged', revisionId: randomUUID() };
    assert.equal((await send(action, { ...payload, pauseMs: '50000' })).status, 400);
    assert.equal((await send(action, { ...payload, scopeId: randomUUID() })).status, 409);
    const replay = await post(action, payload);
    assert.equal(await post(action, payload), replay);
    assert.equal((await send(action, { ...payload, pauseMs: '700' })).status, 409);
    assert.equal(mission(replay).state, 'draft');
    assert.equal(await worker.tick(), false);
    assert.match(await page(replay), /Pause 1.8 seconds/u);
    await approve(replay);
    await run(1);
    const saved = store.browserQaJobs.get(project, mission(replay).tasks[0].delivery_id);
    assert.equal(saved.recorded_from, original.id);
    assert.equal(saved.revisionId, revisionId);
    assert.equal(saved.manifestSha256, original.manifestSha256);
    assert.deepEqual(saved.steps, original.steps);
    assert.equal(saved.outcome, 'passed');
    assert.equal(saved.clip?.width, 1280, saved.recordingError);
    assert.equal(saved.clip.height, 720);
    assert.ok(saved.clip.durationSeconds >= 3.5);
    const stale = await post(action, { ...payload, requestId: randomUUID() });
    const key = mission(stale).reviewKey;
    store.missions.saveScope(project, { workspace: current.workspace, mode: 'mission', agentIds: current.agents, actions: ['test'] });
    assert.equal((await send(stale + '/authorize', { mode: 'mission', reviewed: key })).status, 409);
    const second = await post('/studio/idea', { ...fields, requestId: randomUUID(), phone: 'yes' });
    const other = second.split('/')[3];
    const otherApi = api.replace(project, other);
    assert.equal((await send(otherApi + '/' + saved.id + '/clip')).status, 404);
    assert.equal((await send(otherApi + '/' + original.id + '/record', { ...payload, scopeId: store.missions.scope(other).id })).status, 404);
  });

test('Missing video encoding preserves QA evidence and offers a replay without a false clip',
  { skip: !executable }, async t => {
    const { store, post, run, page, fields, root } = await studio(t, { record: 'missing' });
    const path = await post('/studio/idea', { ...fields, action: 'yolo', phone: 'yes', record: 'yes' });
    const [, , , project, , id] = path.split('/');
    await run(2);
    const report = store.browserQaJobs.get(project, store.missions.details(project, id).tasks[1].delivery_id);
    assert.equal(report.outcome, 'passed');
    assert.ok(report.image.id);
    assert.ok(!report.clip);
    assert.match(report.recordingError, /No clip saved/u);
    assert.match(await page('/studio/projects/' + project + '/workbench/browser-qa'), /Queue recording/u);
    assert.deepEqual(await readdir(join(root, 'scratch')), []);
  });

test('Only the passing repair supplies real gameplay footage, a private editable cut and a trailer draft',
  { skip: !recordTests }, async t => {
    const html = badReset.replace('<style>', '<style>body{background:#112244}')
      .replace('() => count.textContent = Number(count.textContent) + 1;', `() => {
        count.textContent = Number(count.textContent) + 1;
        document.body.style.background = '#30de90';
      };`);
    const { store, origin, cookie, post, page, send, fields, run, root, form } = await studio(t, {
      html, record: true, patches: [resetPatch(2, 0)]
    });
    assert.match(form, /Save a clip of the passing playtest/u);
    const payload = { ...fields, phone: 'yes', record: 'yes', repairAttempts: '1', action: 'yolo' };
    const path = await post('/studio/idea', payload);
    const [, , , project, , id] = path.split('/');
    const base = '/studio/projects/' + project;
    const reports = base + '/workbench/browser-qa';
    assert.equal((await send('/studio/idea', { ...payload, record: 'no' })).status, 409);
    await run(4);
    const mission = store.missions.details(project, id);
    const [failed, passed] = mission.tasks.filter(task => task.action === 'test').map(task => store.browserQaJobs.get(project, task.delivery_id));
    assert.equal(failed.outcome, 'failed');
    assert.equal(failed.clip, undefined);
    assert.equal((await send(reports + '/' + failed.id + '/clip')).status, 404);
    assert.equal((await send(reports + '/' + failed.id + '/record', { scopeId: store.missions.scope(project).id, requestId: randomUUID() })).status, 409);
    assert.equal(passed.outcome, 'passed');
    assert.ok(passed.clip, passed.recordingError);
    assert.equal(passed.clip.width, 390);
    assert.equal(passed.clip.height, 844);
    assert.ok(passed.clip.durationSeconds >= 2.4 && passed.clip.durationSeconds < 15);
    assert.equal((await readdir(join(root, 'review-media'))).length, 1);
    assert.deepEqual(await readdir(join(root, 'scratch')), []);
    const sha256 = passed.clip.media.sha256;
    const take = reports + '/' + passed.id;
    const reportUrl = reports + '?revision=' + passed.revisionId + '&report=' + passed.id + '#report-' + passed.id;
    const bytes = Buffer.from(await (await send(take + '/clip')).arrayBuffer());
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
    assert.notEqual((await fetch(origin + take + '/clip', { redirect: 'manual' })).status, 200);
    assert.match(await page(path), /Watch playtest and review report/u);
    assert.equal((await send(take + '/pin', { sha256: 'f'.repeat(64) })).status, 409);
    assert.equal(store.library.videoSources(project).length, 0);
    // A creator can download and upload the same bytes before pinning. Uploads are transcoded.
    const uploaded = await fetch(origin + base + '/revisions/' + passed.revisionId + '/gameplay', {
      method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'video/mp4' }, body: bytes
    });
    assert.equal(uploaded.status, 201, await uploaded.text());
    const [normalized] = store.library.videoSources(project);
    assert.notEqual(normalized.sha256, sha256);
    assert.ok(!store.browserQaJobs.get(project, passed.id).clip_version);
    assert.equal((await send(take + '/cut', { versionId: normalized.version_id })).status, 409);
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable });
    t.after(() => browser.close());
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
    phone.setDefaultTimeout(8500);
    const [name, value] = cookie.split('=');
    await phone.context().addCookies([{ name, value, url: origin }]);
    await phone.goto(origin + reportUrl);
    const colors = await phone.locator('video[aria-label="Recorded playtest"]').evaluate(async video => {
      video.muted = true;
      await video.play();
      video.pause();
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      const sample = async time => {
        const seek = new Promise(resolve => video.addEventListener('seeked', resolve, { once: true }));
        video.currentTime = time;
        await seek;
        context.drawImage(video, 100, 350, 1, 1, 0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data];
      };
      return [await sample(0.15), await sample(video.duration - 0.2)];
    });
    assert.ok(colors[0][1] < 70 && colors[1][1] > 180, JSON.stringify(colors));
    assert.equal(await phone.evaluate(() => document.body.scrollWidth), 390);
    await phone.getByText('Pin clip to Library').tap();
    await phone.getByText('Pinned in Library').waitFor();
    assert.equal(await post(take + '/pin', { sha256 }), reportUrl);
    const version = store.library.videoSources(project).find(item => item.version_id !== normalized.version_id);
    assert.equal(version.sha256, sha256);
    assert.equal(store.library.videoSources(project).length, 2);
    assert.equal(store.library.gameplayFootage(project, failed.revisionId).length, 0);
    assert.equal(store.library.gameplayFootage(project, passed.revisionId)[0].version_id, version.version_id);
    const clipNote = randomUUID();
    await post(base + '/canvas', { id: clipNote, brief: 'Change the background to blue.', source: 'clip',
      revisionId: passed.revisionId, clipId: version.version_id, positionMs: '150' });
    const revisionForm = await page(base + '/prototype/' + clipNote);
    assert.ok(revisionForm.includes('0.150 s') && revisionForm.includes(passed.revisionId));
    assert.match(revisionForm, /target" value="code"/u);
    await phone.getByText('Open as editable cut').tap();
    await phone.waitForURL('**/content/cuts/*');
    const cut = store.content.details(project, new URL(phone.url()).pathname.split('/').at(-1));
    assert.equal(cut.cut.format, 'portrait');
    assert.equal(cut.clips[0].sha256, sha256);
    assert.equal(cut.clips[0].end_ms, Math.round(passed.clip.durationSeconds * 1000));
    assert.equal(await post(take + '/cut', { versionId: version.version_id }), new URL(phone.url()).pathname);
    await phone.goto(origin + reportUrl);
    await phone.getByText('Use as announcement trailer').tap();
    assert.equal(await phone.locator('[name=trailerId]').inputValue(), version.version_id);
    await phone.locator('[name=pitch]').fill('Row on the evening tide.');
    await phone.getByText('Save announcement draft').tap();
    await phone.locator('video[aria-label="Draft trailer"]').waitFor();
    assert.equal(store.announcements.details(project).draft.trailerId, version.version_id);
    assert.ok(!store.announcements.details(project).published);
    assert.equal(store.projects()[0].release_id, null);
    await writeFile(join(root, 'review-media', passed.clip.media.id), Buffer.alloc(bytes.length));
    assert.equal((await send(take + '/pin', { sha256 })).status, 409);
  });

test('Prototype repair ranks only the same test and keeps a clean tie over a new browser fault', () => {
  const report = { steps: ['first', 'second'], profile: 'phone', total: 2, passed: 1, errors: [], outcome: 'failed' };
  for (const diff of [{ steps: ['second','first'] }, { total: 1 }, { profile: 'desktop' }, { passed: 3 }, { passed: -1 }]) {
    assert.throws(() => preferredPrototypeTest(report, { ...report, ...diff }), /steps changed/u);
  }
  const tied = { ...report, errors: ['crash'] };
  assert.equal(preferredPrototypeTest(report, tied), report);
  assert.equal(preferredPrototypeTest(tied, report), report);
  const latest = { ...report };
  assert.equal(preferredPrototypeTest(report, latest), latest);
  const crash = { ...report, passed: 2, errors: ['crash after the last input'] };
  const success = { ...crash, errors: [], outcome: 'passed' };
  assert.equal(preferredPrototypeTest(crash, success), success);
});

test('A prototype patch must be unique, complete and different from earlier versions', async () => {
  const digest = value => createHash('sha256').update(value).digest('hex');
  const file = { path: 'index.html', bytes: Buffer.byteLength(badReset), sha256: digest(badReset) };
  const build = { files: [file], id: randomUUID(), bytes: file.bytes, modelTrial: { digest: 'a'.repeat(64) } };
  assert.equal(repairablePrototype({ ...build, files: [file, file] }), false);
  assert.equal(repairablePrototype({ ...build, modelTrial: { ...build.modelTrial, storyVersion: 1 } }), false);
  const input = prototypeRepairInput({ build, report: { outcome: 'failed', errors: [], passed: 0 },
    replay: { steps: [{ operation: 'expect text', selector: '#moves', value: '0' }] },
    attempt: 3, tried: [{ sourceSha256: digest(game) },
      { sourceSha256: digest(badReset), resultHash: digest(badReset.replace('count.textContent = 2','count.textContent = 3')) }] });
  const patch = await readPrototypePatch({ archiveChunks: () => [Buffer.from(badReset)] }, input);
  const apply = change => patch.apply({ complete: true, message: { role: 'assistant', content: JSON.stringify(change) } });
  assert.throws(() => apply(resetPatch(2, 0)), /new version/u);
  assert.throws(() => apply(resetPatch(2, 3)), /new version/u);
  assert.throws(() => apply({ ...resetPatch(2, 0), before: 'document' }), /exactly once/u);
  assert.throws(() => apply({ ...resetPatch(2, 0), before: '</html>' }), /complete browser game/u);
  assert.throws(() => patch.apply({ complete: false }), /complete replacement/u);
});

test('Phone checks catch undersized, covered and offscreen controls before a tap can scroll them into view',
  { skip: !executable }, async t => {
    for (const [style, message] of [
      ['#action{min-height:0;height:21px}', /44 × 44/u],
      ['#action{position:absolute;left:410px}', /outside/u],
      ['body:after{content:"";position:fixed;inset:0}', /covered/u]
    ]) {
      const { post, store, fields, run } = await studio(t, { html: game.replace('</style>', style + '</style>') });
      const path = await post('/studio/idea', { ...fields, phone: 'yes', action: 'yolo', repairAttempts: '1' });
      const [, , , project, , id] = path.split('/');
      await run(2);
      const mission = store.missions.details(project, id);
      const report = store.browserQaJobs.get(project, mission.tasks[1].delivery_id);
      assert.equal(report.passed, 0);
      assert.deepEqual(report.firstFailed, { operation: 'expect touch', selector: '#action' });
      assert.match(report.layoutProblem, message);
      assert.match(mission.tasks[2].input, message);
    }
  });

test('A phone layout repair accepts only bounded CSS choices and leaves the game script untouched',
  { skip: !executable }, async t => {
    const html = game.replace('min-height:48px', 'min-height:20px');
    const proposal = { layout: 'controls', width: 88, height: 48, summary: 'Larger controls.', check: 'Tap both controls.',
      before: 'count.textContent = 0', after: 'count.textContent = 7' };
    const { store, post, fields, run, builds, requests } = await studio(t, { html, patches: [proposal] });
    const path = await post('/studio/idea', { ...fields, phone: 'yes', action: 'yolo', repairAttempts: '1' });
    const [, , , project, , id] = path.split('/');
    await run(4);
    const done = store.missions.details(project, id);
    assert.equal(done.prototypeRepair.status, 'Passed');
    assert.ok(requests[1].format.properties.layout);
    const report = store.browserQaJobs.get(project, done.tasks.at(-1).delivery_id);
    assert.equal(report.passed, 7);
    const { build } = store.revisionWebBuild(project, report.revisionId);
    const repaired = await readFile(join(builds, build.id, 'index.html'), 'utf8');
    assert.ok(repaired.includes('min-height:48px!important'));
    assert.equal(repaired.slice(repaired.indexOf('<script>')), html.slice(html.indexOf('<script>')));
  });

test('A phone creator can opt into repairs and a passing first build uses no retries',
  { skip: !executable }, async t => {
    const { origin, cookie, store, run, worker, requests } = await studio(t);
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(6500);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + '/studio/idea?starter=tide');
    const attempts = page.locator('[name=repairAttempts]');
    assert.equal(await attempts.isVisible(), false);
    await page.locator('[name=style]').selectOption('custom');
    assert.equal(await attempts.inputValue(), '');
    await page.locator('[name=phone]').uncheck();
    assert.equal(await attempts.isVisible(), false);
    await page.locator('[name=phone]').check();
    await attempts.selectOption('2');
    await page.locator('[name=crew]').selectOption('solo');
    await page.getByText('Extra gameplay checks').tap();
    const checks = 'tap #action\nexpect text #moves | 1';
    await page.locator('[name=checks]').fill(checks);
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    await page.getByText('Review mission').tap();
    await page.getByText('Approve mission and queue work').tap();
    await page.locator('form[action$="/pause"]').first().waitFor({ state: 'attached' });
    await run(2);
    assert.equal(await worker.tick(), false);
    const [, , , project, , id] = new URL(page.url()).pathname.split('/');
    const done = store.missions.details(project, id);
    assert.equal(done.tasks.length, 2);
    assert.equal(done.tasks.at(-1).browser_qa_outcome, 'passed');
    assert.equal(done.workbenchFinding, undefined);
    assert.equal(requests.length, 1);
    assert.ok(requests[0].messages[1].content.includes(checks));
  });

test('Approved custom game keeps the first failure, reviews each patch and replays the exact test until it passes',
  { skip: !executable }, async t => {
    const { store, post, page, send, fields, run, worker, requests, builds } = await studio(t, {
      html: badReset, patches: [resetPatch(2, 3), resetPatch(3, 0)]
    });
    const payload = { ...fields, phone: 'yes', crew: 'team', checks: 'tap #action\ntap #action\nexpect text #moves | 2', repairAttempts: '3' };
    const path = await post('/studio/idea', payload);
    const project = path.split('/')[3];
    const details = () => store.missions.details(project, path.split('/').at(-1));
    assert.equal(details().state, 'draft');
    assert.equal(await worker.tick(), false);
    assert.match(await page(path), /up to 3 repairs/u);
    assert.equal((await send('/studio/idea', { ...payload, repairAttempts: '2' })).status, 409);
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    await run(4);
    const first = details();
    assert.equal(first.tasks.length, 6);
    assert.equal(first.prototypeRepair.attempt, 1);
    const progress = async () => (await send(path + '?productionProgress=1')).json();
    const working = await progress();
    assert.ok(working.live && working.steps.length === 6 && working.advice.includes('Playability Specialist'));
    const finding = first.workbenchFinding.finding_id;
    const baseline = store.workbench.baseline(project, finding);
    assert.equal(baseline.observedText, '2');
    assert.equal(baseline.total, 10);
    assert.equal(baseline.passed, 6);
    await post(path + '/pause', {});
    assert.equal(await worker.tick(), false);
    await post(path + '/resume', {});
    await run(2);
    assert.equal(details().prototypeRepair.attempt, 2);
    await run(2);
    const done = details();
    assert.equal(done.prototypeRepair.status, 'Passed');
    assert.equal(done.tasks.length, 8);
    assert.equal(await worker.tick(), false);
    assert.equal(await post('/studio/idea', payload), path);
    const qa = done.tasks.filter(task => task.action === 'test').map(task => store.browserQaJobs.get(project, task.delivery_id));
    assert.deepEqual(qa.map(report => report.outcome), ['failed', 'failed', 'passed']);
    assert.deepEqual(qa.map(report => report.observedText), ['2', '3', undefined]);
    const ready = await progress();
    assert.equal(ready.live, false);
    assert.ok(ready.html.includes('?revision=' + qa[2].revisionId + '">Play on Canvas'));
    assert.ok(ready.html.includes('?revision=' + qa[0].revisionId + '">Play original'));
    assert.ok(ready.html.includes('#report-' + qa[2].id) && !ready.html.includes('#report-' + qa[0].id));
    const original = store.revisionWebBuild(project, first.prototype.revisionId).build;
    assert.equal(await readFile(join(builds, original.id, 'index.html'), 'utf8'), badReset);
    for (const [i, report] of qa.entries()) {
      assert.deepEqual(report.steps, baseline.steps);
      assert.equal(report.finding_id, finding);
      assert.equal(report.profile, 'phone');
      const { build } = store.revisionWebBuild(project, report.revisionId);
      assert.equal(report.manifestSha256, webBuildFingerprint(build));
      if (!i) continue;
      const repair = build.modelTrial.repair;
      assert.equal(repair.attempt, i);
      assert.equal(repair.reportId, qa[i - 1].id);
      assert.equal(repair.revisionId, qa[i - 1].revisionId);
      assert.equal(repair.sourceSha256, store.revisionWebBuild(project, repair.revisionId).build.files[0].sha256);
      assert.equal(build.modelTrial.promptSha256, createHash('sha256').update(JSON.stringify(requests[i + 2].messages)).digest('hex'));
    }
    assert.ok(requests[3].messages[1].content.includes(badReset));
    assert.ok(requests[4].messages[1].content.includes('count.textContent = 3'));
    assert.equal(store.workbench.list(project, '', 1).rows.length, 1);
    assert.deepEqual(store.workbench.details(project, finding).retests.map(r => r.result), ['passed', 'failed']);
    assert.equal(store.projectDetails(project).revisions.length, 3);
    assert.equal(store.browserBuildJobs.list(project).length, 0);
    assert.equal(store.projects()[0].release_id, null);
    const history = await page(path);
    assert.match(history, /Inspect replacement on line/u);
    assert.ok(history.includes('?revision=' + qa[2].revisionId + '">Play repaired version'));
    assert.ok(history.includes('?revision=' + qa[0].revisionId + '">Play original'));
    assert.match(await page('/studio/projects/' + project + '/canvas'), /Retest passed/u);
  });

// Reproduce a local model fixing Red, then breaking it while trying to fix Blue.
const crystal = { ...customThree, title: 'Cinder Key', left: 'Red', action: 'Seal', right: 'Blue',
  goal: 'Red adds one, blue adds two. Seal exactly three.',
  setup: 'let charge=0; g.box(0,2,0,1,1,1,0xff9933);', onLeft: 'charge+=1;', onRight: 'charge+=2;',
  onAction: "if(charge===3) g.win('Open'); else g.lose('Locked');", update: '', tap: '' };
const crystalChecks = 'tap #left\nexpect text #score | 1\ntap #right\nexpect text #score | 3\ntap #action\nexpect text #result | Won';
const fixes = [1,2].map(n => ({ before: 'charge+='+n+';', after: 'charge+='+n+'; g.score(charge);',
  summary: 'Show charge after adding '+n+'.', check: 'Tap and read the charge.' }));
const regression = { ...fixes[1], before: 'g.score(charge)', after: 'g.score(0)' };

async function crystalRepair(t, attempts) {
  const env = await studio(t, { story: crystal, patches: [fixes[0], regression, fixes[1]] });
  const { fields, store, post, run } = env;
  const path = await post('/studio/idea', { ...fields, title: crystal.title, brief: crystal.goal, style: 'three',
    phone: 'yes', threeChecks: crystalChecks, repairAttempts: attempts });
  const project = path.split('/')[3];
  const mission = (url = path) => store.missions.details(project, url.split('/').at(-1));
  const approve = url => post(url + '/authorize', { mode: 'mission', reviewed: mission(url).reviewKey });
  await approve(path);
  await run(6);
  const details = mission();
  const { best, runs } = details.prototypeRepair.progress;
  assert.deepEqual(runs.slice(0,3).map(run => run.report.passed), [9,11,9]);
  assert.equal(best.id, runs[1].report.id);
  assert.ok(runs[2].regressed);
  assert.equal(store.latestRevision(project).id, runs[2].revisionId);
  const finding = details.workbenchFinding.finding_id;
  const workbench = '/studio/projects/' + project + '/workbench/' + finding;
  return { ...env, path, project, mission, approve, best, runs, finding, workbench };
}

test('Prototype repair returns to the furthest tested revision after a regression and replays the original checks',
  { skip: !executable }, async t => {
    const { store, requests, run, worker, page, project, path, post, mission, best, runs, finding } = await crystalRepair(t, '3');
    const approved = JSON.parse(mission().tasks[6].input);
    assert.equal(approved.modelTrial.patch.reportId, best.id);
    assert.equal(approved.modelTrial.patch.revisionId, best.revisionId);
    const hash = id => store.revisionWebBuild(project, id).build.files[0].sha256;
    assert.deepEqual(new Set(approved.modelTrial.patch.tried), new Set(runs.slice(0,3).map(r => hash(r.report.revisionId))));
    assert.equal(runs[3].source, best.id);
    assert.match(await page(path), /Retest unverified/u);
    await post(path + '/pause', {});
    assert.equal(await worker.tick(), false);
    await post(path + '/resume', {});
    await run(2);
    const done = mission();
    assert.equal(done.prototypeRepair.status, 'Passed');
    const { progress } = done.prototypeRepair;
    assert.deepEqual(progress.runs.map(r => r.report.passed), [9,11,9,14]);
    assert.equal(progress.best.outcome, 'passed');
    assert.deepEqual(progress.best.steps, runs[0].report.steps);
    const copy = store.revisionWebBuild(project, progress.best.revisionId).build;
    assert.equal(copy.modelTrial.repair.reportId, best.id);
    assert.equal(copy.modelTrial.repair.sourceSha256, hash(best.revisionId));
    assert.equal(copy.modelTrial.repair.attempt, 3);
    assert.equal(store.workbench.details(project, finding).retests.length, 3);
    const prompt = requests.at(-1).messages[1].content;
    assert.match(prompt, /last change broke earlier progress/u);
    assert.match(prompt, /Inspect g.right first/u);
    assert.match(prompt.split('Recorded failure')[0], /charge\+=1; g.score\(charge\)/u);
    assert.doesNotMatch(prompt.split('Recorded failure')[0], /g.score\(0\)/u);
    const history = await page(path);
    assert.match(history, /From Repair 1/u);
    assert.match(history, /Lost progress/u);
    assert.match(history, /14\/14 · passed/u);
    assert.doesNotMatch(history, /Plan another repair from here/u);
    assert.equal(await worker.tick(), false);
  });

test('Prototype repair history on a phone can continue one failed copy only through a fresh mission',
  { skip: !executable }, async t => {
    const { origin, cookie, project, store, send, post, run, worker, mission, approve, path, workbench, best, runs, finding, fields } =
      await crystalRepair(t, '2');
    assert.equal(mission().prototypeRepair.status, 'Attempt limit reached');
    const base = '/studio/projects/' + project;
    const working = store.canvasVersions.state(project);
    assert.equal(working.current.id, runs[2].revisionId);
    await post(base + '/canvas/working', { operation: 'keep', revisionId: best.revisionId, expected: working.key });
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: executable });
    t.after(() => browser.close());
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    p.setDefaultTimeout(6000);
    const [name, value] = cookie.split('=');
    await p.context().addCookies([{ name, value, url: origin }]);
    await p.goto(origin + path + '#repairs');
    assert.equal(await p.locator('.repair-history li').count(), 3);
    await p.setViewportSize({ width: 1366, height: 768 });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 1366);
    await p.getByRole('link', { name: 'Plan another repair from here' }).waitFor();
    await p.setViewportSize({ width: 390, height: 844 });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    const frame = p.locator('.repair-history li').nth(1);
    await frame.locator('summary').tap();
    await frame.locator('img').scrollIntoViewIfNeeded();
    await frame.locator('img').evaluate(el => el.decode());
    await p.getByRole('link', { name: 'Plan another repair from here' }).tap();
    const form = p.locator('#prototype-repair form');
    assert.equal(await form.locator('[name=repairFrom]').inputValue(), best.id);
    assert.match(await form.innerText(), /11 of 14 steps passed/u);
    assert.equal(await worker.tick(), false);
    const payload = Object.fromEntries(await form.evaluate(el => [...new FormData(el)]));
    const draft = workbench + '/prototype-repair';
    assert.equal((await send(draft, { ...payload, scopeId: randomUUID() })).status, 409);
    assert.equal((await send(draft, { ...payload, repairFrom: randomUUID() })).status, 404);
    await form.getByRole('button', { name: 'Draft prototype repair' }).tap();
    await p.waitForURL('**/missions/*');
    const next = new URL(p.url()).pathname;
    assert.equal(await post(draft, payload), next);
    assert.equal((await send(draft, { ...payload, repairFrom: runs[2].report.id })).status, 409);
    assert.equal(mission(next).state, 'draft');
    assert.equal(await worker.tick(), false);
    await approve(next);
    await run(2);
    const finished = mission(next);
    assert.equal(finished.prototypeRepair.status, 'Passed');
    const passed = finished.prototypeRepair.progress.best;
    assert.equal(store.revisionWebBuild(project, passed.revisionId).build.modelTrial.repair.reportId, best.id);
    assert.equal(finished.workbenchFinding.finding_id, finding);
    assert.deepEqual(passed.steps, runs[0].report.steps);
    assert.equal((await send(draft, { ...payload, requestId: randomUUID(), repairFrom: passed.id })).status, 409);
    assert.equal(mission().prototypeRepair.status, 'Attempt limit reached');
    assert.equal(store.canvasVersions.state(project).current.id, best.revisionId);
    assert.equal(store.projects()[0].release_id, null);

    // Identical checks in the same project cannot transfer a repair to an unrelated finding.
    const id = randomUUID();
    await post(base + '/canvas', { id, brief: crystal.goal });
    const second = await post(base + '/prototype/' + id, { ...fields, style: 'three', phone: 'yes', threeChecks: crystalChecks,
      requestId: randomUUID(), scopeId: store.missions.scope(project).id });
    await approve(second);
    await run(2);
    const other = mission(second).tasks[1].browser_finding_id;
    assert.ok(other && other !== finding);
    assert.equal((await send(base + '/workbench/' + other + '/prototype-repair',
      { ...payload, requestId: randomUUID(), repairFrom: best.id })).status, 409);
  });

async function manualRepair(t, repairModel) {
  const { store, post, send, page, fields, worker, run } = await studio(t, { html: badReset, patches: [resetPatch(2, 0)], repairModel });
  const path = await post('/studio/idea', { ...fields, phone: 'yes' });
  const project = path.split('/')[3];
  const mission = url => store.missions.details(project, url.split('/').at(-1));
  const approve = url => post(url + '/authorize', { mode: 'mission', reviewed: mission(url).reviewKey });
  await approve(path);
  await run(2);
  const finding = mission(path).tasks[1].browser_finding_id;
  const base = '/studio/projects/' + project + '/workbench/' + finding;
  assert.match(await page(base), /Repair generated game/u);
  const payload = { requestId: randomUUID(), scopeId: store.missions.scope(project).id, model: repairModel ? 'developer' : 'studio',
    attempts: '2', minutes: '15', objective: 'Restart should reset the moves to zero. Keep the row action working.' };
  const draft = base + '/prototype-repair';
  const repair = await post(draft, payload);
  assert.equal(await post(draft, payload), repair);
  assert.equal((await send(draft, { ...payload, attempts: '3' })).status, 409);
  assert.equal((await send(draft, { ...payload, scopeId: randomUUID() })).status, 409);
  assert.equal(mission(repair).state, 'draft');
  assert.equal(await worker.tick(), false);
  await approve(repair);
  await run(1);
  assert.equal(mission(repair).tasks[0].run_state, 'completed', mission(repair).tasks[0].answer);
  await run(1);
  const finished = mission(repair);
  assert.equal(finished.prototypeRepair.status, 'Passed', JSON.stringify(finished.tasks.map(task => [task.run_state, task.answer, task.last_error])));
  const [replay] = store.workbench.details(project, finding).retests;
  assert.equal(replay.result, 'passed');
  assert.equal(store.latestRevision(project).id, replay.revision_id);
  const { build } = store.revisionWebBuild(project, replay.revision_id);
  assert.equal(build.modelTrial.model, repairModel || 'studio:7b');
  if (repairModel) t.diagnostic(`${repairModel} · ${finished.tasks[0].answer} · ${finished.tasks[1].answer}`);
}

test('Workbench can repair an existing prototype in a separate approved mission', { skip: !executable }, t => manualRepair(t));
const installedRepairModel = process.env.GAMEBRAIN_TEST_REPAIR_MODEL;
test('Installed Ollama fixes a real Chrome failure in a controlled broken game', { skip: !executable || !installedRepairModel },
  t => manualRepair(t, installedRepairModel));

test('Installed Ollama repairs both missing Three.js score updates against the original test',
  { skip: !executable || !installedRepairModel }, async t => {
    const { fields, store, post, run, worker } = await studio(t, { story: crystal, repairModel: installedRepairModel });
    const path = await post('/studio/idea', { ...fields, title: crystal.title, brief: crystal.goal, style: 'three',
      phone: 'yes', threeChecks: crystalChecks });
    const project = path.split('/')[3];
    const mission = url => store.missions.details(project, url.split('/').at(-1));
    const approve = url => post(url + '/authorize', { mode: 'mission', reviewed: mission(url).reviewKey });
    await approve(path);
    await run(2);
    const finding = mission(path).tasks[1].browser_finding_id;
    const draft = await post('/studio/projects/' + project + '/workbench/' + finding + '/prototype-repair', {
      scopeId: store.missions.scope(project).id, requestId: randomUUID(), model: 'developer', attempts: '3', minutes: '15',
      objective: 'Red should add one and Blue should add two to the visible charge. Both updates must display the new total. Keep the working Seal rule unchanged.'
    });
    assert.equal(await worker.tick(), false);
    await approve(draft);
    for (let i = 0; i < 6; i++) {
      await run(1);
      const { tasks } = mission(draft);
      if (i === tasks.length - 1 || tasks[i].run_state !== 'completed') break;
    }
    const { prototypeRepair: { status, progress }, tasks } = mission(draft);
    t.diagnostic(installedRepairModel + ' · checks passed ' + progress.runs.map(r => r.report?.passed).join(' → '));
    assert.equal(status, 'Passed', JSON.stringify(tasks.map(t => t.answer)));
    assert.equal(progress.runs[0].report.passed, 9);
    assert.equal(progress.best.passed, 14);
    assert.deepEqual(progress.best.steps, progress.runs[0].report.steps);
    assert.equal(store.revisionWebBuild(project, progress.best.revisionId).build.modelTrial.model, installedRepairModel);
  });

test('Scoped YOLO stops on the attempt limit and records a failed retest without starting a new finding',
  { skip: !executable }, async t => {
    const { post, store, run, fields, send, worker } = await studio(t, { html: badReset, patches: [resetPatch(2, 3)] });
    const payload = { ...fields, action: 'yolo', phone: 'yes', repairAttempts: '1' };
    assert.equal((await send('/studio/idea', { ...payload, repairAttempts: '4' })).status, 400);
    assert.equal((await send('/studio/idea', { ...payload, checks: 'modify #moves | 0' })).status, 400);
    assert.equal(store.projects().length, 0);
    const path = await post('/studio/idea', payload);
    await run(4);
    const project = path.split('/')[3];
    const mission = store.missions.details(project, path.split('/').at(-1));
    assert.equal(mission.prototypeRepair.status, 'Attempt limit reached');
    assert.equal(mission.tasks.length, 4);
    assert.equal(store.workbench.list(project, '', 1).rows[0].last_result, 'browser-failed');
    assert.equal(store.workbench.list(project, '', 1).rows.length, 1);
    assert.equal(await worker.tick(), false);
  });

test('Changing the original during a model turn prevents saving a repair or running a retest',
  { skip: !executable }, async t => {
    let source;
    const { post, store, run, fields, worker, builds, requests } = await studio(t, {
      html: badReset, patches: [resetPatch(2, 0)], duringRepair: () => writeFile(source, game)
    });
    const path = await post('/studio/idea', { ...fields, phone: 'yes', action: 'yolo', repairAttempts: '1' });
    const [, , , project, , id] = path.split('/');
    const details = () => store.missions.details(project, id);
    await run(2);
    const { build } = store.revisionWebBuild(project, details().prototype.revisionId);
    source = join(builds, build.id, 'index.html');
    await run(1);
    assert.equal(requests.length, 2);
    assert.equal(details().tasks[2].run_state, 'failed');
    assert.match(details().tasks[2].answer, /changed/u);
    assert.equal(store.projectDetails(project).revisions.length, 1);
    assert.equal(await worker.tick(), false);
  });

test('Changed source, expired time or changed authority stops a queued repair before model use',
  { skip: !executable }, async t => {
    const { post, store, run, fields, worker, advance, requests, builds, change } = await studio(t, { html: badReset });
    const start = async () => {
      const path = await post('/studio/idea', { ...fields, action: 'yolo', phone: 'yes', repairAttempts: '2', requestId: randomUUID() });
      const project = path.split('/')[3];
      await run(2);
      return { project, mission: () => store.missions.details(project, path.split('/').at(-1)) };
    };
    const changed = await start();
    const { build } = store.revisionWebBuild(changed.project, changed.mission().prototype.revisionId);
    await writeFile(join(builds, build.id, 'index.html'), game);
    await run(1);
    assert.equal(changed.mission().tasks[2].run_state, 'failed');
    assert.match(changed.mission().tasks[2].answer, /changed/u);
    assert.equal(store.projectDetails(changed.project).revisions.length, 1);
    const held = await start();
    const scope = store.missions.scope(held.project);
    store.missions.saveScope(held.project, { workspace: scope.workspace, mode: 'mission', agentIds: scope.agents, actions: scope.actions });
    assert.equal(await worker.tick(), false);
    assert.equal(held.mission().stale, true);
    const replaced = await start();
    change();
    await run(1);
    assert.equal(replaced.mission().tasks[2].run_state, 'failed');
    assert.match(replaced.mission().tasks[2].answer, /model changed/u);
    const expired = await start();
    advance(16 * 60_000);
    assert.equal(await worker.tick(), false);
    assert.equal(expired.mission().prototypeRepair.status, 'Time limit reached');
    assert.equal(requests.length, 4);
  });

test('A saved brief supports Solo YOLO and a second private version without broadening its scope', async t => {
  const { store, post, send, page, fields, run } = await studio(t);
  const canvas = await post('/studio/idea', { ...fields, action: 'save' });
  const project = store.projects()[0].id;
  const draft = canvas.replace('/canvas', '/prototype/' + fields.requestId);
  assert.match(await page(draft), /Moon ferry/iu);
  const request = { requestId: randomUUID(), scopeId: '', style: 'custom', action: 'yolo', model: 'studio', crew: 'solo' };
  const mission = await post(draft, request);
  assert.equal(await post(draft, request), mission);
  assert.equal(store.missions.details(project, mission.split('/').at(-1)).state, 'ready');
  const scope = store.missions.scope(project);
  assert.deepEqual(scope.actions, ['build']);
  assert.deepEqual(scope.agents, [modelTrialSpecialist.id]);
  await run(1);
  const next = { ...request, requestId: randomUUID() };
  assert.equal((await send(draft, next)).status, 409);
  next.scopeId = scope.id;
  assert.equal((await send(draft, { ...next, crew: 'team' })).status, 409);
  assert.equal((await send(draft, { ...next, action: 'mission' })).status, 409);
  await post(draft, next);
  await run(1);
  assert.equal(store.projectDetails(project).revisions.length, 2);
  assert.equal(store.missions.scope(project).id, scope.id);
});

test('Bad settings roll back creation, scope drift blocks approval, changed builders leave no revision', async t => {
  const { store, post, send, fields, run, change } = await studio(t);
  assert.equal((await send('/studio/idea', { ...fields, scopeId: randomUUID() })).status, 409);
  assert.equal(store.projects().length, 0);
  const mission = await post('/studio/idea', fields);
  const [project] = store.projects();
  const scope = store.missions.scope(project.id);
  store.missions.saveScope(project.id, { mode: 'mission', workspace: scope.workspace, agentIds: scope.agents, actions: ['build', 'test'] });
  const reviewed = store.missions.details(project.id, mission.split('/').at(-1)).reviewKey;
  assert.equal((await send(mission + '/authorize', { mode: 'mission', reviewed })).status, 409);
  const next = await post('/studio/idea', { ...fields, action: 'yolo', requestId: randomUUID() });
  change();
  await run(1);
  const failed = store.missions.details(next.split('/')[3], next.split('/').at(-1));
  assert.equal(failed.tasks[0].run_state, 'failed');
  assert.equal(failed.prototype.saved, false);
});
