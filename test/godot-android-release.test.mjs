import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createAndroidApks, hasAndroidLauncherAlias } from '../src/android-apk.mjs';
import { createAndroidBundles } from '../src/android-bundle.mjs';
import { createAndroidBundleTestTools } from '../src/android-bundle-splits.mjs';
import { androidStartupSpecialist, createAndroidStartupRunner } from '../src/android-startup.mjs';
import { createBuildClient, readBuildProjects, readBuildWorkers } from '../src/build-network.mjs';
import { startBuildWorker } from '../src/build-worker-server.mjs';
import { androidBundleReceiptName, androidReleaseReceiptName } from '../src/godot-android-receipt.mjs';
import { androidReleaseHost } from '../src/godot-android-release.mjs';
import { roundtableTeam, studioLead } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createNetworkBuildRunner } from '../src/network-build-runner.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { councilPacket } from '../src/review-council.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const execute = promisify(execFile);
const toolSuffix = process.platform === 'win32' ? '.exe' : '';
const applicationId = 'dev.gamebrain.weathersignal';
const digest = buffer => createHash('sha256').update(buffer).digest('hex');
const cli = fileURLToPath(new URL('../src/godot-android-release.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('../fixtures/godot/weather-signal', import.meta.url));
const java = process.env.GAMEBRAIN_ANDROID_JAVA ?? 'java';

test('a mapped Godot release candidate tests one source before bundling web, Linux and signed Android targets', {
  skip: (process.platform !== 'linux' || !process.env.GAMEBRAIN_TEST_GODOT_RELEASE_CANDIDATE) &&
    'Configure native Linux Godot with its web, desktop and Android templates and Android SDK.',
  timeout: 780_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-godot-candidate-')));
  const state = join(root, 'studio');
  const workspace = join(root, 'workspace');
  const packageDirectory = join(state, 'portable-packages');
  const keyFile = join(root, 'worker-access');
  const accessKey = 'gamebrain-godot-candidate-worker-fixture';
  const studioKey = 'gamebrain-godot-candidate-studio-fixture';
  let worker, server, store, runner, missions;
  t.after(async () => {
    await missions?.stop();
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await worker?.close();
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  await Promise.all([mkdir(state), mkdir(workspace), writeFile(keyFile, accessKey + '\n', { mode: 0o600 })]);
  const { fingerprint, env } = await signingFixture(root);
  const android = { pipeline: 'godot-android-release', applicationId, certificateSha256: fingerprint };
  const profiles = { desktop: { pipeline: 'godot-desktop', preset: 'Linux Desktop' },
    apk: { ...android, format: 'apk' }, bundle: { ...android, format: 'aab' }, web: { pipeline: 'godot-web', preset: 'Web' } };
  for (const [name, profile] of Object.entries(profiles)) {
    profile.directory = join(root, name);
    await cp(fixture, profile.directory, { recursive: true,
      filter: path => !['.godot', '.gamebrain'].includes(path.split(/[\\/]/u).at(-1)) });
  }
  worker = await startBuildWorker({ directory: join(root, 'worker'), projects: readBuildProjects(JSON.stringify(profiles)),
    accessKey, godotEditor: env.GAMEBRAIN_GODOT, androidRelease: androidReleaseHost(env) });
  const workers = readBuildWorkers(JSON.stringify(Object.fromEntries(Object.keys(profiles).map(name => [name,
    { url: 'http://127.0.0.1:' + worker.port, keyFile, workspaces: { [workspace]: name } }]))));
  store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  const webBuilds = createWebBuilds({ storageDirectory: join(state, 'web-builds') });
  const androidApks = createAndroidApks({ workerPackageDirectory: packageDirectory, storageDirectory: join(state, 'android-apks') });
  const androidBundles = createAndroidBundles({ workerPackageDirectory: packageDirectory, storageDirectory: join(state, 'android-bundles') });
  let now = Date.now();
  const dispatched = [];
  const networkBuild = createNetworkBuildRunner({ workers, jobs: store.networkBuildJobs, outputRoot: packageDirectory,
    webBuilds, clock: () => now, request(url, settings) {
      if (settings.method === 'POST' && url.includes('/v1/builds/')) dispatched.push(JSON.parse(settings.body).action);
      return fetch(url, settings);
    } });
  const liveModel = env.GAMEBRAIN_TEST_GODOT_RELEASE_MODEL;
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => now,
    backend: liveModel ? createOllamaBackend({ model: liveModel, address: env.GAMEBRAIN_OLLAMA_ORIGIN }) : {
      provider: 'ollama', model: 'godot-release-roundtable-fixture',
      installedDigest: async () => 'e'.repeat(64),
      async complete({ messages }) {
        const packet = JSON.parse(messages[1].content);
        assert.equal(packet.releaseCandidate.targets.length, 4);
        let content = 'Review the shared candidate and the evidence for each platform.';
        if (packet.eligibleSpecialists) content = JSON.stringify({ report: content, nominee: '' });
        if (packet.assignments) {
          const options = ['Check readiness across targets', 'Inspect the artifacts for review'].map(title => ({
            title, goal: title, tradeoff: 'Both approaches use the same reviewed source.',
            tasks: [{ assignment: 1, action: 'build', instructions: title }]
          }));
          content = JSON.stringify({ recommendation: 1, rationale: 'Verify that target builds are ready.', options });
        }
        return { complete: true, message: { role: 'assistant', content } };
      }
    } });
  runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, networkBuild, localText });
  missions = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  server = createStudioServer({ store, runner, webBuilds, androidApks, androidBundles, accessKey: studioKey }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const request = (path, fields) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const response = await request(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await request('/studio/sign-in', { key: studioKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Weather Signal Candidate', creator: 'Fixture Studio', media: 'game', description: 'Restore the station.' });
  const home = '/studio/projects/' + project;
  const agents = [...workers.keys()];
  store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [...new Set([...agents, ...roundtableTeam.map(role => role.id)])],
    actions: ['plan', 'test', 'build'] });
  const draft = () => post(home + '/missions/network-matrix', { requestId: randomUUID(), scopeId: store.missions.scope(project).id,
    startupLog: 'Weather Signal station panel ready.', ...Object.fromEntries(agents.map(id => ['target-' + id, 'yes'])) });
  const details = path => store.missions.details(project, path.split('/').at(-1));
  async function run(path) {
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const deadline = Date.now() + 660_000;
    while (Date.now() < deadline) {
      await missions.tick();
      await runner.stop();
      now += 4500;
      const { tasks } = details(path);
      if (tasks.some(task => ['failed', 'interrupted', 'cancelled'].includes(task.run_state)) ||
          tasks.every(task => task.run_state === 'completed')) return tasks;
      await delay(450);
    }
    assert.fail('The candidate mission did not finish.');
  }
  const stale = await draft();
  const webTuning = join(profiles.web.directory, 'tuning.json');
  const original = await readFile(webTuning);
  await writeFile(webTuning, Buffer.concat([original, Buffer.from('\n')]));
  const rejected = await run(stale);
  assert.deepEqual(rejected.slice(0, 4).map(task => task.run_state), ['completed', 'completed', 'completed', 'failed']);
  assert.match(rejected[3].answer ?? rejected[3].last_error, /Worker inputs changed/u);
  assert.deepEqual(dispatched.splice(0), Array(4).fill('test'));
  await writeFile(webTuning, original);
  const briefText = 'Review Linux startup and readiness of the Web, Android APK, and App Bundle for private testing.';
  await post(home + '/conversation', { id: randomUUID(), brief: briefText });
  const brief = store.conversation(project).recent.find(post => post.kind === 'brief' && post.body === briefText);
  const roundtable = await post(home + '/missions/lead-review', { requestId: randomUUID(), expectedScopeId: store.missions.scope(project).id,
    group: 'release-candidate-roundtable', briefId: brief.id, startupLog: 'Weather Signal station panel ready.',
    ...Object.fromEntries(agents.map(id => ['target-' + id, 'yes'])) });
  const leadTasks = await run(roundtable);
  const lead = leadTasks.find(task => task.agent_id === studioLead.id);
  assert.equal(lead.run_state, 'completed', lead.answer ?? lead.last_error);
  assert.ok(lead.lead_proposal);
  assert.deepEqual(dispatched, []);
  const selected = JSON.parse(lead.lead_proposal).recommendation - 1;
  const candidate = await post(roundtable + '/tasks/' + lead.id + '/proposal', { option: String(selected) });
  const reviewed = details(candidate).tasks.slice(0, 4).map(task => JSON.parse(task.input).portable.inputs);
  assert.equal(new Set(reviewed.map(inputs => inputs.contentSha256)).size, 1);
  assert.notEqual(reviewed[1].sha256, reviewed[1].contentSha256, 'The AAB also pins the native executable modes.');
  assert.equal(await missions.tick(), false);
  const tasks = await run(candidate);
  assert.ok(tasks.every(task => task.run_state === 'completed'), tasks.map(task => task.answer ?? task.last_error).join('\n'));
  assert.deepEqual(dispatched, [...Array(4).fill('test'), ...Array(4).fill('build')]);
  assert.equal(JSON.parse(tasks.at(-1).desktop_startup).outcome, 'passed');
  assert.match(await (await request(candidate)).text(), /1 of 1 packaged startup reports/u);
  const [apk, bundle, , browser] = tasks.slice(4, 8);
  const checked = JSON.parse(tasks.at(-1).desktop_startup).revisionId;
  const review = candidate + '/release-candidate';
  assert.deepEqual(store.projectDetails(project).revisions.map(revision => revision.id), [checked]);
  await post(review, {});
  await post(review, {});
  const revisions = store.projectDetails(project).revisions;
  assert.equal(revisions.length, 4);
  const webRevision = revisions.find(revision => revision.hasWebBuild);
  const apkRevision = revisions.find(revision => revision.buildEvidence?.apk?.id === apk.delivery_id);
  const bundleRevision = revisions.find(revision => revision.buildEvidence?.bundle?.id === bundle.delivery_id);
  assert.equal(apkRevision.buildEvidence.godotRelease.sourceSha256, reviewed[0].contentSha256);
  assert.equal(bundleRevision.buildEvidence.godotRelease.sourceSha256, reviewed[1].sha256);
  assert.equal(store.browserBuildJobs.get(project, browser.delivery_id).build.provenance.sourceSha256, reviewed[3].contentSha256);

  const revisionPath = id => home + '/revisions/' + id;
  const releaseQuery = { primary: webRevision.id, packageSelection: 'yes', ['package-' + checked]: 'yes', ['package-' + apkRevision.id]: 'yes' };
  assert.equal((await request(review + '?' + new URLSearchParams(releaseQuery))).status, 409);
  for (const id of [webRevision.id, checked, apkRevision.id, bundleRevision.id]) {
    await post(revisionPath(id) + '/review', { reviewer: 'Release QA', decision: 'accepted', evidence: 'Reviewed the exact candidate artifact.' });
  }
  const privateQuery = new URLSearchParams({ ...releaseQuery, ['package-' + bundleRevision.id]: 'yes' });
  assert.equal((await request(review + '?' + privateQuery)).status, 409);
  const listing = await request(review + '?' + new URLSearchParams(releaseQuery));
  assert.equal(listing.status, 303);
  const listingHtml = await (await request(listing.headers.get('location'))).text();
  const reviewKey = /name="draftReviewKey" value="([a-f0-9]{64})"/u.exec(listingHtml)[1];
  const selectedDestinations = { packageSelection: 'yes', ['package-' + checked]: 'yes', ['package-' + apkRevision.id]: 'yes' };
  const main = revisionPath(webRevision.id);
  await post(main + '/release-draft', { ...selectedDestinations, draftReviewKey: reviewKey, expectedDraftId: '' });
  assert.match(await (await request(main + '/listing-preview?savedDraft=yes')).text(), /Prepare launch copy for this listing/u);
  assert.deepEqual(store.catalog(), []);
  await post(home + '/marketing/brief', { audience: 'Puzzle players', positioning: 'Repair a relay.', goal: 'Recruit testers.', version: '0' });
  const launch = await post(home + '/marketing/mission', { intent: 'launch-team', requestId: randomUUID(), revisionId: webRevision.id,
    version: '1', scopeId: store.missions.scope(project).id });
  const launchEvidence = JSON.parse(details(launch).tasks[0].input).specialistWork.launch.revision;
  assert.equal(launchEvidence.publiclyAvailable, false);
  assert.deepEqual(launchEvidence.additionalDestinations.planned.map(target => target.platform).sort(), ['android', 'linux']);
  assert.equal(launchEvidence.additionalDestinations.published, undefined);
  await post(main + '/publish', { ...selectedDestinations, expectedReleaseId: '', listingReviewKey: reviewKey,
    listingDraftId: store.listingDraft(project, webRevision.id).id });
  const [release] = store.catalog();
  const targets = store.releaseDownloads(release.id);
  assert.deepEqual(targets.map(item => item.platform).sort(), ['android', 'linux']);
  const publicApk = await fetch(origin + '/releases/' + targets.find(item => item.platform === 'android').id + '/download');
  assert.equal(publicApk.status, 200);
  assert.equal(digest(Buffer.from(await publicApk.arrayBuffer())), apkRevision.buildEvidence.apk.sha256);
  assert.equal(store.marketing.launchSnapshot(project, webRevision.id, '1').revision.additionalDestinations.planned, undefined);
  assert.deepEqual(store.marketing.launchSnapshot(project, webRevision.id, '1').revision.additionalDestinations.published.map(target => target.platform).sort(),
    ['android', 'linux']);
  t.diagnostic(`The ${liveModel ?? 'fixture model'} roundtable delivered four native Godot targets. The Web listing launched with the exact Linux and APK downloads.`);
});

test('mapped Android release profiles require a target package and signing identity', () => {
  const profile = { directory: tmpdir(), pipeline: 'godot-android-release', applicationId, certificateSha256: 'b'.repeat(64) };
  const register = fields => readBuildProjects(JSON.stringify({ weather: { ...profile, ...fields } }));
  assert.equal(register({ format: 'aab' }).get('weather').format, 'aab');
  assert.throws(() => register({ format: 'zip' }), /Android release format/u);
  assert.throws(() => register({ applicationId: 'Weather Signal' }), /Android release format/u);
  assert.throws(() => register({ certificateSha256: 'debug' }), /Android release format/u);
});

async function signingFixture(root) {
  const keytool = java === 'java' ? 'keytool' : join(dirname(java), 'keytool' + toolSuffix);
  const keystore = join(root, 'fixture.p12');
  const passwordFile = join(root, 'fixture-password');
  const alias = 'release';
  await writeFile(passwordFile, 'gamebrain-ephemeral-fixture-key\n', { mode: 0o600 });
  const keyArgs = ['-keystore', keystore, '-storepass:file', passwordFile, '-alias', alias];
  const toolOptions = { windowsHide: true, timeout: 15_000 };
  await execute(keytool, ['-genkeypair', ...keyArgs, '-storetype', 'PKCS12', '-keyalg', 'RSA', '-keysize', '2048',
    '-validity', '3650', '-dname', 'CN=GameBrain temporary Godot fixture'], toolOptions);
  const cert = await execute(keytool, ['-exportcert', ...keyArgs], { ...toolOptions, encoding: 'buffer' });
  return { fingerprint: digest(cert.stdout), keystore, passwordFile, alias, env: { ...process.env,
    GAMEBRAIN_ANDROID_RELEASE_KEYSTORE: keystore, GAMEBRAIN_ANDROID_RELEASE_ALIAS: alias,
    GAMEBRAIN_ANDROID_RELEASE_PASSWORD_FILE: passwordFile } };
}

test('APK intake recognizes an enabled launcher alias with a declared target and one complete intent filter', () => {
  const manifest = `  E: manifest (line=1)
    E: application (line=8)
      E: activity (line=9)
        A: android:name(0x01010003)="dev.gamebrain.weathersignal.Main" (Raw: "dev.gamebrain.weathersignal.Main")
      E: activity-alias (line=16)
        A: android:name(0x01010003)=".Launcher" (Raw: ".Launcher")
        A: android:targetActivity(0x01010202)=".Main" (Raw: ".Main")
        A: android:exported(0x01010010)=(type 0x12)0xffffffff
        E: intent-filter (line=21)
          E: action (line=22)
            A: android:name(0x01010003)="android.intent.action.MAIN" (Raw: "android.intent.action.MAIN")
          E: category (line=23)
            A: android:name(0x01010003)="android.intent.category.LAUNCHER" (Raw: "android.intent.category.LAUNCHER")`;
  assert.equal(hasAndroidLauncherAlias(manifest, applicationId, 36), true);
  assert.equal(hasAndroidLauncherAlias(manifest.replaceAll('".Main"', '".Missing"'), applicationId, 36), false);
  assert.equal(hasAndroidLauncherAlias(manifest.replace('0xffffffff', '0x0'), applicationId, 36), false);
  assert.equal(hasAndroidLauncherAlias(manifest.replace('          E: category', '        E: intent-filter (line=23)\n          E: category'),
    applicationId, 36), false);
  assert.equal(hasAndroidLauncherAlias(manifest.replace('      E: activity-alias', '        A: android:enabled=(type 0x12)0x0\n      E: activity-alias'),
    applicationId, 36), false);
});

test('exports and signs a real Godot release and publishes the accepted APK byte for byte', {
  skip: !process.env.GAMEBRAIN_TEST_GODOT_ANDROID_RELEASE && 'Configure Godot, its Android release template, and Android SDK Build Tools.',
  timeout: 220_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-godot-release-apk-')));
  const project = join(root, 'source');
  const apkFolder = join(root, 'export');
  let store, server, runner;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await runner?.stop();
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  await cp(fixture, project, { recursive: true, filter: path => !['.godot', '.gamebrain'].includes(path.split(/[\\/]/u).at(-1)) });
  const originalPresets = await readFile(join(project, 'export_presets.cfg'));
  const { fingerprint, env } = await signingFixture(root);
  const options = { timeout: 100_000, windowsHide: true, env };
  const exportApk = (out, preset, signer = fingerprint) => execute(process.execPath,
    [cli, project, out, applicationId, signer, preset], options);
  await assert.rejects(exportApk(join(project, 'invalid'), 'Android Release'), /outside the Godot project/u);
  await assert.rejects(exportApk(apkFolder, 'Android'), /Choose an unsigned Android APK preset/u);
  await assert.rejects(stat(apkFolder), { code: 'ENOENT' });
  const { stdout } = await exportApk(apkFolder, 'Android Release');
  const receipt = JSON.parse(stdout);
  const receiptBytes = await readFile(join(apkFolder, androidReleaseReceiptName));
  assert.deepEqual(receipt, JSON.parse(receiptBytes));
  assert.equal(receipt.application.certificateSha256, fingerprint);
  assert.equal(receipt.application.applicationId, applicationId);
  assert.ok(receipt.application.abis.includes('arm64-v8a'));
  assert.ok(receipt.application.abis.includes('x86_64'));
  assert.deepEqual(receipt.smoke, { resource: 'res://smoke.gd', passed: true });
  assert.doesNotMatch(stdout, /fixture\.p12|fixture-password|gamebrain-ephemeral-fixture-key/u);
  assert.deepEqual(await readFile(join(project, 'export_presets.cfg')), originalPresets);
  await assert.rejects(stat(join(project, '.godot')), { code: 'ENOENT' });
  assert.deepEqual((await readdir(apkFolder)).sort(), ['game.apk', androidReleaseReceiptName].sort());
  assert.ok(!(await readdir(root)).some(name => name.startsWith('.gamebrain-android-release-')));
  const apk = await readFile(join(apkFolder, receipt.apk.file));
  assert.equal(receipt.apk.sha256, digest(apk));

  const database = join(root, 'studio.sqlite');
  const storageDirectory = join(root, 'managed-apks');
  store = openStudio(database);
  const androidApks = createAndroidApks({ sourceDirectory: apkFolder, storageDirectory,
    aapt2: process.env.GAMEBRAIN_ANDROID_AAPT2, apksignerJar: process.env.GAMEBRAIN_ANDROID_APKSIGNER_JAR, java });
  const androidStartup = createAndroidStartupRunner({ jobs: store.androidStartupJobs, apks: androidApks, studioState: root,
    adbPath: process.env.GAMEBRAIN_TEST_ANDROID_ADB, serial: process.env.GAMEBRAIN_TEST_ANDROID_EMULATOR });
  runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, androidStartup });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const key = 'godot-release-apk-studio-fixture';
  server = createStudioServer({ store, accessKey: key, androidApks, runner }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const request = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, Cookie: cookie }, body: fields && new URLSearchParams(fields) });
  async function post(path, fields) {
    const response = await request(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await request('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const id = store.createProject({ title: 'Weather Signal', media: 'game', creator: 'Fixture studio', description: 'Restore the signal.' });
  const base = `/studio/projects/${id}/revisions`;
  const fields = { label: 'Android release', notes: 'Signed Godot package.', destination: 'download',
    androidApkReceiptFile: androidReleaseReceiptName, apkSigningCertificate: fingerprint };
  for (const [change, status, message] of [
    [{ androidApkFile: receipt.apk.file }, 400, /Choose the Godot receipt or the APK file/u],
    [{ androidApkReceiptFile: '../godot-android-release.json' }, 400, /relative/u],
    [{ apkSigningCertificate: '0'.repeat(64) }, 409, /expected application ID and signing certificate/u]
  ]) {
    const response = await request(base, { ...fields, ...change });
    assert.equal(response.status, status, await response.clone().text());
    assert.match(await response.text(), message);
  }
  const receiptPath = join(apkFolder, androidReleaseReceiptName);
  await writeFile(receiptPath, JSON.stringify({ ...receipt, apk: { ...receipt.apk, sha256: '0'.repeat(64) } }));
  assert.equal((await request(base, fields)).status, 409);
  assert.equal(store.projectDetails(id).revisions.length, 0);
  assert.deepEqual(await readdir(storageDirectory), []);
  await writeFile(receiptPath, JSON.stringify({ ...receipt, application: { ...receipt.application, versionCode: '123' } }));
  assert.match(await (await request(base, fields)).text(), /inspected APK metadata does not match/u);
  assert.deepEqual(await readdir(storageDirectory), []);
  await writeFile(receiptPath, receiptBytes);
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(`${origin}/studio/projects/${id}`);
      await page.getByLabel('Revision label', { exact: true }).fill(fields.label);
      await page.getByLabel('Destination type').selectOption('download');
      await page.getByLabel('Revision notes').fill(fields.notes);
      await page.getByText('Attach a signed Android release APK', { exact: true }).click();
      await page.getByLabel('Godot release receipt', { exact: true }).fill(fields.androidApkReceiptFile);
      await page.getByLabel('APK signing certificate SHA-256').fill(fields.apkSigningCertificate);
      const [created] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === base && response.request().method() === 'POST'),
        page.getByRole('button', { name: 'Add to review queue' }).click()
      ]);
      assert.equal(created.status(), 303);
      await page.getByText('Verified Android release APK', { exact: true }).click();
      await page.getByRole('heading', { name: 'Godot release receipt' }).waitFor();
      await page.getByText(receipt.sourceSha256, { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
    }
  } else await post(base, fields);
  const [saved] = store.projectDetails(id).revisions;
  const revision = saved.id;
  assert.equal(saved.buildEvidence.apk.sha256, receipt.apk.sha256);
  assert.deepEqual(saved.buildEvidence.godotRelease, {
    version: receipt.version, preset: receipt.preset, sourceSha256: receipt.sourceSha256,
    smoke: receipt.smoke, receiptSha256: digest(receiptBytes)
  });
  const revisionPath = `${base}/${revision}`;
  assert.equal((await request(revisionPath + '/publish', {})).status, 409);
  if (androidStartup) {
    store.missions.saveScope(id, { workspace: project, mode: 'mission', agentIds: [androidStartupSpecialist.id], actions: ['test'] });
    const missionPath = await post(revisionPath + '/android-startup', {});
    const mission = missionPath.split('/').at(-1);
    await post(missionPath + '/authorize', { mode: 'mission', reviewed: store.missions.details(id, mission).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    const [task] = store.missions.details(id, mission).tasks;
    assert.equal(task.run_state, 'completed', task.answer);
    const checked = JSON.parse(task.android_startup);
    assert.equal(checked.outcome, 'passed', checked.reason);
    assert.equal(checked.apkSha256, receipt.apk.sha256);
    assert.equal(checked.launcher, applicationId + '/com.godot.game.GodotAppLauncher');
    t.diagnostic(`Started the exact Godot release APK on Android API ${checked.device.api} (${checked.device.abi}) and confirmed test uninstall.`);
  }
  await post(revisionPath + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Reviewed the signed export.' });
  await post(revisionPath + '/publish', {});
  const published = store.catalog()[0].id;
  cookie = '';
  const publicExport = await (await request(`/releases/${published}/export`)).text();
  assert.doesNotMatch(publicExport, new RegExp(receipt.sourceSha256, 'u'));
  const downloaded = await request(`/releases/${published}/download`);
  assert.equal(downloaded.status, 200);
  assert.equal(digest(Buffer.from(await downloaded.arrayBuffer())), receipt.apk.sha256);
});

test('exports a real signed Godot App Bundle and retains the exact private Play upload candidate', {
  skip: !process.env.GAMEBRAIN_TEST_GODOT_ANDROID_BUNDLE && 'Configure Godot, its Gradle Android template, Android SDK and bundletool.',
  timeout: 850_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-godot-release-aab-')));
  const project = join(root, 'source');
  const out = join(root, 'export');
  const storage = join(root, 'managed-bundles');
  const bundletool = process.env.GAMEBRAIN_BUNDLETOOL_JAR;
  let store, server, runner;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await runner?.stop();
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  await cp(fixture, project, { recursive: true, filter: path => !['.godot', '.gamebrain', 'android'].includes(path.split(/[\\/]/u).at(-1)) });
  const presets = join(project, 'export_presets.cfg');
  const originalPresets = await readFile(presets, 'utf8');
  const { fingerprint, keystore, passwordFile, alias, env } = await signingFixture(root);
  const build = (...args) => execute(process.execPath, [cli, '--aab', project, out, applicationId, fingerprint, ...args],
    { timeout: 780_000, windowsHide: true, env });
  await assert.rejects(build('Android Release'), /unsigned Android App Bundle preset with Gradle Build/u);
  await writeFile(presets, originalPresets.replace('gradle_build/export_format=1',
    'gradle_build/export_format=1\ngradle_build/gradle_build_directory="res://../outside"'));
  await assert.rejects(build(), /inside the Godot project/u);
  await writeFile(presets, originalPresets);
  await assert.rejects(stat(out), { code: 'ENOENT' });
  const { stdout } = await build();
  const receipt = JSON.parse(stdout);
  const receiptPath = join(out, androidBundleReceiptName);
  const receiptBytes = await readFile(receiptPath);
  const bundleBytes = await readFile(join(out, 'game.aab'));
  assert.deepEqual(JSON.parse(receiptBytes), receipt);
  assert.equal(receipt.application.applicationId, applicationId);
  assert.equal(receipt.application.certificateSha256, fingerprint);
  assert.equal(receipt.bundle.sha256, digest(bundleBytes));
  assert.deepEqual(receipt.smoke, { resource: 'res://smoke.gd', passed: true });
  assert.doesNotMatch(stdout, /fixture\.p12|fixture-password|gamebrain-ephemeral-fixture-key/u);
  assert.equal(await readFile(presets, 'utf8'), originalPresets);
  await assert.rejects(stat(join(project, 'android')), { code: 'ENOENT' });
  await assert.rejects(stat(join(project, '.godot')), { code: 'ENOENT' });
  assert.deepEqual((await readdir(out)).sort(), [androidBundleReceiptName, 'game.aab'].sort());
  assert.ok(!(await readdir(root)).some(name => name.startsWith('.gamebrain-android-release-')));

  store = openStudio(join(root, 'studio.sqlite'));
  const androidBundles = createAndroidBundles({ sourceDirectory: root, storageDirectory: storage, bundletool, java });
  const emulator = { adbPath: process.env.GAMEBRAIN_TEST_ANDROID_ADB, serial: process.env.GAMEBRAIN_TEST_ANDROID_EMULATOR };
  const bundleTest = createAndroidBundleTestTools({ ...emulator, java, bundletool });
  const androidStartup = createAndroidStartupRunner({ jobs: store.androidStartupJobs, studioState: root,
    bundles: androidBundles, bundleTest, ...emulator });
  runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, androidStartup });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const accessKey = 'godot-aab-studio-fixture';
  server = createStudioServer({ store, accessKey, androidBundles, runner }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const request = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, Cookie: cookie }, body: fields && new URLSearchParams(fields) });
  async function post(path, fields) {
    const response = await request(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await request('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const id = store.createProject({ title: 'Weather Signal', media: 'game', creator: 'Fixture studio', description: 'Restore the signal.' });
  const base = `/studio/projects/${id}/revisions`;
  const fields = { label: 'Google Play candidate', destination: 'store', notes: 'Verified game upload.',
    androidBundleReceiptFile: 'export/' + androidBundleReceiptName, androidUploadCertificate: fingerprint };
  for (const change of [{ androidBundleFile: 'export/game.aab' }, { androidBundleReceiptFile: '../' + androidBundleReceiptName }]) {
    assert.equal((await request(base, { ...fields, ...change })).status, 400);
  }
  assert.equal((await request(base, { ...fields, androidUploadCertificate: '0'.repeat(64) })).status, 409);
  await writeFile(receiptPath, JSON.stringify({ ...receipt, bundle: { ...receipt.bundle, sha256: '0'.repeat(64) } }));
  assert.match(await (await request(base, fields)).text(), /AAB bytes do not match/u);
  await writeFile(receiptPath, JSON.stringify({ ...receipt, application: { ...receipt.application, versionCode: receipt.application.versionCode + 1 } }));
  assert.match(await (await request(base, fields)).text(), /inspected AAB metadata does not match/u);
  assert.equal(store.projectDetails(id).revisions.length, 0);
  assert.deepEqual(await readdir(storage), []);
  await writeFile(receiptPath, receiptBytes);

  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(`${origin}/studio/projects/${id}`);
      await page.getByLabel('Revision label', { exact: true }).fill(fields.label);
      await page.getByLabel('Destination type').selectOption('store');
      await page.getByLabel('Revision notes').fill(fields.notes);
      await page.getByText('Attach a signed Android App Bundle', { exact: true }).click();
      await page.getByLabel('Godot App Bundle receipt', { exact: true }).fill(fields.androidBundleReceiptFile);
      await page.getByLabel('Upload certificate SHA-256', { exact: true }).fill(fields.androidUploadCertificate);
      const [submitted] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === base && response.request().method() === 'POST'),
        page.getByRole('button', { name: 'Add to review queue' }).click()
      ]);
      assert.equal(submitted.status(), 303);
      await page.getByText('Verified Android App Bundle', { exact: true }).click();
      await page.getByRole('heading', { name: 'Godot release receipt' }).waitFor();
      await page.getByText(receipt.sourceSha256, { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
    }
  } else await post(base, fields);
  const [saved] = store.projectDetails(id).revisions;
  const evidence = saved.buildEvidence;
  assert.equal(evidence.bundle.sha256, receipt.bundle.sha256);
  assert.deepEqual(evidence.godotRelease, {
    version: receipt.version, preset: receipt.preset, sourceSha256: receipt.sourceSha256,
    smoke: receipt.smoke, receiptSha256: digest(receiptBytes)
  });
  const revision = `${base}/${saved.id}`;
  if (androidStartup) {
    store.missions.saveScope(id, { workspace: project, mode: 'mission', agentIds: [androidStartupSpecialist.id], actions: ['test'] });
    const projectPage = await (await request(`/studio/projects/${id}`)).text();
    assert.match(projectPage, /Generate APK splits from this exact App Bundle/u);
    const missionPath = await post(revision + '/android-startup', {});
    const mission = missionPath.split('/').at(-1);
    assert.equal(await worker.tick(), false);
    await post(missionPath + '/authorize', { mode: 'mission', reviewed: store.missions.details(id, mission).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    const [task] = store.missions.details(id, mission).tasks;
    assert.equal(task.run_state, 'completed', task.answer);
    const checked = JSON.parse(task.android_startup);
    assert.equal(checked.outcome, 'passed', checked.reason);
    assert.equal(checked.bundleSha256, receipt.bundle.sha256);
    assert.equal(checked.bundleSpec.version, receipt.application.bundletoolVersion);
    assert.match(checked.bundleSpec.sha256, /^[a-f0-9]{64}$/u);
    assert.match(checked.apkSetSha256, /^[a-f0-9]{64}$/u);
    assert.ok(checked.splitCount > 1);
    assert.equal(checked.launcher, applicationId + '/com.godot.game.GodotAppLauncher');
    assert.equal(store.projectDetails(id).revisions[0].androidStartupChecks[0].missionId, mission);
    assert.deepEqual(await readdir(join(root, 'android-startup-work')), []);
    t.diagnostic(`Launched ${checked.splitCount} APK splits derived from the exact reviewed Godot bundle on Android API ${checked.device.api} (${checked.device.abi}) and confirmed uninstall.`);
  }
  const download = await request(revision + '/android-bundle');
  assert.equal(download.status, 200);
  const downloaded = join(root, 'studio-download.aab');
  const downloadedBytes = Buffer.from(await download.arrayBuffer());
  assert.equal(digest(downloadedBytes), receipt.bundle.sha256);
  await writeFile(downloaded, downloadedBytes);
  const apkSet = join(root, 'studio-download.apks');
  await execute(java, ['-Xmx1g', '-jar', bundletool, 'build-apks', '--bundle=' + downloaded, '--output=' + apkSet,
    '--mode=universal', '--ks=' + keystore, '--ks-key-alias=' + alias, '--ks-pass=file:' + passwordFile],
  { windowsHide: true, timeout: 60_000 });
  const jar = java === 'java' ? 'jar' : join(dirname(java), 'jar' + toolSuffix);
  assert.match((await execute(jar, ['--list', '--file', apkSet])).stdout, /(?:^|\n)universal\.apk\r?(?:$|\n)/u);

  const url = 'https://play.google.com/store/apps/details?id=' + applicationId;
  await post(revision + '/destination', { destination: 'store', url });
  assert.equal((await request(revision + '/publish', {})).status, 409);
  await post(revision + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Verified phone candidate.' });
  await post(revision + '/publish', {});
  const release = '/releases/' + store.catalog()[0].id;
  cookie = '';
  const listing = await (await request(release + '/export')).json();
  assert.equal(listing.destination.url, url);
  assert.doesNotMatch(JSON.stringify(listing), /sourceSha256|certificateSha256|android-bundle/u);
  assert.equal((await request(release + '/download')).status, 404);
  assert.equal((await request(revision + '/android-bundle')).status, 401);
  t.diagnostic(`Godot ${receipt.version} signed a Play upload candidate for API ${evidence.targetSdk}. The exact private Studio download produced a universal APK.`);
});

test('mapped Godot releases send reviewed Android artifacts through Studio without local signing or import tools', {
  skip: !process.env.GAMEBRAIN_TEST_MAPPED_GODOT_ANDROID && 'Configure Godot and the Android SDK on the test worker.',
  timeout: 900_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-mapped-android-')));
  const source = join(root, 'source');
  const state = join(root, 'studio');
  const outputRoot = join(state, 'portable-packages');
  const workerDirectory = join(root, 'worker');
  const keyFile = join(root, 'worker-access');
  const accessKey = 'gamebrain-mapped-android-fixture-worker';
  const studioKey = 'gamebrain-mapped-android-fixture-studio';
  const formats = process.env.GAMEBRAIN_TEST_GODOT_ANDROID_BUNDLE ? ['apk', 'aab'] : ['apk'];
  let worker, server, store, runner, missions;
  t.after(async () => {
    await missions?.stop();
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await worker?.close();
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  await Promise.all([mkdir(state),
    cp(fixture, source, { recursive: true, filter: path => !['.godot', '.gamebrain'].includes(path.split(/[\\/]/u).at(-1)) }),
    writeFile(keyFile, accessKey + '\n', { mode: 0o600 })]);
  const { fingerprint, env } = await signingFixture(root);
  const mappings = await Promise.all(formats.map(async format => {
    const workspace = join(root, format);
    await mkdir(workspace);
    return [workspace, 'weather-' + format];
  }));
  const godotEditor = env.GAMEBRAIN_GODOT;
  const androidRelease = androidReleaseHost(env);
  const projects = Object.fromEntries(formats.map(format => ['weather-' + format,
    { directory: source, pipeline: 'godot-android-release', format, applicationId, certificateSha256: fingerprint }]));
  projects['wrong-signer'] = { ...projects['weather-apk'], certificateSha256: '0'.repeat(64) };
  worker = await startBuildWorker({ directory: workerDirectory, projects: readBuildProjects(JSON.stringify(projects)),
    accessKey, godotEditor, androidRelease });
  const workerUrl = 'http://127.0.0.1:' + worker.port;
  const workers = readBuildWorkers(JSON.stringify({ android: { keyFile, url: workerUrl, workspaces: Object.fromEntries(mappings) } }));
  await assert.rejects(createBuildClient(workers.get('gamebrain-worker-android')).draft('wrong-signer', ['build']),
    /signing certificate does not match/u);
  store = openStudio(join(state, 'studio.sqlite'), { stateDirectory: state });
  let now = Date.now();
  let dispatches = 0;
  const networkBuild = createNetworkBuildRunner({ workers, jobs: store.networkBuildJobs, outputRoot, clock: () => now,
    request(url, settings) {
      if (settings.method === 'POST' && url.includes('/v1/builds/')) dispatches++;
      return fetch(url, settings);
    } });
  const androidApks = createAndroidApks({ workerPackageDirectory: outputRoot, storageDirectory: join(state, 'android-apks') });
  const androidBundles = createAndroidBundles({ workerPackageDirectory: outputRoot, storageDirectory: join(state, 'android-bundles') });
  const emulator = { adbPath: env.GAMEBRAIN_TEST_ANDROID_ADB, serial: env.GAMEBRAIN_TEST_ANDROID_EMULATOR };
  const bundleTest = createAndroidBundleTestTools({ ...emulator, java, bundletool: env.GAMEBRAIN_BUNDLETOOL_JAR });
  const androidStartup = createAndroidStartupRunner({ jobs: store.androidStartupJobs, studioState: state,
    apks: androidApks, bundles: androidBundles, bundleTest, ...emulator });
  runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, networkBuild, androidStartup });
  missions = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  server = createStudioServer({ store, runner, androidBundles, androidApks, accessKey: studioKey }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const request = (path, fields, signedIn = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(signedIn && cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const response = await request(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await request('/studio/sign-in', { key: studioKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Mapped Weather Signal', creator: 'Fixture Studio', media: 'game', description: 'Restore the station.' });
  const home = '/studio/projects/' + project;
  const agentId = 'gamebrain-worker-android';
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const run = async path => {
    await post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const deadline = Date.now() + 720_000;
    while (Date.now() < deadline) {
      await missions.tick();
      await runner.stop();
      now += 4500;
      const task = details(path).tasks[0];
      if (['completed', 'failed', 'interrupted', 'cancelled'].includes(task.run_state)) return task;
      await delay(500);
    }
    assert.fail('The Android release mission did not finish.');
  };
  const draftFields = { worker: agentId, plan: 'build' };
  const draft = () => post(home + '/missions/network-build', draftFields);
  const presets = join(source, 'export_presets.cfg');
  const originalPresets = await readFile(presets);
  const tuning = join(source, 'tuning.json');
  const originalTuning = await readFile(tuning);
  for (const [index, format] of formats.entries()) {
    const bundle = format === 'aab';
    store.missions.saveScope(project, { workspace: mappings[index][0], mode: 'mission', agentIds: [agentId], actions: ['build'] });
    if (!bundle) {
      const stale = await draft();
      await writeFile(tuning, Buffer.concat([originalTuning, Buffer.from('\n')]));
      const rejected = await run(stale);
      assert.equal(rejected.run_state, 'failed');
      assert.match(rejected.answer ?? rejected.last_error, /Worker inputs changed after review/u);
      await writeFile(tuning, originalTuning);
    }
    const path = await draft();
    const html = await (await request(path)).text();
    assert.match(html, bundle ? /Signed Android App Bundle/u : /Signed Android APK/u);
    assert.match(html, new RegExp(fingerprint, 'u'));
    assert.doesNotMatch(html, /fixture\.p12|fixture-password|gamebrain-ephemeral-fixture-key/u);
    assert.doesNotMatch(details(path).tasks[0].input, /fixture\.p12|fixture-password|gamebrain-ephemeral-fixture-key/u);
    assert.equal(await missions.tick(), false);
    assert.equal(dispatches, index + 1);
    const task = await run(path);
    assert.equal(task.run_state, 'completed', task.answer ?? task.last_error);
    const fields = { label: 'Mapped ' + format.toUpperCase(), notes: 'Signed by mapped worker.', portableResultId: task.delivery_id };
    assert.equal((await request(home + '/revisions', { ...fields, destination: bundle ? 'download' : 'store' })).status, 409);
    const destination = bundle ? 'store' : 'download';
    const chrome = env.GAMEBRAIN_TEST_CHROMIUM;
    if (chrome && bundle) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const [name, value] = cookie.split('=');
        await page.context().addCookies([{ name, value, url: origin }]);
        await page.goto(origin + home);
        await page.getByLabel('Revision label', { exact: true }).fill(fields.label);
        await page.getByLabel('Destination type').selectOption(destination);
        await page.getByLabel('Revision notes').fill(fields.notes);
        await page.getByLabel('Portable pipeline result').selectOption(task.delivery_id);
        const [created] = await Promise.all([
          page.waitForResponse(result => new URL(result.url()).pathname === home + '/revisions' && result.request().method() === 'POST'),
          page.getByRole('button', { name: 'Add to review queue' }).click()
        ]);
        assert.equal(created.status(), 303);
        await page.getByRole('link', { name: 'Download private Android App Bundle' }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      } finally {
        await browser.close();
      }
    } else await post(home + '/revisions', { ...fields, destination });
    const saved = store.projectDetails(project).revisions.find(item => item.label === fields.label);
    assert.ok(saved, 'Studio saved the mapped release for private review.');
    const revision = home + '/revisions/' + saved.id;
    const file = revision + (bundle ? '/android-bundle' : '/android-apk');
    const result = store.portableEngines.get(project, task.delivery_id);
    const workerArtifact = join(workerDirectory, 'portable-packages', task.delivery_id, 'build', 'game.' + format);
    const expected = digest(await readFile(workerArtifact));
    const download = await request(file);
    assert.equal(download.status, 200, download.ok ? undefined : await download.text());
    assert.equal(digest(Buffer.from(await download.arrayBuffer())), expected);
    assert.equal((await request(file, undefined, false)).status, 401);
    assert.equal((await request(revision + '/publish', {})).status, 409);
    if (androidStartup) {
      store.missions.saveScope(project, { workspace: mappings[index][0], mode: 'mission', agentIds: [androidStartupSpecialist.id], actions: ['test'] });
      const checkedTask = await run(await post(revision + '/android-startup', {}));
      assert.equal(checkedTask.run_state, 'completed', checkedTask.answer ?? checkedTask.last_error);
      const check = JSON.parse(checkedTask.android_startup);
      assert.equal(check.outcome, 'passed', check.reason);
      assert.equal(bundle ? check.bundleSha256 : check.apkSha256, expected);
      if (bundle) assert.ok(check.splitCount > 1);
      t.diagnostic(`Launched the exact reviewed ${format.toUpperCase()} on Android API ${check.device.api} and confirmed cleanup.`);
    }
    const packet = await councilPacket(store.councilSource(project, saved.id), 'Tested the signed package.', {
      verifyAndroidRelease: evidence => (bundle ? androidBundles : androidApks).verify(evidence)
    });
    assert.deepEqual([packet.artifacts[0].sha256, packet.artifacts[0].verifiedNow, packet.qa.smokePassed], [expected, true, true]);
    if (androidStartup) assert.equal(packet.qa.androidStartup[0].outcome, 'passed');
    await post(revision + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Reviewed the exact signed package.' });
    if (bundle) await post(revision + '/destination', { destination: 'store', url: 'https://play.google.com/store/apps/details?id=' + applicationId });
    const localFile = join(result.output_directory, 'game.' + format);
    const localBytes = await readFile(localFile);
    await writeFile(localFile, Buffer.concat([localBytes, Buffer.from([0])]));
    assert.equal((await request(revision + '/publish', {})).status, 409);
    await writeFile(localFile, localBytes);
    await post(revision + '/publish', {});
    const entry = '/releases/' + store.catalog()[0].id;
    const publicDownload = await request(entry + '/download', undefined, false);
    if (bundle) {
      assert.equal(publicDownload.status, 404);
      assert.equal((await (await request(entry + '/export', undefined, false)).json()).destination.url,
        'https://play.google.com/store/apps/details?id=' + applicationId);
    } else {
      assert.equal(publicDownload.status, 200);
      assert.equal(digest(Buffer.from(await publicDownload.arrayBuffer())), expected);
    }
    t.diagnostic(`Godot ${result.evidence.version} delivered a signed ${format.toUpperCase()} verified against the exact worker artifact.`);
  }
  assert.deepEqual(await readFile(presets), originalPresets);
  assert.deepEqual(await readFile(tuning), originalTuning);
  assert.ok(!(await readdir(source)).some(name => name === '.godot' || name === 'android'));
});
