import { randomUUID } from 'node:crypto';
import { moveText } from './cue-moves.js';
import { reactions, readGuestResponse } from './first-play.mjs';
import { originalExit } from './return-retest.mjs';
import { StudioError } from './studio-fields.mjs';

// A guest can try a single saved cut before there is a pair of gameplay cues.
// The invitation is temporary. Only a submitted response belongs in the archive.
export const returnFeedbackSchema = `
  CREATE TABLE IF NOT EXISTS return_response (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL REFERENCES local_job(id),
    revision_id TEXT NOT NULL REFERENCES revision(id),
    reaction TEXT NOT NULL CHECK (reaction IN ('clear', 'guessed', 'stuck')),
    observation TEXT NOT NULL,
    exit TEXT CHECK (exit IN ('ended', 'skipped')),
    muted INTEGER CHECK (muted IN (0, 1)),
    move TEXT,
    submitted_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS return_responses ON return_response(report_id, revision_id);
  PRAGMA user_version = 100;
`;

// These events come from the game in a guest browser. They cannot change the
// measured QA result and they do not establish why a player hesitated.
function response(report, row) {
  const trial = row.exit && report.cinematicReturn.trials.find(t => t.skip === (row.exit === 'skipped'));
  const path = trial ? (trial.skip ? 'Skip' : 'Watch') : null;
  const exit = path ? path + (row.muted ? ' · Muted' : ' · Sound on') : 'No exit reported';
  const qa = path ? `QA · ${path} ${trial.problem ? 'failed' : 'passed'}` : 'No matching path';
  const check = !path ? 'Ask whether they reached the scene. Older games may not report an exit.'
    : trial.problem ? 'Repeat the move on this path. Check whether the control works before changing the hint.'
    : row.reaction === 'stuck' ? 'QA knew the next move. Ask where they looked when control returned, before showing them the button or key.'
    : row.reaction === 'guessed' ? 'The move worked for QA. Ask what the player thought would happen before they tried it.'
    : 'Ask another new player to explain the next move before trying it. One response cannot establish clarity.';
  return { id: row.id, exit, qa, reaction: reactions[row.reaction], observation: row.observation,
    move: row.move && moveText(JSON.parse(row.move)), check };
}

export function returnResponse(db, report, id) {
  const row = report && db.prepare('SELECT * FROM return_response WHERE id = ? AND report_id = ? AND revision_id = ?')
    .get(id, report.id, report.revisionId);
  if (!row || !report.cinematicReturn) throw new StudioError('Keep the original Watch and Skip check with this player response.', 409);
  return response(report, row);
}

export function createReturnFeedback(db, write, reports) {
  return {
    save(projectId, reportId, revisionId, input) {
      return write(() => {
        const { report } = originalExit(reports, projectId, reportId);
        if (report.revisionId !== revisionId) throw new StudioError('This playtest has changed.', 409);
        const { reaction, observation, exit, muted, move } = readGuestResponse(input);
        db.prepare(`INSERT INTO return_response
          (id, report_id, revision_id, reaction, observation, exit, muted, move, submitted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), reportId, revisionId, reaction, observation, exit,
          muted, move, new Date().toISOString());
      });
    },
    list(report) {
      return db.prepare(`SELECT * FROM return_response WHERE report_id = ? AND revision_id = ? ORDER BY rowid DESC LIMIT 30`)
        .all(report.id, report.revisionId).map(row => response(report, row));
    },
    discussions(projectId, report) {
      // A second guest, or a repeat check on this same game, can have an
      // entirely different plan. Follow the note through the first assignment.
      const result = new Map();
      const rows = db.prepare(`SELECT n.id AS response, m.id,
          (SELECT p.id FROM mission_task p JOIN mission_run r ON r.task_id = p.id
            JOIN local_job j ON j.id = r.delivery_id AND j.task_id = p.id
            WHERE p.mission_id = m.id AND r.state = 'completed' AND j.status = 'completed'
            AND json_extract(p.input, '$.leadReview.returnEvent') = ?
            AND json_type(j.result, '$.leadProposal.options') = 'array') AS planner
        FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        JOIN return_response n ON n.id = json_extract(t.input, '$.specialistWork.canvasSource.exitReplyId')
        WHERE m.project_id = ? AND n.report_id = ? AND n.revision_id = ?
        ORDER BY m.rowid DESC`).iterate(report.cinematicReturn.event, projectId, report.id, report.revisionId);
      for (const row of rows) if (!result.has(row.response)) result.set(row.response, row);
      return result;
    },
    get(report, id) { return returnResponse(db, report, id); }
  };
}
