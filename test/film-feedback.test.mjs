import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { checkCueReview, checkFilmTime, cueStudy, editorialAdvice } from '../src/film-feedback.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('the end of a video is exclusive, including a fractional final millisecond', () => {
  const preview = { id: 'one', sha256: 'media' };
  const measured = { ...preview, duration: 1.733333 };
  assert.equal(checkFilmTime(preview, '1733', measured), 1733);
  assert.equal(checkFilmTime({ render: measured }, '0'), 0);
  assert.throws(() => checkFilmTime(preview, '1734', measured), /within this video/u);
  assert.throws(() => checkFilmTime({ render: { duration: 1 } }, '1000'), /within this video/u);
  for (const evidence of [undefined, { ...measured, id: 'another' }, { ...measured, sha256: 'other' }]) {
    assert.throws(() => checkFilmTime(preview, '0', evidence), /duration/u);
  }
});

test('a proposed cue uses cut-relative positions from trimmed clips and a specific sound occurrence', () => {
  const clips = [0, 1, 2].map(i => ({ start_ms: i * 200, end_ms: i * 200 + 900 }));
  const cue = { id: 'a', at_ms: 100, start_ms: 500, end_ms: 800 };
  const recipe = { clips, audioCues: [cue, { ...cue, id: 'b', at_ms: 1900 }] };
  const onCut = cueStudy(recipe, 1810, 'b', '1.8');
  assert.match(onCut.timing, /100 ms after the cut.*1\.800 s \(on the cut\)/u);
  assert.match(onCut.placement, /starts after.*starts on.*earlier/u);
  assert.match(cueStudy(recipe, 0, 'a', '0.2').placement, /starts before.*starts before.*later/u);
  const single = cueStudy({ clips: [clips[0]], audioCues: [cue] }, 0, 'a', '0.4');
  assert.match(single.placement, /plays later/u);
  assert.doesNotMatch(single.placement, /picture cut/u);
  assert.equal(cueStudy(recipe, 0, 'a', '0').to, 0);
  assert.match(cueStudy(recipe, 0, 'a', '2.4').timing, /0\.900 s.*800 ms before/u);
  assert.throws(() => cueStudy(recipe, 0, 'a', '2.401'), /whole cue/u);
  assert.throws(() => cueStudy(recipe, 0, 'c', '0.25'), /Select one/u);
  const editor = editorialAdvice('editor', onCut.timing, true);
  assert.throws(() => editor.read('{"edit":"Remove the chime","keep":"Same volume"}'), /same audible cue/u);
  assert.throws(() => editor.read('{"edit":"Compare presence or absence","keep":"Same volume"}'), /same audible cue/u);
  assert.throws(() => editor.read('{"edit":"Play with sound off","keep":"Same picture"}'), /same audible cue/u);
  assert.throws(() => editor.read('{"edit":"Play at 1.8 s post-cut","keep":"Same volume"}'), /number/u);
  assert.throws(() => editor.read(JSON.stringify({ edit: 'Play later.\nTry 1.825 s.', keep: 'Same volume' })), /number/u);
  assert.match(editor.read('{"edit":"Play on the cut","keep":"Same volume"}').answer, /Hold steady/u);
  const ordinary = editorialAdvice('editor', onCut.timing);
  assert.throws(() => ordinary.read('{"edit":"Play at 1.825 s","keep":"Same volume"}'), /timing/u);
  assert.match(ordinary.read('{"edit":"Play at 1.8 s","keep":"Same volume"}').answer, /Hold steady/u);
});

test('a later cue can still precede the cut and the team cannot rewrite that placement', () => {
  const recipe = { clips: [{ start_ms: 0, end_ms: 900 }, { start_ms: 0, end_ms: 800 }],
    audioCues: [{ id: 'bell', at_ms: 700, start_ms: 100, end_ms: 450 }] };
  const { placement } = cueStudy(recipe, 750, 'bell', '0.850');
  assert.match(placement, /starts before.*starts before.*later/u);
  assert.throws(() => checkCueReview(['The bell comes after the cut.'], true), /creative goals/u);
  const director = editorialAdvice('film-director', 'Where do viewers look?', true, placement);
  assert.throws(() => director.read('{"viewer":"The sound lands after the cut.","risk":"pace"}'), /listed/u);
  const editor = editorialAdvice('editor', 'Where do viewers look?', true, placement);
  assert.throws(() => editor.read('{"edit":"Move after the cut.","keep":"mix"}'), /listed/u);
  for (const edit of editor.format.properties.edit.enum) {
    const { answer } = editor.read(JSON.stringify({ edit, keep: 'context' }));
    assert.ok(answer.includes(placement));
    assert.doesNotMatch(answer, /after the cut/u);
  }
});

test('the sound role chooses an unspoiled listening check only for a timed cue change', () => {
  const sound = editorialAdvice('sound-effects-designer', 'Which version warns us?', true);
  for (const listen of sound.format.properties.listen.enum) {
    for (const replay of sound.format.properties.replay.enum) {
      const { answer } = sound.read(JSON.stringify({ listen, replay }));
      assert.match(answer, /^Listen for — .*\?\nReplay check — .*same volume/u);
    }
  }
  for (const answer of [null, { listen: 'constructor', replay: 'fresh' },
    { listen: 'rhythm', replay: 'Both sounds follow the cut.' }]) {
    assert.throws(() => sound.read(JSON.stringify(answer)), /listed/u);
  }
  const general = editorialAdvice('sound-effects-designer', 'What could help this quiet scene?');
  assert.match(general.read('{"listen":"Try softer footsteps.","replay":"Wait for a gap."}').answer, /softer footsteps/u);
});

test('an upgrade preserves an existing untimed audience note, finding and listing from schema 79', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-film-migration-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'studio.sqlite');
  const store = openStudio(file);
  const project = store.createProject({ title: 'Horizon', creator: 'Fixture', media: 'film', description: 'The tide turns.' });
  const revision = store.addRevision(project, { label: 'First', destination: 'watch', url: 'https://example.test/film', notes: 'Opening.' });
  store.review(project, revision, { decision: 'accepted', reviewer: 'Editor', evidence: 'Checked.' });
  const release = store.publish(project, revision);
  const feedback = store.addFeedback(release, { note: 'The bell is early.' });
  const finding = store.workbench.addFeedbackFinding(project, feedback, { title: 'Chime', observed: 'Early', expected: 'Later' });
  store.close();
  const old = new DatabaseSync(file);
  old.exec('DROP TABLE film_feedback_comparison; DROP TABLE film_feedback_edit; DROP TABLE film_feedback_time; PRAGMA user_version = 79;');
  old.close();
  const upgraded = openStudio(file);
  try {
    const details = upgraded.projectDetails(project);
    assert.equal(details.listing.release_id, release);
    assert.equal(details.feedback[0].position_ms, null);
    assert.equal(details.feedback[0].finding_id, finding);
    assert.equal(upgraded.workbench.finding(project, finding).feedback_id, feedback);
    assert.throws(() => upgraded.content.momentReview(project, finding), /timed audience finding/u);
    assert.deepEqual(upgraded.comparisons.forFinding(project, finding), []);
  } finally { upgraded.close(); }
  const check = new DatabaseSync(file, { readOnly: true });
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, 88);
  assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
  check.close();
});
