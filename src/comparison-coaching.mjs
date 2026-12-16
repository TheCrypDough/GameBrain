import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { prototypeReport, savedGame } from './production-handoff.mjs';
import { findSpecialist, specialistNamed } from './specialist-roster.mjs';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { outcomeLabel, outcomeTiming } from './film-outcomes.mjs';
import { releaseExperiment } from './release-experiment.mjs';
import { comparisonChanges, selectedChanges } from './comparison-changes.mjs';

// Resolve both sides from the render that actually made the candidate. The
// current timeline, latest edit mission and a matching title are insufficient.
export function screeningChoice(db, projectId, revisionId) {
  const row = db.prepare(`SELECT a.input -> '$.editScan.review' AS review, a.input -> '$.clips' AS original,
      j.input -> '$.clips' AS selected, j.input ->> '$.editRender.variant' AS variant,
      j.result ->> '$.durationSeconds' AS duration, p.sha256,
      a.input ->> '$.editScan.cutId' AS cutId, j.id AS renderId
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
    WHERE t.mission_id = ? AND r.state = 'completed' AND t.input ->> '$.comparisonQa.comparisonId' = ?
    ORDER BY t.position`).all(shared.id, pair.id)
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
  const experiment = db.prepare('SELECT brief_id, candidate_ms FROM release_experiment_comparison WHERE comparison_id = ?').get(pair.id);
  let study = gameStudy(db, reports, projectId, pair);
  if (!study) {
    const edit = screeningChoice(db, projectId, pair.candidate_id);
    if (!edit || edit.review.revisionId !== pair.baseline_id) return;
    // Another note can point at a different instant in the very same cut.
    // An explicit mark also takes precedence over any inferred timing.
    if (experiment && (experiment.candidate_ms !== null || experiment.brief_id !== edit.review.noteId)) return;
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
    film ? ['Editor', 'Choose a viewing exercise and question that fit the saved timeline and the creator’s concern.']
      : ['Gameplay Designer', 'Compare the intended first moves when available. Give the player one thing to try in both versions that tests the creator’s question.'],
    film ? ['Sound Effects Designer', 'Read the Editor’s suggestion. Give one listening check the creator can try in both cuts. Timing data cannot establish what a sound does.']
      : ['Playability Specialist', 'Use the designer’s suggestion. Explain what the recorded steps can establish and what the creator still needs to try.'],
    [film ? 'Cinematics & Editorial Lead' : 'Game Systems Lead',
      'Bring both specialists’ reports together. Teach one short comparison the creator can do, and explain what different results would mean. Leave the verdict to the creator.']
  ];
}

export function comparisonRoles(kind) {
  return comparisonCrew(kind).slice(0, 2).map(([name]) => specialistNamed(name).id);
}

// A creator may compare two playable cuts without starting a release
// experiment. Use the two pinned paths, never the draft or a guest's report.
function pathDiscussion(db, projectId, pair) {
  const row = db.prepare(`SELECT f.brief_id, n.outcome, f.candidate, a.build AS original, b.build AS revision
    FROM film_outcome_comparison f JOIN revision_comparison c ON c.id = f.comparison_id
    JOIN film_outcome_note n ON n.brief_id = f.brief_id
    JOIN canvas_note p ON p.brief_id = n.brief_id AND p.revision_id = c.baseline_id
    JOIN revision_web_build a ON a.revision_id = c.baseline_id
    JOIN revision_web_build b ON b.revision_id = c.candidate_id
    WHERE c.id = ? AND c.project_id = ?`).get(pair.id, projectId);
  if (!row) return;
  const paths = [row.outcome, row.candidate].map(value => JSON.parse(value));
  for (const [i, value] of [row.original, row.revision].entries()) {
    const build = JSON.parse(value);
    if (!build.playableFilm || webBuildFingerprint(build) !== paths[i].manifest) {
      throw new StudioError('Reopen the saved films before asking the team.', 409);
    }
  }
  const crew = ['Editor', 'Playability Specialist', 'Cinematics & Editorial Lead'];
  const roles = crew.slice(0, 2).map(name => specialistNamed(name).id);
  const evidence = { kind: 'film', medium: 'branching',
    labels: paths.map(ref => outcomeLabel(ref) + ' · ' + outcomeTiming(ref)),
    repeats: paths.map(ref => ref.trigger === 'wait' ? 'Wait without choosing until the scene changes.' :
      'Choose “' + ref.action + '” again.') };
  const signature = createHash('sha256').update(JSON.stringify([pair.id, pair.baseline_id, pair.candidate_id,
    row.brief_id, roles, paths, evidence])).digest('hex');
  return { pathNoteId: row.brief_id, playable: true, crew, roles, evidence, signature };
}

