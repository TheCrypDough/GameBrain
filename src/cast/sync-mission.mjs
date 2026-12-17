import { createHash } from 'node:crypto';
import { researchCrew } from '../engine-research.mjs';
import { frameFinding } from './import-study.mjs';
import { isDeepStrictEqual } from 'node:util';
import { choice, required, StudioError } from '../studio-fields.mjs';
import { canConsultSpecialists, specialistConsultant } from '../specialist-roster.mjs';
import { concerns, godotHostTarget, reviewMarks, syncAdvice, syncCrew } from './sync.mjs';
import { godotSpecialist } from '../godot-runner.mjs';
import { performanceRuntime } from './rehearsal.mjs';
import { compareImports, importSummary, verifyImport } from './import-result.mjs';

const changed = () => new StudioError('Reopen the saved performance and check its model, voice and team access.', 409);

function steps({ target, runtime, repeat }) {
  const crew = syncCrew(target, Boolean(runtime));
  if (runtime) crew.splice(3, 0, [godotSpecialist,
    'Test a temporary silent copy of the pinned actor on this host. Compare all 96 frames at 24 and 30 fps.']);
  return repeat ? crew.slice(3) : crew;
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
    if (review.repeat) verifyRepeat(projectId, review);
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
      return start(projectId, review, validate);
    });
  }
  function start(projectId, review, validate) {
    const { requestId, concern } = review;
    const crew = steps(review);
    const current = check(projectId, review);
    const prior = db.prepare(`SELECT m.id, t.input -> '$.syncReview' AS original FROM mission m
      JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> '$.syncReview.requestId' = ?`).get(projectId, requestId);
    if (prior) {
      if (!isDeepStrictEqual(JSON.parse(prior.original), review)) throw changed();
      return prior.id;
    }
    const id = create(projectId, review.repeat
      ? { title:'Repeat the Godot import', goal:'Does a fresh copy reproduce the same mouth shapes at both rates?' }
      : { title:'Check lip sync · ' + crew[2][0].name, goal:concerns[concern] });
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
  }
  function readMeasurement(projectId, missionId, row, source, mark) {
    const saved = repairResult(missionId, row.id, 'godot')?.measured;
    if (!saved || !mark) throw changed();
    const design = designs.get(projectId, source.cardId, source.take);
    if (design.fingerprint !== source.fingerprint || design.modelHash !== source.model) throw changed();
    const { levels } = design.settings;
    const result = verifyImport(saved, { opening:levels.opening ?? levels, width:levels.width ?? [], marks:[mark], start:0 });
    if (!isDeepStrictEqual(result, saved.summary) || importSummary(result) !== row.answer) throw changed();
    return { summary:result, capture:saved };
  }
  function prepare(claim, input) {
    const review = input.syncReview;
    check(claim.project_id, review);
    const crew = steps(review);
    const rows = tasks(claim.mission_id);
    if (rows.length !== crew.length || rows[claim.position-1]?.id !== claim.id) throw changed();
    let measurement;
    const choices = [...(review.repeat?.choices ?? [])];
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
        const checked = readMeasurement(claim.project_id, claim.mission_id, row, review.source, mark);
        measurement = checked.summary;
        if (review.repeat) measurement.repeat = compare(claim.project_id, review, checked.capture);
        continue;
      }
      if (row.action !== 'plan' || row.agent_id !== specialistConsultant.id || task.specialistWork?.roleId !== role.id) throw changed();
      if (row.position >= claim.position) continue;
      const pick = repairResult(claim.mission_id, row.id, 'ollama')?.syncPick;
      const checked = syncAdvice(role.id, packet(review, choices, measurement)).read(JSON.stringify({ pick }));
      if (checked.answer !== row.answer) throw changed();
      choices.push(pick);
    }
    if (choices.length - (review.repeat ? 3 : 0) + Number(Boolean(measurement)) !== claim.position-1) throw changed();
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
  function summary(projectId, id, review, includeCapture = false) {
    const rows = tasks(id);
    const test = rows[review.repeat ? 0 : 3];
    const key = review.repeat ? review.repeat.choices[0] : repairResult(id, rows[0].id, 'ollama')?.syncPick;
    const { source, target, version } = review;
    const mark = source.marks.find(m => m.key === key);
    let measurement, comparison, capture;
    let unavailable = false;
    if (review.runtime && test?.run_state === 'completed') {
      try {
        const checked = readMeasurement(projectId, id, test, source, mark);
        if (review.repeat) comparison = compare(projectId, review, checked.capture);
        measurement = checked.summary;
        if (includeCapture) capture = checked.capture;
      } catch {
        measurement = undefined;
        unavailable = true;
      }
    }
    return { cardId:source.cardId, take:source.take, target, version, mark,
      ...(review.runtime && { id, testing:true, measurement, unavailable, ...(capture && { capture }),
        ...(review.repeat && { comparison, studyId:review.repeat.studyId }),
        question:rows.at(-1)?.run_state === 'completed' ? rows.at(-1).answer : undefined }) };
  }
  function firstInput(projectId, id) {
    if (typeof id !== 'string' || !batchIdPattern.test(id)) throw changed();
    const row = db.prepare(`SELECT t.input FROM mission m JOIN mission_task t ON m.id = t.mission_id
      WHERE m.id = ? AND m.project_id = ? AND t.position = 1`).get(id, projectId);
    return row?.input && JSON.parse(row.input);
  }
  // Reopen a measured frame only on the original saved design. The review can
  // remain useful after the owner changes their current execution scope.
  function measured(projectId, id) {
    const review = firstInput(projectId, id)?.syncReview;
    if (review?.runtime !== performanceRuntime || review.target !== 'godot-specialist' ||
        !isDeepStrictEqual(review.source, snapshot(projectId, review.source.cardId, review.source.take))) throw changed();
    const result = summary(projectId, id, review, true);
    if (!result.measurement || !result.mark) throw changed();
    return result;
  }
  function resultFor(projectId, cardId, take, id) {
    const { capture, ...result } = measured(projectId, id);
    if (result.cardId !== cardId || result.take !== take) throw changed();
    // The source track has already matched all 96 samples. Return just the
    // second track of this same verified report for a local A/B preview.
    const frames = capture.report[1];
    const opening = frames.map(sample => sample[2]);
    return { ...result, alternative:result.measurement.shapes ? { opening, width:frames.map(sample => sample[3]) } : opening };
  }
  function research(projectId, id, roleId) {
    const result = measured(projectId, id);
    if (result.studyId || roleId !== result.target) throw changed();
    if (!result.question) throw new StudioError('Finish the timing review first.', 409);
    const { measurement, version:target } = result;
    const frame = measurement.peak?.frame ?? measurement.selected.frame;
    const problem = measurement.changed
      ? 'At frame ' + frame + ', what could explain the difference between the 24 and 30 fps imports? How can I preserve the original motion without editing the model?'
      : 'The silent import matched at both rates. How should I check the timing against the recording without changing the model?';
    return { id, version:measurement.version, target, problem, measurement, evidence:importSummary(measurement) };
  }
  // Bind a clean repeat to one completed research discussion and the full
  // original silent capture. Compare every frame, including unmarked poses.
  function repeatSource(projectId, studyId) {
    const research = firstInput(projectId, studyId)?.engineResearch;
    const study = research?.study;
    if (!research?.performanceReview || study?.roleId !== 'godot-specialist' || research.review) throw changed();
    const sourceId = research.performanceReview;
    const initial = firstInput(projectId, sourceId)?.syncReview;
    if (!initial?.runtime || initial.repeat) throw changed();
    const results = measured(projectId, sourceId);
    const discussion = tasks(studyId);
    const expected = researchCrew(study);
    if (!results.question || study.measurement !== importSummary(results.measurement) ||
        discussion.length !== expected.length || discussion.some((row, i) => {
          const { engineResearch, specialistWork } = JSON.parse(row.input);
          const { role, stage } = expected[i];
          return row.run_state !== 'completed' || !row.answer || row.action !== 'plan' ||
            row.agent_id !== specialistConsultant.id || row.specialist !== role.name || specialistWork?.roleId !== role.id ||
            specialistWork?.engineStudy?.stage !== stage || specialistWork.engineStudy.measurement !== study.measurement ||
            engineResearch?.performanceReview !== sourceId || engineResearch.requestId !== research.requestId;
        })) throw changed();
    const rows = tasks(sourceId);
    if (rows.length !== 6 || rows.some(row => row.run_state !== 'completed')) throw changed();
    const choices = [];
    const crew = syncCrew(initial.target, true);
    for (const [i, row] of rows.slice(0,3).entries()) {
      const pick = repairResult(sourceId, row.id, 'ollama')?.syncPick;
      const checked = syncAdvice(crew[i][0].id, packet(initial, choices)).read(JSON.stringify({ pick }));
      if (checked.answer !== row.answer) throw changed();
      choices.push(pick);
    }
    const original = results.capture;
    const key = createHash('sha256').update(JSON.stringify([studyId, research, initial, choices, original,
      ...discussion.map(({ id, answer }) => [id, answer])])).digest('hex');
    return { initial, original, repeat:{ studyId, sourceId, key, choices } };
  }
  function offer(projectId, studyId) {
    const history = db.prepare(`SELECT m.id, m.state,
      NOT EXISTS (SELECT 1 FROM mission_task mt LEFT JOIN mission_run r ON r.task_id = mt.id
      WHERE mt.mission_id = m.id AND r.state IS NOT 'completed') AS finished
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> '$.syncReview.repeat.studyId' = ? ORDER BY m.rowid DESC LIMIT 8`)
      .all(projectId, studyId);
    try {
      const { repeat, original } = repeatSource(projectId, studyId);
      return { key:repeat.key, focus:frameFinding(original.summary), history };
    } catch { return { history }; }
  }
  function repeat(projectId, studyId, { scopeId, requestId, key }, validate) {
    return write(() => {
      const record = repeatSource(projectId, studyId);
      if (!batchIdPattern.test(requestId ?? '') || record.repeat.key !== key) throw changed();
      const review = { ...record.initial, requestId, scopeId, repeat:record.repeat };
      return start(projectId, review, validate);
    });
  }
  function compare(projectId, review, current) {
    const { original } = verifyRepeat(projectId, review);
    return compareImports(original, current);
  }
  function verifyRepeat(projectId, { repeat, requestId, scopeId, ...rest }) {
    const record = repeatSource(projectId, repeat.studyId);
    const rebuilt = { ...record.initial, requestId, scopeId };
    if (!isDeepStrictEqual(repeat, record.repeat) || !isDeepStrictEqual(rebuilt, { ...rest, requestId, scopeId })) throw changed();
    return record;
  }
  return { check, draft, prepare, summary, verifyJob, resultFor, research, offer, repeat };
}
