import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { browserQaPlan, browserQaStep } from './browser-qa-plan.mjs';
import { desktopStartupTarget } from './desktop-startup.mjs';
import { androidStartupReceipts, supportsAndroidEmulator } from './android-startup.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { repeatGuides } from './creative-guide.mjs';

export const replyEvidence = {
  browser: 'Browser replay passed', desktop: 'Desktop startup passed', android: 'Android startup passed',
  manual: 'Creator recorded a pass', editorial: 'Creator preferred this cut'
};

export function retestReleasePath(base, { retestFindingId, revisionId, retestId }) {
  return base + '/workbench/' + retestFindingId + '/release?' + new URLSearchParams({ revision: revisionId, retest: retestId });
}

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
export const desktopRetestResults = { passed: 'Desktop startup passed', failed: 'Desktop startup failed' };
export const androidRetestResults = { passed: 'Android startup passed', failed: 'Android startup failed' };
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
export const workbenchDesktopSchema = `
  CREATE TABLE workbench_desktop_finding (
    finding_id TEXT PRIMARY KEY REFERENCES workbench_finding(id),
    report_id TEXT NOT NULL UNIQUE REFERENCES local_job(id)
  ) STRICT;
  PRAGMA user_version = 42;
`;
const now = () => new Date().toISOString();
const findingId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const fromFinding = `
  FROM workbench_finding f JOIN revision v ON v.id = f.revision_id
`;

const desktopReceipts = `
  SELECT j.id, m.project_id, m.id AS mission_id, t.id AS task_id, v.id AS revision_id,
    j.result -> '$.desktopStartup' AS report, j.input -> '$.desktopStartup' AS plan,
    json_extract(t.input, '$.desktopStartupBaselineReport') AS baseline_report, r.updated_at, r.rowid AS recent
  FROM local_job j
  JOIN mission_run r ON r.task_id = j.task_id AND r.delivery_id = j.id AND r.state = 'completed'
  JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
  JOIN revision v ON v.id = json_extract(t.input, '$.desktopStartup.revisionId') AND v.project_id = m.project_id
  WHERE j.provider IN ('desktop-startup', 'network-build') AND j.status = 'completed'
    AND json_extract(j.result, '$.desktopStartup.revisionId') = v.id
    AND json_extract(j.result, '$.desktopStartup.buildId') = json_extract(j.input, '$.desktopStartup.run.id')
    AND json_extract(j.result, '$.desktopStartup.packageSha256') = json_extract(j.input, '$.desktopStartup.packageSha256')
    AND json_extract(j.result, '$.desktopStartup.runtime.tool') IS json_extract(j.input, '$.desktopStartup.target.runtimeStartup.tool')
    AND json_extract(j.result, '$.desktopStartup.runtime.sha256') IS json_extract(j.input, '$.desktopStartup.target.runtimeStartup.sha256')
    AND json_extract(j.result, '$.desktopStartup.marker') = json_extract(t.input, '$.desktopStartup.marker')
    AND json_extract(j.result, '$.desktopStartup.outcome') IN ('passed', 'failed')
`;

