import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readMultipartForm } from './multipart-form.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { regularFile } from './studio-files.mjs';

const convert = promisify(execFile);
const script = fileURLToPath(new URL('./blender/import-earth-camera.py', import.meta.url));
const byteLimit = 12 * 1024 * 1024;
const frameLimit = 24_000;
const bearing = Math.PI / 180;
const earthRadius = 6_371_010;
const sensorHeight = 24;
const maxVerticalFov = 2 * Math.atan(sensorHeight / 2) / bearing;
const keys = new Set(['tracking', 'title', 'credit', 'rights']);
const invalid = () => new StudioError('Choose Earth Studio 3D Tracking Data JSON with a camera and Global coordinates.');
const tooLarge = () => new StudioError('Earth Studio tracking JSON can be up to 12 MiB.', 413);

function within(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max;
}

function xyz(value, limit) {
  const coordinates = [value?.x, value?.y, value?.z];
  if (!coordinates.every(axis => within(axis, -limit, limit))) throw invalid();
  return coordinates;
}

function geography(frame) {
  const { latitude, longitude, altitude } = frame.coordinate ?? {};
  if (!within(latitude, -90, 90) || !within(longitude, -180, 180) || !within(altitude, -100_000, 70_000_000)) throw invalid();
  const lat = latitude * bearing;
  const lon = longitude * bearing;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);
  const east = [-sinLon, cosLon, 0];
  const north = [-sinLat * cosLon, -sinLat * sinLon, cosLat];
  const up = [cosLat * cosLon, cosLat * sinLon, sinLat];
  // Public Earth Studio exports use a spherical radius for these paired coordinates.
  return { ground: up.map(axis => axis * earthRadius), east, north, up, altitude };
}

export function earthTracking(bytes) {
  if (bytes.length > byteLimit) throw tooLarge();
  let data;
  try { data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw invalid(); }
  const { width, height, frameRate, numFrames, cameraFrames, trackPoints = [] } = data ?? {};
  if (![width, height, frameRate, numFrames].every(Number.isInteger) || !within(width, 4, 16_384) || !within(height, 4, 16_384) ||
      !within(frameRate, 1, 120) || !within(numFrames, 1, frameLimit) || !Array.isArray(cameraFrames) ||
      (cameraFrames.length !== numFrames && cameraFrames.length !== numFrames + 1) || !Array.isArray(trackPoints) || trackPoints.length > 1000) {
    throw invalid();
  }
  const frames = cameraFrames.map(frame => {
    const position = xyz(frame?.position, 80_000_000);
    const rotation = xyz(frame?.rotation, 3600);
    const { ground, up, altitude } = geography(frame);
    const difference = position.map((value, axis) => value - ground[axis] - up[axis] * altitude);
    if (Math.hypot(...difference) > 5) throw invalid();
    if (!within(frame.fovVertical, 0.1, maxVerticalFov)) {
      throw new StudioError('The Earth Studio vertical field of view is outside the Blender camera lens range.');
    }
    return { position, rotation, fov: frame.fovVertical };
  });
  const { ground: origin, east, north, up } = geography(cameraFrames[0]);
  const markers = trackPoints.map(point => {
    const position = xyz(point?.position, 80_000_000);
    if (typeof point?.name !== 'string' || !point.name.trim() ||
        point.name.length > 120 || /[\u0000-\u001f\u007f]/u.test(point.name)) throw invalid();
    return { name: point.name, position };
  });
  return { width, height, frameRate, numFrames, frames, markers, origin, axes: [east, north, up], sensorHeight };
}

export function createEarthIntake({ scratchRoot, executable }) {
  if (executable !== 'blender' && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_BLENDER to blender on PATH or the absolute path to the native executable.');
  }
  let importing = false;
  return async (request, retain) => {
    if (importing) throw new StudioError('Another Earth Studio camera is importing. Try again after it finishes.', 409);
    importing = true;
    let scratch;
    try {
      const form = await readMultipartForm(request, { fileLimit: byteLimit, wrongForm: invalid().message,
        tooLarge: tooLarge().message, unreadable: invalid().message });
      for (const [key] of form) {
        if (!keys.has(key) || form.getAll(key).length !== 1) throw invalid();
      }
      const file = form.get('tracking');
      if (!(file instanceof File) || !/\.json$/iu.test(file.name) || file.name.startsWith('.') || file.name.length > 180 ||
          /[\\/:<>"|?*\u0000-\u001f\u007f]/u.test(file.name)) throw invalid();
      if (file.size > byteLimit) throw tooLarge();
      const input = { title: required(form.get('title'), 'Scene title', 100), credit: form.get('credit'), rights: form.get('rights') };
      if (Object.values(input).some(value => value instanceof File)) throw invalid();
      if (input.credit?.trim()) input.credit = required(input.credit, 'Credit', 200);
      if (input.rights?.trim()) input.rights = required(input.rights, 'Usage rights', 400);
      const bytes = Buffer.from(await file.arrayBuffer());
      const tracking = earthTracking(bytes);
      await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
      scratch = await mkdtemp(join(scratchRoot, 'camera-'));
      const source = join(scratch, 'tracking.json');
      const normalized = join(scratch, 'camera.json');
      const scene = join(scratch, 'earth-camera.blend');
      await writeFile(source, bytes, { mode: 0o600 });
      await writeFile(normalized, JSON.stringify(tracking), { mode: 0o600 });
      let version;
      try {
        const { stdout } = await convert(executable, ['--background', '--factory-startup', '--disable-autoexec',
          '--python-exit-code', '1', '--python', script, '--', normalized, scene],
        { cwd: scratch, windowsHide: true, timeout: 120_000, maxBuffer: 512 * 1024 });
        version = /^GameBrain Blender version: (\d+\.\d+(?:\.\d+)?)(?:[^\r\n]*)$/mu.exec(stdout)?.[1];
        const { handle, info } = await regularFile(scene);
        try {
          const header = Buffer.alloc(7);
          await handle.read(header, 0, header.length, 0);
          if (!version || info.size < 12 || !header.equals(Buffer.from('BLENDER'))) throw new Error();
        } finally { await handle.close(); }
      } catch (error) {
        if (error.code === 'ENOENT') throw new StudioError('Configure native Blender on the Studio host to import Earth Studio cameras.', 409);
        throw new StudioError('Blender could not create the Earth Studio camera scene.', 422);
      }
      return await retain(input, { path: scene, filename: 'earth-camera.blend' }, { path: source, filename: file.name },
        { version, frames: tracking.numFrames, rate: tracking.frameRate, points: tracking.markers.length });
    } finally {
      try { if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }); }
      finally { importing = false; if (!request.complete) request.resume(); }
    }
  };
}
