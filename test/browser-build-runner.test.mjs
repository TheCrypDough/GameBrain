import assert from 'node:assert/strict';
import { exec } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { browserAssetPath, browserAssetSelection } from '../src/browser-assets.mjs';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { browserQaPlan, browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { councilPacket } from '../src/review-council.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const runShell = promisify(exec);
const realVite = process.env.GAMEBRAIN_TEST_VITE === '1';
const testChromium = process.env.GAMEBRAIN_TEST_CHROMIUM;
const viteFixture = new URL('../fixtures/three/weather-signal/', import.meta.url);
const version = '1.0.0';
const mockTool = `
  import assert from 'node:assert/strict';
  import { access, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
  import { join } from 'node:path';
  const [action, base, relative, out, output] = process.argv.slice(2);
  assert.deepEqual([action, base, relative, out], ['build', '--base', './', '--outDir']);
  assert.match(process.cwd(), /vite-[^\\\\/]+[\\\\/]project$/);
  assert.ok((await realpath('node_modules/vite')).includes('workspace'));
  assert.equal(await access('private-state').then(() => true, () => false), false);
  assert.equal(await access('dist').then(() => true, () => false), false);
  await mkdir(join(output, 'assets'), { recursive: true });
  await writeFile(join(output, 'index.html'), await readFile('index.html'));
  await writeFile(join(output, 'assets', 'controls.js'), 'export const channel = 7;');
`;

async function setup(t, native) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-vite-proof-')));
  const workspace = join(root, 'workspace');
  const studioState = join(workspace, 'private-state');
  const scratchRoot = join(studioState, 'browser-work');
  const storageDirectory = join(studioState, 'web-builds');
  const key = 'gamebrain-browser-build-proof-key';
  await mkdir(studioState, { recursive: true });
  const store = openStudio(join(studioState, 'studio.sqlite'));
  const webBuilds = createWebBuilds({ storageDirectory });
  const workbenchFiles = createWorkbenchFiles(join(studioState, 'workbench'));
  const browserBuild = createBrowserBuildRunner({ jobs: store.browserBuildJobs, scratchRoot, studioState, webBuilds });
  const browserQa = native && testChromium ? createBrowserQaRunner({ jobs: store.browserQaJobs, executable: testChromium,
    getRevision: store.revisionWebBuild, webBuilds, workbenchFiles }) : undefined;
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, browserBuild, browserQa });
  const server = createStudioServer({ store, runner, accessKey: key, webBuilds, workbenchFiles });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });

  if (native) {
    for (const name of ['index.html', 'station.mjs', 'radio.mjs', 'package.json', 'package-lock.json']) {
      await cp(fileURLToPath(new URL(name, viteFixture)), join(workspace, name));
    }
    await runShell('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 120_000 });
  } else {
    await mkdir(join(workspace, 'node_modules', 'vite', 'bin'), { recursive: true });
    await writeFile(join(workspace, 'package.json'), JSON.stringify({ name: 'browser-fixture', devDependencies: { vite: version } }));
    await writeFile(join(workspace, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/vite': { version } } }));
    await writeFile(join(workspace, 'node_modules', 'vite', 'package.json'), JSON.stringify({ name: 'vite', version, type: 'module' }));
    await writeFile(join(workspace, 'node_modules', 'vite', 'bin', 'vite.js'), mockTool);
    await writeFile(join(workspace, 'index.html'), '<h1>Browser build fixture</h1><script type="module" src="./assets/controls.js"></script>');
  }
  const preexistingDist = join(workspace, 'dist');
  await mkdir(preexistingDist);
  await writeFile(join(preexistingDist, 'old.txt'), 'Existing export stays in the workspace.');
  const html = await readFile(join(workspace, 'index.html'), 'utf8');

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  function send(path, fields, anonymous = false) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
      headers: { Origin: origin, Cookie: anonymous ? '' : cookie }, body: fields && new URLSearchParams(fields) });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const login = await send('/studio/sign-in', { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Browser signal', creator: 'Fixture', media: 'game', description: 'Review a recorded build.' };
  const project = store.createProject(fields);
  const other = store.createProject(fields);
  const base = `/studio/projects/${project}`;
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserBuildSpecialist.id], actions: ['build'] });
  let time = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => time });
  async function draft() {
    const mission = await post(`${base}/missions`, { title: 'Build playable project', goal: 'Save a browser export for testing.' });
    await post(`${mission}/tasks`, { agentId: browserBuildSpecialist.id, specialist: browserBuildSpecialist.name,
      action: 'build', instructions: 'Use the installed version of Vite.' });
    return mission;
  }
  async function run(mission) {
    const id = mission.split('/').at(-1);
    await post(`${mission}/authorize`, { mode: 'mission', reviewed: store.missions.details(project, id).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.deepEqual(store.browserBuildJobs.list(project).filter(build => build.mission_id === id), []);
    time += 4000;
    assert.equal(await worker.tick(), true);
    return store.missions.details(project, id).tasks[0];
  }

  async function exerciseBrowserQa(baseline) {
    const finding = randomUUID();
    store.workbench.add(project, baseline, { id: finding, title: 'Verify channel controls', observed: 'Channel 3 loses a pulse.',
      expected: 'Channel 7 can restore the signal.' }, null);
    await post(`${base}/revisions`, { ...fieldsForRevision, label: 'Later browser revision' });
    const [later] = store.projectDetails(project).revisions;
    store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    assert.match(await (await send(`${base}/missions?agents=1`)).text(), /gamebrain-browser-qa/u);
    const path = `${base}/workbench/browser-qa`;
    assert.match(await (await send(`${path}?finding=${finding}`)).text(), /Later browser revision/u);
    assert.equal((await send(`${path}?revision=${baseline}&finding=${finding}`)).status, 404);
    const plan = ['expect value #frequency | 3', 'select #frequency | 7', 'tap #pulse',
      'expect text #status | Signal charge 1 / 3', 'tap #pulse', 'tap #pulse', 'expect text #status | Signal restored.'];
    const fields = { revisionId: later.id, findingId: finding, profile: 'phone', plan: plan.join('\n') };
    assert.equal((await send(path, { ...fields, revisionId: baseline })).status, 409);
    store.missions.saveScope(other, { workspace, mode: 'mission', agentIds: [browserQaSpecialist.id], actions: ['test'] });
    assert.equal((await send(`/studio/projects/${other}/workbench/browser-qa`, fields)).status, 404);
    const mission = await post(path, fields);
    assert.match(await (await send(mission)).text(), /Browser playtest steps[\s\S]*Signal restored/u);
    assert.equal(await worker.tick(), false);
    await run(mission);
    const [report] = store.browserQaJobs.list(project, later.id);
    assert.ok(report, JSON.stringify(store.missions.details(project, mission.split('/').at(-1)).tasks));
    assert.deepEqual([report.outcome, report.passed, report.total], ['passed', 7, 7]);
    assert.equal(store.workbench.details(project, finding).missions[0].browser_qa_outcome, 'passed');
    assert.deepEqual(store.browserQaJobs.list(project, baseline), []);
    const screenshot = `${path}/${report.id}/screenshot`;
    assert.equal((await send(screenshot, undefined, true)).status, 401);
    assert.equal((await send(`/studio/projects/${other}/workbench/browser-qa/${report.id}/screenshot`)).status, 404);
    const image = await send(screenshot);
    const bytes = Buffer.from(await image.arrayBuffer());
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [390, 844]);
    const packet = await councilPacket(store.councilSource(project, later.id), 'Check the saved QA result.', { webBuilds });
    assert.equal(packet.qa.browser[0].outcome, 'passed');
    assert.ok(packet.qa.browser[0].verifiedAssertions.some(step => step.value === 'Signal restored.'));
    const failedMission = await post(path, { ...fields, plan: 'expect value #frequency | 9' });
    await run(failedMission);
    const [failed] = store.browserQaJobs.list(project, later.id);
    assert.deepEqual([failed.outcome, failed.passed, failed.firstFailed.value], ['failed', 0, '9']);
    assert.equal((await send(`${base}/revisions/${later.id}/publish`, {})).status, 409);
  }

  assert.match(await (await send(`${base}/missions?agents=1`)).text(), /gamebrain-vite/u);
  const mission = await draft();
  assert.equal(await worker.tick(), false);
  assert.deepEqual(store.browserBuildJobs.list(project), []);
  const task = await run(mission);
  assert.equal(task.run_state, 'completed', task.answer);
  const [summary] = store.browserBuildJobs.list(project);
  assert.equal(summary.id, task.delivery_id);
  const receipt = store.browserBuildJobs.get(project, summary.id);
  assert.match(receipt.build.provenance.sourceSha256, /^[a-f0-9]{64}$/u);
  assert.equal(receipt.build.provenance.version, native ? '8.4.1' : version);
  assert.equal(receipt.build.provenance.sourceFiles, native ? 5 : 3);
  assert.ok(receipt.build.files.some(file => file.path.startsWith('assets/') && file.path.endsWith('.js')));
  assert.deepEqual(await readdir(scratchRoot), []);
  assert.equal(await readFile(join(workspace, 'index.html'), 'utf8'), html);
  assert.equal(await readFile(join(workspace, 'dist', 'old.txt'), 'utf8'), 'Existing export stays in the workspace.');
  assert.match(await (await send(mission)).text(), /Use build in a revision/u);
  assert.match(await (await send(`${base}?browserBuild=${summary.id}`)).text(), new RegExp(`value="${summary.id}" selected`, 'u'));

  const fieldsForRevision = { label: 'Private browser QA', destination: 'browser', notes: 'Test the saved build.', browserBuildId: summary.id };
  assert.equal((await send(`/studio/projects/${other}/revisions`, fieldsForRevision)).status, 404);
  const artifact = join(storageDirectory, receipt.build.id, 'index.html');
  const original = await readFile(artifact);
  await writeFile(artifact, Buffer.alloc(original.length, 0x20));
  assert.equal((await send(`${base}/revisions`, fieldsForRevision)).status, 409);
  await writeFile(artifact, original);
  await post(`${base}/revisions`, fieldsForRevision);
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(revision.mission_id, summary.mission_id);
  assert.deepEqual(revision.browserBuild, receipt.build.provenance);
  assert.equal(store.revisionWebBuild(project, revision.id).build.id, receipt.build.id);
  assert.deepEqual(await readdir(storageDirectory), [receipt.build.id]);
  const player = await send(`${base}/revisions/${revision.id}/play`);
  const iframe = /src="(\/screen-assets\/[^"/]+\/)"/u.exec(await player.text())?.[1];
  assert.ok(iframe, 'The selected revision opens in the private player.');
  assert.deepEqual(Buffer.from(await (await send(iframe)).arrayBuffer()), original);
  assert.equal((await send(`${base}/revisions/${revision.id}/publish`, {})).status, 409);
  if (browserQa) await exerciseBrowserQa(revision.id);

  if (!native) {
    await writeFile(join(workspace, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/vite': { version: '2.0.0' } } }));
    const failed = await run(await draft());
    assert.equal(failed.run_state, 'failed');
    assert.match(failed.answer, /workspace dependencies from its npm lockfile/u);
    assert.equal(store.browserBuildJobs.list(project).length, 1);
    assert.deepEqual(await readdir(scratchRoot), []);
  }
}

test('a completed Vite mission supplies a private browser revision with a verified snapshot', t => setup(t, false));
test('builds the real locked Weather Signal project through the Vite mission worker',
  { skip: !realVite, timeout: 180_000 }, t => setup(t, true));

test('browser playtest plans require an assertion and keep browser actions scoped to selectors', () => {
  assert.deepEqual(browserQaPlan({ profile: 'phone', plan: 'tap canvas | 32,20\nexpect text #status | A | B' }).steps, [
    { operation: 'tap', selector: 'canvas', value: '32,20' }, { operation: 'expect text', selector: '#status', value: 'A | B' }
  ]);
  assert.throws(() => browserQaPlan({ profile: 'desktop', plan: 'click canvas' }), /at least one expected result/u);
  assert.throws(() => browserQaPlan({ profile: 'desktop', plan: 'tap canvas\nexpect visible #status' }), /step 1/u);
  assert.throws(() => browserQaPlan({ profile: 'desktop', plan: 'expect text div >> text=example | Ready' }), /step 1/u);
});

test('browser asset bindings keep media under portable paths and reject collisions or executable files', () => {
  const fixture = { filename: 'beacon.GLB', version_id: randomUUID() };
  assert.equal(browserAssetPath('models/Beacon.glb', fixture.filename), 'gamebrain-assets/models/Beacon.glb');
  for (const path of ['../beacon.glb', 'models/../beacon.glb', '/beacon.glb', 'C:/beacon.glb', 'CON.glb', 'beacon.glb.', 'beacon.js']) {
    assert.throws(() => browserAssetPath(path, fixture.filename), /relative asset path/u);
  }
  assert.throws(() => browserAssetPath('payload.js', 'source.js'), /relative asset path/u);
  const fields = { 'asset-0': fixture.version_id, 'asset-3': fixture.version_id, 'path-0': 'One.glb', 'path-3': 'one.glb' };
  assert.throws(() => browserAssetSelection(fields, () => fixture), /distinct browser path/u);
  assert.throws(() => browserAssetSelection({ 'path-0': 'One.glb' }, () => fixture), /Pinned asset version/u);
});
