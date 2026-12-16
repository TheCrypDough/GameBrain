import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { browserQaSpecialist, canRunBrowserQa } from '../browser-qa-plan.mjs';
import { filmAssemblySpecialist } from '../playable-film.mjs';
import { canConsultSpecialists, specialistConsultant, specialistNamed } from '../specialist-roster.mjs';
import { choice, required, StudioError } from '../studio-fields.mjs';
import { hash, radioLine, radioPlaytest, radioScene, radioStory, sourceChanged } from './scene.mjs';
import { radioCrew, radioPacket, radioProposal, radioStep } from './crew.mjs';

export const canAssembleRadio = scope => scope?.agents.includes(filmAssemblySpecialist.id) && scope.actions.includes('build');

export function createRadioFilms({ db, write, scope, content, create, insertTask, startReady, batchIdPattern, repairResult,
  now, browserQaSnapshot, mission, tasks, experimentWork }) {
  function currentScene(projectId, cutId, renderId) {
    return radioScene(content.cutRender(projectId, cutId, renderId));
  }

  function verify(projectId, plan) {
    if (scope(projectId)?.id !== plan.scopeId || !isDeepStrictEqual(currentScene(projectId, plan.cutId, plan.renderId), plan.scene)) {
      throw sourceChanged();
    }
    if (plan.teamId) {
      const team = read(projectId, plan.cutId, plan.renderId, plan.teamId);
      if (!team.proposal || plan.teamHash !== hash(team.proposal)) throw sourceChanged();
    }
  }

  function consult(projectId, cutId, fields, validate) {
    return write(() => {
      const current = scope(projectId);
      const { renderId, scopeId, requestId } = fields;
      if (!batchIdPattern.test(requestId ?? '') || !canConsultSpecialists(current) || current.id !== scopeId) {
        throw new StudioError('Allow Plan for Local specialist conversations and reopen the scene.', 409);
      }
      const scene = currentScene(projectId, cutId, renderId);
      if (hash(scene) !== fields.fingerprint) throw sourceChanged();
      const clue = radioLine(fields.clue, 'Scene description', 440);
      const answer = radioLine(fields.answer, 'Answer', 46);
      const question = fields.prompt?.trim() ? radioLine(fields.prompt, 'Question', 140) : null;
      const route = Number(choice(fields.route, { 0: 3, 1: 7, 2: 9 }, 'channel'));
      const request = { requestId, scopeId, cutId, renderId, scene, clue, answer, route, ...(question && { question }) };
      const prior = db.prepare(`SELECT m.id, t.input -> '$.radioTeam' AS source FROM mission m
        JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        WHERE m.project_id = ? AND t.input ->> '$.radioTeam.requestId' = ?`).get(projectId, requestId);
      if (prior) {
        if (!isDeepStrictEqual(JSON.parse(prior.source), request)) throw sourceChanged();
        return prior.id;
      }
      const id = create(projectId, { title: 'Write a radio puzzle · ' + answer,
        goal: 'Help the player solve the same puzzle by watching or reading. Keep the creator’s answer.' });
      for (const [index, [name, instructions]] of radioCrew.entries()) {
        const input = experimentWork(projectId, specialistNamed(name), current);
        input.radioTeam = request;
        delete input.specialistWork.project.title;
        input.specialistWork.comparison = radioPacket(request, []);
        const task = { specialist: name, agentId: specialistConsultant.id, action: 'plan', instructions };
        validate(task, input);
        insertTask(id, index + 1, task, input);
      }
      if (current.mode === 'yolo') startReady(id, current);
      return id;
    });
  }

  function read(projectId, cutId, renderId, id, before = radioCrew.length + 1) {
    const { state } = mission(projectId, id);
    const rows = tasks(id);
    const request = JSON.parse(rows[0]?.input ?? 'null')?.radioTeam;
    if (rows.length !== radioCrew.length || request?.cutId !== cutId || request.renderId !== renderId ||
        !isDeepStrictEqual(currentScene(projectId, cutId, renderId), request.scene)) throw sourceChanged();
    const parts = [];
    for (const [i, row] of rows.entries()) {
      const input = JSON.parse(row.input);
      const [name] = radioCrew[i];
      if (row.position !== i + 1 || !isDeepStrictEqual(input.radioTeam, request) ||
          row.agent_id !== specialistConsultant.id || row.specialist !== name ||
          input.specialistWork?.roleId !== specialistNamed(name).id) throw sourceChanged();
      if (row.position >= before || row.run_state !== 'completed') break;
      parts.push(radioStep(i, repairResult(id, row.id, 'ollama')?.radioStep, request));
    }
    return { id, state, request, parts, proposal: parts.length === radioCrew.length ? radioProposal(request, parts) : null };
  }

  function prepare(claim, input) {
    const { project_id: projectId, position, mission_id: id } = claim;
    const request = input.radioTeam;
    verify(projectId, request);
    const team = read(projectId, request.cutId, request.renderId, id, position);
    if (!isDeepStrictEqual(request, team.request) || team.parts.length !== position - 1 ||
        !canConsultSpecialists(scope(projectId))) throw sourceChanged();
    input.specialistWork.comparison = radioPacket(request, team.parts);
  }

  function draft(projectId, cutId, fields, validate) {
    return write(() => {
      const current = scope(projectId);
      const { renderId, scopeId, requestId } = fields;
      if (!batchIdPattern.test(requestId ?? '') || !canAssembleRadio(current) || current.id !== scopeId) {
        throw new StudioError('Allow Build for the Playable Film Assembly Specialist and reopen the scene.', 409);
      }
      const scene = currentScene(projectId, cutId, renderId);
      if (hash(scene) !== fields.fingerprint) throw sourceChanged();
      const story = radioStory(fields);
      const label = required(fields.label, 'Revision label', 80);
      const check = fields.profile === 'manual' ? null : radioPlaytest(story, fields.profile, scene.durationSeconds);
      if (check && !canRunBrowserQa(current)) {
        throw new StudioError('Allow Test for the Browser Playtest Specialist or choose a manual check.', 409);
      }
      const episode = { requestId, scopeId, cutId, renderId, scene, story, label, check };
      if (fields.teamId) {
        const team = read(projectId, cutId, renderId, fields.teamId);
        if (!team.proposal || hash(team.proposal) !== fields.teamHash) throw sourceChanged();
        Object.assign(episode, { teamId: team.id, teamHash: fields.teamHash });
      }
      const prior = db.prepare(`SELECT m.id, t.input -> '$.radioFilm' AS source FROM mission m
        JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        WHERE m.project_id = ? AND t.input ->> '$.radioFilm.requestId' = ?`).get(projectId, requestId);
      if (prior) {
        const { revisionId, ...existing } = JSON.parse(prior.source);
        if (!isDeepStrictEqual(existing, episode)) throw sourceChanged();
        return prior.id;
      }
      if (taken(projectId, label)) throw new StudioError('Choose a fresh revision label.', 409);
      const id = create(projectId, { title: 'Radio game · ' + label, goal: story.question + '\n' + story.clue });
      const revisionId = randomUUID();
      function add(position, role, instructions, data) {
        const task = { specialist: role.name, agentId: role.id, action: role.actions[0], instructions };
        const input = { workspace: current.workspace, ...data };
        validate(task, input);
        insertTask(id, position, task, input);
      }
      add(1, filmAssemblySpecialist, 'Package the checked cut, captions and approved radio choices in a private game.',
        { radioFilm: { ...episode, revisionId } });
      if (check) add(2, browserQaSpecialist,
        (scene.durationSeconds < 2 ? 'Read' : 'Start and skip') +
          ' the transmission, try both other channels, lock the right one, send three pulses and reset.',
        { browserQa: { projectId, revisionId, revisionLabel: label, ...check, source: 'radio-film' } });
      if (current.mode === 'yolo') startReady(id, current);
      return id;
    });
  }

  function taken(projectId, label) {
    return db.prepare('SELECT 1 FROM revision WHERE project_id = ? AND label = ?').get(projectId, label);
  }

  function completed(claim, plan) {
    const build = repairResult(claim.mission_id, claim.id, 'playable-film')?.browserBuild;
    const { story, scene, revisionId, label } = plan;
    let issue;
    if (build?.provenance?.source !== 'radio-film' || build.provenance.episode !== hash({ scene, story }) ||
        !build.provenance.offlineHtml || build.provenance.engine !== 'three' || build.files?.length !== 1 ||
        build.files[0].path !== 'index.html' || build.files[0].bytes <= scene.preview.size) {
      issue = 'The packaged game does not match the approved scene and choices.';
    } else if (taken(claim.project_id, label)) issue = 'That label is in use. Choose a new label for the radio game.';
    if (issue) {
      db.prepare("UPDATE mission_run SET state = 'failed', last_error = ? WHERE task_id = ?").run(issue, claim.id);
      return;
    }
    db.prepare(`INSERT INTO revision (id, project_id, label, destination, url, notes, created_at, mission_id)
      VALUES (?, ?, ?, 'browser', '', ?, ?, ?)`).run(revisionId, claim.project_id, label,
      'Weather Signal · One transmission and a three-channel radio puzzle.', now(), claim.mission_id);
    db.prepare('INSERT INTO revision_web_build VALUES (?, ?)').run(revisionId, JSON.stringify(build));
  }

  function prepareTest(claim, input) {
    const { revisionId, profile } = input;
    const record = db.prepare(`SELECT t.input -> '$.radioFilm' AS source, b.build FROM revision v
      JOIN revision_web_build b ON b.revision_id = v.id JOIN mission_task t ON t.mission_id = v.mission_id AND t.position = 1
      WHERE v.project_id = ? AND v.mission_id = ? AND v.id = ?`).get(claim.project_id, claim.mission_id, revisionId);
    const plan = record && JSON.parse(record.source);
    if (!plan || plan.revisionId !== revisionId || JSON.parse(record.build).provenance?.episode !== hash({ scene: plan.scene, story: plan.story }) ||
        !isDeepStrictEqual(plan.check, { profile, steps: input.steps })) throw sourceChanged();
    verify(claim.project_id, plan);
    Object.assign(input, browserQaSnapshot(claim.project_id, revisionId, null, profile));
  }

  function saved(projectId, cutId, renderId, id) {
    const record = db.prepare(`SELECT t.input -> '$.radioFilm' AS source FROM mission m
      JOIN mission_task t ON t.mission_id = m.id AND t.position = 1 WHERE m.id = ? AND m.project_id = ?`).get(id, projectId);
    const plan = record && JSON.parse(record.source);
    if (!plan || plan.cutId !== cutId || plan.renderId !== renderId ||
        !isDeepStrictEqual(currentScene(projectId, cutId, renderId), plan.scene)) throw sourceChanged();
    return plan;
  }

  function history(projectId, cutId, renderId) {
    return db.prepare(`SELECT m.id, r.id AS revisionId, m.state, t.input ->> '$.radioFilm.label' AS label
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      LEFT JOIN revision r ON r.id = t.input ->> '$.radioFilm.revisionId' AND r.mission_id = m.id
      WHERE m.project_id = ? AND t.input ->> '$.radioFilm.cutId' = ? AND t.input ->> '$.radioFilm.renderId' = ?
      ORDER BY m.rowid DESC LIMIT 8`).all(projectId, cutId, renderId);
  }

  function proposals(projectId, cutId, renderId) {
    return db.prepare(`SELECT m.id, m.state, t.input ->> '$.radioTeam.answer' AS answer
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> '$.radioTeam.cutId' = ? AND t.input ->> '$.radioTeam.renderId' = ?
      ORDER BY m.rowid DESC LIMIT 6`).all(projectId, cutId, renderId);
  }

  return { draft, completed, verify, prepareTest, saved, history, consult, read, prepare, proposals };
}
