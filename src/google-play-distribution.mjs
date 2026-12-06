import { createPrivateKey, sign } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { providerJson } from './provider-http.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

const publisher = 'https://androidpublisher.googleapis.com/androidpublisher/v3';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const scope = 'https://www.googleapis.com/auth/androidpublisher';
const storeUrl = 'https://play.google.com/store/apps/details';
const testingUrl = 'https://play.google.com/apps/testing/';
const packageName = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u;
const digest = /^[a-f0-9]{64}$/iu;
const testingTrack = /^(?:(?:wear|automotive|tv|android_xr|google_play_games_pc):)?[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u;
const signedJson = value => Buffer.from(JSON.stringify(value)).toString('base64url');

export function googlePlayDestination(value, applicationId) {
  const url = URL.parse(required(value, 'Google Play storefront URL', 2048));
  const ids = url?.searchParams.getAll('id');
  if (url?.origin !== 'https://play.google.com' || url.pathname !== '/store/apps/details'
    || url.username || url.password || !packageName.test(applicationId ?? '') || ids.length !== 1 || ids[0] !== applicationId) {
    throw new StudioError('Use the Google Play storefront URL for this Android package.');
  }
  return storeUrl + '?id=' + applicationId;
}

export function googlePlayTestingTrack(value) {
  const track = required(value, 'Google Play testing track', 86);
  if (!testingTrack.test(track) || /(?:^|:)production$/iu.test(track)) {
    throw new StudioError('Enter a Google Play testing track identifier, such as qa.');
  }
  return track;
}

export function googlePlayOptInUrl(value, applicationId) {
  if (!value?.trim()) return null;
  const url = URL.parse(required(value, 'Google Play tester opt-in link', 2048));
  const expected = testingUrl + applicationId;
  if (!packageName.test(applicationId ?? '') || !url || url.username || url.password || url.origin + url.pathname !== expected) {
    throw new StudioError('Use the Google Play tester opt-in link for this Android package.');
  }
  return expected;
}

export function isGooglePlayOptInUrl(value) {
  const url = URL.parse(value);
  return url?.origin === 'https://play.google.com' && url.pathname.startsWith('/apps/testing/');
}

async function accountKey(file) {
  let handle;
  try {
    const opened = await regularFile(file);
    ({ handle } = opened);
    const { info } = opened;
    if (info.size < 128 || info.size > 16 * 1024 || (process.getuid && info.uid !== process.getuid())
      || (process.platform !== 'win32' && (info.mode & 0o077))) throw new Error();
    const account = JSON.parse(await handle.readFile({ encoding: 'utf8' }));
    if (account.type !== 'service_account' || !/^[A-Za-z0-9_.-]+@[A-Za-z0-9.-]+\.gserviceaccount\.com$/u.test(account.client_email ?? '')
      || !/^[a-f0-9]{1,128}$/iu.test(account.private_key_id ?? '')) throw new Error();
    const key = createPrivateKey(account.private_key);
    if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails?.modulusLength < 2048) throw new Error();
    return { key, email: account.client_email, keyId: account.private_key_id };
  } catch {
    throw new StudioError('Use a readable, owner-only Google Play service account JSON key.', 409);
  } finally {
    await handle?.close();
  }
}

