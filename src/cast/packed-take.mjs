import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { StudioError } from '../studio-fields.mjs';
import { regularFile } from '../studio-files.mjs';

let busy = false;

// The only inputs to Blender are the Studio-generated geometry and stems
// in a fresh private directory. Never open a supplied project or a ZIP.
export async function packedTake(write, files, side, check) {
  if (!write) throw new StudioError('Configure native Blender on the Studio host to build this scene.', 409);
  if (!['off', 'A', 'B'].includes(side) || (side !== 'off') !== Boolean(files['music.wav'])) {
    throw new StudioError('Choose a take from the current camera rehearsal.', 409);
  }
  if (busy) throw new StudioError('Another Blender rehearsal is being packed. Try again shortly.', 429);
  busy = true;
  let directory;
  try {
    directory = await mkdtemp(join(tmpdir(), 'gb-rehearsal-'));
    const sources = ['harbor.glb', 'sea.wav', 'bells.wav', 'wind.wav'];
    if (side !== 'off') sources.push('music.wav');
    for (const name of sources) {
      await writeFile(join(directory, name), files[name], { flag: 'wx', mode: 0o600 });
    }
    check();
    const path = join(directory, 'shot.blend');
    const version = await write(directory, path, [path, side]);
    const { handle, info } = await regularFile(path);
    let bytes;
    try {
      if (info.size < 12 || info.size > 32 * 1024 * 1024) throw new Error('Unexpected scene size.');
      bytes = await handle.readFile();
    } finally { await handle.close(); }
    if (bytes.length !== info.size || !bytes.subarray(0, 7).equals(Buffer.from('BLENDER')) ||
        sources.slice(1).some(name => !bytes.includes(files[name]))) throw new Error('Unpacked scene.');
    // Uncompressed native files can retain a previous folder or render path.
    for (const root of [directory, homedir()]) {
      if (root.length < 4) continue;
      for (const text of new Set([root, root.replaceAll('\\', '/')])) {
        if (bytes.includes(text) || bytes.includes(Buffer.from(text, 'utf16le'))) throw new Error('Private path in scene.');
      }
    }
    check();
    return { bytes, version };
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw new StudioError('Could not verify the packed scene. Check Blender and try again, or download the camera kit.', 409);
  } finally {
    busy = false;
    if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}
