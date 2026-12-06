import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, lstat, mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import { buildDigest, buildDigestPattern, BuildNetworkUnavailable, createBuildClient } from './build-network.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { artifactLimit, fileLimit, fileParts, verifyPortableResult } from './portable-engine.mjs';
import { StudioError } from './studio-fields.mjs';
import { assertPortablePaths } from './studio-files.mjs';
import { unityDesktopTargets } from './unity-desktop.mjs';

const states = new Set(['queued', 'running', 'completed', 'failed', 'interrupted']);
const platforms = new Set(['linux', 'windows', 'macos']);

function checkPlan(plan, fingerprint) {
  if (!platforms.has(plan?.platform) || typeof plan.engine !== 'string' || typeof plan.version !== 'string' ||
    !buildDigestPattern.test(plan.inputs?.sha256 ?? '') || !Array.isArray(plan.inputPaths) ||
    !Array.isArray(plan.commands?.build) || !plan.commands.build.length ||
    ![plan.probe, ...plan.commands.build].filter(Boolean).every(command =>
      Array.isArray(command?.args) && typeof plan.selectedTools?.[command.tool]?.path === 'string') ||
    (plan.webExport !== undefined && (plan.webExport !== true || plan.desktopLauncher || plan.unityDesktop || plan.unrealDesktop)) ||
    fingerprint !== buildDigest(plan)) {
    throw new StudioError('The worker did not provide a valid build plan.', 409);
  }
}

function checkBrowserEvidence(evidence, plan) {
  const provenance = evidence?.provenance;
  if (evidence?.kind !== 'portable-web' || provenance?.tool !== 'portable' ||
      provenance.sourceSha256 !== plan.inputs.sha256 || provenance.sourceFiles !== plan.inputs.count ||
      ['platform', 'engine', 'version', 'configSha256'].some(key => provenance[key] !== plan[key])) {
    throw new StudioError('The worker browser export differs from the approved build plan.', 409);
  }
  return provenance;
}

function checkEvidence(evidence, plan) {
  if (evidence?.kind !== 'portable-engine' || evidence.action !== 'build' || !Array.isArray(evidence.artifacts) ||
      !evidence.artifacts.length || evidence.artifacts.length > fileLimit ||
      ['platform', 'engine', 'version', 'configSha256', 'inputs'].some(key => !isDeepStrictEqual(evidence[key], plan[key]))) {
    throw new StudioError('The worker result differs from the approved build plan.', 409);
  }
  const unreal = plan.unrealDesktop && { project: plan.unrealDesktop.project, versionSha256: plan.unrealDesktop.versionSha256 };
  const unity = plan.unityDesktop ? { launcher: unityDesktopTargets[plan.platform]?.launcher, architecture: 'x64' } : undefined;
  if (!isDeepStrictEqual(evidence.unityDesktop, unity) || !isDeepStrictEqual(evidence.unrealDesktop, unreal) ||
      Boolean(evidence.desktopLauncher) !== Boolean(plan.desktopLauncher || unreal) ||
      (plan.desktopLauncher && evidence.desktopLauncher?.path !== plan.desktopLauncher)) {
    throw new StudioError('The worker launcher differs from its approved build plan.', 409);
  }
  let bytes = 0;
  for (const file of evidence.artifacts) {
    if (typeof file?.path !== 'string' || fileParts(file.path).join('/') !== file.path ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0 || typeof file.executable !== 'boolean' ||
        typeof file.sha256 !== 'string' || !buildDigestPattern.test(file.sha256)) {
      throw new StudioError('The worker returned invalid package evidence.', 409);
    }
    bytes += file.bytes;
    if (bytes > artifactLimit) throw new StudioError('The worker package exceeds the size limit.', 409);
  }
  if (!bytes || new Set(evidence.artifacts.map(file => file.path)).size !== evidence.artifacts.length) {
    throw new StudioError('The worker package has missing or conflicting file evidence.', 409);
  }
  assertPortablePaths(evidence.artifacts);
}

function deliveryStatus(value, id) {
  if (value?.id !== id || !states.has(value.status)) throw new BuildNetworkUnavailable('The build worker did not confirm the delivery.');
  return value;
}

async function storeArtifact(body, destination, file) {
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  let received = 0;
  const hash = createHash('sha256');
  const verify = new Transform({
    transform(chunk, _encoding, done) {
      received += chunk.length;
      if (received > file.bytes) return done(new StudioError('A worker file is larger than its reviewed version.', 409));
      hash.update(chunk);
      done(null, chunk);
    }
  });
  await pipeline(body ? Readable.fromWeb(body) : Readable.from([]), verify, createWriteStream(destination, { flags: 'wx', mode: 0o600 }));
  if (received !== file.bytes || hash.digest('hex') !== file.sha256) {
    throw new StudioError('A worker file does not match its reviewed size or SHA-256.', 409);
  }
  if (process.platform !== 'win32' && file.executable) await chmod(destination, 0o700);
}

