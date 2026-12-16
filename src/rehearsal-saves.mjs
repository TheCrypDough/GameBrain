import { isDeepStrictEqual } from 'node:util';
import { browserQaProfiles } from './browser-qa-plan.mjs';
import { cueTime } from './stage-sound.mjs';
import { rehearsalProposals } from './rehearsal-review.mjs';

// Match the numbered check, not just its text. Several decisions can have
// the same wording. A passed comparison says nothing about player intent.
export function testedTrial({ review, advice }, reports) {
  const [setbacks, victory] = reports;
  if (reports.length !== 2 || setbacks.storyRun !== 'setbacks' || victory.storyRun !== 'victory' ||
      setbacks.mission_id !== victory.mission_id || setbacks.profile !== victory.profile ||
      setbacks.revisionId !== victory.revisionId || setbacks.manifestSha256 !== victory.manifestSha256) return;
  const scene = advice.field === 'scene';
  const run = scene ? victory : setbacks;
  const selector = scene ? '#scene' : '#feedback';
  const position = run.steps.flatMap((step, i) =>
    step.operation === 'expect text' && step.selector === selector && step.value ? [i] : [])[review.point.index];
  if (position === undefined || run.steps[position].value !== advice.value) return;
  const verified = run.passed > position;
  const status = verified ? 'matched the saved text' : 'was not confirmed';
  const summary = `${browserQaProfiles[run.profile]} · ${review.point.label} ${scene ? 'clue' : 'consequence'} ${status}. ` +
    `Mistakes and recovery ${setbacks.outcome} (${setbacks.passed}/${setbacks.total}). Victory ${victory.outcome} (${victory.passed}/${victory.total}).`;
  return { summary, verified, job: run.id, missionId: run.mission_id, reports: reports.map(report => report.id) };
}

export function renderedTrial({ review }, board, render) {
  // A draft can be rendered against this board without saving its edits.
  // Compare the whole recipe so earlier changes cannot shift this shot.
  const { animatic } = render;
  if (!animatic || animatic.id !== board.id || animatic.version !== board.version ||
      board.format !== render.format || board.shots.some(shot => shot.video || !shot.standIn) ||
      !isDeepStrictEqual(animatic.shots, board.shots.map(({ id, standIn }) => ({ id, ...standIn }))) ||
      animatic.shots.reduce((sum, shot) => sum + shot.seconds, 0) !== render.durationSeconds) return;
  const index = review.point.index;
  const shot = animatic.shots[index];
  const start = animatic.shots.slice(0, index).reduce((sum, item) => sum + item.seconds, 0);
  const end = start + shot.seconds;
  const onset = shot.sound === 'silence' ? 'Silent stand-in.' :
    `Sound scheduled at ${Number((start + cueTime(shot)).toFixed(3))} s in the preview.`;
  const summary = `MP4 · ${render.durationSeconds} s · 24 fps · audio track checked. ${review.point.label} runs from ${start} to ${end} s. ${onset}`;
  return { summary, start, end, job: render.id, missionId: render.mission_id, sha256: render.preview.sha256 };
}

// A trial is private editing history. Keep its references out of the exported
// build, storyboard content, revision evidence and approved project decisions.
export const rehearsalSaveSchema = `
  CREATE TABLE IF NOT EXISTS rehearsal_save (
    mission_id TEXT NOT NULL REFERENCES mission(id),
    selection TEXT NOT NULL CHECK (selection IN ('A', 'B')),
    revision_id TEXT UNIQUE REFERENCES revision(id),
    storyboard_id TEXT,
    version INTEGER,
    UNIQUE(storyboard_id, version),
    FOREIGN KEY(storyboard_id, version) REFERENCES storyboard_version(storyboard_id, version),
    CHECK ((revision_id IS NOT NULL AND storyboard_id IS NULL AND version IS NULL)
        OR (revision_id IS NULL AND storyboard_id IS NOT NULL AND version IS NOT NULL))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS rehearsal_save_review ON rehearsal_save(mission_id);
  PRAGMA user_version = 106;
`;

