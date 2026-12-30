import { isDeepStrictEqual } from 'node:util';
import { checkFilmTime, filmComparisonTime, filmFinding, filmPreview } from './film-feedback.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { storyEvent, storySounds } from './story-game.mjs';
import { releaseExperiment } from './release-experiment.mjs';
import { moveCheck, moveText, readMove } from './cue-moves.js';
import { createFirstPlayStore } from './first-play.mjs';
import { createImpressions } from './first-impressions.mjs';
import {placementComparisons} from './levels/moment-store.mjs';
import { createImpressionEdits } from './impression-edits.mjs';

export const comparisonSchema = `
  CREATE TABLE revision_comparison (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    baseline_id TEXT NOT NULL REFERENCES revision(id),
    candidate_id TEXT NOT NULL REFERENCES revision(id),
    criterion TEXT NOT NULL,
    created_at TEXT NOT NULL,
    verdict TEXT CHECK (verdict IN ('baseline', 'candidate', 'equivalent', 'inconclusive')),
    observations TEXT,
    reviewed_at TEXT,
    CHECK (baseline_id <> candidate_id)
  ) STRICT;
  CREATE INDEX comparison_project ON revision_comparison(project_id, created_at);
  PRAGMA user_version = 35;
`;

export const comparisonLimits = { criterion: 600, observations: 1800 };
export const comparisonVerdicts = { baseline: 'Prefer baseline', candidate: 'Prefer candidate',
  equivalent: 'Equivalent on this criterion', inconclusive: 'Needs another check' };
export const cueVerdicts = { ...comparisonVerdicts, baseline: 'Prefer the marker', candidate: 'Prefer the sound and caption' };
export const cueChecks = {
  markerSkip: 'Marker after Skip', markerFull: 'Marker after full playback',
  soundSkip: 'Sound after Skip', soundFull: 'Sound after full playback'
};

export function sceneChange({ picture, captions, before, after }) {
  const changed = picture ? (captions ? 'Video and captions changed' : 'Video changed') : 'Captions changed';
  return before && after ? `${changed} · ${before}s → ${after}s` : changed;
}

export function sceneCheck({ picture, captions, before, after }) {
  if (captions && !picture) return 'Watch both cuts on mute. Did the new captions change your first move? Skip both to check the hint on its own.';
  if (captions) return 'Watch both cuts on mute, then skip both. If the first move changes only after watching, check the captions and the closing shot separately.';
  if (before > after) return 'Pause on the last frame of each cut. Did the shorter version lose a clue? Skip both to see whether the game supplies it.';
  return 'Try the same cue on each cut. After watching, where do you look first? Skip both to see what the game tells you on its own.';
}

function cueObservations(input) {
  const moves = {};
  const lines = [];
  for (const [field, name] of Object.entries(cueChecks)) {
    lines.push(name + ' · ' + required(input[field], name, 190).replace(/\s+/gu, ' '));
    const value = input[field + 'Move'];
    if (!value) continue;
    let move;
    try { move = readMove(JSON.parse(value)); } catch { /* Reject incomplete reports below. */ }
    if (!move) throw new StudioError('Replay or remove the first move for ' + name + '.');
    moves[field] = move;
    lines.push('Game reported · ' + moveText(move));
  }
  const check = moveCheck(moves);
  if (check) lines.push('Next check · ' + check);
  return required(lines.join('\n'), 'Comparison observations', comparisonLimits.observations);
}

export function preferredRevision(comparison) {
  if (comparison.verdict === 'baseline') return comparison.baseline_id;
  if (comparison.verdict === 'candidate') return comparison.candidate_id;
}

const comparisonId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const pageSize = 30;
const comparisonRows = `
  SELECT c.*, b.label AS baseline_label, a.label AS candidate_label
  FROM revision_comparison c JOIN revision b ON b.id = c.baseline_id
  JOIN revision a ON a.id = c.candidate_id
`;

