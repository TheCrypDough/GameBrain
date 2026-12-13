import { isDeepStrictEqual } from 'node:util';
import { browserQaPlan, browserQaStep } from './browser-qa-plan.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

// A chosen option, not the project's working version or the latest discussion,
// owns the action, team and playback location. Resolve those from the saved run.
export function createTeamChecks(db, canvasOption, browserReports) {
  function open(projectId, id) {
    const row = db.prepare(`SELECT t.mission_id AS discussion, t.id AS planner, d.option_index AS variant,
        w.finding_id AS finding, f.revision_id AS revision, f.frame_ms AS ms, b.build,
        EXISTS(SELECT 1 FROM revision_preview WHERE revision_id = v.id) AS preview,
        t.input ->> '$.canvasTeamReview.repeatCheckId' AS check_id
      FROM mission_proposal_draft d JOIN mission m ON m.id = d.mission_id
      JOIN mission_task t ON t.id = d.source_task_id
      JOIN workbench_mission w ON w.mission_id = m.id
      JOIN workbench_mission parent ON parent.mission_id = t.mission_id AND parent.finding_id = w.finding_id
      JOIN workbench_finding f ON f.id = w.finding_id
      JOIN revision v ON v.id = f.revision_id AND v.project_id = m.project_id
      LEFT JOIN revision_web_build b ON b.revision_id = v.id
      WHERE m.project_id = ? AND m.id = ? AND json_type(t.input, '$.canvasTeamReview.experiment') = 'object'`).get(projectId, id);
    if (!row) throw new StudioError('Open a chosen check from this project.', 404);
    const { selected, canvasReplyPlan: plan } = canvasOption(projectId, {
      fromMission: row.discussion, fromTask: row.planner, option: String(row.variant)
    });
    const { source, team } = plan;
    if (source.repeatFindingId !== row.finding || source.canvasReference?.revisionId !== row.revision ||
        team.missionId !== row.discussion || team.replies.length !== 3) {
      throw new StudioError('The original team or revision is unavailable.', 409);
    }
    const [lead, ...roles] = team.replies.map(reply => reply.roleId);
    const build = row.build && JSON.parse(row.build);
    const view = row.ms !== null ? 'preview' : build ? 'web' : row.preview ? 'preview' : 'revision';
    const reference = { revisionId: row.revision, label: source.canvasReference.label, review: source.canvasReference.review,
      source: 'Creator observation', view: { source: view, ms: row.ms } };
    return { id, lead, roles, reference, variant: row.variant, findingId: row.finding,
      title: selected.title, goal: selected.goal, limitation: selected.tradeoff, specialist: selected.tasks[0].specialist,
      manifest: build && webBuildFingerprint(build), film: Boolean(build?.playableFilm),
      baseline: source.canvasReference.tests.find(test => test.id === row.check_id)?.id };
  }

  // Only replay an actual browser script. Model suggestions and manually
  // entered observations are never interpreted as commands.
  function script(projectId, check) {
    if (!check.manifest || !check.baseline || check.reference.view.source !== 'web') return;
    const report = browserReports.get(projectId, check.baseline);
    if (report.revisionId !== check.reference.revisionId || report.manifestSha256 !== check.manifest ||
        report.outcome !== 'passed' || check.film !== Boolean(report.film)) return;
    if (report.film) return { profile: report.profile, film: true };
    try {
      const plan = report.steps.map(browserQaStep).join('\n');
      const parsed = browserQaPlan({ profile: report.profile, plan });
      if (isDeepStrictEqual(parsed.steps, report.steps)) return { profile: report.profile, steps: parsed.steps, plan };
    } catch (error) {
      if (!(error instanceof StudioError)) throw error;
    }
  }

  function recent(projectId, check) {
    const entry = (key) => db.prepare(`SELECT m.id, m.state, r.state AS progress, r.delivery_id
      FROM workbench_mission w JOIN mission m ON m.id = w.mission_id
      JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      LEFT JOIN mission_run r ON r.task_id = t.id
      WHERE w.finding_id = ? AND m.project_id = ? AND json_extract(t.input, ?) = ?
      ORDER BY m.rowid DESC LIMIT 1`).get(check.findingId, projectId, key, check.id);
    const reply = entry('$.specialistWork.canvasSource.checkMissionId');
    const replay = entry('$.teamReplay.checkId');
    if (replay?.progress !== 'completed') return { reply, replay };
    const report = browserReports.get(projectId, replay.delivery_id);
    if (report.reported_finding_id !== check.findingId || report.revisionId !== check.reference.revisionId ||
        report.manifestSha256 !== check.manifest) throw new StudioError('Reopen the original test to verify its source.', 409);
    const { id, profile, outcome, passed, total } = report;
    return { reply, replay, result: { id, profile, outcome, passed, total } };
  }

  function discussion(projectId, id, reportId) {
    const check = open(projectId, id);
    const result = reportId && recent(projectId, check).result;
    if (reportId && result?.id !== reportId) throw new StudioError('The replay changed. Reopen the check to review its result.', 409);
    const evidence = result ? `Saved browser script · ${result.outcome} · ${result.passed} of ${result.total} checks on the ${result.profile} profile. Only the script was automated.` :
      'Creator observation only. No automated result attached.';
    return { id, lead: check.lead, roles: check.roles, findingId: check.findingId, variant: check.variant, goal: check.goal,
      reference: { ...check.reference, tests: result ? [result] : [], evidence } };
  }

  return { open, recent, script, discussion };
}

export function observationQuestion(check, { observed, changed }) {
  if (!check.variant && changed) throw new StudioError('Choose the variation before adding a second observation.');
  const first = required(observed, 'Original observation', 520);
  return 'What did we learn from this check? Separate what I saw from what still needs testing.\n' +
    'First observation · ' + first + (check.variant ? '\nAfter the change · ' + required(changed, 'Second observation', 520) : '');
}
