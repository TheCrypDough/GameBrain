import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { decodeVoice, listeningCopy } from './voice-audio.mjs';
import { inspectMedia } from './inspect-media.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { StudioError, required } from './studio-fields.mjs';
import { readProviderKey } from './studio-files.mjs';
import { auditionLine, deliveryLabel, deliverySettings, scriptHash } from './voice-direction.mjs';
import { createKokoro, kokoroVoices, mouthCues } from './kokoro.mjs';

export const voiceSpecialist = { id: 'gamebrain-voice', name: 'Voice and Narration Specialist', actions: ['render'] };
export const voiceScriptLimit = 3000;
export const voiceByteLimit = 8 * 1024 * 1024;
export const voiceProviders = { espeak: 'eSpeak NG', kokoro: 'Kokoro', elevenlabs: 'ElevenLabs' };
export const isLocalVoice = voice => voice?.provider === 'espeak' && ['en-us', 'en-gb'].includes(voice.id) ||
  voice?.provider === 'kokoro' && kokoroVoices.some(option => option.id === voice.id);
const elevenModel = 'eleven_multilingual_v2';
const execute = promisify(execFile);
const voiceId = /^[a-zA-Z0-9]{10,64}$/u;
const run = (application, args, timeout) => execute(application, args, { timeout, maxBuffer: 256 * 1024, windowsHide: true });

async function verifyDecode(ffmpeg, file, audition) {
  const args = ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file', '-f', 'mp3', '-i', file, '-map', '0:a:0'];
  if (!audition) {
    await run(ffmpeg, [...args, '-f', 'null', '-'], 30_000);
    return;
  }
  // Count actual decoded samples. MP3 file duration can include encoder padding.
  const stdout = await decodeVoice(ffmpeg, file);
  const count = stdout.length / 2;
  const playbackMs = Math.round(count * 1000 / 44100);
  if (!playbackMs || !Number.isInteger(count)) throw new Error();
  const peaks = Array(192).fill(0);
  for (let i = 0; i < count; i++) {
    const bar = Math.floor(i * peaks.length / count);
    peaks[bar] = Math.max(peaks[bar], Math.round(Math.abs(stdout.readInt16LE(2 * i)) / 128));
  }
  if (!peaks.some(Boolean)) throw new Error();
  return { playbackMs, peaks };
}

function providerVoices(source) {
  try {
    const list = JSON.parse(source);
    if (!Array.isArray(list) || !list.length || list.length > 40 || new Set(list.map(voice => voice?.id)).size !== list.length ||
      list.some(voice => typeof voice?.id !== 'string' || !voiceId.test(voice.id) || typeof voice.name !== 'string' ||
        !voice.name.trim() || voice.name.length > 80 || /[\u0000-\u001f\u007f]/u.test(voice.name))) throw new Error();
    return list.map(({ id, name }) => ({ id, name: name.trim(), provider: 'elevenlabs', model: elevenModel }));
  } catch {
    throw new Error('Set GAMEBRAIN_ELEVENLABS_VOICES to a JSON list of allowed voice IDs and names.');
  }
}

async function providerSpeech({ request, key, take }) {
  try {
    const url = new URL(`https://api.elevenlabs.io/v1/text-to-speech/${take.id}`);
    url.searchParams.set('output_format', 'mp3_44100_128');
    const response = await request(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90_000),
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text: take.script, model_id: take.model }) });
    if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0]?.trim() !== 'audio/mpeg' || !response.body) {
      await response.body?.cancel();
      throw new Error();
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > voiceByteLimit) throw new Error();
      chunks.push(chunk);
    }
    if (!bytes) throw new Error();
    return Buffer.concat(chunks, bytes);
  } catch {
    throw new Error('ElevenLabs returned no usable audio. Check provider usage before authorizing another take.');
  }
}

