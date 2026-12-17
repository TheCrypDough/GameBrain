import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { blenderSpecialist } from './blender-runner.mjs';
import { editorSpecialists } from './editor-tests.mjs';
import { godotSpecialist } from './godot-runner.mjs';
import { portableSpecialist } from './portable-engine.mjs';
import { findSpecialist } from './specialist-roster.mjs';
import { StudioError } from './studio-fields.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const onHost = name => ({ win32: 'windows', darwin: 'macos' })[name] ?? name;
const lenses = new Map([['wider', 85], ['tighter', 115]]);
const requestIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const unavailable = () => new StudioError('Reopen the completed review and choose an available test on the original project.', 409);

// Reconstruct only the executable part of the original local receipt. Neither
// the discussion nor the submitted form may supply a worker, path or command.
function recipe(row, run, frame) {
  if (!row || !run.source) return;
  const job = JSON.parse(row.input);
  const result = JSON.parse(row.result);
  const { provider } = row;
  if (provider === 'blender' && run.kind === 'Camera render') {
    const shot = job.blenderShot;
    const data = result.blender;
    if (!shot || shot.timelineCameras || shot.film || shot.lensTrial || shot.source?.sha256 !== run.source ||
        shot.startFrame !== run.start || shot.endFrame !== run.end || data.lenses?.length !== run.frames ||
        !data.lenses.every(n => Number.isFinite(n) && n >= 1 && n <= 5000)) return;
    const { source, title, format, scene, camera, startFrame, endFrame } = shot;
    const actions = [...lenses].filter(([, percent]) => data.lenses.every(n => n * percent / 100 >= 1 && n * percent / 100 <= 5000))
      .map(([action]) => action);
    if (!actions.length) return;
    return { worker: blenderSpecialist, count: 1, actions, task: 'render', frame: frame ?? run.start,
      focusMm: data.lenses[(frame ?? run.start) - run.start],
      options: { source, title, format, scene, camera, startFrame, endFrame }, original: data.lenses };
  }
  if (provider === 'godot' && run.kind === 'Headless smoke test') {
    const replay = result.godotSmoke.replay;
    if (replay?.sourceSha256 === run.source && replay.expectedVersion === run.version && replay.platform === run.platform &&
        replay.fixedFps === run.fixedFps && replay.settingsHash && replay.script) return repeat(godotSpecialist, { smokeReplay: replay });
  }
  if (provider === 'portable-engine' && run.kind === 'Pipeline test') {
    const plan = job.portable;
    if (plan?.inputs?.sha256 === run.source && plan.version === run.version && plan.inputPaths?.length &&
        plan.commands.test?.length && !plan.testedEditor && !plan.godotWeb && !plan.godotAndroid && !plan.godotIOS &&
        !plan.godotDesktop && !plan.iosSimulator && !plan.iosArchive && !plan.unityDesktop && !plan.unrealDesktop &&
        !job.browserCandidate && !job.browserSource) return repeat(portableSpecialist, { portable: plan });
  }
  if (['unity', 'unreal'].includes(provider) && run.kind === 'Editor test') {
    const plan = job.editorCheck;
    const report = result.editorCheck;
    if (plan?.engine === provider && plan.version === run.version && report?.sourceSha256 === run.source &&
        !job.editorCandidate && !report.stagedChange && report.testsSha256 && report.suite === plan.suite) {
      return repeat(editorSpecialists[provider], { editorCheck: { ...plan, sourceSha256: run.source,
        baseline: { ...plan.baseline, suite: report.suite, mode: report.mode, testsSha256: report.testsSha256,
          version: report.version, ...(report.versionSha256 && { versionSha256: report.versionSha256 }) } } });
    }
  }
}

function repeat(worker, options) {
  return { worker, options, count: 3, actions: ['repeat'], task: 'test' };
}

function inputFor(plan, request, sequence) {
  const { config, workspace, review: { run } } = plan;
  const researchTrial = { ...request, sequence };
  if (config.task === 'render') {
    const lensTrial = { version: run.version, platform: process.platform, fps: run.fps, percent: lenses.get(request.action),
      original: config.original };
    return { workspace, researchTrial, blenderShot: { ...config.options,
      title: config.options.title.slice(0, 85) + ' · ' + request.action + ' lens', lensTrial } };
  }
  return { workspace, researchTrial, ...config.options, ...(config.options.editorCheck && { editorScopeId: request.scopeId }) };
}

