import assert from 'node:assert/strict';
import test from 'node:test';
import { fileChanges, outcomeClip, renderChanges, selectedChanges } from '../src/comparison-changes.mjs';
import { webBuildFingerprint } from '../src/web-build.mjs';
import { browserSequence } from '../src/comparison-coaching.mjs';

test('browser evidence uses only known step names and identifies an unfinished check', () => {
  const test = { profile: 'phone', outcome: 'failed', total: 4, passed: 2, completedOperations: ['tap', 'press'],
    firstUnfinished: 'expect value', selector: 'private', value: 'private' };
  assert.equal(browserSequence(test), 'Tap → Key press → Stopped at step 3 · Value check');
  assert.equal(browserSequence({ ...test, passed: 0, completedOperations: [] }), 'Stopped at step 1 · Value check');
  assert.equal(browserSequence({ ...test, total: 2, firstUnfinished: undefined }), 'Tap → Key press');
  for (const invalid of [{ profile: 'other' }, { passed: 1 }, { total: 1 }, { total: 17 }, { outcome: 'passed' },
    { firstUnfinished: 'secret' }, { completedOperations: ['click', 'private'] }]) {
    assert.equal(browserSequence({ ...test, ...invalid }), undefined);
  }
});

test('file comparison uses paths and contents, without disclosing either or inferring gameplay', () => {
  const file = (path, sha256) => ({ path, sha256 });
  const original = [file('secret.html', 'a'), file('image.png', 'b'), file('silent', 'c')];
  assert.equal(fileChanges(original, [...original].reverse()), 'Both builds contain the same files with the same contents.');
  const after = [file('secret.html', 'new'), file('renamed.png', 'b'), original[2]];
  const description = fileChanges(original, after);
  assert.equal(description, 'Game files from original to revision · 1 changed, 1 added, 1 removed.');
  assert.deepEqual(selectedChanges({ lines: [description], patch: { before: 'secret' } }, 0), [description]);
});

const clip = { sha256: 'picture', start_ms: 100, end_ms: 1800 };
const sound = { sha256: 'private', kind: 'effect', at_ms: 700, start_ms: 90, end_ms: 300,
  fade_in_ms: 0, fade_out_ms: 0, level: 45 };
const cut = (...audioCues) => ({ clips: [clip], audioCues });

test('the cue observation follows the version selected by the creator and contains no seek target', () => {
  const changes = renderChanges(cut(sound), cut({ ...sound, id: 'different', level: 60, at_ms: 850 }));
  assert.deepEqual(changes.moves, [{ name: 'Sound effect', starts: [700, 850] }]);
  assert.deepEqual(changes.lines, ['Sound effect level · 45% → 60%.', 'Same picture sources, order and trims.']);
  for (const [index, direction] of ['earlier', 'later'].entries()) {
    assert.deepEqual(selectedChanges(changes, index), [
      'Sound effect starts ' + direction + ' in the selected version.', 'Sound effect level differs.', changes.lines[1]
    ]);
  }
  assert.equal(renderChanges(cut(sound), undefined), undefined);
  assert.equal(renderChanges(cut(sound), cut({ ...sound, sha256: undefined })), undefined);
  assert.equal(renderChanges(cut(sound), cut({ ...sound, at_ms: null })), undefined);
});

test('repeated recordings, replacements and roles do not fabricate a moved cue', () => {
  const again = { ...sound, at_ms: 1200 };
  const both = cut(sound, again);
  assert.deepEqual(renderChanges(both, cut(again, sound)).lines, ['Same picture sources, order and trims.']);
  const changed = renderChanges(both, cut({ ...again, at_ms: 1100 }, sound));
  assert.deepEqual(changed.moves, []);
  assert.deepEqual(changed.renders[0], { summary: '1 picture clip · 2 sound effects', cues: [] });
  const mix = cut(sound, { ...sound, sha256: 'another' }, { ...sound, kind: 'music' });
  assert.deepEqual(renderChanges(both, mix).renders[1], { summary: '1 picture clip · 2 sound effects · 1 music cue',
    cues: [{ kind: 'effect', atMs: 700 }, { kind: 'music', atMs: 700 }] });
  assert.match(changed.lines[0], /occurs more than once/u);
  for (const other of [{ ...again, sha256: 'other' }, { ...again, kind: 'music' }]) {
    const replaced = renderChanges(cut(sound), cut(other));
    assert.deepEqual(replaced.moves, []);
    assert.match(replaced.lines.join(' '), /removed from the revision.*added to the revision/u);
  }
  const changes = renderChanges(cut(sound), { clips: [{ ...clip, end_ms: 1600 }], captions: { sha256: 'track' },
    narration: { sha256: 'voice' }, audioCues: [{ ...sound, start_ms: 100, fade_out_ms: 30 }] });
  assert.deepEqual(changes.lines, ['Sound effect trim changed.', 'Sound effect fades changed.',
    'Narration source changed.', 'Caption track changed.', 'Picture sources, order or trims differ.']);
});

test('an outcome requires its saved manifest and one unambiguous video file', () => {
  const file = { path: 'media/first.mp4', sha256: 'same' };
  const build = { playableFilm: {}, files: [file] };
  const path = { sha256: file.sha256, manifest: webBuildFingerprint(build) };
  assert.equal(outcomeClip(build, path), file.path);
  assert.equal(outcomeClip(build, { ...path, sha256: 'unrelated' }), undefined);
  build.files.push({ path: 'player.js', sha256: 'different' });
  assert.equal(outcomeClip(build, path), undefined);
  build.files.push({ ...file, path: 'media/second.mp4' });
  assert.equal(outcomeClip(build, { ...path, manifest: webBuildFingerprint(build) }), undefined);
});
