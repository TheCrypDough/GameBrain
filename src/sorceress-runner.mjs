import { isAbsolute } from 'node:path';
import { createLocalWorker } from './local-worker.mjs';
import { limitedBody, providerJson } from './provider-http.mjs';
import { maxInspectionImageBytes } from './raster-image.mjs';
import { required, choice, StudioError } from './studio-fields.mjs';
import { readProviderKey } from './studio-files.mjs';

export const sorceressSpecialist = { id: 'gamebrain-sorceress', name: 'Concept Art Specialist (Sorceress)', actions: ['build'] };
export const sorceressImageModel = 'z-image';
export const sorceressPromptLimit = 2000;
export const sorceressRatios = { '1:1': 'Square · 1:1', '4:3': 'Landscape · 4:3', '3:4': 'Portrait · 3:4',
  '16:9': 'Wide · 16:9', '9:16': 'Vertical · 9:16' };

const apiOrigin = 'https://sorceress.games';
const jobId = /^[A-Za-z0-9_-]{1,128}$/u;
const terminal = new Set(['failed', 'canceled', 'cancelled', 'expired']);
const waitLimit = 15 * 60_000;

export function createSorceressRunner({ jobs, libraryFiles, keyFile, mediaOrigin = apiOrigin, request = fetch, clock = Date.now }) {
  if (!keyFile || !isAbsolute(keyFile)) throw new Error('Set GAMEBRAIN_SORCERESS_KEY_FILE to an absolute path.');
  const assetOrigin = URL.parse(mediaOrigin);
  if (assetOrigin?.protocol !== 'https:' || ![assetOrigin.origin, assetOrigin.origin + '/'].includes(mediaOrigin)) {
    throw new Error('Set GAMEBRAIN_SORCERESS_MEDIA_ORIGIN to the exact HTTPS image origin.');
  }
  const mediaOrigins = new Set([apiOrigin, assetOrigin.origin]);
  const key = () => readProviderKey(keyFile, 'Sorceress');

  async function api(path, { credential, body, limit } = {}) {
    const response = await request(apiOrigin + path, { method: body ? 'POST' : 'GET', redirect: 'error',
      signal: AbortSignal.timeout(20_000), headers: { Accept: 'application/json',
        ...(credential && { Authorization: 'Bearer ' + credential }), ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body) });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      if ([401, 402, 403, 404].includes(response.status)) throw new StudioError('Sorceress did not allow this request.');
      throw new Error('The Sorceress API request could not be completed.');
    }
    return providerJson(response.body, 'Sorceress', limit);
  }

  async function quote(ratio) {
    const data = await api('/api/v1/models', { limit: 2 * 1024 * 1024 })
      .catch(() => { throw new StudioError('The current Sorceress image quote is unavailable.', 409); });
    const entry = Array.isArray(data?.models) && data.models.find(item => item?.modelKey === sorceressImageModel);
    if (entry?.availability !== 'api' || entry.toolId !== 'image_generate' || entry.priceSource !== 'sorceress' ||
        !Number.isSafeInteger(entry.credits) || entry.credits < 1 || entry.modelOptions?.credits !== entry.credits ||
        !Array.isArray(entry.modelOptions.aspectRatios) || !entry.modelOptions.aspectRatios.includes(ratio) ||
        !Array.isArray(entry.modelOptions.pricing) || entry.modelOptions.pricing.length !== 0) {
      throw new StudioError('Sorceress no longer advertises this image format and a fixed credit quote.', 409);
    }
    return entry.credits;
  }

  function validate(image) {
    if (image?.model !== sorceressImageModel || !Object.hasOwn(sorceressRatios, image.ratio) ||
        typeof image.prompt !== 'string' || !image.prompt.trim() || image.prompt.length > sorceressPromptLimit || /\0/u.test(image.prompt) ||
        !Number.isSafeInteger(image.credits) || image.credits < 1) {
      throw new StudioError('Draft an image and its credit quote in Art Direction.', 409);
    }
  }

  async function submit(image) {
    const credential = await key();
    if (await quote(image.ratio) > image.credits) throw new StudioError('The Sorceress credit quote increased. Review a fresh mission.', 409);
    try {
      const receipt = await api('/api/v1/tools/image_generate', { credential,
        body: { model: image.model, prompt: image.prompt, aspectRatio: image.ratio, params: {} } });
      if (typeof receipt?.jobId !== 'string' || !jobId.test(receipt.jobId)) throw new Error();
      return { status: 'queued', answer: null, data: { sorceressJob: { id: receipt.jobId, submittedAt: clock(), nextAt: clock() + 2500 } } };
    } catch {
      throw new Error('Sorceress returned no usable job receipt. Check the provider before approving another request.');
    }
  }

  async function retainImage(value) {
    const url = typeof value === 'string' && value.length <= 8192 ? URL.parse(value) : null;
    if (!mediaOrigins.has(url?.origin) || url.username || url.password || url.hash) {
      throw new StudioError('Sorceress returned an image outside the configured media origins.');
    }
    const response = await request(url.href, { method: 'GET', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(35_000) });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error('The image download is unavailable.');
    }
    const parts = [];
    for await (const chunk of limitedBody(response.body, maxInspectionImageBytes, 'Sorceress')) parts.push(chunk);
    return libraryFiles.retainGeneratedImage(Buffer.concat(parts));
  }

  async function perform(job) {
    const image = job.input.sorceressImage;
    validate(image);
    if (job.result === null) return submit(image);
    const { sorceressJob: saved } = JSON.parse(job.result);
    if (typeof saved?.id !== 'string' || !jobId.test(saved.id) || !Number.isSafeInteger(saved.submittedAt) || !Number.isSafeInteger(saved.nextAt)) {
      throw new Error('The Sorceress receipt could not be recovered. Check the original request before approving a replacement.');
    }
    const pending = (nextAt = saved.nextAt) => ({ status: 'queued', answer: null, data: { sorceressJob: { ...saved, nextAt } } });
    const failed = message => ({ status: 'failed', answer: message + ' Sorceress job ' + saved.id + '.', data: { sorceressJob: saved } });
    if (clock() - saved.submittedAt >= waitLimit) return failed('Studio stopped polling after 15 minutes. Check the original job.');
    if (clock() < saved.nextAt) return pending();
    try {
      const result = await api('/api/v1/jobs/' + encodeURIComponent(saved.id), { credential: await key() });
      if ((result?.id && result.id !== saved.id) || (result?.jobId && result.jobId !== saved.id)) return failed('Sorceress returned a different job.');
      if (terminal.has(result?.status)) return failed('Sorceress did not produce an available image.');
      if (result?.status !== 'succeeded') return pending(clock() + 5000);
      const images = result.result?.images;
      if (!Array.isArray(images) || images.length !== 1) return failed('Sorceress did not return exactly one image.');
      const snapshot = await retainImage(images[0]?.url);
      return { status: 'completed', answer: 'Verified one Sorceress image for private art review.',
        data: { title: image.title, model: image.model, snapshot, sorceressJob: saved } };
    } catch (error) {
      return error instanceof StudioError ? failed(error.message) : pending(clock() + 10000);
    }
  }

  return {
    ...createLocalWorker({ jobs, perform, clock }), validate,
    ready: () => key().then(() => true, () => false),
    async draft(fields) {
      const image = { title: required(fields.title, 'Image title', 100), model: sorceressImageModel,
        prompt: required(fields.prompt, 'Image prompt', sorceressPromptLimit), ratio: choice(fields.ratio, sorceressRatios, 'aspect ratio') };
      image.credits = await quote(image.ratio);
      validate(image);
      return image;
    }
  };
}
