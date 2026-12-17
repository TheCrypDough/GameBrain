import { isDeepStrictEqual } from 'node:util';
import { choice, required, StudioError } from '../studio-fields.mjs';
import { canConsultSpecialists, specialistConsultant } from '../specialist-roster.mjs';
import { concerns, godotHostTarget, reviewMarks, syncAdvice, syncCrew } from './sync.mjs';
import { godotSpecialist } from '../godot-runner.mjs';
import { performanceRuntime } from './rehearsal.mjs';
import { importSummary, verifyImport } from './import-result.mjs';

const changed = () => new StudioError('Reopen the saved performance and check its model, voice and team access.', 409);

function steps({ target, runtime }) {
  const crew = syncCrew(target, Boolean(runtime));
  if (runtime) crew.splice(3, 0, [godotSpecialist,
    'Test a temporary silent copy of the pinned actor on this host. Compare all 96 frames at 24 and 30 fps.']);
  return crew;
}

function packet({ source, target, concern, version, runtime }, choices = [], measurement) {
  return { kind:'lip-sync', fps:24, frames:96, target, version, concern:concerns[concern],
    marks:source.marks, shapes:source.shapes, choices, ...(runtime && { testing:true }), ...(measurement && { measurement }) };
}

export function createSyncReviews({ db, write, scope, create, insertTask, startReady, batchIdPattern, repairResult,
  designs, tasks, experimentWork }) {
  function snapshot(projectId, cardId, take) {
    const saved = designs.get(projectId, cardId, take);
    if (!saved.hasModel || !saved.voice_id || saved.card_version !== designs.card(projectId, cardId).version) throw changed();
    const { settings } = saved;
    const voice = designs.voice(projectId, saved.voice_id);
    const marks = reviewMarks(settings);
    if (voice.sha256 !== settings.voice.sha256 || !marks.length ||
        (settings.voice.articulation && settings.voice.articulation !== voice.articulation)) throw changed();
    return { cardId, take, fingerprint:saved.fingerprint, model:saved.modelHash, audio:voice.sha256,
      shapes:Boolean(settings.levels.width), marks };
  }
  function check(projectId, review) {
    const current = scope(projectId);
    if (!canConsultSpecialists(current) || current.id !== review.scopeId ||
        (review.runtime && (review.runtime !== performanceRuntime || review.target !== 'godot-specialist' ||
          !current.actions.includes('test') || !current.agents.includes(godotSpecialist.id))) ||
        !isDeepStrictEqual(snapshot(projectId, review.source.cardId, review.source.take), review.source)) throw changed();
    return current;
  }
  function draft(projectId, cardId, fields, validate) {
    return write(() => {
      const { requestId, scopeId } = fields;
      const run = fields.target === godotHostTarget;
      const target = run ? 'godot-specialist' : fields.target;
      if (!batchIdPattern.test(requestId ?? '')) throw changed();
      const version = required(fields.version, 'Target version and platform', 96);
      const concern = choice(fields.concern, concerns, 'question');
      const source = snapshot(projectId, cardId, fields.take ?? '');
      const review = { requestId, scopeId, target, version, concern, source, ...(run && { runtime:performanceRuntime }) };
      const crew = steps(review);
      const current = check(projectId, review);
      const prior = db.prepare(`SELECT m.id, t.input -> '$.syncReview' AS original FROM mission m
        JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        WHERE m.project_id = ? AND t.input ->> '$.syncReview.requestId' = ?`).get(projectId, requestId);
      if (prior) {
        if (!isDeepStrictEqual(JSON.parse(prior.original), review)) throw changed();
        return prior.id;
      }
      const id = create(projectId, { title:'Check lip sync · ' + crew[2][0].name, goal:concerns[concern] });
      for (const [i, [member, instructions]] of crew.entries()) {
        if (member === godotSpecialist) {
          const task = { specialist:member.name, agentId:member.id, action:'test', instructions };
          const input = { workspace:current.workspace, syncReview:review, performanceCheck:{} };
          validate(task, input);
          insertTask(id, i+1, task, input);
          continue;
        }
        const input = experimentWork(projectId, member, current);
        delete input.specialistWork.project.title;
        input.specialistWork.comparison = packet(review);
        input.syncReview = review;
        const task = { specialist:member.name, agentId:specialistConsultant.id, action:'plan', instructions };
        validate(task, input);
        insertTask(id, i+1, task, input);
      }
      if (current.mode === 'yolo') startReady(id, current);
      return id;
    });
  }
  function readMeasurement(projectId, missionId, row, source, mark) {
    const saved = repairResult(missionId, row.id, 'godot')?.measured;
    if (!saved || !mark) throw changed();
    const design = designs.get(projectId, source.cardId, source.take);
    if (design.fingerprint !== source.fingerprint || design.modelHash !== source.model) throw changed();
    const { levels } = design.settings;
    const result = verifyImport(saved, { opening:levels.opening ?? levels, width:levels.width ?? [], marks:[mark], start:0 });
    if (!isDeepStrictEqual(result, saved.summary) || importSummary(result) !== row.answer) throw changed();
    return result;
  }
  function prepare(claim, input) {
    const review = input.syncReview;
    check(claim.project_id, review);
    const crew = steps(review);
    const rows = tasks(claim.mission_id);
    if (rows.length !== crew.length || rows[claim.position-1]?.id !== claim.id) throw changed();
    let measurement;
    const choices = [];
    for (const [i, row] of rows.entries()) {
      const task = JSON.parse(row.input);
      const [role] = crew[i];
      if (row.position !== i+1 || row.specialist !== role.name || !isDeepStrictEqual(task.syncReview, review)) throw changed();
      if (role === godotSpecialist) {
        if (row.action !== 'test' || row.agent_id !== role.id || !isDeepStrictEqual(task.performanceCheck, {})) throw changed();
        if (row.position > claim.position) continue;
        const mark = review.source.marks.find(item => item.key === choices[0]);
        if (!mark) throw changed();
        if (row.position === claim.position) {
          input.performanceCheck = { frame:mark.frame };
          continue;
        }
        measurement = readMeasurement(claim.project_id, claim.mission_id, row, review.source, mark);
        continue;
      }
      if (row.action !== 'plan' || row.agent_id !== specialistConsultant.id || task.specialistWork?.roleId !== role.id) throw changed();
      if (row.position >= claim.position) continue;
      const pick = repairResult(claim.mission_id, row.id, 'ollama')?.syncPick;
      const checked = syncAdvice(role.id, packet(review, choices, measurement)).read(JSON.stringify({ pick }));
      if (checked.answer !== row.answer) throw changed();
      choices.push(pick);
    }
    if (choices.length + Number(Boolean(measurement)) !== claim.position-1) throw changed();
    if (input.specialistWork) input.specialistWork.comparison = packet(review, choices, measurement);
  }
  function verifyJob(job) {
    const claim = db.prepare(`SELECT t.*, m.project_id FROM mission_task t JOIN mission m ON m.id = t.mission_id
      WHERE t.id = ? AND m.state = 'ready' AND m.scope_id = ?`).get(job.task_id, job.input.syncReview.scopeId);
    if (!claim || claim.agent_id !== godotSpecialist.id || claim.action !== 'test') throw changed();
    const input = JSON.parse(claim.input);
    prepare(claim, input);
    if (job.workspace !== input.workspace || !isDeepStrictEqual(input, job.input)) throw changed();
    return claim.project_id;
  }
  function summary(projectId, id, review) {
    const rows = tasks(id);
    const [first,,,test] = rows;
    const key = repairResult(id, first.id, 'ollama')?.syncPick;
    const { source, target, version } = review;
    const mark = source.marks.find(m => m.key === key);
    let measurement;
    let unavailable = false;
    if (review.runtime && test?.run_state === 'completed') {
      try { measurement = readMeasurement(projectId, id, test, source, mark); }
      catch { unavailable = true; }
    }
    return { cardId:source.cardId, take:source.take, target, version, mark,
      ...(review.runtime && { id, testing:true, measurement, unavailable,
        question:rows.at(-1)?.run_state === 'completed' ? rows.at(-1).answer : undefined }) };
  }
  // Reopen a measured frame only on the original saved design. The review can
  // remain useful after the owner changes their current execution scope.
  function measured(projectId, id) {
    if (typeof id !== 'string' || !batchIdPattern.test(id)) throw changed();
    const row = db.prepare(`SELECT t.input FROM mission m JOIN mission_task t ON m.id = t.mission_id
      WHERE m.id = ? AND m.project_id = ? AND t.position = 1`).get(id, projectId);
    const review = row?.input && JSON.parse(row.input).syncReview;
    if (review?.runtime !== performanceRuntime || review.target !== 'godot-specialist' ||
        !isDeepStrictEqual(review.source, snapshot(projectId, review.source.cardId, review.source.take))) throw changed();
    const result = summary(projectId, id, review);
    if (!result.measurement || !result.mark) throw changed();
    return result;
  }
  function resultFor(projectId, cardId, take, id) {
    const result = measured(projectId, id);
    if (result.cardId !== cardId || result.take !== take) throw changed();
    return result;
  }
  function research(projectId, id, roleId) {
    const result = measured(projectId, id);
    if (roleId !== result.target) throw changed();
    if (!result.question) throw new StudioError('Finish the timing review first.', 409);
    const { measurement, version:target } = result;
    const frame = measurement.peak?.frame ?? measurement.selected.frame;
    const problem = measurement.changed
      ? 'At frame ' + frame + ', what could explain the difference between the 24 and 30 fps imports? How can I preserve the original motion without editing the model?'
      : 'The silent import matched at both rates. How should I check the timing against the recording without changing the model?';
    return { id, version:measurement.version, target, problem, measurement, evidence:importSummary(measurement) };
  }
  return { check, draft, prepare, summary, verifyJob, resultFor, research };
}
