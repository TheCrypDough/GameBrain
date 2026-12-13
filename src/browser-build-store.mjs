import { StudioError } from './studio-fields.mjs';

const buildFields = 'j.id, m.id AS mission_id, m.title, t.position, j.created_at';
const completedBuild = `FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
  JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
  WHERE m.project_id = ? AND j.provider IN ('vite', 'model-trial', 'godot', 'portable-engine', 'network-build') AND j.action = 'build' AND j.status = 'completed'
    AND json_extract(j.result, '$.browserBuild.id') IS NOT NULL
`;
const finishedMission = ` AND NOT EXISTS (
      SELECT 1 FROM mission_task other LEFT JOIN mission_run state ON state.task_id = other.id
      WHERE other.mission_id = m.id AND (state.state IS NULL OR state.state <> 'completed')
    )
    AND json_extract(t.input, '$.browserCandidate') IS NULL
    AND json_extract(t.input, '$.prototype') IS NULL
    AND json_extract(t.input, '$.repairBuild') IS NULL
    AND json_extract(t.input, '$.roundtableRevision') IS NULL
    AND json_extract(t.input, '$.appliedRevision') IS NULL
    AND json_extract(t.input, '$.browserRebuild.revisionId') IS NULL
`;

const record = ({ snapshot, ...receipt }) => ({ ...receipt, build: JSON.parse(snapshot) });

export function createBrowserBuildStore(db) {
  return {
    list(projectId) {
      return db.prepare(`SELECT ${buildFields}, json_extract(j.result, '$.browserBuild.provenance.version') AS version,
        json_extract(j.result, '$.browserBuild.provenance.tool') AS tool,
        json_extract(j.result, '$.browserBuild.provenance.engine') AS engine,
        json_extract(j.result, '$.browserBuild.modelTrial.model') AS model
        ${completedBuild} ${finishedMission} ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId);
    },
    get(projectId, id) {
      const result = db.prepare(`SELECT ${buildFields}, json_extract(j.result, '$.browserBuild') AS snapshot
        ${completedBuild} ${finishedMission} AND j.id = ?`).get(projectId, id);
      if (!result) throw new StudioError('Select a completed browser build from this project.', 404);
      return record(result);
    },
    candidate(projectId, revisionId) {
      const result = db.prepare(`SELECT ${buildFields}, json_extract(j.result, '$.browserBuild') AS snapshot
        ${completedBuild} AND j.provider IN ('vite', 'godot', 'portable-engine', 'network-build') AND (
          (j.provider IN ('vite', 'network-build') AND m.id = ? AND t.position = 1 AND json_extract(t.input, '$.browserCandidate') IS NOT NULL
            AND json_type(t.input, '$.sourcePreview') IS NULL)
          OR json_extract(t.input, '$.repairBuild.revisionId') = ?
          OR json_extract(t.input, '$.roundtableRevision') = ?
          OR json_extract(t.input, '$.appliedRevision') = ?
          OR json_extract(t.input, '$.browserRebuild.revisionId') = ?)`).get(projectId, revisionId, revisionId, revisionId, revisionId, revisionId);
      return result ? record(result) : null;
    },
    portableSource(projectId, revisionId) {
      const result = db.prepare(`SELECT t.agent_id AS agentId, j.workspace, t.input
        ${completedBuild} AND j.provider IN ('portable-engine', 'network-build')
        AND json_extract(t.input, '$.portable.webExport') = 1
        AND json_extract(j.result, '$.browserBuild.id') = (
          SELECT json_extract(web.build, '$.id') FROM revision_web_build web JOIN revision v ON v.id = web.revision_id
          WHERE v.project_id = ? AND v.id = ?
        )`).get(projectId, projectId, revisionId);
      if (!result) return null;
      const { portable, networkBuild } = JSON.parse(result.input);
      return { agentId: result.agentId, workspace: result.workspace, engine: portable.engine, platform: portable.platform, networkBuild,
        ...(portable.godotWeb && { godotPreset: portable.godotWeb.preset }) };
    }
  };
}
