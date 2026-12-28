import { readFile } from 'node:fs/promises';
import { blenderSpecialist } from '../blender-runner.mjs';
import { choice, StudioError } from '../studio-fields.mjs';
import { buildPortrait } from './render.mjs';
import { castingRoom } from './audition.mjs';
import { characterStudio } from './page.mjs';
import { mouthMarks } from './cues.mjs';
import { rehearsal } from './rehearsal.mjs';
import { comparisonFile } from './comparison.mjs';
import { spareModules } from './spare.mjs';

const modules = new Map([
  ...spareModules.map(name => ['/cast/' + name, new URL(name, import.meta.url)]),
  ...['board.css','board.mjs','panel-crop.mjs','gust.css','gust-return.css','gust-note.mjs','input-note.mjs','send-stage-note.mjs','input-look.css','input-look.mjs','gust-stage.mjs','gust-clock.mjs','gust-player.mjs','gust-motion.mjs','gust-sound.mjs','oilskin.mjs','blocking.mjs','set.mjs']
    .map(name => ['/cast/' + name, new URL(name, import.meta.url)]),
  ['/cast/vendor/three.module.js', new URL('./three.module.js', import.meta.resolve('three'))],
  ['/cast/vendor/three.core.js', new URL('./three.core.js', import.meta.resolve('three'))],
  ['/cast/recordings.mjs', new URL('./recordings.mjs', import.meta.url)],
  ['/cast/stage.mjs', new URL('./stage.mjs', import.meta.url)],
  ['/cast/cues.mjs', new URL('./cues.mjs', import.meta.url)],
  ['/cast/model.mjs', new URL('./model.mjs', import.meta.url)],
  ['/cast/look.mjs', new URL('./look.mjs', import.meta.url)],
  ['/cast/fflate.module.js', new URL(import.meta.resolve('three/addons/libs/fflate.module.js'))],
  ['/cast/three.module.js', new URL('./three.module.js', import.meta.resolve('three'))],
  ['/cast/three.core.js', new URL('./three.core.js', import.meta.resolve('three'))]
]);

export function castModule(path) {
  if(path==='/cast/GLTFExporter.js'){
    // Resolve the single bare import against the same pinned Three build
    // as the Studio viewport, without an inline import map or CDN.
    const file=import.meta.resolve('three/addons/exporters/GLTFExporter.js');
    return readFile(new URL(file),'utf8').then(source=>source.replace("} from 'three';","} from './three.module.js';"));
  }
  const module = modules.get(path);
  return module && readFile(module);
}

async function checkTiming({ projectId, fields, store: { designs }, runner, authorize }) {
  const voice = designs.voice(projectId, fields.voiceId);
  if (!voice || !runner.measureVoice) throw new StudioError('Choose a pinned voice with FFmpeg configured.', 409);
  const levels = await runner.measureVoice(voice);
  authorize();
  designs.voice(projectId, fields.voiceId);
  return { levels, marks: mouthMarks(levels, voice.articulation) };
}

export async function openPortrait({ projectId, cardId, operation, fields, query, store, runner, libraryFiles, authorize }) {
  const { designs, missions, content } = store;
  const card = designs.card(projectId, cardId);
  if (!fields) {
    if (operation) throw new StudioError('Open Character studio to make this change.', 405);
    const history = designs.history(projectId, cardId);
    const saved = query.has('take') ? designs.get(projectId, cardId, query.get('take')) : null;
    const manual = query.get('write') === '1' && !saved?.settings.conversation &&
      (!saved || saved.card_version === card.version);
    const opening = manual && missions.casting.source(projectId, cardId).greeting;
    const review = query.has('review') && missions.syncReviews.resultFor(projectId, cardId, saved?.id, query.get('review'));
    return { page: characterStudio({ projectId, card, history, saved, voices: content.filmScores(projectId),
      scope: missions.scope(projectId), runner, opening, mark:query.get('mark'), review }) };
  }
  if (operation === 'sync') {
    if (!runner.validateTask || !await runner.localTextReady?.()) {
      throw new StudioError('Start a local text model to ask the timing team.', 409);
    }
    authorize();
    return { mission: missions.syncReviews.draft(projectId, cardId, fields, (task, input) => runner.validateTask(task, input)) };
  }
  if (operation === 'timing') return checkTiming({ projectId, fields, store, runner, authorize });
  if (operation === 'godot') {
    return { rehearsal: await rehearsal({ projectId, cardId, fields, store, runner, libraryFiles, authorize }) };
  }
  if (operation === 'comparison') {
    return { comparison: await comparisonFile({ projectId, cardId, fields, store, runner, libraryFiles, authorize }) };
  }
  if (operation === 'screen') {
    authorize();
    const { take, camera, format, requestId, scopeId } = fields;
    const saved = designs.get(projectId, cardId, take ?? '');
    if (!saved.hasScene || !runner.portraitScene) throw new StudioError('Select a pinned character scene with Blender available.', 409);
    choice(camera, { Close: 1, Portrait: 1, Profile: 1 }, 'camera');
    const shot = content.blenderShot(projectId, { camera, format, versionId: saved.scene_id,
      title: saved.settings.name + ' · Screen test', scene: 'Night watch', startFrame: '1', endFrame: '96' });
    shot.screenTest = { take, requestId, scopeId };
    runner.validateTask({ agentId: blenderSpecialist.id, action: 'render' }, { blenderShot: shot });
    return { mission: missions.draftBlenderShot(projectId, shot) };
  }
  return saveDesign({ projectId, cardId, fields, store, runner, libraryFiles, authorize });
}

