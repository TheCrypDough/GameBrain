import { createHash } from 'node:crypto';

export const debriefQuestionLimit = 700;
export const defaultDebriefQuestion = 'What should we improve next based on these results? Propose two ways forward and an observable check for each.';
const terminal = new Set(['completed', 'failed', 'interrupted', 'cancelled', 'closed-unconfirmed']);
const measured = new Set(['passed', 'failed']);

export function canDebrief(tasks) {
  const first = tasks[0]?.input && JSON.parse(tasks[0].input);
  if (!tasks.length || first?.leadReview || first?.canvasQuestion) return false;
  return tasks.every((task, index) => {
    if (terminal.has(task.run_state)) return true;
    if (task.run_state !== null) return false;
    const input = task.input && JSON.parse(task.input);
    const continuesAfterFailure = input?.editorRetestBatch || input?.editorBatchBuild || input?.editorBatchStartup;
    return tasks.slice(0, index).some(earlier => earlier.run_state === 'closed-unconfirmed' ||
      (!continuesAfterFailure && terminal.has(earlier.run_state) && earlier.run_state !== 'completed'));
  });
}

function recordedChecks(task) {
  return [
    ['Browser playtest', task.browser_qa_outcome], ['Godot package check', task.desktop_outcome], ['Editor test', task.editor_outcome],
    ['Desktop startup', task.desktop_startup && JSON.parse(task.desktop_startup).outcome],
    ['Android startup', task.android_startup && JSON.parse(task.android_startup).outcome]
  ].filter(([, outcome]) => measured.has(outcome)).map(([name, outcome]) => ({ name, outcome }));
}

export function productionDebrief(source, tasks, revisions) {
  const excerpts = new Set(tasks.filter(task => task.answer?.trim()).slice(-8).map(task => task.id));
  const evidence = {
    missionId: source.id, title: source.title, goal: source.goal.slice(0, 420),
    outcome: tasks.every(task => task.run_state === 'completed') ? 'completed' : 'stopped',
    tasks: tasks.map(task => ({ taskId: task.id, specialist: task.specialist, action: task.action,
      state: task.run_state ?? 'not started', checks: recordedChecks(task),
      ...(excerpts.has(task.id) && { report: task.answer.trim().slice(0, 180) }) })),
    revisions: revisions.map(({ id, label, review }) => ({ id, label, review: review ?? 'awaiting review' }))
  };
  return { evidence, reviewKey: createHash('sha256').update(JSON.stringify(evidence)).digest('hex') };
}
