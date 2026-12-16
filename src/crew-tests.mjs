import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { creativeGuides } from './creative-guide.mjs';
import { revisionReviewSource } from './revision-crew.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

// A private observation is independent of mission dispatch, chat, QA and release.
// Each repeat gets its own immutable result, including across concurrent devices.
export const crewTestSchema = `
  CREATE TABLE IF NOT EXISTS crew_test_result (
    id TEXT PRIMARY KEY,
    mission_id TEXT NOT NULL REFERENCES mission_proposal_draft(mission_id),
    test_key TEXT NOT NULL,
    verdict TEXT NOT NULL CHECK (verdict IN ('met', 'missed', 'unclear')),
    observed TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS crew_test_history ON crew_test_result(mission_id, test_key);
  PRAGMA user_version = 102;
`;

// Keep the repeat instructions with the direction. Downstream editors can
// reconstruct the check without reading the creator's private result.
export const crewDirectionSchema = `
  CREATE TABLE IF NOT EXISTS crew_test_direction (
    brief_id TEXT PRIMARY KEY REFERENCES canvas_note(brief_id),
    result_id TEXT NOT NULL REFERENCES crew_test_result(id),
    kind TEXT NOT NULL,
    lead TEXT NOT NULL,
    question TEXT NOT NULL,
    instructions TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS crew_directions_by_result ON crew_test_direction(result_id);
  PRAGMA user_version = 103;
`;

export const testVerdicts = { met: 'As expected', missed: 'Different from expected', unclear: 'Still unclear' };

