import { replayPractice } from './replay-coach.mjs';

// A comparison belongs to a particular conversation only when the creator
// opens it from that experiment. Two notes can describe the same pair.
export const releaseExperimentSchema = `
  CREATE TABLE IF NOT EXISTS release_experiment_comparison (
    comparison_id TEXT PRIMARY KEY REFERENCES revision_comparison(id),
    brief_id TEXT NOT NULL REFERENCES canvas_note(brief_id),
    candidate_ms INTEGER CHECK(candidate_ms BETWEEN 0 AND 86399999)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS release_experiments_by_note ON release_experiment_comparison(brief_id);
  PRAGMA user_version = 83;
`;

export const experimentEditSchema = `
  CREATE TABLE IF NOT EXISTS experiment_direction (
    brief_id TEXT PRIMARY KEY REFERENCES canvas_note(brief_id),
    mission_id TEXT NOT NULL REFERENCES mission(id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS screening_copy (
    brief_id TEXT PRIMARY KEY REFERENCES canvas_note(brief_id),
    cut_id TEXT NOT NULL UNIQUE REFERENCES content_cut(id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS screening_assembly (
    render_id TEXT PRIMARY KEY REFERENCES local_job(id),
    revision_id TEXT NOT NULL UNIQUE REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version = 84;
`;

// Older directions and new lead drafts use the saved lead proposal.
// Record a separate origin only when the creator starts from a specialist.
export const experimentContributionSchema = `
  CREATE TABLE IF NOT EXISTS experiment_contribution (
    brief_id TEXT PRIMARY KEY REFERENCES experiment_direction(brief_id),
    task_id TEXT NOT NULL REFERENCES mission_task(id)
  ) STRICT;
  PRAGMA user_version = 85;
`;

// Ordinary comparisons can have two editable options. Unlike an experiment
// neither is necessarily a repeat check. Older unlinked notes stay unlinked.
export const comparisonDirectionSchema = `
  CREATE TABLE IF NOT EXISTS comparison_option_note (
    brief_id TEXT PRIMARY KEY REFERENCES canvas_note(brief_id),
    mission_id TEXT NOT NULL REFERENCES mission(id),
    option_index INTEGER NOT NULL CHECK(option_index IN (0, 1))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS comparison_options_by_mission ON comparison_option_note(mission_id);
  CREATE INDEX IF NOT EXISTS experiment_directions_by_mission ON experiment_direction(mission_id);
  PRAGMA user_version = 86;
`;

function latestComparison(db, projectId, revisionId, noteId) {
  return db.prepare(`SELECT c.id, c.verdict, v.label FROM release_experiment_comparison e
    JOIN revision_comparison c ON c.id = e.comparison_id JOIN revision v ON v.id = c.candidate_id
    WHERE c.project_id = ? AND c.baseline_id = ? AND e.brief_id = ? ORDER BY c.rowid DESC LIMIT 1`)
    .get(projectId, revisionId, noteId);
}

