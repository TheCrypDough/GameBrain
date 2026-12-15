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
  if (!saved?.advice || !saved.answer) return;
  const { lead, kind, stage, observation, path, timing } = JSON.parse(saved.input).specialistWork.releaseObservation;
  if (!['review', 'changes', 'retest', 'screening'].includes(stage) || Boolean(path) !== Boolean(saved.path_note)) return;
  let experiment;
  if (saved.experiment) experiment = JSON.parse(saved.experiment);
  else {
    const match = /^Try one change in a separate version\n([^\n]+)\n\n([^\n]+\?)$/u.exec(saved.answer);
    if (!match) return;
    experiment = { change: match[1], question: match[2], repeat: saved.advice.split('\n\n')[0] };
  }
  const latest = db.prepare(`SELECT c.id, c.verdict, v.label FROM release_experiment_comparison e
    JOIN revision_comparison c ON c.id = e.comparison_id JOIN revision v ON v.id = c.candidate_id
    WHERE c.project_id = ? AND c.baseline_id = ? AND e.brief_id = ? ORDER BY c.rowid DESC LIMIT 1`)
    .get(projectId, saved.revision_id, noteId);
  return { noteId, revisionId: saved.revision_id, label: saved.label, missionId: saved.id,
    source: saved.source, ms: saved.position_ms, kind, lead, observation, path, timing, latest, ...experiment };
}
