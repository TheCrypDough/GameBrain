import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { readChunks, regularFile } from './studio-files.mjs';

export const soundSpecialist = { id: 'gamebrain-earshot', name: 'Sound Effects Designer (Earshot)', actions: ['render'] };
export const soundPromptLimit = 240;
const filename = 'cue.wav';
const waveLimit = 44 + 12 * 48000 * 6;
const version = 'earshot 1.0.0';
const design = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}(?:\/[a-zA-Z0-9_-]{1,48}){0,2}$/u;

function validate(cue) {
  if (!cue || cue.tool !== version || required(cue.title, 'Cue name', 90) !== cue.title ||
      required(cue.prompt, 'Sound description', soundPromptLimit) !== cue.prompt ||
      /[\x00-\x1f\x7f]/u.test(cue.title + cue.prompt) ||
      !Number.isSafeInteger(cue.durationMs) || cue.durationMs < 100 || cue.durationMs > 10000 ||
      !Number.isSafeInteger(cue.seed) || cue.seed < 0 || cue.seed > 999999) {
    throw new StudioError('Use one sound description, a length of 0.1 to 10 seconds and a seed from 0 to 999999.', 409);
  }
}

export function draftEarshotCue(input) {
  const seconds = required(input.seconds, 'Requested duration', 6);
  const seed = required(input.seed, 'Seed', 6);
  if (!/^(?:[0-9]|10)(?:\.[0-9]{1,3})?$/u.test(seconds) || !/^\d+$/u.test(seed)) {
    throw new StudioError('Enter seconds with up to three decimal places and a whole number for the seed.');
  }
  const cue = { title: required(input.title, 'Cue name', 90), tool: version,
    prompt: required(input.prompt, 'Sound description', soundPromptLimit), seed: Number(seed),
    durationMs: Math.round(Number(seconds) * 1000) };
  validate(cue);
  return cue;
}

// Accept the single stereo PCM layout written by the reviewed CLI. Derive
// duration and levels from the same buffer that becomes the private preview.
export function measureEarshotCue(bytes) {
  if (bytes.length <= 44 || bytes.length > waveLimit || (bytes.length - 44) % 6 ||
      bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      bytes.toString('latin1', 8, 16) !== 'WAVEfmt ' || bytes.readUInt32LE(16) !== 16 ||
      bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(22) !== 2 ||
      bytes.readUInt32LE(24) !== 48000 || bytes.readUInt32LE(28) !== 288000 ||
      bytes.readUInt16LE(32) !== 6 || bytes.readUInt16LE(34) !== 24 ||
      bytes.toString('latin1', 36, 40) !== 'data' || bytes.readUInt32LE(40) !== bytes.length - 44) {
    throw new Error('The cue must be a complete stereo 48 kHz, 24-bit PCM WAV of up to 12 seconds.');
  }
  let peak = 0;
  let peakFrame = 0;
  for (let index = 44; index < bytes.length; index += 3) {
    const magnitude = Math.abs(bytes.readIntLE(index, 3));
    if (magnitude > peak) {
      peak = magnitude;
      peakFrame = Math.floor((index - 44) / 6);
    }
  }
  if (!peak || peak >= 8388607) throw new Error('The WAV is silent or hits full scale. Try a different description or seed.');
  return { durationSeconds: (bytes.length - 44) / 288000, peakSeconds: peakFrame / 48000,
    peakDbfs: Number((20 * Math.log10(peak / 8388608)).toFixed(2)) };
}

