import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { guidedGame } from '../src/guided-game.mjs';
import { studioLead, transitionComparison } from '../src/lead-review.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { storyGame, storyVersion } from '../src/story-game.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { threeGame, threeVersion } from '../src/three-game.mjs';
import { threeStarters } from '../src/three-starters.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const live = { skip: !(chrome && process.env.GAMEBRAIN_TEST_FFMPEG), timeout: 90_000 };
const guided = guidedGame({ complete: true, message: { role: 'assistant', content: JSON.stringify({
  title: 'Beacon', goal: 'Raise the lamp.', action: 'Raise', css: '#scene{color:gold}', play: 'return "Light " + turn;'
}) } });
const story = storyGame({ title: 'Crossing', theme: 'harbor', objective: 'Find the pier.', ending: 'Home!',
  turns: [1, 2, 3].map(i => ({ scene: 'Bell ' + i, advance: 'Follow ' + i, mistake: 'Wait ' + i,
    setback: 'Try again.', ...(i === 2 && { sound: 'bell' }) })) });

async function studio(t, playable = false, model) {
  const root = await mkdtemp(join(tmpdir(), 'gb-cut-'));
  const builds = join(root, 'builds');
  const library = join(root, 'library');
  const store = openStudio(':memory:');
  const webBuilds = createWebBuilds({ storageDirectory: builds });
  const libraryFiles = createLibraryFiles({ sourceDirectory: root, storageDirectory: library });
  const key = 'private-cinematic-test';
  const backend = model && createOpenBotTextBackend({ backend: createOllamaBackend({ model }),
    scratchRoot: root, executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE });
  const runner = model ? createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) })
    : { async listAgents() { return [studioLead, specialistConsultant]; }, validateTask() {} };
  const worker = model && createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const server = createStudioServer({ store, webBuilds, libraryFiles, runner, accessKey: key }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    if (model) { await worker.stop(); await runner.stop(); }
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4 });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { redirect: 'manual', headers: { Cookie: cookie, Origin: origin },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  async function post(path, fields) {
    const result = await send(path, fields);
    assert.equal(result.status, 303, (await result.text()).slice(-420));
    return result.headers.get('location');
  }
  const create = title => store.createProject({ title, creator: 'Studio', description: 'Reach shore.', media: 'game' });
  const project = create('Harbor');
  const other = create('Unrelated');
  const base = '/studio/projects/' + project;
  const scopeId = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan'] });
  async function pin(filename, owner = project) {
    const { assetId, versionId } = await libraryFiles.attach(filename, file => store.library.save(null,
      { title: 'Hidden <name>', label: 'Personal cut', credit: 'Private credit' }, file));
    store.library.pin(owner, assetId, versionId);
    return versionId;
  }
  const filename = 'private-footage.mp4';
  if (playable && process.env.GAMEBRAIN_TEST_CINEMATIC_MP4) {
    await copyFile(process.env.GAMEBRAIN_TEST_CINEMATIC_MP4, join(root, filename));
  } else if (playable) {
    await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG || 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=160x90:rate=12', '-f', 'lavfi', '-i', 'sine=frequency=392', '-t', '2.4',
      '-c:v', 'libx264', '-threads', '1', '-c:a', 'aac', join(root, filename)]);
  } else await writeFile(join(root, filename), 'test video');
  const clip0 = await pin(filename);
  await writeFile(join(root, 'bad.webm'), 'unplayable');
  const bad = await pin('bad.webm');
  const route = id => base + '/revisions/' + id + '/cinematics';
  const get = id => store.revisionWebBuild(project, id).build;
  async function game(html = guided, extra = {}, files = []) {
    const id = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html) }, ...files],
      build => store.addRevision(project, { label: 'Cut ' + randomUUID(), notes: 'Original', destination: 'browser' },
        null, null, { ...build, ...extra }));
    const fields = { clip0, when0: 'move', move0: '1', label: 'Crossing', fingerprint: webBuildFingerprint(get(id)) };
    return { id, fields, path: route(id), save: async overrides => (await post(route(id), { ...fields, ...overrides })).split('=').at(-1) };
  }
  async function open(id, mobile = false) {
    const { chromium } = await import('playwright-core');
    browser ??= await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage(mobile ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : {});
    page.setDefaultTimeout(8000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + base + '/canvas?revision=' + id);
    return { page, frame: page.frameLocator('iframe.web-player') };
  }
  return { store, project, scopeId, other, game, pin, open, clip0, bad, builds, library, base, send, post, get, route, worker, runner };
}