// Only follow work explicitly started from this direction. Another note on
// the same version (or even the same frame) can have entirely different edits.
export function reviewDirections(db, projectId, missionId, limit, crewResult) {
  const choices = crewResult ? `
      SELECT d.brief_id, r.mission_id, NULL AS option_index FROM crew_test_direction d
      JOIN crew_test_result r ON r.id = d.result_id WHERE r.mission_id = ? AND d.result_id = ?` : `
      SELECT brief_id, mission_id, NULL AS option_index FROM experiment_direction WHERE mission_id = ?
      UNION ALL
      SELECT brief_id, mission_id, option_index FROM comparison_option_note WHERE mission_id = ?`;
  const notes = db.prepare(`WITH choices AS (${choices})
    SELECT b.id AS noteId, b.body, n.revision_id AS revisionId, n.source, n.position_ms AS ms,
      v.label, d.option_index AS optionIndex, t.specialist AS contributor, f.outcome, x.cut_id AS copyId,
      checkup.lead, checkup.instructions
    FROM choices d JOIN mission m ON m.id = d.mission_id
    JOIN canvas_note n ON n.brief_id = d.brief_id
    JOIN project_brief b ON b.id = n.brief_id AND b.project_id = m.project_id
    JOIN revision v ON v.id = n.revision_id AND v.project_id = m.project_id
    LEFT JOIN film_outcome_note f ON f.brief_id = b.id
    LEFT JOIN screening_copy x ON x.brief_id = b.id
    LEFT JOIN crew_test_direction checkup ON checkup.brief_id = b.id
    LEFT JOIN experiment_contribution c ON c.brief_id = b.id
    LEFT JOIN mission_task t ON t.id = c.task_id AND t.mission_id = m.id
    WHERE m.project_id = ? AND (c.task_id IS NULL OR t.id IS NOT NULL)
    ORDER BY b.rowid DESC LIMIT ?`).all(missionId, crewResult || missionId, projectId, limit);
  if (!notes.length) return [];
  // A new mission can still need approval while a previous version remains
  // playable. Keep work in progress separate from the last verified output.
  const activity = db.prepare(`SELECT m.id, m.state FROM mission m
    JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
    WHERE m.project_id = ? AND (
      (t.input ->> '$.directionBuild.noteId' = ? AND t.input ->> '$.directionBuild.baseline' = ?)
      OR (m.brief_id = ? AND t.input ->> '$.prototype.sourceId' = ?)
      OR (t.input ->> '$.editScan.review.noteId' = ? AND t.input ->> '$.editScan.review.revisionId' = ?)
      OR (t.action = 'render' AND t.input ->> '$.cutId' = ?)
    ) ORDER BY m.rowid DESC LIMIT 1`);
  const nextTask = db.prepare(`SELECT t.specialist, r.state AS status FROM mission_task t
    LEFT JOIN mission_run r ON r.task_id = t.id WHERE t.mission_id = ? AND r.state IS NOT 'completed'
    ORDER BY t.position LIMIT 1`);
  const build = db.prepare(`SELECT v.id, v.label FROM mission m
    JOIN mission_task t ON t.mission_id = m.id AND t.action = 'build'
    JOIN revision v ON v.id = t.input ->> '$.prototype.revisionId' AND v.mission_id = m.id AND v.project_id = m.project_id
    WHERE m.project_id = ? AND m.brief_id = ? AND t.input ->> '$.prototype.sourceId' = ?
    ORDER BY v.rowid DESC LIMIT 1`);
  // A copied scene has a render but no standalone screening revision. Follow
  // the exact render into its assembled movie, never a different use of its bytes.
  const render = db.prepare(`SELECT j.id AS renderId, v.id, v.label, a.id AS movieId FROM mission m
    JOIN mission_task t ON t.mission_id = m.id AND t.action = 'render'
    JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
    JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.status = 'completed'
    LEFT JOIN revision_preview p ON p.id = j.result ->> '$.preview.id' AND p.sha256 = j.result ->> '$.preview.sha256'
    LEFT JOIN revision v ON v.id = p.revision_id AND v.mission_id = m.id AND v.project_id = m.project_id
    LEFT JOIN screening_assembly s ON s.render_id = j.id
    LEFT JOIN revision a ON a.id = s.revision_id AND a.project_id = m.project_id
    WHERE m.project_id = ? AND j.provider = 'ffmpeg' AND j.input ->> '$.cutId' = ?
      AND j.result ->> '$.preview.id' IS NOT NULL AND j.result -> '$.cueTrial' IS NULL
      AND (? OR (v.id IS NOT NULL AND t.input ->> '$.screeningNoteId' = ?))
    ORDER BY j.rowid DESC LIMIT 1`);
  return notes.map(({ body, outcome, lead, instructions, ...note }) => {
    const { noteId, revisionId, copyId, source } = note;
    const mission = activity.get(projectId, noteId, revisionId, noteId, revisionId, noteId, revisionId, copyId);
    return { ...note, direction: body.split('\n').slice(outcome ? 3 : 1).join('\n'),
      ...(lead && { check: { lead, instructions } }),
      outcome: outcome && JSON.parse(outcome),
      work: mission && { ...mission, next: nextTask.get(mission.id) },
      latest: latestComparison(db, projectId, revisionId, noteId),
      result: copyId ? render.get(projectId, copyId, outcome ? 1 : 0, noteId)
        : !outcome && ['web', 'clip'].includes(source) ? build.get(projectId, noteId, revisionId) : undefined };
  });
}

// The edit and the observation method are separate. Older lead replies
// combine them in the goal. Keep unfamiliar wording intact for review.
export function proposedEdit(option, repeat) {
  const prefix = 'In a separate revision · ';
  return option.goal.startsWith(prefix) && option.goal.endsWith('\n' + repeat)
    ? option.goal.slice(prefix.length, -repeat.length - 1) : option.goal;
}

