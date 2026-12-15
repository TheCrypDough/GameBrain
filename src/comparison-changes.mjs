import { isDeepStrictEqual } from 'node:util';
import { filmPreview, timelineKey } from './film-feedback.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { courierTargets } from './sky-courier.mjs';

// A file delta is useful even for imported games. It says nothing about
// which mechanic changed. Only a direct, completed edit can supply a patch.
export function fileChanges(before, after) {
  const old = new Map(before.map(file => [file.path, file.sha256]));
  let added = 0, changed = 0;
  for (const file of after) {
    if (!old.has(file.path)) added++;
    else if (old.get(file.path) !== file.sha256) changed++;
    old.delete(file.path);
  }
  const removed = old.size;
  if (!added && !changed && !removed) return 'Both builds contain the same files with the same contents.';
  const counts = [changed && changed + ' changed', added && added + ' added', removed && removed + ' removed'];
  return 'Game files from original to revision · ' + counts.filter(Boolean).join(', ') + '.';
}

function gameChanges(db, projectId, pair, [before, after]) {
  const files = fileChanges(before.files, after.files);
  const changes = { lines: [files] };
  const edit = after.modelTrial?.edit;
  if (edit?.revisionId !== pair.baseline_id || before.files.length !== 1 || after.files.length !== 1 ||
      edit.sourceSha256 !== before.files[0].sha256 || edit.sourceSha256 === after.files[0].sha256) return changes;
  const row = db.prepare(`SELECT j.result -> '$.prototypeChange' AS patch
    FROM revision v JOIN mission_task t ON t.mission_id = v.mission_id
    JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
    JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.status = 'completed'
    WHERE v.project_id = ? AND v.id = ? AND t.input ->> '$.prototype.revisionId' = v.id
      AND t.input ->> '$.prototype.sourceId' = ? AND j.result ->> '$.browserBuild.id' = ?`)
    .get(projectId, pair.candidate_id, pair.baseline_id, after.id);
  const patch = row && JSON.parse(row.patch);
  if (patch?.file?.sha256 !== edit.sourceSha256 || patch.resultHash !== after.files[0].sha256 ||
      typeof patch.before !== 'string' || typeof patch.after !== 'string') return changes;
  const targets = { ...courierTargets, code: 'Game code', objective: 'Objective', theme: 'Illustration theme' };
  const decision = /^(clue|turn)([1-9]\d?)$/u.exec(edit.target);
  const name = decision ? 'Decision ' + decision[2] + (decision[1] === 'clue' ? ' clue' : '') :
    Object.hasOwn(targets, edit.target) ? targets[edit.target] : 'Game source';
  return { lines: [name + ' changed in the saved edit.', files],
    patch: { before: patch.before, after: patch.after } };
}

const cueName = kind => kind === 'music' ? 'Music' : 'Sound effect';
const audioSettings = cue => [cue.start_ms, cue.end_ms, cue.level, cue.fade_in_ms, cue.fade_out_ms];
const clips = recipe => recipe.clips.map(clip => [clip.sha256, clip.start_ms, clip.end_ms]);
const cueKey = cue => cue.kind + '/' + cue.sha256;

function renderSettings(recipe) {
  const track = recipe.audioCues ?? [];
  const count = (n, label) => n && n + ' ' + label + (n === 1 ? '' : 's');
  const summary = [count(recipe.clips.length, 'picture clip'),
    count(track.filter(cue => cue.kind === 'effect').length, 'sound effect'),
    count(track.filter(cue => cue.kind === 'music').length, 'music cue'),
    recipe.narration?.sha256 && 'narration', recipe.captions?.sha256 && 'captions'].filter(Boolean).join(' · ');
  // A replay button names a scheduled start on this render alone. Collapse
  // simultaneous starts of one kind and skip repeated uses of a recording.
  const cues = track.filter(cue => track.filter(other => cueKey(cue) === cueKey(other)).length === 1)
    .sort((a, b) => a.at_ms - b.at_ms)
    .filter((cue, i, all) => i === all.findIndex(other => other.kind === cue.kind && other.at_ms === cue.at_ms))
    .slice(0, 6).map(cue => ({ kind: cue.kind, atMs: cue.at_ms }));
  return { summary, cues };
}

