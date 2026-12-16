import { isDeepStrictEqual } from 'node:util';
import { StudioError } from '../studio-fields.mjs';
import { auditionLine, deliveryLabel, scriptHash } from '../voice-direction.mjs';
import { isLocalVoice, voiceSpecialist } from '../voice-runner.mjs';
import { spokenParts } from './dialogue.mjs';

const changed = () => new StudioError('Reopen the saved performance and check the card, model and original audition.', 409);

export function createReadings({ db, write, designs, mission, tasks, select, authority, prior,
  create, insertTask, startReady, repairResult }) {
  function script(projectId, cardId, take) {
    const card = designs.card(projectId, cardId);
    const design = designs.get(projectId, cardId, take ?? '');
    const text = design.settings.conversation;
    if (!text || !design.hasModel || card.version !== design.card_version) throw changed();
    return {
      target: { cardId, take, name: card.name, fingerprint: design.fingerprint },
      lines: { greeting: text.greeting, A: text.replyA, B: text.replyB },
      choices: { A: text.choiceA, B: text.choiceB }
    };
  }

  function plan(projectId, request) {
    const { target, greeting, source } = request;
    const current = script(projectId, target.cardId, target.take);
    const chosen = select(projectId, source.id, source);
    if (!isDeepStrictEqual(current.target, target) || !isDeepStrictEqual(chosen.source, source) ||
        ![true, false].includes(greeting) || !isLocalVoice(chosen.request.voice)) throw changed();
    return Object.keys(spokenParts).filter(key => key !== 'greeting' || greeting).map(key => ({
      key, voiceTake: { ...chosen.request.voice, delivery: chosen.delivery, title: target.name + ' · ' + spokenParts[key],
        script: auditionLine(current.lines[key]) }
    }));
  }

  function draft(projectId, cardId, fields, validate) {
    return write(() => {
      const scope = authority(projectId, fields, false);
      const { take, requestId, scopeId } = fields;
      const { target } = script(projectId, cardId, take);
      if (target.fingerprint !== fields.fingerprint || ![undefined, 'yes'].includes(fields.greeting)) throw changed();
      const [id, pick, takeId, ...extra] = (fields.audition ?? '').split(':');
      if (!id || !takeId || extra.length) throw changed();
      const { source, delivery } = select(projectId, id, { pick, takeId });
      const request = { requestId, scopeId, source, target, greeting: fields.greeting === 'yes' };
      const session = plan(projectId, request);
      const previous = prior(projectId, request);
      if (previous) return previous;
      const next = create(projectId, { title: 'Voice the scene · ' + target.name,
        goal: `Record ${session.length} lines with take ${pick}. ${deliveryLabel(delivery)}. Listen before adding them to the scene.` });
      for (const [index, { key, voiceTake }] of session.entries()) {
        const task = { specialist: voiceSpecialist.name, agentId: voiceSpecialist.id, action: 'render',
          instructions: `${spokenParts[key]} · ${voiceTake.script}` };
        const input = { workspace: scope.workspace, voiceTake, voiceAudition: request };
        validate(task, input);
        insertTask(next, index + 1, task, input);
      }
      if (scope.mode === 'yolo') startReady(next, scope);
      return next;
    });
  }

  function verify(projectId, request, position, agent, input) {
    const item = plan(projectId, request)[position - 1];
    if (!item || agent !== voiceSpecialist.id || !isDeepStrictEqual(input.voiceTake, item.voiceTake)) throw changed();
  }

  // A render in another mission, even one saying the same words, cannot
  // stand in for a reviewed delivery. Validate each result before pinning.
  function review(projectId, cardId, take, id) {
    mission(projectId, id);
    const rows = tasks(id);
    const request = JSON.parse(rows[0]?.input ?? 'null')?.voiceAudition;
    if (!request?.target || request.target.cardId !== cardId || request.target.take !== take) throw changed();
    const expected = plan(projectId, request);
    if (rows.length !== expected.length) throw changed();
    const readings = rows.map((row,i) => {
      const { key, voiceTake } = expected[i];
      const input = JSON.parse(row.input);
      if (row.position !== i + 1 || row.agent_id !== voiceSpecialist.id || row.run_state !== 'completed' ||
          !isDeepStrictEqual(input.voiceAudition, request) || !isDeepStrictEqual(input.voiceTake, voiceTake)) throw changed();
      const result = repairResult(id, row.id, 'voice');
      const { title, script, delivery, ...voice } = voiceTake;
      if (!result?.audio?.sha256 || result.scriptSha256 !== scriptHash(script) || title !== result.title ||
          !isDeepStrictEqual(result.delivery, delivery) || !isDeepStrictEqual(result.voice, voice) ||
          !Number.isSafeInteger(result.playbackMs) || result.playbackMs < 1) throw changed();
      return { key, script, id: row.delivery_id, title, voice, audio: result.audio, ms: result.playbackMs };
    });
    return { source: request.source, readings };
  }

  function recent(projectId, take) {
    return db.prepare(`SELECT m.id, m.created_at, t.input ->> '$.voiceAudition.source.pick' AS pick,
        t.input ->> '$.voiceAudition.greeting' AS greeting,
        NOT EXISTS (SELECT 1 FROM mission_task s LEFT JOIN mission_run r ON r.task_id = s.id
          WHERE s.mission_id = m.id AND r.state IS NOT 'completed') AS ready
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> '$.voiceAudition.target.take' = ?
      ORDER BY m.rowid DESC LIMIT 6`).all(projectId, take);
  }

  return { script, draft, plan, verify, review, recent };
}
