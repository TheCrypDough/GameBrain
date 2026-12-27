import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { readFilmDocument, readPlayableFilm } from './playable-film-teaser.mjs';
import { filmWaitLimit, validateFilm } from './playable-film.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { copyAsset, webBuildFingerprint } from './web-build.mjs';

export const filmOutcomeSchema = `
  CREATE TABLE film_outcome_note (
    brief_id TEXT PRIMARY KEY REFERENCES canvas_note(brief_id),
    outcome TEXT NOT NULL CHECK(json_valid(outcome))
  ) STRICT;
  CREATE TABLE film_outcome_comparison (
    comparison_id TEXT PRIMARY KEY REFERENCES revision_comparison(id),
    brief_id TEXT NOT NULL REFERENCES film_outcome_note(brief_id),
    candidate TEXT NOT NULL CHECK(json_valid(candidate))
  ) STRICT;
  CREATE INDEX film_outcome_pairs ON film_outcome_comparison(brief_id);
  PRAGMA user_version = 79;
`;

export const outcomeTeams = {
  edit: { label: 'Picture and edit', roles: ['film-director', 'editor'],
    question: 'Which image or cut would make the consequence clearer? Propose one edit and explain what to watch for when comparing both versions.' },
  timing: { label: 'Choice and timing', roles: ['gameplay-designer', 'playability-specialist'],
    question: 'Does the timing give the viewer a fair choice? Propose a change and a replay check for the chosen action and for doing nothing.' },
  sound: { label: 'Sound and dialogue', roles: ['sound-effects-designer', 'editor'],
    question: 'Compare a cue on the first frame with one that arrives later. Keep picture and controls fixed. Explain what to listen for.' }
};

export function outcomeQuestion(team, ref, delay = '0.200') {
  let question = outcomeTeams[team].question;
  let cueDelay;
  if (team === 'sound') {
    if (!/^\d{1,4}(?:\.\d{1,3})?$/u.test(delay) || Number(delay) <= 0 || Number(delay) > 3600) {
      throw new StudioError('Enter a positive sound delay in seconds with up to three decimal places.');
    }
    cueDelay = Number(delay).toFixed(3);
    question += ' Play the SAME audible cue twice, at 0.000 seconds and ' + cueDelay +
      ' seconds in separate versions. Zero means immediate sound at full level on the first frame of the outcome clip. Both versions contain the cue.';
  }
  return { question: question + ' ' + reviewConstraint(ref), cueDelay };
}

export function reviewConstraint(ref) {
  return ref.trigger === 'wait'
    ? 'Keep the automatic path. The viewer must be able to do nothing and reach the same outcome. Test it without touching the controls.'
    : 'Keep the active choice. The viewer must be able to select this action and reach the same outcome. Test by selecting it.';
}

// Extract the branches from the hashed revision. Scene IDs are local to a
// player. A button and its timeout can reach identical footage by different means.
export async function savedFilmPaths(build, webBuilds) {
  const film = await readPlayableFilm(build, webBuilds);
  return { opening: film.opening, paths: pathsFromFilm(build, film) };
}

export async function filmOutcomes(build, webBuilds) {
  return (await savedFilmPaths(build, webBuilds)).paths;
}

export async function filmPractice(build, webBuilds) {
  const { opening, paths } = await savedFilmPaths(build, webBuilds);
  const references = [...paths.values()].map(path => path.reference);
  // Start with the opening, even when the creator put it later in the editor.
  return references.sort((a, b) => Number(b.fromId === opening) - Number(a.fromId === opening));
}

function pathsFromFilm(build, film) {
  const manifest = webBuildFingerprint(build);
  const scenes = new Map();
  const invalid = () => new StudioError('This saved film has an unreadable path or missing clip.', 409);
  for (const scene of film.scenes) {
    if (!/^s(?:[1-9]|1[0-6])$/u.test(scene?.id) || scenes.has(scene.id) || !Array.isArray(scene.choices) ||
        !/^media\/[a-f0-9-]{36}\.mp4$/u.test(scene.clip)) throw invalid();
    const clip = build.files.find(file => file.path === scene.clip);
    if (!clip?.bytes) throw invalid();
    const captions = scene.captions;
    if (captions && (!/^media\/[a-f0-9]{64}\.vtt$/u.test(captions.path) ||
        !build.files.some(file => file.path === captions.path))) throw invalid();
    scenes.set(scene.id, { label: required(scene.label, 'Scene', 100), clip: scene.clip, sha256: clip.sha256,
      ...(captions && { captions: { path: captions.path, language: captions.language, label: captions.label } }) });
  }
  const paths = new Map();
  for (const scene of film.scenes) {
    for (const choice of scene.choices) {
      const from = scenes.get(scene.id);
      const to = scenes.get(choice?.next);
      const key = scene.id + '-' + choice?.next;
      if (!to || paths.has(key)) throw invalid();
      const timing = scene.timing;
      const reference = { manifest, key, fromId: scene.id, from: from.label, action: required(choice.label, 'Action', 100),
        toId: choice.next, to: to.label, sha256: to.sha256, trigger: 'button',
        ...(timing && { mode: timing.mode, seconds: timing.seconds }) };
      paths.set(key, { reference, from, to });
      if (timing?.next === choice.next) {
        const wait = key + '-wait';
        paths.set(wait, { reference: { ...reference, key: wait, trigger: 'wait' }, from, to });
      }
    }
  }
  if (!paths.size) throw invalid();
  return paths;
}

export function selectedOutcome(paths, key, manifest) {
  const path = paths.get(key);
  if (!path || path.reference.manifest !== manifest) throw new StudioError('Reopen the exact saved film and choose a path.', 409);
  return path;
}