// A copied timeline assigns new placement IDs. Never pair repeated uses
// of an audio recording by their order, filename or the nearest start time.
export function renderChanges(before, after) {
  const recipes = [before, after];
  if (!recipes.every(recipe => recipe?.clips?.length && recipe.clips.every(clip => clip.sha256 &&
      Number.isInteger(clip.start_ms) && Number.isInteger(clip.end_ms) && clip.end_ms > clip.start_ms) &&
      (recipe.audioCues ?? []).every(cue => cue.sha256 && ['music', 'effect'].includes(cue.kind) &&
        audioSettings(cue).every(Number.isInteger) && Number.isInteger(cue.at_ms) && cue.at_ms >= 0))) return;
  const lines = [], moves = [], facts = [];
  function record(line, fact = line) {
    lines.push(line);
    facts.push(fact);
  }
  const tracks = recipes.map(recipe => recipe.audioCues ?? []);
  const keys = new Set(tracks.flat().map(cueKey));
  for (const key of keys) {
    const [a, b] = tracks.map(track => track.filter(cue => cueKey(cue) === key));
    const kind = (a[0] ?? b[0]).kind;
    const name = cueName(kind);
    if (a.length !== 1 || b.length !== 1) {
      if (!a.length || !b.length) record(name + ' placements ' + (a.length ? 'removed from' : 'added to') + ' the revision · ' + (a.length || b.length) + '.');
      else {
        const settings = list => list.map(cue => JSON.stringify([cue.at_ms, ...audioSettings(cue)])).sort();
        if (!isDeepStrictEqual(settings(a), settings(b))) record(name + ' placements differ. This recording occurs more than once.');
      }
      continue;
    }
    const [from, to] = [a[0], b[0]];
    if (from.at_ms !== to.at_ms) moves.push({ name, starts: [from.at_ms, to.at_ms] });
    if (from.level !== to.level) record(name + ' level · ' + from.level + '% → ' + to.level + '%.', name + ' level differs.');
    if (from.start_ms !== to.start_ms || from.end_ms !== to.end_ms) record(name + ' trim changed.');
    if (from.fade_in_ms !== to.fade_in_ms || from.fade_out_ms !== to.fade_out_ms) record(name + ' fades changed.');
  }
  if (before.format !== after.format) record('Picture format changed.');
  if (before.narration?.sha256 !== after.narration?.sha256) record('Narration source changed.');
  if (before.captions?.sha256 !== after.captions?.sha256) record('Caption track changed.');
  const same = isDeepStrictEqual(clips(before), clips(after));
  record(same ? 'Same picture sources, order and trims.' : 'Picture sources, order or trims differ.');
  return { lines, moves, facts, renders: recipes.map(renderSettings) };
}

// The UI may show two times and a code patch. The crew gets a bounded,
// qualitative view relative to its selected side, without either payload.
export function selectedChanges(changes, index) {
  if (!changes) return;
  const moves = (changes.moves ?? []).map(({ name, starts }) => name + ' starts ' +
    (starts[index] > starts[1 - index] ? 'later' : 'earlier') + ' in the selected version.');
  return [...new Set([...moves, ...(changes.facts ?? changes.lines)])].slice(0, 5);
}

// Manual exports and team screenings both retain the exact manifest and
// source renders. Two different preview IDs can contain identical bytes.
// Without a unique match we cannot attribute a mix to the chosen path.
export function outcomeClip(build, path) {
  if (!build?.playableFilm || webBuildFingerprint(build) !== path.manifest) return;
  const clips = build.files.filter(file => file.sha256 === path.sha256 && /^media\/[^/]+\.mp4$/u.test(file.path));
  if (clips.length === 1) return clips[0].path;
}

