import { StudioError } from './studio-fields.mjs';
import { managedJobOutput } from './studio-files.mjs';

const passingTest = `
  SELECT j.id, j.output_directory, json_extract(j.result, '$.engineTest') AS evidence,
    m.id AS mission_id, m.title, j.created_at
  FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
  JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
  WHERE m.project_id = ? AND j.provider IN ('unity', 'unreal') AND j.action = 'test' AND j.status = 'completed'
    AND j.output_directory IS NOT NULL AND json_extract(j.result, '$.engineTest') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM mission_task step LEFT JOIN mission_run run ON run.task_id = step.id
      WHERE step.mission_id = m.id AND (run.state IS NULL OR run.state <> 'completed')
    )
`;

export function createEditorTestStore(db, stateDirectory) {
  const details = ({ evidence, ...row }) => ({
    ...managedJobOutput(row, stateDirectory, 'editor-tests'), evidence: JSON.parse(evidence)
  });
  return {
    list(projectId) {
      return db.prepare(`${passingTest} ORDER BY j.created_at DESC, j.rowid DESC`).all(projectId).map(details);
    },
    get(projectId, id) {
      const result = db.prepare(`${passingTest} AND j.id = ?`).get(projectId, id);
      if (!result) throw new StudioError('Select a completed editor test from this project.', 404);
      return details(result);
    }
  };
}
