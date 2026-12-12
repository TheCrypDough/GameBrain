import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseEnvironment } from './environment-sampler.mjs';
import { withPinnedEnvironment } from './environment-source.mjs';
import { flightBounds, flightCourse } from './environment/three/flight-course.mjs';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const route = 'flight-course.json';
const alternate = 'alternate-weather.json';
const maxBytes = 32 * 1024;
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
      let slice = field.carry + part;
      if (!field.started) {
        const index = slice.indexOf(field.tag);
        if (index < 0) {
          field.carry = slice.slice(1 - field.tag.length);
          continue;
        }
        field.started = true;
        slice = slice.slice(index + field.tag.length);
      }
      const end = slice.indexOf('<');
      if ((end < 0 ? slice.length : end) > maxBytes * 2) throw mismatch();
      if (end < 0) field.carry = slice;
      else result[field.name] = Buffer.from(slice.slice(0, end), 'base64');
    }
  }
  return result;
}

async function flightMembers(build, webBuilds, timeline) {
  const { provenance } = build;
  const names = provenance.files[alternate] ? [route, alternate] : [route];
  const payload = {};
  if (provenance.offlineHtml) {
    const [file] = build.files;
    if (build.files.length !== 1 || file.path !== 'index.html') throw mismatch();
    Object.assign(payload, await embeddedMembers(webBuilds.archiveChunks(build, file), names));
  } else {
    for (const name of names) {
      const file = build.files.find(item => item.path === name);
      if (!file || file.bytes > maxBytes) throw mismatch();
      const buffers = [];
      for await (const chunk of webBuilds.archiveChunks(build, file)) buffers.push(chunk);
      payload[name] = Buffer.concat(buffers);
    }
  }
  try {
    for (const name of names) {
      if (!payload[name] || payload[name].length > maxBytes || sha(payload[name]) !== provenance.files[name]) throw mismatch();
    }
    const course = JSON.parse(payload[route]);
    if (!isDeepStrictEqual(course, flightCourse(flightBounds(timeline.geography), course))) throw mismatch();
    if (payload[alternate]) {
      const keyframes = JSON.parse(payload[alternate]);
      const take = parseEnvironment(JSON.stringify({ ...timeline.profile, keyframes }));
      if (take.keyframes.at(-1).at !== timeline.profile.keyframes.at(-1).at) throw mismatch();
    }
  } catch { throw mismatch(); }
  return payload;
}

export async function withFlightSource({ build, webBuilds, selection, libraryFiles, scratchRoot }, use) {
  if (!build) throw mismatch();
  const { provenance } = build;
  if (!hasFlightCourse(build) || selection.timeline.id !== provenance.environmentVersion ||
      selection.kit.id !== provenance.kitVersion || selection.profile.sha256 !== provenance.profileSha256 ||
      selection.kit.sha256 !== provenance.kitSha256) throw mismatch();
  await webBuilds.verify(build);
  const payload = await flightMembers(build, webBuilds, selection.timeline);
  return withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async ({ scratch, directory, files }) => {
    for (const [name, hash] of Object.entries(files)) if (provenance.files[name] !== hash) throw mismatch();
    for (const [name, bytes] of Object.entries(payload)) {
      await writeFile(join(directory, name), bytes, { flag: 'wx', mode: 0o600 });
      files[name] = sha(bytes);
    }
    const { title, pace, seconds, radius, speed, bounds, gates } = JSON.parse(payload[route]);
    // Unity's JsonUtility needs named fields for the coordinate pairs.
    const flight = { title, pace, seconds, radius, speed, ...bounds, gates: gates.map(([east, north]) => ({ east, north })),
      alternate: payload[alternate] ? JSON.parse(payload[alternate]) : [] };
    return await use({ scratch, directory, files, flight, browserFingerprint: webBuildFingerprint(build) });
  });
}
