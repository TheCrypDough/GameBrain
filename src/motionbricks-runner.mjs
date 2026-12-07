import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { createSomaBaker, somaByteLimit, somaMotion } from './soma-motion.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

const invoke = promisify(execFile);
const bridge = fileURLToPath(new URL('./motionbricks-transition.py', import.meta.url));
export const motionbricksModel = 'MotionBricks SOMA N1 FP16';
export const motionbricksSpecialist = { id: 'gamebrain-motionbricks', name: 'MotionBricks Transition Specialist', actions: ['build'] };
const window = 3 / 30;

function poseWindow(clip, seconds, side) {
  if (!clip || !Number.isFinite(clip.frameTime) || clip.frameTime <= 0 ||
      !Number.isSafeInteger(clip.frames) || !Number.isFinite(seconds) || seconds < 0 ||
      (side === 'start' && seconds < window) ||
      seconds + (side === 'target' ? window : 0) > (clip.frames - 1) * clip.frameTime + 0.000001) {
    const label = side === 'start' ? 'Start time needs the preceding 0.1 seconds of motion.' : 'Target time needs the following 0.1 seconds of motion.';
    throw new StudioError(label, 409);
  }
  return { clip: { ...clip }, seconds };
}

function seconds(value) {
  if (typeof value !== 'string' || !/^\d{1,5}(?:\.\d{1,3})?$/u.test(value.trim())) {
    throw new StudioError('Enter an exact time in seconds with up to three decimal places.');
  }
  return Number(value);
}

export function motionbricksDraft(projectId, fields, loadClip) {
  return { projectId, model: motionbricksModel, title: required(fields.title, 'Transition title', 100),
    start: poseWindow(loadClip(projectId, fields.startClip), seconds(fields.startSeconds), 'start'),
    target: poseWindow(loadClip(projectId, fields.targetClip), seconds(fields.targetSeconds), 'target') };
}

function sourceNotes(clips, field, max) {
  const notes = [...new Set(clips.map(clip => clip[field]).filter(Boolean))].join(' · ');
  return notes.length <= max ? notes : 'See both source BVH versions linked from the MotionBricks mission.';
}

export function createMotionBricksRunner({ jobs, libraryFiles, python, blender, scratchRoot, cache, loadClip, execute = invoke }) {
  if (![python, cache].every(path => typeof path === 'string' && isAbsolute(path))) {
    throw new Error('Set GAMEBRAIN_MOTIONBRICKS_PYTHON to the absolute path of the installed MotionBricks interpreter.');
  }
  const bake = createSomaBaker(blender);
  const env = { ...process.env, WARP_CACHE_PATH: join(cache, 'warp') };
  function run(args, cwd, timeout) {
    return execute(python, ['-I', '-B', bridge, '--cache', cache, ...args],
      { cwd, env, timeout, windowsHide: true, maxBuffer: 1024 * 1024 });
  }
  let probing;

  function validate(input) {
    if (input?.model !== motionbricksModel || typeof input.projectId !== 'string' || !input.start?.clip?.scene_id || !input.target?.clip?.scene_id) {
      throw new StudioError('Draft a transition from two SOMA poses in Motion capture.', 409);
    }
    poseWindow(input.start.clip, input.start.seconds, 'start');
    poseWindow(input.target.clip, input.target.seconds, 'target');
  }

  function currentClip(projectId, reviewed) {
    const current = loadClip(projectId, reviewed.scene_id);
    if (current.version_id !== reviewed.version_id || current.sha256 !== reviewed.sha256 || current.size !== reviewed.size ||
        current.frameTime !== reviewed.frameTime || current.frames !== reviewed.frames) {
      throw new StudioError('The selected pose no longer matches its reviewed BVH version.', 409);
    }
    return current;
  }

  async function perform(job) {
    const input = job.input.motionbricksTransition;
    validate(input);
    const startClip = currentClip(input.projectId, input.start.clip);
    const targetClip = currentClip(input.projectId, input.target.clip);
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'motionbricks-'));
    try {
      const start = join(scratch, 'start.bvh');
      const target = input.start.clip.version_id === input.target.clip.version_id ? start : join(scratch, 'target.bvh');
      const output = join(scratch, 'transition.bvh');
      await libraryFiles.stageSomaBvh(startClip, start);
      if (target !== start) await libraryFiles.stageSomaBvh(targetClip, target);
      try {
        await run(['--start', start, '--start-seconds', String(input.start.seconds), '--target', target,
          '--target-seconds', String(input.target.seconds), '--output', output], scratch, 15 * 60_000);
      } catch (error) {
        if (error.code === 'ENOENT') throw new Error('The configured MotionBricks Python interpreter is unavailable.');
        if (error.killed) throw new Error('MotionBricks reached the local generation time limit.');
        throw new Error('MotionBricks did not generate a transition. Check the NVIDIA runtime, SOMA model, and pose hierarchy.');
      }
      const { handle, info } = await regularFile(output);
      let bytes;
      try {
        if (!info.size || info.size > somaByteLimit) throw new Error('MotionBricks did not return a BVH within the Studio size limit.');
        bytes = Buffer.alloc(info.size);
        if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw new Error('MotionBricks returned an incomplete BVH.');
      } finally { await handle.close(); }
      const motion = somaMotion(bytes);
      if (motion.frames < 18 || motion.frames > 58 || (motion.frames - 18) % 4 ||
          motion.joints !== 78 || Math.abs(1 / motion.seconds - 30) > 0.01) {
        throw new Error('Expected a valid 30 fps MotionBricks transition with the full SOMA hierarchy.');
      }
      const verified = join(scratch, 'verified.bvh');
      await writeFile(verified, bytes, { mode: 0o600 });
      const { scene, receipt } = await bake(scratch, verified, motion);
      const files = await libraryFiles.retainFilePair(scene, { path: verified, filename: 'motionbricks-transition.bvh' },
        (blend, bvh) => ({ versionId: blend.id, blend, bvh }));
      const provenance = { credit: sourceNotes([startClip, targetClip], 'credit', 200), rights: sourceNotes([startClip, targetClip], 'rights', 400) };
      return { status: 'completed', answer: `Generated a verified ${receipt.frames}-frame SOMA transition with a Blender action.`,
        data: { title: input.title, model: input.model, blender: receipt, blend: files.blend, bvh: files.bvh, provenance } };
    } finally {
      await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
    }
  }

  return {
    ...createLocalWorker({ jobs, perform }), validate,
    ready() {
      probing ??= run(['--check'], undefined, 20_000)
        .then(({ stdout }) => stdout.includes('GameBrain MotionBricks SOMA N1 FP16'), () => false)
        .then(ready => { if (!ready) probing = undefined; return ready; });
      return probing;
    }
  };
}