const retestHistory = `
  SELECT id, finding_id, revision_id, result, notes, created_at,
    NULL AS report_id, rowid AS recent, 'manual' AS kind, NULL AS mission_id, NULL AS task_id
  FROM workbench_retest
  UNION ALL
  SELECT j.id, f.finding_id, json_extract(j.input, '$.browserQa.revisionId'),
    json_extract(j.result, '$.browserQa.outcome'),
    printf('%d of %d %s passed.', json_extract(j.result, '$.browserQa.passed'), json_extract(j.result, '$.browserQa.total'),
      CASE WHEN json_extract(j.input, '$.browserQa.film') = 1 THEN 'scene and choice checks' ELSE 'steps' END),
    strftime('%Y-%m-%dT%H:%M:%fZ', r.updated_at / 1000.0, 'unixepoch'), j.id, r.rowid, 'browser', NULL, NULL
  FROM workbench_browser_finding f
  JOIN mission_task t ON json_extract(t.input, '$.browserQa.baselineReport') = f.report_id
  JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
  JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.provider = 'browser-qa' AND j.status = 'completed'
  WHERE json_extract(j.input, '$.browserQa.baselineReport') = f.report_id
    AND json_extract(j.input, '$.browserQa.revisionId') = json_extract(j.result, '$.browserQa.revisionId')
    AND json_extract(j.input, '$.browserQa.manifestSha256') = json_extract(j.result, '$.browserQa.manifestSha256')
    AND json_extract(j.result, '$.browserQa.outcome') IN ('passed', 'failed')
  UNION ALL
  SELECT c.id, f.finding_id, c.revision_id, json_extract(c.report, '$.outcome'),
    coalesce(json_extract(c.report, '$.reason'), 'Expected startup line observed and player exited cleanly.'),
    strftime('%Y-%m-%dT%H:%M:%fZ', c.updated_at / 1000.0, 'unixepoch'), c.id, c.recent, 'desktop', c.mission_id, c.task_id
  FROM workbench_desktop_finding f
  JOIN workbench_finding original ON original.id = f.finding_id
  JOIN revision baseline ON baseline.id = original.revision_id
  JOIN (${desktopReceipts}) c ON c.baseline_report = f.report_id AND c.project_id = baseline.project_id
  UNION ALL
  SELECT c.id, c.finding_id, c.revision_id, json_extract(c.result, '$.outcome'),
    coalesce(json_extract(c.result, '$.reason'), 'The app launched and its process stayed alive.'),
    strftime('%Y-%m-%dT%H:%M:%fZ', c.updated_at / 1000.0, 'unixepoch'), c.id, c.recent, 'android', c.mission_id, c.task_id
  FROM (${androidStartupReceipts}) c JOIN (${androidStartupReceipts}) original
    ON original.id = c.baseline_id AND original.project_id = c.project_id AND original.finding_id = c.finding_id
    AND original.plan -> '$.device' = c.plan -> '$.device'
    AND original.plan -> '$.bundleSpec' IS c.plan -> '$.bundleSpec'
  JOIN workbench_finding f ON f.id = original.finding_id AND f.revision_id = original.revision_id
  WHERE original.baseline_id IS NULL AND json_extract(original.result, '$.outcome') = 'failed'
`;

// Within a timestamp keep source order, then show unresolved checks first
// across sources, just as the checked reply selection does.
const retestOrder = `created_at DESC, row_number() OVER (PARTITION BY created_at, kind ORDER BY recent DESC),
  result = 'passed', kind`;

function reportCrew(media, build, ms) {
  const medium = build?.playableFilm ? 'interactive' : ms !== null ? 'film' : media;
  return { ...repeatGuides[medium],
    lead: medium === 'film' || medium === 'interactive' ? 'cinematics-editorial-lead' : 'qa-playtest-lead' };
}

