// Portable environment timeline. Coordinates are metres east, north and up.
const tau = 2 * Math.PI;
const waveBands = [[0.56, 7.5, 1.7, 0.16], [0.30, 4.2, 2.5, 0.93], [0.14, 2.1, 3.6, -0.62]];
const interpolate = (a, b, ratio) => a + (b - a) * ratio;
const between = (value, lower, upper) => Math.max(lower, Math.min(upper, value));

export const environmentSourceLimit = 24 * 1024;
export const environmentRanges = {
  at: [0, 900], windEast: [-50, 50], windNorth: [-50, 50], gust: [0, 35], rain: [0, 250],
  visibility: [10, 20_000], waveHeight: [0, 6], currentEast: [-8, 8], currentNorth: [-8, 8]
};
const stormRanges = { base: [140, 5000], depth: [80, 3000], clearCoverage: [0, 1] };
export const stormDefaults = { base: 430, depth: 600, clearCoverage: 0.22, thunder: true };
export const clothDefaults = { material: 'canvas', width: 0.85, length: 0.86 };
export const clothMaterials = { canvas: 'Waxed canvas', shell: 'Rain shell', wool: 'Wool' };

function record(value, keys, message) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) throw new Error(message);
}

function number(value, range, label) {
  if (!Number.isFinite(value) || value < range[0] || value > range[1]) {
    throw new Error(`${label} must be between ${range[0]} and ${range[1]}.`);
  }
  return value === 0 ? 0 : value;
}

export function parseEnvironment(source) {
  if (typeof source !== 'string' || !source.trim() || source.length > environmentSourceLimit) {
    throw new Error('Enter an environment timeline of up to 24 KiB.');
  }
  let profile;
  try { profile = JSON.parse(source); }
  catch { throw new Error('Enter a valid environment timeline JSON object.'); }
  const keys = ['schema', 'seed', 'waterLevel', 'keyframes'];
  if (profile && Object.hasOwn(profile, 'storm')) keys.push('storm');
  if (profile && Object.hasOwn(profile, 'cloth')) keys.push('cloth');
  if (profile && Object.hasOwn(profile, 'garment')) keys.push('garment');
  record(profile, keys, 'Use schema, seed, waterLevel, keyframes and optional storm, cloth and garment settings in the environment timeline.');
  if (profile.schema !== 1 || !Number.isInteger(profile.seed) || profile.seed < 0 || profile.seed >= 2 ** 31
      || !Array.isArray(profile.keyframes) || profile.keyframes.length < 2 || profile.keyframes.length > 48) {
    throw new Error('Use schema 1, a nonnegative 31-bit integer seed, and 2 to 48 keyframes.');
  }
  const waterLevel = number(profile.waterLevel, [-5, 5], 'Water level');
  const keyframes = profile.keyframes.map((frame, index) => {
    const label = `Keyframe ${index + 1}`;
    record(frame, Object.keys(environmentRanges), `${label} needs each of the nine weather and timing fields.`);
    return Object.fromEntries(Object.entries(environmentRanges).map(([field, range]) => [field, number(frame[field], range, `${label} ${field}`)]));
  });
  if (keyframes[0].at !== 0 || keyframes.some((frame, i) => i > 0 && frame.at - keyframes[i - 1].at < 0.1 - 1e-9)) {
    throw new Error('Start at zero and leave at least 0.1 seconds between successive keyframes.');
  }
  const result = { schema: 1, seed: profile.seed, waterLevel, keyframes };
  if (Object.hasOwn(profile, 'storm')) {
    record(profile.storm, [...Object.keys(stormRanges), 'thunder'], 'Storm settings need base, depth, clearCoverage and thunder.');
    const storm = Object.fromEntries(Object.entries(stormRanges).map(([field, range]) => [field, number(profile.storm[field], range, `Storm ${field}`)]));
    if (typeof profile.storm.thunder !== 'boolean') throw new Error('Storm thunder must be true or false.');
    result.storm = { ...storm, thunder: profile.storm.thunder };
  }
  if (Object.hasOwn(profile, 'cloth')) {
    const cloth = profile.cloth;
    record(cloth, Object.keys(clothDefaults), 'Cloth settings need material, width and length.');
    if (typeof cloth.material !== 'string' || !Object.hasOwn(clothMaterials, cloth.material)) throw new Error('Choose a cape material.');
    result.cloth = { material: cloth.material, width: number(cloth.width, [.58, 1.30], 'Cape width'),
      length: number(cloth.length, [.48, 1.15], 'Cape length') };
  }
  if (Object.hasOwn(profile, 'garment')) {
    const garment = profile.garment;
    record(garment, ['sceneVersion', 'kitVersion', 'kitSha256'], 'A garment must reference a saved fitting and its exact kit.');
    const id = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
    if (!['sceneVersion', 'kitVersion', 'kitSha256'].every(field => typeof garment[field] === 'string') ||
        !id.test(garment.sceneVersion) || !id.test(garment.kitVersion) || !/^[0-9a-f]{64}$/u.test(garment.kitSha256)) {
      throw new Error('A garment must reference a saved fitting and its exact kit.');
    }
    result.garment = { sceneVersion: garment.sceneVersion, kitVersion: garment.kitVersion, kitSha256: garment.kitSha256 };
  }
  return result;
}

