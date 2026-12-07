import { execFile, spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { providerJson } from './provider-http.mjs';
import { maxInspectionImageBytes, rasterImageTypes } from './raster-image.mjs';
import { readProviderKey } from './studio-files.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const googleImageSpecialist = { id: 'gamebrain-google-image', name: 'Concept Art Specialist (Google)', actions: ['build'] };
export const googleImageModel = 'gemini-nano-banana-2.1';
export const googleImagePromptLimit = 2000;
const imageSizes = { '1:1': [1024, 1024], '4:3': [1200, 896], '3:4': [896, 1200], '16:9': [1376, 768], '9:16': [768, 1376],
  '3:2': [1264, 848], '2:3': [848, 1264], '5:4': [1152, 928], '4:5': [928, 1152], '21:9': [1584, 672],
  '4:1': [2048, 512], '1:4': [512, 2048], '8:1': [3072, 384], '1:8': [384, 3072] };
export const googleImageRatios = Object.fromEntries(Object.entries(imageSizes).map(([ratio, [width, height]]) =>
  [ratio, `${ratio} · ${width} × ${height}`]));

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const imageType = 'image/png';
const execute = promisify(execFile);

export function createGoogleImageRunner({ jobs, libraryFiles, keyFile, request = fetch, clock = Date.now,
  ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg' }) {
  if (!keyFile || !isAbsolute(keyFile)) throw new Error('Set GAMEBRAIN_GOOGLE_IMAGE_KEY_FILE to an absolute path.');

  async function localRequirements() {
    const [key] = await Promise.all([readProviderKey(keyFile, 'Gemini API'),
      execute(ffmpeg, ['-version'], { timeout: 5000, maxBuffer: 128 * 1024, windowsHide: true })]);
    return key;
  }

  function verifyPng(bytes) {
    return new Promise((resolve, reject) => {
      const decoder = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-abort_on', 'empty_output',
        '-protocol_whitelist', 'pipe', '-f', 'png_pipe', '-i', 'pipe:0', '-map', '0:v:0', '-frames:v', '1', '-f', 'null', '-'],
      { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, signal: AbortSignal.timeout(15000) });
      decoder.once('error', reject);
      decoder.once('close', code => code === 0 ? resolve() : reject(new Error('PNG decode failed.')));
      decoder.stdin.once('error', reject);
      decoder.stdin.end(bytes);
    });
  }

  function validate(image) {
    if (image?.model !== googleImageModel || !Object.hasOwn(googleImageRatios, image.ratio) ||
        typeof image.prompt !== 'string' || !image.prompt.trim() || image.prompt.length > googleImagePromptLimit || /\0/u.test(image.prompt)) {
      throw new StudioError('Draft a Google image with a prompt and aspect ratio in Art Direction.', 409);
    }
  }

  async function perform(job) {
    const image = job.input.googleImage;
    validate(image);
    const credential = await localRequirements().catch(() => { throw new Error('Configure the Google image API key and FFmpeg before generating artwork.'); });
    try {
      const response = await request(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(180_000),
        headers: { 'x-goog-api-key': credential, 'Api-Revision': '2026-05-20', 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ model: image.model, input: [{ type: 'text', text: image.prompt }], stream: false, store: false,
          response_format: { type: 'image', mime_type: imageType, aspect_ratio: image.ratio, image_size: '1K' } }) });
      if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
        await response.body?.cancel();
        throw new Error();
      }
      const result = await providerJson(response.body, 'Gemini', 6 * 1024 * 1024);
      if (result?.status !== 'completed' || (result.model && result.model !== image.model) || !Array.isArray(result.steps)) throw new Error();
      const outputs = result.steps.filter(step => step?.type === 'model_output' && Array.isArray(step.content))
        .flatMap(step => step.content.filter(part => part?.type === 'image'));
      const [output] = outputs;
      if (outputs.length !== 1 || output.mime_type !== imageType || typeof output.data !== 'string') throw new Error();
      const bytes = Buffer.from(output.data, 'base64');
      const [width, height] = imageSizes[image.ratio];
      if (bytes.length < 33 || bytes.length > maxInspectionImageBytes || bytes.toString('base64') !== output.data ||
          !rasterImageTypes.get(imageType)(bytes) || bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height) throw new Error();
      await verifyPng(bytes);
      const snapshot = await libraryFiles.retainGeneratedImage(bytes, 'google-art');
      return { status: 'completed', answer: 'Saved one Google PNG for private Art Direction review.',
        data: { title: image.title, model: image.model, snapshot,
          ...(typeof result.id === 'string' && /^[A-Za-z0-9_-]{1,200}$/u.test(result.id) && { interactionId: result.id }) } };
    } catch {
      throw new Error('Google returned no usable PNG. Check Gemini API usage before approving another request.');
    }
  }

  return {
    ...createLocalWorker({ jobs, perform, clock }), validate,
    ready: () => localRequirements().then(() => true, () => false),
    draft(fields) {
      const image = { title: required(fields.title, 'Image title', 100), model: googleImageModel,
        prompt: required(fields.prompt, 'Image prompt', googleImagePromptLimit), ratio: choice(fields.ratio, googleImageRatios, 'aspect ratio') };
      validate(image);
      return image;
    }
  };
}
