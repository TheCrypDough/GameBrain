import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { readStory } from './story-game.mjs';
import { storyChoiceOrder } from './story-playtest.mjs';
import { cueTime } from './stage-sound.mjs';
import { testedTrial } from './rehearsal-saves.mjs';
import { rehearsalMoments } from './rehearsal-review.mjs';

export const crewComparisonSchema = `
  CREATE TABLE IF NOT EXISTS crew_comparison (
    comparison_id TEXT PRIMARY KEY REFERENCES revision_comparison(id),
    review_id TEXT NOT NULL REFERENCES mission(id),
    kind TEXT NOT NULL CHECK(kind IN ('game', 'film')),
    original_job TEXT NOT NULL REFERENCES local_job(id),
    revised_job TEXT NOT NULL UNIQUE REFERENCES local_job(id),
    CHECK(original_job <> revised_job)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS crew_comparison_review ON crew_comparison(review_id);
  PRAGMA user_version = 107;
`;

const mismatch = () => new StudioError('Open the two results from the saved crew change.', 409);
export const crewVerdicts = {
  baseline: 'Preferred the original', candidate: 'Preferred the revision',
  equivalent: 'Equivalent on this criterion', inconclusive: 'Needs another check'
};
const checks = {
  scene: 'Which version helps you choose your next move with sound off?',
  setback: 'Which version makes the cost of a mistake easier to understand?',
  seconds: 'Which cut gives you time to take in the action without waiting for the next shot?',
  cue: 'Which sound timing draws your attention to the right detail?',
  sound: 'What did you notice first with and without the new sound?'
};

export function replayTip([before, after], index) {
  if (before.story) {
    const order = v => storyChoiceOrder(v.story.turns[index], index).advance;
    return order(before) === order(after) ? 'Try the same choice in each game. What changed on your next attempt?' :
      'The buttons switched places. Follow the words on the button to try the same choice twice.';
  }
  const onset = v => {
    const shot = v.shots[index].standIn;
    return shot.sound === 'silence' ? null : Number((v.result.start + cueTime(shot)).toFixed(3));
  };
  const a = onset(before), b = onset(after);
  if (a === null && b === null) return 'Watch the last moment before each cut. Which detail stays with you?';
  if (a === null || b === null) return 'One shot is silent. Watch where your attention goes when you hear the other one.';
  return a === b ? 'Both cues start at ' + a + ' s. Listen for how much time remains before each cut.' :
    'The cue moves from ' + a + ' to ' + b + ' s in the film. Listen for what you see when it starts.';
}

