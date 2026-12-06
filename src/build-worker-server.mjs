import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import {
  buildDigest, buildDigestPattern, buildKeyPattern, buildTaskPattern, networkPipelineActions, readBuildJson, readBuildProjects,
  validateMappedGodotCandidate, workspaceKeyPattern
} from './build-network.mjs';
import { androidReleaseHost } from './godot-android-release.mjs';
import { createLocalJobStore, localJobTable } from './local-jobs.mjs';
import { createDesktopStartupRunner, desktopStartupMarker, prepareDesktopStartup } from './desktop-startup.mjs';
import { resolveWorkspace } from './mission-worker.mjs';
import { createPortableEngineRunner, fileParts, readPortableTools } from './portable-engine.mjs';
import { createPrivateStreamer } from './private-media.mjs';
import { StudioError } from './studio-fields.mjs';
import { readProviderKey } from './studio-files.mjs';
import { createWebBuilds } from './web-build.mjs';

const buildRoute = /^\/v1\/builds\/([a-f0-9]{64})(?:\/files\/(0|[1-9]\d{0,3}))?$/u;
const startupRoute = /^\/v1\/startups\/([a-f0-9]{64})$/u;
const streamFile = createPrivateStreamer();
const tokenDigest = input => createHash('sha256').update(input).digest();

function send(response, status, object) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(object));
}

function openBuildWorkerStore(filename) {
  const db = new DatabaseSync(filename, { timeout: 3000 });
  function write(operation) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  try {
    write(() => {
      const { user_version: version } = db.prepare('PRAGMA user_version').get();
      if (version > 1) throw new Error('Unsupported build worker database version.');
      if (!version) db.exec(localJobTable("provider = 'portable-engine'", { standalone: true }) +
        'CREATE INDEX local_job_state ON local_job(status, lease_until); PRAGMA user_version = 1;');
    });
  } catch (error) {
    db.close();
    throw error;
  }
  return { jobs: createLocalJobStore(db, write, 'portable-engine'), close: () => db.close() };
}

