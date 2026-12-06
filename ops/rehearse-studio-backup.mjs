import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { inside } from '../src/studio-files.mjs';
import { restoreStudioBackup } from '../src/studio-recovery.mjs';
import { studioUrl } from './omarchy/desktop-runtime.mjs';

const studioEntry = fileURLToPath(new URL('../src/studio-server.mjs', import.meta.url));
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

function restoredEvidence(directory, projectId, versionId, releaseId) {
  const db = new DatabaseSync(join(directory, 'studio.sqlite'), { readOnly: true });
  try {
    const { user_version: restoredSchema } = db.prepare('PRAGMA user_version').get();
    const asset = db.prepare(`SELECT v.asset_id, v.size, v.sha256 FROM project_library_version p
      JOIN library_version v ON v.id = p.version_id WHERE p.project_id = ? AND p.version_id = ?`).get(projectId, versionId);
    if (!asset || !idPattern.test(asset.asset_id)) throw new Error('The restored project does not have the selected Library version pinned.');
    if (releaseId === undefined) return { asset, restoredSchema };
    const saved = db.prepare(`SELECT b.build FROM release r JOIN revision_web_build b ON b.revision_id = r.revision_id
      WHERE r.project_id = ? AND r.id = ? AND r.withdrawn_at IS NULL`).get(projectId, releaseId);
    const build = saved && JSON.parse(saved.build);
    const entry = build?.files?.find(file => file.path === 'index.html');
    if (!build || !idPattern.test(build.id) || !entry) throw new Error('The restored project has no matching published browser release.');
    return { asset, restoredSchema, browser: { id: build.id, size: entry.bytes, sha256: entry.sha256 } };
  } finally {
    db.close();
  }
}

async function withRestoredStudio(scratch, directory, use) {
  const runtime = join(scratch, 'gamebrain');
  await mkdir(runtime, { mode: 0o700 });
  const key = randomBytes(32).toString('base64url');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(?:SystemRoot|WINDIR|PATH|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/iu.test(name)));
  Object.assign(env, { GAMEBRAIN_DATA_DIR: directory, GAMEBRAIN_PORT: '0', GAMEBRAIN_STUDIO_KEY: key,
    GAMEBRAIN_DESKTOP_RUNTIME: runtime, OPENBOT_AUTOMATION_DIR: join(scratch, 'offline-openbot') });
  // The normal startup must derive the dispatch hold from the restored state.
  const child = spawn(process.execPath, [studioEntry], { cwd: scratch, env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let failure;
  let stderr = '';
  child.on('error', error => { failure = error; });
  child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-1400); });
  const closed = new Promise(resolve => child.once('close', resolve));
  try {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && !failure && child.exitCode === null && child.signalCode === null) {
      const url = await studioUrl(scratch, String(child.pid));
      if (url) return await use(new URL(url).origin, key);
      await delay(100);
    }
    throw new Error('The restored Studio did not open a loopback listener.' + (stderr ? ` ${stderr.trim()}` : ''), { cause: failure });
  } finally {
    child.kill();
    const forceStop = setTimeout(() => child.kill('SIGKILL'), 5000).unref();
    try { await closed; }
    finally { clearTimeout(forceStop); }
  }
}

async function expectStatus(response, status, check) {
  if (response.status === status) return response;
  await response.body?.cancel();
  throw new Error(`${check} expected HTTP ${status}, received ${response.status}.`);
}

async function checkFingerprint(response, expected, label) {
  await expectStatus(response, 200, label);
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    hash.update(chunk);
  }
  if (bytes !== expected.size || hash.digest('hex') !== expected.sha256) throw new Error(`${label} differs from the archived version.`);
}

