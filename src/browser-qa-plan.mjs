import { isDeepStrictEqual } from 'node:util';
import { choice, required, StudioError } from './studio-fields.mjs';
import { isGameEvent } from './cinematic-player.mjs';

export const browserQaSpecialist = { id: 'gamebrain-browser-qa', name: 'Browser Playtest Specialist', actions: ['test'] };
export const browserQaProfiles = { desktop: 'Desktop · 1280 × 720', phone: 'Phone emulation · 390 × 844' };
export const browserQaPlanLimit = 2400;
export const recordingPauses = { 700: 'Quick · 0.7 seconds', 1800: 'Measured · 1.8 seconds', 3500: 'Story · 3.5 seconds' };
export function availableRecordingPauses(steps) {
  const inputs = steps.filter(step => !step.operation.startsWith('expect ')).length;
  return Object.fromEntries(Object.entries(recordingPauses).filter(([ms]) => inputs * Number(ms) + Math.max(1100, Number(ms)) < 25000));
}
export const qaPlanningRole = 'qa-playtest-lead';
export const qaObjectiveLimit = 1000;
export const previewResults = { text: 'Visible text', value: 'Control value', log: 'Game console message', event: 'First cinematic event call' };
const plannedOperations = ['click', 'tap', 'select', 'press', 'expect text', 'expect value', 'expect visible'];
const visualOperations = ['click', 'tap', 'press', 'expect pixel', 'expect log'];
const pattern = /^(click|tap|press|select|expect text|expect value|expect visible|expect hidden|expect pixel|expect touch) (.+)$/u;
const needsValue = new Set(['press', 'select', 'expect text', 'expect value', 'expect pixel']);
const visibilityChecks = ['expect visible', 'expect hidden'];

export function browserQaAccessibleTarget(selector) {
  const role = /^role=(button|link|checkbox|radio|slider|combobox|tab|menuitem|textbox)\[name="([^"\\]+)"\]$/u.exec(selector);
  if (role && role[2].trim()) return { role: role[1], name: role[2] };
  const text = /^text="([^"\\]+)"$/u.exec(selector);
  if (text && text[1].trim()) return { text: text[1] };
  return null;
}

export function browserQaPixel(value) {
  const parts = /^(\d{1,4}),(\d{1,4}),#([a-f0-9]{6})(?:,(\d{1,2}))?$/iu.exec(value ?? '');
  if (!parts || Number(parts[4] ?? 0) > 32) return null;
  const [, x, y, rgb, tolerance = '0'] = parts;
  return { x: Number(x), y: Number(y), channels: rgb.match(/../gu).map(channel => Number.parseInt(channel, 16)),
    tolerance: Number(tolerance) };
}

export function browserQaStep(step) {
  return `${step.operation}${step.selector ? ' ' + step.selector : ''}${step.value === undefined ? '' : ` | ${step.value}`}`;
}

export function matchesPreviewCheck(plan, report) {
  return Boolean(report?.image && report.profile === plan.profile && report.total === plan.steps.length &&
    Number.isInteger(report.passed) && report.passed >= 0 && report.passed <= report.total &&
    isDeepStrictEqual(report.firstFailed, plan.steps[report.passed]) &&
    Array.isArray(report.errors) && ['passed', 'failed'].includes(report.outcome) &&
    (report.outcome === 'passed') === (report.passed === report.total && !report.errors.length));
}

