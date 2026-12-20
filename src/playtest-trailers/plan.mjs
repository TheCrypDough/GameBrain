import { captionText, parseCaptions } from '../captions.mjs';
import { promoFormats, promoPlan } from '../promo.mjs';
import { choice, StudioError } from '../studio-fields.mjs';

export const controls = ['title', 'brand', 'hook', 'action', 'start', 'end', 'framing', 'focus', 'format',
  'palette', 'sound', 'voice', 'insert', 'at', 'length', 'from', 'burn', 'text', 'language'];
export const audio = { score: 'Original score', original: 'Recorded game sound', silent: 'No backing track' };
export const seconds = frames => String(Math.round(frames * 1000 / 30) / 1000);
const frame = text => {
  if (typeof text !== 'string' || !/^\d{1,4}(?:\.\d{1,3})?$/u.test(text)) {
    throw new StudioError('Use seconds with up to three decimal places.');
  }
  return Math.round(Number(text) * 30);
};

export function defaults(project, source) {
  const last = Math.min(360, Math.round(source.duration * 30));
  return { title: project.title.slice(0, 48).toWellFormed(), brand: project.creator.slice(0, 40).toWellFormed(),
    hook: '', action: 'Try it yourself', start: '0', end: seconds(last), format: 'landscape', palette: 'citrus',
    focus: '50', framing: 'fit', sound: 'score', voice: '', insert: '', at: seconds(Math.round(last / 3)),
    from: '0', length: seconds(Math.min(45, Math.round(last / 3))), text: '', language: 'en', burn: 'yes' };
}

function titles(text, language, frames) {
  if (!text) return;
  const end = Math.round(frames * 1000 / 30);
  const cues = text.includes('-->') ? text : captionText([{ start: 0, end, text }]);
  const result = parseCaptions({ label: 'Trailer captions', language, cues });
  if (result.cues.some(c => c.end > end)) throw new StudioError('Time captions from zero inside the selected gameplay.');
  return result;
}

export function cutList({ source, extras, voices }, fields) {
  const first = frame(fields.start), last = frame(fields.end), frames = last - first;
  if (frames < 30 || frames > 900 || last > Math.round(source.duration * 30)) {
    throw new StudioError('Pick 1 to 30 seconds inside this recording.');
  }
  const format = choice(fields.format, promoFormats, 'format');
  const sound = choice(fields.sound, audio, 'sound');
  const burn = choice(fields.burn, { yes: true, no: true }, 'caption style');
  const text = fields.text.trim();
  const captions = titles(text, fields.language, frames);
  // Timed cues use the selected interval as their clock. Share the same
  // card layout, lead-in offset and safety limits as a Studio film export.
  const appearance = promoPlan(source.revision, { id: source.version_id, preview: { sha256: source.sha256 },
    durationSeconds: frames / 30, captions }, { ...fields, sha256: source.sha256, copy: 'manual',
    start: '0', end: seconds(frames), burn: captions ? burn : 'no' });
  const { cards, brand, title, framing, focus, palette } = appearance;
  let insert = null, voice = null;
  if (fields.insert) {
    const clip = extras.find(item => item.version_id === fields.insert);
    if (!clip) throw new StudioError('Choose another pinned video for the cutaway.', 409);
    const at = frame(fields.at), from = frame(fields.from), length = frame(fields.length);
    if (length < 6 || length > 240 || at < 3 || at + length > frames - 3 || from + length > 108000) {
      throw new StudioError('Show 0.2 to 8 seconds of the first hour of a second clip. Keep at least 0.1 seconds of play on both sides.');
    }
    insert = { ...clip, at, from, length };
  }
  if (fields.voice) {
    voice = voices.find(item => item.version_id === fields.voice);
    if (!voice) throw new StudioError('Choose a pinned MP3 or WAV voice recording.', 409);
  }
  const form = { title, brand, ...cards, start: seconds(first), end: seconds(last), framing, focus: String(focus), format, palette, sound,
    voice: voice?.version_id ?? '', insert: insert?.version_id ?? '', at: seconds(insert?.at ?? Math.round(frames / 3)),
    length: seconds(insert?.length ?? Math.min(45, Math.round(frames / 3))), from: seconds(insert?.from ?? 0),
    burn: captions ? burn : 'yes', text, language: captions?.language ?? 'en' };
  const plan = { source, first, frames, format, cards, brand, title, framing, focus, palette, sound, insert, voice, burn: appearance.burn,
    ...(captions && { captions: { ...appearance.captions, burned: appearance.burn } }) };
  return { plan, fields: form };
}