async function proveRestore(origin, key, manifest, directory, projectId, versionId, releaseId) {
  const { asset, restoredSchema, browser } = restoredEvidence(directory, projectId, versionId, releaseId);
  for (const [path, expected] of [
    [`library/${versionId}`, asset], ...(browser ? [[`web-builds/${browser.id}/index.html`, browser]] : [])
  ]) {
    const file = manifest.files.find(entry => entry.path === path);
    if (!file || file.size !== expected.size || file.sha256 !== expected.sha256) {
      throw new Error('The pinned database record differs from the archived file manifest.');
    }
  }
  const request = (path, { cookie, fields } = {}) => fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(90_000),
    headers: { Origin: origin, ...(cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function signIn(device) {
    const response = await expectStatus(await request('/studio/sign-in', { fields: { key, device } }), 303, 'Studio sign-in');
    await response.body?.cancel();
    const cookie = response.headers.get('set-cookie')?.split(';', 1)[0];
    if (!cookie) throw new Error('Studio did not authorize the rehearsal session.');
    return cookie;
  }
  const first = await signIn('Recovery rehearsal 1');
  const second = await signIn('Recovery rehearsal 2');
  if (first === second) throw new Error('Studio returned the same session twice.');
  const studio = await expectStatus(await request('/studio', { cookie: first }), 200, 'Studio home');
  if (!(await studio.text()).includes('Mission dispatch is held.')) throw new Error('Mission dispatch is not held on the restored Studio.');
  const project = await expectStatus(await request(`/studio/projects/${projectId}`, { cookie: second }), 200, 'Restored project');
  const assetPath = `/studio/library/assets/${asset.asset_id}`;
  if (!(await project.text()).includes(`${assetPath}#version-${versionId}"`)) throw new Error('Studio did not show the restored pin on the project page.');
  const download = `${assetPath}/versions/${versionId}/download`;
  const anonymous = await expectStatus(await request(download), 401, 'Anonymous Library access');
  await anonymous.body?.cancel();
  const signedOut = await expectStatus(await request('/studio/sign-out', { cookie: first, fields: {} }), 303, 'First session sign-out');
  await signedOut.body?.cancel();
  const revoked = await expectStatus(await request(download, { cookie: first }), 401, 'Signed-out Library access');
  await revoked.body?.cancel();
  await checkFingerprint(await request(download, { cookie: second }), asset, 'Pinned Library download');
  if (browser) {
    const player = await expectStatus(await request(`/releases/${releaseId}/play`), 200, 'Published browser player');
    const source = `/play-assets/${releaseId}/`;
    if (!(await player.text()).includes(`src="${source}"`)) throw new Error('The restored player did not open the selected release.');
    await checkFingerprint(await request(source), browser, 'Published browser entry');
  }
  return { projectId, snapshotSchema: manifest.schema, restoredSchema, capturedAt: manifest.capturedAt,
    checkedAt: new Date().toISOString(), host: { platform: process.platform, architecture: process.arch, node: process.versions.node }, missionDispatch: 'held',
    studioSessions: 'independent', library: { versionId, bytes: asset.size, sha256: asset.sha256 },
    ...(browser && { browser: { releaseId, entryBytes: browser.size, entrySha256: browser.sha256 } }) };
}

export async function rehearseStudioBackup(backup, scratchParent, projectId, versionId, releaseId) {
  if (![projectId, versionId, ...(releaseId === undefined ? [] : [releaseId])].every(id => idPattern.test(id ?? ''))) {
    throw new Error('Use the saved project ID, pinned Library version ID and optional browser release ID from Studio.');
  }
  const source = await realpath(backup);
  const parent = await realpath(scratchParent);
  if (parent === source || inside(source, parent)) throw new Error('Choose a scratch parent outside the backup directory.');
  const scratch = await mkdtemp(join(parent, 'gamebrain-rehearsal-'));
  const initial = await lstat(scratch);
  try {
    const directory = join(scratch, 'state');
    const manifest = await restoreStudioBackup(source, directory);
    return await withRestoredStudio(scratch, directory, (origin, key) =>
      proveRestore(origin, key, manifest, directory, projectId, versionId, releaseId));
  } finally {
    const current = await lstat(scratch);
    if (!current.isDirectory() || current.dev !== initial.dev || current.ino !== initial.ino || await realpath(scratch) !== scratch) {
      throw new Error('The rehearsal scratch directory changed. Inspect it before removing it.');
    }
    await rm(scratch, { recursive: true, maxRetries: 3, retryDelay: 100 });
  }
}
