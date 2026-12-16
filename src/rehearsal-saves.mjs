import { rehearsalProposals } from './rehearsal-review.mjs';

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
    return { review, selection: row.selection, ...proposal };
  }

  function destinations(projectId, missionId) {
    return db.prepare(`SELECT s.selection, s.revision_id, r.label, s.storyboard_id, s.version
      FROM rehearsal_save s JOIN mission m ON m.id = s.mission_id
      LEFT JOIN revision r ON r.id = s.revision_id AND r.project_id = m.project_id
      WHERE m.project_id = ? AND s.mission_id = ? ORDER BY s.rowid DESC LIMIT 8`).all(projectId, missionId);
  }
  return { record, get, destinations };
}
