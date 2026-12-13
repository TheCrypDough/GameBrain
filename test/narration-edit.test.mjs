import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCaptions } from '../src/captions.mjs';
import { checkEdit, editFormat, measureFrames } from '../src/director-cuts.mjs';
import { dialogueWindows, matchDialogue, timingDuration, timingRequest } from '../src/narration-edit.mjs';

const shots = [3000, 1200, 1800].map((duration, i) => ({
  number: i + 1, clip: i + 1, start_ms: 100, end_ms: 100 + duration
}));
const locks = { openingMs: 500, endingMs: 300 };
const captions = parseCaptions({ label: 'Voice', language: 'en',
  cues: '00:00.000 --> 00:00.400\nIntro.\n\n00:00.600 --> 00:01.600\nHello.\n\n00:03.250 --> 00:03.900\nGoodbye.' });
const lines = dialogueWindows(locks, { captions }, 4500);
const context = { ...locks, shots, lines };
const a = { title: 'Day', reason: 'Stay wide.', matches: { line1: 1, line2: 2 } };

test('a timed edit keeps continuous takes long enough to carry extended narration', () => {
  const bytes = Buffer.alloc(48 * 27 * 8 * 150);
  const clip = { start_ms: 0, end_ms: 150000 };
  assert.equal(measureFrames(bytes, clip).length, 38);
  assert.equal(measureFrames(bytes, clip, { timed: true }).length, 1);
});

test('checks the pinned recording, transcript, speech model and both timing limits', () => {
  const narration = { sha256: 'a'.repeat(64) };
  const model = { version: 'test', digest: 'b'.repeat(64) };
  const report = { audioMs: 4500, audioHash: narration.sha256, captions };
  const saved = timingRequest('captions', { narration, captions });
  assert.equal(timingDuration(saved, report), 4500);
  assert.equal(timingDuration(saved, { ...report, audioMs: 3000 }), 3900);
  assert.throws(() => timingRequest('speech', { captions }, model), /pinned voice/u);
  const sync = timingRequest('speech', { narration }, model);
  assert.throws(() => timingDuration(sync, report), /does not match/u);
  assert.throws(() => timingDuration(sync, { ...report, modelDigest: model.digest, audioMs: 3000 }), /within the cut/u);
  assert.throws(() => timingDuration(saved, { ...report, audioMs: 1200001 }), /20 minutes/u);
  assert.throws(() => timingDuration(saved, { ...report, audioHash: '?' }), /does not match/u);
  assert.throws(() => timingDuration(saved, { ...report, captions: { ...captions, cues: captions.cues.slice(1) } }), /saved version/u);
  assert.throws(() => dialogueWindows({ openingMs: 4000, endingMs: 0 }, report, 4500), /cover every line/u);
});

test('moves cuts through silence, protects the title, and gives the Editor a different final angle', () => {
  assert.deepEqual(lines.map(l => l.text), ['Hello.', 'Goodbye.']);
  const result = checkEdit(context, a);
  assert.deepEqual(result.map(s => [s.number, s.end_ms - s.start_ms]), [[1, 2500], [2, 1200]]);
  const b = { ...context, director: a };
  assert.deepEqual(editFormat(b).properties.matches.properties.line2.enum, [1, 3]);
  assert.throws(() => checkEdit(b, { ...a, preferred: 'B' }), /different last angle/u);
  for (const invalid of [null, [1, 2], { line1: 1 }, { ...a.matches, file: 'video.mp4' }, { line1: 1, line2: 4 }]) {
    assert.throws(() => matchDialogue(context, invalid), /available shot/u);
  }
});

test('groups dense lines and inserts bounded cutaways without stretching or dropping time', () => {
  const cues = Array.from({ length: 40 }, (_, i) => ({ start: i * 720, end: i * 720 + 700, text: 'Line ' + i }));
  cues[0].end = 790;
  const grouped = dialogueWindows(locks, { captions: { cues } }, 29200);
  assert.equal(grouped.length, 24);
  assert.match(grouped[0].text, /Line 0 Line 1/u);
  const long = [{ key: 'line1', from: 500, to: 7400, start: 3000, stop: 4210 }];
  const result = matchDialogue({ ...context, lines: long }, { line1: 2 });
  assert.equal(result.reduce((t, s) => t + s.end_ms - s.start_ms, 0), 6900);
  assert.equal(result.filter(s => s.part === 'dialogue').length, 1);
  for (const s of result) {
    assert.ok(s.start_ms >= 100 && s.end_ms <= shots[s.number - 1].end_ms);
    assert.ok(s.end_ms - s.start_ms >= 500);
  }
  assert.throws(() => matchDialogue({ ...context, lines: [{ ...long[0], to: 120000 }] }, { line1: 2 }), /32-clip/u);
});

test('the selected picture is present when the first word starts, even for a long phrase', () => {
  const line = { key: 'line1', from: 4000, to: 7160, start: 4450, stop: 6280 };
  const result = matchDialogue({ ...context, lines: [line] }, { line1: 2 });
  assert.equal(result[0].line, 'line1');
  assert.ok(result[0].end_ms - result[0].start_ms > line.start - line.from);
});
