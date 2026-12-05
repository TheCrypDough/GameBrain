import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createGodotRunner, godotSpecialist } from '../src/godot-runner.mjs';
import { buildGodotWeb } from '../src/godot-web.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { sourceChangeProposal } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';

const fixture = new URL('../fixtures/godot/weather-signal/', import.meta.url);
const nativeGodot = process.env.GAMEBRAIN_TEST_GODOT_WEB;
const browserExecutable = process.env.GAMEBRAIN_TEST_CHROMIUM;
const repairModel = process.env.GAMEBRAIN_TEST_GODOT_REPAIR_MODEL;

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
    getRevision: store.revisionWebBuild, getCandidate: store.browserBuildJobs.candidate, executable: browserExecutable });
  const sourceReview = browserQa && (repairModel ? createSourceReviewRunner({
    jobs: store.sourceReviewJobs, scratchRoot: join(state, 'source-work'), model: repairModel
  }) : {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, async perform(job) {
      const [selected] = await readSelected(job.workspace, ['tuning.json'], true);
      const pulses = job.input.sourceReview.repair.tried.length ? 4 : 5;
      return sourceChangeProposal(selected, JSON.stringify({ before: '"pulses": 3', after: `"pulses": ${pulses}`,
        summary: `Require ${pulses} correct pulses.`, check: 'Play the recorded browser checks.' }));
    } }),
    async ready() { return true; },
    validate() {},
    async draft(workspace, input) {
      const [selected] = await readSelected(workspace, [input.paths], true);
      return { question: input.question, files: [selected.file], model: 'godot-repair-fixture', digest: 'a'.repeat(64), proposeChange: true };
    }
  });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot, browserQa, sourceReview });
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

    await t.test('native Godot stages the replacement and checks the exact baseline editor', async () => {
      const [source] = await readSelected(workspace, ['tuning.json'], true);
      const { data: { sourceChange: change } } = sourceChangeProposal(source, JSON.stringify({
        before: '"pulses": 3', after: '"pulses": 4', summary: 'Require four correct pulses.', check: 'Run the original smoke test.'
      }));
      const { godotWeb: plan } = JSON.parse(completed.input);
      const settings = { workspace, plan, scratchRoot, studioState: state, executable: nativeGodot, webBuilds };
      const candidate = { change, baselineSource: build.provenance.sourceSha256 };
      await assert.rejects(buildGodotWeb({ ...settings, candidate: { ...candidate, expectedVersion: '0.0.0' } }),
        /installed Godot version differs/u);
      const staged = await buildGodotWeb({ ...settings, candidate: { ...candidate, expectedVersion: build.provenance.version } });
      assert.equal(staged.provenance.stagedChange.file.sha256, change.resultHash);
      assert.equal(staged.provenance.smoke, 'res://smoke.gd');
      assert.equal(staged.provenance.version, build.provenance.version);
      assert.equal(await readFile(join(workspace, 'tuning.json'), 'utf8'), source.source);
      assert.deepEqual(await readdir(scratchRoot), []);
    });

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

    await t.test('Godot Web repair reruns the original canvas playtest on private candidates', { skip: !browserExecutable }, async t => {
      const scopeId = missions.saveScope(project, { workspace, mode: 'mission',
        agentIds: [sourceSpecialist.id, godotSpecialist.id, browserQaSpecialist.id], actions: ['plan', 'build', 'test', 'improve'] });
      const keys = ['Tab', 'Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'Tab', 'Enter', 'Enter', 'Enter', 'Enter'];
      const plan = ['expect log | Weather Signal tuning: channel 7, 4 pulses.', 'expect log | Weather Signal station panel ready.',
        'click #canvas | 8,8', ...keys.map(key => 'press #canvas | ' + key), 'expect log | Signal restored.'].join('\n');
      const qaRoute = base + '/workbench/browser-qa';
      const qa = await post(qaRoute, { profile: 'phone', revisionId: revision.id, plan });
      const failedTest = await run(qa);
      const baseline = store.browserQaJobs.get(project, failedTest.delivery_id);
      assert.equal(baseline.outcome, 'failed');
      assert.match(baseline.firstFailed.value, /4 pulses/u);
      const finding = await post(`${qaRoute}/${baseline.id}/finding`, {});
      const findingId = finding.split('/').at(-1);
      const repairRoute = finding + '/browser-repair';
      const repairFields = { file: 'tuning.json', question: 'The player should restore the relay in exactly four pulses. In tuning.json, change the pulses value from 3 to 4 and keep channel 7.',
        attempts: '2', minutes: '15' };
      const fields = { ...repairFields, scopeId, requestId: randomUUID() };
      assert.equal((await send(repairRoute, { ...fields, file: 'smoke.gd' })).status, 400);
      assert.equal((await send(repairRoute, { ...fields, file: 'gamebrain-godot.json' })).status, 400);
      await writeFile(presetPath, original + '\n; changed preset recipe\n');
      try { assert.equal((await send(repairRoute, fields)).status, 409); }
      finally { await writeFile(presetPath, original); }

      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: browserExecutable, chromiumSandbox: true });
      let repair;
      try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const equals = cookie.indexOf('=');
        await context.addCookies([{ name: cookie.slice(0, equals), value: cookie.slice(equals + 1), url: origin }]);
        const page = await context.newPage();
        await page.goto(origin + finding);
        await page.getByText('Browser repair loop', { exact: true }).click();
        await page.getByLabel('Browser source file').fill(repairFields.file);
        await page.getByLabel('Repair objective').fill(repairFields.question);
        await page.getByRole('button', { name: 'Draft browser repair' }).click();
        await page.getByText('Baseline Godot version').waitFor();
        repair = new URL(page.url()).pathname;
        assert.equal(await worker.tick(), false);
        await page.getByRole('button', { name: 'Approve mission and queue work' }).click();
        await page.getByText('Status · ready', { exact: true }).waitFor();
      } finally {
        await browser.close();
      }
      const repairId = repair.split('/').at(-1);
      const mission = () => missions.details(project, repairId);
      const sourcePath = join(workspace, 'tuning.json');
      const originalTuning = await readFile(sourcePath);
      const releaseId = store.projectDetails(project).listing.release_id;
      for (let index = 0; index < 6; index += 1) {
        assert.equal(await worker.tick(), true);
        await runner.stop();
        time += 4000;
        assert.equal(await worker.tick(), true);
        const task = mission().tasks[index];
        assert.equal(task.run_state, 'completed', task.answer);
        if (mission().complete) break;
      }
      const result = mission();
      assert.equal(result.browserRepair.status, 'Passed', JSON.stringify(result.tasks.map(task =>
        [task.action, task.run_state, task.answer, task.last_error])));
      assert.equal(await worker.tick(), false);
      const report = store.browserQaJobs.get(project, result.tasks.at(-1).delivery_id);
      assert.equal(report.outcome, 'passed');
      assert.equal(report.passed, 14);
      assert.deepEqual(report.steps, baseline.steps);
      assert.equal(report.profile, baseline.profile);
      assert.equal(report.finding_id, findingId);
      const repaired = store.revisionWebBuild(project, report.revisionId).build;
      assert.equal(repaired.provenance.version, build.provenance.version);
      assert.equal(repaired.provenance.presetSha256, build.provenance.presetSha256);
      assert.equal(repaired.provenance.smoke, 'res://smoke.gd');
      assert.equal(repaired.provenance.stagedChange.file.path, 'tuning.json');
      assert.equal(repaired.provenance.stagedChange.taskId, result.tasks.at(-3).id);
      assert.deepEqual(await readFile(sourcePath), originalTuning);
      assert.deepEqual(await readdir(scratchRoot), []);
      assert.equal(store.projectDetails(project).listing.release_id, releaseId);
      assert.equal((await send(`${revisionRoute}/${report.revisionId}/publish`, {})).status, 409);
      if (!repairModel) {
        assert.equal(result.tasks.length, 6);
        assert.equal(result.tasks[2].browser_qa_outcome, 'failed');
        const earlier = store.browserQaJobs.get(project, result.tasks[2].delivery_id);
        assert.notEqual(report.revisionId, earlier.revisionId);
      }
      assert.ok(await post(`${repair}/tasks/${result.tasks.at(-3).id}/source-change`, {}));
      await post(`${revisionRoute}/${report.revisionId}/review`, { reviewer: 'Owner', decision: 'accepted', evidence: 'All fourteen recorded checks passed.' });
      await post(`${revisionRoute}/${report.revisionId}/publish`, {});
      const publishedId = store.projectDetails(project).listing.release_id;
      assert.notEqual(publishedId, releaseId);
      assert.equal(store.release(publishedId).revision_id, report.revisionId);
      assert.equal(store.release(releaseId).revision_id, baseline.revisionId);
      const pack = await send(`/play-assets/${publishedId}/index.pck`, undefined, false);
      assert.equal(pack.status, 200);
      const digest = createHash('sha256').update(Buffer.from(await pack.arrayBuffer())).digest('hex');
      assert.equal(digest, repaired.files.find(asset => asset.path === 'index.pck').sha256);
      t.diagnostic(`${repairModel ?? 'Fixture source specialist'} repaired a Godot ${repaired.provenance.version} game. Chrome passed ${report.passed} of ${report.total} checks.`);
    });
  });
});
