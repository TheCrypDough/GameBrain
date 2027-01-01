import { shotSource, currentShotRule, linkShot } from './register/directions.mjs';
import { createHash } from 'node:crypto';
import { choice, required, StudioError } from './studio-fields.mjs';

export const projectDecisionSchema = `
  CREATE TABLE project_decision (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    supersedes TEXT UNIQUE REFERENCES project_decision(id),
    title TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK(outcome IN ('accepted', 'rejected')),
    direction TEXT NOT NULL,
    rationale TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX project_decision_project ON project_decision(project_id);
  PRAGMA user_version = 60;
`;

// The original reply remains in the private mission history. It is never
// appended to the decision context sent to a new specialist.
export const decisionSourceSchema = `
  CREATE TABLE IF NOT EXISTS project_decision_source (
    decision_id TEXT PRIMARY KEY REFERENCES project_decision(id),
    task_id TEXT NOT NULL REFERENCES mission_task(id),
    digest TEXT NOT NULL CHECK(length(digest) = 64)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS decisions_by_reply ON project_decision_source(task_id);
  PRAGMA user_version = 109;
`;

// Only the creator can open the original review. Each revision of a decision
// keeps its source. The specialist context query deliberately ignores it.
export const decisionReviewSchema = `
  CREATE TABLE IF NOT EXISTS recording_review_cue (
    review_id TEXT PRIMARY KEY REFERENCES recording_choice(id),
    frame INTEGER NOT NULL CHECK(frame>=0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS project_decision_review (
    decision_id TEXT PRIMARY KEY REFERENCES project_decision(id),
    review_id TEXT NOT NULL REFERENCES recording_choice(id),
    digest TEXT NOT NULL CHECK(length(digest) = 64)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS decisions_by_review ON project_decision_review(review_id);
  PRAGMA user_version = 158;
`;

export const decisionOutcomes = { accepted: 'Accepted', rejected: 'Rejected' };
export const decisionLimits = { title: 100, direction: 240, rationale: 240, context: 8 };
const pageSize = 20;
// Browser form submissions expand LF to CRLF. Keep the creator's line breaks
// stable across draft, character budget, retry and specialist input.
const lines = text => typeof text === 'string' ? text.replace(/\r\n?/gu, '\n') : text;
const decisionId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