export function browserQaPlan(input) {
  const profile = choice(input.profile, browserQaProfiles, 'browser profile');
  const plan = required(input.plan, 'Playtest steps', browserQaPlanLimit);
  const lines = plan.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  if (lines.length > 16) throw new StudioError('Use up to 16 browser playtest steps.');
  const steps = lines.map((line, index) => {
    const event = /^expect event\s+\|\s+(.+)$/u.exec(line);
    if (event) {
      if (!isGameEvent(event[1]) || index !== lines.length - 1) {
        throw new StudioError('Finish the playtest with one cinematic event name, for example expect event | gate.open');
      }
      return { operation: 'expect event', value: event[1] };
    }
    const log = /^expect log\s+\|\s+([^\u0000-\u001f\u007f]{1,200})$/u.exec(line);
    if (log) return { operation: 'expect log', value: log[1] };
    const match = pattern.exec(line);
    const [, operation, spec] = match ?? [];
    const separator = spec && /\s+\|\s+/u.exec(spec);
    const selector = (separator ? spec.slice(0, separator.index) : spec)?.trim();
    const value = separator ? spec.slice(separator.index + separator[0].length).trim() : undefined;
    const cursor = ['click', 'tap'].includes(operation);
    const accessible = /^(role|text)=/u.test(selector ?? '');
    const target = accessible && browserQaAccessibleTarget(selector);
    const validAccessible = target && (visibilityChecks.includes(operation) ||
      (target.role && (cursor || ['press', 'select'].includes(operation))));
    if (!selector || selector.length > 160 || /[\u0000-\u001f\u007f]|>>/u.test(selector) ||
      (accessible && !validAccessible) ||
      (needsValue.has(operation) && (!value || value.length > 200)) ||
      (operation === 'expect pixel' && !browserQaPixel(value)) ||
      (!needsValue.has(operation) && value !== undefined && !(cursor && /^\d{1,4},\d{1,4}$/u.test(value))) ||
      (['tap', 'expect touch'].includes(operation) && profile !== 'phone')) {
      throw new StudioError(`Check the operation, selector and expected value on step ${index + 1}.`);
    }
    return { operation, selector, ...(value !== undefined && { value }) };
  });
  if (!steps.some(step => step.operation.startsWith('expect '))) throw new StudioError('Add at least one expected result to the playtest.');
  return { profile, steps };
}

export function canPlanBrowserQa(scope, plannerId) {
  return canRunBrowserQa(scope) && scope.agents.includes(plannerId) && scope.actions.includes('plan');
}

export function canRunBrowserQa(scope) {
  return Boolean(scope?.agents.includes(browserQaSpecialist.id) && scope.actions.includes('test'));
}

const counts = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen'];
const keys = /^(?:[a-zA-Z0-9]|Enter|Space|Tab|Backspace|Arrow(?:Up|Down|Left|Right)|Escape|Home|End)$/u;
export const isQaKey = key => keys.test(key);

// Allocate one control choice per line. The worker cannot invent additional
// inputs, change an explicit action or decide how many times it runs.
function previewActions(objective, profile) {
  let total = 0;
  return objective.split(/\r?\n/u).map(line => line.trim()).filter(Boolean).map(line => {
    const instruction = line.replace(/[.!?]\s+(?:read|check|verify|expect)\b.*/iu, '').replace(/[.!?]$/u, '').trim();
    if (/\b(?:and|then)\s+(?:tap|click|press|select|choose)\b/iu.test(instruction)) {
      throw new StudioError('Write each player action on a separate line.');
    }
    const times = /\s+(once|twice|thrice|(\w+)\s+times?)$/iu.exec(instruction);
    const word = times?.[2]?.toLowerCase();
    const count = !times ? 1 : word ? (/^\d+$/u.test(word) ? Number(word) : counts.indexOf(word))
      : { once: 1, twice: 2, thrice: 3 }[times[1].toLowerCase()];
    total += count;
    if (count < 1 || total > 14) throw new StudioError('Use up to 14 player actions including repeats. Write counts like “twice” or “3 times”.');
    const action = times ? instruction.slice(0, times.index).trim() : instruction;
    const verb = /^(tap|click|select|choose|press)\b/iu.exec(action)?.[1].toLowerCase();
    const operation = verb === 'choose' ? 'select' : verb;
    if (operation === 'tap' && profile !== 'phone') throw new StudioError('Choose Phone for taps or use click for a desktop playtest.');
    const key = operation === 'press' && action.slice(5).trim();
    return { action, count, ...(operation && { operation }), ...(key && keys.test(key) && { key }) };
  });
}

