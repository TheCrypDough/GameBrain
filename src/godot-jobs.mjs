import { randomUUID } from 'node:crypto';
import { StudioError } from './studio-fields.mjs';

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

const lease = 120_000;
const completedBuild = `
  SELECT j.id, j.output_directory, j.manifest_hash, m.id AS mission_id, m.title, t.position, j.created_at
  FROM godot_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
  JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
  WHERE m.project_id = ? AND j.action = 'build' AND j.status = 'completed' AND j.output_directory IS NOT NULL AND j.manifest_hash IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM mission_task other LEFT JOIN mission_run state ON state.task_id = other.id
    WHERE other.mission_id = m.id AND (state.state IS NULL OR state.state <> 'completed')
  )
`;

export function createGodotJobStore(db, write) {
  function read(id) {
    return db.prepare('SELECT * FROM godot_job WHERE id = ?').get(id);
  }

  return {
    enqueue({ id, taskId, workspace, action }, at) {
      return write(() => {
        db.prepare(`
          INSERT INTO godot_job (id, task_id, workspace, action, status, created_at) VALUES (?, ?, ?, ?, 'queued', ?)
          ON CONFLICT(id) DO NOTHING
        `).run(id, taskId, workspace, action, at);
        const job = read(id);
        if (job.task_id !== taskId || job.action !== action || job.workspace !== workspace) throw new Error('Godot delivery no longer matches the approved task.');
        return job;
      });
    },
    status(id, at) {
      db.prepare(`
        UPDATE godot_job SET status = 'interrupted', token = NULL, answer = ?
        WHERE id = ? AND status = 'running' AND lease_until <= ?
      `).run('The Godot worker stopped before recording a result. Check its output before approving a replacement task.', id, at);
      return read(id);
    },
    claim(id, at) {
      return write(() => {
        const token = randomUUID();
        const result = db.prepare(`
          UPDATE godot_job SET status = 'running', token = ?, lease_until = ? WHERE id = ? AND status = 'queued'
          AND NOT EXISTS (SELECT 1 FROM godot_job WHERE status = 'running' AND lease_until > ?)
        `).run(token, at + lease, id, at);
        return result.changes ? read(id) : null;
      });
    },
    renew(id, token, at) {
      db.prepare(`UPDATE godot_job SET lease_until = ? WHERE id = ? AND token = ? AND status = 'running' AND lease_until > ?`)
        .run(at + lease, id, token, at);
    },
    finish(id, token, { status, answer, outputDirectory = null, manifestHash = null }, at) {
      db.prepare(`
        UPDATE godot_job SET status = ?, answer = ?, output_directory = ?, manifest_hash = ?, token = NULL, lease_until = 0
        WHERE id = ? AND token = ? AND status = 'running' AND lease_until > ?
      `).run(status, answer, outputDirectory, manifestHash, id, token, at);
    },
    builds(projectId) {
      return db.prepare(`${completedBuild} ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId);
    },
    build(projectId, id) {
      const result = db.prepare(`${completedBuild} AND j.id = ?`).get(projectId, id);
      if (!result) throw new StudioError('Select a completed Godot build from this project.', 404);
      return result;
    }
  };
}
