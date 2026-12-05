import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { inspectMedia } from './inspect-media.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { readProviderKey } from './studio-files.mjs';

export const musicSpecialist = { id: 'gamebrain-lyria', name: 'Music and Score Specialist (Lyria)', actions: ['render'] };
export const musicModel = 'lyria-3.5';
export const musicPromptLimit = 3000;
const audioLimit = 12 * 1024 * 1024;
const responseLimit = 17 * 1024 * 1024;
const execute = promisify(execFile);
const run = (binary, args, timeout) => execute(binary, args, { timeout, maxBuffer: 256 * 1024, windowsHide: true });

async function generateMusic(request, key, score) {
  try {
    const response = await request('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(300_000),
      headers: { 'x-goog-api-key': key, 'Api-Revision': '2026-05-20', 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ model: score.model, input: score.prompt, stream: false, store: false })
    });
    if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      await response.body?.cancel();
      throw new Error();
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > responseLimit) throw new Error();
      chunks.push(chunk);
    }
    const result = JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
    if (result.status !== 'completed' || (result.model && result.model !== score.model) || !Array.isArray(result.steps)) throw new Error();
    const outputs = result.steps.filter(step => step?.type === 'model_output' && Array.isArray(step.content))
      .flatMap(step => step.content.filter(block => block?.type === 'audio'));
    const [audio] = outputs;
    if (outputs.length !== 1 || audio.mime_type !== 'audio/mpeg' || typeof audio.data !== 'string') throw new Error();
    const mp3 = Buffer.from(audio.data, 'base64');
    if (!mp3.length || mp3.length > audioLimit || mp3.toString('base64') !== audio.data) throw new Error();
    return mp3;
  } catch {
    throw new Error('Google Lyria returned no usable MP3. Check Gemini API usage before approving another request.');
  }
}

export function createLyriaRunner({ jobs, scratchRoot, reviewMedia, keyFile, request = fetch,
  ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  if (!isAbsolute(keyFile)) throw new Error('Set GAMEBRAIN_LYRIA_KEY_FILE to an absolute path.');

  function validate(score) {
    if (score?.model !== musicModel || typeof score.prompt !== 'string' || !score.prompt.trim() ||
        score.prompt.length > musicPromptLimit || /\0/u.test(score.prompt)) {
      throw new StudioError('Draft a Lyria music cue with a prompt in Content Studio.', 409);
    }
  }

  async function localRequirements() {
    const [key] = await Promise.all([readProviderKey(keyFile, 'Gemini API'), run(ffmpeg, ['-version'], 5000), run(probe, ['-version'], 5000)]);
    return key;
  }

  async function perform(job) {
    const score = job.input.musicCue;
    validate(score);
    const key = await localRequirements().catch(() => { throw new Error('Configure the Gemini API key, FFmpeg and FFprobe before generating music.'); });
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'lyria-'));
    try {
      const file = join(scratch, 'music.mp3');
      await writeFile(file, await generateMusic(request, key, score), { mode: 0o600 });
      const { streams, durationSeconds } = await inspectMedia(file, { executable: probe, formatWhitelist: 'mp3' })
        .catch(() => { throw new Error('The generated music could not be verified as MP3 audio.'); });
      if (streams.length !== 1 || streams[0].codec !== 'mp3' || streams[0].sampleRate !== 44100 || streams[0].channels !== 2 ||
          !durationSeconds || durationSeconds > 300) throw new Error('The generated music failed its stereo MP3 or duration check.');
      await run(ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file', '-f', 'mp3', '-i', file,
        '-map', '0:a:0', '-f', 'null', '-'], 30_000).catch(() => { throw new Error('The generated music failed the audio decode check.'); });
      const audio = await reviewMedia.retainAudio(file, audioLimit);
      return { status: 'completed', answer: `Verified ${durationSeconds.toFixed(2)} seconds of stereo Lyria music in a private MP3.`,
        data: { audio, durationSeconds, title: score.title, model: score.model } };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  return { ...createLocalWorker({ jobs, perform }), validate,
    ready: () => localRequirements().then(() => true, () => false),
    draft(input) {
      const score = { title: required(input.title, 'Music title', 100), model: musicModel,
        prompt: required(input.prompt, 'Music prompt', musicPromptLimit) };
      validate(score);
      return score;
    }
  };
}
