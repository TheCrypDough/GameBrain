import { required, StudioError } from './studio-fields.mjs';
import { firstPlayReport } from './first-play.mjs';
import { viewerReport } from './first-screening.mjs';
import { createRetests, reportQuestion } from './impression-retests.mjs';

// A private interpretation can precede or follow the comparison verdict.
// Never infer that two anonymous sessions were two different people.
export const impressionSchema = `
  CREATE TABLE IF NOT EXISTS impression_review (
    id TEXT PRIMARY KEY,
    comparison_id TEXT NOT NULL REFERENCES revision_comparison(id),
    left_viewer TEXT REFERENCES first_screening(id),
    right_viewer TEXT REFERENCES first_screening(id),
    left_player TEXT REFERENCES first_play(id),
    right_player TEXT REFERENCES first_play(id),
    reflection TEXT NOT NULL,
    CHECK ((left_viewer IS NOT NULL AND right_viewer IS NOT NULL AND left_player IS NULL AND right_player IS NULL)
      OR (left_player IS NOT NULL AND right_player IS NOT NULL AND left_viewer IS NULL AND right_viewer IS NULL))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS impression_history ON impression_review(comparison_id);
  PRAGMA user_version = 91;
`;

export function playbackCheck(kind, a, b) {
  const differences = [];
  if (a.question !== b.question) differences.push('The questions differed. Ask both guests the same question next time.');
  if (kind === 'game') {
    if (!a.exitType || !b.exitType) differences.push('One or both exits went unreported. Check whether both players reached the scene.');
    else if (a.exitType !== b.exitType) differences.push('One player skipped and one watched to the end. Try the same exit with both cues.');
    if (!a.move || !b.move) differences.push('Someone can play without sharing a move. Ask what they tried.');
  }
  if (a.muted != null && b.muted != null && a.muted !== b.muted) {
    differences.push('Sound was muted for one response. Repeat with the same sound setting.');
  }
  if (kind === 'film' && a.captions !== b.captions) differences.push('Captions differed. Use the same caption setting on both cuts.');
  const check = kind === 'film'
    ? 'Each mark belongs to its own cut. A later mark can refer to a different event.'
    : 'Compare what each player expected with the move the game reported.';
  return { differences, check };
}

export function createImpressions(db, write, get, cuePair) {
  function kind(projectId, saved) {
    if (cuePair(projectId, saved.id)) return 'game';
    if (db.prepare('SELECT count(*) AS n FROM revision_preview WHERE revision_id IN (?, ?)')
      .get(saved.baseline_id, saved.candidate_id).n === 2) return 'film';
    throw new StudioError('Choose two video previews or a gameplay cue comparison.', 409);
  }

  function responses(saved, medium, revision, id) {
    const rows = medium === 'game'
      ? db.prepare(`SELECT *, ${reportQuestion('player')} FROM first_play WHERE comparison_id = ? AND revision_id = ?
          AND (? IS NULL OR id = ?) ORDER BY rowid DESC LIMIT 30`).all(saved.id, revision, id, id)
      : db.prepare(`SELECT *, ${reportQuestion('viewer')} FROM first_screening WHERE revision_id = ?
          AND (? IS NULL OR id = ?) ORDER BY rowid DESC LIMIT 30`).all(revision, id, id);
    return rows.map(row => {
      if (medium === 'film') return viewerReport(row);
      const reply = firstPlayReport(saved, row);
      return { ...reply, exitType: row.exit, exit: reply.exit + (row.muted === 0 ? ' · Sound on' : ''),
        muted: row.muted === null ? null : Boolean(row.muted) };
    });
  }

  function select(projectId, saved, left, right) {
    const medium = kind(projectId, saved);
    const read = (revision, id) => {
      const reply = typeof id === 'string' && id && responses(saved, medium, revision, id)[0];
      if (!reply) throw new StudioError('Select one response from each of these versions.', 409);
      return reply;
    };
    const a = read(saved.baseline_id, left), b = read(saved.candidate_id, right);
    return { medium, a, b, ...playbackCheck(medium, a, b) };
  }

  function review(projectId, comparisonId, id) {
    const saved = get(projectId, comparisonId);
    const row = db.prepare('SELECT * FROM impression_review WHERE id = ? AND comparison_id = ?').get(id ?? '', comparisonId);
    if (!row) throw new StudioError('Choose a saved response pair from this comparison.', 409);
    const pair = select(projectId, saved, row.left_viewer ?? row.left_player, row.right_viewer ?? row.right_player);
    return { ...pair, id: row.id, reflection: row.reflection };
  }

  const retests = createRetests(db, write, get, review);
  return {
    review, retests,
    select(projectId, comparisonId, left, right) {
      return select(projectId, get(projectId, comparisonId), left, right);
    },
    choices(projectId, comparisonId) {
      const saved = get(projectId, comparisonId);
      const medium = kind(projectId, saved);
      return { medium, left: responses(saved, medium, saved.baseline_id, null),
        right: responses(saved, medium, saved.candidate_id, null) };
    },
    history(projectId, comparisonId) {
      get(projectId, comparisonId);
      return db.prepare('SELECT id, reflection FROM impression_review WHERE comparison_id = ? ORDER BY rowid DESC')
        .all(comparisonId);
    },
    keep(projectId, comparisonId, { id, left, right, reflection, retest }) {
      if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)) {
        throw new StudioError('Reopen the selected responses.');
      }
      const note = required(reflection, 'Your observation', 480);
      return write(() => {
        const { medium } = select(projectId, get(projectId, comparisonId), left, right);
        const trial = retest && retests.read(projectId, comparisonId, retest);
        if (trial && (trial.left !== left || trial.right !== right || (trial.result && trial.result !== id))) {
          throw new StudioError('Reopen the two responses from this retest.', 409);
        }
        const result = db.prepare(`INSERT INTO impression_review
          (id, comparison_id, left_viewer, right_viewer, left_player, right_player, reflection)
          VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
          .run(id, comparisonId, ...(medium === 'film' ? [left, right, null, null] : [null, null, left, right]), note);
        if (result.changes && trial) {
          db.prepare('UPDATE impression_retest SET result_id = ? WHERE id = ?').run(id, retest);
        } else if (!result.changes) {
          const prior = review(projectId, comparisonId, id);
          if (prior.a.id !== left || prior.b.id !== right || prior.reflection !== note || retests.origin(id)?.id !== retest) {
            throw new StudioError('Start a new review to change a saved response pair.', 409);
          }
        }
        return id;
      });
    }
  };
}