export function createNetworkBuildRunner({ workers, jobs, outputRoot, webBuilds, request, clock = Date.now }) {
  const clients = new Map([...workers].map(([id, config]) => [id, createBuildClient(config, request)]));

  function target(agentId, workspace) {
    const config = workers.get(agentId);
    const key = config?.workspaces.get(workspace);
    if (!key) throw new StudioError('This Studio workspace is not assigned to that build worker.', 409);
    return { agentId, key, origin: config.origin };
  }

  function validate(agentId, action, input) {
    const approved = input?.networkBuild;
    if (action !== 'build' || !approved || approved.agentId !== agentId) {
      throw new StudioError('Draft the approved build from the network build form.');
    }
    const configured = target(agentId, input.workspace);
    if (configured.origin !== approved.origin || configured.key !== approved.key) {
      throw new StudioError('The build worker mapping changed after review. Draft a new mission.', 409);
    }
    checkPlan(input.portable, approved.fingerprint);
    if (input.portable.webExport && !webBuilds) throw new StudioError('Configure Studio browser storage to receive this worker export.', 409);
    return clients.get(agentId);
  }

  const transfer = createLocalWorker({ jobs, clock, async perform(job) {
    const client = validate(job.input.networkBuild.agentId, job.action, job.input);
    let staging;
    try {
      const remote = deliveryStatus(await client.status(job.id), job.id);
      if (remote.status !== 'completed') throw new BuildNetworkUnavailable('The remote package is not ready to download.');
      const worker = workers.get(job.input.networkBuild.agentId).id;
      if (job.input.portable.webExport) {
        const provenance = checkBrowserEvidence(remote.evidence, job.input.portable);
        const browserBuild = await webBuilds.receiveWorkerExport(remote.evidence.artifacts, index => client.file(job.id, index),
          build => ({ ...build, provenance: { ...provenance, networkBuild: { worker } } }));
        return { status: 'completed', data: { browserBuild },
          answer: `Received and verified ${browserBuild.files.length} browser files from ${worker}.\n${remote.answer ?? ''}`.slice(0, 8000) };
      }
      checkEvidence(remote.evidence, job.input.portable);
      const evidence = { ...remote.evidence, networkBuild: {
        worker, storagePlatform: process.platform
      } };
      await mkdir(outputRoot, { recursive: true, mode: 0o700 });
      const root = await realpath(outputRoot);
      const final = join(root, job.id);
      const outputDirectory = join(final, 'build');
      const existing = await lstat(final).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      if (existing) {
        await verifyPortableResult({ id: job.id, output_directory: outputDirectory, evidence });
      } else {
        staging = await mkdtemp(join(root, 'receiving-'));
        const output = join(staging, 'build');
        await mkdir(output, { mode: 0o700 });
        for (const [index, file] of evidence.artifacts.entries()) {
          await storeArtifact(await client.file(job.id, index), join(output, ...fileParts(file.path)), file);
        }
        await verifyPortableResult({ id: job.id, output_directory: output, evidence });
        await rename(staging, final);
        staging = undefined;
      }
      return { status: 'completed', outputDirectory, data: { portableEngine: evidence },
        answer: ('Received and verified ' + evidence.artifacts.length + ' package files from ' + evidence.networkBuild.worker +
          '.\n' + (remote.answer ?? '')).slice(0, 8000) };
    } catch (error) {
      if (error instanceof BuildNetworkUnavailable || error.name === 'AbortError' || error.name === 'TimeoutError' ||
          (error instanceof TypeError && error.cause?.code === 'UND_ERR_SOCKET')) {
        return { status: 'queued', answer: 'Waiting to retrieve the same approved worker package.' };
      }
      throw error;
    } finally {
      if (staging) await rm(staging, { recursive: true, force: true });
    }
  } });

  return {
    canBuildWeb: Boolean(webBuilds),
    specialists: [...workers.values()].map(config => ({ id: config.agentId, name: 'Build worker ' + config.id, actions: ['build'] })),
    options(workspace, agents) {
      return [...workers.values()].filter(config => agents?.includes(config.agentId) && config.workspaces.has(workspace))
        .map(config => ({ id: config.agentId, name: config.id }));
    },
    async draft(agentId, workspace, expectedMapping) {
      const config = target(agentId, workspace);
      if (expectedMapping && ['agentId', 'key', 'origin'].some(key => config[key] !== expectedMapping[key])) {
        throw new StudioError('The network build workspace mapping changed since the original export.', 409);
      }
      const { plan, fingerprint } = await clients.get(agentId).draft(config.key);
      const input = { workspace, portable: plan, networkBuild: { ...config, fingerprint } };
      validate(agentId, 'build', input);
      return input;
    },
    validate,
    async queue({ agentId, requestId, taskId, workspace, action, input }) {
      const client = validate(agentId, action, input);
      const { key, fingerprint } = input.networkBuild;
      jobs.enqueue({ id: requestId, taskId, workspace, action, input }, clock());
      try {
        deliveryStatus(await client.queue(requestId, { taskId, workspace: key, fingerprint }), requestId);
      } catch (error) {
        if (error instanceof BuildNetworkUnavailable || !(error instanceof StudioError)) throw error;
        const claim = jobs.claim(requestId, clock());
        if (!claim) throw error;
        jobs.finish(requestId, claim.token, { status: 'failed', answer: error.message }, clock());
      }
      return { deliveryId: requestId, status: 'queued' };
    },
    async delivery(id) {
      const job = jobs.status(id, clock());
      if (!job) throw new StudioError('The approved build worker delivery is unavailable.', 409);
      if (job.status !== 'queued') return { id, status: job.status, answer: job.answer };
      const client = validate(job.input.networkBuild.agentId, job.action, job.input);
      const remote = deliveryStatus(await client.status(id), id);
      if (remote.status !== 'completed') return { id, status: remote.status, answer: remote.answer };
      return transfer.delivery(id);
    },
    stop: transfer.stop
  };
}
