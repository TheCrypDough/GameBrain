import { StudioError } from './studio-fields.mjs';
import { managedJobOutput } from './studio-files.mjs';

export const godotJobSchema = `
  CREATE TABLE godot_job (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES mission_task(id),
    workspace TEXT NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('build', 'test')),
    status TEXT NOT NULL CHECK(status IN ('queued', 'running', 'completed', 'failed', 'interrupted')),
    token TEXT,
    lease_until INTEGER NOT NULL DEFAULT 0,
    answer TEXT,
    output_directory TEXT,
    manifest_hash TEXT,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX godot_job_state ON godot_job(status, lease_until);
  PRAGMA user_version = 8;
`;

const completedBuild = `
  SELECT j.id, j.output_directory, j.manifest_hash, m.id AS mission_id, m.title, t.position, j.created_at
  FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
  JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
  WHERE m.project_id = ? AND j.provider = 'godot' AND j.action = 'build' AND j.status = 'completed'
    AND j.output_directory IS NOT NULL AND j.manifest_hash IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM mission_task other LEFT JOIN mission_run state ON state.task_id = other.id
    WHERE other.mission_id = m.id AND (state.state IS NULL OR state.state <> 'completed')
  )
`;

export function createGodotBuildStore(db, stateDirectory) {
  const locate = job => managedJobOutput(job, stateDirectory, 'godot-builds');
  return {
    builds(projectId) {
      return db.prepare(`${completedBuild} ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId).map(locate);
    },
    build(projectId, id) {
      const result = db.prepare(`${completedBuild} AND j.id = ?`).get(projectId, id);
      if (!result) throw new StudioError('Select a completed Godot build from this project.', 404);
      return locate(result);
    }
  };
}
