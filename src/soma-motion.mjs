import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blenderSceneWriter } from './blender-scene.mjs';
import { readMultipartForm } from './multipart-form.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const somaTools = { kimodo: 'Kimodo', motionbricks: 'MotionBricks' };
const script = fileURLToPath(new URL('./blender/import-soma-motion.py', import.meta.url));
export const somaByteLimit = 12 * 1024 * 1024;
const sampleLimit = 1_200_000;
const acceptedFields = new Set(['clip', 'tool', 'title', 'credit', 'rights']);
const bvhChannels = new Set(['Xposition', 'Yposition', 'Zposition', 'Xrotation', 'Yrotation', 'Zrotation']);
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu;
const invalid = () => new StudioError('Choose a complete SOMA BVH file exported in centimeters.');
const tooLarge = () => new StudioError('SOMA motion imports support files up to 12 MiB and 1.2 million channel samples.', 413);

function hierarchy(header) {
  if (header.length > 256 * 1024) throw tooLarge();
  const tokens = header.match(/[{}]|[^\s{}]+/gu) ?? [];
  const names = new Set();
  let at = 0;
  let channels = 0;
  const take = () => tokens[at++];
  const expect = token => { if (take() !== token) throw invalid(); };
  const offset = () => {
    expect('OFFSET');
    for (let axis = 0; axis < 3; axis++) if (!coordinate(take())) throw invalid();
  };

  function joint(parent) {
    const name = take();
    if (!/^[A-Za-z0-9_.:-]{1,60}$/u.test(name ?? '') || names.size >= 160 || names.has(name)) throw invalid();
    if (!parent && name !== 'Root') throw invalid();
    names.add(name);
    expect('{');
    offset();
    expect('CHANNELS');
    const count = take();
    if (count !== '3' && count !== '6') throw invalid();
    const labels = new Set();
    for (let index = 0; index < Number(count); index++) {
      const label = take();
      if (!bvhChannels.has(label) || labels.has(label)) throw invalid();
      labels.add(label);
    }
    if (!['Xrotation', 'Yrotation', 'Zrotation'].every(label => labels.has(label))) throw invalid();
    channels += labels.size;
    while (tokens[at] === 'JOINT') {
      take();
      joint(name);
    }
    if (tokens[at] === 'End') {
      take();
      expect('Site');
      expect('{');
      offset();
      expect('}');
    }
    expect('}');
  }

  expect('HIERARCHY');
  expect('ROOT');
  joint(null);
  if (at !== tokens.length || !names.has('Hips')) throw invalid();
  return { joints: names.size, channels };
}

function coordinate(value) {
  return decimal.test(value ?? '') && Math.abs(Number(value)) <= 1e9;
}

export function somaMotion(bytes) {
  if (bytes.length > somaByteLimit) throw tooLarge();
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw invalid(); }
  const motion = /^MOTION[\t ]*\r?\n[\t ]*Frames:[\t ]*(\d+)[\t ]*\r?\n[\t ]*Frame[\t ]+Time:[\t ]*(\S+)[\t ]*\r?\n/mu.exec(text);
  if (!motion) throw invalid();
  const { joints, channels } = hierarchy(text.slice(0, motion.index));
  const frames = Number(motion[1]);
  const seconds = Number(motion[2]);
  if (!Number.isSafeInteger(frames) || frames < 1 || !decimal.test(motion[2]) || seconds < 1 / 241 || seconds > 1) throw invalid();
  if (frames * channels > sampleLimit) throw tooLarge();

  let received = 0;
  for (const row of text.slice(motion.index + motion[0].length).trim().split(/\r?\n/u)) {
    const values = row.trim().split(/[\t ]+/u);
    if (++received > frames || values.length !== channels || !values.every(coordinate)) throw invalid();
  }
  if (received !== frames) throw invalid();
  return { frames, joints, seconds };
}

export function createSomaBaker(executable) {
  const writeScene = blenderSceneWriter(executable, script);
  return async (scratch, source, info) => {
    const path = join(scratch, 'soma-motion.blend');
    let version;
    try {
      version = await writeScene(scratch, path, [source, path, String(info.frames), String(info.joints), String(info.seconds)]);
    } catch (error) {
      if (error.code === 'ENOENT') throw new StudioError('Configure native Blender on the Studio host to import SOMA motion.', 409);
      throw new StudioError('Blender could not create an animated armature from the BVH clip.', 422);
    }
    return { scene: { path, filename: 'soma-motion.blend' }, receipt: { ...info, version } };
  };
}

export function createSomaIntake({ scratchRoot, executable }) {
  const bake = createSomaBaker(executable);
  let busy = false;
  return async (request, retain) => {
    if (busy) {
      request.resume();
      throw new StudioError('A motion import is already running. Retry after it finishes.', 409);
    }
    busy = true;
    let scratch;
    try {
      const form = await readMultipartForm(request, { fileLimit: somaByteLimit, wrongForm: invalid().message,
        tooLarge: tooLarge().message, unreadable: invalid().message });
      for (const [key] of form) {
        if (!acceptedFields.has(key) || form.getAll(key).length !== 1) throw invalid();
      }
      const clip = form.get('clip');
      if (!(clip instanceof File) || !/\.bvh$/iu.test(clip.name) || clip.name.startsWith('.') || clip.name.length > 180 ||
          /[\\/:<>"|?*\u0000-\u001f\u007f]/u.test(clip.name)) throw invalid();
      const input = { tool: choice(form.get('tool'), somaTools, 'motion source'), title: required(form.get('title'), 'Motion title', 100) };
      for (const [key, limit] of [['credit', 200], ['rights', 400]]) {
        const value = form.get(key);
        if (value instanceof File) throw invalid();
        if (value?.trim()) input[key] = required(value, key === 'credit' ? 'Credit' : 'Usage rights', limit);
      }
      const bytes = Buffer.from(await clip.arrayBuffer());
      const info = somaMotion(bytes);
      await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
      scratch = await mkdtemp(join(scratchRoot, 'soma-'));
      const source = join(scratch, 'motion.bvh');
      await writeFile(source, bytes, { mode: 0o600 });
      const { scene, receipt } = await bake(scratch, source, info);
      return await retain(input, scene, { path: source, filename: clip.name }, receipt);
    } finally {
      try { if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }); }
      finally { busy = false; if (!request.complete) request.resume(); }
    }
  };
}
