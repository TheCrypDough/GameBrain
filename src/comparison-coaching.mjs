import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { prototypeReport, savedGame } from './production-handoff.mjs';
import { specialistNamed } from './specialist-roster.mjs';
import { webBuildFingerprint } from './web-build.mjs';

// Resolve both sides from the render that actually made the candidate. The
// current timeline, latest edit mission and a matching title are insufficient.
export function screeningChoice(db, projectId, revisionId) {
  const row = db.prepare(`SELECT a.input -> '$.editScan.review' AS review, a.input -> '$.clips' AS original,
      j.input -> '$.clips' AS selected, j.input ->> '$.editRender.variant' AS variant,
      j.result ->> '$.durationSeconds' AS duration, p.sha256
    FROM mission_task a JOIN mission_task t ON t.mission_id = a.mission_id
    JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
    JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.status = 'completed'
    JOIN revision_preview p ON p.id = j.result ->> '$.preview.id' AND p.sha256 = j.result ->> '$.preview.sha256'
    JOIN revision v ON v.id = p.revision_id AND v.mission_id = a.mission_id
    JOIN revision_preview b ON b.revision_id = a.input ->> '$.editScan.review.revisionId'
      AND b.sha256 = a.input ->> '$.editScan.review.sha256'
    JOIN revision original ON original.id = b.revision_id AND original.project_id = v.project_id
    WHERE a.position = 1 AND v.project_id = ? AND v.id = ? AND j.provider = 'ffmpeg'
      AND j.input ->> '$.editRender.variant' IN ('A', 'B')`).get(projectId, revisionId);
  if (row) return { ...row, review: JSON.parse(row.review), original: JSON.parse(row.original), selected: JSON.parse(row.selected) };
}

// An asset can be placed more than once. Each placement keeps its own id
// through trims, protected regions and reordering. End times are exclusive.
export function comparePlacement({ original, selected, duration, review, variant }) {
  const { positionMs, moment: { clip, sourceMs } } = review;
  const placement = original[clip - 1];
  const evidence = { kind: 'film', variant, originalMs: positionMs, originalClip: clip, sourceMs };
  if (!placement?.id || sourceMs < placement.start_ms || sourceMs >= placement.end_ms) {
    return { ...evidence, match: 'unknown' };
  }
  const matches = [];
  let start = 0;
  for (const item of selected) {
    if (item.id === placement.id && item.version_id === placement.version_id && item.sha256 === placement.sha256 &&
        sourceMs >= item.start_ms && sourceMs < item.end_ms) {
      matches.push(start + sourceMs - item.start_ms);
    }
    start += item.end_ms - item.start_ms;
  }
  if (matches.length !== 1) return { ...evidence, match: matches.length ? 'repeated' : 'removed' };
  const [candidateMs] = matches;
  if (!(candidateMs < duration * 1000)) return { ...evidence, match: 'unknown' };
  return { ...evidence, match: 'unique', candidateMs, shiftMs: candidateMs - positionMs };
}

const move = game => {
  if (!game) return;
  const { move, response, check } = game.firstMove;
  return { move, response, check };
};

// Only the comparison's own paired test or the two production tests may
// supply frames. Later unrelated tests on either revision cannot replace them.
function gameStudy(db, reports, projectId, pair) {
  const ids = [pair.baseline_id, pair.candidate_id];
  const revision = db.prepare(`SELECT w.build FROM revision v JOIN revision_web_build w ON w.revision_id = v.id
    WHERE v.project_id = ? AND v.id = ?`);
  const builds = ids.map(id => revision.get(projectId, id));
  if (!builds.every(Boolean)) return;
  const [before, after] = ids.map(id => savedGame(db, projectId, id));
  const guided = before && after?.revisionId === pair.baseline_id;
  const shared = db.prepare(`SELECT m.id FROM mission m JOIN mission_task t ON t.mission_id = m.id
    JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
    WHERE m.project_id = ? AND t.input ->> '$.comparisonQa.comparisonId' = ?
    GROUP BY m.id HAVING count(*) = 2 ORDER BY m.rowid DESC LIMIT 1`).get(projectId, pair.id);
  if (!guided && !shared) return;
  const tests = shared ? db.prepare(`SELECT r.delivery_id FROM mission_task t JOIN mission_run r ON r.task_id = t.id
    WHERE t.mission_id = ? AND r.state = 'completed' ORDER BY t.position`).all(shared.id)
    .map(run => reports.get(projectId, run.delivery_id)) : ids.map(id => prototypeReport(db, reports, projectId, id));
  const fingerprints = builds.map(row => webBuildFingerprint(JSON.parse(row.build)));
  const evidence = { kind: 'game', ...(guided && { originalPlan: move(before), revisedPlan: move(after) }) };
  const study = { evidence, fingerprints, ...(guided && { noteId: after.noteId }) };
  if (tests.length !== 2 || !tests.every((test, i) => test && test.revisionId === ids[i] &&
      test.manifestSha256 === fingerprints[i] && test.total === test.steps.length && test.total > 0)) {
    return guided ? study : undefined;
  }
  const [a, b] = tests;
  evidence.sameSteps = a.profile === b.profile && isDeepStrictEqual(a.steps, b.steps);
  // Describe completed operations without sending selectors, typed text or
  // values from the creator's checks to a text model.
  evidence.tests = tests.map(({ profile, passed, total, outcome, steps }) => ({
    profile, passed, total, outcome, completedOperations: steps.slice(0, passed).map(step => step.operation),
    ...(steps[passed] && { firstUnfinished: steps[passed].operation })
  }));
  study.frames = tests.map(({ id, image }) => ({ id, available: Boolean(image) }));
  return study;
}

