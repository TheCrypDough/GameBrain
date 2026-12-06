import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAndroidApks } from '../src/android-apk.mjs';
import { androidStartupSpecialist, createAndroidStartupRunner } from '../src/android-startup.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('checks exact Android revisions in approved missions and links startup failures to Workbench', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-android-startup-'));
  const storageDirectory = join(root, 'android-apks');
  const store = openStudio(join(root, 'studio.sqlite'));
  const apks = createAndroidApks({ storageDirectory });
  const apk = Buffer.from('Exact reviewed package for the ADB protocol fixture');
  const id = randomUUID();
  const apkPath = join(storageDirectory, id + '.apk');
  const sha256 = createHash('sha256').update(apk).digest('hex');
  const evidence = { kind: 'android-apk', platform: 'android', hostedPackage: true, applicationId: 'com.gamebrain.relay',
    certificateSha256: '1'.repeat(64), minSdk: 24, targetSdk: 35, versionCode: '9', abis: [],
    apk: { id, size: apk.length, sha256 } };
  let present = false;
  let exits = false;
  let installations = 0;
  let removals = 0;
  let expectedBytes = apk;
  let fingerprint = 'gamebrain/test/image:30/test/build:userdebug/dev-keys';
  const adb = async (...args) => {
    const key = args.slice(0, 3).join(' ');
    if (key === 'shell getprop ro.build.fingerprint') return fingerprint;
    if (args[1] === 'getprop') {
      return { 'ro.kernel.qemu': '1', 'sys.boot_completed': '1', 'ro.build.version.sdk': '30', 'ro.product.cpu.abi': 'x86_64' }[args[2]];
    }
    if (key === 'shell pm list') return present ? 'package:com.gamebrain.relay' : '';
    if (args[0] === 'install') {
      assert.equal(present, false);
      assert.notEqual(args[2], apkPath);
      assert.deepEqual(await readFile(args[2]), expectedBytes);
      present = true;
      installations++;
      return 'Performing Push Install\nSuccess';
    }
    if (key === 'shell cmd package') return 'com.gamebrain.relay/.Main';
    if (key === 'shell am start') return 'Status: ok';
    if (key === 'shell ps -A') return exits ? 'PID NAME\n1981 com.other.demo\n' : 'PID NAME\n1820 com.gamebrain.relay:game\n';
    if (args[0] === 'uninstall') {
      assert.deepEqual(args, ['uninstall', evidence.applicationId]);
      removals++;
      present = false;
      return 'Success';
    }
    assert.fail(args.join(' '));
  };
  const androidStartup = createAndroidStartupRunner({ jobs: store.androidStartupJobs, studioState: root,
    apks, adbPath: join(root, 'adb'), serial: 'emulator-5554', command: adb, settle: async () => {} });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, androidStartup });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const key = 'studio-android-startup-fixture-secret';
  const server = createStudioServer({ store, runner, androidApks: apks, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  await mkdir(storageDirectory);
  await writeFile(apkPath, apk);
  const origin = 'http://127.0.0.1:' + server.address().port;
  const cookie = (await fetch(origin + '/studio/sign-in', { method: 'POST', redirect: 'manual',
    headers: { Origin: origin }, body: new URLSearchParams({ key }) })).headers.get('set-cookie').split(';')[0];
  const get = path => fetch(origin + path, { headers: { Cookie: cookie } });
  const send = (path, fields = {}, authenticated = true) => fetch(origin + path, { method: 'POST',
    redirect: 'manual', headers: { Origin: origin, Cookie: authenticated ? cookie : '' }, body: new URLSearchParams(fields) });
  const projectFields = { title: 'Android Relay', media: 'game', creator: 'Studio', description: 'Check a native launcher.' };
  const project = store.createProject(projectFields);
  const other = store.createProject({ ...projectFields, title: 'Other project' });
  const revisionFields = { label: 'APK release', notes: 'Reviewed game.', destination: 'download' };
  const revision = store.addRevision(project, revisionFields, evidence);
  const base = '/studio/projects/' + project;
  const action = base + '/revisions/' + revision + '/android-startup';
  const scope = { workspace: root, mode: 'mission', agentIds: [androidStartupSpecialist.id], actions: ['test'] };
  assert.equal((await send(action, {}, false)).status, 401);
  assert.equal((await send(action)).status, 409);
  store.missions.saveScope(project, scope);
  store.missions.saveScope(other, scope);
  assert.equal((await send(action.replace(project, other))).status, 404);
  const legacy = store.addRevision(project, { ...revisionFields, label: 'External Android page',
    url: 'https://example.test/android', destination: 'external' });
  assert.equal((await send(action.replace(revision, legacy))).status, 409);
  async function draft() {
    const res = await send(action);
    assert.equal(res.status, 303, await res.text());
    return res.headers.get('location');
  }
  let path;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + base);
      await page.getByText('Android startup', { exact: true }).click();
      await page.getByRole('button', { name: 'Draft Android startup check' }).click();
      await page.getByRole('heading', { name: 'Android startup check', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      path = new URL(page.url()).pathname;
    } finally {
      await browser.close();
    }
  } else path = await draft();
  assert.equal(installations, 0);
  assert.equal(await worker.tick(), false);
  async function runCheck(missionPath) {
    const missionId = missionPath.split('/').at(-1);
    const res = await send(missionPath + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, missionId).reviewKey });
    assert.equal(res.status, 303, await res.text());
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    return store.missions.details(project, missionId).tasks[0];
  }
  const passed = await runCheck(path);
  assert.equal(JSON.parse(passed.android_startup).outcome, 'passed');
  assert.equal(passed.android_startup_finding, null);
  exits = true;
  const failed = await runCheck(await draft());
  assert.equal(JSON.parse(failed.android_startup).outcome, 'failed');
  const finding = store.workbench.details(project, failed.android_startup_finding);
  assert.equal(finding.androidBaseline.id, failed.delivery_id);
  assert.match(JSON.stringify(finding), /did not stay alive/u);
  assert.match(await (await get(base)).text(), /Open Workbench finding/u);
  assert.match(await (await get(base + '/workbench/' + failed.android_startup_finding)).text(), /Android startup/u);
  assert.deepEqual([installations, removals, present], [2, 2, false]);
  const stale = await draft();
  fingerprint += '.changed';
  assert.equal((await runCheck(stale)).run_state, 'failed');
  fingerprint = fingerprint.replace(/\.changed$/u, '');
  present = true;
  assert.equal((await runCheck(await draft())).run_state, 'failed');
  assert.deepEqual([installations, removals, present], [2, 2, true]);
  present = false;
  path = await draft();
  await writeFile(apkPath, Buffer.alloc(apk.length));
  assert.equal((await runCheck(path)).run_state, 'failed');
  assert.equal(installations, 2);
  assert.equal(store.projectDetails(project).revisions.find(x => x.id === revision).androidStartupChecks.length, 2);

  async function candidate(label, bytes, overrides = {}, owner = project) {
    const id = randomUUID();
    await writeFile(join(storageDirectory, id + '.apk'), bytes);
    return store.addRevision(owner, { ...revisionFields, label }, { ...evidence,
      apk: { id, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }, ...overrides });
  }
  const stillBrokenBytes = Buffer.from('Signed APK with the launch issue still present');
  const fixedBytes = Buffer.from('Signed APK with the launch issue fixed');
  const stillBroken = await candidate('First fix', stillBrokenBytes);
  const fixed = await candidate('Second fix', fixedBytes);
  const wrongSigner = await candidate('Different signer', fixedBytes, { certificateSha256: '2'.repeat(64) });
  const duplicate = await candidate('Same bytes', apk);
  const wrongAbi = await candidate('Different architecture', fixedBytes, { abis: ['arm64-v8a'] });
  const foreign = await candidate('Other project APK', fixedBytes, {}, other);
  const findingPath = base + '/workbench/' + failed.android_startup_finding;
  const retest = findingPath + '/android-retest';
  const requestId = randomUUID();
  const scopeId = store.missions.scope(project).id;
  const fields = { requestId, scopeId };
  for (const revisionId of [revision, legacy, wrongSigner, duplicate, wrongAbi, foreign]) {
    assert.equal((await send(retest, { ...fields, revisionId })).status, 409);
  }
  fingerprint += '.changed';
  assert.equal((await send(retest, { ...fields, revisionId: stillBroken })).status, 409);
  fingerprint = fingerprint.replace(/\.changed$/u, '');
  const first = await send(retest, { ...fields, revisionId: stillBroken });
  assert.equal(first.status, 303, await first.text());
  const firstPath = first.headers.get('location');
  assert.equal((await send(retest, { ...fields, revisionId: stillBroken })).headers.get('location'), firstPath);
  assert.equal((await send(retest, { ...fields, revisionId: fixed })).status, 409);
  expectedBytes = stillBrokenBytes;
  const repeated = await runCheck(firstPath);
  assert.equal(repeated.android_startup_finding, failed.android_startup_finding);
  assert.equal(JSON.parse(repeated.android_startup).outcome, 'failed');

  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + findingPath);
      await page.getByRole('link', { name: 'Original failed Android report' }).waitFor();
      const select = page.getByLabel('Android revision');
      assert.deepEqual((await select.locator('option').allTextContents()).toSorted(), ['First fix', 'Second fix']);
      await select.selectOption(fixed);
      await page.getByRole('button', { name: 'Draft Android retest' }).click();
      await page.getByRole('heading', { name: 'Retest Android startup', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      path = new URL(page.url()).pathname;
    } finally {
      await browser.close();
    }
  } else {
    const response = await send(retest, { requestId: randomUUID(), scopeId, revisionId: fixed });
    assert.equal(response.status, 303, await response.text());
    path = response.headers.get('location');
  }
  assert.equal(await worker.tick(), false);
  expectedBytes = fixedBytes;
  exits = false;
  const corrected = await runCheck(path);
  assert.equal(corrected.android_startup_finding, failed.android_startup_finding);
  assert.equal(JSON.parse(corrected.android_startup).outcome, 'passed');
  assert.deepEqual([installations, removals, present], [4, 4, false]);
  const history = store.workbench.details(project, failed.android_startup_finding);
  assert.equal(history.androidBaseline.id, failed.delivery_id);
  assert.deepEqual(history.retests.map(({ kind, result, revision_id }) => [kind, result, revision_id]),
    [['android', 'passed', fixed], ['android', 'failed', stillBroken]]);
  const html = await (await get(findingPath)).text();
  assert.match(html, /Android startup passed/u);
  assert.match(html, /Android startup failed/u);
  assert.match(html, /Open Android retest report/u);
  assert.match(await (await get(base + '/workbench')).text(), /Android startup passed/u);
});
