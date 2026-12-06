import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { buildDigest, readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { roundtableTeam, studioLead } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const startupMarker = 'Relay package ready';

test('a mapped release candidate tests every target against shared source before packaging', { timeout: 60_000 }, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-network-matrix-')));
  const workspace = join(root, 'studio-project');
  const stateDirectory = join(root, 'studio');
  const store = openStudio(':memory:', { stateDirectory });
  const externalOrigin = process.env.GAMEBRAIN_TEST_MATRIX_WORKER_ORIGIN;
  const nativeFixture = externalOrigin && process.env.GAMEBRAIN_TEST_MATRIX_NATIVE_FIXTURE;
  const fixture = nativeFixture ?? fileURLToPath(new URL('../fixtures/portable/relay/', import.meta.url));
  const key = 'gamebrain-network-matrix-fixture-worker-key';
  const keyFile = join(root, 'worker.key');
  const accessKey = 'gamebrain-network-matrix-fixture-studio-key';
  const projectKey = 'portable-relay';
  const localPlatform = { win32: 'windows', linux: 'linux', darwin: 'macos' }[process.platform];
  const secondPlatform = localPlatform === 'linux' ? 'windows' : 'linux';
  const workers = [];
  let runner, missionWorker, server, browser, phone;
  t.after(async () => {
    await browser?.close();
    await missionWorker?.stop();
    await runner?.stop();
    if (server) await new Promise(resolve => server.close(resolve));
    await Promise.all(workers.map(worker => worker.close()));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(workspace);
  await writeFile(keyFile, key + '\n', { mode: 0o600 });
  async function startWorker(name) {
    const project = join(root, name);
    await cp(fixture, project, { recursive: true });
    const worker = await startBuildWorker({ directory: join(root, name + '-state'), accessKey: key,
      projects: new Map([[projectKey, { directory: project, pipeline: 'portable' }]]), tools: new Map([['node', process.execPath]]),
      ...(!nativeFixture && { async startupExecute(_executable, _args, { cwd }) {
        const mode = (await readFile(join(cwd, 'startup-mode.txt'), 'utf8')).trim();
        const failure = mode === 'both-fail' || (mode === 'initial' && name === 'first');
        return { code: 0, consoleText: failure ? 'Different startup line' : startupMarker };
      } }) });
    workers.push(worker);
    return { origin: 'http://127.0.0.1:' + worker.port, project };
  }
  const first = await startWorker('first');
  const second = externalOrigin ? { origin: externalOrigin } : await startWorker('second');
  const localConfig = { keyFile, workspaces: { [workspace]: projectKey } };
  const registry = readBuildWorkers(JSON.stringify({ first: { ...localConfig, url: first.origin },
    second: { ...localConfig, url: second.origin, ...(externalOrigin && { keyFile: process.env.GAMEBRAIN_TEST_MATRIX_WORKER_KEY_FILE }) } }));
  let simulateDistinctPlatform = false;
  let at = Date.now();
  const originalFingerprints = new Map();
  const adaptedPackages = new Map();
  const dispatched = [];
  const networkBuild = createNetworkBuildRunner({ workers: registry, jobs: store.networkBuildJobs,
    outputRoot: join(stateDirectory, 'portable-packages'), clock: () => at, async request(url, options) {
      const isSecond = new URL(url).origin === second.origin;
      const adapt = !externalOrigin && isSecond && simulateDistinctPlatform;
      const deliveryUrl = /\/v1\/builds\/[a-f0-9]{64}$/u.test(url);
      const startupUrl = /\/v1\/startups\/[a-f0-9]{64}$/u.test(url);
      if (options.method === 'POST' && deliveryUrl) {
        const payload = JSON.parse(options.body);
        dispatched.push([isSecond ? 'second' : 'first', payload.action]);
        if (adapt) {
          assert.ok(originalFingerprints.has(payload.fingerprint));
          options = { ...options, body: JSON.stringify({ ...payload, fingerprint: originalFingerprints.get(payload.fingerprint) }) };
        }
      }
      if (options.method === 'POST' && startupUrl) {
        const payload = JSON.parse(options.body);
        dispatched.push([isSecond ? 'second' : 'first', 'startup']);
        if (adapt) {
          const digests = adaptedPackages.get(payload.buildId);
          assert.equal(payload.packageSha256, digests.reviewed);
          options = { ...options, body: JSON.stringify({ ...payload, packageSha256: digests.original }) };
        }
      }
      const response = await fetch(url, options);
      if (!adapt || !response.ok) return response;
      if (url.endsWith('/v1/drafts')) {
        const { plan, fingerprint } = await response.json();
        plan.platform = secondPlatform;
        const adaptedFingerprint = buildDigest(plan);
        originalFingerprints.set(adaptedFingerprint, fingerprint);
        return Response.json({ plan, fingerprint: adaptedFingerprint });
      }
      if (options.method === 'GET' && deliveryUrl) {
        const result = await response.json();
        if (result.evidence) {
          const { evidence } = result;
          evidence.platform = secondPlatform;
          if (evidence.desktopLauncher) {
            const original = buildDigest(evidence.artifacts);
            if (secondPlatform === 'linux') evidence.artifacts.find(file => file.path === evidence.desktopLauncher.path).executable = true;
            adaptedPackages.set(result.id, { original, reviewed: buildDigest(evidence.artifacts) });
          }
        }
        return Response.json(result);
      }
      if (options.method === 'GET' && startupUrl) {
        const receipt = await response.json();
        if (receipt.result) receipt.result.packageSha256 = adaptedPackages.get(receipt.result.buildId).reviewed;
        return Response.json(receipt);
      }
      return response;
    } });
  let candidateProposals = 0;
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: 'ollama', model: 'release-candidate-roundtable-fixture',
    async installedDigest() { return 'e'.repeat(64); },
    async complete({ messages }) {
      const packet = JSON.parse(messages[1].content);
      let content = 'Review the saved release candidate.';
      if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
      if (packet.assignments) {
        candidateProposals++;
        assert.match(packet.instructions, /one saved release candidate targeting/u);
        assert.deepEqual(packet.assignments.map(({ name, actions }) => [name, actions]), [['Multiplatform release candidate', ['build']]]);
        assert.deepEqual(packet.releaseCandidate.targets.map(({ platform }) => platform), [localPlatform, secondPlatform]);
        assert.equal(packet.releaseCandidate.checksDesktopStartup, true);
        assert.doesNotMatch(JSON.stringify(packet), /contentSha256|configSha256|worker\.key|launch\.mjs/u);
        const option = (title, goal) => ({ title, goal, tradeoff: 'Review the same release from another perspective.',
          tasks: [{ assignment: packet.assignments[0].number, action: 'build', instructions: goal }] });
        content = JSON.stringify({ recommendation: 1, rationale: 'Verify readiness first.', options: [
          option('Review the release candidate', 'Verify that both players can run.'), option('Inspect the release candidate', 'Review the release package contents.')
        ] });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  runner = createProductionRunner({ openBot: { listAgents: async () => [] }, networkBuild, localText });
  missionWorker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  server = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  function send(path, fields) {
    return fetch(origin + path, { redirect: 'manual', headers: { Origin: origin, Cookie: cookie, Connection: 'close' },
      ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Portable Relay', media: 'game', creator: 'Fixture', description: 'A multi-platform release candidate.' });
  const base = `/studio/projects/${project}`;
  const index = base + '/missions';
  const route = index + '/network-matrix';
  const scope = { workspace, mode: 'mission', agentIds: ['gamebrain-worker-first', 'gamebrain-worker-second'], actions: ['test', 'build'] };
  const scopeId = store.missions.saveScope(project, scope);
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const fields = () => ({ scopeId, requestId: randomUUID(), ...Object.fromEntries(scope.agentIds.map(id => ['target-' + id, 'yes'])) });
  const authorize = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
  async function until(predicate) {
    for (let turn = 0; turn < 160; turn++) {
      if (predicate()) return;
      await missionWorker.tick();
      await runner.stop();
      at += 4000;
      await setTimeout(20);
    }
    assert.fail('The mapped release candidate did not reach the expected state.');
  }

  assert.equal((await send(route, { ...fields(), scopeId: randomUUID() })).status, 409);
  if (!externalOrigin) {
    const duplicate = await send(route, fields());
    assert.equal(duplicate.status, 409);
    assert.match(await duplicate.text(), /different package platforms/u);
    simulateDistinctPlatform = true;
    const needsLauncher = await send(route, { ...fields(), startupLog: startupMarker });
    assert.equal(needsLauncher.status, 409);
    assert.match(await needsLauncher.text(), /startup target on every selected worker/u);
    const relay = join(second.project, 'relay.txt');
    const source = await readFile(relay);
    await writeFile(relay, 'A different checkout.');
    const mismatch = await send(route, fields());
    assert.equal(mismatch.status, 409);
    assert.match(await mismatch.text(), /same declared source files/u);
    await writeFile(relay, source);
    assert.deepEqual(store.missions.list(project), []);
    assert.deepEqual(dispatched, []);

    const pipeline = join(second.project, 'gamebrain-pipeline.json');
    const original = await readFile(pipeline, 'utf8');
    const wrong = JSON.parse(original);
    wrong.profiles[localPlatform].test[0].line = 'The second target failed';
    await writeFile(pipeline, JSON.stringify(wrong));
    const failed = await post(route, fields());
    await authorize(failed);
    await until(() => details(failed).tasks[1].run_state === 'failed');
    assert.deepEqual(dispatched, [['first', 'test'], ['second', 'test']]);
    assert.equal(details(failed).tasks[2].delivery_id, null);
    assert.deepEqual(store.portableEngines.list(project), []);
    await writeFile(pipeline, original);
  }

  async function draftCandidate(request) {
    const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
    if (!chrome) return post(route, request);
    if (!phone) {
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await phone.context().addCookies([{ name, value, url: origin }]);
    }
    await phone.goto(origin + index);
    const form = phone.locator('form[action$="/network-matrix"]');
    request.requestId = await form.locator('[name="requestId"]').inputValue();
    await form.getByRole('checkbox', { name: 'first', exact: true }).check();
    await form.getByRole('checkbox', { name: 'second', exact: true }).check();
    if (request.startupLog) await form.getByLabel('Expected packaged startup line').fill(request.startupLog);
    await form.getByRole('button', { name: 'Draft release candidate' }).tap();
    await phone.waitForURL('**/missions/*');
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
    return new URL(phone.url()).pathname;
  }
  const request = fields();
  const candidate = await draftCandidate(request);
  assert.equal(await post(route, request), candidate);
  const draft = details(candidate);
  assert.deepEqual(draft.tasks.map(task => task.action), ['test', 'test', 'build', 'build']);
  const inputs = draft.tasks.map(task => JSON.parse(task.input).portable.inputs);
  assert.equal(new Set(inputs.map(input => input.contentSha256)).size, 1);
  assert.match(inputs[0].contentSha256, /^[a-f0-9]{64}$/u);
  if (externalOrigin && process.platform === 'win32') assert.notEqual(inputs[0].sha256, inputs[1].sha256);
  const cutoff = dispatched.length;
  await authorize(candidate);
  await until(() => details(candidate).complete);
  assert.deepEqual(dispatched.slice(cutoff), [['first', 'test'], ['second', 'test'], ['first', 'build'], ['second', 'build']]);
  assert.deepEqual(store.catalog(), []);

  const results = details(candidate).tasks.slice(2).map(task => store.portableEngines.get(project, task.delivery_id));
  for (const run of results) {
    assert.equal(run.evidence.inputs.contentSha256, inputs[0].contentSha256);
    assert.equal((await readFile(join(run.output_directory, 'relay.dat'), 'utf8')).trim(), 'Shared relay source');
  }
  await post(base + '/revisions', { label: 'Already attached relay', destination: 'download', hostedPackage: 'yes',
    notes: 'Reviewed the shared source candidate.', portableResultId: results[0].id });
  const [existingRevision] = store.projectDetails(project).revisions;
  const review = candidate + '/release-candidate';
  assert.match(await (await send(candidate)).text(), /Review candidate builds/u);
  assert.equal((await fetch(origin + review, { redirect: 'manual' })).status, 303);
  const altered = join(results[1].output_directory, 'relay.dat');
  const originalArtifact = await readFile(altered);
  await writeFile(altered, Buffer.concat([originalArtifact, Buffer.from(' altered')]));
  assert.equal((await send(review, {})).status, 409);
  assert.deepEqual(store.projectDetails(project).revisions.map(item => item.id), [existingRevision.id]);
  await writeFile(altered, originalArtifact);
  if (phone) {
    await phone.goto(origin + candidate);
    await phone.getByRole('link', { name: 'Review candidate builds' }).click();
    await phone.getByRole('button', { name: 'Prepare private revisions' }).click();
    await phone.getByText('Awaiting review', { exact: false }).first().waitFor();
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  }
  assert.deepEqual(await Promise.all([post(review, {}), post(review, {})]), [review, review]);
  const attached = store.projectDetails(project).revisions;
  assert.equal(attached.length, 2);
  assert.equal(attached.find(item => item.buildEvidence.jobId === results[0].id).id, existingRevision.id);
  const releases = [];
  for (const run of results) {
    const revision = attached.find(item => item.buildEvidence.jobId === run.id);
    const path = base + '/revisions/' + revision.id;
    await post(path + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Checked this worker package.' });
    releases.push({ id: revision.id, path, platform: run.evidence.platform });
  }
  const [primary, alternate] = releases;
  const unrelated = store.addRevision(project, { label: 'Separate storefront revision', destination: 'store',
    url: 'https://store.steampowered.com/app/123456/', notes: 'Not produced by this candidate.' });
  await post(base + '/revisions/' + unrelated + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Separate review.' });
  const query = new URLSearchParams({ primary: primary.id, packageSelection: 'yes', ['package-' + alternate.id]: 'yes' });
  const foreignQuery = new URLSearchParams(query);
  foreignQuery.set('package-' + unrelated, 'yes');
  assert.equal((await send(review + '?' + foreignQuery)).status, 409);
  const preview = await send(review + '?' + query);
  assert.equal(preview.status, 303);
  const previewText = await (await send(preview.headers.get('location'))).text();
  const draftReviewKey = /name="draftReviewKey" value="([a-f0-9]{64})"/u.exec(previewText)[1];
  const selection = { packageSelection: 'yes', ['package-' + alternate.id]: 'yes' };
  await post(primary.path + '/release-draft', { ...selection, draftReviewKey, expectedDraftId: '' });
  const listingDraft = store.listingDraft(project, primary.id);
  assert.deepEqual(listingDraft.targets, [alternate.id]);
  assert.deepEqual(store.catalog(), []);
  await post(base + '/marketing/brief', { audience: 'Puzzle players', positioning: 'Restore a relay.', goal: 'Invite preview players.', version: '0' });
  const launchEvidence = () => store.marketing.launchSnapshot(project, primary.id, '1').revision;
  assert.deepEqual(launchEvidence().additionalDestinations.planned.map(target => target.platform), [alternate.platform]);
  await post(primary.path + '/release-details', { instructions: 'Use the arrow keys to move the relay.' });
  assert.equal(launchEvidence().additionalDestinations, undefined);
  assert.equal((await send(primary.path + '/publish', { ...selection, expectedReleaseId: '', listingReviewKey: draftReviewKey,
    listingDraftId: listingDraft.id })).status, 409);
  const refreshedKey = store.listingPreview(project, primary.id, [alternate.id]).reviewKey;
  await post(primary.path + '/release-draft', { ...selection, draftReviewKey: refreshedKey, expectedDraftId: listingDraft.id });
  await post(primary.path + '/publish', { ...selection, expectedReleaseId: '', listingReviewKey: refreshedKey,
    listingDraftId: store.listingDraft(project, primary.id).id });
  assert.deepEqual(launchEvidence().additionalDestinations.published.map(target => target.platform), [alternate.platform]);
  const [publicRelease] = store.catalog();
  const [download] = store.releaseDownloads(publicRelease.id);
  assert.equal(download.platform, alternate.platform);
  for (const id of [publicRelease.id, download.id]) {
    const response = await fetch(origin + '/releases/' + id + '/download');
    assert.equal(response.status, 200);
    assert.ok(Buffer.from(await response.arrayBuffer()).includes(Buffer.from('build/relay.dat')));
  }

  if (!nativeFixture) {
    if (externalOrigin || !['windows', 'linux'].includes(localPlatform)) return;
    for (const { project } of [first, second]) {
      const configPath = join(project, 'gamebrain-pipeline.json');
      const pipeline = JSON.parse(await readFile(configPath, 'utf8'));
      pipeline.profiles[localPlatform].desktopLauncher = 'relay.exe';
      pipeline.inputs.push('startup-mode.txt');
      await writeFile(configPath, JSON.stringify(pipeline));
      await writeFile(join(project, 'startup-mode.txt'), 'initial\n');
      const sourcePath = join(project, 'pipeline.mjs');
      const source = await readFile(sourcePath, 'utf8');
      await writeFile(sourcePath, source + `
if (action === 'build') {
  const { chmod, writeFile } = await import('node:fs/promises');
  const binary = Buffer.alloc(72);
  if (process.platform === 'win32') {
    binary.write('MZ'); binary.writeUInt32LE(64, 60); binary.write('PE\\0\\0', 64); binary.writeUInt16LE(0x8664, 68);
  } else {
    binary.write('\\x7fELF'); binary[4] = 2; binary[5] = 1; binary.writeUInt16LE(0x3e, 18);
  }
  const launcher = join(output, 'relay.exe');
  await writeFile(launcher, binary); await chmod(launcher, 0o755);
  await copyFile('startup-mode.txt', join(output, 'startup-mode.txt'));
}
`);
    }
  }

  const checkedFields = { ...fields(), startupLog: startupMarker };
  const checkedCandidate = await draftCandidate(checkedFields);
  assert.equal(await post(route, checkedFields), checkedCandidate);
  assert.equal((await send(route, { ...checkedFields, startupLog: 'Another assertion' })).status, 409);
  assert.equal((await send(route, { ...fields(), startupLog: 'First line\nSecond line' })).status, 400);
  const scheduled = [['first', 'test'], ['second', 'test'], ['first', 'build'], ['second', 'build'], ['first', 'startup'], ['second', 'startup']];
  const checkedTasks = details(checkedCandidate).tasks;
  assert.deepEqual(checkedTasks.map(task =>
    [task.agent_id.replace('gamebrain-worker-', ''), JSON.parse(task.input).desktopStartup ? 'startup' : task.action]), scheduled);
  const beforeStartup = dispatched.length;
  await authorize(checkedCandidate);
  await until(() => details(checkedCandidate).complete);
  assert.deepEqual(dispatched.slice(beforeStartup), scheduled);
  const checked = details(checkedCandidate).tasks;
  const [failed, passed] = checked.slice(4).map(task => JSON.parse(task.desktop_startup));
  assert.deepEqual([failed.outcome, passed.outcome], ['failed', 'passed']);
  for (const [position, report] of [failed, passed].entries()) {
    const [worker, platform] = [['first', localPlatform], ['second', secondPlatform]][position];
    const build = store.portableEngines.get(project, checked[position + 2].delivery_id);
    const revision = store.revisionBuildEvidence(project, report.revisionId);
    assert.deepEqual([report.worker, report.buildId, report.marker, report.packageSha256],
      [worker, build.id, startupMarker, buildDigest(revision.artifacts)]);
    assert.equal(revision.platform, platform);
    assert.equal(store.councilSource(project, report.revisionId).desktopTests[0].outcome, report.outcome);
    assert.equal((await send(base + '/revisions/' + report.revisionId + '/publish', {})).status, 409);
  }
  const findingId = checked[4].desktop_finding_id;
  const finding = store.workbench.details(project, findingId);
  assert.equal(finding.desktopBaseline.revisionId, failed.revisionId);
  assert.match(await (await send(checkedCandidate)).text(), /2 of 2 packaged startup reports ·\s*1 passed · 1 failed/u);
  assert.equal(store.catalog()[0].id, publicRelease.id);

  const externalMode = process.env.GAMEBRAIN_TEST_MATRIX_REMOTE_MODE_FILE;
  if (externalOrigin && !externalMode) return;
  const modes = [join(first.project, 'startup-mode.txt'), externalMode ?? join(second.project, 'startup-mode.txt')];
  const findingPath = base + '/workbench/' + findingId;
  let activeFindingPath = findingPath;
  let rebuildRoute = findingPath + '/desktop-candidate-rebuild';
  const rebuildFields = () => ({ scopeId: store.missions.scope(project).id, requestId: randomUUID() });
  const staleForm = rebuildFields();
  store.missions.saveScope(project, { ...scope, agentIds: scope.agentIds.slice(0, 1) });
  assert.doesNotMatch(await (await send(findingPath)).text(), /Draft candidate rebuild and retest/u);
  assert.equal((await send(rebuildRoute, staleForm)).status, 409);
  store.missions.saveScope(project, scope);
  assert.match(await (await send(findingPath)).text(), /Draft candidate rebuild and retest/u);
  let secondFindingId;
  if (!nativeFixture) {
    await Promise.all(modes.map(path => writeFile(path, 'both-fail\n')));
    const repeats = await post(rebuildRoute, rebuildFields());
    await authorize(repeats);
    await until(() => details(repeats).complete);
    const [repeat, newFailure] = details(repeats).tasks.slice(4);
    assert.equal(repeat.desktop_finding_id, findingId);
    secondFindingId = newFailure.desktop_finding_id;
    assert.ok(secondFindingId && secondFindingId !== findingId);
    activeFindingPath = base + '/workbench/' + secondFindingId;
    rebuildRoute = activeFindingPath + '/desktop-candidate-rebuild';
  }
  await writeFile(modes[0], 'repaired\n');
  const unequal = await send(rebuildRoute, rebuildFields());
  assert.equal(unequal.status, 409);
  assert.match(await unequal.text(), /same declared source files/u);
  await writeFile(modes[1], 'repaired\n');
  const rebuildRequest = rebuildFields();
  let repaired;
  if (phone) {
    await phone.goto(origin + activeFindingPath);
    const form = phone.locator('form[action$="/desktop-candidate-rebuild"]');
    rebuildRequest.requestId = await form.locator('[name="requestId"]').inputValue();
    await form.getByRole('button', { name: 'Draft candidate rebuild and retest' }).tap();
    await phone.waitForURL('**/missions/*');
    repaired = new URL(phone.url()).pathname;
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  } else repaired = await post(rebuildRoute, rebuildRequest);
  assert.equal(await post(rebuildRoute, rebuildRequest), repaired);
  const cutoffRetest = dispatched.length;
  await authorize(repaired);
  await until(() => details(repaired).complete);
  assert.deepEqual(dispatched.slice(cutoffRetest), scheduled);
  const retestTasks = details(repaired).tasks;
  const retestReports = retestTasks.slice(4).map(task => JSON.parse(task.desktop_startup));
  assert.deepEqual(retestReports.map(report => [report.outcome, report.marker]), [['passed', startupMarker], ['passed', startupMarker]]);
  const rebuiltEvidence = retestReports.map(report => store.revisionBuildEvidence(project, report.revisionId));
  assert.equal(rebuiltEvidence[0].inputs.contentSha256, rebuiltEvidence[1].inputs.contentSha256);
  assert.notEqual(rebuiltEvidence[0].inputs.contentSha256, inputs[0].contentSha256);
  const history = store.workbench.details(project, findingId);
  assert.deepEqual(history.retests.map(item => item.result), secondFindingId ? ['passed', 'failed'] : ['passed']);
  assert.equal(history.retests[0].revision_id, retestReports[0].revisionId);
  if (secondFindingId) {
    const secondHistory = store.workbench.details(project, secondFindingId);
    assert.deepEqual(secondHistory.retests.map(item => [item.revision_id, item.result]), [[retestReports[1].revisionId, 'passed']]);
    assert.ok(history.missions.some(mission => mission.id === secondHistory.missions[0].id));
  }
  assert.equal(store.workbench.details(project, findingId).desktopBaseline.revisionId, failed.revisionId);
  assert.equal(store.revisionBuildEvidence(project, passed.revisionId).jobId, passed.buildId);

  for (const { revisionId } of retestReports) {
    await post(base + '/revisions/' + revisionId + '/review', { reviewer: 'Fixture QA', decision: 'accepted', evidence: 'Checked the revised candidate.' });
  }
  await post(base + '/revisions/' + retestReports[0].revisionId + '/publish', {
    packageSelection: 'yes', expectedReleaseId: publicRelease.id, ['package-' + retestReports[1].revisionId]: 'yes'
  });
  const [repairedRelease] = store.catalog();
  assert.notEqual(repairedRelease.id, publicRelease.id);
  assert.equal(store.releaseDownloads(repairedRelease.id)[0].platform, secondPlatform);

  const leadScope = { ...scope, agentIds: [...new Set([...scope.agentIds, ...roundtableTeam.map(role => role.id)])],
    actions: ['plan', 'test', 'build'] };
  store.missions.saveScope(project, leadScope);
  const briefText = 'Confirm that the relay is ready to release on both platforms.';
  await post(base + '/conversation', { id: randomUUID(), brief: briefText });
  const brief = store.conversation(project).recent.find(post => post.kind === 'brief' && post.body === briefText);
  const leadRoute = index + '/lead-review';
  const leadFields = () => ({ requestId: randomUUID(), group: 'release-candidate-roundtable', briefId: brief.id,
    expectedScopeId: store.missions.scope(project).id, startupLog: startupMarker,
    ...Object.fromEntries(scope.agentIds.map(id => ['target-' + id, 'yes'])) });
  const leadRequest = leadFields();
  let roundtablePath;
  if (phone) {
    await phone.goto(origin + base);
    const section = phone.locator('details').filter({ has: phone.getByText('Release candidate roundtable', { exact: true }) }).last();
    await section.getByText('Release candidate roundtable', { exact: true }).click();
    await section.getByRole('checkbox', { name: 'first', exact: true }).check();
    await section.getByRole('checkbox', { name: 'second', exact: true }).check();
    await section.getByLabel('Expected desktop startup line').fill(startupMarker);
    leadRequest.requestId = await section.locator('[name="requestId"]').inputValue();
    await section.getByRole('button', { name: 'Draft release candidate roundtable' }).click();
    await phone.waitForURL('**/missions/*');
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
    roundtablePath = new URL(phone.url()).pathname;
  } else roundtablePath = await post(leadRoute, leadRequest);
  assert.equal(await post(leadRoute, leadRequest), roundtablePath);
  assert.equal((await send(leadRoute, { ...leadRequest, startupLog: 'Changed startup assertion' })).status, 409);
  assert.equal(details(roundtablePath).state, 'draft');
  assert.equal(await missionWorker.tick(), false);
  const beforeRoundtable = dispatched.length;
  await authorize(roundtablePath);
  await until(() => details(roundtablePath).complete);
  assert.equal(candidateProposals, 1);
  assert.deepEqual(details(roundtablePath).roundtableMissions, []);
  assert.equal(dispatched.length, beforeRoundtable);
  const leadTask = details(roundtablePath).tasks.find(task => task.agent_id === studioLead.id);
  const saved = JSON.parse(leadTask.input).roundtableRecipes[0].input.releaseCandidate;
  const expectedDigests = saved.plans.map(input => input.networkBuild.fingerprint);
  const option = roundtablePath + '/tasks/' + leadTask.id + '/proposal';
  store.missions.saveScope(project, { ...leadScope, agentIds: leadScope.agentIds.filter(id => id !== scope.agentIds[1]) });
  assert.equal((await send(option, { option: '1' })).status, 409);
  store.missions.saveScope(project, leadScope);
  const child = await post(option, { option: '1' });
  assert.equal(await post(option, { option: '1' }), child);
  assert.equal(details(child).state, 'draft');
  assert.equal(details(child).roundtable.id, roundtablePath.split('/').at(-1));
  assert.equal(details(child).brief_id, brief.id);
  assert.deepEqual(details(child).tasks.slice(0, 2).map(task => JSON.parse(task.input).networkBuild.fingerprint), expectedDigests);
  assert.equal(await missionWorker.tick(), false);
  if (!externalOrigin) {
    const sourcePath = join(second.project, 'relay.txt');
    const source = await readFile(sourcePath);
    const stale = await post(option, { option: '0' });
    await writeFile(sourcePath, 'Changed after the leads reviewed the candidate.');
    await authorize(stale);
    await until(() => details(stale).tasks[1].run_state === 'failed');
    assert.deepEqual(dispatched.splice(beforeRoundtable), [['first', 'test'], ['second', 'test']]);
    assert.ok(details(stale).tasks.slice(2).every(task => task.delivery_id === null));
    await writeFile(sourcePath, source);
  }
  await authorize(child);
  await until(() => details(child).complete);
  assert.deepEqual(dispatched.slice(beforeRoundtable), scheduled);

  const obsoleteRoundtable = await post(leadRoute, leadFields());
  store.missions.saveScope(project, { ...leadScope, mode: 'yolo' });
  assert.equal((await send(obsoleteRoundtable + '/authorize', { mode: 'yolo', reviewed: details(obsoleteRoundtable).reviewKey })).status, 409);
  const automatic = await post(leadRoute, leadFields());
  await until(() => details(automatic).complete);
  assert.equal(candidateProposals, 2);
  const [startedChild] = details(automatic).roundtableMissions;
  assert.equal(startedChild.state, 'ready');
  const automaticChild = index + '/' + startedChild.id;
  assert.deepEqual(details(automaticChild).tasks.slice(0, 2).map(task => JSON.parse(task.input).networkBuild.fingerprint), expectedDigests);
  const beforeHold = dispatched.length;
  await post(automatic + '/pause', {});
  assert.equal(await missionWorker.tick(), false);
  assert.equal(dispatched.length, beforeHold);
  await post(automatic + '/resume', {});
  await until(() => details(automaticChild).complete);
  assert.deepEqual(dispatched.slice(beforeHold), scheduled);
  assert.equal(store.catalog()[0].id, repairedRelease.id);
});