export function createVoiceRunner({ jobs, scratchRoot, reviewMedia, loadReference, espeak, keyFile, allowedVoices, request = fetch,
  kokoroPython, kokoroModelDir,
  ffmpeg = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe' }) {
  if (espeak && espeak !== 'espeak-ng' && !isAbsolute(espeak)) throw new Error('Set GAMEBRAIN_ESPEAK to espeak-ng on PATH or an absolute executable path.');
  if (Boolean(keyFile) !== Boolean(allowedVoices) || (keyFile && !isAbsolute(keyFile))) {
    throw new Error('Set an absolute GAMEBRAIN_ELEVENLABS_KEY_FILE and a GAMEBRAIN_ELEVENLABS_VOICES allowlist together.');
  }
  const localVoices = espeak ? [['en-us', 'English (US)'], ['en-gb', 'English (UK)']]
    .map(([id, name]) => ({ id, name, provider: 'espeak', model: 'espeak-ng' })) : [];
  const cloudVoices = keyFile ? providerVoices(allowedVoices) : [];
  const kokoro = createKokoro(kokoroPython, kokoroModelDir);
  const voiceKey = voice => `${voice.provider}:${voice.id}`;
  const configured = [...localVoices, ...(kokoro ? kokoroVoices : []), ...cloudVoices];

  async function options() {
    const tools = await Promise.all([run(probe, ['-version'], 5000), run(ffmpeg, ['-encoders'], 5000)]).catch(() => null);
    if (!tools) return [];
    const encode = /\blibmp3lame\b/u.test(tools[1].stdout);
    const [local, neural, cloud] = await Promise.all([
      espeak && encode ? run(espeak, ['--version'], 5000).then(() => localVoices).catch(() => []) : [],
      kokoro && encode ? kokoro.ready().then(ok => ok ? kokoroVoices : []) : [],
      keyFile ? readProviderKey(keyFile, 'ElevenLabs').then(() => cloudVoices).catch(() => []) : []
    ]);
    return [...local, ...neural, ...cloud];
  }

  function validate(take) {
    if (!take || !configured.some(voice => ['id', 'name', 'provider', 'model'].every(key => take[key] === voice[key])) ||
      typeof take.script !== 'string' || !take.script.trim() || take.script.length > voiceScriptLimit || /\0/u.test(take.script)) {
      throw new StudioError('Draft a voice take with an available voice and a script in Content Studio.', 409);
    }
    if (take.delivery !== undefined) {
      if (!isLocalVoice(take) || take.scriptHandoff || take.scriptSource || auditionLine(take.script) !== take.script) {
        throw new StudioError('Use a local voice and the exact audition line.', 409);
      }
      deliverySettings(take.delivery, take.provider);
    }
  }

  async function perform(job) {
    const take = job.input.voiceTake;
    validate(take);
    if (take.scriptSource && (!loadReference || await loadReference(take.scriptSource) !== take.script)) {
      throw new Error('The pinned Library script no longer matches the reviewed take.');
    }
    if (take.scriptHandoff && (!isLocalVoice(take) ||
        createHash('sha256').update(take.script).digest('hex') !== take.scriptHandoff.sha256)) {
      throw new Error('The take requires the exact Screenwriter handoff and a local voice.');
    }
    await Promise.all([run(probe, ['-version'], 5000), run(ffmpeg, ['-version'], 5000)])
      .catch(() => { throw new Error('FFmpeg and FFprobe are required to verify a voice take.'); });
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'voice-'));
    try {
      const output = join(scratch, 'take.mp3');
      let speech;
      if (isLocalVoice(take)) {
        const script = join(scratch, 'script.txt');
        const wave = join(scratch, 'take.wav');
        await writeFile(script, take.script, { mode: 0o600 });
        const settings = take.delivery && deliverySettings(take.delivery, take.provider);
        if (take.provider === 'kokoro') {
          speech = await kokoro.record(scratch, take.id, settings?.speed ?? 1);
        } else {
          const performance = settings ? ['-s', String(settings.speed), '-p', String(settings.pitch), '-g', String(settings.gap)] : [];
          await run(espeak, ['-b', '1', '-v', take.id, ...performance, '-f', script, '-w', wave], 30_000);
        }
        await run(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file', '-f', 'wav', '-i', wave,
          '-map_metadata', '-1', '-c:a', 'libmp3lame', '-ar', '44100', '-b:a', '128k', output], 30_000);
      } else if (take.provider === 'elevenlabs') {
        const key = await readProviderKey(keyFile, 'ElevenLabs');
        await writeFile(output, await providerSpeech({ request, key, take }), { mode: 0o600 });
      }
      const { durationSeconds, streams } = await inspectMedia(output, { executable: probe, formatWhitelist: 'mp3' })
        .catch(() => { throw new Error('The generated file could not be verified as MP3 audio.'); });
      if (streams.length !== 1 || streams[0].codec !== 'mp3' || streams[0].sampleRate !== 44100 ||
        !durationSeconds || durationSeconds > 300) throw new Error('The rendered take failed its MP3 or duration check.');
      const decoded = await verifyDecode(ffmpeg, output, take.delivery || speech)
        .catch(() => { throw new Error('The finished MP3 failed the audio decode check.'); });
      const articulation = speech && mouthCues(speech, decoded.playbackMs);
      const audio = await reviewMedia.retainAudio(output, voiceByteLimit);
      const { title, provider, name, model, id } = take;
      const answer = take.delivery ? `${title} · ${deliveryLabel(take.delivery)} · ${decoded.playbackMs} ms of decoded speech.`
        : `Verified ${durationSeconds.toFixed(2)} seconds of ${name} speech in a private MP3.`;
      return { status: 'completed', answer,
        data: { audio, title, durationSeconds, voice: { provider, name, model, id },
          ...(articulation && { articulation, playbackMs: decoded.playbackMs }),
          ...(take.delivery && { ...decoded, delivery: take.delivery, scriptSha256: scriptHash(take.script) }),
          ...(take.scriptSource && { scriptSource: take.scriptSource }), ...(take.scriptHandoff && { scriptHandoff: take.scriptHandoff }) } };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  return {
    ...createLocalWorker({ jobs, perform }), options, validate,
    listeningCopy: listeningCopy({ ffmpeg, scratchRoot, reviewMedia, byteLimit: voiceByteLimit }),
    async draftLocalNarrator(input) {
      const voice = (await options()).find(candidate => isLocalVoice(candidate) && voiceKey(candidate) === input.voice);
      if (!voice) throw new StudioError('Choose an available local voice to record the Screenwriter handoff.', 409);
      return { ...voice, title: required(input.title, 'Take title', 100) };
    },
    async draft(input, scriptSource) {
      const selected = (await options()).find(voice => voiceKey(voice) === input.voice);
      const take = { ...selected, title: required(input.title, 'Take title', 100),
        script: scriptSource ? input.script : required(input.script, 'Script', voiceScriptLimit),
        ...(scriptSource && { scriptSource }) };
      validate(take);
      return take;
    }
  };
}