export function environmentWaves(seed, originEast = 0, originNorth = 0) {
  const angle = seed % 360 / 360 * tau;
  return waveBands.map(([share, wavelength, radiansPerSecond, offset], band) => {
    const east = Math.cos(angle + offset);
    const north = Math.sin(angle + offset);
    const waveNumber = tau / wavelength;
    const phase = ((seed + 53 * band) % 997) / 997 * tau + waveNumber * (east * originEast + north * originNorth);
    return { share, east, north, waveNumber, radiansPerSecond, phase: ((phase % tau) + tau) % tau };
  });
}

export function sampleEnvironment(profile, seconds) {
  const keys = profile.keyframes;
  const time = Math.max(0, seconds);
  const keyTime = between(time, 0, keys.at(-1).at);
  const index = keys.findIndex(key => key.at >= keyTime);
  const left = keys[Math.max(0, index - 1)];
  const right = keys[index];
  const ratio = left === right ? 0 : (keyTime - left.at) / (right.at - left.at);
  const at = field => interpolate(left[field], right[field], ratio);
  const windEast = at('windEast');
  const windNorth = at('windNorth');
  const speed = Math.hypot(windEast, windNorth);
  const seedPhase = profile.seed % 997 / 997 * tau;
  const gustSignal = 0.5 + 0.3 * Math.sin(time * 1.4 + seedPhase) + 0.2 * Math.sin(time * 2.7 + seedPhase * 2);
  const gustStrength = at('gust');
  const gustScale = gustSignal * gustStrength / Math.max(speed, 1.5);
  const gust = speed * gustScale;
  const waveHeight = at('waveHeight');
  let driftEast = (time - keyTime) * at('currentEast');
  let driftNorth = (time - keyTime) * at('currentNorth');
  let windDriftEast = (time - keyTime) * windEast;
  let windDriftNorth = (time - keyTime) * windNorth;
  // Integrate the current and wind so speed changes preserve the travelling fields.
  for (let i = 1; i <= index; i++) {
    const start = keys[i - 1];
    const end = keys[i];
    const elapsed = Math.min(keyTime, end.at) - start.at;
    const fraction = elapsed / (end.at - start.at);
    driftEast += elapsed * (start.currentEast + fraction * (end.currentEast - start.currentEast) / 2);
    driftNorth += elapsed * (start.currentNorth + fraction * (end.currentNorth - start.currentNorth) / 2);
    windDriftEast += elapsed * interpolate(start.windEast, end.windEast, fraction / 2);
    windDriftNorth += elapsed * interpolate(start.windNorth, end.windNorth, fraction / 2);
  }
  return { time, windEast: windEast * (1 + gustScale), windNorth: windNorth * (1 + gustScale),
    gust, rain: at('rain'), visibility: at('visibility'), waveHeight, windChop: waveHeight * 0.17 * Math.min((speed + gust) / 25, 1),
    currentEast: at('currentEast'), currentNorth: at('currentNorth'), driftEast, driftNorth,
    baseWindEast: windEast, baseWindNorth: windNorth, gustStrength, windDriftEast, windDriftNorth };
}

// Sample at east/north metres relative to the project's shared origin for adjoining tiles.
export function sampleWind(profile, state, east, north) {
  const x = east - state.windDriftEast;
  const y = north - state.windDriftNorth;
  const phase = profile.seed % 997 / 997 * tau;
  const front = tau * (0.85 * x + 0.53 * y) / 43 + phase;
  const eddy = tau * (-0.39 * x + 0.92 * y) / 16 - phase;
  const surge = 0.5 + 0.35 * Math.sin(front) + 0.15 * Math.sin(eddy);
  const scale = state.gustStrength / Math.max(Math.hypot(state.baseWindEast, state.baseWindNorth), 1.5);
  const sideways = 0.24 * scale * surge * Math.sin(eddy);
  return {
    east: state.baseWindEast * (1 + surge * scale) - state.baseWindNorth * sideways,
    north: state.baseWindNorth * (1 + surge * scale) + state.baseWindEast * sideways
  };
}

export const stormPeriod = 8;

export function stormCoverage(settings, state) {
  return interpolate(settings.clearCoverage, 1, between(state.rain / 54, 0, 1));
}

// Strike coordinates use the scene's launch point as their east/north origin.
export function stormStrike(profile, slot) {
  if (!profile.storm?.thunder || slot < 0) return null;
  const p = 2_147_483_647;
  let random = (profile.seed + (slot % p) * 104729) % (p - 1) + 1;
  function draw() {
    random = (random * 48271) % p;
    return random / p;
  }
  const time = slot * stormPeriod + 1.1 + 4 * draw();
  const azimuth = draw() * tau;
  const range = 240 + 840 * draw();
  const tilt = draw() * tau;
  const rain = sampleEnvironment(profile, time).rain;
  if (rain < 8) return null;
  return { time, east: range * Math.cos(azimuth), north: range * Math.sin(azimuth),
    up: profile.storm.base + profile.storm.depth * 0.38, tilt, strength: between(rain / 32, 0.24, 1) };
}

