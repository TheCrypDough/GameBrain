import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { draftEarshotCue, soundSpecialist } from './earshot-runner.mjs';
import { effectStudies, proposalText, soundDesignerId, soundProposal } from './effect-design.mjs';
import { completedCrew } from './crew-research.mjs';
import { canConsultSpecialists, findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { required, StudioError } from './studio-fields.mjs';

const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reopen = () => new StudioError('The direction or access changed. Open the sound brief again.', 409);

export function effectMissions({ db, write, scope, create, insertTask, experimentWork, startReady, content, batchIdPattern }) {
  // Select one creator-approved direction or a completed staffing suggestion.
  // A model's free-form reply never supplies a role, an audio request or a path.
  function source(projectId, {decision, crewSource}) {
    if (decision !== undefined && crewSource !== undefined) throw new StudioError('Choose one source for the sound brief.');
    if (decision !== undefined) {
      const row = db.prepare(`SELECT d.id, d.title, d.direction, d.rationale FROM project_decision d
        WHERE d.id = ? AND d.project_id = ? AND d.outcome = 'accepted'
          AND NOT EXISTS (SELECT 1 FROM project_decision newer WHERE newer.supersedes = d.id)`).get(decision, projectId);
      if (!row) throw new StudioError('Choose a current accepted decision in this project.', 404);
      const { id, ...text } = row;
      return { decision:id, text };
    }
    if (crewSource !== undefined) {
      const row = completedCrew(db, projectId, crewSource);
      if (!row || ![...row.crew.people, ...(row.crew.later ?? [])].includes(soundDesignerId)) {
        throw new StudioError('Choose a completed suggestion that includes the Sound Effects Designer.', 404);
      }
      return { crewSource, missionId:row.id, text:{ brief:row.goal, ...(row.label && {revision:row.label}) } };
    }
    return null;
  }

  function currentSource(projectId, ref) {
    if (!ref) return true;
    try { return isDeepStrictEqual(ref, source(projectId, ref)); }
    catch (error) { if (error instanceof StudioError) return false; throw error; }
  }

  function prior(projectId, kind, request) {
    const saved = db.prepare(`SELECT m.id, t.input FROM mission m JOIN mission_task t ON t.mission_id = m.id
      WHERE m.project_id = ? AND t.position = 1 AND t.input ->> ? = ?`)
      .get(projectId, '$.' + kind + '.requestId', request.requestId);
    if (saved && !isDeepStrictEqual(JSON.parse(saved.input)[kind], request)) {
      throw new StudioError('This request was already used for a different sound brief.', 409);
    }
    return saved?.id;
  }

  function save(projectId, current, title, goal, tasks, validateTask) {
    const id = create(projectId, {title, goal});
    tasks.forEach(({task, input}, i) => {
      validateTask(task, input);
      insertTask(id, i + 1, task, input);
    });
    if (current.mode === 'yolo') startReady(id, current);
    return id;
  }

  function packet(request) {
    return {question:request.brief, ...(request.source && {direction:request.source.text})};
  }

  function plan(projectId, fields, validateTask) {
    return write(() => {
      const { scopeId, requestId } = fields;
      const current = scope(projectId);
      if (!batchIdPattern.test(requestId ?? '') || !canConsultSpecialists(current) || current.id !== scopeId) throw reopen();
      const brief = required(fields.brief?.replace(/\r\n?/gu, '\n'), 'Sound brief', 500);
      const effectPlan = { scopeId, requestId, brief, source:source(projectId,fields) };
      const saved = prior(projectId,'effectPlan',effectPlan);
      if (saved) return saved;
      const role = findSpecialist(soundDesignerId);
      const input = experimentWork(projectId, role, current);
      input.effectPlan = effectPlan;
      input.specialistWork.effectBrief = packet(effectPlan);
      const task = {specialist:role.name, agentId:specialistConsultant.id, action:'plan',
        instructions:'Choose two contrasting sounds. Suggest which to try first and teach one listening test. No audio has been made.'};
      return save(projectId, current, 'Design a sound comparison', brief, [{task, input}], validateTask);
    });
  }

  function proposal(projectId, id) {
    const row = db.prepare(`SELECT t.input, r.answer, j.result -> '$.soundProposal' AS pick
      FROM mission m JOIN mission_task t ON t.mission_id=m.id
      JOIN mission_run r ON r.task_id=t.id JOIN local_job j ON j.id=r.delivery_id AND j.task_id=t.id
      WHERE m.project_id=? AND m.id=? AND t.position=1 AND t.action='plan' AND t.agent_id=?
        AND t.input ->> '$.specialistWork.roleId'=? AND t.input -> '$.effectPlan' IS NOT NULL
        AND j.provider='ollama' AND r.state='completed' AND j.status='completed' AND j.answer=r.answer`)
      .get(projectId, id, specialistConsultant.id, soundDesignerId);
    if (!row?.pick) throw new StudioError('Open a completed sound proposal in this project.', 404);
    const {effectPlan, specialistWork} = JSON.parse(row.input);
    const selected = JSON.parse(row.pick);
    // Preserve earlier listening tests if the palette changes. Only a recipe
    // that still matches the installed definitions may start new renders.
    let answer, matches = false;
    try { answer = proposalText(selected); } catch { throw reopen(); }
    if (answer !== row.answer || !isDeepStrictEqual(packet(effectPlan), specialistWork.effectBrief)) throw reopen();
    if (Object.hasOwn(effectStudies,selected.pair)) {
      const {pair,first,listen} = selected;
      try { matches = isDeepStrictEqual(soundProposal({pair,first,listen}).data.soundProposal,selected); }
      catch { /* a retired test can still be played */ }
    }
    return { id, brief:effectPlan.brief, source:effectPlan.source, current:matches && currentSource(projectId,effectPlan.source),
      answer, selected, study:selected.study, digest:fingerprint([id, effectPlan, selected, answer]) };
  }

  function renderTasks(current, pair, request) {
    if (!pair.current || !pair.study || pair.digest !== request.digest || request.scopeId !== current?.id ||
        !current?.agents.includes(soundSpecialist.id) || !current.actions.includes('render')) throw reopen();
    return pair.study.sounds.map((prompt,i) => {
      const title = (i ? 'B' : 'A') + ' · ' + prompt;
      const soundCue = draftEarshotCue({ title, prompt, seed:request.seed, seconds:request.seconds });
      return { task:{specialist:soundSpecialist.name, agentId:soundSpecialist.id, action:'render',
        instructions:'Make ' + title + '. Report the match, actual length and peak. Leave the choice to the creator.'},
        input:{workspace:current.workspace, effectPair:request, soundCue} };
    });
  }

  function render(projectId, planId, fields, validateTask) {
    return write(() => {
      const {scopeId, requestId, seconds, seed, digest} = fields;
      if (!batchIdPattern.test(requestId ?? '')) throw reopen();
      const current = scope(projectId);
      const pair = proposal(projectId, planId);
      const request = {scopeId, requestId, planId, digest, seconds, seed};
      const tasks = renderTasks(current, pair, request);
      const saved = prior(projectId,'effectPair',request);
      if (saved) return saved;
      return save(projectId, current, 'Make two sounds to compare', pair.brief, tasks, validateTask);
    });
  }

  function verify(projectId, input, position) {
    const current = scope(projectId);
    if (input.effectPlan) {
      const request = input.effectPlan;
      if (!canConsultSpecialists(current) || current.id !== request.scopeId || position !== 1 ||
          input.specialistWork?.roleId !== soundDesignerId || !isDeepStrictEqual(packet(request),input.specialistWork.effectBrief) ||
          !currentSource(projectId,request.source)) throw reopen();
      return;
    }
    const request = input.effectPair;
    const pair = proposal(projectId, request.planId);
    const expected = renderTasks(current,pair,request)[position-1];
    if (!expected || !isDeepStrictEqual(expected.input.soundCue,input.soundCue)) throw reopen();
  }

  function recent(projectId) {
    return db.prepare(`SELECT m.id, m.goal FROM mission m JOIN mission_task t ON t.mission_id=m.id
      JOIN mission_run r ON r.task_id=t.id AND r.state='completed'
      WHERE m.project_id=? AND t.position=1 AND t.input -> '$.effectPlan' IS NOT NULL
      ORDER BY m.rowid DESC LIMIT 5`).all(projectId);
  }

  function audition(projectId, planId, takes) {
    const pair = proposal(projectId, planId);
    const versions = db.prepare(`SELECT m.id,m.created_at FROM mission m JOIN mission_task t ON t.mission_id=m.id
      WHERE m.project_id=? AND t.position=1 AND t.input ->> '$.effectPair.planId'=?
      ORDER BY m.rowid DESC LIMIT 6`).all(projectId, planId);
    const id = takes ?? versions[0]?.id;
    if (!id) return { ...pair, versions };
    const rows = db.prepare(`SELECT t.input, t.position, r.delivery_id, r.state
      FROM mission m JOIN mission_task t ON t.mission_id=m.id LEFT JOIN mission_run r ON r.task_id=t.id
      WHERE m.project_id=? AND m.id=? AND t.agent_id=? AND t.action='render'
        AND t.input ->> '$.effectPair.planId'=? ORDER BY t.position`)
      .all(projectId,id,soundSpecialist.id,planId);
    if (rows.length !== 2 || !pair.study) throw new StudioError('Open the two takes from this sound proposal.', 404);
    const request = JSON.parse(rows[0].input).effectPair;
    if (request.digest !== pair.digest) throw reopen();
    const sounds = rows.map((row,i) => {
      const {effectPair, soundCue} = JSON.parse(row.input);
      if (row.position !== i+1 || !isDeepStrictEqual(effectPair,request) ||
          soundCue.prompt !== pair.study.sounds[i] || soundCue.seed !== Number(request.seed) ||
          soundCue.durationMs !== Math.round(Number(request.seconds)*1000)) throw reopen();
      if (row.state !== 'completed') return {state:row.state};
      const take = content.soundTake(projectId,row.delivery_id);
      if (take.mission_id !== id || Object.entries(soundCue).some(([key,value]) => take[key] !== value)) throw reopen();
      return {take};
    });
    return {...pair, versions, takes:{id, sounds, seed:Number(request.seed), seconds:Number(request.seconds)}};
  }

  return { source, plan, render, verify, recent, audition };
}
