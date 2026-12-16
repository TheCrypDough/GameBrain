import { StudioError } from './studio-fields.mjs';

const reports = `SELECT j.id, j.created_at, m.id AS mission_id, m.title,
  json_extract(t.input, '$.browserQa.reportedFindingId') AS reported_finding_id,
  json_extract(t.input, '$.browserQa.exitRepair') AS exit_repair,
  json_extract(j.input, '$.browserQa.recordOf') AS recorded_from,
  clip.id AS clip_version, clip.asset_id AS clip_asset,
  json_extract(j.input, '$.browserQa.steps') AS steps, json_extract(j.result, '$.browserQa') AS report,
  COALESCE(f.finding_id, baseline.finding_id) AS finding_id
  FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
  JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
  LEFT JOIN library_gameplay g ON g.revision_id = json_extract(j.result, '$.browserQa.revisionId')
    AND g.input_sha256 = json_extract(j.result, '$.browserQa.clip.inputSha256')
  LEFT JOIN project_library_version pinned ON pinned.project_id = m.project_id AND pinned.version_id = g.version_id
  LEFT JOIN library_version clip ON clip.id = pinned.version_id AND clip.sha256 = json_extract(j.result, '$.browserQa.clip.media.sha256')
  LEFT JOIN workbench_browser_finding f ON f.report_id = j.id
  LEFT JOIN workbench_browser_finding baseline ON baseline.report_id = json_extract(j.input, '$.browserQa.baselineReport')
    AND baseline.report_id = json_extract(t.input, '$.browserQa.baselineReport')
  WHERE m.project_id = ? AND j.provider = 'browser-qa' AND j.status = 'completed' AND j.action = 'test'
    AND json_extract(j.result, '$.browserQa') IS NOT NULL`;
const record = ({ report, steps, ...row }) => {
  const evidence = JSON.parse(report);
  return { ...row, ...evidence, steps: evidence.storyRun || evidence.playerModel || evidence.courierRun ? evidence.steps : JSON.parse(steps ?? '[]') };
};

