import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createModelTrial, modelTrialSpecialist } from '../src/model-trial.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { storyGame } from '../src/story-game.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const executable = process.env.GAMEBRAIN_TEST_CHROMIUM;
const realModel = process.env.GAMEBRAIN_TEST_IDEA_MODEL;
const game = `<!doctype html><html><body>
<button id="action">Row</button><button id="reset">Restart</button><output id="moves">0</output>
<script>const count = document.querySelector('#moves');
document.querySelector('#action').onclick = () => count.textContent = Number(count.textContent) + 1;
document.querySelector('#reset').onclick = () => count.textContent = 0;</script></body></html>`;

async function studio(t, { offline, model, html = game, story } = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-idea-')));
  const store = openStudio(':memory:');
  const builds = join(root, 'builds');
  const webBuilds = createWebBuilds({ storageDirectory: builds });
  const workbenchFiles = createWorkbenchFiles(join(root, 'workbench'));
  const requests = [];
  let digest = 'f'.repeat(64);
  const installed = model && createOllamaBackend({ model });
  const backend = { ...installed, provider: 'ollama', model: model || 'studio:7b',
    installedDigest: installed?.installedDigest ?? (async () => digest),
    async complete(request) {
      requests.push(request);
      if (installed) return installed.complete(request);
      const content = request.prototype ? JSON.stringify(story ?? { html }) : 'Specialist handoff ' + requests.length;
      return { complete: true, message: { role: 'assistant', content } };
    } };
  let clock = Date.now();
  const localText = offline ? undefined : createLocalTextRunner({ jobs: store.ollamaJobs, backend, clock: () => clock });
  const modelTrial = offline ? undefined : createModelTrial({ jobs: store.modelTrialJobs, webBuilds,
    backends: new Map([['studio', backend]]), clock: () => clock });
  const browserQa = executable && createBrowserQaRunner({ jobs: store.browserQaJobs, workbenchFiles, executable, webBuilds,
    getRevision: (projectId, revisionId) => store.revisionWebBuild(projectId, revisionId) });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, modelTrial, localText, browserQa });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  const accessKey = 'only-for-local-idea-testing';
  const server = createStudioServer({ store, runner, accessKey, webBuilds, workbenchFiles,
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
  return { store, origin, cookie, post, page, send, form, fields, worker, run, builds, requests, change: () => { digest = 'a'.repeat(64); } };
}

test('Save a private idea without a model or any permissions', async t => {
  const { store, post, send, page, form, fields } = await studio(t, { offline: true });
  assert.match(await page('/studio'), /Start from an idea/u);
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
  assert.doesNotMatch(await page('/'), /Night crew|Moon ferry|private&lt;/u);
});

async function play(t, model) {
  const { store, post, page, send, fields, worker, run, requests, builds } = await studio(t, { model });
  const payload = { ...fields, crew: 'team', ...(executable && { phone: 'yes' }) };
  const mission = await post('/studio/idea', payload);
  const [, , , project, , id] = mission.split('/');
  const base = '/studio/projects/' + project;
  assert.equal(await post('/studio/idea', payload), mission);
  assert.equal((await send('/studio/idea', { ...payload, action: 'yolo' })).status, 409);
  assert.equal(store.projects().length, 1);
  assert.equal(store.missions.list(project).length, 1);
  const planned = store.missions.details(project, id);
  assert.equal(planned.state, 'draft');
  assert.deepEqual(planned.tasks.map(task => task.action), ['plan', 'plan', 'build', ...(executable ? ['test'] : [])]);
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
  assert.ok(requests[1].messages[1].content.includes(JSON.stringify(designer.answer.slice(0, 100)).slice(1, -1)));
  for (const text of [designer.answer, playability.answer, fields.brief]) {
    assert.ok(requests[2].messages[1].content.includes(text.slice(0, 1100)));
  }
  const { revisionId } = done.prototype;
  const saved = store.revisionWebBuild(project, revisionId).build;
  assert.equal(saved.modelTrial.promptSha256, createHash('sha256').update(JSON.stringify(requests[2].messages)).digest('hex'));
  assert.equal(JSON.parse(build.model_trial_result).digest, saved.modelTrial.digest);
  assert.equal(store.projectDetails(project).revisions.length, 1);
  assert.equal(store.browserBuildJobs.list(project).length, 0);
  assert.equal(store.projects()[0].release_id, null);
  assert.match(await page(mission), /Play on Canvas/u);
  assert.match(await page(base + '/canvas'), /sandbox="allow-scripts allow-pointer-lock"/u);
  if (executable) {
    const report = store.browserQaJobs.get(project, done.tasks.at(-1).delivery_id);
    assert.equal(report.outcome, 'passed');
    assert.equal(report.passed, 5);
    assert.equal(report.manifestSha256, webBuildFingerprint(saved));
  }
  if (model) {
    t.diagnostic('Builder ' + saved.modelTrial.model + ' · ' + saved.files[0].sha256);
    if (process.env.GAMEBRAIN_TEST_IDEA_HTML) await writeFile(process.env.GAMEBRAIN_TEST_IDEA_HTML,
      await readFile(join(builds, saved.id, 'index.html')), { flag: 'wx' });
  }
}

test('One installed model plans, builds and saves a private Canvas revision after approval', t => play(t));
test('Installed Ollama builds Moon ferry from both studio handoffs', { skip: !realModel }, t => play(t, realModel));

const story = { title: 'Moon Ferry', objective: 'Bring three lights home.', theme: 'harbor',
  turns: ['Foam marks the reef.', 'A gust hits the lantern.', 'The harbor lies due east.'].map((scene, i) =>
    ({ scene, advance: 'Safe course ' + i, mistake: 'Unsafe course ' + i, setback: 'Lost a light.' })), ending: 'Harbor lit' };

test('Illustrated games reject broken choices and treat model output as inert data', () => {
  const hostile = '</script><script>alert(1)</script>$&';
  const markup = storyGame({ ...story, title: hostile });
  assert.ok(!markup.includes(hostile));
  assert.equal(JSON.parse(markup.match(/application\/json">(.+)<\/script>/u)[1]).title, hostile);
  assert.throws(() => storyGame({ ...story, turns: [] }));
  assert.throws(() => storyGame({ ...story, turns: story.turns.map(turn => ({ ...turn, mistake: turn.advance })) }));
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
    await page.getByText('Start from an idea').tap();
    await page.getByRole('link', { name: 'Moon Ferry' }).tap();
    await page.waitForURL('**/studio/idea?starter=tide');
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    await page.getByText('Review mission').tap();
    await page.getByText('Approve mission and queue work').tap();
    await page.locator('form[action$="/pause"]').first().waitFor({ state: 'attached' });
    await run(4);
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
    assert.equal(reports[0].outcome, 'passed');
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
    await page.getByText('Save and play revision').tap();
    await page.waitForURL('**/canvas?revision=*');
    assert.equal(await player.locator('#scene').textContent(), 'The tide is rising.');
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
  assert.equal(report.passed, 4);
  assert.match(await page('/studio/projects/' + project + '/canvas'), /Phone check failed/u);
  assert.equal(report.revisionId, done.prototype.revisionId);
  assert.equal(store.workbench.finding(project, report.finding_id).revision_id, report.revisionId);
  assert.equal(store.latestRevision(project).id, report.revisionId);
  assert.equal(store.projects()[0].release_id, null);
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
