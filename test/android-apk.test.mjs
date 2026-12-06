import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createAndroidApks } from '../src/android-apk.mjs';
import { androidStartupSpecialist, createAndroidStartupRunner } from '../src/android-startup.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createSteamInstallCheck } from '../src/steam-install.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const sdkTools = process.env.GAMEBRAIN_TEST_ANDROID_TOOLS;
const androidJar = process.env.GAMEBRAIN_TEST_ANDROID_JAR;
const digest = data => createHash('sha256').update(data).digest('hex');
const applicationId = 'com.gamebrain.apkproof';
const java = process.env.GAMEBRAIN_ANDROID_JAVA ?? 'java';
const aapt2 = sdkTools && join(sdkTools, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
const apksignerJar = sdkTools && join(sdkTools, 'lib', 'apksigner.jar');

test('publishes the exact reviewed signed Android APK as a main or secondary download', {
  skip: sdkTools && androidJar ? false : 'Set GAMEBRAIN_TEST_ANDROID_TOOLS and GAMEBRAIN_TEST_ANDROID_JAR for a native Android SDK rehearsal.',
  timeout: 105_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-android-apk-test-'));
  const state = join(root, 'state');
  const inbox = join(root, 'inbox');
  const storageDirectory = join(state, 'android-apks');
  const steamapps = join(root, 'steamapps');
  await Promise.all([mkdir(state), mkdir(inbox)]);
  const store = openStudio(join(state, 'studio.sqlite'));
  const androidApks = createAndroidApks({ sourceDirectory: inbox, storageDirectory, aapt2, apksignerJar, java });
  const androidStartup = createAndroidStartupRunner({ jobs: store.androidStartupJobs, apks: androidApks, studioState: state,
    adbPath: process.env.GAMEBRAIN_TEST_ANDROID_ADB, serial: process.env.GAMEBRAIN_TEST_ANDROID_EMULATOR });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, androidStartup });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const accessKey = 'studio-android-apk-fixture';
  const server = createStudioServer({ store, accessKey, androidApks, runner, steamInstall: createSteamInstallCheck({ steamapps }) }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });

  const javaFile = join(root, 'MainActivity.java');
  const classFolder = join(root, 'classes');
  await mkdir(classFolder);
  await writeFile(javaFile, `package ${applicationId};
    public final class MainActivity extends android.app.Activity {
      public void onCreate(android.os.Bundle state) {
        super.onCreate(state);
        android.widget.Button relay = new android.widget.Button(this);
        relay.setText("Restore the relay");
        relay.setOnClickListener(view -> relay.setText("Signal restored"));
        setContentView(relay);
      }
    }`);
  const command = (file, args, options) => run(file, args, { timeout: 20_000, windowsHide: true, ...options });
  const tool = name => java === 'java' ? name : join(java, '..', name + (process.platform === 'win32' ? '.exe' : ''));
  await command(tool('javac'), ['-source', '8', '-target', '8', '-classpath', androidJar, '-d', classFolder, javaFile]);
  const dex = join(root, 'dex');
  await mkdir(dex);
  await command(java, ['-cp', join(sdkTools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--min-api', '24',
    '--lib', androidJar, '--output', dex, join(classFolder, ...applicationId.split('.'), 'MainActivity.class')]);
  const key = join(root, 'fixture.p12');
  const password = 'gamebrain-test-signing-key';
  await command(tool('keytool'), ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass', password,
    '-alias', 'release', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '3650', '-dname', 'CN=GameBrain Release APK Fixture']);
  const certificate = await command(tool('keytool'), ['-exportcert', '-keystore', key, '-storepass', password, '-alias', 'release'], { encoding: 'buffer' });
  const fingerprint = digest(certificate.stdout);
  async function makeApk(name, { flags = '', split = '', sign = true } = {}) {
    const manifest = join(root, name + '.xml');
    await writeFile(manifest, `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${applicationId}"
      android:versionCode="17" android:versionName="1.0" ${split}>
      <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35" />
      <application android:label="Relay Proof" ${flags}>
        <activity android:name=".MainActivity" android:exported="true">
          <intent-filter><action android:name="android.intent.action.MAIN" /><category android:name="android.intent.category.LAUNCHER" /></intent-filter>
        </activity>
      </application>
    </manifest>`);
    const apk = join(inbox, name + '.apk');
    const unsigned = sign ? join(root, name + '-unsigned.apk') : apk;
    await command(aapt2, ['link', '--manifest', manifest, '-I', androidJar, '-o', unsigned]);
    await command(tool('jar'), ['--update', '--file', unsigned, '-C', dex, 'classes.dex']);
    if (sign) {
      await command(java, ['-jar', apksignerJar, 'sign', '--ks', key, '--ks-pass', 'pass:' + password,
        '--ks-key-alias', 'release', '--out', apk, unsigned]);
    }
    return apk;
  }
  const release = await makeApk('release', { flags: 'android:debuggable="false"' });
  await makeApk('unsigned', { sign: false });
  await makeApk('debug', { flags: 'android:debuggable="true"' });
  await makeApk('test-only', { flags: 'android:testOnly="true"' });
  await makeApk('split', { split: 'android:requiredSplitTypes="base__abi" android:isSplitRequired="true"' });
  const bytes = await readFile(release);
  const obbFiles = { 'relay-content.obb': 'Reviewed environment data.\n', 'relay-media.obb': 'Reviewed audio data.\n' };
  for (const [name, content] of Object.entries(obbFiles)) await writeFile(join(inbox, name), content);
  if (!server.listening) await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const project = store.createProject({ title: 'Relay Proof', media: 'game', creator: 'Studio', description: 'A native relay switch.' });
  const other = store.createProject({ title: 'Separate Project', media: 'game', creator: 'Studio', description: 'A separate release.' });
  const base = '/studio/projects/' + project;
  const revisions = base + '/revisions';
  let cookie = '';
  const request = (path, { fields, anonymous = false, range, method = fields ? 'POST' : 'GET' } = {}) =>
    fetch(origin + path, { redirect: 'manual', method, body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: anonymous ? '' : cookie, ...(range && { Range: range }) } });
  async function post(path, fields) {
    const response = await request(path, { fields });
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const login = await request('/studio/sign-in', { fields: { key: accessKey } });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const fields = { label: 'Android 17', notes: 'Signed release candidate.', destination: 'download', androidApkFile: 'release.apk',
    apkApplicationId: applicationId, apkSigningCertificate: fingerprint.match(/../gu).join(':').toUpperCase(),
    apkSteamObbFiles: Object.keys(obbFiles).join('\n') };
  for (const [change, status, message] of [
    [{ destination: 'store' }, 400, /Choose Download/u],
    [{ url: 'https://example.test/app' }, 400, /empty/u],
    [{ androidApkFile: '../release.apk' }, 400, /relative/u],
    [{ androidApkFile: 'unsigned.apk' }, 409, /signature/u],
    [{ androidApkFile: 'debug.apk' }, 409, /standalone release APK/u],
    [{ androidApkFile: 'test-only.apk' }, 409, /standalone release APK/u],
    [{ androidApkFile: 'split.apk' }, 409, /standalone release APK/u],
    [{ androidApkFile: '' }, 400, /Attach a signed release APK/u],
    [{ apkSteamObbFiles: 'relay-content.obb\nmissing.obb' }, 400, /readable OBB/u],
    [{ apkSteamObbFiles: 'relay-content.obb\nother/relay-content.obb' }, 400, /distinct filenames/u],
    [{ apkApplicationId: 'com.gamebrain.other' }, 409, /application ID/u],
    [{ apkSigningCertificate: '0'.repeat(64) }, 409, /matching signer/u]
  ]) {
    const response = await request(revisions, { fields: { ...fields, ...change } });
    assert.equal(response.status, status, await response.clone().text());
    assert.match(await response.text(), message);
  }
  assert.deepEqual(await readdir(storageDirectory), []);
  assert.equal(store.projectDetails(project).revisions.length, 0);

  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  let browser;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + base);
    await page.getByLabel('Revision label', { exact: true }).fill(fields.label);
    await page.getByLabel('Destination type').selectOption('download');
    await page.getByLabel('Revision notes').fill(fields.notes);
    await page.getByText('Attach a signed Android release APK', { exact: true }).click();
    await page.getByLabel('APK file', { exact: true }).fill(fields.androidApkFile);
    await page.getByLabel('Expected APK application ID').fill(fields.apkApplicationId);
    await page.getByLabel('APK signing certificate SHA-256').fill(fields.apkSigningCertificate);
    await page.getByLabel('Steam OBB files').fill(fields.apkSteamObbFiles);
    const [created] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === revisions && response.request().method() === 'POST'),
      page.getByRole('button', { name: 'Add to review queue' }).click()
    ]);
    if (created.status() !== 303) {
      const badging = await command(aapt2, ['dump', 'badging', release]);
      assert.fail(await created.text() + '\n' + badging.stdout);
    }
    await page.getByRole('link', { name: 'Download private Android APK' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.close();
  } else {
    await post(revisions, fields);
  }
  const [saved] = store.projectDetails(project).revisions;
  const evidence = saved.buildEvidence;
  const managed = join(storageDirectory, evidence.apk.id + '.apk');
  const revision = revisions + '/' + saved.id;
  const privateDownload = revision + '/android-apk';
  assert.equal(evidence.kind, 'android-apk');
  assert.deepEqual([evidence.applicationId, evidence.certificateSha256, evidence.versionCode, evidence.minSdk, evidence.targetSdk],
    [applicationId, fingerprint, '17', 24, 35]);
  assert.equal(evidence.apk.sha256, digest(bytes));
  assert.deepEqual(evidence.steamObbs, Object.entries(obbFiles).map(([name, content]) =>
    ({ name, size: Buffer.byteLength(content), sha256: digest(content) })));
  assert.equal((await request(privateDownload, { anonymous: true })).status, 401);
  assert.equal((await request(privateDownload.replace(project, other))).status, 404);
  assert.deepEqual(Buffer.from(await (await request(privateDownload)).arrayBuffer()), bytes);
  if (androidStartup) {
    store.missions.saveScope(project, { workspace: inbox, mode: 'mission', agentIds: [androidStartupSpecialist.id], actions: ['test'] });
    const path = await post(revision + '/android-startup', {});
    const mission = path.split('/').at(-1);
    await post(path + '/authorize', { mode: 'mission', reviewed: store.missions.details(project, mission).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    const [task] = store.missions.details(project, mission).tasks;
    assert.equal(task.run_state, 'completed', task.answer);
    const startup = JSON.parse(task.android_startup);
    assert.equal(startup.outcome, 'passed', startup.reason);
    assert.equal(startup.apkSha256, evidence.apk.sha256);
    assert.match(startup.launcher, /\/.*MainActivity$/u);
    t.diagnostic(`Started the reviewed APK on Android API ${startup.device.api} (${startup.device.abi}) and confirmed test uninstall.`);
  }
  assert.equal((await request(revisions, { fields })).status, 409);
  assert.deepEqual((await readdir(storageDirectory)).sort(), ['.apk', '-0.obb', '-1.obb'].map(suffix => evidence.apk.id + suffix).sort());
  assert.equal((await request(revision + '/publish', { fields: {} })).status, 409);
  const steam = base + '/marketing/steam';
  const kitFields = { appId: '2000', androidRevision: saved.id, androidDepot: '2001' };
  assert.equal((await request(steam, { fields: kitFields })).status, 409);
  await post(revision + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed the release APK.' });
  assert.match(await (await request(steam)).text(), /Accepted Android revision/u);
  assert.equal((await request(steam, { fields: kitFields, anonymous: true })).status, 401);
  assert.equal((await request(steam.replace(project, other), { fields: kitFields })).status, 409);
  const stored = await androidApks.steamFiles(evidence);
  await writeFile(stored[1].source, 'Unreviewed expansion files.');
  assert.equal((await request(steam, { fields: kitFields })).status, 409);
  await writeFile(stored[1].source, Object.values(obbFiles)[0]);
  const kit = await request(steam, { fields: kitFields });
  assert.equal(kit.status, 200, kit.ok ? undefined : await kit.text());
  const archivePath = join(root, 'steam-frame-preview.zip');
  const extracted = join(root, 'preview');
  await writeFile(archivePath, Buffer.from(await kit.arrayBuffer()));
  await mkdir(extracted);
  await command(tool('jar'), ['--extract', '--file', archivePath], { cwd: extracted });
  const kitManifest = JSON.parse(await readFile(join(extracted, 'steam-kit.json'), 'utf8'));
  const [depot] = kitManifest.depots;
  assert.deepEqual([kitManifest.preview, depot.platform, depot.executable, depot.android.applicationId, depot.android.certificateSha256],
    [true, 'android', 'game.apk', applicationId, fingerprint]);
  assert.match(await readFile(join(extracted, kitManifest.appScript), 'utf8'), /"Preview" "1"/u);
  assert.match(await readFile(join(extracted, depot.script), 'utf8'), /"ContentRoot" "\.\.\/content\/android"/u);
  const depotDirectory = join(extracted, depot.content);
  assert.deepEqual(await readFile(join(depotDirectory, depot.executable)), bytes);
  for (const [name, content] of Object.entries(obbFiles)) {
    assert.equal(await readFile(join(depotDirectory, 'obb', name), 'utf8'), content);
  }
  const install = join(steamapps, 'common', 'Relay Proof');
  await mkdir(join(steamapps, 'common'), { recursive: true });
  await rename(depotDirectory, install);
  await writeFile(join(steamapps, 'appmanifest_2000.acf'), '"AppState" { "appid" "2000" "buildid" "2007" "StateFlags" "4" ' +
    '"installdir" "Relay Proof" "InstalledDepots" { "2001" { "manifest" "20009" } } }');
  const installFields = { revisionId: saved.id, appId: '2000', depotId: '2001', buildId: '2007', branch: 'public', expectedManifest: '20009' };
  await post(steam + '/install', installFields);
  const [checkedInstall] = store.steamInstalls.list(project);
  assert.deepEqual([checkedInstall.platform, checkedInstall.files], ['android', 3]);
  await writeFile(join(install, 'obb', 'relay-content.obb'), 'Incorrect installed expansion.');
  assert.equal((await request(steam + '/install', { fields: installFields })).status, 409);
  const modified = Buffer.from(bytes);
  modified[0] ^= 1;
  await writeFile(managed, modified);
  assert.equal((await request(revision + '/publish', { fields: {} })).status, 409);
  await writeFile(managed, bytes);
  await post(revision + '/publish', {});
  const [first] = store.catalog({ platform: 'android' });
  assert.equal(first.revision, fields.label);
  const firstPath = '/releases/' + first.id;
  const firstExport = await (await request(firstPath + '/export', { anonymous: true })).json();
  assert.deepEqual(firstExport.destination, { type: 'download', platform: 'android', format: 'APK', minSdk: 24,
    abis: [], url: origin + firstPath + '/download' });
  const head = await request(firstPath + '/download', { method: 'HEAD', anonymous: true });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'application/vnd.android.package-archive');
  assert.equal(head.headers.get('content-length'), String(bytes.length));
  assert.equal(head.headers.get('cache-control'), 'no-store');

  const main = store.addRevision(project, { label: 'Game website', notes: 'Primary destination.', url: 'https://example.test/game', destination: 'external' });
  const mainPath = revisions + '/' + main;
  const childName = 'Android 17 alternate';
  await post(revisions, { ...fields, label: childName, apkSteamObbFiles: '' });
  const child = store.projectDetails(project).revisions.find(item => item.label === childName);
  await post(revisions + '/' + child.id + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed the same APK on the alternate release.' });
  await post(mainPath + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed the official website.' });
  await post(mainPath + '/publish', {
    packageSelection: 'yes', ['package-' + child.id]: 'yes', expectedReleaseId: first.id
  });
  const [latest] = store.catalog({ platform: 'android' });
  assert.ok(latest, 'Discover lists the main release under Android when it has an APK target.');
  assert.equal(latest.revision, 'Game website');
  const latestPath = '/releases/' + latest.id;
  const latestExport = await (await request(latestPath + '/export', { anonymous: true })).json();
  assert.equal(latestExport.downloads[0].format, 'APK');
  assert.equal(latestExport.downloads[0].revision, childName);
  const childPath = new URL(latestExport.downloads[0].releaseUrl).pathname;
  if (browser) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
    await page.goto(origin + latestPath);
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('link', { name: 'Download Android APK' }).click()
    ]);
    assert.match(download.suggestedFilename(), /^gamebrain-.*\.apk$/u);
    assert.deepEqual(await readFile(await download.path()), bytes);
    await page.close();
  }
  const partial = await request(childPath + '/download', { anonymous: true, range: 'bytes=0-11' });
  assert.equal(partial.status, 206);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(0, 12));
  await writeFile(managed, modified);
  assert.equal((await request(firstPath + '/download', { anonymous: true })).status, 409);
  await writeFile(managed, bytes);

  const archive = join(root, 'backup');
  const recovered = join(root, 'recovered');
  await backupStudio(state, archive);
  await restoreStudioBackup(archive, recovered);
  const restored = openStudio(join(recovered, 'studio.sqlite'));
  try {
    const onDisk = createAndroidApks({ storageDirectory: join(recovered, 'android-apks') });
    await onDisk.verify(restored.revisionBuildEvidence(project, child.id));
    assert.equal((await onDisk.steamFiles(restored.revisionBuildEvidence(project, saved.id))).length, 3);
    assert.deepEqual(await readFile(join(recovered, 'android-apks', evidence.apk.id + '.apk')), bytes);
  } finally {
    restored.close();
  }
  await post(base + '/withdraw', { releaseId: latest.id });
  assert.equal((await request(childPath + '/download', { anonymous: true })).status, 404);
  assert.equal((await request(firstPath + '/download', { anonymous: true })).status, 404);
});
