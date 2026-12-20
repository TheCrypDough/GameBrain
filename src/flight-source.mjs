import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseEnvironment } from './environment-sampler.mjs';
import { withPinnedEnvironment } from './environment-source.mjs';
import { checkedRescue } from './rescue-rules.mjs';
import { checkRescueRuntime } from './flight-runtime.mjs';
import { checkMoorings, coastalWaters, obstructionFile } from './coastal-rescue.mjs';
import { flightBounds, flightCourse } from './environment/three/flight-course.mjs';
import { checkedMove, checkedSequence } from './environment/three/camera-move.mjs';
import { cameraGltf } from './environment/three/camera-gltf.mjs';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const route = 'flight-course.json';
const alternate = 'alternate-weather.json';
const maxBytes = name => name === 'regional-water.bin' ? 16 * 1024 * 1024 : name === 'coastal-waves.bin' ? 129 * 129 * 32
  : name === 'flight-map.png' ? 2 * 1024 * 1024 : name === 'geography.json' ? 1024 * 1024 : 32 * 1024;
const sha = data => createHash('sha256').update(data).digest('hex');
const mismatch = () => new StudioError('The saved game or its environment differs from the browser revision.', 409);

export function hasFlightCourse({ provenance }) {
  return provenance?.engine === 'three' && provenance.source === 'environment' && Boolean(provenance.files?.[route]);
}

export function hasSeaLaunch({ provenance }) {
  return provenance?.engine === 'three' && provenance.source === 'environment' && provenance.atSea === true &&
    Boolean(provenance.files?.['environment.json']) && !provenance.files[route];
}

export const hasRescue = build => hasSeaLaunch(build) && (!build.provenance.files['geography.json'] || Boolean(build.provenance.rescue));

// Read only the requested bounded members. The HTML can contain hundreds of MiB of models.
async function embeddedMembers(chunks, names) {
  const fields = names.map(name => ({ name, tag: `<script type="application/octet-stream" id="file:${name}">`, carry: '' }));
  const result = {};
  for await (const buffer of chunks) {
    const part = buffer.toString('latin1');
    for (const field of fields) {
      if (result[field.name]) continue;
      let slice = field.started ? part : field.carry + part;
      if (!field.started) {
        const index = slice.indexOf(field.tag);
        if (index < 0) {
          field.carry = slice.slice(1 - field.tag.length);
          continue;
        }
        field.started = true;
        field.chunks = [];
        field.length = 0;
        slice = slice.slice(index + field.tag.length);
      }
      const end = slice.indexOf('<');
      const segment = end < 0 ? slice : slice.slice(0, end);
      field.length += segment.length;
      if (field.length > maxBytes(field.name) * 2) throw mismatch();
      field.chunks.push(segment);
      if (end >= 0) {
        result[field.name] = Buffer.from(field.chunks.join(''), 'base64');
        field.chunks = null;
      }
    }
  }
  return result;
}

async function worldFiles(build, webBuilds, names) {
  const { provenance } = build;
  const payload = {};
  if (provenance.offlineHtml) {
    const [file] = build.files;
    if (build.files.length !== 1 || file.path !== 'index.html') throw mismatch();
    Object.assign(payload, await embeddedMembers(webBuilds.archiveChunks(build, file), names));
  } else {
    for (const name of names) {
      const file = build.files.find(item => item.path === name);
      if (!file || file.bytes > maxBytes(name)) throw mismatch();
      const buffers = [];
      for await (const chunk of webBuilds.archiveChunks(build, file)) buffers.push(chunk);
      payload[name] = Buffer.concat(buffers);
    }
  }
  for (const name of names) {
    if (!payload[name] || payload[name].length > maxBytes(name)) throw mismatch();
    if (name === 'environment-build.json') {
      // The embedded record cannot hash itself. The alternate's private Library
      // identity is added only after the public record has been written.
      const { alternateWeather, ...record } = provenance;
      if (!isDeepStrictEqual(JSON.parse(payload[name]), record)) throw mismatch();
    } else if (sha(payload[name]) !== provenance.files[name]) throw mismatch();
  }
  return payload;
}

async function cameraWorld(build, webBuilds, manifest, includeWeather = false) {
  const source = build.provenance;
  if (source?.engine !== 'three' || source.source !== 'environment' || manifest !== webBuildFingerprint(build)) {
    throw new StudioError('Reopen the private environment to export its camera.', 409);
  }
  await webBuilds.verify(build);
  const names = ['environment.json'];
  if (source.files['geography.json']) names.push('geography.json');
  if (includeWeather && source.files[alternate]) names.push(alternate);
  const files = await worldFiles(build, webBuilds, names);
  const profile = parseEnvironment(files['environment.json'].toString('utf8'));
  const geo = files['geography.json'] && JSON.parse(files['geography.json']);
  const origin = geo?.placement ?? { east: 0, north: 0, up: 0 };
  const area = geo ? flightBounds(geo) : { west: -32, south: -21, east: 32, north: 21 };
  if (!area || ![origin.east, origin.north, origin.up].every(Number.isFinite)) throw mismatch();
  const bounds = { min: { x: area.west, y: -area.north }, max: { x: area.east, y: -area.south } };
  return { profile, geo, origin, bounds, other: files[alternate] && JSON.parse(files[alternate]) };
}

