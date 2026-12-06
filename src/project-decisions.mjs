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

export const decisionOutcomes = { accepted: 'Accepted', rejected: 'Rejected' };
export const decisionLimits = { title: 100, direction: 240, rationale: 240, context: 8 };
const pageSize = 20;
const decisionId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

export function createProjectDecisions(db, write, project) {
  return {
    record(projectId, fields) {
      const { id } = fields;
      const replaces = fields.supersedes || null;
      if (!decisionId.test(id ?? '') || (replaces && !decisionId.test(replaces))) {
        throw new StudioError('Open Project decisions again before saving.');
      }
      const title = required(fields.title, 'Decision title', decisionLimits.title);
      const outcome = choice(fields.outcome, decisionOutcomes, 'decision outcome');
      const direction = required(fields.direction, 'Direction or option', decisionLimits.direction);
      const rationale = required(fields.rationale, 'Reason for deciding', decisionLimits.rationale);
      return write(() => {
        project(projectId);
        const existing = db.prepare('SELECT * FROM project_decision WHERE id = ?').get(id);
        if (existing) {
          if (existing.project_id !== projectId || existing.supersedes !== replaces || existing.title !== title ||
              existing.outcome !== outcome || existing.direction !== direction || existing.rationale !== rationale) {
            throw new StudioError('This decision form already saved different content. Open the decision again.', 409);
          }
          return id;
        }
        if (replaces) {
          const prior = db.prepare(`SELECT id, EXISTS(SELECT 1 FROM project_decision newer WHERE newer.supersedes = prior.id) AS replaced
            FROM project_decision prior WHERE prior.project_id = ? AND prior.id = ?`).get(projectId, replaces);
          if (!prior) throw new StudioError('Decision not found in this project.', 404);
          if (prior.replaced) throw new StudioError('This decision already has a newer version. Open the current version to revise it.', 409);
        }
        db.prepare('INSERT INTO project_decision VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(id, projectId, replaces, title, outcome, direction, rationale, new Date().toISOString());
        return id;
      });
    },
    context(projectId) {
      return db.prepare(`SELECT d.id, d.title, d.outcome, d.direction, d.rationale FROM project_decision d
        WHERE d.project_id = ? AND NOT EXISTS(SELECT 1 FROM project_decision newer WHERE newer.supersedes = d.id)
        ORDER BY d.rowid DESC LIMIT ?`).all(projectId, decisionLimits.context).map(decision => ({ ...decision }));
    },
    history(projectId, page) {
      const ownerProject = project(projectId);
      const offset = (page - 1) * pageSize;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid decision history page.');
      const rows = db.prepare(`SELECT d.*, newer.id AS replaced_by, prior.title AS prior_title FROM project_decision d
        LEFT JOIN project_decision newer ON newer.supersedes = d.id LEFT JOIN project_decision prior ON prior.id = d.supersedes
        WHERE d.project_id = ? ORDER BY d.rowid DESC LIMIT ? OFFSET ?`).all(projectId, pageSize + 1, offset);
      return { project: ownerProject, page, hasOlder: rows.length > pageSize, decisions: rows.slice(0, pageSize) };
    }
  };
}
