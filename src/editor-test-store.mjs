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
      LEFT JOIN local_job receipt ON receipt.id = run.delivery_id AND receipt.task_id = step.id
      WHERE step.mission_id = m.id AND (json_extract(t.input, '$.editorRetestBatch') IS NULL OR
        coalesce(json_extract(step.input, '$.editorBatchBuild'), json_extract(step.input, '$.editorBatchStartup')) IS NULL)
        AND (run.state IS NULL OR run.state <> 'completed' OR
        (coalesce(json_extract(t.input, '$.editorRetestBatch'), json_extract(t.input, '$.researchTrial')) IS NOT NULL AND
          (json_extract(receipt.result, '$.editorCheck.outcome') IS NOT 'passed' OR
            json_extract(receipt.result, '$.editorCheck.candidateSha256') IS NOT json_extract(t.input, '$.editorCheck.sourceSha256'))))
    )
`;

const failedCheck = `
  SELECT j.id, j.output_directory, j.workspace, json_extract(j.result, '$.editorCheck') AS evidence,
    m.id AS mission_id, t.id AS task_id, t.input, j.created_at
  FROM local_job j JOIN mission_task t ON t.id = j.task_id JOIN mission m ON m.id = t.mission_id
  JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id AND r.state = 'completed'
  WHERE m.project_id = ? AND j.provider IN ('unity', 'unreal') AND j.action = 'test' AND j.status = 'completed'
    AND j.output_directory IS NOT NULL AND json_extract(j.result, '$.editorCheck.outcome') = 'failed'
    AND json_extract(t.input, '$.editorCheck.engine') = j.provider
    AND json_extract(t.input, '$.researchTrial') IS NULL
    AND json_extract(t.input, '$.editorRepairBuild') IS NULL AND json_extract(t.input, '$.editorRetest') IS NULL
`;

export function createEditorTestStore(db, stateDirectory) {
  const details = ({ evidence, ...row }) => ({
    ...managedJobOutput(row, stateDirectory, 'editor-tests'), evidence: JSON.parse(evidence)
  });
  return {
    failures(projectId) {
      return db.prepare(`${failedCheck} ORDER BY j.created_at DESC, j.rowid DESC LIMIT 30`).all(projectId).map(details);
    },
    failure(projectId, id) {
      const row = db.prepare(`${failedCheck} AND j.id = ?`).get(projectId, id);
      if (!row) throw new StudioError('Choose an original failed editor check from this project.', 404);
      const { input, ...test } = details(row);
      return { ...test, recipe: JSON.parse(input).editorCheck };
    },
    retests(projectId, id) {
      return db.prepare(`
        SELECT m.id AS mission_id, t.id AS task_id, m.state, r.state AS run_state,
          json_extract(j.result, '$.editorCheck.outcome') AS outcome,
          json_extract(t.input, '$.editorCheck.sourceSha256') AS source_sha256, m.created_at
        FROM mission m JOIN mission_task t ON t.mission_id = m.id
        LEFT JOIN mission_run r ON r.task_id = t.id
        LEFT JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id
        WHERE m.project_id = ? AND json_extract(t.input, '$.editorRetest.reportId') = ?
        ORDER BY m.rowid DESC LIMIT 30`).all(projectId, id);
    },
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
      const { editorCheck: recipe, editorCandidate: candidate, editorRetestBatch, researchTrial } = JSON.parse(input);
      const report = test.evidence;
      const { stagedChange } = report;
      if (!recipe || report.outcome !== 'passed' || !report.candidateSha256 || !report.testsSha256 ||
          recipe.engine !== report.engine || Boolean(candidate) !== Boolean(stagedChange) ||
          (candidate && (candidate.baselineSource !== report.sourceSha256 || candidate.taskId !== stagedChange.taskId ||
            candidate.missionId !== stagedChange.missionId || candidate.change?.resultHash !== stagedChange.file.sha256))) {
        throw new StudioError('Run a staged editor check before packaging the tested source.', 409);
      }
      const batch = (editorRetestBatch || researchTrial) && db.prepare(`${passingTest} AND m.id = ? ORDER BY t.position`).all(projectId, missionId)
        .filter(entry => entry.id !== test.id).map(row => {
          const member = details(row);
          return { reference: editorTestReference(member), report: member.evidence, reportDirectory: member.output_directory };
        });
      return { workspace, recipe, candidate: candidate ?? null, reference: editorTestReference(test), ...(batch && { batch }),
        reportDirectory: test.output_directory, report };
    }
  };
}
