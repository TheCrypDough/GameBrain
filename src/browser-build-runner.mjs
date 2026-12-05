import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, opendir, realpath, rm, stat, symlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { browserAssetPath, browserAssetDirectory } from './browser-assets.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { saveSnapshot } from './private-media.mjs';
import { applySourceChange } from './source-changes.mjs';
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

async function stageLibraryAssets(input, staged, files, libraryFiles, loadAsset) {
  if (!input) return [];
  if (!libraryFiles || !loadAsset) throw new Error('Library asset staging is unavailable on this host.');
  let bytes = files.reduce((total, file) => total + file.bytes, 0);
  const workspaceFiles = new Set(files.map(file => file.path.toLowerCase()));
  for (const approved of input.assets) {
    const version = loadAsset(input.projectId, approved.version_id);
    if (version.sha256 !== approved.sha256 || version.size !== approved.size) throw new Error('An approved browser asset changed.');
    const path = browserAssetPath(approved.path.slice(browserAssetDirectory.length + 1), version.filename);
    if (path !== approved.path) throw new Error('The approved browser asset path changed.');
    bytes += approved.size;
    if (bytes > maxProjectBytes || files.length >= maxProjectEntries) throw new Error('Keep the build source with Library assets within 512 MiB and 8192 files.');
    if (workspaceFiles.has(`public/${path}`.toLowerCase())) {
      throw new Error(`The workspace already contains public/${path}. Choose an unused browser asset path.`);
    }
    const target = join(staged, 'public', ...path.split('/'));
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    try { await libraryFiles.stageBrowserAsset(version, target); }
    catch (error) {
      if (error.code === 'EEXIST') throw new Error(`The workspace already contains public/${path}. Choose an unused browser asset path.`);
      throw error;
    }
    files.push({ path: `public/${path}`, bytes: version.size, sha256: version.sha256 });
  }
  files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return input.assets;
}

export function createBrowserBuildRunner({ jobs, scratchRoot, studioState, webBuilds, libraryFiles, loadAsset }) {
  async function perform(job) {
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(await realpath(scratchRoot), 'vite-'));
    try {
      const source = join(scratch, 'project');
      const output = join(scratch, 'export');
      const files = await stageProject(job.workspace, source, await realpath(studioState));
      const candidate = job.input.browserCandidate;
      let stagedChange;
      if (candidate) {
        const { change, missionId, taskId } = candidate;
        const file = files.find(entry => entry.path === change.file.path);
        if (!file || file.sha256 !== change.file.sha256 || file.bytes !== change.file.bytes) {
          throw new Error('The source file changed after the proposal. Draft a new source review from the current version.');
        }
        const bytes = files.reduce((total, entry) => total + entry.bytes, 0) - file.bytes + change.resultBytes;
        if (bytes > maxProjectBytes) throw new Error('Keep the browser build source within 512 MiB.');
        const { data } = await applySourceChange(source, change);
        Object.assign(file, data.sourceApplied.file);
        stagedChange = { missionId, taskId, original: change.file, file };
      }
      const from = job.input.browserSource?.file;
      if (from && !files.some(file => file.path === from.path && file.sha256 === from.sha256 && file.bytes === from.bytes)) {
        throw new Error('The changed file no longer matches the completed source edit. Draft a build for the current project version.');
      }
      const assets = await stageLibraryAssets(job.input.browserAssets, source, files, libraryFiles, loadAsset);
      const { cli, version } = await stageToolchain(job.workspace, source);
      try {
        await execute(process.execPath, [cli, 'build', '--base', './', '--outDir', output], { cwd: source,
          env: { ...process.env, NODE_OPTIONS: '', VITE_GAMEBRAIN_ASSETS: JSON.stringify(assets.map(asset => asset.path)) },
          timeout: 240_000, maxBuffer: 1024 * 1024, windowsHide: true });
      } catch (error) {
        const detail = String(error.stderr?.trim() || error.message).slice(0, 2500);
        throw new Error(`Vite did not produce a browser build.\n${detail}`);
      }
      const provenance = { tool: 'vite', version, node: process.versions.node, sourceFiles: files.length,
        sourceSha256: createHash('sha256').update(JSON.stringify(files)).digest('hex'),
        ...(job.input.browserSource && { from: job.input.browserSource }), ...(stagedChange && { stagedChange }),
        ...(assets.length && { libraryAssets: assets }) };
      const browserBuild = await webBuilds.snapshot(output, build => {
        const bundled = new Map(build.files.map(file => [file.path, file]));
        for (const asset of assets) {
          const file = bundled.get(asset.path);
          if (file?.sha256 !== asset.sha256 || file.bytes !== asset.size) {
            throw new Error(`Vite did not include the exact Library bytes at ${asset.path}. Use the default public directory and preserve the bound files.`);
          }
        }
        return { ...build, provenance };
      });
      return { status: 'completed', data: { browserBuild }, answer: `Vite ${version} produced a saved browser build with ${browserBuild.files.length} checked files.\n` +
        `Source SHA-256 ${provenance.sourceSha256}. ${stagedChange ? 'The browser retest will use this candidate.' : 'Select this build when adding a private revision.'}` };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
  return createLocalWorker({ jobs, perform });
}
