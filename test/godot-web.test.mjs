import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const fixture = new URL('../fixtures/godot/weather-signal/', import.meta.url);
const nativeGodot = process.env.GAMEBRAIN_TEST_GODOT_WEB;
const browserExecutable = process.env.GAMEBRAIN_TEST_CHROMIUM;

test('Godot Web missions respect approval and refuse changed export settings', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-godot-web-test-')));
  const workspace = join(root, 'game');
  const state = join(root, 'studio');
  const scratchRoot = join(state, 'godot-web-work');
  const storageDirectory = join(state, 'web-builds');
  await cp(fileURLToPath(fixture), workspace, { recursive: true });
  await mkdir(state);
  const store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  const webBuilds = createWebBuilds({ storageDirectory });
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot: join(state, 'godot-builds'),
    executable: nativeGodot ?? process.execPath, web: { studioState: state, scratchRoot, webBuilds } });
  const workbenchFiles = createWorkbenchFiles(join(state, 'workbench'));
  const browserQa = browserExecutable && createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles,
    getRevision: store.revisionWebBuild, executable: browserExecutable });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot, browserQa });
  const key = 'fixture-for-godot-browser-build';
  const server = createStudioServer({ store, runner, accessKey: key, webBuilds, workbenchFiles });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const fields = { title: 'Weather Signal', creator: 'GameBrain', media: 'game', description: 'Restore the relay.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = `/studio/projects/${project}`;
  const missions = store.missions;
  let time = Date.now();
  const worker = createMissionWorker({ missions, runner, clock: () => time });
  let cookie = '';
  function send(path, fields, authenticated = true) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, ...(authenticated && { Cookie: cookie }) }, body: fields && new URLSearchParams(fields) });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  async function run(path) {
    const id = path.split('/').at(-1);
    const draft = missions.details(project, id);
    assert.equal(await worker.tick(), false);
    assert.ok(!store.browserBuildJobs.list(project).some(build => build.mission_id === id));
    await post(path + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    time += 4_000;
    assert.equal(await worker.tick(), true);
    return missions.details(project, id).tasks[0];
  }

  const login = await send('/studio/sign-in', { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const route = base + '/missions/godot-web';
  assert.equal((await send(route, { preset: 'Web' })).status, 409);
  missions.saveScope(project, { workspace, mode: 'mission', agentIds: [godotSpecialist.id], actions: ['build'] });
  assert.match(await (await send(base + '/missions')).text(), /Draft Godot Web build/u);
  const presetPath = join(workspace, 'export_presets.cfg');
  const original = await readFile(presetPath, 'utf8');
  const draft = await post(route, { preset: 'Web' });
  assert.match(await (await send(draft)).text(), /Godot export recipe[\s\S]*Web preset[\s\S]*Preset SHA-256/u);
  const taskId = missions.details(project, draft.split('/').at(-1)).tasks[0].id;
  assert.equal((await send(`${draft}/tasks/${taskId}/remove`, {})).status, 409);
  await writeFile(presetPath, original + '\n; changed after review\n');
  const failed = await run(draft);
  assert.equal(failed.run_state, 'failed');
  assert.match(failed.answer, /settings changed after review/u);
  assert.deepEqual(await readdir(scratchRoot), []);
  await writeFile(presetPath, original);

  await t.test('native Godot exports a checked playable revision through Studio', { skip: !nativeGodot, timeout: 180_000 }, async t => {
    const wrongPlatform = await run(await post(route, { preset: 'Linux Desktop' }));
    assert.match(wrongPlatform.answer, /uniquely named Godot Web export preset/u);
    await writeFile(presetPath, original.replace('variant/thread_support=false', 'variant/thread_support=true'));
    const threaded = await run(await post(route, { preset: 'Web' }));
    assert.match(threaded.answer, /Disable variant\/thread_support/u);
    await writeFile(presetPath, original);

    const buildMission = await post(route, { preset: 'Web' });
    const completed = await run(buildMission);
    assert.equal(completed.run_state, 'completed', completed.answer);
    assert.match(completed.answer, /passed res:\/\/smoke\.gd and exported Web/u);
    assert.match(await (await send(buildMission)).text(), /Use build in a revision/u);
    const [receipt] = store.browserBuildJobs.list(project);
    assert.equal(receipt.tool, 'godot');
    assert.deepEqual(store.godotJobs.builds(project), []);
    const revisionRoute = base + '/revisions';
    const reviewFields = { browserBuildId: receipt.id, label: 'Godot Web 1', destination: 'browser', notes: 'Checked export.' };
    assert.equal((await send(revisionRoute.replace(project, other), reviewFields)).status, 404);
    await post(revisionRoute, reviewFields);
    const [revision] = store.projectDetails(project).revisions;
    const { build } = store.revisionWebBuild(project, revision.id);
    await webBuilds.verify(build);
    assert.equal(revision.browserBuild.smoke, 'res://smoke.gd');
    assert.match(await (await send(base)).text(), /Godot [^<]+ build evidence/u);
    assert.deepEqual(await readdir(scratchRoot), []);
    assert.equal(await readFile(presetPath, 'utf8'), original);
    assert.ok(!(await readdir(workspace)).includes('.godot'));
    const play = `${revisionRoute}/${revision.id}/play`;
    const anonymous = await send(play, undefined, false);
    assert.equal(anonymous.status, 303);
    assert.equal(anonymous.headers.get('location'), '/studio/sign-in');
    const html = await (await send(play)).text();
    const assets = /src="(\/screen-assets\/[^"/]+\/)"/u.exec(html)?.[1];
    assert.ok(assets, html);
    const response = await fetch(origin + assets + 'index.wasm', { headers: { Range: 'bytes=0-7' } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-type'), 'application/wasm');
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [0, 97, 115, 109, 1, 0, 0, 0]);
    assert.equal((await send(`${revisionRoute}/${revision.id}/publish`, {})).status, 409);

    await t.test('Chrome plays the private WebAssembly build and boots the published release', { skip: !browserExecutable }, async () => {
      missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserQaSpecialist.id], actions: ['test'] });
      const keys = ['Tab', 'Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'Tab', 'Enter', 'Enter', 'Enter'];
      const plan = ['expect log | Weather Signal station panel ready.', 'click #canvas | 8,8',
        ...keys.map(key => 'press #canvas | ' + key), 'expect log | Signal restored.'].join('\n');
      const qa = await post(base + '/workbench/browser-qa', { profile: 'phone', revisionId: revision.id, plan });
      const result = await run(qa);
      assert.equal(result.run_state, 'completed', result.answer);
      const [report] = store.browserQaJobs.list(project, revision.id);
      assert.equal(report?.outcome, 'passed', result.answer);
      assert.equal(report.passed, 12);
      assert.equal(report.image.type, 'image/png');
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: browserExecutable, chromiumSandbox: true, args: ['--enable-unsafe-swiftshader'] });
      try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const equals = cookie.indexOf('=');
        await context.addCookies([{ name: cookie.slice(0, equals), value: cookie.slice(equals + 1), url: origin }]);
        const page = await context.newPage();
        async function boot(path) {
          const ready = page.waitForEvent('console', { predicate: item => item.text() === 'Weather Signal station panel ready.', timeout: 45_000 });
          await Promise.all([page.goto(origin + path), ready]);
          assert.ok(await page.frameLocator('iframe.web-player').locator('#canvas').isVisible());
        }
        await boot(play);
        await post(`${revisionRoute}/${revision.id}/review`, { reviewer: 'Owner', decision: 'accepted', evidence: 'Godot scene initialized.' });
        await post(`${revisionRoute}/${revision.id}/publish`, {});
        const { release_id: releaseId } = store.projectDetails(project).listing;
        await context.clearCookies();
        await boot(`/releases/${releaseId}/play`);
      } finally {
        await browser.close();
      }
    });
  });
});
