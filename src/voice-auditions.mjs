import { isDeepStrictEqual } from 'node:util';
import { required, StudioError } from './studio-fields.mjs';
import {questReading} from './quest/voice-audition.mjs';
import {createEnsemble} from './quest/ensemble.mjs';
import {previousVoices} from './previous-voices.mjs';
import {createNarrations} from './manuscript/narration.mjs';
import { scriptReading } from './screenplay/dialogue.mjs';
import { characterReading } from './npc-preview.mjs';
import { canConsultSpecialists, specialistConsultant, specialistNamed } from './specialist-roster.mjs';
import { isLocalVoice, voiceProviders, voiceSpecialist } from './voice-runner.mjs';
import { createSceneReads } from './figure/stage-reading.mjs';
import { createTableReads } from './figure/inside-reading.mjs';
import { createReadings } from './cast/readings.mjs';
import { auditionLine, checkDirections, deliveryLabel, scriptHash, seconds, voiceCrew } from './voice-direction.mjs';

export const canRehearse = scope => Boolean(scope?.actions.includes('render') && scope.agents.includes(voiceSpecialist.id));
const changed = () => new StudioError('The voice handoff changed. Reopen the original audition before continuing.', 409);
const render = letter => [voiceSpecialist.name, `Record ${letter} locally with the reviewed line and the team’s settings.`, letter];
const steps = [voiceCrew[0], voiceCrew[1], render('A'), render('B'), voiceCrew[2]];
const takeFor = (request, letter) => ({ ...request.voice, title: request.character + ' · ' + letter, script: request.line });

function performance(fields, voiceTake) {
  const { requestId, scopeId } = fields;
  const character = required(fields.character, 'Character', 80);
  const intent = required(fields.intent, 'Intention', 240);
  const line = auditionLine(fields.script);
  if (!/^(?:0|[1-9]\d?)(?:\.\d{1,2})?$/u.test(fields.seconds ?? '') || Number(fields.seconds) < 0.5 || Number(fields.seconds) > 60) {
    throw new StudioError('Give the line 0.5 to 60 seconds, with up to two decimal places.');
  }
  const targetMs = Math.round(Number(fields.seconds) * 1000);
  if (!isLocalVoice(voiceTake) || voiceTake.script !== line || voiceTake.scriptSource || voiceTake.scriptHandoff) {
    throw new StudioError('Choose a local voice and enter the line in the audition.', 409);
  }
  const { provider, id, name, model } = voiceTake;
  return { requestId, scopeId, character, intent, line, targetMs, voice: { provider, id, name, model } };
}

