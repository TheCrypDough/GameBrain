import { browserBuildSpecialist } from './browser-build-runner.mjs';
import { browserQaSpecialist, browserQaStep } from './browser-qa-plan.mjs';
import { sourceSpecialist } from './source-review.mjs';
import { StudioError } from './studio-fields.mjs';

export const repairAttempts = { 1: '1 attempt', 2: '2 attempts', 3: '3 attempts' };
export const repairMinutes = { 5: '5 minutes', 15: '15 minutes', 30: '30 minutes' };
export const repairTimeout = 'The browser repair time limit was reached.';

export function canRepairBrowser(scope) {
  return Boolean(scope && [sourceSpecialist, browserBuildSpecialist, browserQaSpecialist].every(
    specialist => scope.agents.includes(specialist.id)) && ['plan', 'build', 'test'].every(action => scope.actions.includes(action)));
}

export function browserRepairFile(path) {
  if (typeof path !== 'string' || !/\.(?:html|css|[cm]?js|jsx|ts|tsx)$/iu.test(path) ||
      /(?:^|\/)[^/]*\.config\.[^/]+$|(?:^|\/)node_modules\//iu.test(path)) {
    throw new StudioError('Choose one browser source file, such as index.html or src/game.js.');
  }
  return path;
}

export function repairFeedback(report) {
  return { passed: report.passed, total: report.total,
    ...(report.firstFailed && { firstFailed: browserQaStep(report.firstFailed).slice(0, 240) }),
    ...(report.errors?.[0] && { error: report.errors[0].slice(0, 240) }) };
}

export function repairTimeEnded(readyAt, minutes, at) {
  return at >= Date.parse(readyAt) + minutes * 60_000;
}

export function browserRepairStatus(steps, limits) {
  const last = steps.at(-1);
  if (last.run_state === 'completed') {
    if (last.browser_qa_outcome === 'passed') return 'Passed';
    return steps.length === limits.attempts * 3 ? 'Attempt limit reached' : 'Time limit reached';
  }
  if (steps.some(task => task.last_error === repairTimeout)) return 'Time limit reached';
  if (steps.some(task => ['failed', 'interrupted', 'cancelled'].includes(task.run_state))) {
    return 'Stopped before a completed playtest';
  }
  return null;
}
