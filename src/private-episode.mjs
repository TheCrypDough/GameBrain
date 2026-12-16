import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { browserQaSpecialist, canRunBrowserQa } from './browser-qa-plan.mjs';
import { filmAssemblySpecialist } from './playable-film.mjs';
import { StudioError } from './studio-fields.mjs';
import { hash } from './radio-film/scene.mjs';

export const canAssembleScene = scope => Boolean(scope?.agents.includes(filmAssemblySpecialist.id) && scope.actions.includes('build'));

const formats = {
  radioFilm: {
    source: 'radio-film',
    note: 'Weather Signal · One transmission and a three-channel radio puzzle.'
  },
  characterScene: {
    source: 'character-scene',
    note: 'Character scene · One performance with two playable replies.'
  }
};

// Both templates use the same private revision lifecycle, even when optional
// browser QA fails. Never use a user-supplied name in a JSON path or query.
export function createEpisodes({ db, now, create, insertTask, startReady, repairResult, browserQaSnapshot }) {
  const taken = (projectId, label) => db.prepare('SELECT 1 FROM revision WHERE project_id = ? AND label = ?').get(projectId, label);
  const changed = () => new StudioError('Reopen the chosen performance and check the approved choices and source.', 409);

  function draft(projectId, current, key, episode, { title, goal, assembly, test }, validate) {
    const { label, requestId, check } = episode;
    const spec = formats[key];
    if (!spec || !canAssembleScene(current) || current.id !== episode.scopeId) throw changed();
    if (check && !canRunBrowserQa(current)) {
      throw new StudioError('Allow Test for the Browser Playtest Specialist or choose a manual check.', 409);
    }
    const prior = db.prepare(`SELECT m.id, t.input -> ? AS source FROM mission m
      JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> ? = ?`).get('$.' + key, projectId, '$.' + key + '.requestId', requestId);
    if (prior) {
      const { revisionId, ...existing } = JSON.parse(prior.source);
      if (!isDeepStrictEqual(existing, episode)) throw changed();
      return prior.id;
    }
    if (taken(projectId, label)) throw new StudioError('Choose a fresh revision label.', 409);
    const id = create(projectId, { title, goal });
    const revisionId = randomUUID();
    function add(position, role, instructions, data) {
      const task = { specialist: role.name, agentId: role.id, action: role.actions[0], instructions };
      const input = { workspace: current.workspace, ...data };
      validate(task, input);
      insertTask(id, position, task, input);
    }
    add(1, filmAssemblySpecialist, assembly, { [key]: { ...episode, revisionId } });
    if (check) add(2, browserQaSpecialist, test,
      { browserQa: { projectId, revisionId, revisionLabel: label, ...check, source: spec.source } });
    if (current.mode === 'yolo') startReady(id, current);
    return id;
  }

  function completed(claim, key, plan, verify) {
    const spec = formats[key];
    const build = repairResult(claim.mission_id, claim.id, 'playable-film')?.browserBuild;
    const { story, scene, revisionId, label } = plan;
    let issue;
    if (build?.provenance?.source !== spec.source || build.provenance.episode !== hash({ scene, story }) ||
        !build.provenance.offlineHtml || build.provenance.engine !== 'three' || build.files?.length !== 1 ||
        build.files[0].path !== 'index.html' || !(build.files[0].bytes > (scene?.preview?.size ?? 0))) {
      issue = 'The packaged game does not match the approved scene and choices.';
    } else if (taken(claim.project_id, label)) issue = 'That label is in use. Choose a new label for the game.';
    if (!issue) {
      try { verify(claim.project_id, plan); } catch (error) {
        if (!(error instanceof StudioError)) throw error;
        issue = 'The selected material or permissions changed while building. Review the scene and build again.';
      }
    }
    if (issue) {
      db.prepare("UPDATE mission_run SET state = 'failed', last_error = ? WHERE task_id = ?").run(issue, claim.id);
      return;
    }
    db.prepare(`INSERT INTO revision (id, project_id, label, destination, url, notes, created_at, mission_id)
      VALUES (?, ?, ?, 'browser', '', ?, ?, ?)`).run(revisionId, claim.project_id, label, spec.note, now(), claim.mission_id);
    db.prepare('INSERT INTO revision_web_build VALUES (?, ?)').run(revisionId, JSON.stringify(build));
  }

  function prepareTest(claim, input, key, verify) {
    const { revisionId, profile } = input;
    const record = db.prepare(`SELECT t.input -> ? AS source, b.build FROM revision v
      JOIN revision_web_build b ON b.revision_id = v.id JOIN mission_task t ON t.mission_id = v.mission_id AND t.position = 1
      WHERE v.project_id = ? AND v.mission_id = ? AND v.id = ?`).get('$.' + key, claim.project_id, claim.mission_id, revisionId);
    const plan = record?.source && JSON.parse(record.source);
    const info = plan && JSON.parse(record.build).provenance;
    if (!plan || plan.revisionId !== revisionId || info?.source !== formats[key].source || input.source !== info.source ||
        info.episode !== hash({ scene: plan.scene, story: plan.story }) ||
        !isDeepStrictEqual(plan.check, { profile, steps: input.steps })) throw changed();
    verify(claim.project_id, plan);
    Object.assign(input, browserQaSnapshot(claim.project_id, revisionId, null, profile));
  }

  return { draft, completed, prepareTest };
}