export function createVoiceAuditions({ db, write, scope, mission, create, insertTask, startReady, tasks,
  experimentWork, repairResult, batchIdPattern, projectDecisions, designs }) {
  function selectedLine(projectId, fields) {
    const card = [fields.cardId, fields.cardVersion, fields.cardLine].some(value => value !== undefined);
    if (fields.questCue !== undefined) {
      if (card || fields.scriptCue !== undefined) throw changed();
      return questReading(db, projectId, fields.questCue);
    }
    if (!card && fields.scriptCue !== undefined) return scriptReading(db, projectId, fields.scriptCue);
    if (card) {
      if (fields.scriptCue !== undefined) throw new StudioError('Choose one character or screenplay line.');
      return characterReading(db, projectId, fields);
    }
  }

  function checkCharacter(projectId, request, source) {
    if (request.questCue !== undefined) {
      source ??= questReading(db, projectId, request.questCue);
      if (request.card || request.scriptCue || source.questCue !== request.questCue ||
          source.name !== request.character || source.line !== request.line) throw changed();
      return;
    }
    if (request.scriptCue) {
      source ??= scriptReading(db, projectId, request.scriptCue);
      if (request.card || source.scriptCue !== request.scriptCue || source.name !== request.character || source.line !== request.line)
        throw new StudioError('Reopen the chosen screenplay line before recording.', 409);
      return;
    }
    if (!request.card) return;
    source ??= characterReading(db, projectId, request.card);
    if (source.name !== request.character || source.line !== request.line) {
      throw new StudioError('Reopen Live characters for the exact line or start an independent audition.', 409);
    }
  }

  function authority(projectId, { requestId, scopeId }, planning) {
    const current = scope(projectId);
    if (!batchIdPattern.test(requestId ?? '') || current?.id !== scopeId || !canRehearse(current) ||
        (planning && !canConsultSpecialists(current))) throw new StudioError('Reopen Voice auditions under the current permissions.', 409);
    return current;
  }

  function prior(projectId, request) {
    const row = db.prepare(`SELECT m.id, t.input -> '$.voiceAudition' AS data FROM mission m
      JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> '$.voiceAudition.requestId' = ?`).get(projectId, request.requestId);
    if (row && !isDeepStrictEqual(JSON.parse(row.data), request)) {
      throw new StudioError('That form already started a different voice request. Reopen Voice auditions.', 409);
    }
    return row?.id;
  }

  function draft(projectId, fields, voiceTake, validateTask) {
    return write(() => {
      const current = authority(projectId, fields, true);
      const request = performance(fields, voiceTake);
      const source = selectedLine(projectId, fields);
      if (source) {
        if (source.questCue) request.questCue = source.questCue;
        else if (source.scriptCue) request.scriptCue = source.scriptCue;
        else request.card = source.card;
        checkCharacter(projectId, request, source);
      }
      const previous = prior(projectId, request);
      if (previous) return previous;
      const { character, intent, targetMs } = request;
      const id = create(projectId, { title: 'Audition · ' + character,
        goal: `Compare two local readings by ${character} within ${seconds(targetMs)}. ${intent}` });
      for (const [i, [specialist, instructions, letter]] of steps.entries()) {
        const input = letter ? { workspace: current.workspace, voiceTake: takeFor(request, letter) }
          : experimentWork(projectId, specialistNamed(specialist), current);
        input.voiceAudition = request;
        if (!letter) input.specialistWork.comparison = { kind: 'voice', character, intent, targetMs, line: request.line,
          ...(request.voice.provider === 'kokoro' && { provider: 'kokoro' }) };
        const task = { specialist, instructions, agentId: letter ? voiceSpecialist.id : specialistConsultant.id, action: letter ? 'render' : 'plan' };
        validateTask(task, input);
        insertTask(id, i + 1, task, input);
      }
      if (current.mode === 'yolo') startReady(id, current);
      return id;
    });
  }

  // Assemble an audition only from completed jobs belonging to this exact mission.
  // Keep media bytes and paths out of the specialist briefing.
  function read(projectId, id, before = 6) {
    const { state } = mission(projectId, id);
    const rows = tasks(id);
    const request = JSON.parse(rows[0]?.input ?? 'null')?.voiceAudition;
    if (!request || request.source || request.dialogue || request.ensemble || request.narration || rows.length !== steps.length) throw new StudioError('Open a saved voice audition.', 404);
    const result = { id, request, state, replies: [], takes: {}, failed: rows.some(row => row.run_state === 'failed') };
    if (request.questCue) {
      const source = questReading(db, projectId, request.questCue);
      checkCharacter(projectId, request, source);
      result.quest = source.quest;
    }
    if (request.scriptCue) result.script = scriptReading(db, projectId, request.scriptCue, true).script;
    for (const [i, row] of rows.entries()) {
      const [specialist, , letter] = steps[i];
      const input = JSON.parse(row.input);
      if (row.position !== i + 1 || row.specialist !== specialist || !isDeepStrictEqual(input.voiceAudition, request) ||
        row.agent_id !== (letter ? voiceSpecialist.id : specialistConsultant.id) ||
        (letter && !isDeepStrictEqual(input.voiceTake, takeFor(request, letter)))) throw changed();
      if (row.position >= before) break;
      if (row.run_state !== 'completed') {
        if (before <= steps.length) throw changed();
        break;
      }
      const saved = repairResult(id, row.id, letter ? 'voice' : 'ollama');
      if (letter) {
        if (!saved?.audio?.sha256 || !isDeepStrictEqual(saved.voice, request.voice) ||
            !isDeepStrictEqual(result[letter], saved.delivery) || saved.scriptSha256 !== scriptHash(request.line) ||
            saved.title !== input.voiceTake.title || !Number.isSafeInteger(saved.playbackMs) || saved.playbackMs <= 0) throw changed();
        if (!Array.isArray(saved.peaks) || saved.peaks.length !== 192 ||
            !saved.peaks.every(value => Number.isInteger(value) && value >= 0 && value <= 256)) throw changed();
        result.takes[letter] = { id: row.delivery_id, sha256: saved.audio.sha256, playbackMs: saved.playbackMs, peaks: saved.peaks };
      } else {
        const key = ['A', 'B'][i] ?? 'advice';
        result[key] = key === 'advice' ? saved?.voiceAdvice : saved?.delivery;
        if (!result[key]) throw changed();
        try { checkDirections(result, request.voice.provider); } catch { throw changed(); }
        result.replies.push({ name: row.specialist, answer: row.answer });
      }
    }
    return result;
  }

  function selection(projectId, id, { pick, takeId }) {
    const review = read(projectId, id);
    if (!['A', 'B'].includes(pick) || !takeId || review.takes[pick]?.id !== takeId) throw changed();
    return { request: review.request, delivery: review[pick],
      source: { id, pick, takeId, sha256: review.takes[pick].sha256 } };
  }

  function questPick(projectId, id, { pick, takeId }) {
    const result = read(projectId, id);
    if (!result.quest || !['A','B'].includes(pick) || !takeId || result.takes[pick]?.id !== takeId) throw changed();
    return { link: result.quest.link, take: result.takes[pick] };
  }

  function nextLine({ request, delivery }, script) {
    return { ...request.voice, title: request.character + ' · Next line', delivery, script: auditionLine(script) };
  }

  function reuse(projectId, id, fields, validateTask) {
    return write(() => {
      const current = authority(projectId, fields, false);
      const selected = selection(projectId, id, fields);
      const voiceTake = nextLine(selected, fields.script);
      const { requestId, scopeId } = fields;
      const voiceAudition = { requestId, scopeId, source: selected.source, line: voiceTake.script };
      const previous = prior(projectId, voiceAudition);
      if (previous) return previous;
      const input = { workspace: current.workspace, voiceTake, voiceAudition };
      const task = { specialist: voiceSpecialist.name, agentId: voiceSpecialist.id, action: 'render',
        instructions: 'Use the same local voice and the exact performance settings chosen by the creator.' };
      validateTask(task, input);
      const next = create(projectId, { title: voiceTake.title,
        goal: `Carry take ${selected.source.pick} into the next line. ${deliveryLabel(voiceTake.delivery)}.` });
      insertTask(next, 1, task, input);
      if (current.mode === 'yolo') startReady(next, current);
      return next;
    });
  }

  function prepare(claim, input) {
    const { project_id: projectId, position } = claim;
    const request = input.voiceAudition;
    authority(projectId, request, !request.source && !request.meeting && !request.dialogue && !request.ensemble && !request.narration);
    if (request.narration) return narration.verify(projectId, request, claim, input);
    if (request.ensemble) return ensemble.verify(projectId, request, claim, input);
    if (request.dialogue) return dialogue.verify(projectId, request, claim, input);
    if (request.meeting) return table.verify(projectId, request, claim, input);
    if (request.scriptCue || request.questCue) checkCharacter(projectId, request);
    if (request.target) return readings.verify(projectId, request, position, claim.agent_id, input);
    if (request.source) {
      const selected = selection(projectId, request.source.id, request.source);
      if (position !== 1 || claim.agent_id !== voiceSpecialist.id || !isDeepStrictEqual(selected.source, request.source) ||
        !isDeepStrictEqual(input.voiceTake, nextLine(selected, request.line))) throw changed();
      return;
    }
    const review = read(projectId, claim.mission_id, position);
    if (!isDeepStrictEqual(review.request, request)) throw changed();
    const letter = steps[position - 1][2];
    if (letter) {
      if (!isDeepStrictEqual(input.voiceTake, takeFor(request, letter))) throw changed();
      input.voiceTake.delivery = review[letter];
    } else {
      const { A, B, takes } = review;
      if (A) input.specialistWork.comparison.A = A;
      if (B) Object.assign(input.specialistWork.comparison, { B, lengths: { A: takes.A.playbackMs, B: takes.B.playbackMs } });
    }
  }

  function decide(projectId, id, fields) {
    const { request, delivery, source } = selection(projectId, id, fields);
    return projectDecisions.record(projectId, {
      id: fields.decisionId, title: 'Voice · ' + request.character, outcome: 'accepted',
      direction: `${request.voice.name} in ${voiceProviders[request.voice.provider]} · ${deliveryLabel(delivery)}. Take ${source.pick} from audition ${id}.`,
      rationale: fields.reason
    });
  }

  function recent(projectId) {
    return db.prepare(`SELECT m.id, m.title, m.state, t.input ->> '$.voiceAudition.line' AS line
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input -> '$.voiceAudition.voice' IS NOT NULL ORDER BY m.rowid DESC LIMIT 12`).all(projectId);
  }

  const batches = { db, write, authority, prior, create, insertTask, startReady, mission, tasks, repairResult };
  const table = createTableReads(batches), dialogue = createSceneReads(batches);
  const ensemble = createEnsemble(batches), narration = createNarrations(batches);
  const readings = createReadings({ db, write, designs, mission, tasks, select: selection, authority, prior,
    create, insertTask, startReady, repairResult });
  return { draft, read, recent, prepare, reuse, decide, selectedLine, checkCharacter, readings, table, dialogue, ensemble, narration, questPick,
    previousVoices: projectId => previousVoices(db, projectId) };
}