test('cinematics preserve the export and original game, reuse verified video, and re-edit from source', async t => {
  const { game, get, send, post, clip0, bad, builds, project, other, store, route } = await studio(t);
  const { id, path, fields, save } = await game(undefined, {}, [{ path: 'parts/data.json', content: Buffer.from('{}') }]);
  const original = get(id);
  const html = await (await send(path)).text();
  assert.match(html, /Hidden &lt;name&gt;/u);
  assert.equal((await send(path.replace(project, other))).status, 404);
  const next = await save({ when1: 'move', move1: '3', clip1: clip0 });
  const cut = get(next);
  assert.deepEqual(get(id), original);
  assert.equal(cut.cinematic.revisionId, id);
  assert.equal(cut.files.length, 4);
  assert.deepEqual(cut.cinematic.cues.map(item => item.event), ['move-1', 'move-3']);
  assert.equal(await readFile(join(builds, cut.id, 'parts/data.json'), 'utf8'), '{}');
  const runtime = await readFile(join(builds, cut.id, 'gb-cinematics/player.js'), 'utf8');
  for (const secret of [clip0, project, id, 'Private credit', 'Hidden', 'private-footage']) assert.ok(!runtime.includes(secret));
  const edit = await (await send(route(next))).text();
  assert.match(edit, /name="move1"[^>]+value="3"/u);
  store.library.unpin(project, clip0);
  assert.match(await (await send(route(next))).text(), /No longer pinned/u);
  assert.equal((await send(route(next), fields)).status, 409);
  const recut = get((await post(route(next), { ...fields, label: 'Revised', clip0: bad })).split('=').at(-1));
  assert.equal(recut.cinematic.revisionId, id);
  assert.equal(recut.cinematic.cues[0].file, 'clip-1.webm');
  assert.equal(await readFile(join(builds, cut.id, 'gb-cinematics/clip-1.mp4'), 'utf8'), 'test video');
  assert.equal((await readFile(join(builds, recut.id, 'index.html'), 'utf8')).split('gb-cinematics/player.js').length, 2);
});

test('bad events, changed media, other projects and conflicting exports cannot produce a partial cut', async t => {
  const { game, pin, send, other, clip0, library, builds } = await studio(t);
  const { path, fields } = await game();
  const foreign = await pin('private-footage.mp4', other);
  for (const change of [{ clip0: '' }, { clip0: foreign }, { move0: '0' }, { when0: 'lost' }, { fingerprint: 'stale' },
    { when1: 'move', move1: '1', clip1: clip0 }, { clip12: clip0 }]) {
    assert.ok([400, 409].includes((await send(path, { ...fields, ...change })).status));
  }
  const conflict = await game(undefined, {}, [{ path: 'gb-cinematics/player.js', content: Buffer.from('x') }]);
  assert.equal((await send(conflict.path)).status, 409);
  assert.equal((await send((await game('<script>go()</script>')).path)).status, 409);
  assert.equal((await send((await game(undefined, { playableFilm: {} })).path)).status, 409);
  const before = await readdir(builds);
  await writeFile(join(library, clip0), 'changed');
  assert.equal((await send(path, fields)).status, 409);
  assert.deepEqual(await readdir(builds), before);
});

