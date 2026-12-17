import { Worker } from 'node:worker_threads';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { inspectGlb, readGlbDocument } from '../glb-model.mjs';
import { StudioError } from '../studio-fields.mjs';
import { readVoiceWave } from '../voice-recording.mjs';
import { acting } from './model.mjs';

const run = promisify(execFile);
const busy = new Set();

async function withScratch(kind, work) {
  if (busy.has(kind)) throw new StudioError('Another character ' + kind + ' is running. Try again shortly.', 409);
  busy.add(kind);
  let directory;
  try {
    directory = await mkdtemp(join(tmpdir(), 'gb-character-'));
    return await work(directory);
  } finally {
    busy.delete(kind);
    if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}

// Track the voice envelope in 1/24 second bins. The four-second model loop
// stays fixed. In the player, a line follows its own audio clock.
export function voiceLevels(samples, frames = 96) {
  const rms = Array.from({ length: frames }, (_, frame) => {
    const start = frame * 1000 * 2;
    let sum = 0;
    for (let i = start; i < Math.min(start + 2000, samples.length - 1); i += 2) {
      sum += (samples.readInt16LE(i) / 32768) ** 2;
    }
    return Math.sqrt(sum / 1000);
  });
  const peak = Math.max(...rms);
  if (peak < .001) throw new StudioError('Choose a voice recording with audible speech.');
  const reference = Math.max(peak * .38, rms.slice().sort((a,b) => b-a)[5] ?? peak);
  const raw = rms.map(level => Math.min(1, Math.max(0, level / reference - .037) ** .62));
  return raw.map((level, i) => Math.round(100 * Math.max(level, (raw[i+1] ?? 0)*.46, (raw[i-1] ?? 0)*.37)));
}

async function decode(take, libraryFiles, executable, dialogue) {
  return withScratch(dialogue ? 'dialogue export' : 'voice check', async directory => {
    const path = join(directory, 'voice.bin');
    await libraryFiles.stageAudio(take, path);
    try {
      const { stdout } = await run(executable, ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
        '-f', take.filename.toLowerCase().endsWith('.wav') ? 'wav' : 'mp3', '-i', path, '-map', '0:a:0',
        '-vn', '-ac', '1', '-ar', '24000', '-t', dialogue ? '12.1' : '4', '-f', 's16le', '-'],
      { encoding: 'buffer', cwd: directory, maxBuffer: 600 * 1024, windowsHide: true, timeout: 20000 });
      return stdout;
    } catch (error) {
      if (error instanceof StudioError) throw error;
      throw new StudioError('Could not read this voice recording. Check the pinned audio and FFmpeg.', 409);
    }
  });
}

// Keep the original amplitude tracks for imported voices. A verified timed
// reading also supplies the lip shape at each frame. Mix levels into vowel
// openness while preserving complete closure on p, b and m.
const target = {
  p: [0, 0, 100], f: [4, 12, 102], s: [7, 17, 105],
  n: [11, 34, 99], u: [10, 34, 66], o: [23, 52, 77],
  a: [35, 65, 101], e: [19, 44, 111], '.': [0, 0, 100]
};
export function speechMotion(levels, articulation) {
  if (!articulation) return levels;
  if (typeof articulation !== 'string' || !/^[.pfuosaen]{1,288}$/u.test(articulation)) {
    throw new StudioError('Reopen the original voice take to check its timing.', 409);
  }
  const frames = levels.map((rms, i) => {
    const [rest, strength, width] = target[articulation[i] ?? '.'];
    return [rest + strength * rms / 100, width];
  });
  // Coarticulation anticipates the next vowel. Keep short closures and
  // sustained silence intact instead of smoothing over a full stop.
  const shape = (i, key) => {
    const here = frames[i][key];
    const prior = frames[i-1]?.[key] ?? here;
    const next = frames[i+1]?.[key] ?? here;
    return Math.round(here * .66 + prior * .14 + next * .20);
  };
  return {
    opening: frames.map((value, i) => value[0] === 0 ? 0 : shape(i, 0)),
    width: frames.map((_, i) => shape(i, 1))
  };
}

