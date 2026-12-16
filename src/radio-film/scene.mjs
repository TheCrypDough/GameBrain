import { createHash } from 'node:crypto';
import { browserQaPlan } from '../browser-qa-plan.mjs';
import { verifyCaptions } from '../captions.mjs';
import { choice, required, StudioError } from '../studio-fields.mjs';

export const channels = [3, 7, 9];
export const episodeLimit = 64 * 1024 * 1024;
export const sourceChanged = () => new StudioError('Reopen the chosen cut and check its picture and captions.', 409);
export const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
// JSON omits undefined recordings so existing films keep their identities.
export const episodeDigest = ({ scene, story, recordings }) => hash({ scene, story, recordings });

export function radioLine(input, label, max) {
  const value = required(input, label, max);
  if (/[\u0000-\u001f\u007f\u2028\u2029]/u.test(value)) throw new StudioError('Use a single line of plain text for ' + label.toLowerCase() + '.');
  return value;
}

export function distinctChannels(labels) {
  if (new Set(labels.map(label => label.normalize('NFKC').replace(/\s+/gu, ' ').toLowerCase())).size < channels.length) {
    throw new StudioError('Give the three channels different labels.');
  }
  return labels;
}

export function radioStory(fields) {
  const line = (name, label, max) => radioLine(fields[name], label, max);
  const question = line('question', 'Question', 140);
  const clue = line('clue', 'Scene description', 440);
  const route = Number(choice(fields.route, { 0: 3, 1: 7, 2: 9 }, 'channel'));
  const routes = channels.map((channel, i) => ({
    channel, label: line('label' + i, 'Channel ' + channel, 46), reply: line('reply' + i, 'Reply from channel ' + channel, 154)
  }));
  distinctChannels(routes.map(route => route.label));
  return { question, clue, route, routes, ending: line('ending', 'Arrival message', 174) };
}

export function radioScene(render) {
  const { preview, durationSeconds, captions } = render;
  if (!preview?.sha256 || preview.type !== 'video/mp4' || !Number.isSafeInteger(preview.size) || preview.size <= 0 ||
      preview.size > episodeLimit || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new StudioError('Choose an MP4 cut up to 64 MiB for the portable radio game.', 409);
  }
  if (captions) verifyCaptions(captions, Math.round(durationSeconds * 1000));
  // Use only audience-facing captions. Private track labels and IDs stay in Studio.
  const subtitles = captions && { label: 'Captions', language: captions.language,
    timings: captions.cues.map(({ start, end, text }) => [start, end, text]) };
  return { preview, durationSeconds, ...(subtitles && { captions: subtitles }) };
}

// Use fixed selectors. No creator-supplied prose, caption or model text becomes a test command.
export function radioPlaytest(story, profile, durationSeconds) {
  const press = profile === 'phone' ? 'tap ' : 'click ';
  const wrong = [0, 1, 2].filter(index => index !== story.route);
  // A blink-length cut can end before an automated tester taps Skip.
  const plan = durationSeconds < 2
    ? [press + '#read', 'expect visible #clue', 'expect visible #description', 'expect visible #question']
    : [press + '#watch', 'expect visible #gb-cinematic video', press + '#gb-skip', 'expect visible #question'];
  for (const index of wrong) {
    plan.push(press + '#route-' + index, 'expect text #result | Channel ' + channels[index] + ' · Try again');
  }
  plan.push(press + '#route-' + story.route, 'expect text #result | Channel ' + channels[story.route] + ' locked',
    ...Array(3).fill(press + '#pulse'), 'expect text #result | Fleet inbound', press + '#reset', 'expect visible #read');
  return browserQaPlan({ profile, plan: plan.join('\n') });
}
