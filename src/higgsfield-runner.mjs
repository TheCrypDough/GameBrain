import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { inspectMedia } from './inspect-media.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { limitedBody, providerJson } from './provider-http.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { readProviderKey } from './studio-files.mjs';

export const higgsfieldSpecialist = { id: 'gamebrain-higgsfield', name: 'Cinematic Shot Specialist (Higgsfield)', actions: ['render'] };
export const higgsfieldModel = 'bytedance/seedance-2.5/text-to-video';
export const shotPromptLimit = 3000;
export const shotResolutions = { '480p': '480p', '720p': '720p', '1080p': '1080p' };
export const shotRatios = { '16:9': '16:9', '9:16': '9:16', '1:1': '1:1', '4:3': '4:3', '3:4': '3:4', '21:9': '21:9' };

const apiOrigin = 'https://api.higgsfield.ai';
const defaultMediaOrigin = 'https://cdn.higgsfield.ai';
const requestId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const keyPattern = /^[A-Za-z0-9_=:+./-]{10,255}$/u;
const run = promisify(execFile);
const waitLimit = 20 * 60_000;
const terminalFailure = new Set(['failed', 'nsfw', 'canceled']);

export function createHiggsfieldRunner({ jobs, scratchRoot, reviewMedia, keyFile, mediaOrigin = defaultMediaOrigin,
  request = fetch, clock = Date.now, ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  if (!keyFile || !isAbsolute(keyFile)) throw new Error('Set GAMEBRAIN_HIGGSFIELD_KEY_FILE to an absolute path.');
  const selectedOrigin = URL.parse(mediaOrigin);
  if (selectedOrigin?.protocol !== 'https:' || ![selectedOrigin.origin, selectedOrigin.origin + '/'].includes(mediaOrigin)) {
    throw new Error('Set GAMEBRAIN_HIGGSFIELD_MEDIA_ORIGIN to the HTTPS origin for the video download.');
  }
  const assetOrigins = new Set([defaultMediaOrigin, selectedOrigin.origin]);
  const key = () => readProviderKey(keyFile, 'Higgsfield', keyPattern);

  async function api(path, body) {
    const header = await key().catch(() => { throw new StudioError('Configure the Higgsfield API key before using this request.'); });
    const response = await request(apiOrigin + path, { method: body ? 'POST' : 'GET', redirect: 'error',
      signal: AbortSignal.timeout(20_000), headers: { Authorization: 'Key ' + header, Accept: 'application/json',
        ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      if ([401, 403, 404].includes(response.status)) throw new StudioError('Higgsfield did not allow access to this request with the configured key.');
      throw new Error('Higgsfield request failed.');
    }
    return providerJson(response.body, 'Higgsfield');
  }

  function validate(shot) {
    if (shot?.existingId && requestId.test(shot.existingId) && !shot.prompt) return;
    if (shot?.model !== higgsfieldModel || typeof shot.prompt !== 'string' || !shot.prompt.trim() || shot.prompt.length > shotPromptLimit ||
        /\0/u.test(shot.prompt) || !Number.isInteger(shot.duration) || shot.duration < 4 || shot.duration > 30 ||
        !Object.hasOwn(shotResolutions, shot.resolution) || !Object.hasOwn(shotRatios, shot.ratio) || typeof shot.audio !== 'boolean' || shot.existingId) {
      throw new StudioError('Draft a Higgsfield shot with a supported prompt, duration and format, or enter an existing API request ID.', 409);
    }
  }

  async function start(shot) {
    let id = shot.existingId;
    if (!id) {
      try {
        const receipt = await api('/' + shot.model, { prompt: shot.prompt, duration: shot.duration, resolution: shot.resolution,
          aspect_ratio: shot.ratio, generate_audio: shot.audio, output_format: 'mp4', draft: false });
        if (!requestId.test(receipt?.request_id ?? '')) throw new Error();
        id = receipt.request_id.toLowerCase();
      } catch {
        throw new Error('Higgsfield returned no usable receipt. Check the provider account and usage before approving a replacement.');
      }
    }
    return { status: 'queued', answer: null, data: { higgsfieldRequest: { id, submittedAt: clock(), nextAt: clock() + 2000, delay: 2000 } } };
  }

  async function retainVideo(value, shot) {
    const url = typeof value === 'string' && value.length <= 8192 ? URL.parse(value) : null;
    if (!assetOrigins.has(url?.origin) || url.username || url.password || url.hash) {
      throw new StudioError('Higgsfield returned a video outside the configured media origins.');
    }
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'higgsfield-'));
    try {
      const response = await request(url.href, { method: 'GET', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(60_000) });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error('The Higgsfield video download failed.');
      }
      const file = join(scratch, 'shot.mp4');
      await pipeline(limitedBody(response.body, 512 * 1024 * 1024, 'Higgsfield'), createWriteStream(file, { flags: 'wx', mode: 0o600 }));
      let info;
      try {
        const { streams, durationSeconds } = await inspectMedia(file, { executable: probe, formatWhitelist: 'mov' });
        const video = streams.filter(stream => stream.type === 'video');
        const audio = streams.filter(stream => stream.type === 'audio');
        if (video.length !== 1 || video[0].codec !== 'h264' ||
            !Number.isInteger(video[0].width) || !Number.isInteger(video[0].height) || video[0].width < 1 || video[0].height < 1 ||
            video[0].width > 4096 || video[0].height > 4096 || !(durationSeconds > 0) || durationSeconds > 120 ||
            audio.length > 1 || (audio.length && audio[0].codec !== 'aac') ||
            (!shot.existingId && (Math.abs(shot.duration - durationSeconds) > 0.65 || shot.audio !== Boolean(audio.length)))) throw new Error();
        await run(ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file', '-f', 'mov', '-i', file,
          '-map', '0:v:0', '-map', '0:a:0?', '-f', 'null', '-'], { timeout: 70_000, maxBuffer: 256 * 1024, windowsHide: true });
        info = { durationSeconds, width: video[0].width, height: video[0].height, hasAudio: Boolean(audio.length) };
      } catch {
        throw new StudioError('Higgsfield video did not pass the picture, duration or audio check.');
      }
      return { ...info, preview: await reviewMedia.retainRender(file) };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  async function perform(job) {
    const shot = job.input.higgsfieldShot;
    validate(shot);
    if (job.result === null) return start(shot);
    const { higgsfieldRequest: saved } = JSON.parse(job.result);
    if (!requestId.test(saved?.id ?? '') || !Number.isSafeInteger(saved.submittedAt) || !Number.isSafeInteger(saved.nextAt) ||
        !Number.isSafeInteger(saved.delay) || (shot.existingId && saved.id !== shot.existingId)) {
      throw new Error('The saved Higgsfield request could not be recovered. Check the provider before approving a replacement.');
    }
    const retry = state => ({ status: 'queued', answer: null, data: { higgsfieldRequest: state } });
    const failed = reason => ({ status: 'failed', answer: reason + ' Higgsfield request ' + saved.id + '.', data: { higgsfieldRequest: saved } });
    const at = clock();
    if (at - saved.submittedAt >= waitLimit) return failed('Studio stopped polling after 20 minutes. Check this existing request.');
    if (at < saved.nextAt) return retry(saved);
    const delay = Math.min(Math.round(saved.delay * 1.5), 10000);
    const next = () => retry({ ...saved, delay, nextAt: clock() + delay });
    try {
      const reply = await api('/requests/' + saved.id + '/status');
      if (typeof reply?.request_id !== 'string' || reply.request_id.toLowerCase() !== saved.id) return failed('Higgsfield returned a different request.');
      if (terminalFailure.has(reply.status)) return failed('Higgsfield did not return a completed video.');
      if (reply.status !== 'completed') return next();
      const result = await retainVideo(reply.video?.url, shot);
      return { status: 'completed', answer: 'Verified ' + result.durationSeconds.toFixed(2) + ' seconds of Higgsfield video.',
        data: { title: shot.title, higgsfieldRequest: saved, model: shot.model ?? null, ...result } };
    } catch (error) {
      return error instanceof StudioError ? failed(error.message) : next();
    }
  }

  return {
    ...createLocalWorker({ jobs, perform, clock }), validate,
    async ready() {
      try {
        await Promise.all([key(), ...[ffmpeg, probe].map(binary => run(binary, ['-version'], { timeout: 5000, windowsHide: true }))]);
        return true;
      } catch { return false; }
    },
    draft(input) {
      const title = required(input.title, 'Shot title', 100);
      const existingId = input.existingId?.trim().toLowerCase();
      if (existingId && input.prompt?.trim()) throw new StudioError('Enter an existing request ID or a prompt for a new shot.');
      const shot = existingId ? { title, existingId } : { title, model: higgsfieldModel,
        prompt: required(input.prompt, 'Shot prompt', shotPromptLimit), duration: Number(input.duration),
        resolution: choice(input.resolution, shotResolutions, 'shot resolution'),
        ratio: choice(input.ratio, shotRatios, 'shot aspect ratio'), audio: input.audio === 'yes' };
      validate(shot);
      return shot;
    }
  };
}