export async function startBuildWorker({ directory, projects, accessKey, tools, unityEditor, unrealEditor, godotEditor, godotIOSTemplate, godotMacOSTemplate,
  androidRelease, port = 0,
  clock = Date.now, startupExecute, engineExecute }) {
  if (!buildKeyPattern.test(accessKey ?? '')) throw new Error('Use a dedicated build worker access key.');
  const expectedAuthorization = tokenDigest('Bearer ' + accessKey);
  const registeredProjects = new Map(await Promise.all([...projects].map(async ([key, project]) =>
    [key, { ...project, directory: await resolveWorkspace(project.directory) }])));
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const state = await realpath(directory);
  const engineStore = openBuildWorkerStore(join(state, 'build-worker.sqlite'));
  const { jobs } = engineStore;
  const webDirectory = join(state, 'web-builds');
  const webBuilds = createWebBuilds({ storageDirectory: webDirectory });
  const startup = createDesktopStartupRunner({ jobs, studioState: state, tools, execute: startupExecute, clock });
  let engine;
  try {
    engine = createPortableEngineRunner({ jobs, outputRoot: join(state, 'portable-packages'), studioState: state,
      webBuilds, tools, unityEditor, unrealEditor, godotEditor, godotIOSTemplate, godotMacOSTemplate, androidRelease, clock, execute: engineExecute });
  } catch (error) {
    engineStore.close();
    throw error;
  }

  async function select(key) {
    const project = typeof key === 'string' && workspaceKeyPattern.test(key) && registeredProjects.get(key);
    if (!project) throw new StudioError('Select a configured workspace on this build worker.', 404);
    if (await resolveWorkspace(project.directory) !== project.directory) throw new StudioError('The build worker workspace has moved.', 409);
    return { workspace: project.directory, pipeline: project.pipeline, preset: project.preset, project };
  }
  async function draft({ workspace, pipeline, preset, project }, actions, sharedSource = false) {
    const supportsSourceTests = !['ios-simulator', 'ios-device-archive'].includes(pipeline);
    if (typeof sharedSource !== 'boolean' || (sharedSource && (!supportsSourceTests || actions.length !== 2))) {
      throw new StudioError('A shared source check requires a Test then build profile on this worker.', 409);
    }
    if (actions.includes('test') && !supportsSourceTests) {
      throw new StudioError('This mapped profile does not offer a separate source test.', 409);
    }
    if (pipeline === 'unity') return engine.draftUnity(workspace, actions, sharedSource);
    if (pipeline === 'unreal') return engine.draftUnreal(workspace, actions, sharedSource);
    if (pipeline === 'godot-web') return engine.draftMappedGodotWeb(workspace, preset, actions, sharedSource);
    if (pipeline === 'godot-desktop') return engine.draftMappedGodotDesktop(workspace, preset, actions, sharedSource);
    if (pipeline === 'godot-ios') return engine.draftMappedGodotIOS(workspace, preset, actions, sharedSource);
    if (pipeline === 'godot-android-release') return engine.draftMappedGodotAndroid(workspace, project, actions, sharedSource);
    if (pipeline === 'ios-simulator' || pipeline === 'ios-device-archive') return engine.draftMappedIOSBuild(workspace, pipeline === 'ios-simulator');
    if (!engine.hasPortableTools) throw new StudioError('Register build tools on this worker.', 409);
    return engine.draft(workspace, actions, { sharedSource });
  }
  async function confirm(job, key) {
    const project = await select(key);
    if (job.input.networkWorkspace !== key || job.workspace !== project.workspace || job.input.networkPipeline !== project.pipeline) {
      throw new StudioError('The approved build worker workspace has changed.', 409);
    }
  }

  async function startupDelivery(request, response, id) {
    if (!startup) throw new StudioError('This worker has no supported desktop startup host.', 409);
    const previous = jobs.status(id, clock());
    if (previous && !previous.input.desktopStartup) throw new StudioError('This delivery belongs to the build workflow.', 409);
    if (request.method === 'GET' && previous) {
      await confirm(previous, previous.input.networkWorkspace);
      const result = previous.status === 'completed' && JSON.parse(previous.result)?.desktopStartup;
      return send(response, 200, { ...startup.delivery(id), ...(result && { result }) });
    }
    if (request.method !== 'POST') throw new StudioError('Desktop startup delivery not found.', 404);
    const { taskId, workspace, buildId, revisionId, packageSha256, marker: expectedLog } = await readBuildJson(request, 4096) ?? {};
    if (typeof taskId !== 'string' || !buildTaskPattern.test(taskId) || typeof revisionId !== 'string' || !buildTaskPattern.test(revisionId) ||
      typeof buildId !== 'string' || !buildDigestPattern.test(buildId) ||
      typeof packageSha256 !== 'string' || !buildDigestPattern.test(packageSha256)) {
      throw new StudioError('Use the approved task, revision, and package fingerprint.');
    }
    const marker = desktopStartupMarker(expectedLog);
    if (previous) {
      await confirm(previous, workspace);
      const plan = previous.input.desktopStartup;
      if (previous.task_id !== taskId || plan.run.id !== buildId || plan.revisionId !== revisionId ||
          plan.packageSha256 !== packageSha256 || plan.marker !== marker) {
        throw new StudioError('This startup delivery already belongs to a different approved check.', 409);
      }
      return send(response, 200, { id, status: previous.status });
    }
    const build = jobs.status(buildId, clock());
    if (build?.action !== 'build' || build.status !== 'completed') {
      throw new StudioError('Choose a completed package from this worker.', 404);
    }
    await confirm(build, workspace);
    const evidence = JSON.parse(build.result)?.portableEngine;
    const plan = prepareDesktopStartup({ run: build, evidence, revisionId, expectedLog: marker });
    if (plan.packageSha256 !== packageSha256) throw new StudioError('The worker package differs from the reviewed revision.', 409);
    const receipt = startup.queue({ requestId: id, taskId, workspace: build.workspace, action: 'test',
      input: { desktopStartup: plan, networkWorkspace: workspace, networkPipeline: build.input.networkPipeline } });
    return send(response, 200, { id, status: receipt.status });
  }

  const server = createServer(async (request, response) => {
    try {
      if (!timingSafeEqual(expectedAuthorization, tokenDigest(request.headers.authorization ?? ''))) {
        return send(response, 401, { error: 'A build worker key is required.' });
      }
      response.setHeader('Cache-Control', 'no-store');
      if (request.method === 'POST' && request.url === '/v1/drafts') {
        const { workspace, actions, sharedSource } = await readBuildJson(request, 4096) ?? {};
        const plan = await draft(await select(workspace), networkPipelineActions(actions), sharedSource);
        return send(response, 200, { plan, fingerprint: buildDigest(plan) });
      }
      const startupMatch = startupRoute.exec(request.url ?? '');
      if (startupMatch) return await startupDelivery(request, response, startupMatch[1]);
      const route = buildRoute.exec(request.url ?? '');
      if (!route) throw new StudioError('Build worker route not found.', 404);
      const [, id, index] = route;
      const previous = jobs.status(id, clock());
      if (previous?.input.desktopStartup) throw new StudioError('This delivery belongs to the startup workflow.', 409);
      if (request.method === 'POST' && index === undefined) {
        const { taskId, workspace: key, fingerprint, actions, action = 'build', sharedSource, candidate, candidateFingerprint } =
          await readBuildJson(request, 32 * 1024) ?? {};
        const selected = networkPipelineActions(actions);
        if (typeof taskId !== 'string' || !buildTaskPattern.test(taskId) ||
          typeof fingerprint !== 'string' || !buildDigestPattern.test(fingerprint) || !selected.includes(action)) {
          throw new StudioError('Use the approved task and build fingerprint.');
        }
        if (candidate === undefined ? candidateFingerprint !== undefined
          : (!candidate || action !== 'build' || candidateFingerprint !== buildDigest(candidate))) {
          throw new StudioError('Use the approved fingerprint for the staged replacement.');
        }
        if (previous) {
          await confirm(previous, key);
          if (previous.task_id !== taskId || previous.input.networkFingerprint !== fingerprint || previous.action !== action ||
              previous.input.networkCandidateFingerprint !== candidateFingerprint) {
            throw new StudioError('This build ID already belongs to another approved task.', 409);
          }
          return send(response, 200, { id, status: previous.status });
        }
        const project = await select(key);
        const plan = await draft(project, selected, sharedSource);
        if (buildDigest(plan) !== fingerprint) throw new StudioError('Worker inputs changed after review. Draft the build again.', 409);
        if (candidate) validateMappedGodotCandidate(plan, candidate);
        const queued = engine.queue({ requestId: id, taskId, workspace: project.workspace, action,
          input: { portable: plan, networkWorkspace: key, networkPipeline: project.pipeline, networkFingerprint: fingerprint,
            ...(candidate && { browserCandidate: candidate, networkCandidateFingerprint: candidateFingerprint }) } });
        return send(response, 200, { id, status: queued.status });
      }
      if (request.method !== 'GET' || !previous) throw new StudioError('Build worker delivery not found.', 404);
      await confirm(previous, previous.input.networkWorkspace);
      const result = previous.status === 'completed' && JSON.parse(previous.result);
      const browserBuild = result?.browserBuild;
      const evidence = browserBuild ? { kind: 'portable-web', provenance: browserBuild.provenance, artifacts: browserBuild.files }
        : result?.portableEngine;
      if (index === undefined) {
        const delivery = engine.delivery(id);
        return send(response, 200, { ...delivery, ...(evidence && { evidence }) });
      }
      const file = evidence?.artifacts?.[Number(index)];
      const output = browserBuild ? join(webDirectory, browserBuild.id) : previous.output_directory;
      if (!file || !output) throw new StudioError('Build worker export file not found.', 404);
      const path = join(output, ...fileParts(file.path));
      if (await realpath(path).catch(() => null) !== path) throw new StudioError('The build worker package path changed.', 409);
      return await streamFile(request, response, { path, size: file.bytes, digest: file.sha256, type: 'application/octet-stream' });
    } catch (error) {
      if (response.headersSent) return response.destroy(error);
      if (error instanceof StudioError) return send(response, error.status, { error: error.message });
      console.error('GameBrain build worker:', error.message);
      return send(response, 500, { error: 'The build worker could not complete the request.' });
    }
  });

  try {
    await new Promise((ready, fail) => {
      server.once('error', fail);
      server.listen(port, '127.0.0.1', ready);
    });
  } catch (error) {
    engineStore.close();
    throw error;
  }
  return {
    port: server.address().port,
    async close() {
      await new Promise((ready, fail) => server.close(error => error ? fail(error) : ready()));
      await Promise.all([engine.stop(), startup?.stop()]);
      engineStore.close();
    }
  };
}