export function createBrowserQaStore(db) {
  const games = `SELECT v.id, v.label, v.rowid AS position, b.build FROM revision v
    JOIN revision_web_build b ON b.revision_id = v.id
    WHERE v.project_id = ? AND NOT EXISTS (SELECT 1 FROM revision_characters c WHERE c.revision_id IN
      (v.id, json_extract(b.build, '$.cinematic.revisionId')))`;
  const game = row => ({ ...row, build: JSON.parse(row.build) });
  return {
    exitBuild(projectId, revisionId) {
      const row = db.prepare(games + ' AND v.id = ?').get(projectId, revisionId);
      if (!row) throw new StudioError('Choose a saved browser game in this project without live characters.', 409);
      return game(row);
    },
    restoredGame(projectId, baseline, previewId) {
      return db.prepare(`${games} AND json_extract(b.build, '$.cinematic.returnRepair.baseline') = ?
        AND json_extract(b.build, '$.cinematic.returnRepair.previewId') = ?`).get(projectId, baseline, previewId)?.id;
    },
    laterCuts(projectId, before) {
      return db.prepare(`${games} AND v.rowid > ? AND (json_extract(b.build, '$.cinematic.revisionId') = ?
        OR json_extract(b.build, '$.cinematic.returnRepair.baseline') = ?) ORDER BY v.rowid DESC LIMIT 50`)
        .all(projectId, before.original.position, before.trigger.revisionId, before.report.id).map(game);
    },
    playerRun(projectId, id) {
      const row = db.prepare(`SELECT j.id, m.id AS missionId, t.id AS taskId,
        json_extract(j.input, '$.browserQa') AS plan, json_extract(j.result, '$.playerTrace') AS trace,
        json_extract(j.result, '$.browserQa.outcome') AS replay
        FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
        JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
        WHERE m.project_id = ? AND j.id = ? AND j.provider = 'browser-qa' AND j.action = 'test'
          AND j.status = 'completed' AND json_type(j.input, '$.browserQa.player') = 'object'
          AND json_type(j.result, '$.playerTrace') = 'object'`).get(projectId, id);
      if (!row) throw new StudioError('Choose a completed agent playtest from this project.', 404);
      return { ...row, plan: JSON.parse(row.plan), trace: JSON.parse(row.trace) };
    },
    checkPlayer(job) {
      const active = db.prepare(`SELECT 1 FROM local_job j JOIN mission_task t ON t.id = j.task_id
        JOIN mission m ON t.mission_id = m.id JOIN execution_scope s ON s.id = m.scope_id AND s.project_id = m.project_id
        WHERE j.id = ? AND j.token = ? AND j.status = 'running' AND j.lease_until > ?
          AND m.state = 'ready' AND s.active = 1 AND s.id = COALESCE(json_extract(t.input, '$.playerRequest.scopeId'),
            json_extract(t.input, '$.browserQa.cinematicReturn.scopeId'))`)
        .get(job.id, job.token, Date.now());
      if (!active) throw new Error('The player mission paused, its scope changed or its lease expired. Start a new playtest.');
    },
    passedFilm(projectId, revisionId, manifestSha256, baselineReport = null) {
      return Boolean(db.prepare(`${reports}
        AND json_extract(j.input, '$.browserQa.film') = 1
        AND json_extract(j.input, '$.browserQa.revisionId') = ?
        AND json_extract(j.result, '$.browserQa.revisionId') = ?
        AND json_extract(j.input, '$.browserQa.manifestSha256') = ?
        AND json_extract(j.result, '$.browserQa.manifestSha256') = ?
        AND json_extract(j.result, '$.browserQa.outcome') = 'passed'
        AND json_type(j.result, '$.browserQa.film') = 'object'
        AND json_extract(j.result, '$.browserQa.total') > 0
        AND json_extract(j.result, '$.browserQa.passed') = json_extract(j.result, '$.browserQa.total')
        AND (? IS NULL OR (json_extract(t.input, '$.browserQa.baselineReport') = ?
          AND json_extract(j.input, '$.browserQa.baselineReport') = ?
          AND json_type(j.result, '$.browserQa.film.originalCheck') = 'text'))
        LIMIT 1`).get(projectId, revisionId, revisionId, manifestSha256, manifestSha256, baselineReport, baselineReport, baselineReport));
    },
    eventChecks(projectId, revisionId) {
      return db.prepare(`${reports} AND json_extract(j.result, '$.browserQa.revisionId') = ?
        AND json_extract(j.result, '$.browserQa.outcome') = 'passed'
        AND json_extract(j.input, '$.browserQa.steps[#-1].operation') = 'expect event'
        ORDER BY j.created_at DESC, j.rowid DESC LIMIT 20`).all(projectId, revisionId).map(record);
    },
    storyResults(projectId, revisionId, manifest, reportId) {
      // Only pair the two runs of ONE explicit "Test both endings" mission.
      // A recording or a new attempt at the same revision is a separate result.
      const eligible = `${reports}
        AND t.input ->> '$.storyCheck.requestId' IS NOT NULL
        AND t.input ->> '$.browserQa.source' = 'story-check'
        AND t.input ->> '$.browserQa.revisionId' = ?
        AND t.input ->> '$.browserQa.manifestSha256' = ?
        AND j.result ->> '$.browserQa.revisionId' = t.input ->> '$.browserQa.revisionId'
        AND j.result ->> '$.browserQa.manifestSha256' = t.input ->> '$.browserQa.manifestSha256'
        AND j.result ->> '$.browserQa.storyRun' = t.input ->> '$.browserQa.storyRun'`;
      const args = [projectId, revisionId, manifest];
      const focus = db.prepare(`${eligible} AND (? IS NULL OR j.id = ?) ORDER BY m.rowid DESC, t.position DESC LIMIT 1`)
        .get(...args, reportId ?? null, reportId ?? null);
      if (!focus) return [];
      return db.prepare(`${eligible} AND m.id = ? ORDER BY t.position`).all(...args, focus.mission_id).map(record);
    },
    list(projectId, revisionId) {
      return db.prepare(`${reports} AND json_extract(j.result, '$.browserQa.revisionId') = ?
        ORDER BY j.created_at DESC, j.rowid DESC LIMIT 20`).all(projectId, revisionId).map(record);
    },
    latestForFinding(projectId, findingId, revisionId) {
      const row = db.prepare(`${reports} AND json_extract(t.input, '$.browserQa.reportedFindingId') = ?
        AND json_extract(j.result, '$.browserQa.revisionId') = ?
        ORDER BY r.updated_at DESC, r.rowid DESC LIMIT 1`).get(projectId, findingId, revisionId);
      return row && record(row);
    },
    get(projectId, id) {
      const row = db.prepare(`${reports} AND j.id = ?`).get(projectId, id);
      if (!row) throw new StudioError('Browser playtest report not found.', 404);
      return record(row);
    },
    inspectionFrame(projectId, id) {
      const row = db.prepare(`
        SELECT CASE WHEN json_extract(t.input, '$.browserQa.visual') = 1 THEN json_extract(j.result, '$.browserQaInventory.frame.image')
          WHEN json_extract(t.input, '$.browserQa.player.control') IN ('targets', 'arrows') THEN json_extract(j.result, '$.playerTrace.sheet') END AS image
        FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
        JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
        WHERE m.project_id = ? AND j.id = ? AND j.provider = 'browser-qa' AND j.status = 'completed'
      `).get(projectId, id);
      if (!row?.image) throw new StudioError('Canvas inspection frame not found.', 404);
      return JSON.parse(row.image);
    }
  };
}
