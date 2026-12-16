import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { regularFile } from './studio-files.mjs';

const run = promisify(execFile);
const prepare = fileURLToPath(new URL('./blender/private-scene.py', import.meta.url));

export function blenderSceneWriter(executable, script) {
  if (executable !== 'blender' && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_BLENDER to blender on PATH or the absolute path to the native executable.');
  }
  return async (cwd, output, args) => {
    const { stdout } = await run(executable, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
      '--python', prepare, '--python', script, '--', ...args], { cwd, windowsHide: true, timeout: 120_000, maxBuffer: 512 * 1024 });
    if (!/^GameBrain prepared scene for save$/mu.test(stdout)) throw new Error('The scene did not run the Studio save check.');
    const version = /^GameBrain Blender version: (\d+\.\d+(?:\.\d+)?)(?:[^\r\n]*)$/mu.exec(stdout)?.[1];
    const { handle, info } = await regularFile(output);
    try {
      const header = Buffer.alloc(7);
      await handle.read(header, 0, header.length, 0);
      if (!version || info.size < 12 || !header.equals(Buffer.from('BLENDER'))) throw new Error('Invalid Blender scene output');
    } finally { await handle.close(); }
    return version;
  };
}
