import { randomUUID } from 'node:crypto';
import { choice, required, StudioError } from './studio-fields.mjs';

// An opening written by the creator can be rehearsed and recorded before
// any agent runs. Keep its identity separate from a team's proposal.
export const creatorChoiceSchema = `
  CREATE TABLE IF NOT EXISTS creator_choice (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES studio_idea(project_id),
    request_id TEXT NOT NULL UNIQUE,
    opening TEXT NOT NULL CHECK(json_valid(opening))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS creator_choice_project ON creator_choice(project_id);
  CREATE TABLE IF NOT EXISTS creator_choice_origin (
    revision_id TEXT PRIMARY KEY REFERENCES revision_web_build(revision_id),
    choice_id TEXT NOT NULL REFERENCES creator_choice(id),
    draft_version INTEGER NOT NULL CHECK(draft_version > 0)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS creator_choice_versions ON creator_choice_origin(choice_id);
  PRAGMA user_version = 96;
`;

export const openingId = plan => plan?.choiceId ?? plan?.missionId;

function readOpening(fields) {
  const opening = required(fields.opening, 'Opening', 72);
  const choices = [1, 2].map(i => ({
    action: required(fields['action' + i], 'Choice ' + i, 60),
    outcome: required(fields['outcome' + i], 'Ending ' + i, 72)
  }));
  const distinct = labels => new Set(labels.map(label => label.normalize('NFKC').toLowerCase())).size === labels.length;
  if (!distinct(choices.map(c => c.action))) throw new StudioError('Give the viewer two different actions.');
  if (!distinct([opening, ...choices.map(c => c.outcome)])) throw new StudioError('Give the opening and each ending different names.');
  const waitChoice = Number(choice(fields.waitChoice, { 0: true, 1: true, 2: true }, 'path without input'));
  const mode = choice(fields.mode, { during: true, after: true }, 'choice timing');
  return { opening, choices, waitChoice, mode: waitChoice ? mode : 'after' };
}

export function createCreatorChoices(db, write, studioIdea) {
  return {
    start(projectId, fields) {
      return write(() => {
        const idea = studioIdea(projectId);
        if (idea?.direction !== 'interactive' || fields.briefId !== idea.brief_id ||
            !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(fields.requestId ?? '')) {
          throw new StudioError('Reopen the playable film idea to try this choice.', 409);
        }
        const value = JSON.stringify(readOpening(fields));
        const previous = db.prepare('SELECT * FROM creator_choice WHERE request_id = ?').get(fields.requestId);
        if (previous) {
          if (previous.project_id === projectId && previous.opening === value) return previous.id;
          throw new StudioError('Open a new rehearsal before changing a submitted choice.', 409);
        }
        if (db.prepare('SELECT 1 FROM content_playable_film WHERE project_id = ?').get(projectId)) {
          throw new StudioError('A film draft has been saved. Open the editor to keep your changes.', 409);
        }
        const id = randomUUID();
        db.prepare('INSERT INTO creator_choice VALUES (?, ?, ?, ?)').run(id, projectId, fields.requestId, value);
        return id;
      });
    },
    get(projectId, id) {
      const saved = db.prepare('SELECT opening FROM creator_choice WHERE project_id = ? AND id = ?').get(projectId, id);
      if (!saved) return;
      const idea = studioIdea(projectId);
      const scene = JSON.parse(saved.opening);
      return { choiceId: id, briefId: idea.brief_id, brief: idea.body, title: scene.opening,
        goal: 'Make the difference between these two actions clear. Preserve the creator’s scene order.', ...scene };
    },
    list(projectId) {
      return db.prepare(`SELECT id, opening ->> '$.opening' AS title FROM creator_choice
        WHERE project_id = ? ORDER BY rowid DESC`).all(projectId);
    }
  };
}
