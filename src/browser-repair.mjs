import { posix } from 'node:path';
import { browserBuildSpecialist } from './browser-build-runner.mjs';
import { browserQaSpecialist, browserQaStep } from './browser-qa-plan.mjs';
import { godotSpecialist } from './godot-runner.mjs';
import { godotRepairFile } from './godot-web.mjs';
import { sourceSpecialist } from './source-review.mjs';
import { StudioError } from './studio-fields.mjs';

export const repairAttempts = { 1: '1 attempt', 2: '2 attempts', 3: '3 attempts' };
export const repairMinutes = { 5: '5 minutes', 15: '15 minutes', 30: '30 minutes' };
export const repairTimeout = 'The repair time limit was reached.';
export const isTwoStepRepair = repair => ['desktop', 'android', 'editor'].includes(repair?.kind);

const repairBuilders = {
  vite: { id: browserBuildSpecialist.id, label: 'Vite' },
  godot: { id: godotSpecialist.id, label: 'Godot Web' }
};

export function browserRepairBuilder(provenance, mapped) {
  if (!/^[a-f0-9]{64}$/u.test(provenance?.sourceSha256 ?? '')) return null;
  const godot = provenance.tool === 'godot' ? provenance : provenance.godotWeb;
  if (godot && (!provenance.version || !godot.preset || !/^[a-f0-9]{64}$/u.test(godot.presetSha256) ||
    !/^res:\/\/.+\.gd$/u.test(godot.smoke))) return null;
  if (godot && mapped?.networkBuild && mapped.godotPreset === godot.preset) {
    return { id: mapped.agentId, label: 'Mapped Godot Web worker' };
  }
  return Object.hasOwn(repairBuilders, provenance.tool) ? repairBuilders[provenance.tool] : null;
}

export function canRepairBrowser(scope, builder) {
  return Boolean(scope && builder && [sourceSpecialist.id, builder.id, browserQaSpecialist.id].every(
    id => scope.agents.includes(id)) && ['plan', 'build', 'test'].every(action => scope.actions.includes(action)));
}

export function browserRepairFile(path, provenance) {
  const godot = provenance.tool === 'godot' ? provenance : provenance.godotWeb;
  if (godot) return godotRepairFile(path, godot.smoke.slice(6));
  if (typeof path !== 'string' || !/\.(?:html|css|[cm]?js|jsx|ts|tsx)$/iu.test(path) ||
      /(?:^|\/)[^/]*\.config\.[^/]+$|(?:^|\/)node_modules\//iu.test(path)) {
    throw new StudioError('Choose one browser source file, such as index.html or src/game.js.');
  }
  return path;
}

export { godotRepairFile };

export function validateGodotRepairPlan(provenance, plan) {
  const resource = plan?.script && 'res://' + posix.normalize(plan.script.replaceAll('\\', '/'));
  if (plan?.preset !== provenance.preset || plan?.presetHash !== provenance.presetSha256 || resource !== provenance.smoke) {
    throw new StudioError('The Godot export preset or smoke test changed. Build and test the current source before starting another repair.', 409);
  }
}

export function repairFeedback(report) {
  return { passed: report.passed, total: report.total,
    ...(report.firstFailed && { firstFailed: browserQaStep(report.firstFailed).slice(0, 240) }),
    ...(report.errors?.[0] && { error: report.errors[0].slice(0, 240) }) };
}

export function repairTimeEnded(readyAt, minutes, at) {
  return at >= Date.parse(readyAt) + minutes * 60_000;
}

export function repairStatus(steps, limits) {
  const last = steps.at(-1);
  if (last.run_state === 'completed') {
    if ((last.browser_qa_outcome ?? last.desktop_outcome ?? last.editor_outcome) === 'passed') return 'Passed';
    return JSON.parse(last.input).repair.attempt === limits.attempts ? 'Attempt limit reached' : 'Time limit reached';
  }
  if (steps.some(task => [repairTimeout, 'The browser repair time limit was reached.'].includes(task.last_error))) return 'Time limit reached';
  if (steps.some(task => ['failed', 'interrupted', 'cancelled'].includes(task.run_state))) {
    return 'Stopped before a completed playtest';
  }
  return null;
}
