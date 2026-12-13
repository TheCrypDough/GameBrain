import { readVoiceWave } from './voice-recording.mjs';
import { StudioError } from './studio-fields.mjs';

const seconds = 90;
const rate = 16000;
const limit = 44 + rate * seconds * 2;

async function samples(request) {
  if (request.headers['content-type'] !== 'audio/wav') throw new StudioError('Record a WAV voice draft in Studio.', 415);
  const tooLong = () => new StudioError('Keep the voice draft to 90 seconds.', 413);
  if (Number(request.headers['content-length']) > limit) throw tooLong();
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw tooLong();
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (readVoiceWave(bytes) < 0.5 || bytes.readUInt32LE(24) !== rate) {
    throw new StudioError('Record at least half a second of speech at 16 kHz.');
  }
  return bytes.subarray(44);
}

// Only the owner can ask for a draft. It has no project or mission authority.
// Keep the recording in memory and limit CPU recognition to one draft at a time.
export function createDictation(speech) {
  if (!speech?.dictate) return;
  let busy = false;
  return async function dictate(request, response, checkSession) {
    const pcm = await samples(request);
    checkSession();
    if (busy) throw new StudioError('Another voice draft is in progress. Try again shortly.', 429);
    if (response.destroyed) return;
    busy = true;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    response.once('close', cancel);
    try {
      const { words, language } = await speech.dictate(pcm, controller.signal);
      checkSession();
      if (!Array.isArray(words) || !words.length) {
        throw new StudioError('No speech detected. Try again closer to the microphone.', 422);
      }
      if (words.some(word => !Array.isArray(word) || typeof word[2] !== 'string')) throw new Error();
      // Whisper includes the spacing of the original language in each token.
      const text = words.map(word => word[2]).join('').trim().replace(/\s+/gu, ' ');
      if (!text || text.length > 12000 || /\p{Cc}/u.test(text) || typeof language !== 'string') throw new Error();
      return { text, language };
    } catch (error) {
      if (error instanceof StudioError) throw error;
      throw new StudioError('Could not transcribe on this Studio host. Check local Whisper or retry.', 503);
    } finally {
      response.off('close', cancel);
      busy = false;
    }
  };
}

export function voiceDraft(target) {
  return `<button type="button" class="quiet voice-open" data-dictate="${target}" hidden>
    <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6">
      <rect x="5" y="1" width="6" height="10" rx="3"/><path d="M2 8a6 6 0 0 0 12 0M8 14v3M4 17h8"/></svg>
    Speak a draft</button>
  <dialog class="voice-draft" aria-labelledby="voice-heading">
    <h2 id="voice-heading">Speak a draft</h2>
    <p>Listen back on this device. Only <strong>Transcribe</strong> sends audio to your Studio host. Local Whisper processes it in memory.</p>
    <div class="vd-monitor"><canvas width="800" height="100" aria-hidden="true"></canvas>
      <span data-elapsed>0:00</span><span> / 1:30</span></div>
    <audio controls preload="metadata" hidden aria-label="Recorded draft"></audio>
    <p role="status" aria-live="polite">Record up to 90 seconds. You can edit the words before using them.</p>
    <div data-review hidden>
      <label>Check the transcript<textarea rows="5" autocomplete="off" spellcheck="true"></textarea></label>
      <p data-space></p>
    </div>
    <div class="row">
      <button type="button" class="action" data-record>Record</button>
      <button type="button" class="action" data-stop hidden>Stop</button>
      <button type="button" class="action" data-transcribe hidden>Transcribe</button>
      <button type="button" class="action" data-add hidden>Use text</button>
      <button type="button" class="quiet" data-replace hidden>Replace existing text</button>
      <button type="button" class="quiet" data-cancel>Close</button>
    </div>
  </dialog><script type="module" src="/voice-draft.js"></script>`;
}
