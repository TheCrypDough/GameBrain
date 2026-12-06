import { execFile } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inspectProject } from './inspect-project.mjs';

const runFile = promisify(execFile);
const options = { timeout: 60_000, maxBuffer: 1024 * 1024, windowsHide: true };

export const godotHeadlessArguments = xrOff => ['--headless', ...(xrOff ? ['--xr-mode', 'off'] : [])];

export async function runGodotSmoke({ directory, entry, headlessXrOff, executable = process.env.GAMEBRAIN_GODOT ?? 'godot', env }) {
  const { root, profiles } = await inspectProject(directory);
  if (!profiles.some(profile => profile.engine === 'godot')) throw new Error('Select a Godot project directory.');
  if (!entry || isAbsolute(entry)) throw new Error('Provide a project-relative GDScript smoke test.');
  const script = await realpath(resolve(root, entry));
  const scriptRelative = relative(root, script);
  if (!scriptRelative.endsWith('.gd') || scriptRelative.startsWith(`..${sep}`) || isAbsolute(scriptRelative)) {
    throw new Error('The smoke test must be a GDScript inside the selected project.');
  }

  const version = (await runFile(executable, ['--version'], { ...options, env })).stdout.trim();
  const resource = `res://${scriptRelative.split(sep).join('/')}`;
  const { stdout, stderr } = await runFile(executable, [...godotHeadlessArguments(headlessXrOff), '--path', root, '--script', resource], { ...options, env });
  if (/^(?:SCRIPT ERROR|ERROR):/mu.test(stderr)) throw new Error(stderr.trim());
  if (/^(?:SCRIPT ERROR|ERROR):/mu.test(stdout)) throw new Error(stdout.trim());
  return { engine: 'godot', version, task: 'headless-smoke', resource, output: stdout.trim() };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [directory, entry] = process.argv.slice(2);
  try {
    if (!directory || !entry) throw new Error('Usage: npm run test:godot -- <project> <script.gd>');
    console.log(JSON.stringify(await runGodotSmoke({ directory, entry }), null, 2));
  } catch (error) {
    console.error(String(error.stderr?.trim() || error.message));
    process.exitCode = 1;
  }
}
