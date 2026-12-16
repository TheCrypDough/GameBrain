import { isDeepStrictEqual } from 'node:util';
import { StudioError, required } from '../studio-fields.mjs';
import { specialistConsultant, canConsultSpecialists } from '../specialist-roster.mjs';
import { castCrew, castPacket, castStep, castText, proposal } from './crew.mjs';

const outdated = () => new StudioError('Reopen the casting room and check the character and the project permissions.', 409);

export function createCasting({ db, write, scope, create, insertTask, startReady, batchIdPattern, repairResult,
  mission, tasks, experimentWork, npcCards }) {
  function source(projectId, id) {
    const current = npcCards.list(projectId).find(row => row.id === id);
    if (!current) throw new StudioError('Choose a character in this project.', 404);
    const { name, version, greeting } = current;
    return { id, name, version, greeting };
  }
  function current(projectId, request) {
    const allowed = scope(projectId);
    if (!canConsultSpecialists(allowed) || allowed.id !== request.scopeId) throw outdated();
    if (request.cardId) {
      const card = source(projectId, request.cardId);
      if (request.cardVersion !== card.version || request.greeting !== card.greeting || request.name !== card.name) throw outdated();
    }
    return allowed;
  }
  function consult(projectId, fields, validate) {
    return write(() => {
      const { requestId, scopeId, cardId } = fields;
      if (!batchIdPattern.test(requestId ?? '')) throw outdated();
      const brief = required(fields.brief, 'Character idea', 620);
      const request = { requestId, scopeId, brief };
      if (cardId) {
        const card = source(projectId, cardId);
        if (String(card.version) !== fields.cardVersion) throw outdated();
        Object.assign(request, { cardId, cardVersion: card.version, name: card.name, greeting: card.greeting });
        if (fields.referenceId) {
          const saved = db.prepare(`SELECT 1 FROM character_design WHERE project_id = ? AND character_id = ?
            AND card_version = ? AND id = ?`).get(projectId, cardId, card.version, fields.referenceId);
          if (!saved) throw outdated();
          request.referenceId = fields.referenceId;
        }
      } else {
        if (fields.referenceId) throw outdated();
        if (fields.name?.trim()) request.name = castText(fields.name, 54);
        if (fields.greeting?.trim()) request.greeting = castText(fields.greeting, 160);
      }
      const allowed = current(projectId, request);
      const prior = db.prepare(`SELECT m.id, t.input -> '$.casting' AS source FROM mission m
        JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        WHERE m.project_id = ? AND t.input ->> '$.casting.requestId' = ?`).get(projectId, requestId);
      if (prior) {
        if (!isDeepStrictEqual(JSON.parse(prior.source), request)) throw outdated();
        return prior.id;
      }
      const id = create(projectId, { title: 'Cast ' + (request.name ?? 'a character'),
        goal: 'Write two responses and direct a performance. Keep the greeting, costume and movement open to creator review.' });
      for (const [i, seat] of castCrew.entries()) {
        const input = experimentWork(projectId, seat.member, allowed);
        input.casting = request;
        delete input.specialistWork.project.title;
        input.specialistWork.comparison = castPacket(request);
        const task = { specialist: seat.role, agentId: specialistConsultant.id, action: 'plan', instructions: seat.job };
        validate(task, input);
        insertTask(id, i + 1, task, input);
      }
      if (allowed.mode === 'yolo') startReady(id, allowed);
      return id;
    });
  }

  function read(projectId, id, before = castCrew.length + 1) {
    const { state } = mission(projectId, id);
    const rows = tasks(id);
    const request = JSON.parse(rows[0]?.input ?? 'null')?.casting;
    if (rows.length !== castCrew.length || !request) throw outdated();
    const handoffs = {};
    for (const [i, row] of rows.entries()) {
      const input = JSON.parse(row.input);
      const seat = castCrew[i];
      if (row.position !== i + 1 || row.specialist !== seat.role || row.agent_id !== specialistConsultant.id ||
          input.specialistWork?.roleId !== seat.member.id || !isDeepStrictEqual(input.casting, request)) throw outdated();
      if (row.position < before && row.run_state === 'completed') {
        if (Object.keys(handoffs).length !== i) throw outdated();
        handoffs[seat.id] = castStep(seat, repairResult(id, row.id, 'ollama')?.castStep, request);
      }
    }
    const ready = Object.keys(handoffs).length === castCrew.length;
    return { id, state, request, handoffs, suggestion: ready ? proposal(handoffs) : null };
  }
  function prepare(claim, input) {
    const { project_id: projectId, position, mission_id: id } = claim;
    current(projectId, input.casting);
    const cast = read(projectId, id, position);
    if (!isDeepStrictEqual(input.casting, cast.request) || Object.keys(cast.handoffs).length !== position - 1) throw outdated();
    input.specialistWork.comparison = castPacket(cast.request, cast.handoffs);
  }
  function recent(projectId) {
    return db.prepare(`SELECT m.id, m.title, m.state, t.input ->> '$.casting.brief' AS brief
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input -> '$.casting' IS NOT NULL ORDER BY m.rowid DESC LIMIT 12`).all(projectId);
  }
  return { source, current, consult, read, prepare, recent };
}