export function createWorkbenchStore(db, write, project, revision, browserQa, canvas) {
  // An owner review round saves its findings or manual retests atomically.
  const inRound=fn=>db.isTransaction?fn():write(fn);
  function finding(projectId, id) {
    const row = db.prepare(`SELECT f.*, v.label AS revision_label, d.feedback_id, g.clip_id ${fromFinding}
      LEFT JOIN gameplay_finding g ON g.finding_id = f.id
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

  function desktopBaseline(projectId, id) {
    finding(projectId, id);
    const source = db.prepare(`SELECT c.* FROM workbench_desktop_finding f
      JOIN (${desktopReceipts}) c ON c.id = f.report_id WHERE f.finding_id = ? AND c.project_id = ?`).get(id, projectId);
    if (!source) return null;
    const plan = JSON.parse(source.plan);
    return { id: source.id, missionId: source.mission_id, taskId: source.task_id, revisionId: source.revision_id,
      marker: plan.marker, platform: plan.run.evidence.platform, profile: plan.target.profile, architecture: plan.target.architecture,
      ...(plan.target.runtimeStartup && { runtimeStartup: plan.target.runtimeStartup }),
      buildId: plan.run.id, engine: plan.run.evidence.engine, worker: JSON.parse(source.report).worker };
  }

  function desktopRetestRevisions(projectId, baseline, platform, revisionId) {
    if (!baseline || baseline.platform !== platform) return [];
    return db.prepare(`SELECT id, label, build_evidence FROM revision WHERE project_id = ? AND build_evidence IS NOT NULL
      AND rowid > (SELECT rowid FROM revision WHERE id = ?) AND (? IS NULL OR id = ?)
      ORDER BY rowid DESC`).all(projectId, baseline.revisionId, revisionId ?? null, revisionId ?? null)
      .filter(row => {
        const target = desktopStartupTarget(JSON.parse(row.build_evidence), platform);
        return target?.profile === baseline.profile && target.architecture === baseline.architecture &&
          isDeepStrictEqual(target.runtimeStartup, baseline.runtimeStartup);
      }).map(({ id, label }) => ({ id, label }));
  }

  function androidBaseline(projectId, id) {
    const item = finding(projectId, id);
    const source = db.prepare(`SELECT * FROM (${androidStartupReceipts})
      WHERE project_id = ? AND finding_id = ? AND revision_id = ? AND baseline_id IS NULL
        AND json_extract(result, '$.outcome') = 'failed'`).get(projectId, id, item.revision_id);
    if (!source) return null;
    const { device, target, bundleSpec } = JSON.parse(source.plan);
    return { id: source.id, missionId: source.mission_id, taskId: source.task_id, revisionId: source.revision_id, device, target, bundleSpec };
  }

  function androidRetestRevisions(projectId, baseline, revisionId) {
    if (!baseline) return [];
    const { target, device } = baseline;
    const kind = target.bundle ? 'android-bundle' : 'android-apk';
    const key = target.bundle ? 'bundle' : 'apk';
    return db.prepare(`SELECT id, label, build_evidence FROM revision WHERE project_id = ?
      AND rowid > (SELECT rowid FROM revision WHERE id = ?) AND (? IS NULL OR id = ?)
      AND json_extract(build_evidence, '$.kind') = ?
      AND json_extract(build_evidence, '$.applicationId') = ?
      AND json_extract(build_evidence, '$.certificateSha256') = ?
      AND json_extract(build_evidence, ?) <> ? ORDER BY rowid DESC`)
      .all(projectId, baseline.revisionId, revisionId ?? null, revisionId ?? null,
        kind, target.applicationId, target.certificateSha256, `$.${key}.sha256`, target[key].sha256)
      .filter(row => supportsAndroidEmulator(JSON.parse(row.build_evidence), device))
      .map(({ id, label }) => ({ id, label }));
  }

  // An audience finding can have one original failed check. Other playtests
  // on the same build, even failures, are independent of that conversation.
  function reportedBuild(projectId, id) {
    return db.prepare(`SELECT v.id, v.label, b.build, json_extract(b.build, '$.playableFilm') IS NOT NULL AS playable_film
      ${fromFinding} JOIN revision_web_build b ON b.revision_id = v.id
      JOIN feedback_detail d ON d.finding_id = f.id JOIN feedback a ON a.id = d.feedback_id
      JOIN release r ON r.id = a.release_id AND r.project_id = v.project_id AND r.revision_id = v.id
      WHERE v.project_id = ? AND f.id = ? AND NOT EXISTS (
        SELECT 1 FROM workbench_browser_finding saved WHERE saved.finding_id = f.id)`).get(projectId, id);
  }

  function recordBrowserFinding(projectId, reportId) {
    const report = browserQa.get(projectId, reportId);
    if (report.outcome !== 'failed' || !report.image || !(report.steps.length || report.film?.failure)) {
      throw new StudioError('Choose a failed browser report with a recorded check and a final frame.', 409);
    }
    if (report.finding_id) return report.finding_id;
    if (report.reported_finding_id) {
      const id = report.reported_finding_id;
      const target = reportedBuild(projectId, id);
      if (!target || target.id !== report.revisionId || webBuildFingerprint(JSON.parse(target.build)) !== report.manifestSha256 ||
          !db.prepare('SELECT 1 FROM workbench_mission WHERE finding_id = ? AND mission_id = ?').get(id, report.mission_id)) {
        throw new StudioError('Reopen the reported finding. Its original check or build has changed.', 409);
      }
      db.prepare('INSERT INTO workbench_browser_finding (finding_id, report_id) VALUES (?, ?)').run(id, report.id);
      db.prepare('UPDATE workbench_finding SET image = ? WHERE id = ? AND image IS NULL').run(JSON.stringify(report.image), id);
      return id;
    }
    const observedRevision = revision(projectId, report.revisionId);
    const failedStep = report.firstFailed && browserQaStep(report.firstFailed);
    const title = (`${report.film ? 'Playable film QA' : 'Browser QA'} · ` +
      (report.firstFailed?.selector ?? observedRevision.label)).slice(0, findingLimits.title);
    const unit = report.film ? 'scene and choice checks' : 'steps';
    const observed = [
      `The playtest completed ${report.passed} of ${report.total} ${unit} on Chromium ${report.browserVersion}.`,
      report.film?.failure && 'First unfinished check: ' + report.film.failure,
      failedStep && 'First unfinished step: ' + failedStep + '.',
      report.errors?.[0] && 'Browser error: ' + report.errors[0]
    ].filter(Boolean).join('\n');
    const id = randomUUID();
    db.prepare('INSERT INTO workbench_finding VALUES (?, ?, ?, ?, ?, NULL, ?, ?)')
      .run(id, observedRevision.id, title, observed.slice(0, findingLimits.observed),
        report.film ? report.film.failure : failedStep ? 'Complete this step: ' + failedStep : 'Complete every saved step without browser errors.',
        JSON.stringify(report.image), now());
    db.prepare('INSERT INTO workbench_browser_finding (finding_id, report_id) VALUES (?, ?)').run(id, report.id);
    return id;
  }

  function recordDesktopFinding(projectId, missionId, taskId) {
    const source = db.prepare(`SELECT * FROM (${desktopReceipts})
      WHERE project_id = ? AND mission_id = ? AND task_id = ?`).get(projectId, missionId, taskId);
    if (!source) throw new StudioError('Desktop startup report not found in this mission.', 404);
    const report = JSON.parse(source.report);
    if (report.outcome !== 'failed') throw new StudioError('Choose a failed desktop startup report.', 409);
    if (report.worker && source.baseline_report) {
      const original = db.prepare('SELECT finding_id FROM workbench_desktop_finding WHERE report_id = ?').get(source.baseline_report);
      if (original) return original.finding_id;
    }
    const saved = db.prepare('SELECT finding_id FROM workbench_desktop_finding WHERE report_id = ?').get(source.id);
    if (saved) return saved.finding_id;
    const observedRevision = revision(projectId, source.revision_id);
    const { target, run } = JSON.parse(source.plan);
    const title = ('Desktop startup · ' + observedRevision.label).slice(0, findingLimits.title);
    const observed = [`${run.evidence.platform} · ${target.architecture} · ${target.profile}`,
      report.reason, report.exitCode === null ? null : `Exit code ${report.exitCode}`, report.log].filter(Boolean).join('\n');
    const expected = `Report the exact startup line “${report.marker}” and exit cleanly.`;
    const id = randomUUID();
    db.prepare('INSERT INTO workbench_finding VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)')
      .run(id, observedRevision.id, title, observed.slice(0, findingLimits.observed), expected, now());
    db.prepare('INSERT INTO workbench_desktop_finding (finding_id, report_id) VALUES (?, ?)').run(id, source.id);
    return id;
  }

  return {
    finding,
    reportedBuild,
    // Keep the reporter's original words on the private finding. Only the
    // independently constructed reference below can enter the project chat.
    reporterNote(projectId, id) {
      return db.prepare(`SELECT a.note, a.created_at, d.kind, d.steps, d.expected
        ${fromFinding} JOIN feedback_detail d ON d.finding_id = f.id
        JOIN feedback a ON a.id = d.feedback_id
        JOIN release r ON r.id = a.release_id AND r.revision_id = v.id AND r.project_id = v.project_id
        WHERE v.project_id = ? AND f.id = ?`).get(projectId, id);
    },
    firstReview(projectId, id) {
      const row = db.prepare(`SELECT v.id AS revisionId, v.label, p.media,
          json_type(b.build, '$.playableFilm') = 'object' AS playableFilm, review.decision, f.frame_ms AS ms
        ${fromFinding} JOIN project p ON p.id = v.project_id
        JOIN feedback_detail d ON d.finding_id = f.id JOIN feedback a ON a.id = d.feedback_id
        JOIN release r ON r.id = a.release_id AND r.project_id = p.id AND r.revision_id = v.id
        LEFT JOIN revision_web_build b ON b.revision_id = v.id LEFT JOIN review ON review.revision_id = v.id
        WHERE p.id = ? AND f.id = ? AND NOT EXISTS (
          SELECT 1 FROM feedback_result res WHERE res.report_id = a.id)`).get(projectId, id);
      if (!row) return;
      const { revisionId, label, ms } = row;
      const evidence = 'First audience report. The creator is asking how to check it. No test result supplied.' +
        (ms === null ? '' : ` Reported moment at ${(ms / 1000).toFixed(3)} seconds.`);
      return { findingId: id, kind: 'first', ...reportCrew(row.media, row, ms),
        reference: { revisionId, label, source: 'First report', review: row.decision, tests: [], evidence,
          ...(ms !== null && { view: { source: 'preview', ms } }) } };
    },
    repeatReview(projectId, id) {
      // The private thread supplies the relationship only. Never copy notes,
      // test instructions, screenshots or identities into a team question.
      const row = db.prepare(`SELECT v.id AS revisionId, v.label, p.media, b.build, review.decision,
          parent.finding_id AS original, f.frame_ms AS ms
        ${fromFinding} JOIN project p ON p.id = v.project_id
        JOIN feedback_detail d ON d.finding_id = f.id JOIN feedback a ON a.id = d.feedback_id
        JOIN feedback_result res ON res.report_id = a.id AND res.release_id = a.release_id
        JOIN release r ON r.id = res.release_id AND r.project_id = p.id AND r.revision_id = v.id
        JOIN feedback_detail parent ON parent.feedback_id = res.feedback_id
        LEFT JOIN revision_web_build b ON b.revision_id = v.id LEFT JOIN review ON review.revision_id = v.id
        WHERE p.id = ? AND f.id = ? AND NOT EXISTS (
          SELECT 1 FROM workbench_browser_finding saved WHERE saved.finding_id = f.id)`).get(projectId, id);
      if (!row) return;
      const { revisionId, label, original, ms } = row;
      const build = row.build && JSON.parse(row.build);
      const fresh = build && browserQa.latestForFinding(projectId, id, revisionId);
      const check = fresh ? { id: fresh.id, kind: 'browser' } :
        original && this.replyChecks(projectId, original).find(item => item.revision_id === revisionId);
      if (!check) return;
      const tests = [];
      let evidence = replyEvidence[check.kind] + '.';
      if (check.kind === 'browser') {
        const report = fresh || browserQa.get(projectId, check.id);
        if (!build || report.revisionId !== revisionId || report.outcome !== 'passed' ||
            (!fresh && report.finding_id !== original) || report.manifestSha256 !== webBuildFingerprint(build)) return;
        const { profile, passed, total, outcome } = report;
        tests.push({ id: check.id, profile, passed, outcome });
        evidence += ` ${passed} of ${total} checks on the ${profile} profile.`;
      }
      if (ms !== null) evidence += ` Reported moment at ${(ms / 1000).toFixed(3)} seconds.`;
      return { findingId: id, original, checkId: check.id, kind: check.kind, ...reportCrew(row.media, build, ms),
        reference: { revisionId, label, source: 'Repeat report', review: row.decision, tests, evidence,
          ...(ms !== null && { view: { source: 'preview', ms } }) } };
    },
    reportAdvice(projectId, { findingId, checkId, reference }) {
      const advice = db.prepare(`SELECT m.id, m.state, t.id AS task, r.state AS progress, r.answer
        FROM workbench_mission w JOIN mission m ON m.id = w.mission_id
        JOIN mission_task t ON t.mission_id = m.id LEFT JOIN mission_run r ON r.task_id = t.id
        WHERE m.project_id = ? AND w.finding_id = ? AND json_extract(t.input, ?) = ?
        ORDER BY m.rowid DESC LIMIT 1`).get(projectId, findingId,
          checkId ? '$.canvasTeamReview.repeatCheckId' : '$.canvasTeamReview.firstReportRevision', checkId ?? reference.revisionId);
      if (!advice) return;
      const handoffs = db.prepare(`SELECT t.id, t.specialist, r.state, r.answer
        FROM mission_task t LEFT JOIN mission_run r ON r.task_id = t.id
        WHERE t.mission_id = ? AND t.id <> ? ORDER BY t.position`).all(advice.id, advice.task);
      const choices = db.prepare(`SELECT m.id, m.title, m.goal, t.specialist,
          (SELECT reply.id FROM workbench_mission link JOIN mission reply ON reply.id = link.mission_id
            JOIN mission_task first ON first.mission_id = reply.id AND first.position = 1
            WHERE reply.project_id = m.project_id AND link.finding_id = w.finding_id
              AND json_extract(first.input, '$.specialistWork.canvasSource.checkMissionId') = m.id
            ORDER BY reply.rowid DESC LIMIT 1) AS followup
        FROM mission_proposal_draft d JOIN mission m ON m.id = d.mission_id
        JOIN workbench_mission w ON w.mission_id = m.id JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        WHERE d.source_task_id = ? AND m.project_id = ? AND w.finding_id = ? ORDER BY d.option_index`)
        .all(advice.task, projectId, findingId);
      return { ...advice, choices, handoffs };
    },
    previousReplay(projectId, feedbackId, revision) {
      // Only offer a run from the parent finding on this exact reported
      // revision. A similar test elsewhere in the project is not relevant.
      const prior = db.prepare(`WITH history AS (${retestHistory})
        SELECT h.report_id, h.finding_id FROM feedback_result answer
        JOIN feedback_detail parent ON parent.feedback_id = answer.feedback_id
        JOIN release r ON r.id = answer.release_id AND r.project_id = ?
        JOIN history h ON h.finding_id = parent.finding_id AND h.revision_id = r.revision_id
        WHERE answer.report_id = ? AND h.kind = 'browser' AND r.revision_id = ?
        ORDER BY h.created_at DESC, h.recent DESC LIMIT 1`).get(projectId, feedbackId, revision.id);
      if (!prior) return;
      const report = browserQa.get(projectId, prior.report_id);
      if (report.finding_id !== prior.finding_id || report.revisionId !== revision.id ||
        report.manifestSha256 !== webBuildFingerprint(JSON.parse(revision.build))) return;
      const { profile, outcome, id } = report;
      if (report.film) return { profile, outcome, id, film: true };
      const plan = report.steps.map(browserQaStep).join('\n');
      try {
        if (isDeepStrictEqual(browserQaPlan({ profile, plan }).steps, report.steps)) return { profile, outcome, id, plan };
      } catch (error) {
        if (!(error instanceof StudioError)) throw error;
        // Older or generated plans may not round-trip through today's editor.
      }
    },
    baseline,
    desktopBaseline,
    desktopRetestRevisions,
    androidBaseline,
    androidRetestRevisions,
    browserRetestFindings(projectId, revisionId) {
      return db.prepare(`
        SELECT f.id, f.title, f.expected, v.label AS revision_label ${fromFinding}
        JOIN workbench_browser_finding b ON b.finding_id = f.id
        JOIN local_job report ON report.id = b.report_id
        JOIN revision target ON target.id = ? AND target.project_id = v.project_id
        JOIN revision_web_build target_build ON target_build.revision_id = target.id
        WHERE v.project_id = ? AND v.rowid < target.rowid AND
          (coalesce(json_extract(report.input, '$.browserQa.film'), 0) = 0 OR json_extract(target_build.build, '$.playableFilm') IS NOT NULL)
        ORDER BY f.rowid DESC
      `).all(revisionId, projectId);
    },
    addFeedbackFinding(projectId, feedbackId, input) {
      return write(() => {
        const source = db.prepare(`
          SELECT r.revision_id, d.finding_id, t.position_ms FROM feedback f JOIN release r ON r.id = f.release_id
          LEFT JOIN film_feedback_time t ON t.feedback_id = f.id
          LEFT JOIN feedback_detail d ON d.feedback_id = f.id
          WHERE r.project_id = ? AND f.id = ?
        `).get(projectId, feedbackId);
        if (!source) throw new StudioError('Feedback not found in this project.', 404);
        if (source.finding_id) return source.finding_id;

        const id = randomUUID();
        const title = required(input.title, 'Finding title', findingLimits.title);
        const observed = required(input.observed, 'What happened', findingLimits.observed);
        const expected = required(input.expected, 'Expected result', findingLimits.expected);
        db.prepare('INSERT INTO workbench_finding VALUES (?, ?, ?, ?, ?, ?, NULL, ?)')
          .run(id, source.revision_id, title, observed, expected, source.position_ms, now());
        db.prepare(`
          INSERT INTO feedback_detail (feedback_id, finding_id) VALUES (?, ?)
          ON CONFLICT(feedback_id) DO UPDATE SET finding_id = excluded.finding_id
        `).run(feedbackId, id);
        return id;
      });
    },
    addBrowserFinding(projectId, reportId) {
      return write(() => recordBrowserFinding(projectId, reportId));
    },
    recordBrowserFinding,
    addDesktopFinding(projectId, missionId, taskId) {
      return write(() => recordDesktopFinding(projectId, missionId, taskId));
    },
    recordDesktopFinding,
    recordAndroidStartupFinding(projectId, missionId, report) {
      const selected = revision(projectId, report.revisionId);
      const existing = db.prepare('SELECT finding_id FROM workbench_mission WHERE mission_id = ?').get(missionId);
      if (existing) return existing.finding_id;
      const id = randomUUID();
      const title = ('Android startup · ' + selected.label).slice(0, findingLimits.title);
      const observed = [report.reason, report.applicationId, `Android API ${report.device.api} · ${report.device.abi}`,
        report.bundleSha256 ? 'App Bundle SHA-256 ' + report.bundleSha256 : 'APK SHA-256 ' + report.apkSha256].join('\n');
      db.prepare('INSERT INTO workbench_finding VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)')
        .run(id, selected.id, title, observed, 'Start the launcher and keep the app process running during the startup check.', now());
      db.prepare('INSERT INTO workbench_mission VALUES (?, ?)').run(missionId, id);
      return id;
    },
    add(projectId, revisionId, input, image) {
      if (!findingId.test(input.id ?? '')) throw new StudioError('Refresh the finding form before saving.');
      const title = required(input.title, 'Finding title', findingLimits.title);
      const observed = required(input.observed, 'What happened', findingLimits.observed);
      const expected = required(input.expected, 'Expected result', findingLimits.expected);
      const frame = input.frameMs ?? '';
      return inRound(() => {
        revision(projectId, revisionId);
        const clip = input.clipId && canvas.bind(projectId, {
          revisionId, source: 'clip', clipId: input.clipId, positionMs: frame
        });
        if (frame && (!image || !/^\d{1,8}$/u.test(frame) || Number(frame) >= 86_400_000
          || (!clip && !db.prepare('SELECT 1 FROM revision_preview WHERE revision_id = ?').get(revisionId)))) {
          throw new StudioError('The frame position requires an image on a saved video preview.');
        }
        const saved = db.prepare(`
          INSERT INTO workbench_finding VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
        `).run(input.id, revisionId, title, observed, expected, frame ? Number(frame) : null, image && JSON.stringify(image), now());
        if (!saved.changes) throw new StudioError('This finding was already saved. Open Workbench to see it.', 409);
        if (clip) db.prepare('INSERT INTO gameplay_finding VALUES (?, ?)').run(input.id, clip.clipId);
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
          (SELECT CASE WHEN kind = 'manual' THEN result ELSE kind || '-' || result END
           FROM retest_history WHERE finding_id = f.id ORDER BY ${retestOrder} LIMIT 1) AS last_result
        ${fromFinding} WHERE v.project_id = ? AND (? = '' OR v.id = ?) ORDER BY f.rowid DESC LIMIT 26 OFFSET ?
      `).all(projectId, revisionId, revisionId, offset);
      const revisions = db.prepare('SELECT id, label FROM revision WHERE project_id = ? ORDER BY rowid DESC').all(projectId);
      return { revisions, revisionId, page, rows: rows.slice(0, 25), hasOlder: rows.length > 25 };
    },
    details(projectId, id) {
      const item = finding(projectId, id);
      const original = baseline(projectId, id);
      const desktop = desktopBaseline(projectId, id);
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
          SELECT 1 FROM mission_task t WHERE t.mission_id = m.id AND
            (json_extract(t.input, '$.browserQa.baselineReport') = ? OR json_extract(t.input, '$.desktopStartupBaselineReport') = ?)
        )) ORDER BY m.rowid DESC`).all(original?.id ?? null, id, projectId, id, original?.id ?? null, desktop?.id ?? null);
      const retests = db.prepare(`WITH retest_history AS (${retestHistory})
        SELECT t.*, (SELECT label FROM revision WHERE id = t.revision_id) AS label,
          CASE WHEN t.kind = 'manual' THEN (SELECT check_id FROM team_check_retest WHERE retest_id = t.id) END AS check_id
        FROM retest_history t
        WHERE t.finding_id = ? AND t.revision_id IN (SELECT id FROM revision WHERE project_id = ?)
        ORDER BY ${retestOrder}`).all(id, projectId);
      return { item, missions, retests, baseline: original, desktopBaseline: desktop, androidBaseline: androidBaseline(projectId, id),
        candidates: laterRevisions(projectId, item.revision_id) };
    },
    // One current result per exact revision. Rank failures and inconclusive
    // reviews too, so an older pass cannot hide a subsequent problem.
    replyChecks(projectId, findingId) {
      return db.prepare(`WITH history AS (${retestHistory}), checks AS (
        SELECT id, revision_id, kind, result, created_at, recent FROM history WHERE finding_id = ?
        UNION ALL
        SELECT c.id, c.candidate_id, 'editorial', c.verdict, c.reviewed_at, c.rowid
          FROM film_feedback_comparison pair JOIN revision_comparison c ON c.id = pair.comparison_id
          JOIN workbench_finding w ON w.id = pair.finding_id AND w.revision_id = c.baseline_id
          WHERE w.id = ? AND c.project_id = ? AND c.reviewed_at IS NOT NULL
      ), per_kind AS (
        SELECT c.*, row_number() OVER (PARTITION BY c.revision_id, c.kind ORDER BY c.created_at DESC, c.recent DESC) AS latest
        FROM checks c JOIN revision v ON v.id = c.revision_id WHERE v.project_id = ?
      ), ranked AS (
        -- Row IDs order events within one source only. For a tie between
        -- sources, a failure or inconclusive review takes precedence.
        SELECT *, row_number() OVER (PARTITION BY revision_id
          ORDER BY created_at DESC, result IN ('passed', 'candidate') ASC, kind) AS position
        FROM per_kind WHERE latest = 1
      ) SELECT id, revision_id, kind FROM ranked WHERE position = 1 AND result IN ('passed', 'candidate')`)
        .all(findingId, findingId, projectId, projectId);
    },
    releaseCheck(projectId, revisionId) {
      const latest = db.prepare(`WITH history AS (${retestHistory})
        SELECT h.id, h.finding_id, h.kind, h.result FROM history h
        JOIN workbench_finding f ON f.id = h.finding_id
        JOIN revision v ON v.id = f.revision_id
        WHERE v.project_id = ? AND h.revision_id = ?
        ORDER BY h.created_at DESC, h.result = 'passed', h.recent DESC LIMIT 1`).get(projectId, revisionId);
      if (!latest) return;
      const current = this.replyChecks(projectId, latest.finding_id).find(row => row.revision_id === revisionId);
      if (current?.kind === 'editorial') return;
      return { retestFindingId: latest.finding_id, revisionId, retestId: current?.id ?? latest.id, passed: Boolean(current) };
    },
    // Marketing and review share the current-evidence rule with checked
    // replies. A preference for an edit has its own comparison workflow.
    releaseSource(projectId, revisionId, { retestFindingId, retestId, comparisonId }) {
      if (retestFindingId === undefined && retestId === undefined) return;
      if (!retestFindingId || !retestId || !revisionId || comparisonId !== undefined) {
        throw new StudioError('Choose one retest on one version.', 409);
      }
      finding(projectId, retestFindingId);
      const check = this.replyChecks(projectId, retestFindingId).find(row => row.revision_id === revisionId);
      if (check?.id !== retestId || check.kind === 'editorial') {
        throw new StudioError('Reopen the finding. This result is no longer the current pass for that version.', 409);
      }
      return { retestFindingId, revisionId, retestId, kind: check.kind };
    },
    retest(projectId, id, input) {
      return inRound(() => {
        const current = finding(projectId, id);
        if (!laterRevisions(projectId, current.revision_id).some(candidate => candidate.id === input.revisionId)) {
          throw new StudioError('Select a later revision of this project for the retest.', 409);
        }
        const retestId=randomUUID();
        db.prepare('INSERT INTO workbench_retest VALUES (?, ?, ?, ?, ?, ?)').run(retestId, id, input.revisionId,
          choice(input.result, retestResults, 'retest result'), required(input.notes, 'Retest observations', 1400), now());
        return retestId;
      });
    },
    recentForCouncil(revisionId) {
      return db.prepare(`SELECT title, observed, expected FROM workbench_finding w WHERE revision_id = ?
        AND NOT EXISTS (SELECT 1 FROM feedback_detail d
          LEFT JOIN film_feedback_time t ON t.feedback_id = d.feedback_id
          LEFT JOIN feedback_result result ON result.report_id = d.feedback_id
          WHERE d.finding_id = w.id AND (t.feedback_id IS NOT NULL OR result.report_id IS NOT NULL))
        ORDER BY w.rowid DESC LIMIT 4`)
        .all(revisionId).map(item => ({ title: item.title, observed: item.observed.slice(0, 350), expected: item.expected.slice(0, 250) }));
    }
  };
}
