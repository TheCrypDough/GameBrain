import { choice, required, StudioError } from './studio-fields.mjs';

export const comparisonSchema = `
  CREATE TABLE revision_comparison (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    baseline_id TEXT NOT NULL REFERENCES revision(id),
    candidate_id TEXT NOT NULL REFERENCES revision(id),
    criterion TEXT NOT NULL,
    created_at TEXT NOT NULL,
    verdict TEXT CHECK (verdict IN ('baseline', 'candidate', 'equivalent', 'inconclusive')),
    observations TEXT,
    reviewed_at TEXT,
    CHECK (baseline_id <> candidate_id)
  ) STRICT;
  CREATE INDEX comparison_project ON revision_comparison(project_id, created_at);
  PRAGMA user_version = 35;
`;

export const comparisonLimits = { criterion: 600, observations: 1800 };
export const comparisonVerdicts = { baseline: 'Prefer baseline', candidate: 'Prefer candidate',
  equivalent: 'Equivalent on this criterion', inconclusive: 'Needs another check' };

const comparisonId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const pageSize = 30;
const comparisonRows = `
  SELECT c.*, b.label AS baseline_label, a.label AS candidate_label
  FROM revision_comparison c JOIN revision b ON b.id = c.baseline_id
  JOIN revision a ON a.id = c.candidate_id
`;

export function createComparisonStore(db, write, project, revision) {
  function get(projectId, id) {
    const item = db.prepare(comparisonRows + ' WHERE c.project_id = ? AND c.id = ?').get(projectId, id);
    if (!item) throw new StudioError('Comparison not found in this project.', 404);
    return item;
  }

  return {
    get,
    list(projectId, page = 1) {
      project(projectId);
      const offset = (page - 1) * pageSize;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid comparison page.');
      const rows = db.prepare(comparisonRows + ` WHERE c.project_id = ?
        ORDER BY c.created_at DESC, c.rowid DESC LIMIT ? OFFSET ?`).all(projectId, pageSize + 1, offset);
      return { page, rows: rows.slice(0, pageSize), hasOlder: rows.length > pageSize };
    },
    create(projectId, { id, baseline, candidate, criterion }) {
      if (typeof id !== 'string' || !comparisonId.test(id)) throw new StudioError('Refresh the comparison form before starting.');
      if (baseline === candidate) throw new StudioError('Choose two different revisions.');
      const question = required(criterion, 'Comparison criterion', comparisonLimits.criterion);
      return write(() => {
        const first = revision(projectId, baseline ?? '');
        const second = revision(projectId, candidate ?? '');
        const result = db.prepare(`INSERT INTO revision_comparison (id, project_id, baseline_id, candidate_id, criterion, created_at)
          VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`).run(id, projectId, first.id, second.id, question, new Date().toISOString());
        if (!result.changes) {
          const saved = get(projectId, id);
          if (saved.baseline_id !== first.id || saved.candidate_id !== second.id || saved.criterion !== question) {
            throw new StudioError('This comparison already exists. Start a new one for a different criterion or pair.', 409);
          }
        }
        return id;
      });
    },
    review(projectId, id, input) {
      const verdict = choice(input.verdict, comparisonVerdicts, 'comparison verdict');
      const observations = required(input.observations, 'Comparison observations', comparisonLimits.observations);
      write(() => {
        const saved = get(projectId, id);
        if (saved.verdict) {
          if (saved.verdict === verdict && saved.observations === observations) return;
          throw new StudioError('This verdict is already recorded. Start a new comparison to reassess the pair.', 409);
        }
        db.prepare(`UPDATE revision_comparison SET verdict = ?, observations = ?, reviewed_at = ? WHERE id = ?`)
          .run(verdict, observations, new Date().toISOString(), id);
      });
    },
    forCouncil(projectId, revisionId) {
      return db.prepare(comparisonRows + ` WHERE c.project_id = ? AND (c.baseline_id = ? OR c.candidate_id = ?)
        AND c.verdict IS NOT NULL ORDER BY c.reviewed_at DESC, c.rowid DESC LIMIT 2`).all(projectId, revisionId, revisionId)
        .map(({ id, baseline_id, candidate_id, baseline_label, candidate_label, criterion, verdict, observations }) => ({
          id, baseline: { id: baseline_id, label: baseline_label }, candidate: { id: candidate_id, label: candidate_label },
          criterion, verdict, observations: observations.slice(0, 650)
        }));
    }
  };
}
