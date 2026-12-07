import { createHash } from 'node:crypto';
import { environmentWaves } from './environment-sampler.mjs';

export const coastalWaveFile = 'coastal-waves.bin';
const side = 129;

function waveNumberRatio(deepNumber, depth) {
  const relativeDepth = deepNumber * depth;
  if (relativeDepth >= 8) return 1;
  // Preserve the authored period and offshore wavelength. q satisfies q * tanh(q * k_offshore * depth) = 1.
  let low = 1, high = 4;
  for (let i = 0; i < 23; i++) {
    const middle = (low + high) / 2;
    if (middle * Math.tanh(middle * relativeDepth) < 1) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export function buildCoastalWaveField(profile, placement, height) {
  const { east, north, up, span } = placement;
  const step = span / (side - 1);
  const sea = up + profile.waterLevel;
  const phase = new Float32Array(side * side * 4);
  const gain = new Float32Array(phase.length);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const depth = sea - height(east - span / 2 + x * step, north - span / 2 + y * step);
      if (!Number.isFinite(depth)) throw new Error('The water patch contains a missing terrain depth.');
      phase[(y * side + x) * 4] = depth;
    }
  }

  for (const [band, wave] of environmentWaves(profile.seed).entries()) {
    const dx = Math.sign(wave.east) || 1, dy = Math.sign(wave.north) || 1;
    const xWeight = Math.abs(wave.east) / step, yWeight = Math.abs(wave.north) / step;
    const total = xWeight + yWeight;
    // Sweep the phase correction along the incident direction. At the inflow edges the authored phases apply.
    for (let row = 0; row < side; row++) {
      const y = dy > 0 ? row : side - 1 - row;
      for (let column = 0; column < side; column++) {
        const x = dx > 0 ? column : side - 1 - column;
        const at = (y * side + x) * 4;
        const depth = phase[at];
        let extraNumber = 0;
        if (depth > 0) {
          const ratio = waveNumberRatio(wave.waveNumber, depth);
          extraNumber = wave.waveNumber * (ratio - 1);
          const kd2 = 2 * ratio * wave.waveNumber * depth;
          // The shoaling gain follows the change in group velocity. The runtime limits the combined wave height.
          gain[at + band] = ratio === 1 ? 1 : Math.sqrt(ratio / (1 + kd2 / Math.sinh(kd2)));
        }
        if ((column === 0 && xWeight > 1e-9) || (row === 0 && yWeight > 1e-9)) continue;
        const component = at + 1 + band;
        const fromX = column > 0 ? xWeight * phase[component - dx * 4] : 0;
        const fromY = row > 0 ? yWeight * phase[component - dy * side * 4] : 0;
        phase[component] = (fromX + fromY + extraNumber) / total;
      }
    }
  }

  const bytes = Buffer.alloc((phase.length + gain.length) * 4);
  for (let i = 0; i < phase.length; i++) {
    bytes.writeFloatLE(phase[i], i * 4);
    bytes.writeFloatLE(gain[i], (i + phase.length) * 4);
  }
  return { bytes, record: { schema: 1, file: coastalWaveFile, samples: side, span,
    sha256: createHash('sha256').update(bytes).digest('hex') } };
}
