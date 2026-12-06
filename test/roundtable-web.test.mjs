import assert from 'node:assert/strict';
import { exec } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { roundtableTeam } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const godotExecutable = process.env.GAMEBRAIN_TEST_GODOT_WEB;
const nativeVite = process.env.GAMEBRAIN_TEST_VITE === '1';
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;

async function studio(t, specialist) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-roundtable-web-')));
  const workspace = join(root, 'workspace');
  const state = join(root, 'studio');
  await mkdir(workspace);
  await mkdir(state);
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  const webBuilds = createWebBuilds({ storageDirectory: join(state, 'web-builds') });
  const models = [];
  const version = { studioState: state, scratchRoot: join(state, 'scratch'), webBuilds };
  let at = Date.now();
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: 'ollama', model: 'browser-roundtable-fixture', async installedDigest() { return 'c'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      let content = 'Keep the relay playable and review the browser build.';
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
        models.push(packet);
        const assignment = packet.assignments.find(entry => entry.agentId === specialist.id);
        const option = (title, goal, instructions) => ({ title, goal, tradeoff: 'Review the saved browser output in Studio.',
          tasks: [{ assignment: assignment.number, action: 'build', instructions }] });
        content = JSON.stringify({ recommendation: 2, rationale: 'Review the working relay before marketing.', options: [
          option('Inspect the export', 'Confirm a browser asset exists.', 'Build and inspect its output.'),
          option('Run the browser pipeline', 'Save an export for playtesting.', 'Build the relay for a private playtest.')
        ] });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const browserBuild = createBrowserBuildRunner({ jobs: store.browserBuildJobs, ...version });
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot: join(state, 'godot-builds'),
    executable: godotExecutable ?? process.execPath, web: version, clock: () => at });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText, browserBuild, godot });
  const accessKey = 'gamebrain-web-roundtable-fixture';
  const app = createStudioServer({ store, runner, accessKey, webBuilds }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (app.listening) await new Promise(resolve => app.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(app, 'listening');
  const origin = `http://127.0.0.1:${app.address().port}`;
  let cookie = '';
  function send(path, fields, signedIn = true) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, ...(signedIn && { Cookie: cookie }) }, body: fields && new URLSearchParams(fields) });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Weather Signal', media: 'game', creator: 'GameBrain', description: 'Tune the relay.' });
  const base = `/studio/projects/${project}`;
  const briefId = store.postBrief(project, { id: randomUUID(), brief: 'Build a private browser version of the relay.' });
  const { missions } = store;
  const scopeId = missions.saveScope(project, { workspace, mode: 'yolo', actions: ['plan', 'build', 'improve'],
    agentIds: [...roundtableTeam.map(role => role.id), browserBuildSpecialist.id, godotSpecialist.id] });
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  async function tick() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const fields = () => ({ group: 'production-roundtable', briefId, expectedScopeId: scopeId, requestId: randomUUID() });
  const route = `${base}/missions/lead-review`;
  async function handoff(parent) {
    for (let step = 0; step < roundtableTeam.length * 2; step++) await tick();
    const lead = missions.details(project, parent.split('/').at(-1)).tasks.at(-1);
    const linked = JSON.parse(lead.proposal_missions);
    assert.deepEqual(Object.keys(linked), ['1']);
    const child = missions.details(project, linked[1]);
    assert.equal(child.state, 'ready');
    assert.deepEqual(models.at(-1).assignments.map(entry => [entry.agentId, entry.actions]), [[specialist.id, ['build']]]);
    assert.doesNotMatch(JSON.stringify(models.at(-1)), /sourceSha256|cliSha256|presetHash/u);
    return { child, alternative: `${parent}/tasks/${lead.id}/proposal` };
  }
  async function build(child) {
    await tick();
    await tick();
    return missions.details(project, child.id).tasks[0];
  }
  async function attach(task) {
    assert.equal(task.run_state, 'completed', task.answer);
    assert.equal((await send(`${base}/missions/${task.mission_id}`)).status, 200);
    await post(`${base}/revisions`, { label: 'Automatic browser export', destination: 'browser', browserBuildId: task.delivery_id,
      notes: 'Ready for a private playtest.' });
    const [revision] = store.projectDetails(project).revisions;
    const { build } = store.revisionWebBuild(project, revision.id);
    await webBuilds.verify(build);
    assert.equal((await send(`${base}/revisions/${revision.id}/play`, undefined, false)).status, 303);
    assert.deepEqual(store.catalog(), []);
    return { build, play: `${base}/revisions/${revision.id}/play` };
  }
  return { workspace, store, project, route, origin, cookie, fields, post, send, handoff, build, attach };
}

