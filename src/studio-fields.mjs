export class StudioError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function required(value, label, max) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.length > max) throw new StudioError(`${label} must be 1–${max} characters.`);
  return result;
}

export function choice(value, values, label) {
  if (typeof value !== 'string' || !Object.hasOwn(values, value)) throw new StudioError(`Select a valid ${label}.`);
  return value;
}
