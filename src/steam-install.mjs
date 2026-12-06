import { createHash } from 'node:crypto';
import { readlink, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { androidSteamFiles } from './android-apk.mjs';
import { verifyPortableLinks } from './portable-engine.mjs';
import { createPrivateStreamer } from './private-media.mjs';
import { steamId } from './steam-kit.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { assertPortablePaths, inside, readChunks, regularFile } from './studio-files.mjs';

export const steamInstallPlatforms = { windows: 'Windows', linux: 'Linux', macos: 'macOS', android: 'Android' };
const fileStream = createPrivateStreamer();
const manifestLimit = 1024 * 1024;
const manifestId = /^[1-9][0-9]{0,19}$/u;
const safeFolder = /^(?!\.{1,2}$)[^\\/:\u0000-\u001f\u007f]+$/u;
const normalizeBranch = value => ['', 'none', 'default', 'public'].includes(value.toLowerCase()) ? 'public' : value;

function appState(bytes) {
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const tokens = /\s+|\/\/[^\r\n]*|"(?:[^"\\\r\n]|\\[^\r\n])*"|[{}]|[^\s{}"]+/uy;
  let position = 0;
  let count = 0;
  function token() {
    while (position < source.length) {
      tokens.lastIndex = position;
      const match = tokens.exec(source)?.[0];
      if (!match || ++count > 16000) throw new Error();
      position = tokens.lastIndex;
      if (!/^\s/u.test(match) && !match.startsWith('//')) return match;
    }
    return undefined;
  }
  const value = part => part.startsWith('"') ? part.slice(1, -1).replace(/\\(["\\])/gu, '$1') : part;
  function dictionary(depth) {
    if (depth > 12) throw new Error();
    const result = new Map();
    for (;;) {
      const key = token();
      if (key === '}') return result;
      const item = token();
      if (!key || key === '{' || !item || item === '}' || result.has(value(key).toLowerCase())) throw new Error();
      result.set(value(key).toLowerCase(), item === '{' ? dictionary(depth + 1) : value(item));
    }
  }
  if (value(token() ?? '').toLowerCase() !== 'appstate' || token() !== '{') throw new Error();
  const state = dictionary(1);
  if (token() !== undefined) throw new Error();
  return state;
}

async function readManifest(steamapps, appId) {
  let handle;
  try {
    const opened = await regularFile(join(steamapps, `appmanifest_${appId}.acf`));
    ({ handle } = opened);
    if (opened.info.size < 1 || opened.info.size > manifestLimit) throw new Error();
    const chunks = [];
    for await (const chunk of readChunks(handle, 0, opened.info.size - 1)) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    return { state: appState(bytes), sha256: createHash('sha256').update(bytes).digest('hex') };
  } catch {
    throw new StudioError('Choose an app with a readable Steam install manifest in this library.', 409);
  } finally {
    await handle?.close();
  }
}

function manifestBuild(state, selection) {
  const config = state.get('userconfig');
  const mounted = state.get('mountedconfig');
  if ((config !== undefined && !(config instanceof Map)) || (mounted !== undefined && !(mounted instanceof Map))) {
    throw new StudioError('Steam did not record a readable branch configuration.', 409);
  }
  const betaKey = config?.get('betakey') ?? '';
  const mountedKey = mounted?.get('betakey');
  if (typeof betaKey !== 'string' || (mountedKey !== undefined && typeof mountedKey !== 'string')) {
    throw new StudioError('Steam did not record a readable branch configuration.', 409);
  }
  const branch = normalizeBranch(betaKey);
  if (state.get('appid') !== selection.appId || state.get('buildid') !== selection.buildId || branch !== selection.branch ||
      (mountedKey !== undefined && normalizeBranch(mountedKey) !== branch)) {
    throw new StudioError('The Steam install does not match the selected app, build and branch.', 409);
  }
  const flags = state.get('stateflags');
  const target = state.get('targetbuildid');
  if (typeof flags !== 'string' || !/^\d{1,10}$/u.test(flags) || Number(flags) > 0xffffffff || (Number(flags) & 4) !== 4 ||
      (target !== undefined && target !== '0' && target !== selection.buildId)) {
    throw new StudioError('Wait for Steam to finish installing this build before checking the files.', 409);
  }
  const depots = state.get('installeddepots');
  const installed = depots instanceof Map && depots.get(selection.depotId);
  const manifest = installed instanceof Map && installed.get('manifest');
  if (typeof manifest !== 'string' || !manifestId.test(manifest) || BigInt(manifest) > 0xffffffffffffffffn ||
      (selection.expectedManifest && manifest !== selection.expectedManifest)) {
    throw new StudioError('The selected depot or manifest does not match the Steam install.', 409);
  }
  return manifest;
}

export function steamInstallSelection(fields) {
  const appId = steamId(fields.appId, 'app ID');
  const depotId = steamId(fields.depotId, 'depot ID');
  const buildId = steamId(fields.buildId, 'build ID');
  const branch = (fields.branch ?? '').trim();
  const expectedManifest = (fields.expectedManifest ?? '').trim();
  if (appId === depotId || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,79}$/u.test(branch) ||
      (expectedManifest && (!manifestId.test(expectedManifest) || BigInt(expectedManifest) > 0xffffffffffffffffn))) {
    throw new StudioError('Enter distinct app and depot IDs, the Steam branch and a valid optional manifest ID.');
  }
  return { appId, depotId, buildId, branch: normalizeBranch(branch), expectedManifest,
    revisionId: required(fields.revisionId, 'Accepted revision', 36) };
}

export function createSteamInstallCheck({ steamapps, clock = Date.now }) {
  if (!isAbsolute(steamapps)) throw new Error('Set GAMEBRAIN_STEAMAPPS_DIR to an absolute steamapps folder.');
  return async (selection, revision) => {
    const root = await realpath(steamapps).catch(() => null);
    if (!root) throw new StudioError('The Steam library directory is unavailable on this host.', 409);
    const manifest = await readManifest(root, selection.appId);
    const depotManifest = manifestBuild(manifest.state, selection);
    const folder = manifest.state.get('installdir');
    if (typeof folder !== 'string' || !safeFolder.test(folder) || /[. ]$/u.test(folder)) {
      throw new StudioError('Steam did not record a valid game install folder.', 409);
    }
    const common = await realpath(join(root, 'common')).catch(() => null);
    const install = common && await realpath(join(common, folder)).catch(() => null);
    if (!common || !inside(root, common) || !install || !inside(common, install)) {
      throw new StudioError('Steam did not install this build inside the configured library.', 409);
    }
    const files = revision.evidence.kind === 'android-apk' ? androidSteamFiles(revision.evidence) : revision.evidence.artifacts;
    assertPortablePaths(files);
    verifyPortableLinks(files, revision.platform);
    for (const file of files) {
      const name = join(install, ...file.path.split('/'));
      const actual = await realpath(name).catch(() => null);
      if (!actual || !inside(install, actual)) {
        throw new StudioError('A reviewed file is missing from the Steam install or points outside it.', 409);
      }
      if (file.symbolicLink !== undefined) {
        const parent = dirname(name);
        const target = await readlink(name, { encoding: 'buffer' }).catch(() => null);
        if (await realpath(parent).catch(() => null) !== parent || !target?.equals(Buffer.from(file.symbolicLink))) {
          throw new StudioError('An installed macOS symbolic link differs from the accepted revision.', 409);
        }
        continue;
      }
      if (revision.platform === 'macos' && actual !== name) {
        throw new StudioError('A reviewed macOS file was replaced by a linked path in the Steam install.', 409);
      }
      await fileStream.verify({ path: actual, size: file.bytes, digest: file.sha256 });
      if (await realpath(name).catch(() => null) !== actual) throw new StudioError('A Steam install path changed during the check.', 409);
      if (((process.platform === 'linux' && revision.platform === 'linux') || (process.platform === 'darwin' && revision.platform === 'macos')) &&
          (file.executable || file.path === revision.evidence.executable) && !((await stat(actual)).mode & 0o111)) {
        throw new StudioError(`A reviewed ${steamInstallPlatforms[revision.platform]} program file is missing execute permissions.`, 409);
      }
    }
    if ((await readManifest(root, selection.appId)).sha256 !== manifest.sha256) {
      throw new StudioError('The Steam install changed during the check. Check the finished build again.', 409);
    }
    return { appId: selection.appId, buildId: selection.buildId, depotId: selection.depotId, branch: selection.branch,
      depotManifest, platform: revision.platform, files: files.length, checkedAt: new Date(clock()).toISOString() };
  };
}
