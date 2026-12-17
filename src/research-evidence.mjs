import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { engineReference, findSpecialist, specialistTeams } from './specialist-roster.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { compareMeasurements, measuredValues } from './test-measurements.mjs';

const software = new Map(specialistTeams.flatMap(team => team.specialists)
  .filter(role => engineReference(role)?.docs && !engineReference(role).product)
  .map(role => [role.name.replace(/ Specialist$/u, '').toLowerCase(), role]));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sha = value => typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value);
const aliases = new Map([['win32', 'windows'], ['darwin', 'macos'], ['mac', 'macos'], ['osx', 'macos'], ['browser', 'web']]);
const platform = name => aliases.get(name?.toLowerCase()) ?? name?.toLowerCase();
const count = n => Number.isSafeInteger(n) && n >= 0;
const positive = n => count(n) && n > 0;

export function matchesStudy(study, record) {
  if (study.editorChannel && study.editorChannel !== record.editorChannel) return false;
  if (study.roleId !== record.roleId || platform(study.target) !== record.platform ||
      study.engine.toLowerCase() !== record.engine.toLowerCase()) return false;
  if (study.version === record.version) return true;
  // Allow the release name "4.8" for the official 4.8 stable build only.
  // A prerelease, a patch version and a custom binary are separate targets.
  const version = /^(\d+\.\d+(?:\.\d+)?)\.stable\.official\.[a-f0-9]+$/u.exec(record.version);
  return study.engine === 'Godot' && version?.[1] === study.version;
}

// Never parse a human-readable answer for evidence. Only the worker's
// measured fields may cross into another mission. Exclude paths, console
// output, commands, scene names, test names and raw provider responses.
function measurement(provider, action, data, source) {
  if (!data || typeof data !== 'object') return;
  const editor = data.editorCheck ?? data.engineTest;
  const packaged = data.godotPackage ?? data.godotDesktop;
  const portable = data.portableEngine;
  const web = data.browserBuild?.provenance;
  const blender = data.blender;
  if (provider === 'godot' && action === 'test' && data.godotSmoke) {
    const { fixedFps } = data.godotSmoke;
    if (fixedFps !== undefined && (!Number.isSafeInteger(fixedFps) || fixedFps < 1 || fixedFps > 1000)) return;
    return { engine: 'Godot', ...target(data.godotSmoke), kind: 'Headless smoke test', outcome: 'passed',
      ...(fixedFps && { fixedFps }),
      source: data.godotSmoke.replay?.sourceSha256 };
  }
  if (provider === 'godot' && action === 'build' && packaged && ['passed', 'failed'].includes(packaged.outcome)) {
    return { engine: 'Godot', ...target(packaged), kind: 'Package startup check', outcome: packaged.outcome,
      source: packaged.candidateSha256 ?? packaged.sourceSha256 };
  }
  if (provider === 'godot' && action === 'build' && web?.tool === 'godot') {
    return { engine: 'Godot', version: web.version, platform: 'web', kind: 'Web export', outcome: 'built', source: web.sourceSha256 };
  }
  if (['unity', 'unreal'].includes(provider) && action === 'test' && editor?.engine === provider &&
      ['passed', 'failed'].includes(editor.outcome) && count(editor.passed) && count(editor.failed) &&
      (editor.outcome === 'failed' ? editor.failed > 0 : editor.failed === 0 && editor.passed > 0)) {
    return { engine: provider, ...target(editor), kind: 'Editor test', outcome: editor.outcome,
      passed: editor.passed, failed: editor.failed, source: editor.candidateSha256 ?? editor.sourceSha256,
      artifact: editor.sha256, suite: editor.testsSha256 };
  }
  if (['portable-engine', 'network-build'].includes(provider) && portable?.kind === 'portable-engine' &&
      portable.action === action && ['test', 'build'].includes(action)) {
    return { engine: portable.engine, ...target(portable), source: portable.inputs?.sha256,
      kind: action === 'test' ? 'Pipeline test' : 'Package build', outcome: action === 'test' ? 'passed' : 'built' };
  }
  if (provider === 'blender' && action === 'render' && blender && sha(data.preview?.sha256) && positive(blender.frames) &&
      count(blender.startFrame) && count(blender.endFrame) && blender.endFrame - blender.startFrame + 1 === blender.frames &&
      positive(data.width) && positive(data.height) && Number.isFinite(blender.fps) && blender.fps > 0) {
    return { engine: 'Blender', ...target(blender), kind: 'Camera render', outcome: 'rendered',
      start: blender.startFrame, end: blender.endFrame, frames: blender.frames, fps: blender.fps,
      width: data.width, height: data.height, source, artifact: data.preview.sha256 };
  }
  if (provider === 'blender-model' && action === 'build' && blender && sha(data.snapshot?.sha256) && count(blender.meshes) && count(blender.triangles)) {
    return { engine: 'Blender', ...target(blender), kind: 'Model export', outcome: 'exported',
      meshes: blender.meshes, triangles: blender.triangles, source: data.source?.sha256, artifact: data.snapshot.sha256 };
  }
}

