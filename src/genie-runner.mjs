import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { inspectMedia } from './inspect-media.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { rasterImageTypes } from './raster-image.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { readProviderKey } from './studio-files.mjs';

export const genieSpecialist = { id: 'gamebrain-genie', name: 'World Prototyping Specialist (Genie)', actions: ['render'] };
export const genieModel = 'genie-4';
export const geniePromptLimit = 2000;
export const geniePreviewSeconds = 6;
export const genieDirections = { still: 'Hold the starting view', walk: 'Move forward', pan: 'Look right' };
const movementKeys = { walk: 'key_w', pan: 'arrow_right' };
const fps = 24;
const frameCount = fps * geniePreviewSeconds;
const audioRate = 48_000;
const audioBytes = audioRate * 4 * geniePreviewSeconds;
const api = { api_version: 'v1beta' };
const interactionIdPattern = /^[A-Za-z0-9_-]{1,200}$/u;
const run = promisify(execFile);

async function googleInteractions(apiKey) {
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({ apiKey, apiVersion: api.api_version, vertexai: false,
    httpOptions: { baseUrl: 'https://generativelanguage.googleapis.com' } }).interactions;
}

export function validateGeniePreview(preview) {
  if (preview?.model !== genieModel || preview.seconds !== geniePreviewSeconds ||
      typeof preview.prompt !== 'string' || !preview.prompt.trim() ||
      preview.prompt.length > geniePromptLimit || /\0/u.test(preview.prompt) ||
      !Object.hasOwn(genieDirections, preview.direction)) {
    throw new StudioError('Draft one short world preview with a scene description and camera movement.', 409);
  }
}

export function geniePreviewDraft(fields) {
  const preview = { model: genieModel, seconds: geniePreviewSeconds,
    title: required(fields.title, 'World preview title', 100),
    prompt: required(fields.prompt, 'World description', geniePromptLimit),
    direction: choice(fields.direction, genieDirections, 'camera movement') };
  validateGeniePreview(preview);
  return preview;
}

function frameBytes(data, max) {
  if (typeof data !== 'string' || data.length > Math.ceil(max / 3) * 4) throw new Error();
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.length > max || bytes.toString('base64') !== data) throw new Error();
  return bytes;
}

async function append(file, bytes) {
  for (let at = 0; at < bytes.length;) {
    const { bytesWritten } = await file.write(bytes, at, bytes.length - at);
    if (!bytesWritten) throw new Error();
    at += bytesWritten;
  }
}

async function capture(session, preview, picture, sound, signal) {
  let frames = 0;
  let samples = 0;
  let requestedEnd = false;
  const key = movementKeys[preview.direction];
  await session.send({ event_type: 'world_setup', world_prompt: { text: preview.prompt } });
  for await (const event of session.receive()) {
    signal.throwIfAborted();
    if (event.event_type === 'interaction.completed') {
      return { frames, samples };
    }
    if (event.event_type === 'error') break;
    if (event.event_type !== 'step.delta') continue;
    const delta = event.delta;
    if (delta?.type === 'video' && frames < frameCount) {
      const jpeg = frameBytes(delta.data, 768 * 1024);
      if (!rasterImageTypes.get('image/jpeg')(jpeg)) throw new Error();
      await append(picture, jpeg);
      frames++;
      if (key && frames === 1) await session.send({ event_type: 'user_action', action: 'key_down', input: key });
      if (key && frames === frameCount) await session.send({ event_type: 'user_action', action: 'key_up', input: key });
    }
    if (delta?.type === 'audio' && samples < audioBytes) {
      const pcm = frameBytes(delta.data, audioRate * 4);
      if (pcm.length % 4) throw new Error();
      const chunk = pcm.subarray(0, audioBytes - samples);
      await append(sound, chunk);
      samples += chunk.length;
    }
    if (!requestedEnd && frames === frameCount && samples === audioBytes) {
      requestedEnd = true;
      await session.complete();
    }
  }
  throw new Error('Google did not acknowledge the end of the session.');
}

