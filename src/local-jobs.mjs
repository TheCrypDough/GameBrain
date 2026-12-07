import { randomUUID } from 'node:crypto';

export const localJobSchema = `
  CREATE TABLE local_job (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK(provider IN ('godot', 'ollama')),
    task_id TEXT NOT NULL REFERENCES mission_task(id),
    workspace TEXT NOT NULL,
    action TEXT NOT NULL,
    input TEXT NOT NULL CHECK(json_valid(input)),
    status TEXT NOT NULL CHECK(status IN ('queued', 'running', 'completed', 'failed', 'interrupted')),
    token TEXT,
    lease_until INTEGER NOT NULL DEFAULT 0,
    answer TEXT,
    output_directory TEXT,
    manifest_hash TEXT,
    created_at INTEGER NOT NULL
  ) STRICT;
  INSERT INTO local_job
    SELECT id, 'godot', task_id, workspace, action, '{}', status, token, lease_until,
      answer, output_directory, manifest_hash, created_at FROM godot_job;
  CREATE INDEX local_job_state ON local_job(status, lease_until);
  DROP TABLE godot_job;
  PRAGMA user_version = 9;
`;

export const localResultSchema = `
  ALTER TABLE local_job ADD COLUMN result TEXT CHECK (result IS NULL OR json_valid(result));
  ALTER TABLE mission_task ADD COLUMN input TEXT CHECK (input IS NULL OR json_valid(input));
  PRAGMA user_version = 10;
`;

export function localJobTable(providerConstraint, { standalone = false } = {}) {
  return `CREATE TABLE local_job (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK(${providerConstraint}),
    task_id TEXT NOT NULL${standalone ? '' : ' REFERENCES mission_task(id)'},
    workspace TEXT NOT NULL,
    action TEXT NOT NULL,
    input TEXT NOT NULL CHECK(json_valid(input)),
    status TEXT NOT NULL CHECK(status IN ('queued', 'running', 'completed', 'failed', 'interrupted')),
    token TEXT,
    lease_until INTEGER NOT NULL DEFAULT 0,
    answer TEXT,
    output_directory TEXT,
    manifest_hash TEXT,
    created_at INTEGER NOT NULL,
    result TEXT CHECK(result IS NULL OR json_valid(result))
  ) STRICT;`;
}

const rebuildLocalJob = providerConstraint => `
  DROP INDEX local_job_state;
  ALTER TABLE local_job RENAME TO local_job_legacy;
  ${localJobTable(providerConstraint)}
  INSERT INTO local_job (id, provider, task_id, workspace, action, input, status, token,
    lease_until, answer, output_directory, manifest_hash, created_at, result)
    SELECT id, provider, task_id, workspace, action, input, status, token,
      lease_until, answer, output_directory, manifest_hash, created_at, result FROM local_job_legacy;
  CREATE INDEX local_job_state ON local_job(status, lease_until);
`;

const revisionEditorTestTable = `
  CREATE TABLE revision_editor_test (
    revision_id TEXT PRIMARY KEY REFERENCES revision(id),
    job_id TEXT NOT NULL REFERENCES local_job(id),
    evidence TEXT NOT NULL CHECK(json_valid(evidence))
  ) STRICT;
`;

export const editorTestSchema = `
  ${rebuildLocalJob("provider IN ('godot', 'ollama', 'unity', 'unreal')")}
  DROP TABLE local_job_legacy;
  ${revisionEditorTestTable}
  PRAGMA user_version = 11;
`;

export const additionalLocalProviderSchema = `
  ALTER TABLE revision_editor_test RENAME TO revision_editor_test_legacy;
  ${rebuildLocalJob('length(provider) BETWEEN 1 AND 40')}
  ${revisionEditorTestTable}
  INSERT INTO revision_editor_test SELECT revision_id, job_id, evidence FROM revision_editor_test_legacy;
  DROP TABLE revision_editor_test_legacy;
  DROP TABLE local_job_legacy;
`;

const lease = 120_000;

export function createLocalJobStore(db, write, provider, { resumePending = false, retryExpired = false, onCompleted } = {}) {
  function read(id) {
    const job = db.prepare('SELECT * FROM local_job WHERE id = ? AND provider = ?').get(id, provider);
    return job ? { ...job, input: JSON.parse(job.input) } : null;
  }

  return {
    enqueue({ id, taskId, workspace, action, input = {} }, at) {
      const payload = JSON.stringify(input);
      return write(() => {
        db.prepare(`
          INSERT INTO local_job (id, provider, task_id, workspace, action, input, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'queued', ?) ON CONFLICT(id) DO NOTHING
        `).run(id, provider, taskId, workspace, action, payload, at);
        const job = read(id);
        if (!job || job.task_id !== taskId || job.action !== action || job.workspace !== workspace || JSON.stringify(job.input) !== payload) {
          throw new Error('The saved local delivery no longer matches the approved task.');
        }
        return job;
      });
    },
    status(id, at) {
      db.prepare(`
        UPDATE local_job SET status = CASE WHEN ? OR (? AND result IS NOT NULL) THEN 'queued' ELSE 'interrupted' END,
          token = NULL, answer = ?
        WHERE id = ? AND provider = ? AND status = 'running' AND lease_until <= ?
      `).run(Number(retryExpired), Number(resumePending),
        retryExpired ? 'Reconnecting to the original delivery.'
          : 'The local worker stopped before recording a result. Review the task before approving a replacement.', id, provider, at);
      return read(id);
    },
    claim(id, at) {
      return write(() => {
        const token = randomUUID();
        const result = db.prepare(`
          UPDATE local_job SET status = 'running', token = ?, lease_until = ? WHERE id = ? AND provider = ? AND status = 'queued'
          AND NOT EXISTS (SELECT 1 FROM local_job WHERE status = 'running' AND lease_until > ?)
        `).run(token, at + lease, id, provider, at);
        return result.changes ? read(id) : null;
      });
    },
    renew(id, token, at) {
      db.prepare(`UPDATE local_job SET lease_until = ? WHERE id = ? AND provider = ? AND token = ? AND status = 'running' AND lease_until > ?`)
        .run(at + lease, id, provider, token, at);
    },
    checkpoint(id, token, data, at) {
      const update = db.prepare(`UPDATE local_job SET result = ?
        WHERE id = ? AND provider = ? AND token = ? AND status = 'running' AND lease_until > ?`);
      return Boolean(update.run(JSON.stringify(data), id, provider, token, at).changes);
    },
    finish(id, token, { status, answer, outputDirectory = null, manifestHash = null, data = null }, at) {
      const update = db.prepare(`
        UPDATE local_job SET status = ?, answer = ?, output_directory = ?, manifest_hash = ?, result = ?, token = NULL, lease_until = 0
        WHERE id = ? AND provider = ? AND token = ? AND status = 'running' AND lease_until > ?
      `);
      const finish = (state, report, output, hash, result) =>
        update.run(state, report, output, hash, result && JSON.stringify(result), id, provider, token, at).changes;
      if (!onCompleted || status !== 'completed') {
        finish(status, answer, outputDirectory, manifestHash, data);
        return;
      }
      try {
        write(() => {
          if (finish(status, answer, outputDirectory, manifestHash, data)) onCompleted(read(id).input, data);
        });
      } catch (error) {
        finish('failed', String(error.message).slice(0, 4000), null, null, null);
      }
    }
  };
}
