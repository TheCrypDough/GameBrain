import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, opendir, realpath, rm, stat, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { saveSnapshot } from './private-media.mjs';
import { inside, readChunks, regularFile } from './studio-files.mjs';

export const browserBuildSpecialist = { id: 'gamebrain-vite', name: 'Vite Browser Build Specialist', actions: ['build'] };
const execute = promisify(execFile);
const maxProjectBytes = 512 * 1024 * 1024;
const maxProjectEntries = 8192;
const excluded = new Set(['.git', 'node_modules']);

async function stageProject(workspace, staged, studioState) {
  if (workspace === studioState) throw new Error('Keep the Studio data directory separate from the root of this build workspace.');
  const files = [];
  let entries = 0;
  let bytes = 0;
  async function copy(relative) {
    const source = join(workspace, ...relative);
    const target = join(staged, ...relative);
    if (relative.length > 24 || await realpath(source) !== source) throw new Error('Use regular workspace folders up to 24 levels deep.');
    await mkdir(target, { mode: 0o700 });
    for await (const entry of await opendir(source)) {
      const path = join(source, entry.name);
      if (path === studioState || excluded.has(entry.name) || (!relative.length && ['dist', '.gamebrain'].includes(entry.name))) continue;
      if (++entries > maxProjectEntries) throw new Error('Keep the browser build workspace within 8192 source entries.');
      const parts = [...relative, entry.name];
      if (entry.isDirectory()) {
        await copy(parts);
        continue;
      }
      if (!entry.isFile()) throw new Error(`Use a regular project source file at ${parts.join('/')}.`);
      const { handle, info } = await regularFile(path);
      try {
        if (bytes + info.size > maxProjectBytes) throw new Error('Keep the browser build source within 512 MiB.');
        const saved = await saveSnapshot(handle, info, join(target, entry.name));
        files.push({ path: parts.join('/'), bytes: saved.size, sha256: saved.sha256 });
        bytes += saved.size;
      } finally {
        await handle.close();
      }
    }
  }
  await copy([]);
  files.sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
  return files;
}

async function readProjectJson(path) {
  const { handle, info } = await regularFile(path);
  try {
    if (info.size > 16 * 1024 * 1024) throw new Error('The package manifest is too large.');
    const chunks = [];
    for await (const chunk of readChunks(handle, 0, info.size - 1)) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/u, ''));
  } finally {
    await handle.close();
  }
}

async function stageToolchain(workspace, staged) {
  const packages = join(workspace, 'node_modules');
  let cli;
  let version;
  try {
    if (await realpath(packages) !== packages) throw new Error('Use installed workspace dependencies.');
    const [lock, installed] = await Promise.all([
      readProjectJson(join(staged, 'package-lock.json')), readProjectJson(join(packages, 'vite', 'package.json'))
    ]);
    version = installed.version;
    if (installed.name !== 'vite' || typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/u.test(version) ||
      lock.packages?.['node_modules/vite']?.version !== version) throw new Error('Mismatch between the installed tool and the npm lockfile.');
    cli = await realpath(join(packages, 'vite', 'bin', 'vite.js'));
    if (!inside(packages, cli) || !(await stat(cli)).isFile()) throw new Error('Vite CLI unavailable.');
  } catch {
    throw new Error('Install the workspace dependencies from its npm lockfile before building with Vite.');
  }

  const stagedPackages = join(staged, 'node_modules');
  await mkdir(stagedPackages, { mode: 0o700 });
  let entries = 0;
  for await (const entry of await opendir(packages)) {
    if (++entries > maxProjectEntries) throw new Error('The installed dependency directory is too large.');
    if (entry.name.startsWith('.') && entry.name !== '.bin') continue;
    const actual = await realpath(join(packages, entry.name));
    if (!inside(packages, actual) || !(await stat(actual)).isDirectory()) {
      throw new Error(`Use dependencies installed in the workspace. Check ${entry.name}.`);
    }
    await symlink(actual, join(stagedPackages, entry.name), process.platform === 'win32' ? 'junction' : 'dir');
  }
  return { cli, version };
}

export function createBrowserBuildRunner({ jobs, scratchRoot, studioState, webBuilds }) {
  async function perform(job) {
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(await realpath(scratchRoot), 'vite-'));
    try {
      const source = join(scratch, 'project');
      const output = join(scratch, 'export');
      const files = await stageProject(job.workspace, source, await realpath(studioState));
      const from = job.input.browserSource?.file;
      if (from && !files.some(file => file.path === from.path && file.sha256 === from.sha256 && file.bytes === from.bytes)) {
        throw new Error('The changed file no longer matches the completed source edit. Draft a build for the current project version.');
      }
      const { cli, version } = await stageToolchain(job.workspace, source);
      try {
        await execute(process.execPath, [cli, 'build', '--base', './', '--outDir', output], { cwd: source,
          env: { ...process.env, NODE_OPTIONS: '' }, timeout: 240_000, maxBuffer: 1024 * 1024, windowsHide: true });
      } catch (error) {
        const detail = String(error.stderr?.trim() || error.message).slice(0, 2500);
        throw new Error(`Vite did not produce a browser build.\n${detail}`);
      }
      const provenance = { tool: 'vite', version, node: process.versions.node, sourceFiles: files.length,
        sourceSha256: createHash('sha256').update(JSON.stringify(files)).digest('hex'),
        ...(job.input.browserSource && { from: job.input.browserSource }) };
      const browserBuild = await webBuilds.snapshot(output, async build => ({ ...build, provenance }));
      return { status: 'completed', data: { browserBuild }, answer: `Vite ${version} produced a saved browser build with ${browserBuild.files.length} checked files.\n` +
        `Source SHA-256 ${provenance.sourceSha256}. Select this build when adding a private revision.` };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
  return createLocalWorker({ jobs, perform });
}
