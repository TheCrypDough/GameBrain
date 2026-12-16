import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { inspectGlb } from './glb-model.mjs';

const helper = fileURLToPath(new URL('./blender/export-model.py', import.meta.url));
const execute = promisify(execFile);
export const blenderModelSpecialist = { id: 'gamebrain-blender-model', name: 'Blender Build Specialist', actions: ['build'] };

export function createBlenderModelRunner({ jobs, scratchRoot, libraryFiles, loadSource, loadMotion, executable }) {
  if (executable !== 'blender' && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_BLENDER to blender on PATH or the absolute path to the native executable.');
  }
  const run = (args, timeout, cwd) => execute(executable, args, { timeout, cwd, maxBuffer: 2 * 1024 * 1024, windowsHide: true });

  async function perform(job) {
    const { projectId, source, title, scene, collection, animations, motion } = job.input.blenderModel;
    const pinned = loadSource(projectId, source.version_id);
    if (pinned.sha256 !== source.sha256 || pinned.size !== source.size) throw new Error('The approved Blender source changed.');
    if (motion) {
      const candidate = loadMotion(projectId, motion.source.version_id);
      if (candidate.sha256 !== motion.source.sha256 || candidate.size !== motion.source.size ||
          candidate.frames !== motion.source.frames || candidate.frameTime !== motion.source.frameTime) {
        throw new Error('The approved SOMA motion changed.');
      }
    }
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'model-'));
    try {
      await libraryFiles.stageBlender(source, join(scratch, 'source.blend'));
      if (motion) await libraryFiles.stageBlender(motion.source, join(scratch, 'motion.blend'));
      const request = join(scratch, 'request.json');
      await writeFile(request, JSON.stringify({ scene, collection, animations, motion }), { mode: 0o600 });
      await run(['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
        '--python', helper, '--', request], 180_000, scratch);
      const receipt = JSON.parse(await readFile(join(scratch, 'model.json'), 'utf8'));
      if (motion && !receipt.motion?.name) throw new Error('Blender did not report a baked motion action.');
      const expectedMotion = motion && { name: receipt.motion.name, duration: (motion.source.frames - 1) * motion.source.frameTime };
      const { snapshot, counts } = await libraryFiles.retainGlb(join(scratch, 'model.glb'),
        (handle, size) => inspectGlb(handle, size, expectedMotion));
      const count = `${counts.meshes} ${counts.meshes === 1 ? 'mesh' : 'meshes'} and ${counts.triangles} ${counts.triangles === 1 ? 'triangle' : 'triangles'}`;
      return { status: 'completed', answer: `Exported ${receipt.scene} · ${receipt.collection} from Blender ${receipt.version}. The GLB contains ${count}.`,
        data: { title, source, snapshot, blender: { ...receipt, ...counts, platform: process.platform }, ...(motion && { motion: motion.source }) } };
    } finally {
      await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
    }
  }

  return {
    ...createLocalWorker({ jobs, perform }),
    async ready() {
      const { stdout } = await run(['--version'], 9000);
      return /^Blender \d+\.\d+/mu.test(stdout);
    }
  };
}
