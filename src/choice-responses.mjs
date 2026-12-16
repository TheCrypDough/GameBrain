import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { choice, required, StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { reactions } from './first-play.mjs';

export const choiceResponseSchema = `
  CREATE TABLE IF NOT EXISTS choice_response (
    id TEXT PRIMARY KEY,
    revision_id TEXT NOT NULL REFERENCES revision_web_build(revision_id),
    manifest TEXT NOT NULL,
    outcome TEXT CHECK(outcome IS NULL OR json_valid(outcome)),
    reaction TEXT NOT NULL CHECK(reaction IN ('clear','guessed','stuck')),
    observation TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    brief_id TEXT UNIQUE REFERENCES film_outcome_note(brief_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS choice_response_revision ON choice_response(revision_id, submitted_at);
  PRAGMA user_version = 97;
`;


// A response is the viewer's account. Neither playback nor their text is a
// creator instruction. A separate, deliberate post links the two records.
export function createChoiceResponses(db, write, webBuild) {
  const from = `FROM choice_response c JOIN revision v ON v.id = c.revision_id
    WHERE v.project_id = ? AND c.revision_id = ?`;
  function unpack(row) {
    if (!row) throw new StudioError('Choose a viewer response on this playable revision.', 409);
    return { ...row, outcome: row.outcome && JSON.parse(row.outcome) };
  }
  function read(projectId, revisionId, id) {
    return unpack(db.prepare('SELECT c.* ' + from + ' AND c.id = ?').get(projectId, revisionId, id));
  }
  return {
    save(projectId, revisionId, screening, input) {
      return write(() => {
        const build = webBuild(revisionId);
        if (!build?.playableFilm || webBuildFingerprint(build) !== screening.manifest ||
            !db.prepare('SELECT 1 FROM revision WHERE id = ? AND project_id = ?').get(revisionId, projectId)) {
          throw new StudioError('The screening changed. Ask for a fresh link.', 410);
        }
        const reaction = choice(input.reaction, reactions, 'response');
        const observation = required(input.observation, 'Your note', 320).replace(/\s+/gu, ' ');
        const route = input.route && screening.paths.get(input.route);
        if (input.route && route?.reference.manifest !== screening.manifest) {
          throw new StudioError('Choose a path from this screening.', 409);
        }
        db.prepare(`INSERT INTO choice_response (id, revision_id, manifest, outcome, reaction, observation, submitted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), revisionId, screening.manifest,
          route ? JSON.stringify(route.reference) : null, reaction, observation, new Date().toISOString());
      });
    },
    read,
    list(projectId, revisionId) {
      return db.prepare('SELECT c.* ' + from + ' ORDER BY c.submitted_at DESC, c.rowid DESC LIMIT 30')
        .all(projectId, revisionId).map(unpack);
    },
    latestReaction(projectId, revisionId, reference) {
      return db.prepare('SELECT c.reaction ' + from + `
        AND c.manifest = ? AND c.outcome ->> '$.key' = ?
        ORDER BY c.submitted_at DESC, c.rowid DESC LIMIT 1`)
        .get(projectId, revisionId, reference.manifest, reference.key)?.reaction;
    },
    forNote(projectId, revisionId, briefId) {
      const row = db.prepare('SELECT c.* ' + from + ' AND c.brief_id = ?').get(projectId, revisionId, briefId);
      return row && unpack(row);
    },
    attach(projectId, revisionId, responseId, briefId, reference, created) {
      const response = read(projectId, revisionId, responseId);
      if (!reference || !isDeepStrictEqual(response.outcome, reference) ||
          response.manifest !== reference.manifest || response.brief_id !== (created ? null : briefId)) {
        throw new StudioError('Reopen the original response and its saved path.', 409);
      }
      if (created) db.prepare('UPDATE choice_response SET brief_id = ? WHERE id = ?').run(briefId, responseId);
    }
  };
}
