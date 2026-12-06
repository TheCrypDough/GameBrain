import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAppleDistribution } from '../src/apple-distribution.mjs';
import { councilPacket } from '../src/review-council.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const issuerId = '10000000-0000-4000-8000-000000000001';
const keyId = 'FIXTURE000';
const appId = '6741230123';
const buildId = '20000000-0000-4000-8000-000000000002';
const uploadId = '30000000-0000-4000-8000-000000000003';
const assetId = '40000000-0000-4000-8000-000000000004';
const uploadedBytes = Buffer.from('Synthetic IPA bytes for the App Store Connect contract fixture.');
const ipaSha = createHash('sha256').update(uploadedBytes).digest('hex');
const bundleId = 'games.gamebrain.weather-signal';
const testFlightUrl = 'https://testflight.apple.com/join/Ab3Dxy90';
const appStoreUrl = 'https://apps.apple.com/us/app/weather-signal/id' + appId;
const profile = { iosBundleId: bundleId, iosVersion: '1.2.0', iosBuildNumber: '42' };
const chromiumPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
const state = { version: '1.2.0', platform: 'IOS', buildNumber: '42', processingState: 'VALID', betaState: 'IN_BETA_TESTING',
  storeState: 'READY_FOR_DISTRIBUTION', attachedGroup: true, publicLinkEnabled: true, downloadable: true,
  assetId, uploadId, uploadBuildId: buildId, uploadState: 'COMPLETE', deliveryState: 'COMPLETE', assetType: 'ASSET',
  uti: 'com.apple.ipa', uploadSize: uploadedBytes.length, hashAlgorithm: 'SHA_256', uploadHash: ipaSha };
const resource = (type, id, attributes) => ({ type, id, attributes });
const relationship = (type, id) => ({ data: { type, id } });