export function researchTrials({ db, scope, measurements, content, create, insertTask, startReady }) {
  const job = db.prepare(`SELECT j.provider, j.input, j.result, j.workspace FROM local_job j
    JOIN mission_run r ON r.delivery_id = j.id AND r.task_id = j.task_id JOIN mission_task t ON t.id = r.task_id
    JOIN mission m ON m.id = t.mission_id WHERE m.project_id = ? AND m.id = ? AND j.id = ?
    AND j.status = 'completed' AND r.state = 'completed'`);
  function planFor(projectId, reviewId) {
    const steps = db.prepare(`SELECT t.position, t.input, j.result ->> '$.evidenceChoice' AS pick, j.id
      FROM mission m JOIN mission_task t ON t.mission_id = m.id JOIN mission_run r ON r.task_id = t.id
      JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.status = 'completed' AND j.answer = r.answer
      WHERE m.project_id = ? AND m.id = ? AND r.state = 'completed' AND j.provider = 'ollama' ORDER BY t.position`)
      .all(projectId, reviewId);
    if (steps.length !== 3 || !steps.every((s, i) => s.position === i + 1 && s.pick) ||
        !['craft', 'qa'].includes(steps[2].pick)) return;
    const research = JSON.parse(steps[0].input ?? 'null')?.engineResearch;
    if (!research?.review) return;
    const { review, study } = research;
    const { sourceId, ...selected } = review;
    measurements.verify(projectId, study, selected);
    const row = job.get(projectId, review.run.missionId, review.run.id);
    const config = recipe(row, review.run, review.frame);
    if (!config) return;
    const key = digest([reviewId, research, steps.map(({ id, pick }) => [id, pick]), config]);
    return { review, config, key, workspace: row.workspace, question: study.problem,
      recommended: steps[2].pick === 'craft' && steps[0].pick === 'framing' ? 'wider' :
        steps[2].pick === 'craft' && /^(?:reading\d+|repeat)$/u.test(steps[0].pick) ? 'repeat' : undefined };
  }

  function allowed(plan, current) {
    return current && onHost(process.platform) === plan.review.run.platform &&
      current.workspace === plan.workspace && current.agents.includes(plan.config.worker.id) &&
      current.actions.includes(plan.config.task);
  }

  function check(projectId, request) {
    const current = scope(projectId);
    const plan = planFor(projectId, request.reviewId);
    if (!plan || request.key !== plan.key || !requestIdPattern.test(request.requestId) || !allowed(plan, current) ||
        current.id !== request.scopeId || !plan.config.actions.includes(request.action)) throw unavailable();
    if (plan.config.task === 'render') {
      const source = plan.config.options.source;
      if (content.blenderSource(projectId, source.version_id).sha256 !== source.sha256) throw unavailable();
    }
    return { plan, current };
  }

  function offer(projectId, reviewId) {
    const history = db.prepare(`SELECT m.id, m.title FROM mission m JOIN mission_task t ON t.mission_id = m.id
      WHERE m.project_id = ? AND t.position = 1 AND t.input ->> '$.researchTrial.reviewId' = ?
      ORDER BY m.rowid DESC LIMIT 8`).all(projectId, reviewId);
    const plan = planFor(projectId, reviewId);
    if (!plan) return history.length ? { history } : undefined;
    const { config, key, recommended } = plan;
    return { history, key, recommended, available: allowed(plan, scope(projectId)), worker: config.worker.name,
      platform: plan.review.run.platform,
      actions: config.actions, frame: config.frame, focusMm: config.focusMm };
  }

  function draft(projectId, reviewId, { requestId, scopeId, key, action }, validate) {
    const request = { requestId, scopeId, reviewId, key, action };
    const { plan, current } = check(projectId, request);
    const { config, review: { run } } = plan;
    const prior = db.prepare(`SELECT m.id, t.input FROM mission m JOIN mission_task t ON t.mission_id = m.id
      WHERE m.project_id = ? AND t.position = 1 AND t.input ->> '$.researchTrial.requestId' = ?`).get(projectId, requestId);
    if (prior) {
      if (isDeepStrictEqual(JSON.parse(prior.input), inputFor(plan, request, 1))) return prior.id;
      throw new StudioError('This trial has already been drafted with a different selection.', 409);
    }
    const film = config.task === 'render';
    const name = findSpecialist(run.roleId).name;
    const title = film ? (action === 'wider' ? 'Wider' : 'Tighter') + ' lens · frame ' + config.frame :
      'Three fresh starts · ' + run.engine;
    const goal = film ? 'Compare the same camera and timing with a ' + (action === 'wider' ? '15% shorter' : '15% longer') +
      ' focal length. Keep the original render and the scene intact.' :
      'Run the same test three times, each from a fresh project copy. Keep every reading and check whether the result holds.';
    const id = create(projectId, { title, goal });
    for (let i = 1; i <= config.count; i++) {
      const task = { agentId: config.worker.id, action: config.task, specialist: name,
        instructions: film ? goal : 'Start ' + i + ' of 3. Run the recorded test on a fresh copy using ' + run.engine + ' ' + run.version + '.' };
      const input = inputFor(plan, request, i);
      validate(task, input);
      insertTask(id, i, task, input);
    }
    if (current.mode === 'yolo') startReady(id, current);
    return id;
  }

  function verify(projectId, agentId, action, position, input) {
    const { sequence, ...request } = input.researchTrial;
    const { plan } = check(projectId, request);
    if (plan.config.worker.id !== agentId || plan.config.task !== action || sequence !== position ||
        position < 1 || position > plan.config.count || !isDeepStrictEqual(input, inputFor(plan, request, position))) throw unavailable();
  }

  function comparison(projectId, missionId, trial, steps) {
    const plan = planFor(projectId, trial.reviewId);
    if (!plan || plan.key !== trial.key) throw unavailable();
    const results = measurements.records(projectId, undefined, missionId);
    const original = plan.review.run;
    const attempts = steps.map(step => {
      const run = results.find(r => r.id === step.delivery_id);
      if (!run) return { state: step.run_state ?? 'waiting' };
      if (['source', 'roleId', 'engine', 'version', 'kind', 'platform', 'suite'].some(k => run[k] !== original[k])) throw unavailable();
      return { state: 'recorded', run };
    });
    return { original, attempts, reviewId: trial.reviewId, action: trial.action, question: plan.question,
      frame: plan.config.frame, focusMm: plan.config.focusMm };
  }

  return { offer, draft, verify, comparison };
}
