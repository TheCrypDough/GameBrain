import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseEnvironment } from './environment-sampler.mjs';
import { withPinnedEnvironment } from './environment-source.mjs';
import { flightBounds, flightCourse } from './environment/three/flight-course.mjs';
import { checkedMove } from './environment/three/camera-move.mjs';
import { cameraGltf } from './environment/three/camera-gltf.mjs';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const route = 'flight-course.json';
const alternate = 'alternate-weather.json';
const maxBytes = name => name === 'flight-map.png' ? 2 * 1024 * 1024 : name === 'geography.json' ? 1024 * 1024 : 32 * 1024;
const sha = data => createHash('sha256').update(data).digest('hex');
const mismatch = () => new StudioError('The saved flight course or its environment differs from the browser revision.', 409);

export function hasFlightCourse({ provenance }) {
  return provenance?.engine === 'three' && provenance.source === 'environment' && Boolean(provenance.files?.[route]);
}

// Read only the requested small JSON members. The HTML can contain hundreds of MiB of models.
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
    if (!payload[name] || payload[name].length > maxBytes(name) || sha(payload[name]) !== provenance.files[name]) throw mismatch();
  }
  return payload;
}

export async function cameraExport(build, webBuilds, fields) {
  const source = build.provenance;
  if (source?.engine !== 'three' || source.source !== 'environment' || fields.manifest !== webBuildFingerprint(build)) {
    throw new StudioError('Reopen the private environment to export its camera.', 409);
  }
  if (!fields.plan || fields.plan.length > 2048) throw new StudioError('Choose a camera plan.');
  await webBuilds.verify(build);
  const names = ['environment.json'];
  if (source.files['geography.json']) names.push('geography.json');
  const files = await worldFiles(build, webBuilds, names);
  const profile = parseEnvironment(files['environment.json'].toString('utf8'));
  const geo = files['geography.json'] && JSON.parse(files['geography.json']);
  const origin = geo?.placement ?? { east: 0, north: 0, up: 0 };
  const area = geo ? flightBounds(geo) : { west: -32, south: -21, east: 32, north: 21 };
  if (!area || ![origin.east, origin.north, origin.up].every(Number.isFinite)) throw mismatch();
  const bounds = { min: { x: area.west, y: -area.north }, max: { x: area.east, y: -area.south } };
  let plan;
  try { plan = checkedMove(JSON.parse(fields.plan), bounds, profile.keyframes.at(-1).at); }
  catch { throw new StudioError('Use a valid plan inside this landscape with a cue on its timeline.'); }
  return cameraGltf(plan, origin, profile.waterLevel);
}

// Callers check the entire manifest with webBuilds.verify before reading inputs.
// A saved game can be rehearsed without the creator's current Library pins.
export async function flightInputs(build, webBuilds, { timeline, map = false } = {}) {
  if (!hasFlightCourse(build)) throw mismatch();
  const { provenance } = build;
  const names = provenance.files[alternate] ? [route, alternate] : [route];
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

export async function withFlightSource({ build, webBuilds, selection, libraryFiles, scratchRoot }, use) {
  if (!build) throw mismatch();
  const { provenance } = build;
  if (!hasFlightCourse(build) || selection.timeline.id !== provenance.environmentVersion ||
      selection.kit.id !== provenance.kitVersion || selection.profile.sha256 !== provenance.profileSha256 ||
      selection.kit.sha256 !== provenance.kitSha256) throw mismatch();
  await webBuilds.verify(build);
  const { payload, course } = await flightInputs(build, webBuilds, { timeline: selection.timeline });
  return withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async ({ scratch, directory, files }) => {
    for (const [name, hash] of Object.entries(files)) if (provenance.files[name] !== hash) throw mismatch();
    for (const [name, bytes] of Object.entries(payload)) {
      await writeFile(join(directory, name), bytes, { flag: 'wx', mode: 0o600 });
      files[name] = sha(bytes);
    }
    const { title, pace, seconds, radius, speed, bounds, gates } = course;
    // Unity's JsonUtility needs named fields for the coordinate pairs.
    const flight = { title, pace, seconds, radius, speed, ...bounds, gates: gates.map(([east, north]) => ({ east, north })),
      alternate: payload[alternate] ? JSON.parse(payload[alternate]) : [] };
    return await use({ scratch, directory, files, flight, browserFingerprint: webBuildFingerprint(build) });
  });
}
