import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createAndroidApks, hasAndroidLauncherAlias } from '../src/android-apk.mjs';
import { androidStartupSpecialist, createAndroidStartupRunner } from '../src/android-startup.mjs';
import { androidReleaseReceiptName } from '../src/godot-android-release.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const toolSuffix = process.platform === 'win32' ? '.exe' : '';
const applicationId = 'dev.gamebrain.weathersignal';
const digest = buffer => createHash('sha256').update(buffer).digest('hex');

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
  const cli = fileURLToPath(new URL('../src/godot-android-release.mjs', import.meta.url));
  const fixture = fileURLToPath(new URL('../fixtures/godot/weather-signal', import.meta.url));
  const java = process.env.GAMEBRAIN_ANDROID_JAVA ?? 'java';
  const keytool = java === 'java' ? 'keytool' : join(dirname(java), 'keytool' + toolSuffix);
  const keystore = join(root, 'fixture.p12');
  const passwordFile = join(root, 'fixture-password');
  const alias = 'release';
  let store, server, runner;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await runner?.stop();
    store?.close();
    await rm(root, { recursive: true, force: true });
  });
  await cp(fixture, project, { recursive: true, filter: path => !['.godot', '.gamebrain'].includes(path.split(/[\\/]/u).at(-1)) });
  const originalPresets = await readFile(join(project, 'export_presets.cfg'));
  await writeFile(passwordFile, 'gamebrain-ephemeral-fixture-key\n', { mode: 0o600 });
  const keyArgs = ['-keystore', keystore, '-storepass:file', passwordFile, '-alias', alias];
  await execute(keytool, ['-genkeypair', ...keyArgs, '-storetype', 'PKCS12', '-keyalg', 'RSA', '-keysize', '2048',
    '-validity', '3650', '-dname', 'CN=GameBrain temporary Godot fixture'], { windowsHide: true, timeout: 15_000 });
  const cert = await execute(keytool, ['-exportcert', ...keyArgs], { encoding: 'buffer', windowsHide: true, timeout: 15_000 });
  const fingerprint = digest(cert.stdout);
  const options = { timeout: 100_000, windowsHide: true, env: { ...process.env,
    GAMEBRAIN_ANDROID_RELEASE_KEYSTORE: keystore, GAMEBRAIN_ANDROID_RELEASE_ALIAS: alias,
    GAMEBRAIN_ANDROID_RELEASE_PASSWORD_FILE: passwordFile } };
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
