import { randomUUID } from 'node:crypto';
import { choice, required, StudioError } from './studio-fields.mjs';

export const reportCategories = Object.freeze({
  rights: 'Rights or attribution',
  content: 'Harmful or inappropriate content',
  misleading: 'Misleading release or unsafe link',
  other: 'Other issue'
});
export const moderationActions = Object.freeze({ dismiss: 'Dismiss report', hold: 'Hold revision', restore: 'Restore revision' });
export const reportLimit = 1600;
const decisions = { dismiss: true, hold: true };
const readDecisions = `SELECT d.id, d.revision_id, d.action, d.note, d.created_at, p.id AS project_id, p.title, v.label,
    r.category, r.details, a.handle
  FROM release_moderation_decision d JOIN revision v ON v.id = d.revision_id JOIN project p ON p.id = v.project_id
  LEFT JOIN community_release_report r ON r.id = d.report_id LEFT JOIN community_account a ON a.id = r.account_id`;

export const moderationSchema = `
  CREATE TABLE community_release_report (
    id TEXT PRIMARY KEY,
    release_id TEXT NOT NULL REFERENCES release(id),
    revision_id TEXT NOT NULL REFERENCES revision(id),
    account_id TEXT NOT NULL REFERENCES community_account(id),
    category TEXT NOT NULL CHECK(category IN ('rights', 'content', 'misleading', 'other')),
    details TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(revision_id, account_id)
  ) STRICT;
  CREATE TABLE release_moderation_decision (
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    revision_id TEXT NOT NULL REFERENCES revision(id),
    report_id TEXT UNIQUE REFERENCES community_release_report(id),
    action TEXT NOT NULL CHECK(action IN ('dismiss', 'hold', 'restore')),
    note TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CHECK((action = 'restore') = (report_id IS NULL))
  ) STRICT;
  CREATE INDEX release_moderation_visibility ON release_moderation_decision(revision_id, position DESC)
    WHERE action IN ('hold', 'restore');
  PRAGMA user_version = 25;
`;

export function activeHold(revisionId) {
  return `(SELECT CASE WHEN state.action = 'hold' THEN state.id END
    FROM release_moderation_decision state WHERE state.revision_id = ${revisionId}
    AND state.action IN ('hold', 'restore') ORDER BY state.position DESC LIMIT 1)`;
}

export function createModerationStore(db, write, release) {
  const findHold = db.prepare(`SELECT ${activeHold('?')} AS id`);
  const addDecision = db.prepare(`INSERT INTO release_moderation_decision (id, revision_id, report_id, action, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`);
  const time = () => new Date().toISOString();
  function page(query, number = 1) {
    const size = 40;
    const offset = (number - 1) * size;
    if (!Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(offset)) {
      throw new StudioError('Choose a valid moderation page.');
    }
    const rows = db.prepare(`${query} LIMIT ? OFFSET ?`).all(size + 1, offset);
    return { rows: rows.slice(0, size), number, hasNext: rows.length > size };
  }

  return {
    hasReport(revisionId, accountId) {
      return Boolean(db.prepare('SELECT id FROM community_release_report WHERE revision_id = ? AND account_id = ?')
        .get(revisionId, accountId));
    },
    fileReport(releaseId, accountId, input) {
      const category = choice(input.category, reportCategories, 'report reason');
      const details = required(input.details, 'Report details', reportLimit);
      write(() => {
        const { revision_id: revisionId } = release(releaseId);
        db.prepare(`INSERT INTO community_release_report VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(revision_id, account_id) DO NOTHING`)
          .run(randomUUID(), releaseId, revisionId, accountId, category, details, time());
      });
    },
    decide(reportId, input) {
      const action = choice(input.action, decisions, 'moderation action');
      const note = required(input.note, 'Review note', reportLimit);
      write(() => {
        const item = db.prepare(`SELECT r.revision_id, d.action, d.note
          FROM community_release_report r LEFT JOIN release_moderation_decision d ON d.report_id = r.id WHERE r.id = ?`).get(reportId);
        if (!item) throw new StudioError('Report not found.', 404);
        if (item.action === action && item.note === note) return;
        if (item.action) throw new StudioError('This report has already been reviewed.', 409);
        if (action === 'hold' && findHold.get(item.revision_id).id) throw new StudioError('This revision is already on hold.', 409);
        addDecision.run(randomUUID(), item.revision_id, reportId, action, note, time());
      });
    },
    restore(revisionId, input) {
      const note = required(input.note, 'Restore note', reportLimit);
      write(() => {
        const hold = findHold.get(revisionId).id;
        if (!hold || hold !== input.heldBy) throw new StudioError('The moderation hold changed. Refresh before restoring.', 409);
        addDecision.run(randomUUID(), revisionId, null, 'restore', note, time());
      });
    },
    dashboard({ pending, holds, history } = {}) {
      const reports = page(`SELECT r.id, r.revision_id, r.category, r.details, r.created_at, p.id AS project_id, p.title, v.label, a.handle,
          ${activeHold('v.id')} IS NOT NULL AS held
        FROM community_release_report r JOIN revision v ON v.id = r.revision_id
        JOIN project p ON p.id = v.project_id JOIN community_account a ON a.id = r.account_id
        LEFT JOIN release_moderation_decision d ON d.report_id = r.id
        WHERE d.id IS NULL ORDER BY r.created_at, r.id`, pending);
      return {
        pending: reports,
        holds: page(`${readDecisions} WHERE d.action = 'hold' AND d.id = ${activeHold('v.id')} ORDER BY d.position`, holds),
        history: page(`${readDecisions} ORDER BY d.position DESC`, history)
      };
    }
  };
}