// A post-verdict discussion can start without a paired automated test or
// a guided build. Keep this separate from comparisonStudy: a creator's
// observations cannot establish an automated pass or a timeline match.
export function comparisonDiscussion(db, reports, projectId, pair, crewTests) {
  if (!pair.verdict) return;
  const link = db.prepare(`SELECT e.brief_id, e.candidate_ms, f.outcome, p.candidate
    FROM release_experiment_comparison e JOIN revision_comparison c ON c.id = e.comparison_id
    LEFT JOIN film_outcome_note f ON f.brief_id = e.brief_id
    LEFT JOIN film_outcome_comparison p ON p.comparison_id = c.id AND p.brief_id = e.brief_id
    WHERE c.project_id = ? AND c.id = ?`).get(projectId, pair.id);
  if (!link) return pathDiscussion(db, projectId, pair) ?? comparisonStudy(db, reports, projectId, pair);
  const study = comparisonStudy(db, reports, projectId, pair);
  const test = releaseExperiment(db, projectId, link.brief_id);
  if (!test || test.revisionId !== pair.baseline_id) throw new StudioError('Reopen the original experiment.', 409);
  const kind = test.kind === 'other' ? 'audience' : test.kind === 'game' ? 'game' : 'film';
  const returning = test.crewTest ? crewTests.reviewers(projectId, test) : test.returningRoles;
  const standard = kind === 'audience' ? ['Audience Researcher', test.lead, 'Marketing & Audience Lead']
    : comparisonCrew(kind).map(([name]) => name);
  // Older comparisons keep their original two-craft contract and signature.
  if (!standard.includes(test.lead)) standard[1] = test.lead;
  const roles = returning ?? standard.slice(0, 2).map(name => specialistNamed(name).id);
  const crew = returning ? [...roles.map(id => findSpecialist(id)?.name), standard.at(-1)] : standard;
  if (returning && (roles.length < 2 || crew.includes(undefined) || new Set(crew).size !== crew.length)) {
    throw new StudioError('Reopen the original team for this test.', 409);
  }
  const source = db.prepare(`SELECT EXISTS(SELECT 1 FROM revision_web_build WHERE revision_id = v.id) AS web,
      EXISTS(SELECT 1 FROM revision_preview WHERE revision_id = v.id) AS preview
    FROM revision v WHERE project_id = ? AND id = ?`).get(projectId, pair.candidate_id);
  const original = { source: test.source, clipId: null, ms: test.ms };
  if (test.source === 'clip') original.clipId = db.prepare('SELECT clip_id FROM canvas_note WHERE brief_id = ?').get(link.brief_id).clip_id;
  const inferred = study?.evidence.kind === 'film' && study.noteId === link.brief_id ? study.evidence.candidateMs : undefined;
  const ms = link.candidate_ms ?? inferred ?? null;
  const candidate = { source: source.preview && (ms !== null || test.source === 'preview' || !source.web) ? 'preview'
    : source.web ? 'web' : 'revision', clipId: null, ms };
  const sides = [original, candidate];
  const paths = test.path && [JSON.parse(link.outcome), JSON.parse(link.candidate)];
  if (paths && (!paths.every(Boolean) || candidate.source !== 'web')) throw new StudioError('Reopen the saved playable paths.', 409);
  const labels = paths ? paths.map(path => outcomeLabel(path) + ' · ' + outcomeTiming(path)) :
    sides.map(view => ({ revision: 'Revision notes', clip: 'Gameplay clip', web: 'Player', preview: 'Screening' })[view.source] +
      (view.ms === null ? '' : ' · ' + (view.ms / 1000).toFixed(3) + ' s'));
  const repeats = sides.map((view, i) => {
    const path = paths?.[i];
    if (path) return path.trigger === 'wait' ? 'Wait without choosing until the scene changes.'
      : 'Choose “' + path.action + '” again.';
    if (view.source === 'clip' || view.source === 'preview') return view.ms === null
      ? 'Replay the same moment under the same conditions.'
      : 'Replay the moment at ' + (view.ms / 1000).toFixed(3) + ' s under the same conditions.';
    if (test.kind === 'branching') return 'Play the same sequence of choices from the beginning.';
    if (test.kind === 'game') return 'Repeat the same inputs at the same pace.';
    return 'Repeat the same steps on the same device.';
  });
  const evidence = { kind, medium: test.kind, labels, repeats, suggestion: test.change };
  if (returning) evidence.check = { author: test.lead, instructions: test.returningCheck ?? test.repeat };
  const changes = comparisonChanges(db, projectId, pair, test, paths);
  if (changes) evidence.recordedChanges = sides.map((_, i) => selectedChanges(changes, i));
  if (changes?.renders) evidence.renders = changes.renders;
  const signature = createHash('sha256').update(JSON.stringify([pair.id, pair.baseline_id, pair.candidate_id,
    pair.criterion, link.brief_id, roles, sides, paths, evidence, study?.signature])).digest('hex');
  return { signature, evidence, sides, roles, crew, guided: study, playable: Boolean(paths), experimentNoteId: link.brief_id,
    ...(changes?.listening && { listening: changes.listening }) };
}

