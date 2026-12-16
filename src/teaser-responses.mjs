import { randomUUID } from 'node:crypto';
import { sceneToken } from './scene-teaser.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const teaserResponseSchema = `
  CREATE TABLE IF NOT EXISTS teaser_response (
    id TEXT PRIMARY KEY,
    render_id TEXT NOT NULL REFERENCES local_job(id),
    position_ms INTEGER NOT NULL CHECK (position_ms >= 0),
    muted INTEGER NOT NULL CHECK (muted IN (0, 1)),
    observation TEXT NOT NULL,
    submitted_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS teaser_response_render ON teaser_response(render_id, submitted_at);
  PRAGMA user_version = 94;
`;

export const teaserQuestion = 'What do you expect to happen next, and what gave you that idea?';
export const screeningTime = render => Math.round(render.durationSeconds * 1000);
export const teaserSubject = id => 'teaser:' + id;

export function createTeaserResponses(db, write, content) {
  function get(projectId, revisionId, id) {
    if (!/^[a-f0-9]{64}$/u.test(id ?? '')) throw new StudioError('Choose a saved teaser.');
    const render = content.render(projectId, id);
    const plan = render.playableTeaser;
    if (plan?.revisionId !== revisionId || !plan.source.moment || !(screeningTime(render) > 0)) {
      throw new StudioError('Choose a finished teaser from this revision.', 409);
    }
    return render;
  }
  function pair(projectId, revisionId, token, a, b) {
    const left = get(projectId, revisionId, a);
    const right = get(projectId, revisionId, b);
    if ([left, right].some(render => sceneToken(revisionId, render.playableTeaser.source) !== token) ||
      a === b || left.preview.sha256 === right.preview.sha256) {
      throw new StudioError('Choose two different clips from the same saved scene.', 409);
    }
    return { a: left, b: right };
  }
  return {
    pair,
    report(projectId, revisionId, id) {
      const note = db.prepare(`SELECT observation, position_ms AS ms, muted, render_id FROM teaser_response WHERE id = ?`).get(id);
      if (!note) throw new StudioError('Choose a saved teaser response.', 404);
      const render = get(projectId, revisionId, note.render_id);
      return { ...note, moment: render.playableTeaser.source.moment };
    },
    save(projectId, revisionId, renderId, film, input) {
      write(() => {
        const render = get(projectId, revisionId, renderId);
        if (render.preview.id !== film.media.id || render.preview.sha256 !== film.media.sha256) {
          throw new StudioError('The screening clip changed.', 410);
        }
        const ms = Number(input.positionMs);
        if (!/^\d{1,6}$/u.test(input.positionMs ?? '') || ms >= screeningTime(render) ||
            !['true', 'false'].includes(input.muted) || input.captions !== 'false') {
          throw new StudioError('Mark a moment inside this teaser and try again.');
        }
        const observation = required(input.observation, 'Your note', 320).replace(/\s+/gu, ' ');
        db.prepare(`INSERT INTO teaser_response (id, render_id, position_ms, muted, observation, submitted_at)
          VALUES (?, ?, ?, ?, ?, ?)`).run(randomUUID(), renderId, ms, Number(input.muted === 'true'), observation, new Date().toISOString());
      });
    },
    list(render) {
      return db.prepare(`SELECT id, position_ms AS ms, muted, observation FROM teaser_response
        WHERE render_id = ? ORDER BY submitted_at DESC, rowid DESC LIMIT 30`).all(render.id);
    },
    snapshot(renders, fields) {
      const { startingCut } = fields;
      if (!['a', 'b'].includes(startingCut)) throw new StudioError('Choose a starting cut.');
      function describe(slot) {
        const render = renders[slot];
        const note = db.prepare('SELECT position_ms, muted, observation FROM teaser_response WHERE render_id = ? AND id = ?')
          .get(render.id, fields['note_' + slot] ?? '');
        if (!note) throw new StudioError('Select one response from each of these clips.', 409);
        const { startMs, endMs, framing, focus } = render.playableTeaser;
        return { startMs, endMs, format: render.format, framing, ...(framing === 'fill' && { focus }),
          markMs: note.position_ms, muted: Boolean(note.muted), observation: note.observation };
      }
      return { startingCut, question: teaserQuestion, a: describe('a'), b: describe('b') };
    },
    history(projectId, revisionId, moment, pair) {
      return db.prepare(`SELECT m.id, m.state, t.input ->> '$.teaserReviewRequest.a' AS a, t.input ->> '$.teaserReviewRequest.b' AS b
        FROM mission m JOIN mission_task t ON t.mission_id = m.id
        WHERE m.project_id = ? AND t.position = 1 AND t.input ->> '$.teaserReviewRequest.revisionId' = ?
        AND t.input ->> '$.teaserReviewRequest.moment' = ? AND (? IS NULL OR (a = ? AND b = ?))
        ORDER BY m.rowid DESC LIMIT 10`).all(projectId, revisionId, moment, pair?.a.id ?? null, pair?.a.id ?? null, pair?.b.id ?? null);
    }
  };
}
