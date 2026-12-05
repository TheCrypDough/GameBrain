import { StudioError } from './studio-fields.mjs';
import { managedJobOutput } from './studio-files.mjs';
import { editorTestReference } from './editor-tests.mjs';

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
    },
    buildSource(projectId, missionId, taskId) {
      const row = db.prepare(`${passingTest} AND m.id = ? AND t.id = ?`).get(projectId, missionId, taskId);
      if (!row) throw new StudioError('Select a completed passing editor check from this project.', 404);
      const test = details(row);
      const { workspace, input } = db.prepare('SELECT workspace, input FROM local_job WHERE id = ?').get(test.id);
      const { editorCheck: recipe, editorCandidate: candidate } = JSON.parse(input);
      const report = test.evidence;
      const { stagedChange } = report;
      if (!recipe || report.outcome !== 'passed' || !report.candidateSha256 || !report.testsSha256 ||
          recipe.engine !== report.engine || Boolean(candidate) !== Boolean(stagedChange) ||
          (candidate && (candidate.baselineSource !== report.sourceSha256 || candidate.taskId !== stagedChange.taskId ||
            candidate.missionId !== stagedChange.missionId || candidate.change?.resultHash !== stagedChange.file.sha256))) {
        throw new StudioError('Run a staged editor check before packaging the tested source.', 409);
      }
      return { workspace, recipe, candidate: candidate ?? null, reference: editorTestReference(test),
        reportDirectory: test.output_directory, report };
    }
  };
}
