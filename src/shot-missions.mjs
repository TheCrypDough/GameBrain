import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ffmpegSpecialist, canRenderCut } from './film-runner.mjs';
import { higgsfieldSpecialist } from './higgsfield-runner.mjs';
import { canConsultSpecialists, specialistNamed, specialistConsultant } from './specialist-roster.mjs';
import { StudioError } from './studio-fields.mjs';
import { blockingPlan, timingWords } from './shot-timing.mjs';
import { directionStep, directionText, shotCrew, shotPacket, shotPrompt } from './shot-direction.mjs';

const stale = () => new StudioError('Reopen the original Blender shot. A source or handoff changed.', 409);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function createShotDirections({ db, write, content, scope, mission, tasks, insertTask, startReady, create,
  batchIdPattern, experimentWork, repairResult }) {
  function lookup(projectId, request) {
    const source = content.render(projectId, request.renderId);
    const { first, mode, duration } = request.plan;
    const actual = blockingPlan(source, { first: String(first), extension: mode, duration: String(duration) });
    if (source.preview.sha256 !== request.sha256 || !isDeepStrictEqual(request.plan, actual)) throw stale();
    return { source: source.preview, plan: actual, signature: hash(request) };
  }

  function authority(projectId, request) {
    const current = scope(projectId);
    if (!batchIdPattern.test(request.requestId ?? '') || !canConsultSpecialists(current) ||
        !canRenderCut(current) || current.id !== request.scopeId) {
      throw new StudioError('Reopen shot direction with current Plan and Render permissions.', 409);
    }
    return current;
  }

  function draft(projectId, renderId, fields, validateTask) {
    return write(() => {
      const current = authority(projectId, fields);
      const { requestId, scopeId, sha256 } = fields;
      const source = content.render(projectId, renderId);
      const plan = blockingPlan(source, fields);
      const brief = directionText(fields.brief, 'Action', 600);
      const blocking = fields.blocking?.trim() ? directionText(fields.blocking, 'Camera note', 300) : '';
      const poses = {};
      if (fields.opening?.trim()) poses.opening = directionText(fields.opening, 'First pose', 200);
      if (fields.ending?.trim()) poses.ending = directionText(fields.ending, 'Last pose', 200);
      if (Object.values(poses).some(pose => pose.length < 2)) throw new StudioError('Describe a picture with at least two characters.');
      const request = { requestId, scopeId, renderId, sha256, plan, brief, blocking, ...(Object.keys(poses).length && { poses }) };
      const shotPreview = lookup(projectId, request);
      const prior = db.prepare(`SELECT m.id, t.input -> '$.shotStudy' AS request FROM mission m
        JOIN mission_task t ON t.mission_id = m.id AND t.position = 1 WHERE m.project_id = ?
        AND t.input ->> '$.shotStudy.requestId' = ?`).get(projectId, requestId);
      if (prior) {
        if (!isDeepStrictEqual(JSON.parse(prior.request), request)) throw stale();
        return prior.id;
      }
      const id = create(projectId, { title: `Rehearse frames ${plan.first}–${plan.last}`,
        goal: [brief, blocking, poses.opening && 'Start · ' + poses.opening, poses.ending && 'End · ' + poses.ending,
          timingWords(plan)].filter(Boolean).join('\n') });
      const render = { specialist: ffmpegSpecialist.name, action: 'render', agentId: ffmpegSpecialist.id,
        instructions: 'Make a silent timing study of this camera shot. Keep the original video intact.' };
      const metadata = { workspace: current.workspace, shotStudy: request, shotPreview };
      validateTask(render, metadata);
      insertTask(id, 1, render, metadata);
      for (const [index, [name, instructions]] of shotCrew.entries()) {
        const input = experimentWork(projectId, specialistNamed(name), current);
        input.shotStudy = request;
        input.specialistWork.comparison = shotPacket(request, []);
        // No camera names, source filenames, owner notes or project title in the shot brief.
        delete input.specialistWork.project.title;
        const task = { specialist: name, agentId: specialistConsultant.id, action: 'plan', instructions };
        validateTask(task, input);
        insertTask(id, index + 2, task, input);
      }
      if (current.mode === 'yolo') startReady(id, current);
      return id;
    });
  }

  function read(projectId, renderId, id, before = shotCrew.length + 2) {
    const { state } = mission(projectId, id);
    const rows = tasks(id);
    const request = JSON.parse(rows[0]?.input ?? 'null')?.shotStudy;
    if (rows.length !== shotCrew.length + 1 || request?.renderId !== renderId) {
      throw new StudioError('Open a rehearsal of this Blender shot.', 404);
    }
    const expected = lookup(projectId, request);
    const reports = [];
    const parts = [];
    let preview;
    for (const [i, row] of rows.entries()) {
      const data = JSON.parse(row.input);
      if (row.position !== i + 1 || !isDeepStrictEqual(data.shotStudy, request) ||
          row.agent_id !== (i ? specialistConsultant.id : ffmpegSpecialist.id) ||
          row.specialist !== (i ? shotCrew[i-1][0] : ffmpegSpecialist.name) ||
          (!i && !isDeepStrictEqual(expected, data.shotPreview))) throw stale();
      if (row.position >= before) break;
      if (row.run_state !== 'completed') {
        if (before <= rows.length) throw stale();
        break;
      }
      if (!i) {
        const receipt = repairResult(id, row.id, 'ffmpeg')?.shotPreview;
        if (receipt?.signature !== expected.signature || receipt.frames !== expected.plan.frames ||
            receipt.rate !== expected.plan.rate || receipt.preview?.type !== 'video/mp4') throw stale();
        preview = receipt.preview;
        continue;
      }
      try { parts.push(directionStep(i-1, repairResult(id, row.id, 'ollama')?.shotDirection)); }
      catch { throw stale(); }
      reports.push({ specialist: row.specialist, answer: row.answer });
    }
    return { id, jobId: rows[0].delivery_id, request, state, preview, reports, parts, failed: rows.some(row => row.run_state === 'failed'),
      prompt: parts.length === shotCrew.length ? shotPrompt(request, parts) : null };
  }

  function prepare(claim, input) {
    const { project_id: projectId, position, mission_id: id } = claim;
    const request = input.shotStudy;
    authority(projectId, request);
    const study = read(projectId, request.renderId, id, position);
    if (!isDeepStrictEqual(request, study.request)) throw stale();
    if (position === 1) {
      if (!isDeepStrictEqual(lookup(projectId, request), input.shotPreview)) throw stale();
    } else {
      if (study.parts.length !== position - 2 || !study.preview) throw stale();
      input.specialistWork.comparison = shotPacket(request, study.parts);
    }
  }

  function recent(projectId, renderId) {
    return db.prepare(`SELECT m.id, m.title, m.state, t.input -> '$.shotStudy.plan' AS plan
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> '$.shotStudy.renderId' = ?
      ORDER BY m.rowid DESC LIMIT 10`).all(projectId, renderId).map(row => ({ ...row, plan: JSON.parse(row.plan) }));
  }

  // A local suggestion cannot authorize generation. One reviewed request maps
  // to one separate provider mission, including under scoped automatic mode.
  function sendDraft(projectId, renderId, id, { requestId, scopeId, fingerprint }, higgsfieldShot, save) {
    return write(() => {
      const current = scope(projectId);
      const study = read(projectId, renderId, id);
      const { plan } = study.request;
      if (!batchIdPattern.test(requestId ?? '') || current?.id !== scopeId ||
        !current?.agents.includes(higgsfieldSpecialist.id) || !current.actions.includes('render') ||
        !study.prompt || fingerprint !== study.preview?.sha256 || higgsfieldShot.existingId ||
        higgsfieldShot.duration !== plan.duration || higgsfieldShot.ratio !== plan.ratio || higgsfieldShot.audio) throw stale();
      const shotSource = { id, renderId, requestId, scopeId, fingerprint, signature: hash(higgsfieldShot) };
      const prior = db.prepare(`SELECT m.id, t.input -> '$.shotSource' AS data FROM mission m
        JOIN mission_task t ON t.mission_id = m.id AND t.position = 1 WHERE m.project_id = ?
        AND t.input ->> '$.shotSource.requestId' = ?`).get(projectId, requestId);
      if (prior) {
        if (!isDeepStrictEqual(JSON.parse(prior.data), shotSource)) throw stale();
        return prior.id;
      }
      return save(projectId, current, higgsfieldShot, shotSource);
    });
  }

  function verifySource(projectId, { shotSource: link, higgsfieldShot }) {
    const study = read(projectId, link.renderId, link.id);
    if (scope(projectId)?.id !== link.scopeId || !study.prompt || link.fingerprint !== study.preview?.sha256 ||
        link.signature !== hash(higgsfieldShot)) throw stale();
  }

  function returns(projectId, id) {
    return db.prepare(`SELECT m.id, m.title, m.state, r.state AS status,
      CASE WHEN r.state = 'completed' THEN r.delivery_id END AS jobId
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      LEFT JOIN mission_run r ON r.task_id = t.id
      WHERE m.project_id = ? AND t.input ->> '$.shotSource.id' = ? ORDER BY m.rowid DESC LIMIT 12`).all(projectId, id);
  }

  return { draft, read, recent, prepare, lookup, sendDraft, verifySource, returns };
}
