import { createHash } from 'node:crypto';
import { characterProfile } from '../npc-preview.mjs';
import { castText } from './crew.mjs';
import { choice, required, StudioError } from '../studio-fields.mjs';
import { looks, readLook } from './look.mjs';
import { acting } from './model.mjs';

// Only a project character can own a screen test. Never attach working
// notes, audio bytes or private card facts to the exported geometry.
export const characterDesignSchema = `
  CREATE TABLE IF NOT EXISTS character_design (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    card_version INTEGER NOT NULL CHECK(card_version > 0),
    fingerprint TEXT NOT NULL,
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    model_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    scene_id TEXT UNIQUE REFERENCES library_version(id),
    voice_id TEXT REFERENCES library_version(id),
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id, character_id) REFERENCES project_character(project_id, id),
    UNIQUE (project_id, fingerprint)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS actor_history ON character_design(project_id, character_id, created_at);
  PRAGMA user_version = 108;
`;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const altered = () => new StudioError('Reopen this character and check the card version and voice source.', 409);

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function conversation(fields, origin, greeting) {
  const scene = { origin, greeting };
  for (const key of ['A', 'B']) {
    scene['choice' + key] = castText(fields['choice' + key], 64);
    scene['reply' + key] = castText(fields['reply' + key], 160);
    scene['pose' + key] = choice(fields['pose' + key], acting, 'reaction');
    scene['expression' + key] = choice(fields['expression' + key], looks.expression, 'reaction expression');
  }
  if (scene.choiceA.normalize('NFKC').toLowerCase() === scene.choiceB.normalize('NFKC').toLowerCase()) {
    throw new StudioError('Give the player two different choices.');
  }
  return scene;
}

export function characterDesigns(db, write, { library, npcCards, content }) {
  const source = `SELECT d.*, m.asset_id AS modelAsset, m.sha256 AS modelHash, b.asset_id AS sceneAsset,
      EXISTS (SELECT 1 FROM project_library_version WHERE project_id = d.project_id AND version_id = d.model_id) AS hasModel,
      EXISTS (SELECT 1 FROM project_library_version WHERE project_id = d.project_id AND version_id = d.scene_id) AS hasScene
    FROM character_design d JOIN library_version m ON m.id = d.model_id
    LEFT JOIN library_version b ON b.id = d.scene_id WHERE d.project_id = ? AND d.character_id = ?`;
  const entry = row => ({ ...row, settings: JSON.parse(row.settings) });
  function card(projectId, cardId) {
    const current = npcCards.list(projectId).find(item => item.id === cardId);
    if (!current) throw new StudioError('Choose a saved character in this project.', 404);
    return { name: current.name, version: current.version, id: current.id };
  }
  function voice(projectId, versionId) {
    if (!versionId) return null;
    const saved = content.filmScores(projectId).find(item => item.version_id === versionId);
    if (!saved) throw altered();
    const articulation = content.voiceArticulation(projectId, saved);
    return articulation ? { ...saved, articulation } : saved;
  }
  function get(projectId, cardId, id) {
    const row = db.prepare(source + ' AND d.id = ?').get(projectId, cardId, id);
    if (!row) throw new StudioError('Choose a saved design from this character.', 404);
    return entry(row);
  }
  function history(projectId, cardId) {
    return db.prepare(source + ' ORDER BY d.created_at DESC, d.rowid DESC').all(projectId, cardId).map(entry);
  }
  function prepare(projectId, cardId, fields, casting) {
    const fresh = casting && !casting.request.cardId;
    const profile = fresh ? characterProfile({ ...fields, id: cardId }) : null;
    const actor = profile ? { id: profile.id, version: 1, name: profile.card.name } : card(projectId, cardId);
    let dialogue;
    if (casting) {
      if (!casting.suggestion || !fresh && (casting.request.cardId !== cardId ||
          casting.request.cardVersion !== actor.version || casting.request.greeting !== fields.greeting)) throw altered();
      dialogue = conversation(fields, { id: casting.id, digest: hash(casting.suggestion) },
        profile ? profile.card.greeting : casting.request.greeting);
    } else if (fields.write === '1') {
      const current = npcCards.list(projectId).find(item => item.id === cardId);
      if (fields.conversationId || !current || current.greeting !== fields.greeting) throw altered();
      dialogue = conversation(fields, { kind: 'creator' }, current.greeting);
    } else if (fields.conversationId) {
      const saved = get(projectId, cardId, fields.conversationId);
      const scene = saved.settings.conversation;
      if (!scene || saved.card_version !== actor.version || fields.greeting !== scene.greeting) throw altered();
      dialogue = conversation(fields, scene.origin, scene.greeting);
    }
    if (!uuid.test(fields.requestId ?? '') || fields.cardVersion !== String(actor.version)) throw altered();
    const take = voice(projectId, fields.voiceId);
    const name = required(fields.design, 'Design name', 64);
    let look;
    try { look = readLook(fields); } catch { throw new StudioError('Choose an available look for each part.'); }
    const pose = choice(fields.pose, acting, 'gesture');
    const blender = choice(fields.output, { model: true, scene: true }, 'design output') === 'scene';
    const reused = db.prepare(`SELECT project_id, fingerprint, settings ->> '$.voice.articulation' AS articulation
      FROM character_design WHERE id = ?`).get(fields.requestId);
    // Replaying a request made before cue support must still reopen that design.
    const timing = take?.articulation && (!reused || reused.articulation);
    const plan = { actor, name, look, pose, blender,
      ...(take && { voice: { id: take.version_id, sha256: take.sha256,
        ...(timing && { articulation: take.articulation }) } }),
      ...(dialogue && { conversation: dialogue }) };
    const fingerprint = profile ? hash([plan, profile.card]) : hash(plan);
    if (reused && (reused.project_id !== projectId || reused.fingerprint !== fingerprint)) {
      throw new StudioError('This request already saved a different design. Reopen the character.', 409);
    }
    const previous = db.prepare(source + ' AND d.fingerprint = ?').get(projectId, cardId, fingerprint);
    if (fresh && !previous && npcCards.list(projectId).some(item => item.id === cardId)) {
      throw new StudioError('That character ID already exists. Choose another ID for this card.', 409);
    }
    return { requestId: fields.requestId, plan, fingerprint, take, previous: previous && entry(previous) };
  }
  function retain(projectId, cardId, fields, original, result, casting) {
    return write(() => {
      const { requestId, plan, fingerprint, previous } = prepare(projectId, cardId, fields, casting);
      if (fingerprint !== original.fingerprint) throw altered();
      if (previous) {
        library.pinCharacterVersions(projectId, previous.model_id, previous.scene_id);
        return { id: previous.id, versionId: previous.model_id };
      }
      if (!result?.model || Boolean(result.scene) !== plan.blender || Boolean(result.levels) !== Boolean(plan.voice)) throw altered();
      if (casting && !casting.request.cardId) npcCards.save(projectId, { ...fields, id: cardId, version: '0' });
      const { versionId, sceneId } = library.saveCharacterVersions(projectId, plan, result);
      const settings = { ...plan, counts: result.counts, levels: result.levels, blenderVersion: result.blenderVersion };
      db.prepare(`INSERT INTO character_design
        (id, project_id, character_id, card_version, fingerprint, settings, model_id, scene_id, voice_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(requestId, projectId, cardId, plan.actor.version, fingerprint,
        JSON.stringify(settings), versionId, sceneId ?? null, plan.voice?.id ?? null, new Date().toISOString());
      return { id: requestId, versionId };
    });
  }
  return { get, card, voice, history, prepare, retain };
}