export async function cameraScene(build, webBuilds, manifest) {
  if (build.provenance?.cameraSequence !== 1) throw new StudioError('Build a new Three.js environment for the camera crew.', 409);
  const { bounds, profile, geo, origin, other } = await cameraWorld(build, webBuilds, manifest, true);
  const { min, max } = bounds;
  const roof = Math.max(0, (geo?.elevation.max ?? 0) - profile.waterLevel,
    (geo?.city?.highestRoof ?? 0) - origin.up - profile.waterLevel);
  const subjects = { launch: { east: 0, north: 0, height: 1 },
    center: { east: (min.x + max.x) / 2, north: -(min.y + max.y) / 2, height: Math.max(1, roof * .22) } };
  const point = geo?.traffic?.routes?.[0]?.points;
  if (point) subjects.street = { east: point[1], north: -point[3], height: Math.max(0, point[2] - profile.waterLevel) };
  const cues = keys => {
    const peak = keys.reduce((a,b) => a.rain > b.rain ? a : b);
    const clear = keys.reduce((a,b) => a.visibility >= b.visibility ? a : b);
    return { peakRainAt: peak.at, rain: peak.rain, clearestAt: clear.at, visibility: clear.visibility };
  };
  return { bounds, roof, subjects, end: profile.keyframes.at(-1).at,
    weather: { main: cues(profile.keyframes), ...(other && { alternate: cues(other) }) } };
}

export async function cameraSequenceSource(build, webBuilds, fields) {
  if (build.provenance?.cameraSequence !== 1 || !fields.plan || fields.plan.length > 8192) {
    throw new StudioError('Choose a three-shot sequence from a current environment revision.');
  }
  const { profile, geo, origin, bounds, other } = await cameraWorld(build, webBuilds, fields.manifest, true);
  const end = profile.keyframes.at(-1).at;
  const second = other && parseEnvironment(JSON.stringify({ ...profile, keyframes: other }));
  if (second && second.keyframes.at(-1).at !== end) throw mismatch();
  try {
    const sequence = checkedSequence(JSON.parse(fields.plan), bounds, end, Boolean(second));
    return { sequence, profile, geo, origin, second };
  } catch { throw new StudioError('Use three valid shots in one frame format, with cues from this revision.'); }
}

export async function cameraExport(build, webBuilds, fields) {
  if (!fields.plan || fields.plan.length > 8192) throw new StudioError('Choose a camera plan.');
  const { profile, origin, bounds } = await cameraWorld(build, webBuilds, fields.manifest);
  let plan;
  try {
    const value = JSON.parse(fields.plan);
    const end = profile.keyframes.at(-1).at;
    if (value?.shots && build.provenance.cameraSequence === 1) {
      return checkedSequence(value, bounds, end, Boolean(build.provenance.files[alternate]));
    }
    plan = checkedMove(value, bounds, end);
  }
  catch { throw new StudioError('Use a valid plan inside this landscape with a cue on its timeline.'); }
  return cameraGltf(plan, origin, profile.waterLevel);
}

// Callers check the entire manifest with webBuilds.verify before reading inputs.
// A saved game can be rehearsed without the creator's current Library pins.
export async function flightInputs(build, webBuilds, { timeline, map = false, manifest = false } = {}) {
  if (!hasFlightCourse(build)) throw mismatch();
  const { provenance } = build;
  const names = provenance.files[alternate] ? [route, alternate] : [route];
  if (manifest) names.push('environment-build.json');
  if (!timeline) {
    names.push('environment.json');
    if (provenance.files['geography.json']) names.push('geography.json');
    if (map && provenance.files['flight-map.png']) {
      names.push('flight-map.png');
      if (provenance.files['terrain-credits.txt']) names.push('terrain-credits.txt');
    }
  }
  const payload = await worldFiles(build, webBuilds, names);
  try {
    const geography = timeline ? timeline.geography : payload['geography.json'] && JSON.parse(payload['geography.json']);
    const profile = timeline ? timeline.profile : parseEnvironment(payload['environment.json'].toString('utf8'));
    const origin = geography ? geography.placement : { east: 0, north: 0 };
    if (![origin.east, origin.north].every(Number.isFinite)) throw mismatch();
    const course = JSON.parse(payload[route]);
    if (!isDeepStrictEqual(course, flightCourse(flightBounds(geography), course))) throw mismatch();
    let second;
    if (payload[alternate]) {
      const keyframes = JSON.parse(payload[alternate]);
      second = parseEnvironment(JSON.stringify({ ...profile, keyframes }));
      if (second.keyframes.at(-1).at !== profile.keyframes.at(-1).at) throw mismatch();
    }
    const chart = payload['flight-map.png'] && geography?.flightMap?.file === 'flight-map.png' ? {
      png: payload['flight-map.png'].toString('base64'),
      credits: [provenance.credit, provenance.rights, payload['terrain-credits.txt']?.toString('utf8')].filter(Boolean).join(' · ')
    } : null;
    return { payload, course, origin, profile, second, chart };
  } catch { throw mismatch(); }
}