export function comparisonReports(pair, study) {
  return study.frames?.map(({ id }, i) => ({ id, revisionId: i ? pair.candidate_id : pair.baseline_id }));
}

const operationNames = new Map(Object.entries({
  click: 'Click', tap: 'Tap', press: 'Key press', select: 'Select',
  'expect text': 'Text check', 'expect value': 'Value check', 'expect visible': 'Visibility check',
  'expect hidden': 'Hidden check', 'expect pixel': 'Pixel check', 'expect touch': 'Touch check', 'expect log': 'Log check',
  'expect event': 'Cinematic event check'
}));

export function browserSequence({ profile, total, passed, outcome, completedOperations, firstUnfinished }) {
  if (!['desktop', 'phone'].includes(profile) || !Number.isInteger(total) || total < 1 || total > 16 ||
      !Number.isInteger(passed) || passed < 0 || passed > total || !Array.isArray(completedOperations) ||
      completedOperations.length !== passed || !completedOperations.every(op => operationNames.has(op)) ||
      !['passed', 'failed'].includes(outcome)) return;
  const steps = completedOperations.map(op => operationNames.get(op));
  if (passed < total) {
    if (outcome !== 'failed' || !operationNames.has(firstUnfinished)) return;
    steps.push('Stopped at step ' + (passed + 1) + ' · ' + operationNames.get(firstUnfinished));
  } else if (firstUnfinished !== undefined) return;
  return steps.join(' → ');
}