// Each new direction starts its own experiment. Resolve one immutable
// discussion directly, even after a long sequence of comparisons and edits.
function directionExperiment(db, projectId, noteId) {
  const row = db.prepare(`SELECT m.id, n.revision_id, n.position_ms, n.source, v.label, b.body,
      c.id AS comparison_id, c.criterion, f.brief_id AS path_note,
      j.input -> '$.canvasReplyPlan.source.canvasReference' AS reference,
      j.result -> '$.leadProposal.options' AS options, picked.task_id,
      j.input -> '$.canvasReplyPlan.team.replies[1]' AS contributor
    FROM experiment_direction d JOIN canvas_note n ON n.brief_id = d.brief_id
    LEFT JOIN experiment_contribution picked ON picked.brief_id = d.brief_id
    JOIN project_brief b ON b.id = n.brief_id JOIN revision v ON v.id = n.revision_id
    JOIN mission m ON m.id = d.mission_id AND m.project_id = v.project_id
    JOIN mission_task t ON t.mission_id = m.id
    JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
    JOIN local_job j ON j.task_id = t.id AND j.id = r.delivery_id AND j.status = 'completed'
    JOIN revision_comparison c ON c.id = j.input ->> '$.canvasReplyPlan.source.comparisonId'
      AND c.project_id = m.project_id
    LEFT JOIN film_outcome_note f ON f.brief_id = n.brief_id
    WHERE d.brief_id = ? AND v.project_id = ? AND j.input ->> '$.canvasReplyPlan.team.missionId' = m.id`)
    .get(noteId, projectId);
  if (!row) return;
  const ref = JSON.parse(row.reference);
  const [keep, edit] = JSON.parse(row.options);
  const member = row.task_id && JSON.parse(row.contributor);
  if (row.task_id && (member?.postId !== row.task_id || !member.replayEdit?.change)) return;
  const check = keep.tasks[0];
  const method = replayPractice(ref, check.instructions);
  return { noteId, revisionId: row.revision_id, label: row.label, missionId: row.id,
    ...(method && { lesson: { compare: method.compare, hint: method.hint } }),
    source: row.source, ms: row.position_ms, kind: ref.medium, lead: check.specialist,
    ...(ref.returningRoles && { returningRoles: ref.returningRoles, returningCheck: check.instructions }),
    direction: row.body.split('\n').slice(row.path_note ? 3 : 1).join('\n'), comparisonId: row.comparison_id,
    // Only the proposal, never the creator's private wording, is background
    // for the next discussion. The question can change on the next comparison.
    change: member ? member.replayEdit.change : proposedEdit(edit, ref.repeat),
    ...(member && { contributor: member.author }), question: row.criterion, path: Boolean(row.path_note),
    repeat: ref.repeat + ' ' + check.instructions, latest: latestComparison(db, projectId, row.revision_id, noteId) };
}

function crewExperiment(db, projectId, noteId) {
  const row = db.prepare(`SELECT n.revision_id AS revisionId, n.source, n.position_ms AS ms, v.label,
      b.body, d.lead, d.question, d.instructions AS repeat, d.kind, d.result_id AS resultId,
      r.mission_id AS missionId, f.brief_id AS path
    FROM crew_test_direction d JOIN crew_test_result r ON r.id = d.result_id
    JOIN canvas_note n ON n.brief_id = d.brief_id JOIN project_brief b ON b.id = n.brief_id
    JOIN revision v ON v.id = n.revision_id AND v.project_id = b.project_id
    JOIN mission m ON m.id = r.mission_id AND m.project_id = v.project_id
    LEFT JOIN film_outcome_note f ON f.brief_id = d.brief_id
    WHERE d.brief_id = ? AND v.project_id = ?`).get(noteId, projectId);
  if (!row) return;
  const { body, path, resultId, ...test } = row;
  const direction = body.split('\n').slice(path ? 3 : 1).join('\n');
  return { ...test, noteId, path: Boolean(path), crewTest: { resultId }, direction, change: direction,
    latest: latestComparison(db, projectId, row.revisionId, noteId) };
}

// Reuse the completed exchange, never regenerate a suggestion from today's
// release state. Older discussions have the same fixed answer format but no
// structured result. Decline to guess if either handoff is missing or unfamiliar.
export function releaseExperiment(db, projectId, noteId) {
  const saved = db.prepare(`SELECT m.id, n.revision_id, n.position_ms, n.source, v.label,
      a.input, r.answer AS advice, s.answer, j.result ->> '$.experiment' AS experiment,
      f.brief_id AS path_note
    FROM canvas_note n JOIN revision v ON v.id = n.revision_id
    JOIN mission m ON m.brief_id = n.brief_id AND m.project_id = v.project_id
    JOIN mission_task a ON a.mission_id = m.id AND a.position = 1
    JOIN mission_task b ON b.mission_id = m.id AND b.position = 2
    JOIN mission_run r ON r.task_id = a.id AND r.state = 'completed'
    JOIN mission_run s ON s.task_id = b.id AND s.state = 'completed'
    LEFT JOIN local_job j ON j.id = s.delivery_id AND j.task_id = b.id
    LEFT JOIN film_outcome_note f ON f.brief_id = n.brief_id
    WHERE v.project_id = ? AND n.brief_id = ? AND a.input ->> '$.releaseObservation.briefId' = n.brief_id
      AND a.input ->> '$.releaseObservation.revisionId' = n.revision_id`).get(projectId, noteId);
  if (!saved?.advice || !saved.answer) return directionExperiment(db, projectId, noteId) ?? crewExperiment(db, projectId, noteId);
  const { lead, kind, stage, observation, path, timing } = JSON.parse(saved.input).specialistWork.releaseObservation;
  if (!['review', 'changes', 'retest', 'screening'].includes(stage) || Boolean(path) !== Boolean(saved.path_note)) return;
  let experiment;
  if (saved.experiment) experiment = JSON.parse(saved.experiment);
  else {
    const match = /^Try one change in a separate version\n([^\n]+)\n\n([^\n]+\?)$/u.exec(saved.answer);
    if (!match) return;
    experiment = { change: match[1], question: match[2], repeat: saved.advice.split('\n\n')[0] };
  }
  const latest = latestComparison(db, projectId, saved.revision_id, noteId);
  return { noteId, revisionId: saved.revision_id, label: saved.label, missionId: saved.id,
    source: saved.source, ms: saved.position_ms, kind, lead, observation, path, timing, latest, ...experiment };
}