export function previewPlaytest({ profile, plan, previewObjective, previewExpected, previewOutcome, previewReady }) {
  if (!previewObjective?.trim() && !previewExpected?.trim() && !previewReady?.trim()) {
    return plan?.trim() ? browserQaPlan({ profile, plan }) : undefined;
  }
  if (plan?.trim()) throw new StudioError('Choose a QA Lead scenario or enter manual steps. Clear the other option first.');
  const objective = required(previewObjective, 'Player actions', qaObjectiveLimit);
  const value = required(previewExpected, 'Exact expected result', 200);
  const operation = 'expect ' + choice(previewOutcome ?? 'text', previewResults, 'expected result type');
  if (operation === 'expect event' && !isGameEvent(value)) throw new StudioError('Enter one exact cinematic event name.');
  const readyLog = previewReady?.trim() && required(previewReady, 'Startup message', 200);
  if ([value, readyLog].some(text => text && /[\u0000-\u001f\u007f]/u.test(text))) {
    throw new StudioError('Use one line per expected result or startup message.');
  }
  return { profile: choice(profile, browserQaProfiles, 'browser profile'), objective,
    previewGoal: { operation, value, requests: previewActions(objective, profile), ...(readyLog && { readyLog }) } };
}

const previewInputs = ['click', 'tap', 'select', 'press'];

// The lead can choose inputs and an observed target. Studio supplies the pass condition.
export function previewCheck(planning, proposal) {
  const { controls, profile, previewGoal: goal } = planning;
  const { actions, resultTarget } = proposal;
  const rationale = required(proposal.rationale, 'Playtest rationale', 320);
  if (!Array.isArray(actions) || !actions.length || actions.length !== goal.requests.length) throw new Error('Invalid preview actions.');
  const steps = actions.flatMap(({ operation, target, value }, i) => {
    const requested = goal.requests[i];
    const control = controls.find(item => item.number === target);
    if ((requested.operation && operation !== requested.operation) || (requested.key && value !== requested.key) ||
        !previewInputs.includes(operation) || !control?.operations.includes(operation) ||
        typeof value !== 'string' || /[\u0000-\u001f\u007f]/u.test(value) ||
        (operation === 'select' && !control.options?.some(option => option.value === value)) ||
        (operation === 'press' && !keys.test(value)) ||
        (['click', 'tap'].includes(operation) && value !== '')) throw new Error('Invalid preview input.');
    return Array.from({ length: requested.count }, () => ({ operation, selector: control.selector, ...(value && { value }) }));
  });
  if (goal.readyLog) steps.unshift({ operation: 'expect log', value: goal.readyLog });
  const { operation, value } = goal;
  if (['expect log', 'expect event'].includes(operation) && resultTarget === 0) steps.push({ operation, value });
  else {
    const result = controls.find(item => item.number === resultTarget);
    if (!result?.operations.includes(operation)) throw new Error('Invalid preview result target.');
    steps.push({ operation, selector: result.selector, value });
  }
  const parsed = browserQaPlan({ profile, plan: steps.map(browserQaStep).join('\n') });
  if (!isDeepStrictEqual(steps, parsed.steps)) throw new Error('The check changed during validation.');
  return { ...parsed, rationale, actions, resultTarget };
}

