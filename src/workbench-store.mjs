import { randomUUID } from 'node:crypto';
import { browserQaStep } from './browser-qa-plan.mjs';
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
export const browserRetestResults = { passed: 'Browser QA passed', failed: 'Browser QA failed' };
export const workbenchBrowserSchema = `
  CREATE TABLE workbench_browser_finding (
    finding_id TEXT PRIMARY KEY REFERENCES workbench_finding(id),
    report_id TEXT NOT NULL UNIQUE REFERENCES local_job(id)
  ) STRICT;
  CREATE INDEX workbench_mission_finding ON workbench_mission(finding_id);
  PRAGMA user_version = 31;
`;
export const feedbackDetailSchema = `
  CREATE TABLE feedback_detail (
    feedback_id TEXT PRIMARY KEY REFERENCES feedback(id),
    kind TEXT NOT NULL DEFAULT 'general' CHECK(kind IN ('general', 'friction', 'positive', 'suggestion')),
    steps TEXT NOT NULL DEFAULT '',
    expected TEXT NOT NULL DEFAULT '',
    finding_id TEXT UNIQUE REFERENCES workbench_finding(id)
  ) STRICT;
  PRAGMA user_version = 38;
`;
const now = () => new Date().toISOString();
const findingId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const fromFinding = `
  FROM workbench_finding f JOIN revision v ON v.id = f.revision_id
`;

const retestHistory = `
  SELECT id, finding_id, revision_id, result, notes, created_at, NULL AS report_id, rowid AS recent
  FROM workbench_retest
  UNION ALL
  SELECT j.id, f.finding_id, json_extract(j.input, '$.browserQa.revisionId'),
    json_extract(j.result, '$.browserQa.outcome'),
    printf('%d of %d steps passed.', json_extract(j.result, '$.browserQa.passed'), json_extract(j.result, '$.browserQa.total')),
    strftime('%Y-%m-%dT%H:%M:%fZ', r.updated_at / 1000.0, 'unixepoch'), j.id, r.rowid
  FROM workbench_browser_finding f
  JOIN mission_task t ON json_extract(t.input, '$.browserQa.baselineReport') = f.report_id
  JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
  JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.provider = 'browser-qa' AND j.status = 'completed'
  WHERE json_extract(j.input, '$.browserQa.baselineReport') = f.report_id
    AND json_extract(j.input, '$.browserQa.revisionId') = json_extract(j.result, '$.browserQa.revisionId')
    AND json_extract(j.input, '$.browserQa.manifestSha256') = json_extract(j.result, '$.browserQa.manifestSha256')
    AND json_extract(j.result, '$.browserQa.outcome') IN ('passed', 'failed')
`;

