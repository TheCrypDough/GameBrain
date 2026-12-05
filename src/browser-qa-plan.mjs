import { choice, required, StudioError } from './studio-fields.mjs';

export const browserQaSpecialist = { id: 'gamebrain-browser-qa', name: 'Browser Playtest Specialist', actions: ['test'] };
export const browserQaProfiles = { desktop: 'Desktop · 1280 × 720', phone: 'Phone emulation · 390 × 844' };
export const browserQaPlanLimit = 2400;
const pattern = /^(click|tap|press|select|expect text|expect value|expect visible) (.+)$/u;
const needsValue = new Set(['press', 'select', 'expect text', 'expect value']);

export function browserQaPlan(input) {
  const profile = choice(input.profile, browserQaProfiles, 'browser profile');
  const plan = required(input.plan, 'Playtest steps', browserQaPlanLimit);
  const lines = plan.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  if (lines.length > 16) throw new StudioError('Use up to 16 browser playtest steps.');
  const steps = lines.map((line, index) => {
    const match = pattern.exec(line);
    const [, operation, spec] = match ?? [];
    const separator = spec && /\s+\|\s+/u.exec(spec);
    const selector = (separator ? spec.slice(0, separator.index) : spec)?.trim();
    const value = separator ? spec.slice(separator.index + separator[0].length).trim() : undefined;
    const cursor = ['click', 'tap'].includes(operation);
    if (!selector || selector.length > 160 || /[\u0000-\u001f\u007f]|>>/u.test(selector) ||
      (needsValue.has(operation) && (!value || value.length > 200)) ||
      (!needsValue.has(operation) && value !== undefined && !(cursor && /^\d{1,4},\d{1,4}$/u.test(value))) ||
      (operation === 'tap' && profile !== 'phone')) {
      throw new StudioError(`Check the operation, selector and expected value on step ${index + 1}.`);
    }
    return { operation, selector, ...(value !== undefined && { value }) };
  });
  if (!steps.some(step => step.operation.startsWith('expect '))) throw new StudioError('Add at least one expected result to the playtest.');
  return { profile, steps };
}
