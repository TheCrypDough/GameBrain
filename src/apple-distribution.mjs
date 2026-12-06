import { createPrivateKey, sign } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { fingerprintFile } from './private-media.mjs';
import { providerJson } from './provider-http.mjs';
import { nativeArtifactLimits } from './staged-workspace.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { inside, regularFile } from './studio-files.mjs';

export const iosChannels = { testflight: 'TestFlight', 'app-store': 'App Store' };
const appleOrigin = 'https://api.appstoreconnect.apple.com';
const issuerPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const numericVersion = /^\d+(?:\.\d+){0,2}$/u;
const resourceId = /^[A-Za-z0-9_-]{1,128}$/u;
const sha256Pattern = /^[a-f0-9]{64}$/iu;
const readyBetaStates = new Set(['READY_FOR_BETA_TESTING', 'IN_BETA_TESTING']);
const base64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');

export function iosDestination(value, channel, appId) {
  const url = URL.parse(required(value, 'Apple destination URL', 2048));
  if (url?.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash) {
    if (channel === 'testflight' && url.hostname === 'testflight.apple.com' &&
        /^\/join\/[a-zA-Z0-9]{6,48}\/?$/u.test(url.pathname)) {
      return url.origin + url.pathname.replace(/\/$/u, '');
    }
    if (channel === 'app-store' && url.hostname === 'apps.apple.com') {
      const id = /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id(\d+)\/?$/u.exec(url.pathname)?.[1];
      if (id && id === appId) return url.origin + url.pathname.replace(/\/$/u, '');
    }
  }
  throw new StudioError(channel === 'testflight' ? 'Use the Apple TestFlight public invitation URL.'
    : 'Use the Apple App Store URL for the verified app ID.');
}

async function signingKey(file) {
  let handle;
  try {
    const opened = await regularFile(file);
    ({ handle } = opened);
    if (opened.info.size < 32 || opened.info.size > 4096 || (process.getuid && opened.info.uid !== process.getuid()) ||
        (process.platform !== 'win32' && (opened.info.mode & 0o077))) throw new Error();
    const key = createPrivateKey(await handle.readFile({ encoding: 'utf8' }));
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error();
    return key;
  } catch {
    throw new StudioError('Use a readable, owner-only App Store Connect P-256 key file.', 409);
  } finally {
    await handle?.close();
  }
}

function one(response, type, message) {
  if (!Array.isArray(response?.data) || response.data.length !== 1 || response.links?.next ||
      response.data[0]?.type !== type || typeof response.data[0].id !== 'string' || !response.data[0].id) {
    throw new StudioError(message, 409);
  }
  return response.data[0];
}

function linked(response, resource, relation, type) {
  const links = resource.relationships?.[relation]?.data;
  const ids = new Set((Array.isArray(links) ? links : [links]).filter(link => link?.type === type).map(link => link.id));
  return Array.isArray(response.included)
    ? response.included.filter(item => item?.type === type && ids.has(item.id))
    : [];
}

function matchesSHA256(hash, digest) {
  if (typeof hash !== 'string' || !sha256Pattern.test(digest)) return false;
  const base64 = Buffer.from(digest, 'hex').toString('base64');
  return hash.toLowerCase() === digest || hash === base64 || hash === base64.slice(0, -1);
}

function verifyDistribution(response, build, evidence, url, now) {
  if (evidence.channel === 'testflight') {
    const [detail] = linked(response, build, 'buildBetaDetail', 'buildBetaDetails');
    const expiry = Date.parse(build.attributes.expirationDate);
    if (build.attributes.expired !== false || !Number.isFinite(expiry) || expiry <= now ||
        !readyBetaStates.has(detail?.attributes?.externalBuildState)) {
      throw new StudioError('Apple has not made this iOS build available for external TestFlight testing.', 409);
    }
    const groups = linked(response, build, 'betaGroups', 'betaGroups');
    const matches = groups.filter(group => group.attributes?.isInternalGroup === false &&
      group.attributes.publicLinkEnabled === true && group.attributes.publicLink === url);
    if (matches.length !== 1) {
      throw new StudioError('The public TestFlight link is not attached to this exact build in Apple’s beta group.', 409);
    }
    return { distributionId: matches[0].id, state: detail.attributes.externalBuildState };
  }
  const [version] = linked(response, build, 'appStoreVersion', 'appStoreVersions');
  const details = version?.attributes;
  const released = details?.appVersionState === 'READY_FOR_DISTRIBUTION' ||
    (!details?.appVersionState && details?.appStoreState === 'READY_FOR_SALE');
  if (details?.platform !== 'IOS' || details.versionString !== evidence.version || !released || details.downloadable === false) {
    throw new StudioError('Apple has not released this exact iOS build on the App Store.', 409);
  }
  return { distributionId: version.id, state: details.appVersionState || details.appStoreState };
}

