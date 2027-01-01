import {badCamera,byteLimit,readTracking} from './earth-tracking.mjs';
export {earthRadius} from './earth-tracking.mjs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blenderSceneWriter } from './blender-scene.mjs';
import { readMultipartForm } from './multipart-form.mjs';
import { required, StudioError } from './studio-fields.mjs';

const script = fileURLToPath(new URL('./blender/import-earth-camera.py', import.meta.url));
const keys = new Set(['tracking', 'title', 'credit', 'rights']);
const invalid = () => new StudioError(badCamera);
const tooLarge = () => new StudioError('Earth Studio tracking JSON can be up to 12 MiB.', 413);

export function earthTracking(bytes) {
  if (bytes.byteLength > byteLimit) throw tooLarge();
  try { return readTracking(bytes); }
  catch (error) { throw new StudioError(error.message); }
}

export function createEarthIntake({ scratchRoot, executable }) {
  const writeScene = blenderSceneWriter(executable, script);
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
        version = await writeScene(scratch, scene, [normalized, scene]);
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
