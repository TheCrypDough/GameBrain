import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createAndroidBundles } from '../src/android-bundle.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const execute = promisify(execFile);
const fixture = fileURLToPath(new URL('./fixtures/MakeAndroidBundleModule.java', import.meta.url));
const bundletool = process.env.GAMEBRAIN_TEST_BUNDLETOOL_JAR;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const applicationId = 'com.gamebrain.bundleproof';
const storeUrl = 'https://play.google.com/store/apps/details?id=' + applicationId;
const password = 'gamebrain-test-upload-key';
const run = (file, args, options = {}) => execute(file, args, { timeout: 25_000, windowsHide: true, ...options });
const bundleCommand = (...args) => run('java', ['-jar', bundletool, ...args]);

test('signed Android App Bundles are verified, retained and downloaded privately', {
  skip: bundletool ? false : 'Set GAMEBRAIN_TEST_BUNDLETOOL_JAR to the official bundletool JAR.',
  timeout: 95_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-bundle-test-'));
  const sourceDirectory = join(root, 'inbox');
  const storageDirectory = join(root, 'reviewed');
  const database = join(root, 'studio.sqlite');
  const key = join(root, 'fixture.p12');
  const store = openStudio(database);
  const androidBundles = createAndroidBundles({ sourceDirectory, storageDirectory, bundletool });
  const accessKey = 'studio-android-bundle-fixture';
  const server = createStudioServer({ store, accessKey, androidBundles });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(sourceDirectory);
  await run('keytool', ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass', password,
    '-alias', 'upload', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '30', '-dname', 'CN=GameBrain Upload Fixture']);
  const certificate = await run('keytool', ['-exportcert', '-keystore', key, '-storepass', password, '-alias', 'upload'], { encoding: 'buffer' });
  const certificateSha256 = digest(certificate.stdout);
  async function makeBundle(name, debuggable) {
    const module = join(root, name + '-module');
    const archive = join(root, name + '-module.zip');
    const bundle = join(sourceDirectory, name + '.aab');
    await run('java', ['-cp', bundletool, fixture, module, String(debuggable)]);
    await run('jar', ['--create', '--no-manifest', '--file', archive, '-C', module, '.']);
    await bundleCommand('build-bundle', '--modules=' + archive, '--output=' + bundle);
    return bundle;
  }
  async function sign(bundle) {
    await run('jarsigner', ['-keystore', key, '-storepass', password, bundle, 'upload']);
  }
  const releaseBundle = await makeBundle('release', false);
  await copyFile(releaseBundle, join(sourceDirectory, 'unsigned.aab'));
  await sign(releaseBundle);
  const original = await readFile(releaseBundle);
  const unsignedAddition = join(sourceDirectory, 'unsigned-payload.aab');
  await copyFile(releaseBundle, unsignedAddition);
  const extra = join(root, 'extra');
  await mkdir(join(extra, 'assets'), { recursive: true });
  await writeFile(join(extra, 'assets', 'unsigned.txt'), 'File added after signing.');
  await run('jar', ['--update', '--file', unsignedAddition, '-C', extra, 'assets/unsigned.txt']);
  const debugBundle = await makeBundle('debug', true);
  await sign(debugBundle);

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  function send(path, { fields, anonymous = false, method = fields ? 'POST' : 'GET', range } = {}) {
    return fetch(origin + path, { method, redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: anonymous ? '' : cookie, ...(range && { Range: range }) } });
  }
  async function post(path, fields) {
    const response = await send(path, { fields });
    assert.equal(response.status, 303, await response.text());
  }
  const login = await send('/studio/sign-in', { fields: { key: accessKey } });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Bundle proof', media: 'game', creator: 'Studio', description: 'Original Android package.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const base = '/studio/projects/' + project;
  const revisions = base + '/revisions';
  assert.match(await (await send(base)).text(), /Attach a signed Android App Bundle/u);
  const fields = { label: 'Version 17', destination: 'store', notes: 'Signed upload candidate.', androidBundleFile: 'release.aab',
    androidApplicationId: applicationId, androidUploadCertificate: certificateSha256.match(/../gu).join(':').toUpperCase() };
  for (const [change, status, message] of [
    [{ destination: 'download' }, 400, /Choose View storefront/u],
    [{ androidBundleFile: '../release.aab' }, 400, /relative/u],
    [{ androidBundleFile: 'unsigned.aab' }, 409, /verified signer/u],
    [{ androidBundleFile: 'unsigned-payload.aab' }, 409, /verified signer/u],
    [{ androidBundleFile: 'debug.aab' }, 409, /debuggable or test-only/u],
    [{ androidApplicationId: 'com.gamebrain.other' }, 409, /expected application/u],
    [{ androidUploadCertificate: 'a'.repeat(64) }, 409, /expected upload certificate/u]
  ]) {
    const response = await send(revisions, { fields: { ...fields, ...change } });
    assert.equal(response.status, status);
    assert.match(await response.text(), message);
  }
  assert.equal(store.projectDetails(project).revisions.length, 0);
  assert.deepEqual(await readdir(storageDirectory), []);
  await post(revisions, fields);
  const [saved] = store.projectDetails(project).revisions;
  const evidence = saved.buildEvidence;
  assert.equal(evidence.kind, 'android-bundle');
  assert.deepEqual([evidence.applicationId, evidence.versionCode, evidence.minSdk, evidence.targetSdk],
    [applicationId, 17, 24, 36]);
  assert.equal(evidence.certificateSha256, certificateSha256);
  assert.equal(evidence.bundle.sha256, digest(original));
  assert.match(await (await send(base)).text(), /Verified Android App Bundle[\s\S]*24 minimum \/ 36 target/u);
  assert.equal((await send(revisions, { fields })).status, 409);
  assert.deepEqual(await readdir(storageDirectory), [evidence.bundle.id + '.aab']);
  const revisionPath = revisions + '/' + saved.id;
  const downloadPath = revisionPath + '/android-bundle';
  assert.equal((await send(downloadPath, { anonymous: true })).status, 401);
  assert.equal((await send(downloadPath.replace(project, other))).status, 404);
  assert.equal((await send(downloadPath, { method: 'HEAD' })).headers.get('content-length'), String(original.length));
  const partial = await send(downloadPath, { range: 'bytes=0-15' });
  assert.equal(partial.status, 206);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), original.subarray(0, 16));
  await writeFile(releaseBundle, 'New contents in the input folder.');
  const downloaded = await send(downloadPath);
  assert.equal(downloaded.headers.get('content-disposition'), 'attachment; filename="gamebrain-upload.aab"');
  const reviewedBytes = Buffer.from(await downloaded.arrayBuffer());
  assert.deepEqual(reviewedBytes, original);
  const downloadedBundle = join(root, 'downloaded.aab');
  const apkSet = join(root, 'downloaded.apks');
  await writeFile(downloadedBundle, reviewedBytes);
  await bundleCommand('build-apks', '--bundle=' + downloadedBundle, '--output=' + apkSet, '--mode=universal',
    '--ks=' + key, '--ks-key-alias=upload', '--ks-pass=pass:' + password);
  assert.match((await run('jar', ['--list', '--file', apkSet])).stdout, /(?:^|\n)universal\.apk\r?(?:$|\n)/u);
  await post(revisionPath + '/review', { decision: 'accepted', reviewer: 'Studio', evidence: 'Verified upload bytes.' });
  assert.equal((await send(revisionPath + '/publish', { fields: {} })).status, 409);
  assert.equal((await send(revisionPath + '/destination', { fields: { destination: 'browser', url: storeUrl } })).status, 400);
  await post(revisionPath + '/destination', { destination: 'store', url: storeUrl });

  const stored = join(storageDirectory, evidence.bundle.id + '.aab');
  await writeFile(stored, Buffer.alloc(original.length));
  assert.equal((await send(downloadPath)).status, 409);
  assert.equal((await send(revisionPath + '/publish', { fields: {} })).status, 409);
  await writeFile(stored, original);
  await post(revisionPath + '/publish', {});
  const release = '/releases/' + store.catalog()[0].id;
  const publicExport = await (await send(release + '/export', { anonymous: true })).json();
  assert.equal(publicExport.destination.url, storeUrl);
  assert.doesNotMatch(JSON.stringify(publicExport), /android-bundle|certificateSha256|gamebrain-upload/u);
  assert.equal((await send(release + '/android-bundle', { anonymous: true })).status, 404);
});
