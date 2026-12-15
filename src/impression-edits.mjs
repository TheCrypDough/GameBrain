import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { shiftCaption } from './captions.mjs';
import { filmPreview } from './film-feedback.mjs';
import { storyEvent } from './story-game.mjs';
import { StudioError } from './studio-fields.mjs';

export const impressionEditSchema = `
  CREATE TABLE IF NOT EXISTS impression_edit (
    review_id TEXT NOT NULL REFERENCES impression_review(id),
    edit_key TEXT NOT NULL,
    comparison_id TEXT NOT NULL UNIQUE REFERENCES revision_comparison(id),
    render_id TEXT REFERENCES local_job(id),
    before_label TEXT NOT NULL,
    after_label TEXT NOT NULL,
    original_ms INTEGER,
    candidate_ms INTEGER,
    PRIMARY KEY (review_id, edit_key),
    CHECK ((render_id IS NULL AND original_ms IS NULL AND candidate_ms IS NULL)
      OR (render_id IS NOT NULL AND original_ms IS NOT NULL AND candidate_ms IS NOT NULL))
  ) STRICT;
  PRAGMA user_version = 93;
`;

const seconds = ms => (ms / 1000).toFixed(3) + ' s';
const stale = () => new StudioError('Reopen this response pair and choose an available change.', 409);

export function createImpressionEdits(db, write, get, review, cuePair, insertRevision) {
  function captions(projectId, revisionId, reply, side) {
    if (!reply.captions) return [];
    const row = db.prepare('SELECT track FROM revision_caption WHERE revision_id = ?').get(revisionId);
    if (!row) return [];
    const track = JSON.parse(row.track);
    const preview = filmPreview(db, projectId, revisionId);
    const duration = Math.floor(preview.render?.duration * 1000);
    // Only move a single unambiguous line visible at the viewer's mark.
    const active = track.cues.filter(cue => cue.start <= reply.ms && reply.ms < cue.end);
    if (!Number.isSafeInteger(duration) || track.burned || active.length !== 1) return [];
    const index = track.cues.indexOf(active[0]);
    return [250, -250].flatMap(delta => {
      const next = shiftCaption(track, index, delta, duration);
      if (!next) return [];
      const direction = delta > 0 ? 'later' : 'earlier';
      const originalMs = active[0].start, candidateMs = next.cues[index].start;
      return [{ key: side + '_' + direction, revisionId, preview, originalMs, candidateMs, track: next,
        before: seconds(originalMs), after: seconds(candidateMs),
        title: 'Caption 0.25 s ' + direction,
        label: `${side} · Caption ${index + 1} starts ${direction} · ${seconds(originalMs)} → ${seconds(candidateMs)}`,
        criterion: 'With captions on, when do you first predict what happens? Check the words against the sound, then replay on mute.' }];
    });
  }

  function placement(revisionId, event, side) {
    const build = JSON.parse(db.prepare('SELECT build FROM revision_web_build WHERE revision_id = ?').get(revisionId).build);
    if (db.prepare('SELECT 1 FROM revision_characters WHERE revision_id IN (?, ?)').get(revisionId, build.cinematic.revisionId)) return [];
    const cue = build.cinematic.cues.find(c => c.event === event)?.returnCue;
    if (!cue) return [];
    const name = cue.kind === 'landmark' ? 'Marker' : 'Sound caption';
    const from = cue.anchor ?? 'bottom-center';
    const [row, column] = from.split('-');
    const anchor = (row === 'top' ? 'bottom' : 'top') + '-' + column;
    return [{ key: side + '_move', revisionId, build, event, returnCue: { ...cue, anchor },
      before: from.replace('-', ' '), after: anchor.replace('-', ' '),
      title: name + ' · ' + anchor.replace('-', ' '),
      label: `${side} · ${name} · ${from.replace('-', ' ')} → ${anchor.replace('-', ' ')}`,
      criterion: `After ${storyEvent(build.cinematic.kind, event).label}, where do you look when control returns? Check whether the hint covers a control. Try Skip on both, then watch both through.` }];
  }

  function plans(projectId, saved, pair) {
    const event = pair.medium === 'game' && cuePair(projectId, saved.id).event;
    return [saved.baseline_id, saved.candidate_id].flatMap((revisionId, i) => {
      const side = i ? 'B' : 'A';
      return event ? placement(revisionId, event, side) : captions(projectId, revisionId, i ? pair.b : pair.a, side);
    });
  }

  function options(projectId, saved, pair) {
    return plans(projectId, saved, pair).map(({ key, label }) => ({ key, label }));
  }

  function history(reviewId) {
    return db.prepare(`SELECT e.edit_key AS key, e.comparison_id AS id, v.label, c.verdict
      FROM impression_edit e JOIN revision_comparison c ON c.id = e.comparison_id
      JOIN revision v ON v.id = c.candidate_id WHERE e.review_id = ? ORDER BY e.rowid DESC`).all(reviewId);
  }

  function choose(projectId, id, reviewId, key) {
    const saved = get(projectId, id);
    const pair = review(projectId, id, reviewId);
    const existing = history(pair.id).find(item => item.key === key);
    if (existing) return { existing: existing.id };
    const plan = plans(projectId, saved, pair).find(item => item.key === key);
    if (!plan) throw stale();
    return { ...plan, reviewId, projectId, id };
  }

  return {
    options, history, choose,
    origin(id) {
      return db.prepare(`SELECT r.comparison_id AS source, r.id AS review, e.original_ms AS originalMs,
        e.candidate_ms AS candidateMs, e.before_label AS original, e.after_label AS revision
        FROM impression_edit e JOIN impression_review r ON r.id = e.review_id
        WHERE e.comparison_id = ?`).get(id);
    },
    save(plan, copy) {
      return write(() => {
        const { projectId, id, reviewId, key, revisionId, preview, track, originalMs, candidateMs } = plan;
        // Assembly yields to other requests. A losing writer must throw so
        // managed storage discards its unreferenced copy.
        if (!isDeepStrictEqual(choose(projectId, id, reviewId, key), plan)) throw stale();
        const comparisonId = randomUUID();
        const prefix = plan.title + ' · Take ';
        const labels = db.prepare('SELECT label FROM revision WHERE project_id = ? AND label LIKE ?').all(projectId, prefix + '%');
        const used = new Set(labels.map(row => row.label));
        let take = 1;
        while (used.has(prefix + take)) take++;
        const input = { label: prefix + take, destination: preview ? 'watch' : 'browser',
          notes: plan.label + (preview ? '. Picture, sound and reading time are unchanged.' : '. Same clip, words and sound.') };
        const candidate = preview ? insertRevision(projectId, input, null, copy, null, null,
          { hostVideo: Boolean(preview.hosted), captionTrack: track }) : insertRevision(projectId, input, null, null, copy);
        db.prepare(`INSERT INTO revision_comparison (id, project_id, baseline_id, candidate_id, criterion, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`).run(comparisonId, projectId, revisionId, candidate, plan.criterion, new Date().toISOString());
        db.prepare('INSERT INTO impression_edit VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(reviewId, key, comparisonId, preview?.render.id ?? null, plan.before, plan.after, originalMs ?? null, candidateMs ?? null);
        return comparisonId;
      });
    }
  };
}
