import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { controlAnswer, controlDigest, controlSummary } from './control-measure.mjs';
import { researchCrew } from './engine-research.mjs';
import { godotSpecialist } from './godot-runner.mjs';
import { canConsultSpecialists, findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { studyAdvice } from './study-advice.mjs';
import { StudioError } from './studio-fields.mjs';

const changed = () => new StudioError('Reopen the Godot study and check the original replies, sample and current permissions.', 409);
const allowed = current => canConsultSpecialists(current) &&
  current.agents.includes(godotSpecialist.id) && current.actions.includes('test');

const crew = [
  [godotSpecialist, 'Run the Studio sample in a temporary Godot project. Compare regular and rapid simulated presses on keyboard and gamepad.'],
  [findSpecialist('controls-designer'), 'Read the four traces. Decide what a player should try next with the real controls.'],
  [findSpecialist('godot-specialist'), 'Use the measurements and Controls Designer’s check to propose a reversible change for a copy of the game.'],
  [findSpecialist('independent-evidence-reviewer'), 'Challenge the proposed test. Name the most important gap before using this in the actual game.']
];

function question({ engine, version, target, problem, initialProposal }) {
  return { stage: 'control-result', roleId: 'godot-specialist', engine, version, target, problem, initialProposal, sources: {} };
}

export function createControlChecks({ db, write, scope, create, insertTask, startReady, batchIdPattern, repairResult,
  mission, tasks, experimentWork }) {
  function completed(row, provider) {
    if (row?.run_state !== 'completed' || !row.answer || !db.prepare(`SELECT 1 FROM local_job
      WHERE task_id=? AND id=? AND provider=? AND status='completed' AND answer=?`)
      .get(row.id, row.delivery_id, provider, row.answer)) throw changed();
  }

  function source(projectId, sourceId) {
    mission(projectId, sourceId);
    const rows = tasks(sourceId);
    const request = rows[0]?.input && JSON.parse(rows[0].input).engineResearch;
    const study = request?.study;
    if (study?.roleId !== 'godot-specialist' || study.handoff?.roleId !== 'controls-designer' || request.review) throw changed();
    const wanted = researchCrew(study);
    if (rows.length !== wanted.length) throw changed();
    const { study: original, ...reference } = request;
    const evidence = rows.map((row, i) => {
      const { role, stage, sources } = wanted[i];
      const input = JSON.parse(row.input);
      completed(row, 'ollama');
      if (row.position !== i+1 || row.specialist !== role.name || row.agent_id !== specialistConsultant.id ||
          row.action !== 'plan' || input.specialistWork?.roleId !== role.id ||
          !isDeepStrictEqual(input.engineResearch, i ? reference : request) ||
          !isDeepStrictEqual(input.specialistWork.engineStudy, { ...original, stage, sources: sources ?? study.sources })) throw changed();
      return [row.id, row.delivery_id, row.answer];
    });
    const key = createHash('sha256').update(JSON.stringify([controlDigest, sourceId, request, evidence])).digest('hex');
    // The original experiment can end in an excerpt. Forward only its
    // proposal and prediction, never the appended manual or other notes.
    const steps = rows.at(-2).answer.split('\n');
    const initialProposal = steps[1]?.startsWith('Try · ') && steps[2]?.startsWith('Watch for · ')
      ? steps.slice(1,3).join('\n') : '';
    return { key, study: { ...study, initialProposal } };
  }

  function offer(projectId, sourceId) {
    const { key, study } = source(projectId, sourceId);
    const latest = db.prepare(`SELECT m.id FROM mission m JOIN mission_task t ON t.mission_id=m.id AND t.position=1
      WHERE m.project_id=? AND t.input ->> '$.controlTrial.sourceId'=? ORDER BY m.rowid DESC LIMIT 1`).get(projectId, sourceId);
    return { key, latest: latest?.id, initialProposal: study.initialProposal, allowed: allowed(scope(projectId)) };
  }

  function check(projectId, trial) {
    const current = scope(projectId);
    if (!allowed(current) || current.id !== trial.scopeId || trial.digest !== controlDigest ||
        !batchIdPattern.test(trial.requestId ?? '')) throw changed();
    const { key, study } = source(projectId, trial.sourceId);
    if (trial.key !== key) throw changed();
    return { current, study };
  }

  function draft(projectId, sourceId, { requestId, scopeId, key }, validate) {
    return write(() => {
      const controlTrial = { requestId, scopeId, key, sourceId, digest: controlDigest };
      const { current, study } = check(projectId, controlTrial);
      const prior = db.prepare(`SELECT m.id, t.input -> '$.controlTrial' AS original FROM mission m
        JOIN mission_task t ON t.mission_id=m.id AND t.position=1
        WHERE m.project_id=? AND t.input ->> '$.controlTrial.requestId'=?`).get(projectId, requestId);
      if (prior) {
        if (!isDeepStrictEqual(JSON.parse(prior.original), controlTrial)) throw changed();
        return prior.id;
      }
      const id = create(projectId, { title: 'Godot · Give control back after the cut',
        goal: 'Does Skip also turn the character? Compare three input methods in an isolated Studio sample.' });
      for (const [i, [role, instructions]] of crew.entries()) {
        const agentId = i ? specialistConsultant.id : godotSpecialist.id;
        const task = { specialist: role.name, agentId, action: i ? 'plan' : 'test', instructions };
        const input = i ? experimentWork(projectId, role, current) : { workspace: current.workspace };
        if (i) {
          delete input.specialistWork.project.title;
          input.specialistWork.engineStudy = question(study);
        }
        input.controlTrial = controlTrial;
        validate(task, input);
        insertTask(id, i+1, task, input);
      }
      if (current.mode === 'yolo') startReady(id, current);
      return id;
    });
  }

  function measurement(id, row) {
    completed(row, 'godot');
    const record = repairResult(id, row.id, 'godot')?.control;
    if (row.answer !== controlAnswer(record)) throw changed();
    return controlSummary(record);
  }

  function verify(projectId, id, trial) {
    const { current, study } = check(projectId, trial);
    mission(projectId, id);
    const rows = tasks(id);
    if (rows.length !== crew.length) throw changed();
    for (const [i, row] of rows.entries()) {
      const [role, instructions] = crew[i];
      const input = JSON.parse(row.input);
      if (row.position !== i+1 || row.specialist !== role.name || row.instructions !== instructions ||
          !isDeepStrictEqual(input.controlTrial, trial)) throw changed();
      if (i === 0) {
        if (row.agent_id !== godotSpecialist.id || row.action !== 'test' ||
            !isDeepStrictEqual(input, { workspace: current.workspace, controlTrial: trial })) throw changed();
      } else if (row.agent_id !== specialistConsultant.id || row.action !== 'plan' ||
          input.specialistWork?.roleId !== role.id || !isDeepStrictEqual(input.specialistWork.engineStudy, question(study))) throw changed();
    }
    return rows;
  }

  function prepare(claim, input) {
    const rows = verify(claim.project_id, claim.mission_id, input.controlTrial);
    const index = claim.position-1;
    if (rows[index]?.id !== claim.id) throw changed();
    if (index > 0) {
      const study = input.specialistWork.engineStudy;
      study.control = measurement(claim.mission_id, rows[0]);
      for (const row of rows.slice(1, index)) {
        completed(row, 'ollama');
        const decision = repairResult(claim.mission_id, row.id, 'ollama')?.controlDecision;
        const checked = studyAdvice(study, crew[row.position-1][0].id).read(JSON.stringify(decision));
        if (row.answer !== checked.answer) throw changed();
      }
    }
  }

  function verifyJob(job) {
    const claim = db.prepare(`SELECT t.*, m.project_id FROM mission_task t JOIN mission m ON m.id=t.mission_id
      WHERE t.id=? AND m.state='ready' AND m.scope_id=?`).get(job.task_id, job.input.controlTrial.scopeId);
    if (!claim || claim.position !== 1 || claim.agent_id !== godotSpecialist.id || claim.action !== 'test') throw changed();
    const input = JSON.parse(claim.input);
    prepare(claim, input);
    if (job.workspace !== input.workspace || !isDeepStrictEqual(input, job.input)) throw changed();
  }

  function summary(projectId, id, trial) {
    try {
      const { key, study } = source(projectId, trial.sourceId);
      if (trial.key !== key || trial.digest !== controlDigest) throw changed();
      const [first] = tasks(id);
      const result = first.run_state === 'completed' ? measurement(id, first) : undefined;
      return { sourceId: trial.sourceId, initialProposal: study.initialProposal, result };
    } catch {
      return { unavailable: true };
    }
  }
  return { draft, verify, prepare, verifyJob, offer, summary };
}