export async function buildWorkerMain(env = process.env) {
  const settings = env.GAMEBRAIN_BUILD_WORKER_PROJECTS;
  const keyPath = env.GAMEBRAIN_BUILD_WORKER_KEY_FILE;
  const port = Number(env.GAMEBRAIN_BUILD_WORKER_PORT ?? 4391);
  if (!settings || !keyPath || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('Set GAMEBRAIN_BUILD_WORKER_PROJECTS, GAMEBRAIN_BUILD_WORKER_KEY_FILE and a valid worker port.');
  }
  const worker = await startBuildWorker({ directory: resolve(env.GAMEBRAIN_BUILD_WORKER_DATA_DIR ?? '.gamebrain/build-worker'),
    projects: readBuildProjects(settings), accessKey: await readProviderKey(resolve(keyPath), 'build worker', buildKeyPattern), port,
    tools: env.GAMEBRAIN_PORTABLE_TOOLS ? readPortableTools(env.GAMEBRAIN_PORTABLE_TOOLS) : undefined,
    unityEditor: env.GAMEBRAIN_UNITY_EDITOR, unrealEditor: env.GAMEBRAIN_UNREAL_EDITOR, godotEditor: env.GAMEBRAIN_GODOT,
    godotIOSTemplate: env.GAMEBRAIN_GODOT_IOS_TEMPLATE, godotMacOSTemplate: env.GAMEBRAIN_GODOT_MACOS_TEMPLATE,
    androidRelease: androidReleaseHost(env) });
  console.log('GameBrain build worker listening on http://127.0.0.1:' + worker.port);
  async function stop() {
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
    await worker.close();
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildWorkerMain();
