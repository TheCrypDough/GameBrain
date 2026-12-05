import { createHash } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGodotDesktopRelease } from './godot-release.mjs';
import { runGodotSmoke } from './godot-smoke.mjs';
import { releaseManifestText } from './release-artifacts.mjs';
import { regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

const agent = 'gamebrain-godot';
const actionNames = new Set(['test', 'build']);

async function projectSettings(workspace) {
  if (await realpath(workspace) !== workspace) throw new Error('The approved Godot workspace moved. Create a new mission in the current folder.');
  const { handle, info } = await regularFile(join(workspace, 'gamebrain-godot.json')).catch(() => {
    throw new Error('Add a gamebrain-godot.json file to the approved Godot project.');
  });
  try {
    const buffer = Buffer.alloc(4097);
    const { bytesRead } = await handle.read(buffer);
    if (info.size > 4096 || bytesRead > 4096) throw new Error('Keep gamebrain-godot.json within 4 KiB.');
    const { smokeScript, startupMarker } = JSON.parse(buffer.toString('utf8', 0, bytesRead).replace(/^\uFEFF/u, ''));
    return { entry: required(smokeScript, 'Godot smoke script', 500), readyMarker: startupMarker };
  } finally {
    await handle.close();
  }
}

export function createGodotRunner({ jobs, outputRoot, executable = process.env.GAMEBRAIN_GODOT ?? 'godot', clock = Date.now }) {
  const platform = process.platform === 'win32' ? 'windows' : process.platform;
  if (!['linux', 'windows'].includes(platform)) throw new Error('The local Godot worker runs on Linux or Windows.');
  let active;

  async function perform(job) {
    const settings = await projectSettings(job.workspace);
    if (job.action === 'test') {
      const result = await runGodotSmoke({ directory: job.workspace, entry: settings.entry, executable });
      return { status: 'completed', answer: [
        `Godot ${result.version} passed the headless smoke test ${result.resource}.`, result.output.slice(0, 3500)
      ].join('\n') };
    }
    const marker = required(settings.readyMarker, 'Godot packaged startup marker', 300);
    await mkdir(outputRoot, { recursive: true, mode: 0o700 });
    const outputDirectory = join(outputRoot, job.id);
    const result = await buildGodotDesktopRelease(platform, { directory: job.workspace, entry: settings.entry,
      outputDirectory, readyMarker: marker, executable });
    const manifestHash = createHash('sha256').update(releaseManifestText(result)).digest('hex');
    return { status: 'completed', outputDirectory, manifestHash, answer: [
      `Godot ${result.version} exported ${result.platform} ${result.architecture} using ${result.preset}.`,
      `Source smoke and ${result.boot.frameLimit}-frame packaged startup passed.`,
      `Verified artifact files: ${result.artifacts.length}.`,
      'Select this mission build when adding a Studio revision.'
    ].join('\n') };
  }

  function start(job) {
    if (active || job.status !== 'queued') return;
    const claim = jobs.claim(job.id, clock());
    if (!claim) return;
    const heartbeat = setInterval(() => {
      try { jobs.renew(claim.id, claim.token, clock()); } catch (error) { console.error('GameBrain Godot worker lease:', error.message); }
    }, 20_000);
    heartbeat.unref();
    active = perform(claim).catch(error => ({ status: 'failed', answer: String(error.stderr?.trim() || error.message).slice(0, 4000) }))
      .then(result => jobs.finish(claim.id, claim.token, result, clock()))
      .catch(error => console.error('GameBrain Godot worker result:', error.message))
      .finally(() => { clearInterval(heartbeat); active = undefined; });
  }

  return {
    queue({ requestId, taskId, workspace, action }) {
      if (typeof requestId !== 'string' || !/^[a-f0-9]{64}$/u.test(requestId) || !workspace || !taskId || !actionNames.has(action)) {
        throw new Error('The Godot worker requires an approved build or test task.');
      }
      const job = jobs.enqueue({ id: requestId, taskId, workspace, action }, clock());
      start(job);
      return { deliveryId: job.id, status: job.status };
    },
    delivery(id) {
      const job = jobs.status(id, clock());
      if (!job) throw new Error('The Godot delivery was not found.');
      start(job);
      return { id, status: job.status, answer: job.answer };
    },
    async stop() { await active; }
  };
}

export function createProductionRunner({ openBot, godot }) {
  function requireGodot() {
    if (!godot) throw new StudioError('The local Godot worker is disabled on this host.');
    return godot;
  }

  return {
    async listAgents() {
      const remote = await openBot.listAgents().catch(() => []);
      const agents = Array.isArray(remote) ? remote.filter(item => item?.id !== agent) : [];
      return godot ? [{ id: agent, name: 'Local Godot worker' }, ...agents] : agents;
    },
    validateTask(fields) {
      if (fields.agentId !== agent) return;
      requireGodot();
      if (!actionNames.has(fields.action)) throw new StudioError('Select Build or Test for the local Godot worker.');
    },
    queue(request) {
      return request.agentId === agent ? requireGodot().queue(request) : openBot.queue(request);
    },
    async delivery(agentId, deliveryId) {
      return agentId === agent ? requireGodot().delivery(deliveryId) : openBot.delivery(agentId, deliveryId);
    },
    async pending(agentId) {
      return agentId === agent ? { prompts: [], approvals: [], browserTakeovers: [] } : openBot.pending(agentId);
    },
    async stop() { await godot?.stop(); }
  };
}
