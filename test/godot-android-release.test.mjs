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
import { androidReleaseReceiptName } from '../src/godot-android-release.mjs';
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
  timeout: 170_000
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
  let store, server;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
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
  assert.deepEqual(receipt, JSON.parse(await readFile(join(apkFolder, androidReleaseReceiptName), 'utf8')));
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

  store = openStudio(join(root, 'studio.sqlite'));
  const androidApks = createAndroidApks({ sourceDirectory: apkFolder, storageDirectory: join(root, 'managed-apks'),
    aapt2: process.env.GAMEBRAIN_ANDROID_AAPT2, apksignerJar: process.env.GAMEBRAIN_ANDROID_APKSIGNER_JAR, java });
  const key = 'godot-release-apk-studio-fixture';
  server = createStudioServer({ store, accessKey: key, androidApks }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const request = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, Cookie: cookie }, body: fields && new URLSearchParams(fields) });
  cookie = (await request('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const id = store.createProject({ title: 'Weather Signal', media: 'game', creator: 'Fixture studio', description: 'Restore the signal.' });
  const base = `/studio/projects/${id}/revisions`;
  const attachment = await request(base, { label: 'Android release', notes: 'Signed Godot package.', destination: 'download',
    androidApkFile: receipt.apk.file, apkApplicationId: applicationId, apkSigningCertificate: fingerprint });
  assert.equal(attachment.status, 303, await attachment.text());
  const revision = store.projectDetails(id).revisions[0].id;
  const revisionPath = `${base}/${revision}`;
  assert.equal((await request(revisionPath + '/publish', {})).status, 409);
  assert.equal((await request(revisionPath + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Reviewed the signed export.' })).status, 303);
  assert.equal((await request(revisionPath + '/publish', {})).status, 303);
  const published = store.catalog()[0].id;
  cookie = '';
  const downloaded = await request(`/releases/${published}/download`);
  assert.equal(downloaded.status, 200);
  assert.equal(digest(Buffer.from(await downloaded.arrayBuffer())), receipt.apk.sha256);
});