test('production roundtable builds a frozen Vite export for private browser play', { timeout: 150_000 }, async t => {
  const app = await studio(t, browserBuildSpecialist);
  const { workspace } = app;
  const html = join(workspace, 'index.html');
  const cli = join(workspace, 'node_modules/vite/bin/vite.js');
  if (nativeVite) {
    for (const file of ['index.html', 'station.mjs', 'radio.mjs', 'package.json', 'package-lock.json']) {
      await cp(new URL(`../fixtures/three/weather-signal/${file}`, import.meta.url), join(workspace, file));
    }
    await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 120_000 });
  } else {
    await mkdir(join(workspace, 'node_modules/vite/bin'), { recursive: true });
    await writeFile(join(workspace, 'package-lock.json'), '{"packages":{"node_modules/vite":{"version":"1.2.3"}}}');
    await writeFile(join(workspace, 'node_modules/vite/package.json'), '{"name":"vite","version":"1.2.3"}');
    await writeFile(cli, `const { mkdirSync, copyFileSync } = require('node:fs');
const output = process.argv.at(-1); mkdirSync(output); copyFileSync('index.html', output + '/index.html');`);
    await writeFile(html, '<!doctype html><h1>Weather Signal</h1>');
  }
  const original = await readFile(html, 'utf8');
  const staleParent = await app.post(app.route, app.fields());
  await writeFile(html, original + '\n<!-- Changed after convening -->');
  const stale = await app.handoff(staleParent);
  assert.match((await app.build(stale.child)).answer, /Vite source changed/u);
  assert.deepEqual(app.store.browserBuildJobs.list(app.project), []);

  const toolParent = await app.post(app.route, app.fields());
  const originalCli = await readFile(cli);
  await writeFile(cli, Buffer.concat([originalCli, Buffer.from('\n// Changed launcher')]));
  const staleTool = await app.handoff(toolParent);
  assert.match((await app.build(staleTool.child)).answer, /Vite launcher or Node version changed/u);
  await writeFile(cli, originalCli);

  const current = await app.handoff(await app.post(app.route, app.fields()));
  const draft = await app.post(current.alternative, { option: '0' });
  const alternate = app.store.missions.details(app.project, draft.split('/').at(-1));
  assert.equal(alternate.state, 'draft');
  assert.deepEqual(JSON.parse(alternate.tasks[0].input).viteBuild, JSON.parse(current.child.tasks[0].input).viteBuild);
  const { build, play } = await app.attach(await app.build(current.child));
  assert.equal(build.provenance.tool, 'vite');
  assert.equal(build.provenance.sourceSha256, JSON.parse(current.child.tasks[0].input).viteBuild.sourceSha256);
  if (nativeVite && chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const [name, value] = app.cookie.split('=');
      await page.context().addCookies([{ name, value, url: app.origin }]);
      await page.goto(app.origin + play);
      const game = page.frameLocator('iframe');
      await game.getByLabel('Channel').selectOption('7');
      for (let pulse = 0; pulse < 3; pulse++) await game.getByRole('button', { name: 'Send a pulse' }).tap();
      await game.getByText('Signal restored.', { exact: true }).waitFor();
    } finally {
      await browser.close();
    }
  }
});

test('production roundtable checks the selected preset and builds a frozen Godot Web export', { skip: !godotExecutable, timeout: 150_000 }, async t => {
  const app = await studio(t, godotSpecialist);
  await cp(new URL('../fixtures/godot/weather-signal/', import.meta.url), app.workspace, { recursive: true });
  const presetPath = join(app.workspace, 'export_presets.cfg');
  await writeFile(presetPath, (await readFile(presetPath, 'utf8')).replace('name="Web"', 'name="Browser QA"'));
  const unselected = await app.send(app.route, app.fields());
  assert.equal(unselected.status, 409);
  assert.match(await unselected.text(), /uniquely named Godot Web export preset/u);
  const preset = { godotPreset: 'Browser QA' };
  const staleParent = await app.post(app.route, { ...app.fields(), ...preset });
  const tuning = join(app.workspace, 'tuning.json');
  await writeFile(tuning, (await readFile(tuning, 'utf8')) + '\n');
  const stale = await app.handoff(staleParent);
  assert.match((await app.build(stale.child)).answer, /Godot source changed/u);
  assert.deepEqual(app.store.browserBuildJobs.list(app.project), []);

  const current = await app.handoff(await app.post(app.route, { ...app.fields(), ...preset }));
  const input = JSON.parse(current.child.tasks[0].input).godotWeb;
  const { build } = await app.attach(await app.build(current.child));
  assert.equal(build.provenance.tool, 'godot');
  assert.equal(build.provenance.version, input.expectedVersion);
  assert.equal(build.provenance.sourceSha256, input.sourceSha256);
  assert.equal(build.provenance.preset, 'Browser QA');
  assert.equal(build.provenance.smoke, 'res://smoke.gd');
});
