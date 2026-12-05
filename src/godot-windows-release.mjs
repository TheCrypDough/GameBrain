import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGodotDesktopRelease, runGodotReleaseCli } from './godot-release.mjs';

export const buildGodotWindowsRelease = input => buildGodotDesktopRelease('windows', input);

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await runGodotReleaseCli('windows', process.argv.slice(2));
}
