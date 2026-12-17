import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { bellScene } from './cast/gust.mjs';
import { checkPracticeContent, debriefQuestion, inputCrew } from './control-feedback.mjs';
import { inputDirection, inputLeadReport } from './control-direction.mjs';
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
      const latest = result && db.prepare(`SELECT m.id FROM mission m JOIN mission_task t ON t.mission_id=m.id AND t.position=1
        WHERE m.project_id=? AND t.input ->> '$.canvasQuestion.inputReview'=? ORDER BY m.rowid DESC LIMIT 1`).get(projectId,id);
      return { sourceId: trial.sourceId, initialProposal: study.initialProposal, result, latestDebrief: latest?.id };
    } catch {
      return { unavailable: true };
    }
  }
  function review(projectId, id) {
    mission(projectId, id);
    const rows = tasks(id);
    const trial = rows[0]?.input && JSON.parse(rows[0].input).controlTrial;
    if (rows.length !== crew.length || !trial || trial.digest !== controlDigest) throw changed();
    const original = source(projectId, trial.sourceId);
    if (trial.key !== original.key) throw changed();
    const control = measurement(id, rows[0]);
    const study = { ...question(original.study), control };
    const evidence = rows.map((row,i) => {
      const task = JSON.parse(row.input);
      if (row.position !== i+1 || row.specialist !== crew[i][0].name ||
          !isDeepStrictEqual(task.controlTrial,trial)) throw changed();
      if (i === 0) {
        if (row.agent_id !== godotSpecialist.id || row.action !== 'test') throw changed();
      } else {
        completed(row,'ollama');
        if (row.agent_id !== specialistConsultant.id || row.action !== 'plan' ||
            task.specialistWork?.roleId !== crew[i][0].id) throw changed();
        const choice = repairResult(id,row.id,'ollama')?.controlDecision;
        if (studyAdvice(study,crew[i][0].id).read(JSON.stringify(choice)).answer !== row.answer) throw changed();
      }
      return [row.id,row.delivery_id,row.answer];
    });
    const key = createHash('sha256').update(JSON.stringify([id,trial,control,evidence,bellScene])).digest('hex');
    const { poll,wait,event } = control.counts;
    const score = `Godot sample · ${control.version} · ${control.platform} · Simulated inputs · State ${poll}/4, sampled release ${wait}/4, unhandled events ${event}/4.`;
    return { id, key, scene:bellScene, score, problem:study.problem, version:study.version, target:study.target };
  }

  function verifyPractice(projectId, practice, missionId) {
    const ticket = review(projectId, practice.report);
    const expected = checkPracticeContent(ticket, practice);
    if (!isDeepStrictEqual(practice,expected)) throw changed();
    if (missionId) {
      if (mission(projectId,missionId).goal !== debriefQuestion(expected)) throw changed();
      const team = ['project-lead',...inputCrew];
      const rows = tasks(missionId);
      if (rows.length !== team.length) throw changed();
      const head = JSON.parse(rows[0].input);
      if (!isDeepStrictEqual(head.specialistWork.crew,inputCrew) || head.canvasQuestion.inputReview !== ticket.id) throw changed();
      for (const [index,row] of rows.entries()) {
        const work = JSON.parse(row.input).specialistWork;
        if (row.action !== 'plan' || row.agent_id !== specialistConsultant.id || work.roleId !== team[index] ||
            work.canvasSource.body !== expected.brief || row.specialist !== findSpecialist(team[index]).name ||
            work.creatorHandoff.next !== (team[index+1] ?? null) ||
            !isDeepStrictEqual(work.creatorHandoff.watchPlay, head.canvasQuestion.watchPlay) ||
            !isDeepStrictEqual(work.creatorHandoff.practice, practice)) throw changed();
      }
    }
  }

  function rehearsal(projectId,missionId) {
    mission(projectId,missionId);
    try {
      const rows = tasks(missionId);
      const head = JSON.parse(rows[0].input);
      const practice = head.specialistWork.creatorHandoff.practice;
      verifyPractice(projectId,practice,missionId);
      const picks = [];
      for (const [index,row] of rows.entries()) {
        completed(row,'ollama');
        const result = repairResult(missionId,row.id,'ollama');
        if (!index) {
          if (inputLeadReport(result.delegation).answer !== row.answer) throw changed();
          continue;
        }
        const { specialistWork:work } = JSON.parse(row.input);
        const previous = rows[index-1];
        const task = { ...work, delegatedTask:{lead:rows[0].specialist, ...(index>1 && {
          previous:{author:previous.specialist,text:previous.answer} })} };
        const model = result.inputDecision;
        const checked = inputDirection(task).read(JSON.stringify(model));
        if (checked.answer !== row.answer || !isDeepStrictEqual(checked.data.inputDecision,model)) throw changed();
        picks.push(model.pick);
      }
      const [picture,prompt] = picks;
      return { picture, prompt, editor:rows[1].id, designer:rows[2].id,
        report:practice.report };
    } catch {
      throw new StudioError('Open the original input report and check the completed debrief before trying this proposal.',409);
    }
  }

  return { draft, verify, prepare, verifyJob, offer, summary, review, verifyPractice, rehearsal };
}