test('privately records one iOS upload and verifies its authorized Apple destination before GameBrain publishes', { timeout: 60_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-apple-store-'));
  const database = join(root, 'studio.sqlite');
  const store = openStudio(database);
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const keyFile = join(root, 'AuthKey_fixture.p8');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  await writeFile(keyFile, pem, { mode: 0o600 });
  const ipaDirectory = join(root, 'exports');
  const ipaFile = 'Weather Signal.ipa';
  await mkdir(ipaDirectory);
  await writeFile(join(ipaDirectory, ipaFile), uploadedBytes);
  const accessKey = 'gamebrain-apple-distribution-test-access';
  const requests = [];
  const date = Date.parse('2026-12-05T14:00:00Z');
  const fixture = { ...state };
  const appleDistribution = createAppleDistribution({ issuerId, keyId, keyFile, ipaDirectory, clock: () => date,
    async request(address, options) {
      const url = new URL(address);
      requests.push(url);
      assert.equal(url.origin, 'https://api.appstoreconnect.apple.com');
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'error');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.body, undefined);
      const [, token] = /^Bearer (.+)$/u.exec(options.headers.Authorization);
      const [header, payload, signature] = token.split('.');
      const decode = value => JSON.parse(Buffer.from(value, 'base64url'));
      const iat = date / 1000;
      assert.deepEqual(decode(header), { alg: 'ES256', kid: keyId, typ: 'JWT' });
      assert.deepEqual(decode(payload), { iss: issuerId, iat, exp: iat + 300, aud: 'appstoreconnect-v1' });
      assert.equal(verify('sha256', Buffer.from(header + '.' + payload), { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url')), true);
      if (fixture.unauthorized) return new Response('Provider token: ' + token, { status: 403 });
      const app = resource('apps', appId, { bundleId });
      if (url.pathname === '/v1/apps') {
        assert.equal(url.searchParams.get('filter[bundleId]'), bundleId);
        return Response.json({ data: [app] });
      }
      if (url.pathname === '/v1/buildUploads/' + fixture.uploadId) {
        assert.equal(url.searchParams.get('include'), 'assetFile');
        assert.match(url.searchParams.get('fields[buildUploadFiles]'), /sourceFileChecksums/u);
        const asset = resource('buildUploadFiles', fixture.assetId, { assetType: fixture.assetType, uti: fixture.uti,
          fileSize: fixture.uploadSize, assetDeliveryState: { state: fixture.deliveryState },
          sourceFileChecksums: { file: { algorithm: fixture.hashAlgorithm, hash: fixture.uploadHash } } });
        return Response.json({ data: { ...resource('buildUploads', fixture.uploadId, { platform: fixture.platform,
          cfBundleShortVersionString: fixture.version, cfBundleVersion: fixture.buildNumber, state: { state: fixture.uploadState } }),
          relationships: { build: relationship('builds', fixture.uploadBuildId), assetFile: relationship(asset.type, asset.id) } }, included: [asset] });
      }
      assert.equal(url.pathname, '/v1/builds');
      assert.equal(url.searchParams.get('filter[app]'), appId);
      assert.equal(url.searchParams.get('filter[version]'), profile.iosBuildNumber);
      assert.equal(url.searchParams.get('filter[preReleaseVersion.version]'), profile.iosVersion);
      assert.equal(url.searchParams.get('filter[preReleaseVersion.platform]'), 'IOS');
      const version = resource('preReleaseVersions', 'version-1', { version: fixture.version, platform: fixture.platform });
      const build = { ...resource('builds', fixture.replacementId ?? buildId, { version: fixture.buildNumber,
        processingState: fixture.processingState, expired: Boolean(fixture.expired), expirationDate: '2027-03-01T15:00:00Z' }),
        relationships: { app: relationship('apps', app.id), preReleaseVersion: relationship('preReleaseVersions', version.id) } };
      const included = [app, version];
      const include = url.searchParams.get('include');
      if (include.includes('buildUpload') && !fixture.missingUpload) {
        const upload = resource('buildUploads', fixture.uploadId, { state: { state: fixture.uploadState } });
        build.relationships.buildUpload = relationship(upload.type, upload.id);
        included.push(upload);
      }
      if (include.includes('betaGroups')) {
        const detail = resource('buildBetaDetails', 'beta-detail', { externalBuildState: fixture.betaState });
        const group = resource('betaGroups', 'group-1', { isInternalGroup: Boolean(fixture.internalGroup),
          publicLinkEnabled: fixture.publicLinkEnabled, publicLink: testFlightUrl });
        build.relationships.buildBetaDetail = relationship(detail.type, detail.id);
        build.relationships.betaGroups = { data: fixture.attachedGroup ? [{ type: group.type, id: group.id }] : [] };
        included.push(detail, group);
      }
      if (include.includes('appStoreVersion')) {
        const release = resource('appStoreVersions', 'store-version-1', { platform: fixture.platform, versionString: fixture.version,
          appVersionState: fixture.storeState, downloadable: fixture.downloadable });
        build.relationships.appStoreVersion = relationship(release.type, release.id);
        included.push(release);
      }
      return Response.json({ data: [build], included,
        ...(fixture.ambiguous && { links: { next: 'https://private.example.test/continuation' } }) });
    }
  });
  const runner = { async listAgents() { return []; } };
  const server = createStudioServer({ store, runner, accessKey, appleDistribution });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, anonymous = false) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', redirect: 'manual', headers: { Origin: origin, Cookie: anonymous ? '' : cookie },
    body: fields && new URLSearchParams(fields)
  });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Weather Signal iOS', media: 'game', creator: 'Studio', description: 'An original mobile puzzle.' });
  const base = '/studio/projects/' + project;
  const revisions = base + '/revisions';
  const fields = { ...profile, destination: 'store', label: 'iOS beta', notes: 'Check the build on a phone.', iosChannel: 'testflight' };
  assert.equal((await send(revisions, fields, true)).status, 401);
  assert.equal((await send(revisions, { ...fields, destination: 'watch' })).status, 400);
  assert.equal((await send(revisions, { ...fields, androidBundleFile: 'game.aab' })).status, 400);
  assert.equal((await send(revisions, { ...fields, iosBuildNumber: '42,43' })).status, 400);
  assert.equal(requests.length, 0);
  fixture.unauthorized = true;
  const authDenied = await send(revisions, fields);
  assert.equal(authDenied.status, 409);
  assert.doesNotMatch(await authDenied.text(), /Provider token|Bearer/u);
  fixture.unauthorized = false;
  fixture.platform = 'MAC_OS';
  assert.equal((await send(revisions, fields)).status, 409);
  fixture.platform = 'IOS';
  fixture.processingState = 'PROCESSING';
  assert.equal((await send(revisions, fields)).status, 409);
  fixture.processingState = 'VALID';
  fixture.ambiguous = true;
  assert.equal((await send(revisions, fields)).status, 409);
  fixture.ambiguous = false;
  const signed = { ...fields, iosIPAFile: ipaFile };
  const beforeBadPath = requests.length;
  assert.equal((await send(revisions, { ...signed, iosIPAFile: '../' + ipaFile })).status, 400);
  assert.equal(requests.length, beforeBadPath);
  for (const changes of [{ missingUpload: true }, { uploadState: 'PROCESSING' }, { deliveryState: 'FAILED' },
    { uploadBuildId: 'unrelated-build' }, { assetType: 'ASSET_SPI' }, { uti: 'com.apple.pkg' },
    { uploadSize: uploadedBytes.length + 1 }, { hashAlgorithm: 'MD5' }, { uploadHash: 'f'.repeat(64) }]) {
    Object.assign(fixture, changes);
    const failed = await send(revisions, signed);
    assert.equal(failed.status, 409);
    assert.match(await failed.text(), /Apple did not confirm a completed IPA upload/u);
    for (const key of Object.keys(changes)) fixture[key] = state[key];
  }
  assert.deepEqual(store.projectDetails(project).revisions, []);
  fixture.uploadHash = Buffer.from(ipaSha, 'hex').toString('base64');

  if (chromiumPath) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + base);
      await page.getByText('Verify an iOS build in App Store Connect', { exact: true }).click();
      await page.getByLabel('Revision label').fill(fields.label);
      await page.getByLabel('Destination type').selectOption('store');
      await page.getByLabel('Revision notes').fill(fields.notes);
      await page.getByLabel('Apple release channel').selectOption(fields.iosChannel);
      await page.getByLabel('iOS bundle ID').fill(profile.iosBundleId);
      await page.getByLabel('iOS version', { exact: true }).fill(profile.iosVersion);
      await page.getByLabel('iOS build number').fill(profile.iosBuildNumber);
      await page.getByLabel('Signed IPA file').fill(ipaFile);
      await page.getByRole('button', { name: 'Add to review queue', exact: true }).click();
      await page.getByText('Verified App Store Connect build', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    } finally { await browser.close(); }
  } else {
    await post(revisions, signed);
  }
  fixture.uploadHash = ipaSha.toUpperCase();
  const [beta] = store.projectDetails(project).revisions;
  const ipa = { uploadId, assetId, size: uploadedBytes.length, sha256: ipaSha };
  assert.deepEqual(beta.buildEvidence, { kind: 'apple-distribution', platform: 'ios', channel: 'testflight', bundleId,
    version: profile.iosVersion, buildNumber: profile.iosBuildNumber, appId, buildId, checkedAt: new Date(date).toISOString(), ipa });
  assert.match(await (await send(base)).text(), /IPA matched the Apple upload/u);
  await rm(join(ipaDirectory, ipaFile));
  assert.equal(beta.url, '');
  const betaPath = revisions + '/' + beta.id;
  const packet = await councilPacket(store.councilSource(project, beta.id), 'Review the owner’s described iOS build.', {});
  assert.deepEqual(packet.artifacts, [{ kind: 'Recorded iOS upload in App Store Connect', version: '1.2.0',
    buildNumber: '42', platform: 'ios', verifiedNow: false, bytes: uploadedBytes.length, sha256: ipaSha }]);
  assert.deepEqual(packet.qa, {});
  const requestCount = requests.length;
  assert.equal((await send(betaPath + '/publish', {})).status, 409);
  assert.equal(requests.length, requestCount);
  assert.equal((await send(betaPath + '/destination', { destination: 'store', url: 'https://testflight.apple.com.example.test/join/Ab3Dxy90' })).status, 400);
  await post(betaPath + '/destination', { destination: 'store', url: testFlightUrl + '?source=fixture' });
  await post(betaPath + '/review', { decision: 'accepted', reviewer: 'Studio', evidence: 'Reviewed the mobile build metadata.' });
  assert.throws(() => store.publish(project, beta.id), /Recheck the reviewed iOS build/u);
  const { ipa: verifiedUpload, ...metadataCheck } = await appleDistribution.checkPublication(beta.buildEvidence, testFlightUrl);
  assert.deepEqual(verifiedUpload, ipa);
  assert.throws(() => store.publish(project, beta.id, { appleCheck: metadataCheck }), /Recheck the reviewed iOS build/u);
  for (const changes of [{ betaState: 'WAITING_FOR_BETA_REVIEW' }, { expired: true }, { attachedGroup: false },
    { publicLinkEnabled: false }, { internalGroup: true }, { replacementId: 'another-build-resource' },
    { assetId: 'different-asset' }, { uploadId: 'different-upload' }, { uploadHash: '0'.repeat(64) }]) {
    Object.assign(fixture, changes);
    assert.equal((await send(betaPath + '/publish', {})).status, 409);
    for (const key of Object.keys(changes)) fixture[key] = state[key];
  }
  await post(betaPath + '/publish', {});
  const betaRelease = '/releases/' + store.projectDetails(project).listing.release_id;
  assert.match(await (await send(betaRelease, undefined, true)).text(), /Join TestFlight/u);
  const betaExport = await (await send(betaRelease + '/export', undefined, true)).json();
  assert.deepEqual(betaExport.destination, { type: 'store', url: testFlightUrl, platform: 'ios', channel: 'testflight',
    checkedAt: new Date(date).toISOString() });
  assert.doesNotMatch(JSON.stringify(betaExport), /FIXTURE000|issuerId|BEGIN PRIVATE KEY|buildBetaDetail|api\.appstoreconnect|uploadId|assetId/u);
  assert.ok(!JSON.stringify(betaExport).includes(ipaSha));

  const storefront = { ...fields, iosChannel: 'app-store', url: appStoreUrl, label: 'iOS release' };
  assert.equal((await send(revisions, { ...storefront, url: appStoreUrl.replace(appId, '6749990000') })).status, 400);
  await post(revisions, storefront);
  const [stable] = store.projectDetails(project).revisions;
  const stablePath = revisions + '/' + stable.id;
  await post(stablePath + '/review', { decision: 'accepted', reviewer: 'Studio', evidence: 'Reviewed for the App Store listing.' });
  fixture.storeState = 'PENDING_DEVELOPER_RELEASE';
  assert.equal((await send(stablePath + '/publish', {})).status, 409);
  assert.equal('/releases/' + store.projectDetails(project).listing.release_id, betaRelease);
  fixture.storeState = 'READY_FOR_DISTRIBUTION';
  fixture.downloadable = false;
  assert.equal((await send(stablePath + '/publish', {})).status, 409);
  fixture.downloadable = true;
  fixture.expired = true;
  await post(stablePath + '/publish', {});
  const publicPath = '/releases/' + store.projectDetails(project).listing.release_id;
  assert.match(await (await send(publicPath, undefined, true)).text(), /View on the App Store/u);
  const exported = await (await send(publicPath + '/export', undefined, true)).json();
  assert.deepEqual(exported.destination, { type: 'store', url: appStoreUrl, platform: 'ios', channel: 'app-store',
    checkedAt: new Date(date).toISOString() });
  const reopened = openStudio(database);
  try {
    assert.equal(reopened.revisionBuildEvidence(project, stable.id).buildId, buildId);
    assert.deepEqual(reopened.revisionBuildEvidence(project, beta.id).ipa, ipa);
    assert.equal(reopened.release(publicPath.split('/').at(-1)).ios_channel, 'app-store');
    assert.equal(reopened.release(betaRelease.split('/').at(-1)).ios_checked_at, new Date(date).toISOString());
  } finally { reopened.close(); }

  const separate = store.addRevision(project, { label: 'Unrecognized storefront', destination: 'store',
    url: 'https://store.steampowered.com.example.test/app/123456/Relay/', notes: 'Example fixture link.' });
  const steam = store.addRevision(project, { label: 'Steam store', destination: 'store',
    url: 'https://store.steampowered.com/app/123456/Relay/', notes: 'Reviewed Steam page.' });
  for (const id of [steam, separate]) store.review(project, id, { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed the address.' });
  const selection = { packageSelection: 'yes', expectedReleaseId: publicPath.split('/').at(-1),
    ['package-' + beta.id]: 'yes', ['package-' + steam]: 'yes' };
  assert.equal((await send(stablePath + '/publish', { ...selection, ['package-' + separate]: 'yes' })).status, 409);
  fixture.expired = false;
  fixture.publicLinkEnabled = false;
  assert.equal((await send(stablePath + '/publish', selection)).status, 409);
  assert.equal('/releases/' + store.catalog()[0].id, publicPath);
  fixture.publicLinkEnabled = true;
  await post(stablePath + '/publish', selection);
  const [grouped] = store.catalog();
  const groupedPath = '/releases/' + grouped.id;
  const groupedExport = await (await send(groupedPath + '/export', undefined, true)).json();
  assert.deepEqual(groupedExport.destination, exported.destination);
  const [steamTarget, testFlight] = groupedExport.storefronts;
  assert.equal(steamTarget.platform, 'steam');
  assert.equal(steamTarget.checkedAt, undefined);
  assert.equal(testFlight.channel, 'testflight');
  assert.equal(testFlight.checkedAt, new Date(date).toISOString());
  assert.equal(store.catalog({ platform: 'steam' })[0].id, grouped.id);
  assert.equal(store.catalog({ platform: 'ios' })[0].id, grouped.id);
  const groupedPage = await (await send(groupedPath, undefined, true)).text();
  assert.match(groupedPage, /View on Steam/u);
  assert.match(groupedPage, /Join TestFlight/u);
  const betaChild = await (await send(new URL(testFlight.releaseUrl).pathname + '/export', undefined, true)).json();
  assert.deepEqual(betaChild.destination, betaExport.destination);
  const newer = store.addRevision(project, { label: 'New storefront', destination: 'store',
    url: 'https://store.steampowered.com/app/123456/Relay/', notes: 'A newer release.' });
  store.review(project, newer, { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed storefront.' });
  const currentId = store.publish(project, newer);
  const history = base + '/release-history';
  const restore = { releaseId: grouped.id, expectedReleaseId: currentId, expectedRestoreId: '', reason: 'Reinstate the original iOS release.' };
  fixture.publicLinkEnabled = false;
  const unavailable = await send(history, restore);
  assert.equal(unavailable.status, 409);
  assert.match(await unavailable.text(), /public TestFlight link/u);
  assert.equal(store.catalog()[0].id, currentId);
  fixture.publicLinkEnabled = true;
  fixture.uploadHash = '0'.repeat(64);
  assert.equal((await send(history, restore)).status, 409);
  assert.equal(store.catalog()[0].id, currentId);
  fixture.uploadHash = ipaSha;
  await post(history, restore);
  assert.equal(store.catalog()[0].id, grouped.id);
  assert.deepEqual(await (await send(groupedPath + '/export', undefined, true)).json(), groupedExport);
});
