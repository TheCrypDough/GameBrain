import { randomUUID } from 'node:crypto';
import { choice, required, StudioError } from './studio-fields.mjs';

export const workbenchSchema = `
  CREATE TABLE workbench_finding (
    id TEXT PRIMARY KEY,
    revision_id TEXT NOT NULL REFERENCES revision(id),
    title TEXT NOT NULL,
    observed TEXT NOT NULL,
    expected TEXT NOT NULL,
    frame_ms INTEGER,
    image TEXT CHECK(image IS NULL OR json_valid(image)),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX findings_revision ON workbench_finding(revision_id);
  CREATE TABLE workbench_mission (
    mission_id TEXT PRIMARY KEY REFERENCES mission(id),
    finding_id TEXT NOT NULL REFERENCES workbench_finding(id)
  ) STRICT;
  CREATE TABLE workbench_retest (
    id TEXT PRIMARY KEY,
    finding_id TEXT NOT NULL REFERENCES workbench_finding(id),
    revision_id TEXT NOT NULL REFERENCES revision(id),
    result TEXT NOT NULL CHECK(result IN ('passed', 'failed')),
    notes TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX retests_finding ON workbench_retest(finding_id);
  PRAGMA user_version = 17;
`;

export const findingLimits = { title: 90, observed: 1300, expected: 400 };
export const retestResults = { passed: 'Passed', failed: 'Still reproducible' };
const now = () => new Date().toISOString();
const findingId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const fromFinding = `
  FROM workbench_finding f JOIN revision v ON v.id = f.revision_id
`;

export function createWorkbenchStore(db, write, project, revision) {
  function finding(projectId, id) {
    const row = db.prepare(`SELECT f.*, v.label AS revision_label ${fromFinding}
      WHERE v.project_id = ? AND f.id = ?`).get(projectId, id);
    if (!row) throw new StudioError('Finding not found in this project.', 404);
    return { ...row, image: row.image && JSON.parse(row.image) };
  }

  function laterRevisions(projectId, revisionId) {
    return db.prepare(`SELECT id, label FROM revision WHERE project_id = ?
      AND rowid > (SELECT rowid FROM revision WHERE id = ?) ORDER BY rowid DESC`).all(projectId, revisionId);
  }

  return {
    finding,
    add(projectId, revisionId, input, image) {
      if (!findingId.test(input.id ?? '')) throw new StudioError('Refresh the finding form before saving.');
      const title = required(input.title, 'Finding title', findingLimits.title);
      const observed = required(input.observed, 'What happened', findingLimits.observed);
      const expected = required(input.expected, 'Expected result', findingLimits.expected);
      const frame = input.frameMs ?? '';
      return write(() => {
        revision(projectId, revisionId);
        if (frame && (!image || !/^\d{1,8}$/u.test(frame) || Number(frame) >= 86_400_000
          || !db.prepare('SELECT 1 FROM revision_preview WHERE revision_id = ?').get(revisionId))) {
          throw new StudioError('The frame position requires an image on a saved video preview.');
        }
        const saved = db.prepare(`
          INSERT INTO workbench_finding VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
        `).run(input.id, revisionId, title, observed, expected, frame ? Number(frame) : null, image && JSON.stringify(image), now());
        if (!saved.changes) throw new StudioError('This finding was already saved. Open Workbench to see it.', 409);
        return input.id;
      });
    },
    list(projectId, revisionId, page) {
      project(projectId);
      if (revisionId) revision(projectId, revisionId);
      const offset = (page - 1) * 25;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid Workbench page.');
      const rows = db.prepare(`
        SELECT f.id, f.title, f.revision_id, v.label AS revision_label,
          (SELECT result FROM workbench_retest WHERE finding_id = f.id ORDER BY rowid DESC LIMIT 1) AS last_result
        ${fromFinding} WHERE v.project_id = ? AND (? = '' OR v.id = ?) ORDER BY f.rowid DESC LIMIT 26 OFFSET ?
      `).all(projectId, revisionId, revisionId, offset);
      const revisions = db.prepare('SELECT id, label FROM revision WHERE project_id = ? ORDER BY rowid DESC').all(projectId);
      return { revisions, revisionId, page, rows: rows.slice(0, 25), hasOlder: rows.length > 25 };
    },
    details(projectId, id) {
      const item = finding(projectId, id);
      const missions = db.prepare(`SELECT m.id, m.title, m.state,
        (SELECT json_extract(j.result, '$.browserQa.outcome') FROM mission_task t JOIN mission_run r ON r.task_id = t.id
         JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.provider = 'browser-qa'
         WHERE t.mission_id = m.id AND r.state = 'completed' LIMIT 1) AS browser_qa_outcome,
        EXISTS (SELECT 1 FROM mission_task t WHERE t.mission_id = m.id) AND
        NOT EXISTS (SELECT 1 FROM mission_task t LEFT JOIN mission_run r ON r.task_id = t.id
          WHERE t.mission_id = m.id AND r.state IS NOT 'completed') AS complete
        FROM mission m JOIN workbench_mission w ON w.mission_id = m.id WHERE w.finding_id = ? ORDER BY m.rowid DESC`).all(id);
      const retests = db.prepare(`SELECT t.*, v.label FROM workbench_retest t JOIN revision v ON v.id = t.revision_id
        WHERE t.finding_id = ? ORDER BY t.rowid DESC`).all(id);
      return { item, missions, retests, candidates: laterRevisions(projectId, item.revision_id) };
    },
    retest(projectId, id, input) {
      return write(() => {
        const current = finding(projectId, id);
        if (!laterRevisions(projectId, current.revision_id).some(candidate => candidate.id === input.revisionId)) {
          throw new StudioError('Select a later revision of this project for the retest.', 409);
        }
        db.prepare('INSERT INTO workbench_retest VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), id, input.revisionId,
          choice(input.result, retestResults, 'retest result'), required(input.notes, 'Retest observations', 1400), now());
      });
    },
    recentForCouncil(revisionId) {
      return db.prepare('SELECT title, observed, expected FROM workbench_finding WHERE revision_id = ? ORDER BY rowid DESC LIMIT 4')
        .all(revisionId).map(item => ({ title: item.title, observed: item.observed.slice(0, 350), expected: item.expected.slice(0, 250) }));
    }
  };
}