export function createAppleDistribution({ issuerId, keyId, keyFile, ipaDirectory, request = fetch, clock = Date.now }) {
  if (!issuerPattern.test(issuerId ?? '') || !/^[A-Z0-9]{6,32}$/u.test(keyId ?? '') || !keyFile || !isAbsolute(keyFile)) {
    throw new Error('Set GAMEBRAIN_APP_STORE_ISSUER_ID, GAMEBRAIN_APP_STORE_KEY_ID and an absolute GAMEBRAIN_APP_STORE_KEY_FILE.');
  }
  if (ipaDirectory && !isAbsolute(ipaDirectory)) throw new Error('Set GAMEBRAIN_IOS_IPA_SOURCE_DIR to an absolute path.');
  let checkingLocalIPA = false;

  async function fingerprintIPA(input) {
    if (!ipaDirectory) throw new StudioError('IPA verification is unavailable on this host.', 409);
    const file = required(input, 'Signed IPA file', 1024);
    const parts = file.split('/');
    if (extname(file).toLowerCase() !== '.ipa' || /[\\:\x00-\x1f\x7f]/u.test(file) || parts.some(part => !part || part === '.' || part === '..')) {
      throw new StudioError('Choose an IPA path relative to the configured folder.');
    }
    if (checkingLocalIPA) throw new StudioError('Studio is already fingerprinting an IPA. Try again when it finishes.', 429);
    checkingLocalIPA = true;
    let source;
    try {
      try {
        const root = await realpath(ipaDirectory);
        const path = await realpath(join(root, ...parts));
        if (!inside(root, path)) throw new Error();
        source = await regularFile(path);
      } catch {
        throw new StudioError('Choose a readable IPA inside the configured folder.');
      }
      if (source.info.size < 22 || source.info.size > nativeArtifactLimits.bytes) {
        throw new StudioError('Choose a nonempty IPA within the 8 GiB review limit.');
      }
      return await fingerprintFile(source.handle, source.info);
    } finally {
      try { await source?.handle.close(); }
      finally { checkingLocalIPA = false; }
    }
  }

  async function credentials() {
    const key = await signingKey(keyFile);
    const iat = Math.floor(clock() / 1000);
    const data = base64({ alg: 'ES256', kid: keyId, typ: 'JWT' }) + '.' +
      base64({ iss: issuerId, iat, exp: iat + 300, aud: 'appstoreconnect-v1' });
    return data + '.' + sign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  }

  async function get(path, query, token) {
    const url = new URL(path, appleOrigin);
    url.search = new URLSearchParams(query).toString();
    let response;
    try {
      response = await request(url.href, { method: 'GET', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(12_000),
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
    } catch {
      throw new StudioError('App Store Connect could not be reached. Try the check again.', 502);
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      if ([401, 403].includes(response.status)) throw new StudioError('Apple did not authorize this build lookup. Check the App Store Connect key and access.', 409);
      throw new StudioError('App Store Connect could not complete the build lookup.', 502);
    }
    try { return await providerJson(response.body, 'App Store Connect'); }
    catch { throw new StudioError('App Store Connect did not return a usable response.', 502); }
  }

  async function readBuild(appId, input, token, { release = false, checkIPA = false } = {}) {
    const relationships = input.channel === 'testflight' ? ',buildBetaDetail,betaGroups' : ',appStoreVersion';
    const included = 'app,preReleaseVersion' + (checkIPA ? ',buildUpload' : '') + (release ? relationships : '');
    const response = await get('/v1/builds', {
      'filter[app]': appId, 'filter[version]': input.buildNumber,
      'filter[preReleaseVersion.version]': input.version, 'filter[preReleaseVersion.platform]': 'IOS',
      include: included,
      'fields[builds]': 'version,processingState,expired,expirationDate,buildAudienceType,' + included,
      'fields[apps]': 'bundleId', 'fields[preReleaseVersions]': 'version,platform',
      ...(checkIPA && { 'fields[buildUploads]': 'state,platform,cfBundleShortVersionString,cfBundleVersion' }),
      ...(release && input.channel === 'testflight' && { 'fields[betaGroups]': 'isInternalGroup,publicLinkEnabled,publicLink',
        'fields[buildBetaDetails]': 'externalBuildState', 'limit[betaGroups]': '50' }),
      ...(release && input.channel === 'app-store' && {
        'fields[appStoreVersions]': 'platform,versionString,appVersionState,appStoreState,downloadable' }),
      limit: '2'
    }, token);
    const message = 'Apple did not return one processed iOS build matching this bundle ID, version and build number.';
    const build = one(response, 'builds', message);
    const [app] = linked(response, build, 'app', 'apps');
    const [version] = linked(response, build, 'preReleaseVersion', 'preReleaseVersions');
    if (build.attributes?.version !== input.buildNumber || build.attributes.processingState !== 'VALID' ||
        app?.id !== appId || app.attributes?.bundleId !== input.bundleId ||
        version?.attributes?.platform !== 'IOS' || version.attributes.version !== input.version) {
      throw new StudioError(message, 409);
    }
    return { build, response };
  }

  async function checkIPAUpload({ build, response }, evidence, fingerprint, token) {
    const uploads = linked(response, build, 'buildUpload', 'buildUploads');
    const uploadId = uploads[0]?.id;
    const message = 'Apple did not confirm a completed IPA upload with the reviewed identity, size and SHA-256.';
    if (uploads.length !== 1 || !resourceId.test(uploadId ?? '')) throw new StudioError(message, 409);
    const upload = await get('/v1/buildUploads/' + uploadId, {
      include: 'assetFile', 'fields[buildUploads]': 'build,assetFile,state,platform,cfBundleShortVersionString,cfBundleVersion',
      'fields[buildUploadFiles]': 'assetDeliveryState,assetType,fileSize,sourceFileChecksums,uti'
    }, token);
    const record = upload.data;
    const identity = record?.attributes;
    const originalBuild = record?.relationships?.build?.data;
    const assets = linked(upload, record ?? {}, 'assetFile', 'buildUploadFiles');
    const asset = assets[0];
    const details = asset?.attributes;
    const checksum = details?.sourceFileChecksums?.file;
    if (record?.id !== uploadId || record.type !== 'buildUploads' || originalBuild?.id !== build.id || originalBuild.type !== 'builds' ||
        identity?.state?.state !== 'COMPLETE' || identity.platform !== 'IOS' || identity.cfBundleVersion !== evidence.buildNumber ||
        identity.cfBundleShortVersionString !== evidence.version || assets.length !== 1 || !resourceId.test(asset?.id ?? '') ||
        details?.assetType !== 'ASSET' || details.uti !== 'com.apple.ipa' || details.assetDeliveryState?.state !== 'COMPLETE' ||
        details.fileSize !== fingerprint.size || checksum?.algorithm !== 'SHA_256' || !matchesSHA256(checksum.hash, fingerprint.sha256)) {
      throw new StudioError(message, 409);
    }
    return { uploadId, assetId: asset.id, size: fingerprint.size, sha256: fingerprint.sha256 };
  }

  return {
    canCheckIPA: Boolean(ipaDirectory),
    async attach(fields) {
      const channel = choice(fields.iosChannel, iosChannels, 'iOS release channel');
      const bundleId = required(fields.iosBundleId, 'iOS bundle ID', 200);
      const version = required(fields.iosVersion, 'iOS version', 40);
      const buildNumber = required(fields.iosBuildNumber, 'iOS build number', 40);
      if (!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u.test(bundleId) ||
          !numericVersion.test(version) || !numericVersion.test(buildNumber)) {
        throw new StudioError('Enter the iOS bundle ID and exact numeric version and build number from App Store Connect.');
      }
      const localIPA = fields.iosIPAFile?.trim() ? await fingerprintIPA(fields.iosIPAFile) : null;
      const token = await credentials();
      const apps = await get('/v1/apps', { 'filter[bundleId]': bundleId, 'fields[apps]': 'bundleId', limit: '2' }, token);
      const message = 'App Store Connect did not identify a single app for this bundle ID.';
      const app = one(apps, 'apps', message);
      if (!/^\d{1,20}$/u.test(app.id) || app.attributes?.bundleId !== bundleId) throw new StudioError(message, 409);
      const identity = { channel, bundleId, version, buildNumber };
      const result = await readBuild(app.id, identity, token, { checkIPA: Boolean(localIPA) });
      const ipa = localIPA && await checkIPAUpload(result, identity, localIPA, token);
      return { kind: 'apple-distribution', platform: 'ios', ...identity,
        appId: app.id, buildId: result.build.id, checkedAt: new Date(clock()).toISOString(), ...(ipa && { ipa }) };
    },
    async checkPublication(evidence, destination) {
      const url = iosDestination(destination, evidence.channel, evidence.appId);
      const token = await credentials();
      const result = await readBuild(evidence.appId, evidence, token, { release: true, checkIPA: Boolean(evidence.ipa) });
      const { build, response } = result;
      if (build.id !== evidence.buildId || build.attributes.buildAudienceType === 'INTERNAL_ONLY') {
        throw new StudioError('Apple did not confirm the original build for this public destination.', 409);
      }
      const ipa = evidence.ipa && await checkIPAUpload(result, evidence, evidence.ipa, token);
      if (ipa && (ipa.uploadId !== evidence.ipa.uploadId || ipa.assetId !== evidence.ipa.assetId)) {
        throw new StudioError('Apple did not confirm the original IPA upload for this revision.', 409);
      }
      const now = clock();
      return { channel: evidence.channel, appId: evidence.appId, buildId: build.id, url, checkedAt: new Date(now).toISOString(),
        ...verifyDistribution(response, build, evidence, url, now), ...(ipa && { ipa }) };
    }
  };
}
