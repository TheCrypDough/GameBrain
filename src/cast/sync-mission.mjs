import { isDeepStrictEqual } from 'node:util';
import { choice, required, StudioError } from '../studio-fields.mjs';
import { canConsultSpecialists, specialistConsultant } from '../specialist-roster.mjs';
import { concerns, reviewMarks, syncAdvice, syncCrew } from './sync.mjs';

const changed = () => new StudioError('Reopen the saved performance and check its model, voice and team access.', 409);

function packet({ source, target, concern, version }, choices = []) {
  return { kind:'lip-sync', fps:24, frames:96, target, version, concern:concerns[concern],
    marks:source.marks, shapes:source.shapes, choices };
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
        !isDeepStrictEqual(snapshot(projectId, review.source.cardId, review.source.take), review.source)) throw changed();
    return current;
  }
  function draft(projectId, cardId, fields, validate) {
    return write(() => {
      const { requestId, scopeId, target } = fields;
      if (!batchIdPattern.test(requestId ?? '')) throw changed();
      const crew = syncCrew(target);
      const version = required(fields.version, 'Target version and platform', 96);
      const concern = choice(fields.concern, concerns, 'question');
      const source = snapshot(projectId, cardId, fields.take ?? '');
      const review = { requestId, scopeId, target, version, concern, source };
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
  function prepare(claim, input) {
    const review = input.syncReview;
    check(claim.project_id, review);
    const crew = syncCrew(review.target);
    const rows = tasks(claim.mission_id);
    if (rows.length !== crew.length) throw changed();
    const choices = [];
    for (const [i, row] of rows.entries()) {
      const task = JSON.parse(row.input);
      const [role] = crew[i];
      if (row.position !== i+1 || row.specialist !== role.name || row.agent_id !== specialistConsultant.id ||
          task.specialistWork?.roleId !== role.id || !isDeepStrictEqual(task.syncReview, review)) throw changed();
      if (row.position >= claim.position) continue;
      const pick = repairResult(claim.mission_id, row.id, 'ollama')?.syncPick;
      const checked = syncAdvice(role.id, packet(review, choices)).read(JSON.stringify({ pick }));
      if (checked.answer !== row.answer) throw changed();
      choices.push(pick);
    }
    if (choices.length !== claim.position-1) throw changed();
    input.specialistWork.comparison = packet(review, choices);
  }
  function summary(id, review) {
    const first = tasks(id)[0];
    const key = repairResult(id, first.id, 'ollama')?.syncPick;
    const { source, target, version } = review;
    return { cardId:source.cardId, take:source.take, target, version, mark:source.marks.find(m => m.key === key) };
  }
  return { check, draft, prepare, summary };
}
