import { isDeepStrictEqual } from 'node:util';
import { StudioError } from './studio-fields.mjs';
import { defaultRescue } from './environment/three/launch-physics.mjs';

export const pickupSettings = Object.freeze({
  pickupRadius: Object.freeze([3, 4, 5, 6, 7, 8, 9]),
  pickupSpeed: Object.freeze([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]),
  alongsideSeconds: Object.freeze([0.25, 0.45, 0.75, 1, 1.5, 2])
});

export function checkedRescue(value = defaultRescue()) {
  const { rafts, pickupRadius, pickupSpeed, alongsideSeconds } = value ?? {};
  if (!Array.isArray(rafts) || !rafts.length || rafts.length > 6) throw new StudioError('Place one to six rafts.');
  const points = [{ x: 0, z: 0 }];
  for (const raft of rafts) {
    const { x, z } = raft ?? {};
    if (![x, z].every(n => Number.isInteger(n) && Math.abs(n) <= 180)) {
      throw new StudioError('Place each raft within 180 metres east, west, north or south using whole metres.');
    }
    if (points.some(p => Math.hypot(p.x - x, p.z - z) < 20)) {
      throw new StudioError('Allow at least 20 metres between rafts and from the start.');
    }
    points.push({ x, z });
  }
  if (!pickupSettings.pickupRadius.includes(pickupRadius) ||
      !pickupSettings.pickupSpeed.includes(pickupSpeed) ||
      !pickupSettings.alongsideSeconds.includes(alongsideSeconds)) {
    throw new StudioError('Choose a pickup radius, speed and hold time from the rescue chart.');
  }
  const rules = { rafts: points.slice(1), pickupRadius, pickupSpeed, alongsideSeconds };
  if (!isDeepStrictEqual(value, rules)) throw new StudioError('Use only the rescue chart settings.');
  return rules;
}

export function rescueForm(fields) {
  const count = Number(fields.crews);
  if (!Number.isInteger(count) || count < 1 || count > 6) throw new StudioError('Place one to six rafts.');
  function metres(key) {
    const value = fields[key]?.trim();
    if (!value) throw new StudioError('Enter both coordinates for each crew.');
    return Number(value);
  }
  const rafts = Array.from({ length: count }, (_, i) => {
    const x = metres('east' + i), north = metres('north' + i);
    return { x: x === 0 ? 0 : x, z: north === 0 ? 0 : -north };
  });
  return checkedRescue({ rafts, pickupRadius: Number(fields.radius), pickupSpeed: Number(fields.speed),
    alongsideSeconds: Number(fields.hold) });
}
