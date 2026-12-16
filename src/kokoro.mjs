import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const kokoroVoices = ['af_sarah', 'am_michael', 'af_bella', 'am_adam', 'bf_emma', 'bm_george', 'bf_alice', 'bm_lewis']
  .map(id => ({ id, provider: 'kokoro', model: 'kokoro-v1.0.int8',
    name: id[3].toUpperCase() + id.slice(4) + (id[0] === 'a' ? ' (US)' : ' (UK)') }));

const worker = fileURLToPath(new URL('./voice/kokoro.py', import.meta.url));
const run = promisify(execFile);

export function createKokoro(python, folder) {
  if (!python && !folder) return null;
  if (!isAbsolute(python ?? '') || !isAbsolute(folder ?? '')) {
    throw new Error('Set absolute GAMEBRAIN_KOKORO_PYTHON and GAMEBRAIN_KOKORO_MODEL_DIR paths together.');
  }
  const env = Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'LANG']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]));
  Object.assign(env, { ONNX_PROVIDER: 'CPUExecutionProvider', OMP_NUM_THREADS: '2', OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1' });
  const args = ['-I', '-B', '-X', 'utf8', worker, folder];
  async function call(cwd, timeout, ...options) {
    const { stdout } = await run(python, [...args, ...options],
      { env, cwd, timeout, maxBuffer: 128 * 1024, windowsHide: true });
    return JSON.parse(stdout);
  }
  let check;
  let expiry = 0;
  // Host status and selectors share a short probe. Each actual recording
  // checks the pack again inside the worker before loading either file.
  return {
    ready() {
      if (!check || expiry < Date.now()) {
        expiry = Date.now() + 30_000;
        check = call(folder, 15_000, 'check').then(reply => reply.version === '0.6.1', () => false);
      }
      return check;
    },
    async record(cwd, id, speed) {
      try {
        const { voice, samples, cues } = await call(cwd, 120_000, 'record', id, String(speed));
        if (voice !== id || !Number.isSafeInteger(samples) || samples < 1 || samples > 300 * 24000 ||
            !Array.isArray(cues) || cues.length > 2048) throw new Error();
        return { samples, cues };
      } catch {
        throw new Error('Kokoro could not record this take locally. Check the voice pack and try a shorter line.');
      }
    }
  };
}

// Only a short track of mouth shapes leaves this boundary. Never use a
// phonetic transcription, a script or a model's raw report as player data.
const articulation = [
  ['p', 'pbm'],               // lips together
  ['f', 'fv'],                // lower lip against teeth
  ['u', 'uwʊʷ'],              // narrow and round
  ['o', 'oɔɒɹʃʒ'],           // open and round
  ['a', 'aɑæɐʌ'],             // open
  ['e', 'iɪeɛj'],             // spread
  ['s', 'tdszθð'],            // teeth close
  ['n', 'lɾnŋkgɜɚəɡhɫᵻ']      // neutral
];
export function mouthCues({ samples, cues }, playbackMs) {
  const duration = samples / 24;
  if (!Number.isSafeInteger(playbackMs) || Math.abs(playbackMs - duration) > 2) throw new Error('Check voice duration.');
  const frames = Math.ceil(Math.min(samples, 288000) / 1000);
  const shapes = Array(frames).fill('.');
  const weights = new Float64Array(frames);
  let previousStart = 0;
  let stress;
  let last;
  for (const point of cues) {
    if (!Array.isArray(point) || point.length !== 3) throw new Error('Check voice timing.');
    const [phone, start, end] = point;
    if (typeof phone !== 'string' || phone.length !== 1 || !Number.isSafeInteger(start) || start < previousStart ||
        !Number.isSafeInteger(end) || end < start || end > Math.ceil(duration) + 1) throw new Error('Check voice timing.');
    previousStart = start;
    if (phone === 'ˈ' || phone === 'ˌ') { stress = start; continue; }
    const shape = phone === 'ː' ? last : articulation.find(([, letters]) => letters.includes(phone))?.[0];
    const from = (stress ?? start) * 0.024, to = end * 0.024;
    stress = undefined;
    last = shape;
    if (!shape || from === to) continue;
    for (let i = Math.floor(from); i < Math.min(frames, Math.ceil(to)); i++) {
      // Give a brief closure a frame even beside a much louder vowel.
      const weight = (shape === 'p' ? 1 : 0) + Math.min(i + 1, to) - Math.max(from, i);
      if (weight > weights[i]) {
        weights[i] = weight;
        shapes[i] = shape;
      }
    }
  }
  return weights.some(Boolean) ? shapes.join('') : undefined;
}