// Build the handoff from the two selected revisions. A later Canvas pin,
// another playtest and the creator's private verdict are not source material.
export function comparisonPlanSource(pair, study, revisionId) {
  const index = [pair.baseline_id, pair.candidate_id].indexOf(revisionId);
  if (index < 0 || !pair.verdict || !study) throw new StudioError('Choose a reviewed version from this comparison.', 409);
  const { evidence, frames, signature } = study;
  const film = evidence.kind === 'film';
  const side = index ? 'Revision' : 'Original';
  if (study.pathNoteId) {
    const summary = 'Original · ' + evidence.labels[0] + '\nRevision · ' + evidence.labels[1];
    const repeat = evidence.repeats[index];
    return { kind: 'direct', author: 'Playable film comparison', comparisonId: pair.id, comparisonSignature: signature,
      pathNoteId: study.pathNoteId, body: `Work from the ${side.toLowerCase()} film. ${repeat} Explain what the creator could test. A choice during playback can last only as long as the shot. You cannot see or hear the footage.`,
      canvasReference: { revisionId, label: index ? pair.candidate_label : pair.baseline_label,
        source: side + ' · Playable film comparison', evidence: summary, tests: [], playable: true,
        medium: evidence.medium, repeat, view: { source: 'web', clipId: null, ms: null } } };
  }
  if (study.experimentNoteId) {
    const summary = 'Original · ' + evidence.labels[0] + '\nRevision · ' + evidence.labels[1];
    const tests = evidence.medium === 'game' && study.sides[index].source === 'web' && study.guided?.evidence.tests?.[index];
    const sequence = tests && browserSequence(tests);
    // Only matched reports qualify. Console errors can fail the overall run
    // after every step completed, so a failure alone is not an interruption.
    const gameCheck = !sequence ? undefined : tests.firstUnfinished ? 'stopped'
      : tests.outcome === 'passed' && tests.completedOperations.at(-1) === 'expect text' ? 'text' : undefined;
    const tested = sequence ? [{ id: study.guided.frames[index].id, profile: tests.profile,
      passed: tests.passed, outcome: tests.outcome, sequence }] : [];
    const render = evidence.renders?.[index];
    return { kind: 'direct', author: 'Revision comparison', comparisonId: pair.id, comparisonSignature: signature,
      experimentNoteId: study.experimentNoteId, reports: study.guided && comparisonReports(pair, study.guided),
      earlierSuggestion: evidence.suggestion,
      body: `${pair.criterion}\nWork from the ${side.toLowerCase()} version. Preserve the selected action or timing. Describe one observable test for the creator.`,
      canvasReference: { revisionId, label: index ? pair.candidate_label : pair.baseline_label,
        source: side + ' · Revision comparison', tests: tested, evidence: summary, view: study.sides[index],
        ...(evidence.check && { returningRoles: study.roles, teamCheck: evidence.check }),
        repeat: evidence.repeats[index], medium: evidence.medium, selectedEvidence: evidence.labels[index],
        ...(evidence.recordedChanges && { recordedChanges: evidence.recordedChanges[index] }),
        ...(gameCheck && { gameCheck }),
        ...(render && { render: study.playable ? { summary: render.summary } : render }),
        ...(study.playable && { playable: true }) } };
  }
  const ms = film ? (index ? evidence.candidateMs : evidence.originalMs) ?? null : null;
  const test = evidence.tests?.[index];
  const tests = test ? [{ id: frames[index].id, profile: test.profile, passed: test.passed, outcome: test.outcome }] : [];
  const seconds = value => (value / 1000).toFixed(3) + ' s';
  const summary = film
    ? `Original mark · ${seconds(evidence.originalMs)}. ${evidence.match === 'unique'
        ? 'Revision mark · ' + seconds(evidence.candidateMs) + '.' : 'No unique matching time in the revision.'} These are picture timings. Sound and action are unverified.`
    : test ? evidence.tests.map((result, i) => `${i ? 'Revision' : 'Original'} · ${result.profile} · ${result.passed}/${result.total} checks passed`).join('. ') +
        (evidence.sameSteps ? '. Same steps.' : '. Different tests or devices.')
      : 'No paired test supplied. Check the first move in both games.';
  const label = index ? pair.candidate_label : pair.baseline_label;
  return { kind: 'direct', author: 'Revision comparison', comparisonId: pair.id, comparisonSignature: signature,
    reports: comparisonReports(pair, study),
    body: `${pair.criterion}\n${summary}\nWork from the ${side.toLowerCase()} version. Suggest changes for the creator to try. Do not claim to have seen or heard the work.`,
    canvasReference: { revisionId, label, source: side + ' · Revision comparison', tests, evidence: summary,
      view: { source: film ? 'preview' : 'web', clipId: null, ms } } };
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

// The cut metadata contains no observations about onscreen action or sound.
// A text specialist can select a technique and a question without asserting
// that an event was present. Games use these choices only for a retry.
export function coachingExercises(role, evidence) {
  const game = evidence.kind === 'game';
  const matched = evidence.match === 'unique';
  const timing = matched && evidence.shiftMs
    ? `Does seeing the marked picture ${evidence.shiftMs < 0 ? 'earlier' : 'later'} change how long the wait feels?`
    : 'Which version gives you time to understand the action?';
  const pair = {
    editor: [
      matched ? 'Mute both cuts and replay each mark.' : 'Mute both cuts and watch them in full.',
      'Watch each cut from the beginning without looking at the clock.'
    ],
    'sound-effects-designer': [
      'Listen with your eyes closed. Open them where you expect the picture to change, then replay to check your guess.',
      'Replay each version with sound, then muted.'
    ],
    'cinematics-editorial-lead': [
      'Watch each cut once in silence and once with sound.',
      'Watch both versions with sound, then reverse the order and watch them muted.'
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
  const questions = {
    editor: [timing, 'Where does your attention land when the picture changes?'],
    'sound-effects-designer': ['Does hearing the soundtrack change when you expect the next cut?',
      'Which version feels more rushed when you listen to it?'],
    'cinematics-editorial-lead': ['Does your preference change when you hear the soundtrack?', timing]
  }[role];
  const choice = { type: 'integer', enum: [1, 2] };
  const format = { type: 'object', additionalProperties: false, required: ['exercise'],
    properties: { exercise: choice } };
  if (questions) {
    format.required.push('question');
    format.properties.question = choice;
  }
  const guidance = 'Use the creator’s goal and earlier handoffs to choose the most useful ' +
    (game ? 'playtest exercise. Return JSON with the exercise number.' :
      'screening exercise and a compatible question. You have timeline data only. Return JSON with the exercise and question numbers.') +
    `\nExercises\n1. ${pair[0]}\n2. ${pair[1]}` + (questions ? `\nQuestions\n1. ${questions[0]}\n2. ${questions[1]}` : '');
  return { format, guidance,
    read(raw) {
      const result = JSON.parse(raw);
      if (!result || Object.keys(result).length !== format.required.length ||
          !format.required.every(key => choice.enum.includes(result[key]))) throw new Error('Choose a supplied exercise.');
      const question = questions ? ' ' + questions[result.question - 1] : '';
      return { status: 'completed', answer: 'Studio exercise · ' + pair[result.exercise - 1] + question };
    } };
}
