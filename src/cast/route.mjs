import { readFile } from 'node:fs/promises';
import { blenderSpecialist } from '../blender-runner.mjs';
import { choice, StudioError } from '../studio-fields.mjs';
import { buildPortrait } from './render.mjs';
import { characterStudio } from './page.mjs';

const modules = new Map([
  ['/cast/stage.mjs', new URL('./stage.mjs', import.meta.url)],
  ['/cast/model.mjs', new URL('./model.mjs', import.meta.url)],
  ['/cast/look.mjs', new URL('./look.mjs', import.meta.url)],
  ['/cast/three.module.js', new URL('./three.module.js', import.meta.resolve('three'))],
  ['/cast/three.core.js', new URL('./three.core.js', import.meta.resolve('three'))]
]);

export function castModule(path) {
  const module = modules.get(path);
  return module && readFile(module);
}

export async function openPortrait({ projectId, cardId, operation, fields, query, store, runner, libraryFiles, authorize }) {
  const { designs, missions, content } = store;
  const card = designs.card(projectId, cardId);
  if (!fields) {
    if (operation) throw new StudioError('Open Character studio to make this change.', 405);
    const history = designs.history(projectId, cardId);
    const saved = query.has('take') ? designs.get(projectId, cardId, query.get('take')) : null;
    return { page: characterStudio({ projectId, card, history, saved, voices: content.filmScores(projectId),
      scope: missions.scope(projectId), runner }) };
  }
  if (operation === 'timing') {
    const voice = designs.voice(projectId, fields.voiceId);
    if (!voice || !runner.measureVoice) throw new StudioError('Choose a pinned voice with FFmpeg configured.', 409);
    const levels = await runner.measureVoice(voice);
    authorize();
    designs.voice(projectId, fields.voiceId);
    return { levels };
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
  const original = designs.prepare(projectId, cardId, fields);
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
    return designs.retain(projectId, cardId, fields, original, result);
  }
  verify();
  return original.previous ? retain() : buildPortrait(original, { runner, libraryFiles }, retain);
}