export async function seaInputs(build, webBuilds, timeline) {
  const names = ['environment-build.json', ...(build.provenance.files[alternate] ? [alternate] : [])];
  if (!timeline) names.push('environment.json');
  const mapped = hasRescue(build) && build.provenance.files['geography.json'];
  if (mapped && !timeline) {
    names.push('geography.json', 'regional-water.bin');
    if (build.provenance.files['coastal-waves.bin']) names.push('coastal-waves.bin');
    if (build.provenance.files[obstructionFile]) names.push(obstructionFile);
  }
  try {
    const payload = await worldFiles(build, webBuilds, names);
    delete payload['environment-build.json'];
    const profile = timeline?.profile ?? parseEnvironment(payload['environment.json'].toString('utf8'));
    const rules = hasRescue(build) ? checkedRescue(build.provenance.rescue) : null;
    const waters = mapped && !timeline && coastalWaters(JSON.parse(payload['geography.json']),
      payload['regional-water.bin'], payload['coastal-waves.bin'], payload[obstructionFile]);
    if (waters) checkMoorings(waters, rules);
    let second;
    if (payload[alternate]) {
      second = parseEnvironment(JSON.stringify({ ...profile, keyframes: JSON.parse(payload[alternate]) }));
      if (second.keyframes.at(-1).at !== profile.keyframes.at(-1).at) throw mismatch();
    }
    return { payload, rules, profile, second, ...(waters && { waters }) };
  } catch { throw new StudioError('The saved launch or its weather differs from the browser revision.', 409); }
}

export const withFlightSource = (options, use) => withGameSource(options, use, false);
export const withSeaSource = (options, use) => withGameSource(options, use, true);

// Unity and Unreal use the same verified chart and the same east/south
// coordinate pairs, even though their scene axes and units differ.
export async function withEngineSource(options, use) {
  const { build, webBuilds, selection } = options;
  if (!build) return withPinnedEnvironment(options, use);
  if (!hasRescue(build)) return withFlightSource(options, use);
  await checkRescueRuntime(build, webBuilds);
  return withSeaSource(options, async source => {
    const { directory, files } = source;
    const geography = selection.timeline.geography;
    const rules = checkedRescue(build.provenance.rescue);
    if (Boolean(geography) !== Boolean(build.provenance.files['geography.json'])) throw mismatch();
    if (geography) {
      const read = name => readFile(join(directory, name));
      let mask;
      if (geography.city) {
        mask = (await worldFiles(build, webBuilds, [obstructionFile]))[obstructionFile];
        await writeFile(join(directory, obstructionFile), mask, { flag: 'wx', mode: 0o600 });
        files[obstructionFile] = sha(mask);
      }
      const waters = coastalWaters(geography, await read('regional-water.bin'),
        geography.coastalWaves && await read('coastal-waves.bin'), mask);
      checkMoorings(waters, rules);
    }
    const rescue = { ...rules, moored: Boolean(geography), buildings: Boolean(geography?.city),
      alternate: files[alternate] ? JSON.parse(await readFile(join(directory, alternate), 'utf8')) : [] };
    return use({ ...source, rescue });
  });
}

async function withGameSource({ build, webBuilds, selection, libraryFiles, scratchRoot }, use, sea) {
  if (!build) throw mismatch();
  const { provenance } = build;
  if (!(sea ? hasSeaLaunch(build) : hasFlightCourse(build)) || selection.timeline.id !== provenance.environmentVersion ||
      selection.kit.id !== provenance.kitVersion || selection.profile.sha256 !== provenance.profileSha256 ||
      selection.kit.sha256 !== provenance.kitSha256) throw mismatch();
  await webBuilds.verify(build);
  const { payload, course } = sea ? await seaInputs(build, webBuilds, selection.timeline)
    : await flightInputs(build, webBuilds, { timeline: selection.timeline });
  return withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async ({ scratch, directory, files }) => {
    for (const [name, hash] of Object.entries(files)) if (provenance.files[name] !== hash) throw mismatch();
    for (const [name, bytes] of Object.entries(payload)) {
      await writeFile(join(directory, name), bytes, { flag: 'wx', mode: 0o600 });
      files[name] = sha(bytes);
    }
    const source = { scratch, directory, files, browserFingerprint: webBuildFingerprint(build) };
    if (sea) return await use(source);
    const { title, pace, seconds, radius, speed, bounds, gates } = course;
    // Unity's JsonUtility needs named fields for the coordinate pairs.
    const flight = { title, pace, seconds, radius, speed, ...bounds, gates: gates.map(([east, north]) => ({ east, north })),
      alternate: payload[alternate] ? JSON.parse(payload[alternate]) : [] };
    return await use({ ...source, flight });
  });
}
