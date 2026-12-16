import { browserQaAccessibleTarget, browserQaPlan, browserQaProfiles, browserQaStep, isQaKey } from './browser-qa-plan.mjs';
import { isGameEvent } from './cinematic-player.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

// Match a rehearsal to the original export inside the saved cinematic build.
// A clip used at several events cannot identify the event by its URL alone.
export function eventRoute(build, report) {
  const scene = build.cinematic;
  const step = report.steps?.at(-1);
  if (scene?.kind !== 'custom' || report.revisionId !== scene.revisionId ||
      report.manifestSha256 !== scene.fingerprint || report.outcome !== 'passed' ||
      report.passed !== report.steps?.length || report.total !== report.passed ||
      step?.operation !== 'expect event' || !isGameEvent(step.value) ||
      !Object.hasOwn(browserQaProfiles, report.profile)) return;
  const cue = scene.cues.find(item => item.event === step.value);
  if (!cue || !build.files.some(file => file.path === 'gb-cinematics/' + cue.file && file.sha256 === cue.sha256)) return;
  return { event: step.value, file: cue.file, sharedFile: scene.cues.some(item => item.file === cue.file && item.event !== cue.event),
    reportId: report.id, profile: report.profile, route: report.steps.slice(0, -1) };
}

export function returnCheck(build, report, fields) {
  const route = eventRoute(build, report);
  if (!route) throw new StudioError('Choose a passing event check for the original game and a clip saved at that event.', 409);
  const kind = choice(fields.control, { button: true, key: true, step: true }, 'first move');
  const move = required(fields.move, 'First move', 200);
  const outcome = required(fields.outcome, 'Expected change', 200);
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(move + outcome)) throw new StudioError('Use one line for each field.');
  const action = kind === 'button' ? `${route.profile === 'phone' ? 'tap' : 'click'} role=button[name="${move}"]` :
    kind === 'key' ? 'press body | ' + move : move;
  const pixel = outcome.startsWith('expect pixel ');
  const { steps } = browserQaPlan({ profile: route.profile, plan: action + '\n' + (pixel ? outcome : 'expect visible text="' + outcome + '"') });
  if (steps.length !== 2 || !['click', 'tap', 'select', 'press'].includes(steps[0].operation) ||
      (steps[0].operation === 'press' && !isQaKey(steps[0].value))) {
    throw new StudioError('Choose a single button, key or player input.');
  }
  return { ...route, action: steps[0], expected: steps[1] };
}

export const returnMove = action => action.operation === 'press' ? 'Press ' + action.value :
  browserQaAccessibleTarget(action.selector)?.name ?? browserQaStep(action);
export const returnGoal = expected => browserQaAccessibleTarget(expected.selector)?.text ?? browserQaStep(expected);

export function returnSummary(check) {
  return check.trials.map(({ skip, problem }) =>
    (skip ? 'Skip' : 'Watch') + ' · ' + (problem || 'The expected change appeared after the move.')).join('\n');
}