export function createComparisonStore(db, write, project, revision, insertRevision) {
  function get(projectId, id) {
    const item = db.prepare(comparisonRows + ' WHERE c.project_id = ? AND c.id = ?').get(projectId, id);
    if (!item) throw new StudioError('Comparison not found in this project.', 404);
    return item;
  }

  function filmPair(projectId, id) {
    const pair = db.prepare(`SELECT f.brief_id, f.candidate FROM film_outcome_comparison f
      JOIN revision_comparison c ON c.id = f.comparison_id WHERE c.project_id = ? AND c.id = ?`).get(projectId, id);
    if (pair) return { noteId: pair.brief_id, candidate: JSON.parse(pair.candidate) };
  }

  function feedbackPair(projectId, id) {
    const pair = db.prepare(`SELECT f.finding_id, f.candidate_ms FROM film_feedback_comparison f
      JOIN revision_comparison c ON c.id = f.comparison_id WHERE c.project_id = ? AND c.id = ?`).get(projectId, id);
    if (pair) return { findingId: pair.finding_id, candidateMs: pair.candidate_ms };
  }

  function experimentLink(projectId, id) {
    return db.prepare(`SELECT e.brief_id, e.candidate_ms FROM release_experiment_comparison e
      JOIN revision_comparison c ON c.id = e.comparison_id WHERE c.project_id = ? AND c.id = ?`).get(projectId, id);
  }

  function cuePair(projectId, id) {
    const row = db.prepare(`SELECT json_extract(l.build, '$.cinematic') AS a, json_extract(r.build, '$.cinematic') AS b
      FROM revision_comparison c JOIN revision_web_build l ON c.baseline_id = l.revision_id
      JOIN revision_web_build r ON c.candidate_id = r.revision_id WHERE c.project_id = ? AND c.id = ?`).get(projectId, id);
    if (!row?.a || !row.b) return;
    const a = JSON.parse(row.a), b = JSON.parse(row.b);
    if (a.pair?.id !== id || !isDeepStrictEqual(a.pair, b.pair)) return;
    const visual = a.cues.find(c => c.event === a.pair.event)?.returnCue;
    const audio = b.cues.find(c => c.event === a.pair.event)?.returnCue;
    if (visual?.kind !== 'landmark' || audio?.kind !== 'sound') throw new StudioError('Reopen the original cue comparison.', 409);
    return { ...a.pair, visual, audio, soundName: storySounds[audio.sound] };
  }

  // Edits from either reviewed variant identify the exact test. For edits
  // from the source revision offer the most recently reviewed test on it.
  function reviewedCue(projectId, revisionId, event) {
    return db.prepare(`SELECT c.id FROM revision_comparison c
      JOIN revision_web_build b ON b.revision_id = c.baseline_id
      WHERE c.project_id = ? AND c.verdict IS NOT NULL
        AND json_extract(b.build, '$.cinematic.pair.id') = c.id
        AND json_extract(b.build, '$.cinematic.pair.event') = ?
        AND (? IN (c.baseline_id, c.candidate_id) OR json_extract(b.build, '$.cinematic.pair.revisionId') = ?)
      ORDER BY (? IN (c.baseline_id, c.candidate_id)) DESC, c.reviewed_at DESC, c.rowid DESC LIMIT 1`)
      .get(projectId, event, revisionId, revisionId, revisionId)?.id;
  }

  const impressions = createImpressions(db, write, get, cuePair);
  const edits = createImpressionEdits(db, write, get, impressions.review, cuePair, insertRevision);
  return {
    get, edits, placements:placementComparisons(db,write,insertRevision),
    checkPreference(projectId, id, revisionId) {
      const preferred = preferredRevision(get(projectId, id));
      if (!preferred || preferred !== revisionId) {
        throw new StudioError('Reopen the comparison and use its preferred revision.', 409);
      }
    },
    filmPair,
    experimentLink,
    feedbackPair,
    cuePair,
    forCueProposal(projectId, mission, task) {
      const row = db.prepare(`SELECT c.id FROM revision_comparison c
        JOIN revision_web_build b ON b.revision_id = c.baseline_id
        WHERE c.project_id = ? AND b.build ->> '$.cinematic.pair.fromMission' = ?
          AND b.build ->> '$.cinematic.pair.fromTask' = ?
        ORDER BY c.rowid DESC LIMIT 1`).get(projectId, mission, task);
      if (row && cuePair(projectId, row.id)) return row.id;
    },
    reviewedCue,
    firstPlays: createFirstPlayStore(db, write, get, cuePair),
    impressions,
    hasHold(projectId, note, { id, seconds }) {
      if (!db.prepare('SELECT 1 FROM revision_comparison WHERE id = ?').get(id)) return false;
      const pair = filmPair(projectId, id);
      if (pair?.noteId !== note.brief_id || pair.candidate.mode !== 'after' || pair.candidate.seconds !== seconds ||
          pair.candidate.key !== note.filmOutcome.key || get(projectId, id).baseline_id !== note.revision_id) {
        throw new StudioError('Reopen the original timing comparison.', 409);
      }
      return true;
    },
    saveHold(projectId, note, trial, build, target) {
      return write(() => {
        if (this.hasHold(projectId, note, trial)) throw new StudioError('This hold is already saved. Reopen the note.', 409);
        // A different attempt may already have tried this duration on the same scene.
        const title = `Hold for ${trial.seconds}s · ${target.from}`.slice(0, 80);
        const label = db.prepare('SELECT 1 FROM revision WHERE project_id = ? AND label = ?').get(projectId, title)
          ? title.slice(0, 69) + ' · ' + trial.id.slice(0, 8) : title;
        const check = releaseExperiment(db, projectId, note.brief_id);
        const candidate = insertRevision(projectId, { label, destination: 'browser',
          notes: 'Private timing copy. Only the decision timer on ' + target.fromId + ' changed.' }, null, null, build);
        return this.create(projectId, { id: trial.id, baseline: note.revision_id, candidate,
          experimentNoteId: check?.crewTest ? note.brief_id : undefined,
          criterion: 'Can you read both choices before the cut? Try choosing, then let time run out. Does the pause feel too long?' },
          { noteId: note.brief_id, candidate: target });
      });
    },
    existingCuePair(projectId, { id, signature }) {
      if (!comparisonId.test(id ?? '')) throw new StudioError('Reopen the cue comparison form.');
      if (!db.prepare('SELECT 1 FROM revision_comparison WHERE id = ?').get(id)) return false;
      if (cuePair(projectId, id)?.signature !== signature) throw new StudioError('Start a fresh comparison for different cues.', 409);
      return true;
    },
    saveCuePair(projectId, { pair, name, visual, audio }, left, right) {
      return write(() => {
        const original = db.prepare('SELECT build FROM revision_web_build WHERE revision_id = ?')
          .get(revision(projectId, pair.revisionId).id);
        if (!original || webBuildFingerprint(JSON.parse(original.build)) !== pair.fingerprint ||
            !comparisonId.test(pair.id) || db.prepare('SELECT 1 FROM revision_comparison WHERE id = ?').get(pair.id)) {
          throw new StudioError('Reopen your saved game and check the comparison.', 409);
        }
        const add = (variant, suffix, notes) => insertRevision(projectId, { label: name + ' · ' + suffix,
          destination: 'browser', notes: `On ${pair.event}, after Skip or full playback. ${notes}` }, null, null, variant, null, {sceneParent:pair.revisionId});
        const before = add(left, 'Marker', `${visual.label} (${visual.anchor}).`);
        const after = add(right, 'Sound', `${storySounds[audio.sound]} with the caption “${audio.label}”.`);
        const criterion = `After ${storyEvent(left.cinematic.kind, pair.event).label}, which cue makes the next action easier to find? Check both Skip and full playback.`;
        db.prepare(`INSERT INTO revision_comparison (id, project_id, baseline_id, candidate_id, criterion, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`).run(pair.id, projectId, before, after, criterion, new Date().toISOString());
        return pair.id;
      });
    },
    forFinding(projectId, id) {
      return db.prepare(comparisonRows + ` JOIN film_feedback_comparison f ON f.comparison_id = c.id
        WHERE c.project_id = ? AND f.finding_id = ? ORDER BY c.rowid DESC LIMIT 10`).all(projectId, id);
    },
    forFilmNote(projectId, noteId) {
      return db.prepare(comparisonRows + ` JOIN film_outcome_comparison f ON f.comparison_id = c.id
        WHERE c.project_id = ? AND f.brief_id = ? ORDER BY c.rowid DESC LIMIT 10`).all(projectId, noteId);
    },
    list(projectId, page = 1, noteId) {
      project(projectId);
      const offset = (page - 1) * pageSize;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid comparison page.');
      const rows = db.prepare(comparisonRows + ` WHERE c.project_id = ?
        AND (? IS NULL OR c.id IN (SELECT comparison_id FROM release_experiment_comparison WHERE brief_id = ?))
        ORDER BY c.created_at DESC, c.rowid DESC LIMIT ? OFFSET ?`).all(projectId, noteId ?? null, noteId ?? null, pageSize + 1, offset);
      return { page, rows: rows.slice(0, pageSize), hasOlder: rows.length > pageSize };
    },
    create(projectId, { id, baseline, candidate, criterion, experimentNoteId, experimentTime }, outcomePair, feedback, measurement) {
      if (typeof id !== 'string' || !comparisonId.test(id)) throw new StudioError('Refresh the comparison form before starting.');
      if (baseline === candidate) throw new StudioError('Choose two different revisions.');
      const question = required(criterion, 'Comparison criterion', comparisonLimits.criterion);
      const save = () => {
        const first = revision(projectId, baseline ?? '');
        const second = revision(projectId, candidate ?? '');
        let candidateMs = null;
        if (experimentNoteId !== undefined || experimentTime) {
          if (!experimentNoteId) throw new StudioError('Choose a completed experiment.', 409);
          const experiment = releaseExperiment(db, projectId, experimentNoteId);
          if (!experiment || experiment.revisionId !== first.id || feedback ||
              (experimentTime && (experiment.source !== 'preview' || experiment.ms === null)) ||
              (experiment.path ? outcomePair?.noteId !== experimentNoteId : outcomePair)) {
            throw new StudioError('Reopen the completed experiment on its original version and path.', 409);
          }
          if (experimentTime) candidateMs = checkFilmTime(filmPreview(db, projectId, second.id), filmComparisonTime(experimentTime), measurement);
        }
        const result = db.prepare(`INSERT INTO revision_comparison (id, project_id, baseline_id, candidate_id, criterion, created_at)
          VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`).run(id, projectId, first.id, second.id, question, new Date().toISOString());
        if (result.changes && feedback) {
          const note = filmFinding(db, projectId, feedback.findingId);
          const before = filmPreview(db, projectId, first.id);
          const after = filmPreview(db, projectId, second.id);
          if (outcomePair || first.id !== note.revision_id || after.ordinal <= before.ordinal) {
            throw new StudioError('Compare the reported film with a later video in this project.', 409);
          }
          const ms = checkFilmTime(after, feedback.candidateMs, measurement);
          db.prepare('INSERT INTO film_feedback_comparison VALUES (?, ?, ?)').run(id, note.id, ms);
        } else if (result.changes && outcomePair) {
          const { noteId, candidate: target } = outcomePair;
          const note = db.prepare(`SELECT f.outcome, d.brief_id AS direction FROM canvas_note n JOIN film_outcome_note f ON n.brief_id = f.brief_id
            LEFT JOIN crew_test_direction d ON d.brief_id = n.brief_id
            WHERE n.brief_id = ? AND n.revision_id = ?`).get(noteId, first.id);
          if (!note) throw new StudioError('Compare the original film note with a different revision.', 409);
          if (note.direction && (experimentNoteId !== noteId || JSON.parse(note.outcome).trigger !== target.trigger)) {
            throw new StudioError('Repeat the same kind of choice or wait from the saved test.', 409);
          }
          db.prepare('INSERT INTO film_outcome_comparison VALUES (?, ?, ?)').run(id, noteId, JSON.stringify(target));
        } else if (!result.changes) {
          const saved = get(projectId, id);
          const link = experimentLink(projectId, id);
          if (saved.baseline_id !== first.id || saved.candidate_id !== second.id || saved.criterion !== question ||
              link?.brief_id !== experimentNoteId || (link?.candidate_ms ?? null) !== candidateMs ||
              !isDeepStrictEqual(filmPair(projectId, id), outcomePair) ||
              !isDeepStrictEqual(feedbackPair(projectId, id), feedback)) {
            throw new StudioError('This comparison already exists. Start a new one for a different criterion or pair.', 409);
          }
        }
        if (result.changes && experimentNoteId) {
          db.prepare('INSERT INTO release_experiment_comparison VALUES (?, ?, ?)').run(id, experimentNoteId, candidateMs);
        }
        return id;
      };
      // A paired build saves its comparison and finishes the last playtest in one transaction.
      return db.isTransaction ? save() : write(save);
    },
    review(projectId, id, input, validateEvidence) {
      const verdict = choice(input.verdict, comparisonVerdicts, 'comparison verdict');
      const observations = cuePair(projectId, id) ? cueObservations(input)
        : required(input.observations, 'Comparison observations', comparisonLimits.observations);
      const save=() => {
        const saved = get(projectId, id);
        validateEvidence?.(saved);
        if (saved.verdict) {
          if (saved.verdict === verdict && saved.observations === observations) return;
          throw new StudioError('This verdict is already recorded. Start a new comparison to reassess the pair.', 409);
        }
        db.prepare(`UPDATE revision_comparison SET verdict = ?, observations = ?, reviewed_at = ? WHERE id = ?`)
          .run(verdict, observations, new Date().toISOString(), id);
      };
      return db.isTransaction?save():write(save);
    },
    forCouncil(projectId, revisionId) {
      return db.prepare(comparisonRows + ` WHERE c.project_id = ? AND (c.baseline_id = ? OR c.candidate_id = ?)
        AND c.verdict IS NOT NULL ORDER BY c.reviewed_at DESC, c.rowid DESC LIMIT 2`).all(projectId, revisionId, revisionId)
        .map(({ id, baseline_id, candidate_id, baseline_label, candidate_label, criterion, verdict, observations }) => ({
          id, baseline: { id: baseline_id, label: baseline_label }, candidate: { id: candidate_id, label: candidate_label },
          criterion, verdict, observations: observations.slice(0, 650)
        }));
    }
  };
}
