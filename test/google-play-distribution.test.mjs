import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createGooglePlayDistribution } from '../src/google-play-distribution.mjs';
import { StudioError } from '../src/studio-fields.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const clock = Date.UTC(2026, 11, 5, 12);
const packageName = 'com.gamebrain.relay';
const playUrl = 'https://play.google.com/store/apps/details?id=' + packageName;
const optInUrl = 'https://play.google.com/apps/testing/' + packageName;
const identity = 'gamebrain-verifier@example.iam.gserviceaccount.com';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const token = 'fixture-access-token-123456';
const versionCode = 42;
const bytes = Buffer.from('Reviewed Android bundle fixture');
const sha256 = createHash('sha256').update(bytes).digest('hex');

test('Google Play confirms the exact bundle for private testing and production publication', {
  timeout: 90_000
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-google-play-'));
  const filename = join(root, 'studio.sqlite');
  const keyFile = join(root, 'play-service-account.json');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  await writeFile(keyFile, JSON.stringify({ type: 'service_account', client_email: identity, private_key_id: 'aabb0011',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://ignored.example.test/token' }), { mode: 0o600 });

  const calls = [];
  let editOpen = false;
  let lifecycle = 'IN_REVIEW';
  let trackStatus = 'completed';
  let testingLifecycle = 'IN_REVIEW';
  let testingStatus = 'completed';
  let testingVersion = versionCode;
  let uploadHash = sha256.toUpperCase();
  let cleanupFails = false;
  let pause;
  const appPath = '/androidpublisher/v3/applications/' + packageName;
  const googlePlay = createGooglePlayDistribution({ keyFile, clock: () => clock, async request(url, options) {
    const { method, headers, body, redirect } = options;
    calls.push({ method, url });
    assert.equal(redirect, 'error');
    if (url === tokenUrl) {
      assert.equal(method, 'POST');
      assert.equal(headers.Authorization, undefined);
      assert.equal(body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
      const [header, claims, signature] = body.get('assertion').split('.');
      const decode = field => JSON.parse(Buffer.from(field, 'base64url').toString('utf8'));
      assert.deepEqual(decode(header), { alg: 'RS256', typ: 'JWT', kid: 'aabb0011' });
      const iat = clock / 1000;
      assert.deepEqual(decode(claims), { iss: identity, scope: 'https://www.googleapis.com/auth/androidpublisher',
        aud: tokenUrl, iat, exp: iat + 300 });
      assert.ok(verify('sha256', Buffer.from(header + '.' + claims), publicKey, Buffer.from(signature, 'base64url')));
      return Response.json({ access_token: token, token_type: 'Bearer' });
    }
    const endpoint = new URL(url);
    assert.equal(endpoint.origin, 'https://androidpublisher.googleapis.com');
    assert.equal(headers.Authorization, 'Bearer ' + token);
    assert.ok(endpoint.pathname.startsWith(appPath));
    switch (method + ' ' + endpoint.pathname.slice(appPath.length)) {
      case 'GET /tracks/production/releases':
        if (pause) {
          pause.started.resolve();
          await pause.finish.promise;
        }
        return Response.json({ releases: [{ track: 'production', releaseName: 'Fixture release',
          releaseLifecycleState: 'RELEASE_LIFECYCLE_STATE_' + lifecycle, activeArtifacts: [{ versionCode }] }] });
      case 'GET /tracks/qa/releases':
      case 'GET /tracks/wear%3Aclosed-relay/releases':
        return Response.json({ releases: [{ track: decodeURIComponent(endpoint.pathname.split('/').at(-2)),
          releaseLifecycleState: 'RELEASE_LIFECYCLE_STATE_' + testingLifecycle, activeArtifacts: [{ versionCode: testingVersion }] }] });
      case 'POST /edits':
        assert.equal(body, '{}');
        assert.equal(headers['Content-Type'], 'application/json');
        assert.equal(editOpen, false);
        editOpen = true;
        return Response.json({ id: '41761' });
      case 'GET /edits/41761/tracks/production':
        assert.equal(editOpen, true);
        return Response.json({ track: 'production', releases: [{ status: trackStatus, versionCodes: [String(versionCode)] }] });
      case 'GET /edits/41761/tracks/qa':
      case 'GET /edits/41761/tracks/wear%3Aclosed-relay':
        assert.equal(editOpen, true);
        return Response.json({ track: decodeURIComponent(endpoint.pathname.split('/').at(-1)),
          releases: [{ status: testingStatus, versionCodes: [String(testingVersion)] }] });
      case 'GET /edits/41761/bundles':
        assert.equal(editOpen, true);
        return Response.json({ bundles: [{ versionCode, sha256: uploadHash }, { versionCode: 41, sha256: 'b'.repeat(64) }] });
      case 'DELETE /edits/41761':
        assert.equal(editOpen, true);
        editOpen = false;
        if (cleanupFails) return new Response(null, { status: 503 });
        return new Response(null, { status: 204 });
      default:
        assert.fail('Unexpected Google Play call ' + method + ' ' + endpoint.pathname);
    }
  } });
  let changed = false;
  const androidBundles = {
    canImport: true,
    attach(fields, save) {
      if (fields.androidBundleReceiptFile) assert.equal(fields.androidApplicationId, '');
      else assert.equal(fields.androidApplicationId, packageName);
      return save({ kind: 'android-bundle', platform: 'android', applicationId: packageName, versionCode, minSdk: 24,
        targetSdk: 36, checkedAt: new Date(clock).toISOString(), bundletoolVersion: 'fixture', certificateSha256: 'c'.repeat(64),
        bundle: { id: '9ac8a688-90d1-42a4-9f42-e8a03adebac2', size: bytes.length, sha256 } });
    },
    async verify() {
      if (changed) throw new StudioError('The fixture bundle bytes changed.', 409);
    },
    serve(_request, response) { response.end(bytes); }
  };
  const store = openStudio(filename);
  const key = 'local-google-play-test-key';
  const server = createStudioServer({ store, accessKey: key, androidBundles, googlePlay });
  let browser;
  t.after(async () => {
    await browser?.close();
    pause?.finish.resolve();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const send = (path, fields, auth = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, ...(auth && cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields = {}) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Relay on Android', media: 'game', creator: 'GameBrain', description: 'Restore the signal.' });
  const base = '/studio/projects/' + project;
  const fields = { label: 'Android release', destination: 'store', notes: 'Verified upload candidate', verifyGooglePlay: 'yes',
    androidBundleFile: 'relay.aab', androidApplicationId: packageName, androidUploadCertificate: 'c'.repeat(64) };
  assert.equal((await send(base + '/revisions', fields, false)).status, 401);
  assert.equal((await send(base + '/revisions', { ...fields, androidBundleFile: '' })).status, 400);
  for (const url of [playUrl + '&id=com.other.relay', playUrl.replace('play.google.com', 'other.example.test'),
    'https://play.google.com/apps/testing/' + packageName]) {
    assert.equal((await send(base + '/revisions', { ...fields, url })).status, 400);
  }
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + base);
    await page.getByLabel('Revision label').fill(fields.label);
    await page.getByLabel('Destination type').selectOption('store');
    await page.getByLabel('Revision notes').fill(fields.notes);
    await page.getByText('Attach a signed Android App Bundle', { exact: true }).click();
    await page.getByLabel('AAB file').fill(fields.androidBundleFile);
    await page.getByLabel('Expected Android package name').fill(packageName);
    await page.getByLabel('Upload certificate SHA-256').fill(fields.androidUploadCertificate);
    await page.getByLabel('Verify the production release before publishing on Discover').check();
    await page.getByRole('button', { name: 'Add to review queue', exact: true }).click();
    await page.getByRole('heading', { name: fields.label, exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  } else {
    await post(base + '/revisions', fields);
  }
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(revision.buildEvidence.googlePlay, true);
  const route = base + '/revisions/' + revision.id;
  const publish = route + '/publish';
  assert.equal((await send(route + '/android-bundle', undefined, false)).status, 401);
  await post(route + '/destination', { destination: 'store', url: playUrl + '&hl=en' });
  assert.equal((await send(publish, {})).status, 409);
  assert.equal(calls.length, 0);
  await post(route + '/review', { reviewer: 'QA', decision: 'accepted', evidence: 'Checked the exact bundle.' });
  assert.throws(() => store.publish(project, revision.id), /Confirm the reviewed bundle/u);
  changed = true;
  assert.equal((await send(publish, {})).status, 409);
  assert.equal(calls.length, 0);
  changed = false;
  assert.equal((await send(publish, {})).status, 409);
  assert.equal(calls.length, 2);

  const testPath = route + '/google-play-test';
  const testing = { track: 'qa', optInUrl: optInUrl + '?utm_source=console' };
  assert.equal((await send(testPath, testing, false)).status, 401);
  const other = store.createProject({ title: 'Other game', media: 'game', creator: 'GameBrain', description: 'Different project.' });
  assert.equal((await send(testPath.replace(project, other), testing)).status, 404);
  for (const invalid of [{ track: 'production' }, { track: 'wear:production' }, { track: '../production' },
    { optInUrl: optInUrl + '.wrong' }, { optInUrl: optInUrl.replace('play.google.com', 'other.example.test') }]) {
    assert.equal((await send(testPath, { ...testing, ...invalid })).status, 400);
  }
  assert.equal(calls.length, 2);
  changed = true;
  assert.equal((await send(testPath, testing)).status, 409);
  assert.equal(calls.length, 2);
  changed = false;
  assert.equal((await send(testPath, testing)).status, 409);
  testingLifecycle = 'PUBLISHED';
  testingVersion = versionCode - 1;
  assert.equal((await send(testPath, testing)).status, 409);
  testingVersion = versionCode;
  testingStatus = 'halted';
  assert.equal((await send(testPath, testing)).status, 409);
  assert.equal(editOpen, false);
  testingStatus = 'completed';
  uploadHash = 'b'.repeat(64);
  assert.match(await (await send(testPath, testing)).text(), /SHA-256 differs/u);
  assert.equal(editOpen, false);
  assert.deepEqual(store.projectDetails(project).revisions[0].googlePlayTests, []);
  uploadHash = sha256.toUpperCase();
  if (browser) {
    const [page] = browser.contexts()[0].pages();
    await page.getByText('Google Play testing', { exact: true }).click();
    await page.getByLabel('Testing track identifier').fill(testing.track);
    await page.getByLabel('Tester opt-in link').fill(testing.optInUrl);
    const [submitted] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === testPath && response.request().method() === 'POST'),
      page.getByRole('button', { name: 'Verify Google Play testing' }).click()
    ]);
    assert.equal(submitted.status(), 303);
    await page.getByText('Google Play testing', { exact: true }).click();
    assert.equal(await page.getByRole('link', { name: 'Open tester opt-in link ↗' }).getAttribute('href'), optInUrl);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  } else await post(testPath, testing);
  await post(testPath, { track: 'qa' });
  await post(testPath, { track: 'wear:closed-relay' });
  assert.deepEqual(store.projectDetails(project).revisions[0].googlePlayTests.map(row =>
    [row.track, row.opt_in_url, row.upload_sha256]), [['qa', optInUrl, sha256], ['wear:closed-relay', null, sha256]]);
  assert.deepEqual(store.catalog(), []);
  assert.equal((await send(publish, {})).status, 409);

  const withReceipt = { ...fields, label: 'Built with receipt', androidBundleFile: '',
    androidBundleReceiptFile: 'relay/godot-android-bundle.json', androidApplicationId: '', url: playUrl + '&hl=en' };
  await post(base + '/revisions', withReceipt);
  const receiptRevision = store.projectDetails(project).revisions.find(item => item.label === withReceipt.label);
  assert.equal(receiptRevision.url, playUrl);
  assert.equal(receiptRevision.buildEvidence.googlePlay, true);
  assert.deepEqual(receiptRevision.googlePlayTests, []);
  assert.equal((await send(base + '/revisions', { ...withReceipt, label: 'Wrong package', url: playUrl.replace(packageName, 'com.other.relay') })).status, 400);
  assert.equal((await send(base + '/revisions', { ...withReceipt, label: 'Test URL', verifyGooglePlay: '', url: optInUrl })).status, 400);

  lifecycle = 'PUBLISHED';
  trackStatus = 'inProgress';
  const staged = await send(publish, {});
  assert.equal(staged.status, 409);
  assert.match(await staged.text(), /completed its production rollout/u);
  assert.equal(editOpen, false);
  trackStatus = 'completed';
  uploadHash = 'b'.repeat(64);
  const mismatch = await send(publish, {});
  assert.equal(mismatch.status, 409);
  assert.match(await mismatch.text(), /SHA-256 differs/u);
  assert.equal(editOpen, false);
  assert.deepEqual(store.catalog(), []);

  uploadHash = sha256.toUpperCase();
  cleanupFails = true;
  assert.equal((await send(publish, {})).status, 502);
  assert.deepEqual(store.catalog(), []);
  cleanupFails = false;
  pause = { started: Promise.withResolvers(), finish: Promise.withResolvers() };
  const publishing = send(publish, {});
  await Promise.race([pause.started.promise, publishing.then(response => assert.fail('Unexpected status ' + response.status))]);
  assert.equal((await send(publish, {})).status, 429);
  assert.equal((await send(testPath, testing)).status, 429);
  pause.finish.resolve();
  assert.equal((await publishing).status, 303);
  assert.equal(editOpen, false);
  const [release] = store.catalog();
  const exported = await (await send('/releases/' + release.id + '/export', undefined, false)).json();
  assert.deepEqual(exported.destination, { type: 'store', url: playUrl,
    platform: 'android', channel: 'production', checkedAt: new Date(clock).toISOString() });
  assert.match(await (await send('/releases/' + release.id, undefined, false)).text(), /View on Google Play/u);
  assert.doesNotMatch(JSON.stringify(exported), /android-bundle|fixture-access-token|sha256|apps\/testing|closed-relay/u);
  assert.match(await (await send(base)).text(), /Google Play production confirmed at publication/u);
  const reopened = openStudio(filename);
  try {
    assert.equal(reopened.catalog()[0].play_checked_at, new Date(clock).toISOString());
    assert.equal(reopened.projectDetails(project).revisions.find(item => item.id === revision.id).googlePlayTests[0].opt_in_url, optInUrl);
  } finally { reopened.close(); }

  const steamUrl = 'https://store.steampowered.com/app/123456/Relay/';
  const steam = store.addRevision(project, { label: 'Steam page', destination: 'store', url: steamUrl, notes: 'Reviewed store URL.' });
  store.review(project, steam, { reviewer: 'QA', decision: 'accepted', evidence: 'Checked the store page.' });
  const steamPublish = base + '/revisions/' + steam + '/publish';
  const selection = { packageSelection: 'yes', expectedReleaseId: release.id, ['package-' + revision.id]: 'yes' };
  assert.throws(() => store.publish(project, steam, { targetRevisionIds: [revision.id] }), /Confirm the reviewed bundle/u);
  uploadHash = 'b'.repeat(64);
  const groupedMismatch = await send(steamPublish, selection);
  assert.equal(groupedMismatch.status, 409);
  assert.match(await groupedMismatch.text(), /SHA-256 differs/u);
  assert.equal(store.catalog()[0].id, release.id);
  assert.equal(editOpen, false);
  uploadHash = sha256.toUpperCase();
  await post(steamPublish, selection);
  const [grouped] = store.catalog();
  assert.equal(grouped.revision_id, steam);
  assert.equal(store.catalog({ platform: 'android' })[0].id, grouped.id);
  const groupedExport = await (await send('/releases/' + grouped.id + '/export', undefined, false)).json();
  assert.equal(groupedExport.destination.url, steamUrl);
  const [androidTarget] = groupedExport.storefronts;
  assert.deepEqual(androidTarget, { platform: 'android', channel: 'production', revision: fields.label, url: playUrl,
    checkedAt: new Date(clock).toISOString(), releaseUrl: androidTarget.releaseUrl });
  assert.equal(store.release(new URL(androidTarget.releaseUrl).pathname.split('/').at(-1)).revision_id, revision.id);
  const child = await (await send(new URL(androidTarget.releaseUrl).pathname + '/export', undefined, false)).json();
  assert.deepEqual(child.destination, exported.destination);
  const newer = store.addRevision(project, { label: 'New Steam release', destination: 'store', url: steamUrl, notes: 'Desktop-only build.' });
  store.review(project, newer, { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed the newer storefront.' });
  const currentId = store.publish(project, newer);
  const history = base + '/release-history';
  const restore = { releaseId: grouped.id, expectedReleaseId: currentId, expectedRestoreId: '', reason: 'Restore the Steam and Play listing.' };
  uploadHash = 'b'.repeat(64);
  const failedRestore = await send(history, restore);
  assert.equal(failedRestore.status, 409);
  assert.match(await failedRestore.text(), /SHA-256 differs/u);
  assert.equal(store.catalog()[0].id, currentId);
  assert.equal(editOpen, false);
  uploadHash = sha256.toUpperCase();
  await post(history, restore);
  assert.equal(store.catalog()[0].id, grouped.id);
  assert.deepEqual(await (await send('/releases/' + grouped.id + '/export', undefined, false)).json(), groupedExport);
  assert.equal(editOpen, false);
});