export async function measureVoice(take, libraryFiles, executable) {
  return speechMotion(voiceLevels(await decode(take, libraryFiles, executable, false)), take.articulation);
}

// Never carry a source container, tags, cover art or extra streams into the
// player. Decode slightly past the limit to reject, not cut off, a long line.
export async function dialogueWave(take, libraryFiles, executable) {
  const pcm = await decode(take, libraryFiles, executable, true);
  if (pcm.length < 4800 || pcm.length > 12 * 48000) {
    throw new StudioError('Choose a recording between 0.1 and 12 seconds for each spoken line.');
  }
  const bytes = cleanWave(pcm);
  readVoiceWave(bytes);
  return { bytes, levels: speechMotion(voiceLevels(pcm, Math.ceil(pcm.length / 2000)), take.articulation) };
}

// Match the four seconds used to animate this GLB, even on a longer reading.
export async function portraitWave(take, libraryFiles, executable) {
  const pcm = await decode(take, libraryFiles, executable, false);
  if (!pcm.length || pcm.length > 4 * 48000 || pcm.length % 2) throw new StudioError('Check the saved recording.', 409);
  return cleanWave(pcm);
}

function cleanWave(pcm) {
  const bytes = Buffer.alloc(44 + pcm.length);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(24000, 24); bytes.writeUInt32LE(48000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(pcm.length, 40);
  pcm.copy(bytes, 44);
  return bytes;
}

export async function exportPortrait(look, pose, voice) {
  const bytes = await new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./export.mjs', import.meta.url), { workerData: { look, pose, voice }, execArgv: [] });
    const timer = setTimeout(() => { void worker.terminate(); }, 30000);
    let output;
    worker.once('message', value => { output = value; });
    worker.once('error', reject);
    worker.once('exit', status => {
      clearTimeout(timer);
      if (status || !output) reject(new Error('Character export failed.'));
      else resolve(Buffer.from(output));
    });
  });
  const counts = await inspectGlb(bytes, bytes.length);
  const glb = await readGlbDocument(bytes, bytes.length);
  const animation = glb.animations?.[0];
  const expected = voice?.width ? 8 : voice ? 7 : 4;
  if (counts.animations !== 1 || animation.name !== acting[pose][0] || animation.channels.length !== expected ||
      animation.samplers.some(({ input }) => glb.accessors[input].max[0] !== 4)) {
    throw new Error('Character animation does not match the take.');
  }
  return { counts, bytes };
}

export async function buildPortrait({ plan, take }, { libraryFiles, runner }, retain) {
  return withScratch('export', async directory => {
    const { look, pose, blender } = plan;
    if (blender && !runner.portraitScene) throw new StudioError('Set up local Blender to include the scene.', 409);
    if (take && !runner.measureVoice) throw new StudioError('Set up FFmpeg to use voice timing.', 409);
    const levels = take ? await runner.measureVoice(take) : null;
    try {
      const { counts, bytes } = await exportPortrait(look, pose, levels);
      const primary = { path: join(directory, 'actor.glb'), filename: 'actor.glb' };
      await writeFile(primary.path, bytes, { mode: 0o600, flag: 'wx' });
      const companion = blender ? { path: join(directory, 'screen-test.blend'), filename: 'screen-test.blend' } : null;
      const blenderVersion = blender ? await runner.portraitScene(directory, companion.path, [primary.path, companion.path]) : null;
      return await libraryFiles.retainFilePair(primary, companion,
        (model, scene) => retain({ model, scene, blenderVersion, counts, levels }));
    } catch (error) {
      if (error instanceof StudioError) throw error;
      throw new StudioError('The model or screen test could not be saved. Check the local tools and Library.', 409);
    }
  });
}
