import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { createSomaBaker, somaByteLimit, somaMotion } from './soma-motion.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

const invoke = promisify(execFile);
export const kimodoModel = 'Kimodo-SOMA-RP-v1.2';
export const kimodoPromptLimit = 1200;
export const kimodoSpecialist = { id: 'gamebrain-kimodo', name: 'Kimodo Motion Specialist', actions: ['build'] };

export function kimodoDraft(input = {}) {
  const title = required(input.title, 'Motion title', 100);
  const prompt = required(input.prompt, 'Motion prompt', kimodoPromptLimit);
  const beats = prompt.split('.').map(text => text.trim()).filter(Boolean).length;
  if (!beats || beats > 6 || prompt.includes('\0')) throw new StudioError('Enter one to six motion beats separated by periods.');
  const durations = required(input.durations, 'Motion durations', 50).split(/\s+/u);
  if ((durations.length !== 1 && durations.length !== beats) || durations.some(value =>
    !/^\d{1,2}(?:\.\d{1,3})?$/u.test(value) || Number(value) < 0.5 || Number(value) > 10)) {
    throw new StudioError('Enter one duration for every beat, or one shared duration, in seconds from 0.5 to 10.');
  }
  const total = durations.length === 1 ? Number(durations[0]) * beats : durations.reduce((sum, value) => sum + Number(value), 0);
  if (total > 20) throw new StudioError('Keep each motion generation to 20 seconds or less.');
  const frames = durations.length === 1 ? Math.floor(Number(durations[0]) * 30) * beats
    : durations.reduce((sum, value) => sum + Math.floor(Number(value) * 30), 0);
  const seed = typeof input.seed === 'string' ? input.seed.trim() : '';
  if (!/^\d{1,10}$/u.test(seed) || Number(seed) > 4_294_967_295) throw new StudioError('Choose an integer seed from 0 to 4294967295.');
  return { title, prompt, durations: durations.map(value => String(Number(value))).join(' '), seed: String(Number(seed)), model: kimodoModel, frames };
}

export function createKimodoRunner({ jobs, libraryFiles, executable, blender, scratchRoot, execute = invoke }) {
  if (executable !== 'kimodo_gen' && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_KIMODO to kimodo_gen on PATH or the absolute path to the installed executable.');
  }
  const bake = createSomaBaker(blender);
  // Use the installed text encoder and Hugging Face cache during both probing and generation.
  const env = { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', TEXT_ENCODER_MODE: 'local' };
  const run = (args, cwd, timeout) => execute(executable, args, { cwd, env, timeout, windowsHide: true, maxBuffer: 1024 * 1024 });
  let probe;

  function validate(input) {
    if (input?.model !== kimodoModel) throw new StudioError('Draft this task from the Kimodo form in Motion capture.');
    const draft = kimodoDraft(input);
    if (input.frames !== draft.frames) throw new StudioError('The motion frame count does not match its reviewed durations.');
    return draft;
  }

  async function perform(job) {
    const input = validate(job.input.kimodoMotion);
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'kimodo-'));
    try {
      try {
        await run(['--model', input.model, '--duration', input.durations, '--seed', input.seed, '--num_samples', '1',
          '--output', 'motion', '--bvh', '--bvh_standard_tpose', '--', input.prompt], scratch, 12 * 60_000);
      } catch (error) {
        if (error.code === 'ENOENT') throw new Error('The configured Kimodo executable is unavailable.');
        if (error.killed) throw new Error('Kimodo did not finish within the local generation time limit.');
        throw new Error('Kimodo could not generate motion. Check the local runtime, checkpoint and text encoder cache.');
      }
      const { handle, info: snapshot } = await regularFile(join(scratch, 'motion.bvh'))
        .catch(() => { throw new Error('Kimodo did not produce a regular BVH file.'); });
      let bytes;
      try {
        if (!snapshot.size || snapshot.size > somaByteLimit) throw new Error('Kimodo did not produce a BVH within the Studio size limit.');
        bytes = Buffer.alloc(snapshot.size);
        if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw new Error('Kimodo produced an incomplete BVH.');
      } finally { await handle.close(); }
      const info = somaMotion(bytes);
      if (info.frames !== input.frames || info.joints !== 78 || Math.abs(1 / info.seconds - 30) > 0.01) {
        throw new Error(`Expected ${input.frames} frames of 30 fps SOMA motion with 77 joints and its root wrapper.`);
      }
      const source = join(scratch, 'verified-motion.bvh');
      await writeFile(source, bytes, { mode: 0o600 });
      const { scene, receipt } = await bake(scratch, source, info);
      const files = await libraryFiles.retainFilePair(scene, { path: source, filename: 'kimodo-motion.bvh' },
        (blend, bvh) => ({ versionId: blend.id, blend, bvh }));
      return { status: 'completed', answer: `Generated a checked SOMA clip with ${receipt.frames} frames and a Blender action.`,
        data: { title: input.title, model: input.model, seed: input.seed, blender: receipt, blend: files.blend, bvh: files.bvh } };
    } finally {
      await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
    }
  }

  return {
    ...createLocalWorker({ jobs, perform }),
    validate,
    ready() {
      probe ??= run(['--help'], undefined, 20_000).then(({ stdout }) => {
        const supported = ['--seed', '--bvh_standard_tpose'].every(option => stdout.includes(option));
        if (!supported) probe = undefined;
        return supported;
      }, error => {
        probe = undefined;
        throw error;
      });
      return probe;
    }
  };
}