function target({ version, platform, engine, editorChannel, unrealDesktop, editorTest }) {
  const channel = engine === 'unreal' ? editorChannel : engine === 'Unreal' ? (unrealDesktop ?? editorTest)?.editorChannel : undefined;
  return { version, platform, ...(['stable', 'preview'].includes(channel) && { editorChannel: channel }) };
}

export function measuredRun({ id, missionId, created, provider, action, result, source }) {
  const data = JSON.parse(result);
  const facts = measurement(provider, action, data, source ?? undefined);
  if (!facts || [facts.version, facts.engine, facts.platform].some(value =>
    typeof value !== 'string' || !value.trim() || value.length > 80 || /[\p{C}\\/]/u.test(value))) return;
  const role = facts.engine === 'Blender' && ['blender', 'blender-model'].includes(provider)
    ? findSpecialist(provider === 'blender' ? 'blender-camera-and-shots-specialist' : 'blender-build-specialist')
    : software.get(facts.engine.toLowerCase()) ?? findSpecialist('custom-engine-specialist');
  facts.platform = platform(facts.platform);
  const metrics = action === 'test' && ['portable-engine', 'godot'].includes(provider) && measuredValues(data.testMeasurements);
  if (metrics?.length) facts.metrics = metrics;
  if (role.id !== 'custom-engine-specialist') facts.engine = engineReference(role).product ?? role.name.replace(/ Specialist$/u, '');
  for (const key of ['source', 'artifact', 'suite']) if (!sha(facts[key])) delete facts[key];
  const record = { id, missionId, created, roleId: role.id, ...facts };
  return { ...record, key: id + '.' + digest(record) };
}

export function runLabel(record) {
  const { kind, outcome, passed, failed, start, end, fps, width, height, meshes, triangles } = record;
  return kind + ' · ' + outcome + (passed !== undefined ? ' · ' + passed + ' passed, ' + failed + ' failed'
    : start !== undefined ? ' · frames ' + start + '–' + end + ' at ' + fps + ' fps · ' + width + '×' + height
    : meshes !== undefined ? ' · ' + meshes + ' meshes, ' + triangles + ' triangles' : '') +
    (record.editorChannel ? ' · ' + record.editorChannel + ' target' : '') +
    (record.fixedFps ? ' · simulated at ' + record.fixedFps + ' fps' : '');
}

export function changes(before, after) {
  if (!before) return;
  const same = (a, b) => a && b ? (a === b ? 'same' : 'different') : 'unknown';
  const metrics = before.fixedFps === after.fixedFps ? compareMeasurements(before.metrics ?? [], after.metrics ?? []) : [];
  return { source: same(before.source, after.source), output: same(before.artifact, after.artifact),
    tests: same(before.suite, after.suite), version: before.editorChannel === after.editorChannel ? same(before.version, after.version) : 'different',
    ...(metrics.length && { metrics }) };
}