test('saved transition delegates a plan from editing to sound to playability on that exact revision', async t => {
  const { game, route, send, post, store, project, clip0, scopeId } = await studio(t);
  const { save, path } = await game(story, { storyEdit: { storyVersion } });
  const id = await save({ when0: 'advance-1', when1: 'won', clip1: clip0 });
  const fields = { intent: 'team', requestId: randomUUID(), question: 'What should a player expect?', transition: 'advance-1', scopeId };
  for (const invalid of [{ transition: 'lost' }, { scopeId: randomUUID() }]) {
    assert.equal((await send(route(id), { ...fields, ...invalid })).status, 409);
  }
  assert.equal((await send(path, fields)).status, 409);
  const location = await post(route(id), fields);
  const discussion = await (await send(location)).text();
  assert.ok(discussion.includes('Test both exits · advance-1') && discussion.includes(route(id)));
  assert.equal(await post(route(id), fields), location);
  assert.equal((await send(route(id), { ...fields, transition: 'won' })).status, 409);
  const mission = store.missions.details(project, location.split('/').at(-1));
  assert.equal(mission.state, 'draft');
  const tasks = mission.tasks.map(task => JSON.parse(task.input));
  assert.equal(tasks.length, 5);
  assert.deepEqual(tasks[0].specialistWork.crew, ['editor', 'sound-effects-designer', 'playability-specialist']);
  for (let i = 0; i < 4; i++) {
    const source = tasks[i].specialistWork.canvasSource;
    assert.equal(source.canvasReference.revisionId, id);
    assert.equal(source.transition, 'advance-1');
    assert.match(source.body, /cue in gameplay/u);
    assert.match(source.body, /Do not claim/u);
    if (i) assert.equal(tasks[i].canvasQuestion.leadTask, mission.tasks[0].id);
    if (i > 1) assert.equal(tasks[i].canvasQuestion.previousTask, mission.tasks[i - 1].id);
  }
  assert.equal(tasks[4].leadReview.maxTasks, 1);
  assert.equal(tasks[4].leadReview.returnEvent, 'advance-1');
  assert.ok(tasks[4].leadReview.assignments.every(item => item.actions.join() === 'plan'));
  assert.ok(!JSON.stringify(tasks).includes(clip0));
  const auto = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'yolo',
    agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan', 'build'] });
  const automatic = await post(route(id), { ...fields, requestId: randomUUID(), scopeId: auto, 'role-producer': 'yes' });
  const started = store.missions.details(project, automatic.split('/').at(-1));
  assert.equal(started.state, 'ready');
  assert.equal(started.tasks.length, 5);
  assert.ok(started.tasks.every(task => task.action === 'plan'));
  assert.ok(JSON.parse(started.tasks.at(-1).input).leadReview.assignments.every(item => item.actions.join() === 'plan'));
});

test('each transition proposal has a different craft, a muted check and both return paths', () => {
  const crew = ['editor', 'sound-effects-designer'].map((roleId, index) => ({ roleId, number: index + 1, actions: ['plan'] }));
  const { proposal } = transitionComparison(crew, 'move-2');
  const visual = { landmark: 'Light the pier.', tradeoff: 'It may reveal the destination too soon.' };
  const audio = { sound: 'Ring the bell.', caption: 'Pier bell rings', tradeoff: 'It could mask dialogue.' };
  const draft = { visual, audio, recommendation: 2, rationale: 'The bell echoes the arrival.' };
  const { options } = proposal(JSON.stringify(draft)).data.leadProposal;
  assert.deepEqual(options.map(o => o.tasks[0].roleId), crew.map(item => item.roleId));
  assert.match(options[1].goal, /Pier bell rings/u);
  for (const option of options) {
    assert.match(option.goal, /move-2/u);
    assert.match(option.tasks[0].instructions, /Skip.*replay.*muted/u);
  }
  for (const change of [{ recommendation: 3 }, { audio: { ...audio, sound: visual.landmark } }, { audio: { ...audio, caption: '' } }]) {
    assert.throws(() => proposal(JSON.stringify({ ...draft, ...change })), /landmark/u);
  }
  assert.throws(() => transitionComparison(crew.slice(1), 'won'), /editing/u);
});

const model = process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT;
test('local OpenBot crew plans two ways to return to play', { skip: !model, timeout: 600_000 }, async t => {
  const { game, route, store, project, scopeId, post, runner, worker } = await studio(t, false, model);
  const { save } = await game(story, { storyEdit: { storyVersion } });
  const id = await save({ when0: 'advance-1' });
  const path = await post(route(id), { scopeId, intent: 'team', requestId: randomUUID(), transition: 'advance-1',
    question: 'After the ferry arrives, I want players to find the pier. Teach me how to cue the next action after watching or skipping.' });
  const details = () => store.missions.details(project, path.split('/').at(-1));
  assert.equal(await worker.tick(), false);
  await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  for (let i = 0; i < 10; i++) { await worker.tick(); await runner.stop(); }
  const { complete, tasks } = details();
  assert.ok(complete, JSON.stringify(tasks.map(task => [task.run_state, task.last_error])));
  const { options } = JSON.parse(tasks.at(-1).lead_proposal);
  assert.deepEqual(options.map(option => option.tasks.map(task => task.action)), [['plan'], ['plan']]);
  assert.deepEqual(options.map(option => option.tasks[0].roleId), ['editor', 'sound-effects-designer']);
  t.diagnostic(tasks.map(task => task.specialist + ' · ' + (task.answer ?? '').slice(0, 290)).join('\n'));
  t.diagnostic(options.map(option => option.goal).join('\n'));
});