export function createGenieRunner({ jobs, scratchRoot, reviewMedia, keyFile, interactions = googleInteractions, clock = Date.now,
  ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  if (!keyFile || !isAbsolute(keyFile)) throw new Error('Set GAMEBRAIN_GENIE_KEY_FILE to an absolute path.');

  const requirements = async () => {
    const [key] = await Promise.all([readProviderKey(keyFile, 'Gemini API'),
      ...[ffmpeg, probe].map(binary => run(binary, ['-version'], { timeout: 5000, windowsHide: true }))]);
    return key;
  };
  const openSession = (client, id, timeout_ms) => client.connect(id, { ...api, transport: 'websocket' }, { timeout_ms });

  async function cancelSession(client, id, session) {
    if (session) {
      try {
        await session.cancel();
        return;
      } catch { /* Try closing the same interaction on a fresh transport. */ }
    }
    let recovery;
    try {
      recovery = await openSession(client, id, 3_000);
      await recovery.cancel();
    } catch { /* The failed job retains the ID for checking provider usage. */ }
    finally { recovery?.detach(); }
  }

  async function record(client, id, preview, picture, sound) {
    let session;
    let limit;
    let recording;
    let result;
    let timeout;
    try {
      session = await openSession(client, id, 8_000);
      limit = AbortSignal.timeout(22_000);
      recording = capture(session, preview, picture, sound, limit);
      result = await Promise.race([recording, new Promise((_, reject) => {
        timeout = () => reject(limit.reason);
        limit.addEventListener('abort', timeout, { once: true });
      })]);
    } finally {
      if (timeout) limit.removeEventListener('abort', timeout);
      if (!result) await cancelSession(client, id, session);
      session?.detach();
      await recording?.catch(() => {});
    }
    if (result?.frames !== frameCount || result.samples !== audioBytes) throw new Error();
  }

  async function perform(job) {
    const preview = job.input.geniePreview;
    validateGeniePreview(preview);
    let interactionId = job.result && JSON.parse(job.result).interactionId;
    const failed = message => ({ status: 'failed',
      answer: message + (interactionId ? ` Interaction: ${interactionId}.` : ''),
      data: interactionId ? { interactionId } : null });
    if (job.result && (typeof interactionId !== 'string' || !interactionIdPattern.test(interactionId))) {
      interactionId = null;
      return failed('The saved Genie interaction could not be recovered. Check Gemini API usage.');
    }
    let client;
    try {
      // Cancellation needs the key even if FFmpeg or FFprobe were removed.
      const key = await (interactionId ? readProviderKey(keyFile, 'Gemini API') : requirements());
      client = await interactions(key);
    } catch {
      return failed(interactionId ? 'Studio could not access the configured key to cancel this session. Check Gemini API usage.'
        : 'Configure the Genie API key, FFmpeg and FFprobe on the Studio host.');
    }
    if (interactionId) {
      await cancelSession(client, interactionId);
      return failed('The Genie recording was interrupted. Studio attempted to cancel the original session. Check Gemini API usage.');
    }
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'genie-preview-'));
    try {
      const pictures = join(scratch, 'frames.jpeg');
      const sounds = join(scratch, 'sound.pcm');
      const mp4 = join(scratch, 'genie-preview.mp4');
      const picture = await open(pictures, 'wx', 0o600);
      try {
        const sound = await open(sounds, 'wx', 0o600);
        try {
          const { id } = await client.create({ ...api, model: preview.model, automatic_continuation: false },
            { timeout_ms: 10_000, maxRetries: 0, fetchOptions: { redirect: 'error' } });
          if (typeof id !== 'string' || !interactionIdPattern.test(id)) throw new Error();
          interactionId = id;
          if (!jobs.checkpoint(job.id, job.token, { interactionId }, clock())) {
            await cancelSession(client, interactionId);
            throw new Error();
          }
          await record(client, id, preview, picture, sound);
        }
        finally { await sound.close(); }
      } finally { await picture.close(); }
      await run(ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
        '-max_alloc', '134217728', '-max_pixels', '921600', '-threads', '2', '-f', 'mjpeg', '-framerate', String(fps), '-i', pictures,
        '-f', 's16le', '-ar', String(audioRate), '-ac', '2', '-i', sounds,
        '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-threads:v', '2', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-movflags', '+faststart', mp4], { timeout: 30_000, maxBuffer: 256 * 1024, windowsHide: true });
      const media = await inspectMedia(mp4, { executable: probe, formatWhitelist: 'mov' });
      const [video, audio] = media.streams;
      if (media.streams.length !== 2 || video.codec !== 'h264' || video.frameCount !== frameCount || video.frameRate !== '24/1' ||
          video.width !== 1280 || video.height !== 720 || audio.codec !== 'aac' || audio.channels !== 2 ||
          audio.sampleRate !== audioRate || media.durationSeconds === null ||
          Math.abs(media.durationSeconds - geniePreviewSeconds) > 0.05) throw new Error();
      return { status: 'completed', answer: 'Google ended the session and Studio verified a six-second MP4 with stereo audio.',
        data: { title: preview.title, model: preview.model, durationSeconds: media.durationSeconds, interactionId,
          preview: await reviewMedia.retainRender(mp4) } };
    } catch {
      return failed('Studio could not verify a complete Genie preview. Check Gemini API usage before approving another session.');
    } finally {
      await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
    }
  }

  return { ...createLocalWorker({ jobs, perform, clock }), validate: validateGeniePreview,
    ready: () => requirements().then(() => true, () => false) };
}