async function saveDesign({ projectId, cardId, fields, store, runner, libraryFiles, authorize, casting }) {
  const { designs, missions } = store;
  const original = designs.prepare(projectId, cardId, fields, casting);
  function verify() {
    authorize();
    if (!original.plan.blender) return;
    const scope = missions.scope(projectId);
    if (!scope || scope.id !== fields.scopeId || !scope.actions.includes('render') ||
        !scope.agents.includes(blenderSpecialist.id) || !runner.portraitScene) {
      throw new StudioError('Reopen the character and check Blender render access in Missions.', 409);
    }
  }
  function retain(result) {
    verify();
    return designs.retain(projectId, cardId, fields, original, result, casting);
  }
  verify();
  return original.previous ? retain() : buildPortrait(original, { runner, libraryFiles }, retain);
}

export async function openCasting({ projectId, id, operation, fields, query, store, runner, libraryFiles, authorize }) {
  const { missions, content } = store;
  const { casting } = missions;
  const scope = missions.scope(projectId);
  if (!id) {
    if (fields) {
      authorize();
      if (!runner.localTextConfigured || !runner.validateTask) throw new StudioError('Configure a local text model before casting.', 409);
      return { mission: casting.consult(projectId, fields, (task, input) => runner.validateTask(task, input)) };
    }
    const earlier = query.has('again') && casting.read(projectId, query.get('again'));
    const sourceId = earlier ? earlier.request.cardId : query.get('card');
    const source = sourceId && casting.source(projectId, sourceId);
    const designs = source ? store.designs.history(projectId, source.id).filter(row => row.card_version === source.version) : [];
    return { page: castingRoom({ projectId, scope, runner, recent: casting.recent(projectId), source, earlier,
      designs, selected: earlier ? earlier.request.referenceId ?? '' : query.get('take') ?? designs[0]?.id }) };
  }
  const team = casting.read(projectId, id);
  if (!team.suggestion) {
    if (fields) throw new StudioError('Finish the casting call before you save a new character.', 409);
    return { mission: id };
  }
  const { cardId, cardVersion } = team.request;
  const card = cardId ? casting.source(projectId, cardId) : { name: team.suggestion.name, version: 1 };
  if (cardId && card.version !== cardVersion) {
    throw new StudioError('The character has changed since this call. Start a new casting call with the current version.', 409);
  }
  if (operation) {
    if (!fields || operation !== 'timing') throw new StudioError('Choose a recording from the casting room.', 405);
    return checkTiming({ projectId, fields, store, runner, authorize });
  }
  if (!fields) {
    const reference = team.request.referenceId && store.designs.get(projectId, cardId, team.request.referenceId);
    if (reference && reference.card_version !== cardVersion) throw new StudioError('Choose a design from this card version.', 409);
    return { page: characterStudio({ projectId, card, history: [], voices: content.filmScores(projectId),
      runner, scope, design: team.suggestion, casting: team, reference: reference?.settings }) };
  }
  const target = cardId || fields.cardId?.trim();
  if (!target) throw new StudioError('Choose a new character ID.');
  const saved = await saveDesign({ projectId, cardId: target, fields, store, runner, libraryFiles, authorize, casting: team });
  return { ...saved, cardId: target };
}
