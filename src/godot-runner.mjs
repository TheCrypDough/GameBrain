import { createHash } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGodotDesktopRelease } from './godot-release.mjs';
import { runGodotSmoke } from './godot-smoke.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { releaseManifestText } from './release-artifacts.mjs';
import { regularFile } from './studio-files.mjs';
import { required } from './studio-fields.mjs';

export const godotSpecialist = { id: 'gamebrain-godot', name: 'Local Godot worker', actions: ['test', 'build'] };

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

  return createLocalWorker({ jobs, perform, clock });
}
