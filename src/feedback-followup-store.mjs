import { activeHold } from './moderation-store.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const feedbackFollowupSchema = `
  CREATE TABLE feedback_followup (
    feedback_id TEXT PRIMARY KEY REFERENCES feedback(id),
    account_id TEXT NOT NULL REFERENCES community_account(id)
  ) STRICT;
  CREATE INDEX feedback_followup_account ON feedback_followup(account_id);
  CREATE TABLE feedback_update (
    id TEXT PRIMARY KEY,
    feedback_id TEXT NOT NULL REFERENCES feedback_followup(feedback_id),
    note TEXT NOT NULL,
    release_id TEXT REFERENCES release(id),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX feedback_update_thread ON feedback_update(feedback_id);
  PRAGMA user_version = 49;
`;

export const feedbackUpdateLimit = 1200;
const pageSize = 25;
const updateId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const available = alias => `${alias}.withdrawn_at IS NULL AND ${activeHold(alias + '.revision_id')} IS NULL
  AND EXISTS (SELECT 1 FROM listing WHERE project_id = ${alias}.project_id)`;
const readThread = `
  SELECT f.id, f.note, f.created_at, p.id AS project_id, p.title, p.creator, v.label AS revision,
    v.rowid AS revision_position, r.id AS release_id, ${available('r')} AS release_available,
    COALESCE(d.kind, 'general') AS kind, d.steps, d.expected, d.finding_id, t.position_ms
  FROM feedback_followup s JOIN feedback f ON f.id = s.feedback_id
  JOIN release r ON r.id = f.release_id JOIN revision v ON v.id = r.revision_id JOIN project p ON p.id = r.project_id
  LEFT JOIN film_feedback_time t ON t.feedback_id = f.id
  LEFT JOIN feedback_detail d ON d.feedback_id = f.id`;

export function createFeedbackFollowupStore(db, write, workbench) {
  function ownerThread(projectId, id, optional = false) {
    const thread = db.prepare(`${readThread} WHERE p.id = ? AND f.id = ?`).get(projectId, id);
    if (!thread && !optional) throw new StudioError('Feedback with private updates was not found in this project.', 404);
    return thread;
  }

  function laterReleases(thread, selected = null) {
    return db.prepare(`SELECT r.id, r.revision_id, v.label
      FROM release r JOIN revision v ON v.id = r.revision_id
      WHERE r.project_id = ? AND v.rowid > ? AND (? IS NULL OR r.id = ?) AND ${available('r')}
      ORDER BY v.rowid DESC, r.rowid DESC`).all(thread.project_id, thread.revision_position, selected, selected);
  }

  function matches(thread, releases) {
    if (!thread.finding_id || !releases.length) return [];
    const checks = new Map(workbench.replyChecks(thread.project_id, thread.finding_id).map(row => [row.revision_id, row]));
    return releases.flatMap(release => {
      const check = checks.get(release.revision_id);
      return check ? [{ ...release, checkId: check.id, kind: check.kind }] : [];
    });
  }

  function selectedCheck(options, checkId, releaseId) {
    const match = options.find(row => row.checkId === checkId && row.id === releaseId);
    if (!match) throw new StudioError('The check or release changed. Reopen the feedback thread to review the latest result.', 409);
    return match;
  }

  function updates(id) {
    return db.prepare(`SELECT u.id, u.note, u.created_at, u.release_id, v.label AS revision,
      EXISTS (SELECT 1 FROM revision_web_build WHERE revision_id = v.id) AS playable,
      EXISTS (SELECT 1 FROM revision_preview WHERE revision_id = v.id AND hosted = 1) AS watchable,
      r.id IS NOT NULL AND ${available('r')} AS release_available
      FROM feedback_update u LEFT JOIN release r ON r.id = u.release_id LEFT JOIN revision v ON v.id = r.revision_id
      WHERE u.feedback_id = ? ORDER BY u.rowid`).all(id);
  }

  return {
    enroll(feedbackId, accountId) {
      db.prepare('INSERT INTO feedback_followup VALUES (?, ?)').run(feedbackId, accountId);
    },
    inbox(accountId, requestedPage) {
      const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
      const rows = db.prepare(`SELECT f.id, p.title, v.label AS revision, f.created_at,
        (SELECT u.created_at FROM feedback_update u WHERE u.feedback_id = f.id ORDER BY u.rowid DESC LIMIT 1) AS updated_at
        FROM feedback_followup s JOIN feedback f ON f.id = s.feedback_id
        JOIN release r ON r.id = f.release_id JOIN revision v ON v.id = r.revision_id JOIN project p ON p.id = r.project_id
        WHERE s.account_id = ? ORDER BY COALESCE(updated_at, f.created_at) DESC, f.rowid DESC LIMIT ? OFFSET ?`)
        .all(accountId, pageSize + 1, Math.min(page - 1, Math.floor(Number.MAX_SAFE_INTEGER / pageSize)) * pageSize);
      return { threads: rows.slice(0, pageSize), page, hasNext: rows.length > pageSize };
    },
    viewerThread(accountId, id) {
      const thread = db.prepare(`${readThread} WHERE s.account_id = ? AND f.id = ?`).get(accountId, id);
      if (!thread) throw new StudioError('Feedback thread not found.', 404);
      return { thread, updates: updates(id) };
    },
    forFinding(projectId, id) {
      const thread = ownerThread(projectId, id, true);
      if (thread?.finding_id) return { id, options: matches(thread, laterReleases(thread)) };
    },
    ownerThread(projectId, id, checkId, releaseId) {
      const thread = ownerThread(projectId, id);
      const releases = laterReleases(thread);
      const options = matches(thread, releases);
      const selected = checkId != null || releaseId != null ? selectedCheck(options, checkId, releaseId) : null;
      return { thread, updates: updates(id), releases, options, selected };
    },
    send(projectId, feedbackId, { id, note: input, releaseId, checkId }) {
      if (!updateId.test(id ?? '')) throw new StudioError('Open the feedback thread again to write an update.');
      const note = required(input, 'Private update', feedbackUpdateLimit);
      const target = releaseId || null;
      return write(() => {
        const thread = ownerThread(projectId, feedbackId);
        const prior = db.prepare('SELECT feedback_id, note, release_id FROM feedback_update WHERE id = ?').get(id);
        if (prior) {
          if (prior.feedback_id !== feedbackId || prior.note !== note || prior.release_id !== target) {
            throw new StudioError('Open a new update before changing a submitted reply.', 409);
          }
          return id;
        }
        const releases = target ? laterReleases(thread, target) : [];
        if (checkId !== undefined) selectedCheck(matches(thread, releases), checkId, target);
        if (target && !releases.length) {
          throw new StudioError('Choose a later published revision of this project that readers can open.', 409);
        }
        db.prepare('INSERT INTO feedback_update VALUES (?, ?, ?, ?, ?)').run(id, feedbackId, note, target, new Date().toISOString());
        return id;
      });
    }
  };
}