export function createCrewComparisons(db, write, { missions, comparisons, content, storyboards, browserQa, webBuild, insertRevision }) {
  function link(projectId, id) {
    return db.prepare(`SELECT r.* FROM crew_comparison r JOIN revision_comparison c ON c.id = r.comparison_id
      WHERE c.project_id = ? AND c.id = ?`).get(projectId, id);
  }

  // Derive the original from the saved trial's review. A form cannot choose
  // another build, an unrelated render or a newer attempt as the baseline.
  function resolve(projectId, { reviewId, job, revisionId }) {
    const game = Boolean(revisionId);
    const render = game ? null : content.render(projectId, job);
    const build = game && webBuild(projectId, revisionId);
    if (game ? !build : !render.animatic) throw mismatch();
    const source = game ? { kind: 'game', id: revisionId, version: webBuildFingerprint(build) } :
      { kind: 'film', id: render.animatic.id, version: render.animatic.version };
    const next = missions.rehearsalResult(projectId, source, job);
    const review = next?.kept.review;
    if (!review?.production || review.id !== reviewId || next.result?.job !== job ||
        review.source.kind !== source.kind || (game ? review.source.id === revisionId : review.source.id !== source.id)) throw mismatch();
    const first = missions.rehearsalResult(projectId, review.source, review.production.job);
    if (!isDeepStrictEqual(first?.result, review.production) || first.kept.review.point.index !== review.point.index) throw mismatch();
    return [first, next];
  }

  function screening(projectId, { source, result }) {
    if (source.kind === 'game') return source.id;
    const render = content.render(projectId, result.job);
    if (render.revision_id) return render.revision_id;
    const title = storyboards.get(projectId, source.id, source.version).title.slice(0, 48);
    const stem = title + ' · v' + source.version;
    let label = stem;
    const used = db.prepare('SELECT 1 FROM revision WHERE project_id = ? AND label = ?');
    for (let i = 2; used.get(projectId, label); i++) label = stem + ' · ' + i;
    return insertRevision(projectId, {
      label,
      missionId: result.missionId, destination: 'watch', notes: 'Private screening of ' + render.title + '.'
    }, null, render.preview, null, null, { hostVideo: true });
  }

  async function save(projectId, fields, services, checkSession) {
    const checked = await inspect(projectId, fields, services);
    checkSession();
    return write(() => {
      const pair = resolve(projectId, fields);
      if (!isDeepStrictEqual(pair.map(item => item.result), checked.versions.map(item => item.result))) throw mismatch();
      const [first, next] = pair;
      const existing = db.prepare('SELECT comparison_id FROM crew_comparison WHERE revised_job = ?').get(next.result.job);
      if (existing) return existing.comparison_id;
      const [baseline, candidate] = pair.map(item => screening(projectId, item));
      const { review, advice, selection } = next.kept;
      const lead = review.steps[2].advice;
      const criterion = lead.pick === selection ? lead.check : checks[advice.field];
      const id = comparisons.create(projectId, { id: randomUUID(), baseline, candidate, criterion });
      db.prepare('INSERT INTO crew_comparison VALUES (?, ?, ?, ?, ?)').run(id, review.id, next.source.kind, first.result.job, next.result.job);
      return id;
    });
  }

  // Recheck the private files both when creating the comparison and when
  // reopening it. Keep the proof tied to these runs after later playtests.
  async function inspect(projectId, fields, { webBuilds, reviewMedia }, saved) {
    const pair = resolve(projectId, fields);
    const { review, name, advice, selection } = pair[1].kept;
    const { field } = advice;
    const { index } = review.point;
    const game = pair[1].source.kind === 'game';
    if (game ? !webBuilds : !reviewMedia) throw mismatch();
    const versions = [];
    for (const { source, result } of pair) {
      if (game) {
        const build = webBuild(projectId, source.id);
        await webBuilds.verify(build);
        const story = await readStory(webBuilds, build);
        // A lead can move from a consequence to a clue. Check the same
        // field in each pair of reports even if the first review used the other one.
        const value = story.turns[index]?.[field];
        const runs = browserQa.storyResults(projectId, source.id, source.version, result.job);
        const check = testedTrial({ review, advice: { field, value } }, runs);
        if (!check) throw mismatch();
        versions.push({ source, revision: source.id, result, story, value, check, profile: runs[0].profile });
      } else {
        const render = content.render(projectId, result.job);
        await reviewMedia.verify(render.preview);
        const board = storyboards.get(projectId, source.id, source.version);
        versions.push({ source, revision: render.revision_id, result, shots: board.shots, value: board.shots[index].standIn[field] });
      }
    }
    const [original, revised] = versions;
    if (saved && (saved.baseline_id !== original.revision || saved.candidate_id !== revised.revision ||
        link(projectId, saved.id)?.original_job !== original.result.job)) throw mismatch();
    const copy = structuredClone(game ? revised.story : revised.shots);
    (game ? copy.turns[index] : copy[index].standIn)[field] = original.value;
    return { versions, game, index, field, name, review, advice, selection, tip: replayTip(versions, index),
      profileChanged: original.profile !== revised.profile,
      extraChanges: !isDeepStrictEqual(copy, game ? original.story : original.shots) };
  }

  function reopen(projectId, saved, services) {
    const row = link(projectId, saved.id);
    if (!row) throw mismatch();
    return inspect(projectId, { reviewId: row.review_id, job: row.revised_job,
      revisionId: row.kind === 'game' ? saved.candidate_id : undefined }, services, saved);
  }

  function discussions(projectId, id) {
    return db.prepare(`SELECT m.id, t.input -> '$.rehearsalRequest.source' AS source,
        t.input ->> '$.specialistWork.rehearsalReview.verdict.start' AS start
      FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      WHERE m.project_id = ? AND t.input ->> '$.rehearsalRequest.comparisonId' = ?
      ORDER BY m.rowid DESC LIMIT 6`).all(projectId, id).map(row => ({ ...row, source: JSON.parse(row.source) }));
  }

  async function brief(projectId, id, fields, services, checkSession, validateTask) {
    const saved = comparisons.get(projectId, id);
    const row = link(projectId, id);
    if (!row || !saved.verdict || fields.job !== row.revised_job || !['baseline', 'candidate'].includes(fields.start)) {
      throw new StudioError('Save a verdict and choose the version to work from.', 409);
    }
    const { versions, index, field, name, tip, profileChanged, extraChanges } = await reopen(projectId, saved, services);
    checkSession();
    const [original, revision] = versions;
    const selected = fields.start === 'baseline' ? original : revision;
    const { source, result, story, shots } = selected;
    // The two checks may measure a different field from the kept trial on
    // the starting side. Keep its actual production record for the next retest.
    const describe = v => ({ value: String(v.value), check: (v.check ?? v.result).summary });
    const verdict = { decision: crewVerdicts[saved.verdict], start: selected === original ? 'Original' : 'Revision',
      question: saved.criterion, author: name, field, original: describe(original), revision: describe(revision),
      tip, profileChanged, extraChanges };
    const point = rehearsalMoments(story ?? { shots })[index];
    if (!point) throw mismatch();
    delete point.notes;
    return missions.draftRehearsalReview(projectId, source, [point], {
      requestId: fields.requestId, scopeId: fields.scopeId, index: String(index), observation: fields.message
    }, null, validateTask, { comparisonId: id, verdict, result,
      expectedHead: shots ? revision.source.version : undefined });
  }

  return { link, reopen, save, discussions, brief };
}
