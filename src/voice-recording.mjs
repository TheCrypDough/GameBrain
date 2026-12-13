import { readMultipartForm } from './multipart-form.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const voiceSeconds = 180;
const maxRate = 96000;
const maxBytes = 44 + 2 * maxRate * voiceSeconds;

// The recorder writes one canonical PCM layout. Do not accept additional
// chunks, paths, codec instructions or lengths supplied via form fields.
export function readVoiceWave(bytes) {
  const invalid = () => { throw new StudioError('Use a mono 16-bit WAV take from the Studio recorder.'); };
  if (bytes.length < 44 || bytes.length > maxBytes || bytes.length % 2) invalid();
  const rate = bytes.readUInt32LE(24);
  const size = bytes.length - 44;
  if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      bytes.toString('latin1', 8, 16) !== 'WAVEfmt ' || bytes.readUInt32LE(16) !== 16 ||
      bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(22) !== 1 || rate < 8000 || rate > maxRate ||
      bytes.readUInt32LE(28) !== 2 * rate || bytes.readUInt16LE(32) !== 2 || bytes.readUInt16LE(34) !== 16 ||
      bytes.toString('latin1', 36, 40) !== 'data' || bytes.readUInt32LE(40) !== size) invalid();
  const duration = size / (2 * rate);
  if (duration < 0.1 || duration > voiceSeconds) throw new StudioError('Choose between 0.1 seconds and three minutes of voice.');
  return duration;
}

export async function readVoiceRecording(request) {
  const form = await readMultipartForm(request, { fileLimit: maxBytes, wrongForm: 'Submit a recorded take.',
    tooLarge: 'Keep each recording to three minutes.', unreadable: 'The recording could not be read.' });
  const [audio] = form.getAll('audio');
  if (form.getAll('audio').length !== 1 || audio?.type !== 'audio/wav' || audio.size > maxBytes) {
    throw new StudioError('Save one WAV recording at a time.');
  }
  const title = required(form.get('title'), 'Recording title', 100);
  const bytes = Buffer.from(await audio.arrayBuffer());
  return { title, bytes, duration: readVoiceWave(bytes), sourceHash: form.get('sourceHash') };
}
