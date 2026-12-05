import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { inspectGlb } from './glb-model.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { readProviderKey } from './studio-files.mjs';

export const tripoSpecialist = { id: 'gamebrain-tripo', name: '3D Model Generation Specialist (Tripo)', actions: ['build'] };
export const tripoModelVersion = 'v3.5-20261108';
export const tripoPromptLimit = 1024;
export const tripoFaceLimits = { 20000: '20,000 · Web and mobile', 50000: '50,000 · General game asset', 100000: '100,000 · Detailed prop' };
const apiOrigin = 'https://openapi.tripo3d.ai';
const taskId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const waitLimit = 15 * 60_000;

async function* limitedBody(stream, limit) {
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    if (bytes > limit) throw new StudioError('Tripo output exceeded the Studio size limit.');
    yield chunk;
  }
}

export function createTripoRunner({ jobs, scratchRoot, libraryFiles, keyFile, request = fetch, clock = Date.now }) {
  if (!keyFile || !isAbsolute(keyFile)) throw new Error('Set GAMEBRAIN_TRIPO_KEY_FILE to an absolute path.');

  async function api(path, key, body) {
    const response = await request(apiOrigin + path, { method: body ? 'POST' : 'GET', redirect: 'error',
      signal: AbortSignal.timeout(20_000), headers: { Authorization: 'Bearer ' + key, Accept: 'application/json',
        ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error('Tripo API request failed.');
    }
    const chunks = [];
    for await (const chunk of limitedBody(response.body, 128 * 1024)) chunks.push(chunk);
    const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (result?.code !== 0 || !result.data) throw new Error('Tripo API did not return a task receipt.');
    return result.data;
  }

  function validate(model) {
    if (model?.version !== tripoModelVersion || typeof model.prompt !== 'string' || !model.prompt.trim()
        || model.prompt.length > tripoPromptLimit || /\0/u.test(model.prompt) || !Object.hasOwn(tripoFaceLimits, model.faceLimit)) {
      throw new StudioError('Draft a Tripo model with a prompt and a supported face count in Content Studio.', 409);
    }
  }

  async function submit(model) {
    const key = await readProviderKey(keyFile, 'Tripo');
    try {
      const result = await api('/v3/generation/text-to-model', key, { prompt: model.prompt, model: model.version,
        face_limit: Number(model.faceLimit), texture: true, pbr: true, texture_quality: 'standard' });
      if (!taskId.test(result.task_id ?? '')) throw new Error();
      return { status: 'queued', answer: null, data: { tripoTask: { id: result.task_id, submittedAt: clock() } } };
    } catch {
      throw new Error('Tripo returned no usable generation receipt. Check Tripo usage before approving another request.');
    }
  }

  async function retainResult(value) {
    const url = typeof value === 'string' && value.length <= 8192 ? URL.parse(value) : null;
    if (url?.origin !== 'https://cdn.tripo3d.ai' || url.username || url.password || url.hash || !/\.glb$/iu.test(url.pathname)) {
      throw new StudioError('Tripo did not return a GLB on its documented asset host.');
    }
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'tripo-'));
    try {
      const response = await request(url.href, { method: 'GET', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(45_000) });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error('The Tripo GLB download failed.');
      }
      const file = join(scratch, 'model.glb');
      await pipeline(limitedBody(response.body, 512 * 1024 * 1024), createWriteStream(file, { flags: 'wx', mode: 0o600 }));
      try {
        return await libraryFiles.retainGlb(file, inspectGlb);
      } catch {
        throw new StudioError('The Tripo download did not pass the self-contained GLB check.');
      }
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  async function perform(job) {
    const model = job.input.tripoModel;
    validate(model);
    if (job.result === null) return submit(model);
    const { tripoTask } = JSON.parse(job.result);
    if (!taskId.test(tripoTask?.id ?? '') || !Number.isSafeInteger(tripoTask.submittedAt)) {
      throw new Error('The saved Tripo task could not be recovered. Check Tripo usage before approving a replacement.');
    }
    const pending = { status: 'queued', answer: null, data: { tripoTask } };
    const failed = reason => ({ status: 'failed', answer: reason + ' Tripo task ' + tripoTask.id + '.', data: { tripoTask } });
    if (clock() - tripoTask.submittedAt >= waitLimit) return failed('Studio stopped polling after 15 minutes. Check the existing task in Tripo.');
    try {
      const key = await readProviderKey(keyFile, 'Tripo');
      const result = await api('/v3/tasks/' + tripoTask.id, key);
      if (result.task_id !== tripoTask.id || result.type !== 'text_to_model') return failed('Tripo returned a different task.');
      if (['failed', 'cancelled', 'banned', 'expired'].includes(result.status) || result.files_expired === true) {
        return failed('Tripo did not produce an available GLB.');
      }
      if (result.status !== 'success') return pending;
      const { snapshot, counts } = await retainResult(result.output?.model_url);
      const credits = Number.isFinite(result.credits_consumed) && result.credits_consumed >= 0 ? result.credits_consumed : null;
      const answer = 'Tripo generated a verified GLB with ' + counts.triangles + ' triangles and ' + counts.materials + ' materials.';
      return { status: 'completed', answer, data: { tripoTask, credits, snapshot, counts, title: model.title, version: model.version } };
    } catch (error) {
      return error instanceof StudioError ? failed(error.message) : pending;
    }
  }

  return {
    ...createLocalWorker({ jobs, perform, clock }), validate,
    ready: () => readProviderKey(keyFile, 'Tripo').then(() => true, () => false),
    draft(input) {
      const model = { title: required(input.title, 'Model title', 100), version: tripoModelVersion,
        prompt: required(input.prompt, 'Model prompt', tripoPromptLimit), faceLimit: input.faceLimit };
      validate(model);
      return model;
    }
  };
}
