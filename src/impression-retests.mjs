import { StudioError } from './studio-fields.mjs';

export const retestSchema = `
  CREATE TABLE IF NOT EXISTS impression_retest (
    id TEXT PRIMARY KEY,
    review_id TEXT NOT NULL REFERENCES impression_review(id),
    question TEXT NOT NULL,
    playback TEXT NOT NULL CHECK (playback IN ('settings','silent','full','skip')),
    result_id TEXT UNIQUE REFERENCES impression_review(id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS retest_origin ON impression_retest(review_id);
  CREATE TABLE IF NOT EXISTS retest_response (
    retest_id TEXT NOT NULL REFERENCES impression_retest(id),
    side TEXT NOT NULL CHECK (side IN ('left','right')),
    viewer TEXT UNIQUE REFERENCES first_screening(id),
    player TEXT UNIQUE REFERENCES first_play(id),
    PRIMARY KEY (retest_id, side),
    CHECK ((viewer IS NULL) <> (player IS NULL))
  ) STRICT;
  PRAGMA user_version = 92;
`;

export const retestQuestions = {
  film: {
    sequence: { action: 'What do you think just happened?', order: 'In what order did things happen?' },
    cause: { reason: 'Why do you think that happened?', trigger: 'What do you think set that in motion?' },
    prediction: { next: 'What do you expect to happen next?', guess: 'Where do you think the story goes from here?' }
  },
  game: {
    expectation: { result: 'What did you expect that action to do?', plan: 'What were you trying to make happen?' },
    hint: { attention: 'What caught your attention first?', cue: 'What helped you decide where to go?' },
    recovery: { retry: 'What did you try next?', reason: 'How did you decide what to try next?' }
  }
};

export const retestSettings = {
  film: { settings: 'Sound on · Match captions', silent: 'Muted · Match captions' },
  game: { full: 'Watch to the end · Match sound', skip: 'Skip the scene · Match sound' }
};

export const prompts = medium => Object.values(retestQuestions[medium]).flatMap(group => Object.values(group));

export function guestInstructions({ question, playback }) {
  const instruction = {
    settings: 'Please watch with sound on.',
    silent: 'Please watch muted.',
    full: 'Please let the scene play to the end.',
    skip: 'Please skip the scene when you can.'
  }[playback];
  return { question, instruction, muted: playback === 'silent' };
}

export function checkRetest(playback, pair) {
  const { a, b, medium } = pair;
  if (medium === 'film') {
    if ([a, b].some(reply => reply.muted !== (playback === 'silent'))) return 'The sound setting differed from the plan at one or both marks.';
    if (a.captions !== b.captions) return 'The caption settings differed at the two marks.';
  } else {
    if ([a, b].some(reply => reply.exitType !== (playback === 'full' ? 'ended' : 'skipped'))) {
      return 'Both games need to report the requested scene exit to confirm the plan.';
    }
    if (a.muted !== b.muted) return 'The sound settings differed when play resumed.';
  }
  return null;
}

// Select the question alongside any guest note, including on the ordinary
// screening and first-play pages. Do not mix up answers to different prompts.
export const reportQuestion = field => `(SELECT t.question FROM retest_response x
  JOIN impression_retest t ON t.id = x.retest_id WHERE x.${field} = ${field === 'viewer' ? 'first_screening' : 'first_play'}.id) AS question`;

// Runs inside the same transaction that inserts the response. Only the host's
// invitation supplies the slot. A conflicting submission rolls back both writes.
export function bindRetest(db, trial, project, revision, response, comparison) {
  if (!trial) return;
  const { id, side } = trial;
  const row = db.prepare(`SELECT c.id, c.baseline_id, c.candidate_id, v.left_player FROM impression_retest t
    JOIN impression_review v ON v.id = t.review_id JOIN revision_comparison c ON c.id = v.comparison_id
    WHERE c.project_id = ? AND t.id = ? AND t.result_id IS NULL`).get(project, id);
  if (!row || (row.left_player ? row.id : undefined) !== comparison ||
      (side === 'left' ? row.baseline_id : row.candidate_id) !== revision ||
      !db.prepare(`INSERT INTO retest_response VALUES (?, ?, ?, ?) ON CONFLICT(retest_id, side) DO NOTHING`)
        .run(id, side, comparison ? null : response, comparison ? response : null).changes) {
    throw new StudioError('This retest invitation has ended.', 410);
  }
}

export function createRetests(db, write, get, review) {
  function read(project, comparison, id) {
    const saved = get(project, comparison);
    const trial = db.prepare(`SELECT t.*, v.left_player FROM impression_retest t
      JOIN impression_review v ON v.id = t.review_id WHERE t.id = ? AND v.comparison_id = ?`).get(id ?? '', saved.id);
    if (!trial) throw new StudioError('Choose a retest from this comparison.', 409);
    const slots = db.prepare('SELECT side, COALESCE(viewer, player) AS id FROM retest_response WHERE retest_id = ?').all(id);
    return { id, review: trial.review_id, medium: trial.left_player ? 'game' : 'film', question: trial.question,
      playback: trial.playback, result: trial.result_id, ...Object.fromEntries(slots.map(slot => [slot.side, slot.id])) };
  }

  return {
    read,
    list(reviewId) {
      return db.prepare(`SELECT t.id, t.question, t.playback, t.result_id,
        (SELECT count(*) FROM retest_response r WHERE r.retest_id = t.id) AS replies
        FROM impression_retest t WHERE t.review_id = ? ORDER BY t.rowid DESC`).all(reviewId);
    },
    origin(reviewId) {
      return db.prepare('SELECT id, review_id, playback FROM impression_retest WHERE result_id = ?').get(reviewId);
    },
    start(project, comparison, { id, review: source, question, playback }) {
      if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)) {
        throw new StudioError('Reopen the retest plan.');
      }
      return write(() => {
        const { medium } = review(project, comparison, source);
        if (!prompts(medium).includes(question) || !Object.hasOwn(retestSettings[medium], playback)) {
          throw new StudioError('Choose a listed question and playback condition.');
        }
        const inserted = db.prepare(`INSERT INTO impression_retest (id, review_id, question, playback)
          VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`).run(id, source, question, playback);
        if (!inserted.changes) {
          const old = read(project, comparison, id);
          if (old.review !== source || old.question !== question || old.playback !== playback) {
            throw new StudioError('Start a new retest to change the plan.', 409);
          }
        }
        return id;
      });
    }
  };
}