export function createProjectDecisions(db, write, project, sharedReply, recordingReview, roomFor = () => undefined) {
  function reply(projectId, taskId) {
    if (!decisionId.test(taskId ?? '')) throw new StudioError('Choose a shared reply in this project.', 404);
    const post = sharedReply(projectId, taskId);
    if (!post.roleId || !post.body?.trim()) throw new StudioError('Choose a completed specialist reply in this project.', 404);
    // A trigger can appear in an editable draft only if the creator set it.
    // Never infer an instruction from the specialist's free-form text.
    const row = db.prepare(`SELECT t.input -> '$.specialistWork.leadCues' AS peer,
      t.input -> '$.specialistWork.creatorHandoff.watchPlay' AS ordered
      FROM mission_task t WHERE t.id = ? AND t.mission_id = ?`).get(taskId, post.missionId);
    const cues = JSON.parse(row?.peer ?? row?.ordered ?? 'null');
    const value = { projectId, taskId, missionId: post.missionId, author: post.author, role: post.roleId,
      question: post.previousQuestion, body: post.body, revision: post.canvasReference?.revisionId,
      label: post.canvasReference?.label, cues };
    return { ...value, digest: createHash('sha256').update(JSON.stringify(value)).digest('hex') };
  }

  function roomLink(post) {
    const room = roomFor(post.projectId, post.missionId);
    return room ? { room } : {};
  }

  function activeFrom(source) {
    return db.prepare(`SELECT d.id, d.title, d.outcome FROM project_decision_source s
      JOIN project_decision d ON d.id = s.decision_id
      WHERE s.task_id = ? AND d.project_id = ? AND s.digest = ? AND NOT EXISTS (
        SELECT 1 FROM project_decision newer WHERE newer.supersedes = d.id)
      ORDER BY d.rowid DESC LIMIT 5`).all(source.taskId, source.projectId, source.digest);
  }

  function sourceFor(id) {
    return db.prepare(`SELECT task_id, NULL AS review_id, NULL AS shot, digest FROM project_decision_source WHERE decision_id = ?
      UNION ALL SELECT NULL, review_id, NULL, digest FROM project_decision_review WHERE decision_id = ?
      UNION ALL SELECT NULL, NULL, COALESCE('take.'||take_review,'match.'||match_note), digest
        FROM project_decision_shot WHERE decision_id = ?`).get(id, id, id);
  }

  function currentReviewDecision(projectId, id) {
    return db.prepare(`SELECT d.id, d.title, d.outcome, d.direction, d.rationale, s.digest FROM project_decision_review s
      JOIN project_decision d ON d.id = s.decision_id
      WHERE s.review_id = ? AND d.project_id = ? AND NOT EXISTS (
        SELECT 1 FROM project_decision newer WHERE newer.supersedes = d.id)`).get(id, projectId);
  }

  function context(projectId) {
    return db.prepare(`SELECT d.id, d.title, d.outcome, d.direction, d.rationale FROM project_decision d
      WHERE d.project_id = ? AND NOT EXISTS(SELECT 1 FROM project_decision newer WHERE newer.supersedes = d.id)
      ORDER BY d.rowid DESC LIMIT ?`).all(projectId, decisionLimits.context).map(decision => ({ ...decision }));
  }

  function sourceLink(projectId, source) {
    if (!source) return;
    if (source.shot) {
      try {
        const item = shotSource(db, projectId, source.shot);
        if (item.digest === source.digest) return { shot: item.token, label: item.label };
      } catch (error) {
        if (!(error instanceof StudioError && error.status === 404)) throw error;
      }
      return { unavailable: true, shot: source.shot };
    }
    if (source.review_id) {
      try {
        const review = recordingReview(projectId, source.review_id);
        if (review.digest === source.digest) return { review: review.id, cue: review.cue ?? review.start };
      } catch (error) {
        if (!(error instanceof StudioError && [404, 409].includes(error.status))) throw error;
      }
      return { unavailable: true, review: source.review_id };
    }
    try {
      const post = reply(projectId, source.task_id);
      if (post.digest === source.digest) return { author: post.author, taskId: post.taskId, missionId: post.missionId, label: post.label, ...roomLink(post) };
    } catch (error) {
      if (!(error instanceof StudioError && error.status === 404)) throw error;
    }
    return { unavailable: true };
  }

  return {
    fromShot(projectId, token) {
      const item = shotSource(db, projectId, token, true);
      const current = currentShotRule(db, projectId, item);
      return { ...item, current, recent: !!current && context(projectId).some(d => d.id === current.id) };
    },
    fromReview(projectId, id) {
      const review = recordingReview(projectId, id);
      const current = currentReviewDecision(projectId, id);
      if (current && review.digest !== current.digest) {
        throw new StudioError('The original review changed. Check your backup before using this comparison.', 409);
      }
      return { ...review, current, recent: !!current && context(projectId).some(d => d.id === current.id) };
    },
    fromReply(projectId, taskId) {
      const source = reply(projectId, taskId);
      return { ...source, ...roomLink(source), current: activeFrom(source) };
    },
    meetingChoices(projectId, missionId) {
      // Only resolve speakers with saved decisions. The private room gets short
      // links. No rationale or prior reply goes into a new crew assignment.
      const tasks = db.prepare(`SELECT DISTINCT t.id FROM mission_task t
        JOIN project_decision_source s ON s.task_id = t.id
        JOIN project_decision d ON d.id = s.decision_id
        WHERE t.mission_id = ? AND d.project_id = ?`).all(missionId, projectId);
      const links = new Map();
      for (const task of tasks) {
        try {
          const source = reply(projectId, task.id);
          if (source.missionId === missionId) links.set(task.id, activeFrom(source));
        } catch (error) {
          if (!(error instanceof StudioError && error.status === 404)) throw error;
        }
      }
      return links;
    },
    record(projectId, fields) {
      const { id } = fields;
      const replaces = fields.supersedes || null;
      if (!decisionId.test(id ?? '') || (replaces && !decisionId.test(replaces))) {
        throw new StudioError('Open Project decisions again before saving.');
      }
      const title = required(fields.title, 'Decision title', decisionLimits.title);
      const outcome = choice(fields.outcome, decisionOutcomes, 'decision outcome');
      const direction = required(lines(fields.direction), 'Direction or option', decisionLimits.direction);
      const rationale = required(lines(fields.rationale), 'Reason for deciding', decisionLimits.rationale);
      return write(() => {
        project(projectId);
        const fromReply = fields.reply !== undefined, fromReview = fields.review !== undefined;
        const fromShot = fields.shot !== undefined;
        const count = Number(fromReply) + Number(fromReview) + Number(fromShot);
        if ((count || fields.digest !== undefined) && (replaces || count !== 1 || !fields.digest)) {
          throw new StudioError('Open one source to record a new decision. Revisions keep their original source.');
        }
        let source, shot;
        if (fromShot) {
          shot = shotSource(db, projectId, fields.shot);
          if (shot.digest !== fields.digest) throw new StudioError('Reopen this shot note before deciding.', 409);
          source = { shot: shot.token, digest: shot.digest };
        } else if (fromReview) {
          const review = recordingReview(projectId, fields.review);
          if (review.digest !== fields.digest) throw new StudioError('This review changed. Read it again before deciding.', 409);
          source = { review_id: review.id, digest: review.digest };
        } else if (fromReply) {
          const post = reply(projectId, fields.reply);
          if (post.digest !== fields.digest) throw new StudioError('This reply changed. Read it again before deciding.', 409);
          source = { task_id: post.taskId, digest: post.digest };
        } else if (replaces) source = sourceFor(replaces);
        const existing = db.prepare('SELECT * FROM project_decision WHERE id = ?').get(id);
        if (existing) {
          const original = sourceFor(id);
          if ((original?.task_id ?? null) !== (source?.task_id ?? null) || (original?.review_id ?? null) !== (source?.review_id ?? null) ||
              (original?.shot ?? null) !== (source?.shot ?? null) || original?.digest !== source?.digest ||
              existing.project_id !== projectId || existing.supersedes !== replaces || existing.title !== title ||
              existing.outcome !== outcome || lines(existing.direction) !== direction || lines(existing.rationale) !== rationale) {
            throw new StudioError('This decision form already saved different content. Open the decision again.', 409);
          }
          return id;
        }
        if (shot && currentShotRule(db, projectId, shot)) {
          throw new StudioError('This note already has a project decision. Open it to revise the direction.', 409);
        }
        if (fromReview && currentReviewDecision(projectId, fields.review)) {
          throw new StudioError('This review already has a project decision. Open it again to revise the direction.', 409);
        }
        if (replaces) {
          const prior = db.prepare(`SELECT id, EXISTS(SELECT 1 FROM project_decision newer WHERE newer.supersedes = prior.id) AS replaced
            FROM project_decision prior WHERE prior.project_id = ? AND prior.id = ?`).get(projectId, replaces);
          if (!prior) throw new StudioError('Decision not found in this project.', 404);
          if (prior.replaced) throw new StudioError('This decision already has a newer version. Open the current version to revise it.', 409);
        }
        db.prepare('INSERT INTO project_decision VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(id, projectId, replaces, title, outcome, direction, rationale, new Date().toISOString());
        if (source?.shot) linkShot(db, id, source.shot, source.digest);
        else if (source?.review_id) db.prepare('INSERT INTO project_decision_review (decision_id, review_id, digest) VALUES (?, ?, ?)')
          .run(id, source.review_id, source.digest);
        else if (source) db.prepare('INSERT INTO project_decision_source (decision_id, task_id, digest) VALUES (?, ?, ?)')
          .run(id, source.task_id, source.digest);
        return id;
      });
    },
    context,
    history(projectId, page, saved) {
      const ownerProject = project(projectId);
      if (saved!=null) {
        const row = db.prepare('SELECT rowid FROM project_decision WHERE project_id=? AND id=?').get(projectId,saved);
        if (!row) throw new StudioError('Decision not found in this project.',404);
        const newer = db.prepare('SELECT count(*) AS n FROM project_decision WHERE project_id=? AND rowid>?').get(projectId,row.rowid);
        page=1+Math.floor(newer.n/pageSize);
      }
      const offset = (page - 1) * pageSize;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid decision history page.');
      const rows = db.prepare(`SELECT d.*, newer.id AS replaced_by, prior.title AS prior_title FROM project_decision d
        LEFT JOIN project_decision newer ON newer.supersedes = d.id LEFT JOIN project_decision prior ON prior.id = d.supersedes
        WHERE d.project_id = ? ORDER BY d.rowid DESC LIMIT ? OFFSET ?`).all(projectId, pageSize + 1, offset);
      const decisions = rows.slice(0, pageSize);
      for (const decision of decisions) {
        const source = sourceFor(decision.id);
        if (source) decision.origin = sourceLink(projectId, source);
      }
      return { project: ownerProject, page, hasOlder: rows.length > pageSize, decisions };
    }
  };
}