export function createCrewTests(db, write, canvasOption, revisionCrew) {
  function open(projectId, id) {
    const row = db.prepare(`SELECT t.mission_id AS fromMission, t.id AS fromTask, d.option_index AS variant
      FROM mission_proposal_draft d JOIN mission m ON m.id = d.mission_id
      JOIN mission_task t ON t.id = d.source_task_id JOIN mission parent ON parent.id = t.mission_id
      WHERE m.id = ? AND m.project_id = ? AND parent.project_id = m.project_id`).get(id, projectId);
    if (!row) throw new StudioError('Open a chosen team test in this project.', 404);
    const { selected, canvasReplyPlan: { source, team } } = canvasOption(projectId, { ...row, option: String(row.variant) });
    const reference = source?.canvasReference;
    if (!source?.revisionReview || !reference?.view || team?.missionId !== row.fromMission ||
        selected.tasks.length !== 1 || selected.tasks[0].action !== 'plan') {
      throw new StudioError('Choose a test from a version review.', 409);
    }
    const crew = revisionCrew.resolve(projectId, reference.revisionId, reference.view.source);
    if (!crew || crew.key !== source.revisionReview.key ||
        !isDeepStrictEqual(team.replies.map(reply => reply.roleId),
          crew.delegate ? [creativeGuides[crew.delegate].lead, ...crew.roles] : crew.roles)) {
      throw new StudioError('The saved team or version no longer matches this test.', 409);
    }
    const { revisionReview } = revisionReviewSource(crew, reference, reference.filmOutcome);
    if (revisionReview.mark !== source.revisionReview.mark) throw new StudioError('Check the saved playback mark.', 409);
    const key = createHash('sha256').update(JSON.stringify([id, row, crew.key, reference.view, reference.filmOutcome, selected])).digest('hex');
    return { id, key, crew, reference, mark: revisionReview.mark, discussion: row.fromMission,
      title: selected.title, goal: selected.goal, limitation: selected.tradeoff, task: selected.tasks[0] };
  }

  function result(test, resultId) {
    const row = db.prepare(`SELECT id, verdict, observed, created_at AS created FROM crew_test_result
      WHERE mission_id = ? AND test_key = ? AND id = ?`).get(test.id, test.key, resultId);
    if (!row) throw new StudioError('Open a saved result from this test.', 404);
    return row;
  }

  function history(test, resultId) {
    const recent = db.prepare(`SELECT id, verdict, created_at AS created FROM crew_test_result
      WHERE mission_id = ? AND test_key = ? ORDER BY rowid DESC LIMIT 6`).all(test.id, test.key);
    const current = resultId ?? recent[0]?.id;
    const report = current ? result(test, current) : undefined;
    // Keep a route to every earlier attempt without loading their private text.
    const last = recent.some(item => item.id === current) ? recent.at(-1).id : current;
    const older = last && db.prepare(`SELECT id FROM crew_test_result WHERE mission_id = ? AND test_key = ?
      AND rowid < (SELECT rowid FROM crew_test_result WHERE id = ?) ORDER BY rowid DESC LIMIT 1`)
      .get(test.id, test.key, last)?.id;
    return { report, recent, older };
  }

  function save(projectId, id, { requestId, testKey, verdict, observed }) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(requestId ?? '')) throw new StudioError('Reopen the test.');
    const text = required(observed, 'What happened', 800);
    choice(verdict, testVerdicts, 'result');
    return write(() => {
      const test = open(projectId, id);
      if (test.key !== testKey) throw new StudioError('This is a different test. Reopen the original.', 409);
      const prior = db.prepare('SELECT * FROM crew_test_result WHERE id = ?').get(requestId);
      if (prior) {
        if (prior.mission_id !== id || prior.test_key !== testKey || prior.verdict !== verdict || prior.observed !== text) {
          throw new StudioError('This result was already saved. Start another attempt.', 409);
        }
      } else {
        db.prepare('INSERT INTO crew_test_result VALUES (?, ?, ?, ?, ?, ?)').run(
          requestId, id, testKey, verdict, text, new Date().toISOString());
      }
      return requestId;
    });
  }

  function discussion(projectId, id, resultId) {
    const test = open(projectId, id);
    const report = result(test, resultId);
    const question = 'What did we learn from this test? Suggest two ways to check what remains uncertain.\n' +
      'My judgment · ' + testVerdicts[report.verdict] + '\nWhat I noticed · ' + report.observed;
    return { test, question };
  }

  // The brief, its Canvas mark and this origin share the same transaction.
  function attach(projectId, briefId, { testId, testKey, resultId }, binding, outcome, created) {
    const test = open(projectId, testId);
    const { reference, task, crew } = test;
    if (!binding || test.key !== testKey || binding.revisionId !== reference.revisionId ||
        !isDeepStrictEqual(reference.view, { source: binding.source, clipId: binding.clipId, ms: binding.ms }) ||
        !isDeepStrictEqual(reference.filmOutcome ?? undefined, outcome)) {
      throw new StudioError('Return to the exact version and moment you tested.', 409);
    }
    if (!db.prepare('SELECT 1 FROM crew_test_result WHERE id = ? AND mission_id = ? AND test_key = ?')
      .get(resultId, testId, testKey)) throw new StudioError('Open a saved result from this test.', 404);
    if (created) {
      db.prepare('INSERT INTO crew_test_direction VALUES (?, ?, ?, ?, ?, ?)').run(briefId, resultId,
        crew.format === 'interactive' ? 'branching' : crew.format, task.specialist, test.goal.slice(0, 600), task.instructions);
    } else if (db.prepare('SELECT result_id FROM crew_test_direction WHERE brief_id = ?').get(briefId)?.result_id !== resultId) {
      throw new StudioError('Start a separate direction for another attempt.', 409);
    }
  }

  // Recover the people who proposed the test. A result can be linked to a
  // direction without the creator ever sharing the observation itself.
  function reviewers(projectId, direction) {
    const test = open(projectId, direction.missionId);
    const saved = db.prepare(`SELECT 1 FROM crew_test_direction d JOIN crew_test_result r ON r.id = d.result_id
      WHERE d.brief_id = ? AND d.result_id = ? AND r.mission_id = ? AND r.test_key = ?`)
      .get(direction.noteId, direction.crewTest.resultId, test.id, test.key);
    if (!saved || test.reference.revisionId !== direction.revisionId || test.reference.view.source !== direction.source ||
        test.reference.view.ms !== direction.ms || test.task.specialist !== direction.lead || test.task.instructions !== direction.repeat) {
      throw new StudioError('Reopen the direction with its original team and test.', 409);
    }
    return test.crew.roles;
  }

  return { open, history, save, discussion, attach, reviewers };
}