export function comparisonStudy(db, reports, projectId, pair) {
  let study = gameStudy(db, reports, projectId, pair);
  if (!study) {
    const edit = screeningChoice(db, projectId, pair.candidate_id);
    if (!edit || edit.review.revisionId !== pair.baseline_id) return;
    study = { evidence: comparePlacement(edit), noteId: edit.review.noteId,
      fingerprints: [edit.review.sha256, edit.sha256] };
  }
  const signature = createHash('sha256').update(JSON.stringify([pair.id, pair.baseline_id, pair.candidate_id,
    pair.criterion, study])).digest('hex');
  return { ...study, signature };
}

export function comparisonCrew(kind) {
  const film = kind === 'film';
  return [
    film ? ['Editor', 'Use the timeline match to suggest one way to judge the cut. Describe the timing change only if the original placement has one matching time.']
      : ['Gameplay Designer', 'Compare the intended first moves when available. Give the player one thing to try in both versions that tests the creator’s question.'],
    film ? ['Sound Effects Designer', 'Read the Editor’s suggestion. Give one listening check the creator can try in both cuts. Timing data cannot establish what a sound does.']
      : ['Playability Specialist', 'Use the designer’s suggestion. Explain what the recorded steps can establish and what the creator still needs to try.'],
    [film ? 'Cinematics & Editorial Lead' : 'Game Systems Lead',
      'Bring both specialists’ reports together. Teach one short comparison the creator can do, and explain what different results would mean. Leave the verdict to the creator.']
  ];
}

const sentence = { type: 'string', minLength: 1, maxLength: 200 };
export const coachingFormat = { type: 'object', additionalProperties: false, required: ['tryThis', 'why'],
  properties: { tryThis: sentence, why: sentence } };

// Precise times, test results and scores are shown by Studio from the saved
// evidence. The model contributes a qualitative experiment, never seek data.
export function coachingAnswer(raw) {
  const fail = () => { throw new Error('Give one qualitative check in plain language for trying each version in turn.'); };
  let reply;
  try { reply = JSON.parse(raw); } catch { fail(); }
  if (!reply || Object.keys(reply).length !== 2) fail();
  const lines = [reply.tryThis, reply.why].map(line => {
    // A constrained model can close its JSON exactly at the length limit,
    // leaving a sentence unfinished even when the object is valid.
    if (typeof line !== 'string' || !line.trim() || line.length > sentence.maxLength ||
        !/[.!?。！？]["'”’)]*$/u.test(line.trim()) ||
        /[\p{N}*`]|#\w|\bside[\s-]+by[\s-]+side\b|\b(?:milliseconds?|seconds|minutes?|timecode|fps|ms)\b|\b(?:a|one|half a) second\b|^(?:check|why|try this)\s*:/iu.test(line.trim())) fail();
    return line.trim().replace(/\s+/gu, ' ');
  });
  return { status: 'completed', answer: lines.join(' ') };
}

// If free prose invents measurements, the same specialist gets one choice
// between two practical exercises. No rejected text reaches the next person.
export function coachingExercises(role, evidence) {
  const game = evidence.kind === 'game';
  const pair = {
    editor: [
      'Watch both cuts muted. Where does your attention land when the picture changes?',
      'Replay the full opening of each cut. Which version gives you time to understand the action before the next cut?'
    ],
    'sound-effects-designer': [
      'Listen with your eyes closed. Open them where you expect the picture to change, then replay to check your guess.',
      'Replay each version with sound, then muted. Notice whether the pause feels different without the soundtrack.'
    ],
    'cinematics-editorial-lead': [
      'Predict the next cut by listening, then watch both versions. Which one makes you anticipate the change?',
      'Watch each cut once in silence and once with sound. Does your preference change when you hear the soundtrack?'
    ],
    'gameplay-designer': [
      'Before you act, say what you expect to happen. Which version makes that easier to predict?',
      'Try the same move in both games. Which version makes the effect easier to spot?'
    ],
    'playability-specialist': [
      'Look away from the counter and repeat the move. Can you tell from the scene alone whether it worked?',
      'Hide the instructions and try the controls. Where did you hesitate?'
    ],
    'game-systems-lead': [
      'Try each version without hints. Describe what you expected and what happened. Which version surprised you less?',
      'Play the versions in reverse order. Does the same one still feel easier after you know the controls?'
    ]
  }[role];
  if (!pair || !comparisonCrew(evidence.kind).some(([name]) => specialistNamed(name).id === role)) {
    throw new Error('Reopen the comparison with its assigned team.');
  }
  const format = { type: 'object', additionalProperties: false, required: ['exercise'],
    properties: { exercise: { type: 'integer', enum: [1, 2] } } };
  return { format, guidance: `The previous advice did not pass validation. Choose the most useful ${game ? 'playtest' : 'screening'} exercise for this creator from the two supplied below. Use the question and available handoffs. Return JSON with only the exercise number.\n1. ${pair[0]}\n2. ${pair[1]}`,
    read(raw) {
      const result = JSON.parse(raw);
      if (!result || ![1, 2].includes(result.exercise) || Object.keys(result).length !== 1) throw new Error('Choose a supplied exercise.');
      return { status: 'completed', answer: 'Studio exercise · ' + pair[result.exercise - 1] };
    } };
}