export function createRehearsalSaves(db, readReview) {
  // Inside the storyboard write, prove that the only difference from the
  // earlier cut is the chosen trial, with no intervening storyboard edits.
  function canContinue(projectId, source, { trialMission, trialOption }, before, content) {
    if (!trialMission || !['A', 'B'].includes(trialOption)) return false;
    const review = readReview(projectId, source, trialMission);
    if (!review.comparisonId || review.stale || review.superseded || !review.complete ||
        review.expectedHead <= source.version || !review.steps.every(step => step.advice)) return false;
    const { field, value } = rehearsalProposals(review)[trialOption === 'A' ? 0 : 1].advice;
    const copy = structuredClone(before);
    copy.shots[review.point.index].standIn[field] = field === 'seconds' ? Number(value) : value;
    return isDeepStrictEqual(copy, content);
  }

  // Called only inside the transaction that created the destination. A retry
  // that finds an existing storyboard version must never reassign its credit.
  function record(projectId, source, { trialMission, trialOption }, destination, content) {
    if (!trialMission || !['A', 'B'].includes(trialOption)) return;
    const review = readReview(projectId, source, trialMission);
    if (!review.complete || review.stale || !review.steps.every(step => step.advice)) return;
    const { index } = review.point;
    const { field, value } = rehearsalProposals(review)[trialOption === 'A' ? 0 : 1].advice;
    const game = source.kind === 'game';
    const saved = game ? content.turns[index] : content.shots[index]?.standIn;
    if (!saved || String(saved[field]) !== value || (field === 'cue' && saved.sound === 'silence')) return;
    db.prepare('INSERT INTO rehearsal_save VALUES (?, ?, ?, ?, ?)').run(trialMission, trialOption,
      game ? destination : null, game ? null : source.id, game ? null : destination);
  }

  function get(projectId, target) {
    const game = target.kind === 'game';
    const row = db.prepare(`SELECT s.selection, s.mission_id, t.input -> '$.rehearsalRequest.source' AS source
      FROM rehearsal_save s JOIN mission m ON m.id = s.mission_id
      JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND ${game ? 's.revision_id = ?' : 's.storyboard_id = ? AND s.version = ?'}`)
      .get(projectId, target.id, ...(game ? [] : [target.version]));
    if (!row) return;
    const review = readReview(projectId, JSON.parse(row.source), row.mission_id);
    const proposal = rehearsalProposals(review)[row.selection === 'A' ? 0 : 1];
    return { review, target, selection: row.selection, ...proposal };
  }

  function destinations(projectId, missionId) {
    return db.prepare(`SELECT s.selection, s.revision_id, r.label, s.storyboard_id, s.version,
        (SELECT json_group_array(json_object('id', id, 'profile', profile, 'verdict', verdict)) FROM (
          SELECT c.id, j.result ->> '$.browserQa.profile' AS profile, c.verdict
          FROM crew_comparison k JOIN revision_comparison c ON c.id = k.comparison_id
          JOIN local_job j ON j.id = k.revised_job WHERE k.review_id = s.mission_id AND c.project_id = m.project_id AND
            (c.candidate_id = s.revision_id OR (j.result ->> '$.animatic.id' = s.storyboard_id
             AND j.result ->> '$.animatic.version' = s.version)) ORDER BY k.rowid DESC LIMIT 8)) AS comparisons
      FROM rehearsal_save s JOIN mission m ON m.id = s.mission_id
      LEFT JOIN revision r ON r.id = s.revision_id AND r.project_id = m.project_id
      WHERE m.project_id = ? AND s.mission_id = ? ORDER BY s.rowid DESC LIMIT 8`).all(projectId, missionId)
      .map(({ comparisons, ...save }) => ({ ...save, comparisons: JSON.parse(comparisons) }));
  }
  return { record, get, destinations, canContinue };
}