export function createGooglePlayDistribution({ keyFile, request = fetch, clock = Date.now }) {
  if (!keyFile || !isAbsolute(keyFile)) throw new Error('Set GAMEBRAIN_GOOGLE_PLAY_KEY_FILE to an absolute service account key path.');
  const checking = new Set();

  async function exchange(url, method, { token, body } = {}) {
    let response;
    try {
      response = await request(url, { method, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(12_000),
        headers: { Accept: 'application/json', ...(token && { Authorization: 'Bearer ' + token }),
          ...(typeof body === 'string' && { 'Content-Type': 'application/json' }) }, body });
    } catch {
      throw new StudioError('Google Play could not be reached. Try the check again.', 502);
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (url === tokenUrl || [401, 403].includes(response.status)) {
        throw new StudioError('Google did not authorize the Google Play check. Check the service account and app access.', 409);
      }
      if ([404, 409].includes(response.status)) throw new StudioError('The Google Play release or inspection session is unavailable. Try again.', 409);
      throw new StudioError('Google Play could not complete the check.', 502);
    }
    if (method === 'DELETE') {
      await response.body?.cancel();
      return;
    }
    try { return await providerJson(response.body, 'Google Play'); }
    catch { throw new StudioError('Google Play did not return a usable response.', 502); }
  }

  async function accessToken() {
    const { email, keyId, key } = await accountKey(keyFile);
    const iat = Math.floor(clock() / 1000);
    const data = signedJson({ alg: 'RS256', typ: 'JWT', kid: keyId }) + '.' +
      signedJson({ iss: email, scope, aud: tokenUrl, iat, exp: iat + 300 });
    const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: data + '.' + sign('sha256', Buffer.from(data), key).toString('base64url') });
    const response = await exchange(tokenUrl, 'POST', { body });
    if (typeof response?.access_token !== 'string' || !/^[A-Za-z0-9._~+/-]{20,4096}={0,2}$/u.test(response.access_token)
      || String(response.token_type).toLowerCase() !== 'bearer') {
      throw new StudioError('Google did not issue a usable Google Play access token.', 502);
    }
    return response.access_token;
  }

  async function checkTrack(evidence, track) {
    const { applicationId, versionCode, bundle } = evidence;
    if (evidence.kind !== 'android-bundle' || !packageName.test(applicationId ?? '') || !Number.isSafeInteger(versionCode) ||
        versionCode < 1 || !digest.test(bundle?.sha256 ?? '')) {
      throw new StudioError('Attach a signed Android App Bundle with its version code and SHA-256.', 409);
    }
    const label = track === 'production' ? 'production' : `testing (${track})`;
    const segment = encodeURIComponent(track);
    if (checking.has(applicationId)) throw new StudioError('A Google Play check is already running for this app.', 429);
    checking.add(applicationId);
    try {
      const token = await accessToken();
      const app = publisher + '/applications/' + applicationId;
      const published = await exchange(app + '/tracks/' + segment + '/releases', 'GET', { token });
      if (!Array.isArray(published?.releases) || !published.releases.some(release =>
        release?.track === track && release.releaseLifecycleState === 'RELEASE_LIFECYCLE_STATE_PUBLISHED' &&
        Array.isArray(release.activeArtifacts) && release.activeArtifacts.some(file => file?.versionCode === versionCode))) {
        throw new StudioError(`Google Play has not published this version code on the ${label} track.`, 409);
      }
      const edit = await exchange(app + '/edits', 'POST', { token, body: '{}' });
      if (typeof edit?.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/u.test(edit.id)) {
        throw new StudioError('Google Play did not provide a usable inspection session.', 502);
      }
      const snapshot = app + '/edits/' + edit.id;
      try {
        const rollout = await exchange(snapshot + '/tracks/' + segment, 'GET', { token });
        if (rollout?.track !== track || !Array.isArray(rollout.releases) || !rollout.releases.some(release =>
          release?.status === 'completed' && Array.isArray(release.versionCodes) && release.versionCodes.includes(String(versionCode)))) {
          throw new StudioError(`Wait until this Android version has completed its ${label} rollout on Google Play.`, 409);
        }
        const upload = await exchange(snapshot + '/bundles', 'GET', { token });
        const matches = Array.isArray(upload?.bundles) && upload.bundles.filter(item => item?.versionCode === versionCode);
        if (!matches || matches.length !== 1 || typeof matches[0].sha256 !== 'string' ||
          matches[0].sha256.toLowerCase() !== bundle.sha256) {
          throw new StudioError('Google Play’s uploaded bundle SHA-256 differs from the reviewed Android App Bundle.', 409);
        }
      } finally {
        await exchange(snapshot, 'DELETE', { token });
      }
      return { applicationId, versionCode, sha256: bundle.sha256, track, checkedAt: new Date(clock()).toISOString() };
    } finally {
      checking.delete(applicationId);
    }
  }

  return {
    async checkPublication(evidence, destination) {
      const url = googlePlayDestination(destination, evidence.applicationId);
      return { ...await checkTrack(evidence, 'production'), url };
    },
    async checkTesting(evidence, fields) {
      const track = googlePlayTestingTrack(fields.track);
      const optInUrl = googlePlayOptInUrl(fields.optInUrl, evidence.applicationId);
      return { ...await checkTrack(evidence, track), optInUrl };
    }
  };
}