export function createWorkbenchStore(db, write, project, revision, browserQa) {
  function finding(projectId, id) {
    const row = db.prepare(`SELECT f.*, v.label AS revision_label, d.feedback_id ${fromFinding}
      LEFT JOIN feedback_detail d ON d.finding_id = f.id
      WHERE v.project_id = ? AND f.id = ?`).get(projectId, id);
    if (!row) throw new StudioError('Finding not found in this project.', 404);
    return { ...row, image: row.image && JSON.parse(row.image) };
  }

  function laterRevisions(projectId, revisionId) {
    return db.prepare(`SELECT id, label FROM revision WHERE project_id = ?
      AND rowid > (SELECT rowid FROM revision WHERE id = ?) ORDER BY rowid DESC`).all(projectId, revisionId);
  }

  function baseline(projectId, id) {
    finding(projectId, id);
    const row = db.prepare('SELECT report_id FROM workbench_browser_finding WHERE finding_id = ?').get(id);
    return row ? browserQa.get(projectId, row.report_id) : null;
  }

  return {
    finding,
    baseline,
    browserRetestFindings(projectId, revisionId) {
      return db.prepare(`
        SELECT f.id, f.title, f.expected, v.label AS revision_label ${fromFinding}
        JOIN workbench_browser_finding b ON b.finding_id = f.id
        JOIN revision target ON target.id = ? AND target.project_id = v.project_id
        WHERE v.project_id = ? AND v.rowid < target.rowid ORDER BY f.rowid DESC
      `).all(revisionId, projectId);
    },
    addFeedbackFinding(projectId, feedbackId, input) {
      return write(() => {
        const source = db.prepare(`
          SELECT r.revision_id, d.finding_id FROM feedback f JOIN release r ON r.id = f.release_id
          LEFT JOIN feedback_detail d ON d.feedback_id = f.id
          WHERE r.project_id = ? AND f.id = ?
        `).get(projectId, feedbackId);
        if (!source) throw new StudioError('Feedback not found in this project.', 404);
        if (source.finding_id) return source.finding_id;

        const id = randomUUID();
        const title = required(input.title, 'Finding title', findingLimits.title);
        const observed = required(input.observed, 'What happened', findingLimits.observed);
        const expected = required(input.expected, 'Expected result', findingLimits.expected);
        db.prepare('INSERT INTO workbench_finding VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)')
          .run(id, source.revision_id, title, observed, expected, now());
        db.prepare(`
          INSERT INTO feedback_detail (feedback_id, finding_id) VALUES (?, ?)
          ON CONFLICT(feedback_id) DO UPDATE SET finding_id = excluded.finding_id
        `).run(feedbackId, id);
        return id;
      });
    },
    addBrowserFinding(projectId, reportId) {
      return write(() => {
        const report = browserQa.get(projectId, reportId);
        if (report.outcome !== 'failed' || !report.image || !report.steps.length) {
          throw new StudioError('Choose a failed browser report with saved steps and a final frame.', 409);
        }
        if (report.finding_id) return report.finding_id;
        const observedRevision = revision(projectId, report.revisionId);
        const failedStep = report.firstFailed && browserQaStep(report.firstFailed);
        const title = ('Browser QA · ' + (report.firstFailed?.selector ?? observedRevision.label)).slice(0, findingLimits.title);
        const observed = [
          `The playtest completed ${report.passed} of ${report.total} steps on Chromium ${report.browserVersion}.`,
          failedStep && 'First unfinished step: ' + failedStep + '.',
          report.errors?.[0] && 'Browser error: ' + report.errors[0]
        ].filter(Boolean).join('\n');
        const id = randomUUID();
        db.prepare('INSERT INTO workbench_finding VALUES (?, ?, ?, ?, ?, NULL, ?, ?)')
          .run(id, observedRevision.id, title, observed.slice(0, findingLimits.observed),
            failedStep ? 'Complete this step: ' + failedStep : 'Complete every saved step without browser errors.',
            JSON.stringify(report.image), now());
        db.prepare('INSERT INTO workbench_browser_finding (finding_id, report_id) VALUES (?, ?)').run(id, report.id);
        return id;
      });
    },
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
        WITH retest_history AS (${retestHistory})
        SELECT f.id, f.title, f.revision_id, v.label AS revision_label,
          (SELECT CASE WHEN report_id IS NOT NULL THEN 'browser-' || result ELSE result END
           FROM retest_history WHERE finding_id = f.id ORDER BY created_at DESC, recent DESC LIMIT 1) AS last_result
        ${fromFinding} WHERE v.project_id = ? AND (? = '' OR v.id = ?) ORDER BY f.rowid DESC LIMIT 26 OFFSET ?
      `).all(projectId, revisionId, revisionId, offset);
      const revisions = db.prepare('SELECT id, label FROM revision WHERE project_id = ? ORDER BY rowid DESC').all(projectId);
      return { revisions, revisionId, page, rows: rows.slice(0, 25), hasOlder: rows.length > 25 };
    },
    details(projectId, id) {
      const item = finding(projectId, id);
      const original = baseline(projectId, id);
      const missions = db.prepare(`SELECT m.id, m.title, m.state,
        (SELECT json_extract(j.result, '$.browserQa.outcome') FROM mission_task t JOIN mission_run r ON r.task_id = t.id
         JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.provider = 'browser-qa' AND j.status = 'completed'
         WHERE t.mission_id = m.id AND r.state = 'completed'
           AND (json_extract(t.input, '$.browserQa.baselineReport') = ? OR
             (w.finding_id = ? AND json_extract(t.input, '$.browserQa.baselineReport') IS NULL))
         ORDER BY t.position DESC LIMIT 1) AS browser_qa_outcome,
        EXISTS (SELECT 1 FROM mission_task t WHERE t.mission_id = m.id) AND
        NOT EXISTS (SELECT 1 FROM mission_task t LEFT JOIN mission_run r ON r.task_id = t.id
          WHERE t.mission_id = m.id AND r.state IS NOT 'completed') AS complete
        FROM mission m LEFT JOIN workbench_mission w ON w.mission_id = m.id
        WHERE m.project_id = ? AND (w.finding_id = ? OR EXISTS (
          SELECT 1 FROM mission_task t WHERE t.mission_id = m.id AND json_extract(t.input, '$.browserQa.baselineReport') = ?
        )) ORDER BY m.rowid DESC`).all(original?.id ?? null, id, projectId, id, original?.id ?? null);
      const retests = db.prepare(`WITH retest_history AS (${retestHistory})
        SELECT t.*, v.label FROM retest_history t JOIN revision v ON v.id = t.revision_id
        WHERE t.finding_id = ? AND v.project_id = ? ORDER BY t.created_at DESC, t.recent DESC`).all(id, projectId);
      return { item, missions, retests, baseline: original, candidates: laterRevisions(projectId, item.revision_id) };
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