function describe(result, cue, measured) {
  const take = result?.takes?.[0];
  // Earshot 1.0.0 omits this member when no options are listed as ignored.
  // A note can still ring longer than requested. Always use the WAV duration.
  const ignored = take?.ignored === undefined ? [] : take.ignored;
  if (!Array.isArray(result?.takes) || result.takes.length !== 1 || !Array.isArray(result.files) ||
      result.files.length !== 1 || result.files[0] !== filename || take?.file !== filename ||
      !Number.isFinite(take.dur_s) || Math.abs(take.dur_s - measured.durationSeconds) > 0.001 ||
      take.seed !== cue.seed || typeof result.sound !== 'string' || !design.test(result.sound) || take.id !== result.sound ||
      !Array.isArray(result.why) || !Array.isArray(result.unknown) || !Array.isArray(result.not_in_sound) ||
      !Array.isArray(ignored) || !ignored.every(key => typeof key === 'string') || typeof take.checks?.ok !== 'boolean') {
    throw new Error('The Earshot report did not match the requested take and WAV.');
  }
  // Forward only words from the creator's brief. Never echo raw stdout,
  // explanations, filenames, environment, paths or tool errors into the room.
  const phrase = cue.prompt.toLowerCase();
  const missing = [...new Set([...result.unknown, ...result.not_in_sound].filter(word =>
    typeof word === 'string' && word.trim() && phrase.includes(word.toLowerCase())))].slice(0, 12);
  return { sound: result.sound, approximate: !result.why.length, missing, checksPassed: take.checks.ok,
    durationIgnored: ignored.includes('dur'), ...measured };
}

function workerEnvironment() {
  // Keep provider credentials and Studio settings out of this local process.
  const env = Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'LANG']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]));
  return { ...env, PYTHONUTF8: '1', PYTHONNOUSERSITE: '1', OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' };
}

export async function readEarshotWave(path) {
  let bytes;
  try {
    const { handle, info } = await regularFile(path);
    try {
      if (info.size <= 44 || info.size > waveLimit || info.nlink !== 1) throw new Error();
      const chunks = [];
      for await (const chunk of readChunks(handle, 0, info.size - 1)) chunks.push(chunk);
      bytes = Buffer.concat(chunks);
    } finally { await handle.close(); }
  } catch {
    throw new Error('Earshot could not return one short WAV and its report. Try a simpler sound or check the local installation.');
  }
  return { bytes, levels: measureEarshotCue(bytes) };
}

export function createEarshotRunner({ jobs, scratchRoot, reviewMedia, executable, execute = promisify(execFile) }) {
  if (!isAbsolute(executable)) throw new Error('Set GAMEBRAIN_EARSHOT to an absolute executable path.');
  const options = { windowsHide: true, maxBuffer: 65536, env: workerEnvironment() };
  async function ready() {
    try {
      const { stdout } = await execute(executable, ['--version'], { ...options, timeout: 5000 });
      return stdout.trim() === version;
    } catch { return false; }
  }

  async function perform(job) {
    const cue = job.input.soundCue;
    validate(cue);
    if (!await ready()) throw new Error('Check the local Earshot 1.0.0 installation and draft the cue again.');
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const cwd = await mkdtemp(join(scratchRoot, 'earshot-'));
    try {
      let result;
      try {
        const { stdout } = await execute(executable, ['make', '-o', filename, '--seed', String(cue.seed),
          '--dur', String(cue.durationMs / 1000), '--threads', '1', '--json', '--', cue.prompt],
        { ...options, cwd, timeout: 90000 });
        result = JSON.parse(stdout);
        const files = await readdir(cwd);
        if (files.length !== 1 || files[0] !== filename) throw new Error();
      } catch {
        throw new Error('Earshot could not return one short WAV and its report. Try a simpler sound or check the local installation.');
      }
      const { bytes, levels } = await readEarshotWave(join(cwd, filename));
      const details = describe(result, cue, levels);
      const audio = await reviewMedia.retainWave(bytes);
      return { status: 'completed', data: { ...cue, ...details, audio },
        answer: `Rendered ${details.sound} locally · ${details.durationSeconds.toFixed(3)} s · ${details.peakDbfs} dBFS. Listen before pinning.${details.approximate || details.missing.length ? ' Check the match against your brief.' : ''}` };
    } finally { await rm(cwd, { recursive: true, force: true }); }
  }
  return { ...createLocalWorker({ jobs, perform }), draft: draftEarshotCue, validate, ready };
}