export function stormFlash(strike, time) {
  const age = time - strike?.time;
  if (!(age >= 0 && age < 0.48)) return 0;
  return strike.strength * (Math.exp(-age * 23) + Math.max(0, 1 - Math.abs(age - 0.16) * 21) * 0.45);
}

export function loadCoastalWaves(bytes, record) {
  const { schema, samples, span } = record;
  if (schema !== 1 || !Number.isInteger(samples) || samples < 2 || samples > 129 || !Number.isFinite(span) || span < 24 || span > 512 ||
      bytes.byteLength !== samples * samples * 32) throw new Error('Invalid coastal wave field.');
  return { data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), samples, span };
}

export function sampleCoastalWaves({ data, samples, span }, east, north) {
  const x = between(east / span + 0.5, 0, 1) * (samples - 1);
  const y = between(north / span + 0.5, 0, 1) * (samples - 1);
  const left = Math.floor(x), bottom = Math.floor(y);
  const right = Math.min(left + 1, samples - 1), top = Math.min(bottom + 1, samples - 1);
  function channel(component, planeOffset = 0) {
    const at = (column, row) => data.getFloat32(planeOffset + ((row * samples + column) * 4 + component) * 4, true);
    return interpolate(interpolate(at(left, bottom), at(right, bottom), x - left),
      interpolate(at(left, top), at(right, top), x - left), y - bottom);
  }
  const gainOffset = samples * samples * 16;
  return [channel(0), channel(1), channel(2), channel(3), channel(0, gainOffset), channel(1, gainOffset), channel(2, gainOffset)];
}

export function loadRegionalWater(bytes, record) {
  const { columns, rows, west, south, width, length } = record;
  if (record.schema !== 1 || record.file !== 'regional-water.bin' ||
      ![columns, rows].every(n => Number.isInteger(n) && n >= 2 && n <= 2048) ||
      ![west, south, width, length].every(Number.isFinite) || west >= 0 || south >= 0 || west + width <= 0 || south + length <= 0 ||
      bytes.byteLength !== columns * rows * 4) throw new Error('Invalid regional water field.');
  return { columns, rows, west, south, width, length, data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
}

export function sampleRegionalDepth({ columns, rows, west, south, width, length, data }, east, north) {
  const x = (east - west) / width * (columns - 1), y = (north - south) / length * (rows - 1);
  if (x < 0 || x > columns - 1 || y < 0 || y > rows - 1) return 0;
  const left = Math.floor(x), bottom = Math.floor(y);
  const right = Math.min(left + 1, columns - 1), top = Math.min(bottom + 1, rows - 1);
  const at = (column, row) => data.getFloat32((row * columns + column) * 4, true);
  return interpolate(interpolate(at(left, bottom), at(right, bottom), x - left),
    interpolate(at(left, top), at(right, top), x - left), y - bottom);
}

export function sampleWater(profile, waves, state, east, north, coast, region) {
  if (region) {
    const depth = sampleRegionalDepth(region, east, north);
    if (depth <= 0) return profile.waterLevel;
    const t = coast ? between((Math.max(Math.abs(east), Math.abs(north)) / coast.span - 0.4) * 10, 0, 1) : 1;
    const near = t < 1 ? waveLevel(profile, waves, state, east, north, coast, depth) : 0;
    if (!t) return near;
    return interpolate(near, waveLevel(profile, waves, state, east, north, null, depth), t * t * (3 - 2 * t));
  }
  return waveLevel(profile, waves, state, east, north, coast);
}

function waveLevel(profile, waves, state, east, north, coast, depth = Infinity) {
  let elevation = profile.waterLevel;
  let amplitudeTotal = 0;
  const bed = coast && sampleCoastalWaves(coast, east, north);
  for (const [index, wave] of waves.entries()) {
    const phase = wave.waveNumber * (wave.east * (east - state.driftEast) + wave.north * (north - state.driftNorth))
      - state.time * wave.radiansPerSecond + wave.phase + (bed?.[index + 1] ?? 0);
    const amplitude = (state.waveHeight * wave.share + (index === 2 ? state.windChop : 0)) * (bed?.[index + 4] ?? 1) / 2;
    amplitudeTotal += amplitude;
    elevation += amplitude * Math.sin(phase);
  }
  // Limit peak-to-trough height to 0.78 times local depth. A dry sample has zero displacement.
  if (bed) depth = Math.min(depth, bed[0]);
  if (Number.isFinite(depth) && amplitudeTotal > 0) {
    return profile.waterLevel + (elevation - profile.waterLevel) * Math.min(1, Math.max(0, depth) * 0.39 / amplitudeTotal);
  }
  return elevation;
}
