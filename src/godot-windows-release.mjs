import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runGodotSmoke } from './godot-smoke.mjs';

const runFile = promisify(execFile);
const maxLogBytes = 4 * 1024 * 1024;
const godotError = /^(?:SCRIPT ERROR|ERROR):/mu;
const launcher = 'game.exe';
const frames = 30;
const architectures = new Map([[0x014c, 'x86'], [0x8664, 'x64'], [0xaa64, 'arm64']]);

async function windowsArchitecture(executable) {
  if (!(await lstat(executable)).isFile()) throw new Error('Godot did not export a regular Windows executable.');
  const binary = await open(executable, 'r');
  try {
    const header = Buffer.alloc(64);
    const dos = await binary.read(header, 0, header.length, 0);
    if (dos.bytesRead !== header.length || header.toString('latin1', 0, 2) !== 'MZ') {
      throw new Error('Godot did not export a Windows PE executable.');
    }
    const pointer = header.readUInt32LE(0x3c);
    const pe = await binary.read(header, 0, 6, pointer);
    if (pointer < 64 || pe.bytesRead !== 6 || header.toString('latin1', 0, 4) !== 'PE\0\0') {
      throw new Error('The Windows executable has an invalid PE header.');
    }
    const architecture = architectures.get(header.readUInt16LE(4));
    if (!architecture) throw new Error('The Windows executable has an unsupported architecture.');
    return architecture;
  } finally {
    await binary.close();
  }
}

async function exportedFiles(output) {
  const entries = await readdir(output, { recursive: true, withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw new Error('The export contains an entry that is not a regular file.');
    const file = join(entry.parentPath, entry.name);
    const hash = createHash('sha256');
    let bytes = 0;
    for await (const chunk of createReadStream(file)) {
      hash.update(chunk);
      bytes += chunk.length;
    }
    files.push({ path: relative(output, file).split(sep).join('/'), bytes, sha256: hash.digest('hex') });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

async function checkPackagedBoot(binary, output, marker) {
  const scratch = await mkdtemp(join(tmpdir(), 'gamebrain-godot-boot-'));
  try {
    const log = join(scratch, 'boot.log');
    const started = await runFile(binary, ['--headless', '--quit-after', String(frames), '--log-file', log], {
      cwd: output, windowsHide: true, timeout: 30_000, maxBuffer: maxLogBytes
    });
    const info = await lstat(log);
    if (!info.isFile() || info.size > maxLogBytes) throw new Error('Godot did not produce a usable packaged startup log.');
    const text = await readFile(log, 'utf8');
    if ([started.stderr, started.stdout, text].some(value => godotError.test(value)) || !text.split(/\r?\n/u).includes(marker)) {
      throw new Error('The packaged build reported a startup error or did not log the expected scene marker.');
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function buildGodotWindowsRelease({ directory, entry, outputDirectory, readyMarker,
  preset = 'Windows Desktop', executable = process.env.GAMEBRAIN_GODOT ?? 'godot' }) {
  if (process.platform !== 'win32') throw new Error('Run this export and packaged boot check on Windows.');
  if (!directory || !entry || !outputDirectory || !readyMarker?.trim() || /[\r\n]/u.test(readyMarker) || !preset.trim()) {
    throw new Error('Provide a Godot project, smoke script, new output directory and single-line startup marker.');
  }
  const project = await realpath(directory);
  const target = resolve(outputDirectory);
  const output = join(await realpath(dirname(target)), basename(target));
  const fromProject = relative(project, output);
  if (fromProject === '' || (!isAbsolute(fromProject) && fromProject !== '..' && !fromProject.startsWith(`..${sep}`))) {
    throw new Error('Choose a new output directory outside the Godot project.');
  }
  await mkdir(output);

  const smoke = await runGodotSmoke({ directory: project, entry, executable });
  const binary = join(output, launcher);
  const exported = await runFile(executable, ['--headless', '--path', project, '--export-release', preset, binary], {
    windowsHide: true, timeout: 5 * 60_000, maxBuffer: maxLogBytes
  });
  if (godotError.test(exported.stderr) || godotError.test(exported.stdout)) {
    throw new Error(exported.stderr.trim() || 'Godot reported an export error.');
  }
  const architecture = await windowsArchitecture(binary);
  await checkPackagedBoot(binary, output, readyMarker);
  const manifest = {
    engine: smoke.engine, version: smoke.version, platform: 'windows', architecture, preset,
    smoke: { resource: smoke.resource, passed: true },
    boot: { headless: true, frameLimit: frames, marker: readyMarker, passed: true },
    executable: launcher, artifacts: await exportedFiles(output)
  };
  await writeFile(join(output, 'gamebrain-release.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  return manifest;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [directory, entry, outputDirectory, readyMarker, preset] = process.argv.slice(2);
  try {
    if (!directory || !entry || !outputDirectory || !readyMarker) {
      throw new Error('Usage: npm run build:godot-windows -- <project> <smoke.gd> <new-output-directory> <startup-marker> [preset]');
    }
    console.log(JSON.stringify(await buildGodotWindowsRelease({ directory, entry, outputDirectory, readyMarker, preset }), null, 2));
  } catch (error) {
    console.error(String(error.stderr?.trim() || error.message));
    process.exitCode = 1;
  }
}
