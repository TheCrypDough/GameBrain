import { createHash } from 'node:crypto';
import { required, StudioError } from './studio-fields.mjs';

export const captionTextLimit = 24000;
const cueTiming = /^(\d{2}:\d{2}(?::\d{2})?\.\d{3})[ \t]+-->[ \t]+(\d{2}:\d{2}(?::\d{2})?\.\d{3})$/u;

function cueTime(timestamp) {
  const [seconds, minutes, hours = 0] = timestamp.split(':').reverse().map(Number);
  if (seconds >= 60 || minutes >= 60) throw new StudioError('Use WebVTT timestamps with minutes and seconds below 60.');
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

function timestamp(milliseconds) {
  const hours = Math.floor(milliseconds / 3600000);
  const minutes = Math.floor(milliseconds / 60000) % 60;
  const seconds = ((milliseconds % 60000) / 1000).toFixed(3).padStart(6, '0');
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${seconds}`;
}

export function captionText(cues) {
  return cues.map(cue => `${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${cue.text}`).join('\n\n');
}

export function webVtt(captions) {
  const cues = captions.cues.map(cue => ({ ...cue,
    text: cue.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') }));
  return `WEBVTT\n\n${captionText(cues)}\n`;
}

const digestTrack = captions => createHash('sha256').update(webVtt(captions)).digest('hex');

export function parseCaptions(fields) {
  const label = required(fields.label, 'Caption track label', 80);
  const languageInput = required(fields.language, 'Caption language', 35);
  let language;
  try { [language] = Intl.getCanonicalLocales(languageInput); }
  catch { throw new StudioError('Enter a valid caption language, such as en or es.'); }
  const source = required(fields.cues, 'Caption cues', captionTextLimit).replace(/\r\n?/gu, '\n')
    .replace(/^WEBVTT[ \t]*\n(?:[ \t]*\n)+/u, '');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(source)) throw new StudioError('Use plain text in caption cues.');
  let previous = -1;
  const cues = source.split(/\n(?:[ \t]*\n)+/u).map((block, index) => {
    const [timing, ...lines] = block.split('\n');
    const match = cueTiming.exec(timing.trim());
    const text = lines.join('\n').trim();
    if (!match || !text || text.includes('-->')) throw new StudioError(`Check the timestamps and plain text in cue ${index + 1}.`);
    const start = cueTime(match[1]);
    const end = cueTime(match[2]);
    if (start < previous || end <= start) throw new StudioError(`Check timing and order for cue ${index + 1}.`);
    previous = start;
    return { start, end, text };
  });
  const captions = { language, label, cues };
  return { ...captions, sha256: digestTrack(captions) };
}

export function verifyCaptions(captions, end) {
  if (captions.sha256 !== digestTrack(captions)) throw new StudioError('The caption track no longer matches the saved version.', 409);
  if (end !== undefined && captions.cues.some(cue => cue.end > end)) throw new StudioError('Caption cues must end within the cut.', 409);
}

// Move one whole line. Never shorten the reading window to make it fit.
export function shiftCaption(track, index, delta, durationMs) {
  verifyCaptions(track, durationMs);
  const cue = track.cues[index];
  if (track.burned || !cue || !Number.isSafeInteger(durationMs) || !Number.isSafeInteger(delta)) return;
  const start = cue.start + delta, end = cue.end + delta;
  if (start < 0 || end > durationMs || track.cues.some((other, i) =>
    i < index ? other.end > start : i > index && other.start < end)) return;
  const cues = track.cues.with(index, { ...cue, start, end });
  return { ...track, cues, sha256: digestTrack({ cues }) };
}