async function ready(frame) {
  const video = frame.locator('#gb-cinematic video');
  await video.waitFor();
  await video.evaluate(node => node.readyState >= 2 || new Promise((resolve, reject) => {
    node.onloadeddata = () => resolve(true);
    node.addEventListener('error', () => reject(new Error(node.error.message)));
  }));
  return video;
}

test('a phone-sized Canvas can preview, save and play two moves, with pause, mute, skip and restart', live, async t => {
  const { game, clip0, open, get, library, builds } = await studio(t, true);
  const { id } = await game();
  const { page } = await open(id, true);
  const link = page.getByRole('link', { name: 'Add cinematics' });
  await page.goto(new URL(await link.getAttribute('href'), page.url()).href);
  const firstTitle = page.locator('[name=clip0] option').nth(1);
  assert.match(await firstTitle.textContent(), /Hidden <name> · Personal cut/u);
  await page.selectOption('[name=clip0]', clip0);
  assert.equal(await page.locator('[data-credit-line]').innerText(), 'Private credit');
  assert.match(await firstTitle.textContent(), /Hidden <name> · Personal cut/u);
  await page.locator('video').evaluate(node => node.play());
  await page.locator('video').evaluate(node => node.pause());
  await page.getByText('Add event').click();
  await page.selectOption('[name=clip1]', clip0);
  await page.getByText('Add event').click();
  await page.getByText('Remove event').last().click();
  assert.equal(await page.locator('fieldset').count(), 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.fill('[name=label]', 'Watch the first two moves');
  await page.getByText('Save and play').click();
  await page.getByRole('link', { name: 'Edit cinematics' }).waitFor();
  const saved = get(new URL(page.url()).searchParams.get('revision'));
  assert.deepEqual(await readFile(join(builds, saved.id, 'gb-cinematics/clip-1.mp4')), await readFile(join(library, clip0)));
  const frame = page.frameLocator('iframe.web-player');
  const action = frame.locator('#action');
  await action.tap();
  const video = await ready(frame);
  await frame.locator('#gb-pause').tap();
  assert.equal(await video.evaluate(node => node.paused), true);
  await frame.locator('#gb-mute').tap();
  assert.equal(await video.evaluate(node => node.muted), true);
  await frame.locator('#gb-pause').tap();
  await frame.locator('#gb-skip').tap();
  await video.waitFor({ state: 'detached' });
  assert.equal(await frame.locator('#moves').innerText(), '1');
  await action.tap();
  await ready(frame);
  assert.equal(await video.evaluate(node => node.muted), true);
  await video.waitFor({ state: 'detached', timeout: 15000 });
  assert.equal(await frame.locator('#status').innerText(), 'Light 2');
  await action.tap();
  assert.equal(await frame.locator('dialog').count(), 0);
  await frame.locator('#reset').tap();
  await action.tap();
  await ready(frame);
  await page.keyboard.press('Escape');
  await video.waitFor({ state: 'detached' });
  assert.equal(await action.evaluate(node => node === document.activeElement), true);
  const discuss = page.getByRole('link', { name: /Ask the transition team/u });
  await page.goto(new URL(await discuss.getAttribute('href'), page.url()).href);
  await page.selectOption('[name=transition]', 'move-2');
  await page.getByRole('button', { name: 'Draft team discussion' }).tap();
  await page.waitForURL('**/missions/*');
  await page.getByRole('heading', { name: 'Plan the return to play' }).first().waitFor();
});

test('decisions, setbacks and both endings ignore underlying shortcuts and return to the right action', live, async t => {
  const { game, clip0, open } = await studio(t, true);
  const { save } = await game(story, { storyEdit: { storyVersion } });
  const id = await save({ when0: 'advance-1', clip1: clip0, when1: 'setback', clip2: clip0, when2: 'lost', clip3: clip0, when3: 'won' });
  const { page, frame } = await open(id);
  await frame.locator('#sound').click();
  async function choose(name, expected) {
    await frame.getByRole('button', { name }).click();
    await ready(frame);
    if (name === 'Follow 1') assert.equal(await frame.locator('#replay').isHidden(), true);
    for (const key of ['a', 'b', 'r']) await page.keyboard.press(key);
    await frame.locator('#gb-skip').click();
    assert.equal(await frame.locator('#moves').innerText(), String(expected));
  }
  await choose('Wait 1', 1);
  await choose('Wait 1', 2);
  assert.equal(await frame.locator('#turn').textContent(), 'Game over');
  assert.equal(await frame.locator('#reset').evaluate(node => node === document.activeElement), true);
  await page.keyboard.press('r');
  await choose('Follow 1', 1);
  assert.equal(await frame.locator('#replay').isVisible(), true);
  await frame.getByRole('button', { name: 'Follow 2' }).click();
  await choose('Follow 3', 3);
  assert.equal(await frame.locator('#turn').textContent(), 'Complete');
});

test('Three.js stops the clock, releases held keys and gives terminal events priority over moves', live, async t => {
  const { game, clip0, bad, open } = await studio(t, true);
  const html = await threeGame({ ...threeStarters.rain.game, update: 'g.score(Math.floor(t * 1000));',
    onRight: 'throw new Error("Fixture fault");' });
  const { save } = await game(html, { modelTrial: { threeVersion } });
  const id = await save({ clip1: clip0, when1: 'lost', clip2: bad, when2: 'move', move2: '2' });
  const { page, frame } = await open(id);
  const left = frame.locator('#left');
  await left.waitFor();
  await left.focus();
  await page.keyboard.down('ArrowLeft');
  await ready(frame);
  assert.equal(await left.evaluate(node => node.classList.contains('pressed')), false);
  const score = frame.locator('#score');
  const paused = await score.innerText();
  await page.keyboard.press('r');
  await score.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
  assert.equal(await score.innerText(), paused);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Escape');
  await left.click();
  const video = await ready(frame);
  assert.match(await video.getAttribute('src'), /clip-1\.mp4$/u);
  await frame.locator('#gb-skip').click();
  assert.equal(await frame.locator('#result').textContent(), 'Lost');
  await frame.locator('#reset').click();
  assert.equal(await frame.locator('#moves').innerText(), '0');
  await frame.locator('#right').click();
  assert.equal(await frame.locator('#result').textContent(), 'Game error');
  assert.equal(await frame.locator('dialog').count(), 0);
});

test('an engine export can await one clip, recover from bad media and continue after a skip', live, async t => {
  const { game, clip0, bad, open, send, post, base, store, project } = await studio(t, true);
  const { save, path, fields } = await game(`<!doctype html><html><head><title>Gate</title></head><body>
    <button id="gate">Open</button><button id="broken">Back</button><output></output><script>
    const result=document.querySelector('output');
    const api=window.GameBrainCinematics;
    broken.onclick=async()=>{result.textContent=await api.play('broken')};
    gate.onclick=async()=>{
      const a=api.play('gate.open'),b=api.play('gate.open');
      result.textContent=[a===b,await api.play('other'),await api.play('broken'),await a,api.active].join()
    };
    </script></body></html>`);
  assert.equal((await send(path, { ...fields, when0: 'custom', event0: '../unsafe' })).status, 400);
  const id = await save({ when0: 'custom', event0: 'gate.open', clip1: bad, when1: 'custom', event1: 'broken' });
  const download = await send(base + '/revisions/' + id + '/play/export');
  assert.equal(download.status, 200);
  const zip = Buffer.from(await download.arrayBuffer());
  assert.ok(zip.includes('gb-cinematics/player.js') && zip.includes('gb-cinematics/clip-1.mp4'));
  assert.ok(!zip.includes(clip0) && !zip.includes('private-footage.mp4'));
  const { frame, page } = await open(id);
  await frame.locator('#broken').click();
  await frame.getByText('Video unavailable.', { exact: false }).waitFor();
  assert.equal(await frame.locator('output').textContent(), 'error');
  await frame.locator('#gate').click();
  await ready(frame);
  await frame.locator('#gb-skip').click();
  assert.equal(await frame.locator('output').textContent(), 'true,unbound,busy,skipped,false');
  // Exercise the audience route only in the isolated in-memory test Studio.
  const revision = base + '/revisions/' + id;
  assert.equal((await send(revision + '/publish', {})).status, 409);
  await post(revision + '/review', { decision: 'accepted', reviewer: 'Test', evidence: 'Exercised both clips.' });
  await post(revision + '/publish', {});
  store.library.unpin(project, clip0);
  const release = store.catalog()[0].id;
  await page.context().clearCookies();
  await page.goto(new URL('/releases/' + release + '/play', page.url()).href);
  const audience = page.frameLocator('iframe');
  await audience.locator('#gate').click();
  await ready(audience);
  await audience.locator('#gb-skip').click();
  assert.equal(await audience.locator('output').textContent(), 'true,unbound,busy,skipped,false');
  assert.ok(!(await page.content()).includes(clip0));
});