export function outcomeLabel(ref) {
  const cue = ref.trigger === 'wait' ? 'No input · ' + ref.action : 'Choose “' + ref.action + '”';
  return (ref.fromId + ' · ' + ref.from + ' → ' + cue + ' → ' + ref.toId + ' · ' + ref.to).replace(/\s+/gu, ' ');
}

export function outcomeTiming(ref) {
  if (!ref.mode) return 'The last frame holds until the viewer chooses.';
  return ref.mode === 'during' ? `Choices appear in the last ${ref.seconds} seconds. The cut follows playback.` :
    `The last frame holds for up to ${ref.seconds} seconds. A choice cuts immediately.`;
}

export function outcomeBrief(reference, text) {
  return outcomeLabel(reference) + '\n' + outcomeTiming(reference) + '\n' + required(text, 'What you noticed', 900);
}

export const filmObservation = note => note.body.split('\n').slice(3).join('\n');

export function filmNote(store, projectId, noteId, revisionId) {
  const note = store.canvasNote(projectId, noteId);
  if (!note?.filmOutcome || (revisionId && note.revision_id !== revisionId)) {
    throw new StudioError('Choose a saved outcome note on this film.', 404);
  }
  return note;
}

export async function outcomePaths(store, webBuilds, projectId, revisionId) {
  if (!webBuilds) throw new StudioError('Playable film storage is unavailable on this host.', 409);
  const { label, build } = store.revisionWebBuild(projectId, revisionId);
  return { revisionId, label, build, paths: await filmOutcomes(build, webBuilds) };
}

export function recordedOutcome(paths, reference) {
  const saved = selectedOutcome(paths, reference.key, reference.manifest);
  if (!isDeepStrictEqual(reference, saved.reference)) {
    throw new StudioError('This path differs from the recorded film outcome.', 409);
  }
  return saved;
}

// The same note and hold always reopen one comparison, even after a refresh.
// This identity stays in Studio and never becomes part of the playable files.
export function holdComparisonId(note, seconds) {
  const { manifest, key } = note.filmOutcome;
  const signature = ['film-hold-v1', note.brief_id, note.revision_id, manifest, key, seconds];
  return createHash('sha256').update(JSON.stringify(signature)).digest('hex').slice(0, 32)
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
}

export function holdRequest(note, fields) {
  const ref = note.filmOutcome;
  if (!ref.mode || fields.route !== ref.key || fields.manifest !== ref.manifest ||
      fields.noteId !== note.brief_id || Object.keys(fields).some(key =>
        !['intent', 'route', 'manifest', 'noteId', 'seconds'].includes(key))) {
    throw new StudioError('Reopen the saved note on the timed choice.', 409);
  }
  const seconds = Number(fields.seconds);
  if (!/^[1-9]\d?$/u.test(fields.seconds ?? '') || seconds < 2 || seconds > filmWaitLimit) {
    throw new StudioError(`Choose a hold from 2 to ${filmWaitLimit} whole seconds.`);
  }
  if (ref.mode === 'after' && seconds === ref.seconds) throw new StudioError('Choose a different hold for the copy.');
  return { id: holdComparisonId(note, seconds), seconds };
}

// Copy the verified screening itself. Never rebuild from the mutable draft,
// replace the player script or forward private notes or old assembly receipts.
export async function assembleHold(original, webBuilds, ref, seconds, save) {
  const { build } = original;
  const { film, serialize } = await readFilmDocument(build, webBuilds);
  recordedOutcome(pathsFromFilm(build, film), ref);
  const scene = film.scenes.find(item => item.id === ref.fromId);
  if (!scene?.timing) throw new StudioError('Choose a scene with a countdown.', 409);
  scene.timing = { ...scene.timing, mode: 'after', seconds };
  validateFilm({ ...film, scenes: film.scenes.map(item => ({ ...item, renderId: item.clip })) });
  const files = build.files.map(file => file.path === 'index.html'
    ? { path: file.path, content: serialize() } : copyAsset(webBuilds, build, file));
  const { title, scenes, sourceRenders } = build.playableFilm;
  return webBuilds.assemble(files, async assembled => {
    const copy = { ...assembled, playableFilm: { title, scenes, sourceRenders } };
    const { reference } = recordedOutcome(await filmOutcomes(copy, webBuilds),
      { ...ref, manifest: webBuildFingerprint(copy), mode: 'after', seconds });
    return save(copy, reference);
  });
}

// Start from the actual player. The current draft may have changed, and
// multiple scenes may share the same preview. Replace only the named scene.
export async function outcomeEdit(build, webBuilds, reference, replacement, getRender) {
  const film = await readPlayableFilm(build, webBuilds);
  const originals = new Map(build.playableFilm.sourceRenders.map(id => {
    const render = getRender(id);
    return ['media/' + render.preview.id + '.mp4', render];
  }));
  const renders = new Map();
  const scenes = film.scenes.map(({ clip, captions, ...scene }) => {
    const original = originals.get(clip);
    const file = build.files.find(entry => entry.path === clip);
    const track = original?.captions;
    if (!original || original.preview.sha256 !== file?.sha256 || Boolean(track) !== Boolean(captions) ||
        (track && (captions.path !== 'media/' + track.sha256 + '.vtt' ||
          captions.label !== track.label || captions.language !== track.language))) {
      throw new StudioError('Restore the exact scene renders and captions before editing this movie.', 409);
    }
    const render = scene.id === reference.toId ? replacement : original;
    renders.set(render.id, render);
    return { ...scene, renderId: render.id };
  });
  const graph = { title: film.title, opening: film.opening, scenes };
  validateFilm(graph);
  return { graph, renders };
}
