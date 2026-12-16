import { isDeepStrictEqual } from 'node:util';
import { browserQaPlan } from '../browser-qa-plan.mjs';
import { choice, StudioError } from '../studio-fields.mjs';
import { hash, radioLine, radioScene } from '../radio-film/scene.mjs';
import { canAssembleScene } from '../private-episode.mjs';
import { readLook } from './look.mjs';
import { acting } from './model.mjs';
import { selectedRecordings } from './dialogue.mjs';

const changed = () => new StudioError('Reopen the current design, pin the game model and review the exact film and replies.', 409);
export const sets = { harbor: 'Harbor at dusk', daylight: 'Morning', stage: 'Soundstage' };

export function characterPlaytest(profile, scene) {
  const press = profile === 'phone' ? 'tap ' : 'click ';
  const opening = scene && scene.durationSeconds >= 2
    ? [press + '#watch', 'expect visible #gb-cinematic video', press + '#gb-skip']
    : [press + '#begin', ...(scene?.captions ? [press + '#continue'] : [])];
  const check = key => [press + '#say-' + key, 'expect visible #response-' + key,
    'expect visible #again', press + '#again', 'expect visible #say-B'];
  // Dialogue is inert text. The browser worker gets only fixed selectors.
  return browserQaPlan({ profile, plan: [...opening, 'expect visible #say-A', ...check('A'), ...check('B'),
    press + '#reset', 'expect visible #begin'].join('\n') });
}

// Select explicitly. A saved design also contains private direction, provenance,
// source voice and local storage identifiers which must never reach the player.
function publicLines(settings) {
  const { conversation, look, pose } = settings;
  if (!conversation || !Object.hasOwn(acting, pose)) throw changed();
  const routes = ['A', 'B'].map(key => ({
    line: conversation['choice' + key], reply: conversation['reply' + key],
    pose: conversation['pose' + key], expression: conversation['expression' + key]
  }));
  return { look: readLook(look), pose, greeting: conversation.greeting, routes };
}

export function sceneKey(saved, lines, cutId, render, scene) {
  return hash({ id: saved.id, design: saved.fingerprint, model: saved.modelHash, lines,
    cutId: cutId || null, renderId: render?.id ?? null, scene });
}

export function createCharacterScenes({ db, write, scope, content, designs, episodes, batchIdPattern }) {
  function source(projectId, cardId, take, cutId, renderId) {
    const current = designs.card(projectId, cardId);
    const saved = designs.get(projectId, cardId, take ?? '');
    if (saved.card_version !== current.version || !saved.hasModel || Boolean(renderId) !== Boolean(cutId)) throw changed();
    const lines = publicLines(saved.settings);
    const render = cutId ? content.cutRender(projectId, cutId, renderId) : null;
    const scene = render && radioScene(render);
    const fingerprint = sceneKey(saved, lines, cutId, render, scene);
    return { current, saved, lines, render, scene, fingerprint };
  }

  function verify(projectId, plan) {
    const { cardId, take, cutId, renderId, story } = plan;
    const current = scope(projectId);
    const original = source(projectId, cardId, take, cutId, renderId);
    const pinned = selectedRecordings(designs, projectId, key => plan.recordings?.[key]?.version_id);
    // Existing queued scenes retain the volume-only animation they approved.
    for (const [key, take] of Object.entries(pinned ?? {})) {
      if (!Object.hasOwn(plan.recordings[key], 'articulation')) delete take.articulation;
    }
    if (!isDeepStrictEqual(pinned, plan.recordings)) throw changed();
    const { title, actor, setting, intro, ...lines } = story;
    if (!canAssembleScene(current) || plan.scopeId !== current.id || original.fingerprint !== plan.fingerprint ||
        !isDeepStrictEqual(original.scene, plan.scene) || !isDeepStrictEqual(lines, original.lines)) throw changed();
  }

  function selection(projectId, cardId, fields) {
    const parts = (fields.opening ?? '').split(':');
    if (parts.length !== 3) throw changed();
    const [cut, render, fingerprint] = parts;
    const cutId = cut || null;
    const renderId = render || null;
    const original = source(projectId, cardId, fields.take, cutId, renderId);
    if (fingerprint !== original.fingerprint) throw changed();
    return { original, cutId, renderId, fingerprint };
  }

  function draft(projectId, cardId, fields, validate) {
    return write(() => {
      const current = scope(projectId);
      const { requestId, scopeId, take } = fields;
      if (!batchIdPattern.test(requestId ?? '') || !canAssembleScene(current) || current.id !== scopeId) {
        throw new StudioError('Allow Build for the Playable Film Assembly Specialist and reopen the scene.', 409);
      }
      const { original, cutId, renderId, fingerprint } = selection(projectId, cardId, fields);
      const { scene, lines } = original;
      const story = { ...lines,
        title: radioLine(fields.title, 'Scene title', 72),
        actor: radioLine(fields.actor, 'Character name', 80),
        setting: choice(fields.setting, sets, 'setting'),
        intro: radioLine(fields.intro, 'Scene description', 440) };
      const label = radioLine(fields.label, 'Revision label', 80);
      const check = fields.profile === 'manual' ? null : characterPlaytest(fields.profile, scene);
      const plan = { requestId, scopeId, cardId, take, fingerprint, cutId, renderId, scene, story, label, check };
      const voices = selectedRecordings(designs, projectId, key => fields['speech-' + key]);
      if (voices) plan.recordings = voices;
      return episodes.draft(projectId, current, 'characterScene', plan, {
        title: 'Conversation · ' + label, goal: story.title + '\n' + story.intro,
        assembly: 'Build a private 3D conversation with the reviewed opening and two animated responses.',
        test: 'Enter the scene, test both answers, return to the opening and restart.'
      }, validate);
    });
  }

  function recent(projectId, take) {
    return db.prepare(`SELECT m.id, m.state, r.id AS revisionId, t.input ->> '$.characterScene.label' AS label
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      LEFT JOIN revision r ON r.id = t.input ->> '$.characterScene.revisionId' AND r.mission_id = m.id
      WHERE m.project_id = ? AND t.input ->> '$.characterScene.take' = ? ORDER BY m.rowid DESC LIMIT 8`).all(projectId, take);
  }

  function performances(projectId) {
    return db.prepare(`SELECT d.id, d.character_id AS card, d.settings ->> '$.actor.name' AS actor,
      d.settings ->> '$.name' AS design FROM character_design d
      JOIN project_character c ON c.project_id = d.project_id AND c.id = d.character_id AND c.version = d.card_version
      JOIN project_library_version v ON v.project_id = d.project_id AND v.version_id = d.model_id
      WHERE d.project_id = ? AND d.settings -> '$.conversation' IS NOT NULL ORDER BY d.rowid DESC LIMIT 6`).all(projectId);
  }
  return { source, selection, verify, draft, recent, performances };
}
