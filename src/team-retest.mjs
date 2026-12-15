import { checkFilmTime, filmComparisonTime, filmPreview } from './film-feedback.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { retestResults } from './workbench-store.mjs';

// Existing notes and manual retests stay independent. Only an explicit action
// on a chosen check adds a link. Never infer one from a matching revision.
export const teamRetestSchema = `
  CREATE TABLE IF NOT EXISTS team_check_note (
    brief_id TEXT PRIMARY KEY REFERENCES canvas_note(brief_id),
    check_id TEXT NOT NULL REFERENCES workbench_mission(mission_id),
    observation_id TEXT REFERENCES workbench_mission(mission_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS notes_by_check ON team_check_note(check_id);
  CREATE TABLE IF NOT EXISTS team_check_retest (
    retest_id TEXT PRIMARY KEY REFERENCES workbench_retest(id),
    check_id TEXT NOT NULL REFERENCES workbench_mission(mission_id),
    observation_id TEXT REFERENCES workbench_mission(mission_id),
    candidate_ms INTEGER CHECK(candidate_ms BETWEEN 0 AND 86399999)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS retests_by_check ON team_check_retest(check_id);
  PRAGMA user_version = 82;
`;

export function createTeamRetests(db, write, checks) {
  function versions(projectId, check) {
    const { revisionId, view } = check.reference;
    return db.prepare(`SELECT v.id, v.label FROM revision v
      LEFT JOIN revision_web_build b ON b.revision_id = v.id
      LEFT JOIN revision_preview p ON p.revision_id = v.id
      WHERE v.project_id = ? AND v.rowid > (SELECT rowid FROM revision WHERE id = ?)
        AND CASE ? WHEN 'web' THEN b.revision_id IS NOT NULL AND (json_type(b.build, '$.playableFilm') IS 'object') = ?
          WHEN 'preview' THEN p.revision_id IS NOT NULL ELSE 1 END
      ORDER BY v.rowid DESC`).all(projectId, revisionId, view.source, Number(check.film));
  }

  function observation(projectId, check, id) {
    if (!id) return;
    const row = db.prepare(`SELECT m.id, m.goal FROM mission m JOIN workbench_mission w ON w.mission_id = m.id
      JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.id = ? AND m.project_id = ? AND w.finding_id = ?
        AND t.input ->> '$.specialistWork.canvasSource.checkMissionId' = ?`).get(id, projectId, check.findingId, check.id);
    if (!row) throw new StudioError('Open observations from this check.', 409);
    return row;
  }

  function options(projectId, check, reply) {
    const notes = db.prepare(`SELECT n.brief_id AS id, b.body FROM team_check_note n
      JOIN project_brief b ON b.id = n.brief_id WHERE n.check_id = ? AND b.project_id = ?
      ORDER BY n.rowid DESC`).all(check.id, projectId);
    const history = db.prepare(`SELECT r.id, r.result, v.label, t.candidate_ms AS ms FROM team_check_retest t
      JOIN workbench_retest r ON r.id = t.retest_id JOIN revision v ON r.revision_id = v.id
      WHERE t.check_id = ? AND r.finding_id = ? AND v.project_id = ? ORDER BY r.rowid DESC`)
      .all(check.id, check.findingId, projectId);
    return { notes, history, versions: versions(projectId, check), observation: observation(projectId, check, reply?.id) };
  }

  function saved(projectId, check, id) {
    const row = db.prepare(`SELECT r.id, r.revision_id AS candidate, r.result, r.notes, v.label,
        t.candidate_ms AS ms, t.observation_id FROM team_check_retest t
      JOIN workbench_retest r ON r.id = t.retest_id JOIN revision v ON r.revision_id = v.id
      WHERE r.id = ? AND t.check_id = ? AND r.finding_id = ? AND v.project_id = ?`)
      .get(id, check.id, check.findingId, projectId);
    if (!row) throw new StudioError('Open a saved retest from this check.', 404);
    return { ...row, observation: observation(projectId, check, row.observation_id) };
  }

  function target(projectId, check, input, measurement) {
    const version = versions(projectId, check).find(v => v.id === input.candidate);
    if (!version) throw new StudioError('Choose a later version with the same kind of playback.', 409);
    const timed = check.reference.view.ms !== null;
    if (!timed && input.moment != null) throw new StudioError('Only a timed film check has a new moment.');
    const ms = timed ? checkFilmTime(filmPreview(db, projectId, version.id), filmComparisonTime(input.moment), measurement) : null;
    return { candidate: version.id, label: version.label, ms, observation: observation(projectId, check, input.observation) };
  }

  function record(projectId, checkId, input, measurement) {
    const id = input.requestId;
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id)) throw new StudioError('Reopen the retest form.');
    const result = choice(input.result, retestResults, 'retest result');
    const notes = required(input.notes, 'What happened on this version', 1400);
    return write(() => {
      const check = checks.open(projectId, checkId);
      const { candidate, ms, observation } = target(projectId, check, input, measurement);
      if (db.prepare('SELECT 1 FROM workbench_retest WHERE id = ?').get(id)) {
        const prior = saved(projectId, check, id);
        if (prior.candidate !== candidate || prior.ms !== ms || prior.observation?.id !== observation?.id ||
            prior.result !== result || prior.notes !== notes) {
          throw new StudioError('This retest is already saved. Start a new retest for different observations.', 409);
        }
        return id;
      }
      db.prepare('INSERT INTO workbench_retest VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, check.findingId, candidate, result, notes, new Date().toISOString());
      db.prepare('INSERT INTO team_check_retest VALUES (?, ?, ?, ?)').run(id, check.id, observation?.id ?? null, ms);
      return id;
    });
  }

  function attach(noteId, projectId, checkId, observationId, binding, created) {
    const check = checks.open(projectId, checkId);
    const { reference } = check;
    if (binding?.revisionId !== reference.revisionId || binding.source !== reference.view.source ||
        binding.ms !== reference.view.ms) throw new StudioError('Start the change on the reported version.', 409);
    const prior = observation(projectId, check, observationId)?.id ?? null;
    if (created) db.prepare('INSERT INTO team_check_note VALUES (?, ?, ?)').run(noteId, checkId, prior);
    else if (!db.prepare('SELECT 1 FROM team_check_note WHERE brief_id = ? AND check_id = ? AND observation_id IS ?')
      .get(noteId, checkId, prior)) throw new StudioError('Start a separate note for a different check.', 409);
  }

  return { options, saved, target, record, attach };
}
