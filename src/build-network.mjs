import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { isMappedAndroidProfile } from './godot-android-receipt.mjs';
import { godotRepairFile } from './godot-web.mjs';
import { limitedBody } from './provider-http.mjs';
import { validateSourceChange } from './source-changes.mjs';
import { readProviderKey } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';

export const buildWorkerPrefix = 'gamebrain-worker-';
export const workspaceKeyPattern = /^[a-z][a-z0-9-]{0,39}$/u;
export const buildDigestPattern = /^[a-f0-9]{64}$/u;
export const buildKeyPattern = /^[a-zA-Z0-9_-]{32,255}$/u;
export const buildTaskPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

const record = input => input !== null && typeof input === 'object' && !Array.isArray(input);
const responseLimit = 8 * 1024 * 1024;

export const buildDigest = plan => createHash('sha256').update(JSON.stringify(plan)).digest('hex');

export function validateMappedGodotCandidate(plan, candidate) {
  if (!plan?.godotWeb || !plan.webExport || candidate?.baselineSource !== plan.inputs.sha256 ||
      !buildTaskPattern.test(candidate?.missionId ?? '') || !buildTaskPattern.test(candidate?.taskId ?? '')) {
    throw new StudioError('The mapped Godot source must match the original failed revision before staging its proposal.', 409);
  }
  validateSourceChange(candidate.change);
  godotRepairFile(candidate.change.file.path, plan.godotWeb.script);
}

export function networkPipelineActions(actions = ['build']) {
  if (!Array.isArray(actions) || actions.some(action => action !== 'test' && action !== 'build') ||
      !['build', 'test', 'test,build'].includes(actions.join(','))) {
    throw new StudioError('Choose Test, Build, or Test then build for the mapped worker.');
  }
  return actions;
}

export async function readBuildJson(stream, limit = responseLimit) {
  if (!stream) throw new StudioError('The build service returned an empty request or response.', 400);
  const chunks = [];
  for await (const chunk of limitedBody(stream, limit, 'Build network')) chunks.push(Buffer.from(chunk));
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new StudioError('Use valid JSON in the build request or response.', 400); }
}

export class BuildNetworkUnavailable extends StudioError {
  constructor(message) { super(message, 502); }
}

function workerOrigin(value) {
  const url = typeof value === 'string' && URL.parse(value);
  if (!url || url.pathname !== '/' || url.username || url.password || url.search || url.hash ||
    (url.protocol !== 'https:' && (url.protocol !== 'http:' || url.hostname !== '127.0.0.1'))) {
    throw new Error('Use an HTTPS build worker origin or a local http://127.0.0.1 origin.');
  }
  return url.origin;
}

export function readBuildWorkers(json) {
  const value = JSON.parse(json);
  if (!record(value) || !Object.keys(value).length || Object.keys(value).length > 16) {
    throw new Error('Configure up to 16 build workers by ID in GAMEBRAIN_BUILD_WORKERS.');
  }
  return new Map(Object.entries(value).map(([id, worker]) => {
    if (!workspaceKeyPattern.test(id) || !record(worker) || typeof worker.keyFile !== 'string' || !isAbsolute(worker.keyFile)
      || !record(worker.workspaces) || !Object.keys(worker.workspaces).length || Object.keys(worker.workspaces).length > 128 ||
      Object.entries(worker.workspaces).some(([path, key]) => !isAbsolute(path) || typeof key !== 'string' || !workspaceKeyPattern.test(key))) {
      throw new Error('Give each build worker an absolute key file and a map of Studio workspace directories to worker workspace IDs.');
    }
    const agentId = buildWorkerPrefix + id;
    return [agentId, { id, agentId, origin: workerOrigin(worker.url), keyFile: worker.keyFile,
      workspaces: new Map(Object.entries(worker.workspaces)) }];
  }));
}

export function readBuildProjects(json) {
  const value = JSON.parse(json);
  if (!record(value) || !Object.keys(value).length || Object.keys(value).length > 128) {
    throw new Error('Configure build workspaces by ID in GAMEBRAIN_BUILD_WORKER_PROJECTS.');
  }
  return new Map(Object.entries(value).map(([key, project]) => {
    if (!workspaceKeyPattern.test(key) || !record(project) || typeof project.directory !== 'string' ||
      !isAbsolute(project.directory) || !['portable', 'unity', 'unreal', 'godot-web', 'godot-desktop', 'godot-ios', 'godot-android-release', 'ios-simulator', 'ios-device-archive'].includes(project.pipeline)) {
      throw new Error('Give each build workspace an absolute directory and a supported pipeline.');
    }
    if (project.pipeline === 'godot-android-release' && !isMappedAndroidProfile({ format: 'apk', ...project })) {
      throw new Error('Set the Android release format, application ID and lowercase signing certificate SHA-256 for the mapped project.');
    }
    if (['godot-web', 'godot-desktop', 'godot-ios', 'godot-android-release'].includes(project.pipeline) && project.preset !== undefined &&
      (typeof project.preset !== 'string' || !project.preset.trim() || project.preset.length > 100 || /[\u0000-\u001f\u007f]/u.test(project.preset))) {
      throw new Error('Give the Godot pipeline a preset name on one line, up to 100 characters.');
    }
    return [key, project];
  }));
}

export function createBuildClient(config, request = fetch) {
  async function call(path, method, payload, artifact = false) {
    const key = await readProviderKey(config.keyFile, 'build worker', buildKeyPattern);
    let response;
    try {
      response = await request(config.origin + path, { method, redirect: 'error', credentials: 'omit',
        headers: { Authorization: 'Bearer ' + key, ...(payload && { 'Content-Type': 'application/json' }) },
        body: payload && JSON.stringify(payload), signal: AbortSignal.timeout(artifact ? 10 * 60_000 : 60_000) });
    } catch {
      throw new BuildNetworkUnavailable('Build worker ' + config.id + ' is temporarily unreachable.');
    }
    if (!response.ok) {
      if (response.status >= 500 || response.status === 429) {
        await response.body?.cancel();
        throw new BuildNetworkUnavailable('Build worker ' + config.id + ' is temporarily unavailable.');
      }
      const details = await readBuildJson(response.body, 4096).catch(() => null);
      throw new StudioError(typeof details?.error === 'string' ? details.error.slice(0, 1000)
        : 'Build worker ' + config.id + ' declined this request.', 409);
    }
    return artifact ? response.body : readBuildJson(response.body);
  }
  return {
    draft: (workspace, actions = ['build'], sharedSource = false) => call('/v1/drafts', 'POST',
      { workspace, ...(actions.includes('test') && { actions }), ...(sharedSource && { sharedSource }) }),
    queue: (id, input) => call('/v1/builds/' + id, 'POST', input),
    status: id => call('/v1/builds/' + id, 'GET'),
    queueStartup: (id, input) => call('/v1/startups/' + id, 'POST', input),
    startupStatus: id => call('/v1/startups/' + id, 'GET'),
    file: (id, index) => call('/v1/builds/' + id + '/files/' + index, 'GET', undefined, true)
  };
}