function recipeFor(db, projectId, id, build, path) {
  const source = path ? undefined : filmPreview(db, projectId, id);
  const clip = path ? outcomeClip(build, path) : source?.render && 'media/' + source.id + '.mp4';
  if (!clip) return;
  const ids = path ? build.playableFilm.sourceRenders : [source.render.id];
  const rows = db.prepare(`SELECT j.input FROM local_job j JOIN mission_task t ON t.id = j.task_id
    JOIN mission m ON m.id = t.mission_id JOIN mission_run r ON r.task_id = t.id AND r.delivery_id = j.id
    WHERE m.project_id = ? AND j.id IN (SELECT value FROM json_each(?))
      AND j.provider = 'ffmpeg' AND j.action = 'render' AND j.status = 'completed' AND r.state = 'completed'
      AND j.result ->> '$.preview.sha256' = ? AND 'media/' || (j.result ->> '$.preview.id') || '.mp4' = ?`)
    .all(projectId, JSON.stringify(ids), path?.sha256 ?? source.sha256, clip);
  if (rows.length !== 1) return;
  const recipe = JSON.parse(rows[0].input);
  if (recipe && (recipe.cutId || recipe.editRender) && !recipe.narratedCut && !recipe.promo) return recipe;
}

export function comparisonChanges(db, projectId, pair, experiment, paths) {
  const ids = [pair.baseline_id, pair.candidate_id];
  const revision = db.prepare(`SELECT w.build, p.id AS preview FROM revision v
    LEFT JOIN revision_web_build w ON w.revision_id = v.id LEFT JOIN revision_preview p ON p.revision_id = v.id
    WHERE v.project_id = ? AND v.id = ?`);
  const rows = ids.map(id => revision.get(projectId, id));
  if (!rows.every(Boolean) || experiment.revisionId !== ids[0]) return;
  const builds = rows.map(row => row.build && JSON.parse(row.build));
  if (experiment.kind === 'game' && experiment.source === 'web' && builds.every(build => build && !build.playableFilm)) {
    return gameChanges(db, projectId, pair, builds);
  }
  if (experiment.path) {
    if (paths?.length !== 2 || !paths.every(Boolean)) return;
  } else if (paths || experiment.source !== 'preview' || !rows.every(row => row.preview)) return;
  const [before, after] = ids.map((id, i) => recipeFor(db, projectId, id, builds[i], paths?.[i]));
  const changes = renderChanges(before, after);
  // A listening test compares a single movement. A different trim, another
  // move, or an ambiguous recording needs the general comparison instead.
  if (after?.timingMissionId && changes?.moves.length === 1 && changes.lines.length === 1 &&
      isDeepStrictEqual(clips(before), clips(after))) {
    const [from, to] = changes.moves[0].starts;
    const reply = db.prepare(`SELECT t.specialist, j.answer, t.mission_id AS missionId
      FROM mission m JOIN mission_task lead ON lead.mission_id = m.id AND lead.position = 1
      JOIN mission_task t ON t.mission_id = m.id AND t.input ->> '$.specialistWork.roleId' = 'sound-effects-designer'
      JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
      JOIN local_job j ON j.task_id = t.id AND j.id = r.delivery_id AND j.status = 'completed' AND j.answer = r.answer
      WHERE m.project_id = ? AND m.id = ? AND lead.input ->> '$.canvasQuestion.cueEdit.cutId' = ?
        AND lead.input ->> '$.canvasQuestion.cueEdit.noteId' = ? AND lead.input ->> '$.canvasQuestion.cueEdit.revisionId' = ?
        AND lead.input ->> '$.canvasQuestion.cueEdit.result' = ? AND lead.input ->> '$.canvasQuestion.cueEdit.from' = ?
        AND lead.input ->> '$.canvasQuestion.cueEdit.to' = ?`)
      .get(projectId, after.timingMissionId, after.cutId, experiment.noteId, ids[0], timelineKey(after), from, to);
    if (reply) changes.listening = reply;
  }
  return changes;
}