export function browserQaProposalFormat(controls, visual, goal) {
  if (goal) {
    const allowed = previewInputs.filter(op => goal.requests.some(request => !request.operation || request.operation === op));
    const inputs = controls.filter(control => control.operations.some(op => allowed.includes(op)));
    const results = ['expect log', 'expect event'].includes(goal.operation) ? [0] : controls.filter(c => c.operations.includes(goal.operation)).map(c => c.number);
    if (!inputs.length || !results.length) throw new Error('No visible controls support this scenario. Use manual steps or try another result type.');
    return { type: 'object', additionalProperties: false, required: ['rationale', 'actions', 'resultTarget'], properties: {
      rationale: { type: 'string', minLength: 1, maxLength: 320 },
      actions: { type: 'array', minItems: goal.requests.length, maxItems: goal.requests.length, items: {
        type: 'object', additionalProperties: false, required: ['operation', 'target', 'value'], properties: {
          operation: { type: 'string', enum: allowed.filter(op => inputs.some(c => c.operations.includes(op))) },
          target: { type: 'integer', enum: inputs.map(control => control.number) },
          value: { type: 'string', maxLength: 100 }
        }
      } },
      resultTarget: { type: 'integer', enum: results }
    } };
  }
  return { type: 'object', additionalProperties: false, required: ['rationale', 'steps'], properties: {
    rationale: { type: 'string', minLength: 1, maxLength: 320 },
    steps: { type: 'array', minItems: 1, maxItems: 10, items: {
      type: 'object', additionalProperties: false, required: ['operation', 'target', 'value'], properties: {
        operation: { type: 'string', enum: visual ? controls[0].operations : plannedOperations },
        target: { type: 'integer', enum: controls.map(control => control.number) },
        value: { type: 'string', maxLength: 200 }
      }
    } }
  } };
}

function visualStep(planning, control, operation, value) {
  if (!visualOperations.includes(operation)) throw new Error();
  if (operation === 'expect log') {
    if (!value || !planning.objective.includes(value)) throw new Error();
    return 'expect log | ' + value;
  }
  if (operation !== 'press') {
    const valid = operation === 'expect pixel' ? browserQaPixel(value) : /^\d{1,4},\d{1,4}$/u.test(value);
    const [x, y] = value.split(',').map(Number);
    if (!valid || x >= planning.frame.width || y >= planning.frame.height) throw new Error();
  }
  return operation + ' ' + control.selector + ' | ' + value;
}

export function browserQaProposal(planning, answer) {
  try {
    const result = JSON.parse(answer);
    if (planning.previewGoal) {
      const proposal = previewCheck(planning, result);
      return { status: 'completed', answer: proposal.rationale, data: { browserQaProposal: proposal } };
    }
    const rationale = required(result.rationale, 'Playtest rationale', 320);
    if (!Array.isArray(result.steps) || !result.steps.length || result.steps.length > 10) throw new Error();
    const lines = result.steps.map(({ target, operation, value }) => {
      const control = planning.controls.find(item => item.number === target);
      if (!control || !control.operations.includes(operation) ||
          typeof value !== 'string' || value.length > 200 || /[\u0000-\u001f\u007f]/u.test(value)) throw new Error();
      if (operation === 'press' && !/^[A-Za-z0-9+ -]{1,40}$/u.test(value)) throw new Error();
      if (planning.visual) return visualStep(planning, control, operation, value);
      if (!plannedOperations.includes(operation)) throw new Error();
      if (operation === 'select' && !control.options?.some(option => option.value === value)) throw new Error();
      if (['click', 'tap', 'expect visible'].includes(operation) && value !== '') throw new Error();
      return operation + ' ' + control.selector + (value ? ' | ' + value : '');
    });
    const plan = browserQaPlan({ profile: planning.profile, plan: lines.join('\n') });
    if (planning.visual) {
      const input = plan.steps.findIndex(step => !step.operation.startsWith('expect '));
      if (input < 0 || !plan.steps.slice(input + 1).some(step => step.operation.startsWith('expect '))) throw new Error();
    }
    return { status: 'completed', answer: rationale, data: { browserQaProposal: { ...plan, rationale } } };
  } catch {
    const subject = planning.visual ? 'canvas' : 'controls';
    throw new Error(`The QA Lead did not propose a valid test for the inspected ${subject}. Request a new plan or write steps in Workbench.`);
  }
}