export function researchRecords(db) {
  const query = (filter, ...args) => db.prepare(
    "SELECT j.id, m.id AS missionId, j.created_at AS created, j.provider, j.action, j.result, " +
    "t.input ->> '$.blenderShot.source.sha256' AS source FROM mission m JOIN mission_task t ON t.mission_id = m.id " +
    "JOIN mission_run r ON r.task_id = t.id JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id " +
    "WHERE m.project_id = ? AND r.state = 'completed' AND j.status = 'completed' AND j.result IS NOT NULL " +
    "AND j.provider IN ('godot','unity','unreal','portable-engine','network-build','blender','blender-model') " +
    "AND " + filter + " ORDER BY j.created_at DESC, j.rowid DESC LIMIT 80").iterate(...args);

  function records(projectId, study, missionId) {
    const results = [];
    for (const row of missionId ? query('m.id = ?', projectId, missionId) : query('1', projectId)) {
      const record = measuredRun(row);
      if (record && (!study || matchesStudy(study, record))) results.push(record);
      if (results.length >= 12) break;
    }
    return results;
  }

  function get(projectId, key, study) {
    if (typeof key === 'string' && /^[a-f0-9]{64}\.[a-f0-9]{64}$/u.test(key)) {
      for (const row of query('j.id = ?', projectId, key.slice(0, 64))) {
        const record = measuredRun(row);
        if (record?.key === key && (!study || matchesStudy(study, record))) return record;
      }
    }
    throw new StudioError('Choose a saved result from this project, specialist, version and platform.', 409);
  }

  function trialResults(projectId, run, before, frame) {
    const attempts = db.prepare(`SELECT r.delivery_id, t.input ->> '$.researchTrial.action' AS action,
      parent.input ->> '$.engineResearch.review.run.key' AS original,
      coalesce(parent.input ->> '$.engineResearch.review.frame', parent.input ->> '$.engineResearch.review.run.start') AS frame,
      j.result -> '$.blender' AS camera FROM mission m JOIN mission_task t ON t.mission_id = m.id
      JOIN mission previous ON previous.id = t.input ->> '$.researchTrial.reviewId' AND previous.project_id = m.project_id
      JOIN mission_task parent ON parent.mission_id = previous.id AND parent.position = 1
      LEFT JOIN mission_run r ON r.task_id = t.id LEFT JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id
      WHERE m.project_id = ? AND m.id = ? ORDER BY t.position`).all(projectId, run.missionId);
    const replay = attempts[0]?.action === 'repeat';
    const all = records(projectId, undefined, run.missionId);
    if (!before || attempts.length !== (replay ? 3 : 1) || attempts.at(-1).delivery_id !== run.id ||
        attempts.some(a => a.action !== attempts[0].action || a.original !== before.key || (a.frame ?? undefined) !== frame) ||
        all.length !== attempts.length || all.some(item => item.source !== before.source || item.suite !== before.suite ||
          item.kind !== before.kind || item.version !== before.version || item.editorChannel !== before.editorChannel || item.roleId !== before.roleId ||
          item.fixedFps !== before.fixedFps || item.platform !== before.platform || item.engine !== before.engine)) {
      throw new StudioError('Bring the whole finished trial and its original result back to the crew.', 409);
    }
    if (replay) return { repeats: attempts.map(a => all.find(item => item.id === a.delivery_id)) };
    const camera = JSON.parse(attempts[0].camera);
    const offset = frame - run.start;
    return { lens: { originalMm: camera.lensTrial.original[offset], trialMm: camera.lenses[offset],
      percent: camera.lensTrial.percent } };
  }

  function selection(projectId, study, fields) {
    const run = get(projectId, fields.run, study);
    const before = fields.before && get(projectId, fields.before, study ?? { ...run, target: run.platform });
    if (before && (before.kind !== run.kind || before.id === run.id || before.created >= run.created ||
        before.fixedFps !== run.fixedFps || before.version !== run.version || before.editorChannel !== run.editorChannel)) {
      throw new StudioError('Choose an earlier result of the same kind for comparison.', 409);
    }
    const frame = fields.frame ? Number(fields.frame) : undefined;
    if (frame !== undefined && (run.kind !== 'Camera render' || !Number.isSafeInteger(frame) ||
        String(frame) !== fields.frame || frame < run.start || frame > run.end)) {
      throw new StudioError('Mark a frame within the selected render.', 409);
    }
    return { run, ...(before && { before }), ...(frame !== undefined && { frame }),
      ...(fields.trial && { trial: trialResults(projectId, run, before, frame) }),
      observation: required(fields.observation, 'What you noticed', 500) };
  }

  function verify(projectId, study, saved) {
    const selected = selection(projectId, study, { ...saved, run: saved.run.key, before: saved.before?.key, frame: saved.frame?.toString() });
    if (!isDeepStrictEqual(selected, saved)) throw new StudioError('Review the saved measurements again.', 409);
  }
  return { records, get, selection, verify };
}
