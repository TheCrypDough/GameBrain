import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, opendir, realpath, rm, stat, symlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { browserAssetPath, browserAssetDirectory } from './browser-assets.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { fingerprintFile } from './private-media.mjs';
import { fingerprintWorkspace, maxStagedBytes, maxStagedEntries, omitBrowserBuildSource, sourceFilesDigest, stageSourceReplacement, stageWorkspace } from './staged-workspace.mjs';
import { StudioError } from './studio-fields.mjs';
import { inside, readChunks, regularFile } from './studio-files.mjs';

export const browserBuildSpecialist = { id: 'gamebrain-vite', name: 'Vite Browser Build Specialist', actions: ['build'] };
const execute = promisify(execFile);
const omit = omitBrowserBuildSource('vite');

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

async function readToolchain(workspace, source) {
  const packages = join(workspace, 'node_modules');
  let cli;
  let version;
  try {
    if (await realpath(packages) !== packages) throw new Error('Use installed workspace dependencies.');
    const [lock, installed] = await Promise.all([
      readProjectJson(join(source, 'package-lock.json')), readProjectJson(join(packages, 'vite', 'package.json'))
    ]);
    version = installed.version;
    if (installed.name !== 'vite' || typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/u.test(version) ||
      lock.packages?.['node_modules/vite']?.version !== version) throw new Error('Mismatch between the installed tool and the npm lockfile.');
    cli = await realpath(join(packages, 'vite', 'bin', 'vite.js'));
    if (!inside(packages, cli) || !(await stat(cli)).isFile()) throw new Error('Vite CLI unavailable.');
  } catch {
    throw new StudioError('Install the workspace dependencies from its npm lockfile before building with Vite.', 409);
  }
  return { packages, cli, version };
}

async function toolchainDigest(cli) {
  const { handle, info } = await regularFile(cli);
  try {
    if (info.size > 16 * 1024 * 1024) throw new StudioError('The Vite launcher is too large to review.', 409);
    return (await fingerprintFile(handle, info)).sha256;
  } finally {
    await handle.close();
  }
}

async function stageToolchain(packages, staged) {
  const stagedPackages = join(staged, 'node_modules');
  await mkdir(stagedPackages, { mode: 0o700 });
  let entries = 0;
  for await (const entry of await opendir(packages)) {
    if (++entries > maxStagedEntries) throw new Error('The installed dependency directory is too large.');
    if (entry.name.startsWith('.') && entry.name !== '.bin') continue;
    const actual = await realpath(join(packages, entry.name));
    if (!inside(packages, actual) || !(await stat(actual)).isDirectory()) {
      throw new Error(`Use dependencies installed in the workspace. Check ${entry.name}.`);
    }
    await symlink(actual, join(stagedPackages, entry.name), process.platform === 'win32' ? 'junction' : 'dir');
  }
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
    if (bytes > maxStagedBytes || files.length >= maxStagedEntries) throw new Error('Keep the build source with Library assets within 512 MiB and 8192 files.');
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
  async function freeze(workspace) {
    const { cli, version } = await readToolchain(workspace, workspace);
    const sourceSha256 = await fingerprintWorkspace(workspace, await realpath(studioState), omit);
    return { sourceSha256, version, cliSha256: await toolchainDigest(cli), node: process.versions.node };
  }

  async function perform(job) {
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(await realpath(scratchRoot), 'vite-'));
    try {
      const source = join(scratch, 'project');
      const output = join(scratch, 'export');
      const files = await stageWorkspace(job.workspace, source, await realpath(studioState), omit);
      const frozen = job.input.viteBuild;
      if (frozen?.sourceSha256 && sourceFilesDigest(files) !== frozen.sourceSha256) {
        throw new Error('The Vite source changed after the production roundtable was started. Start a new roundtable.');
      }
      const candidate = job.input.browserCandidate;
      const assets = await stageLibraryAssets(job.input.browserAssets, source, files, libraryFiles, loadAsset);
      const stagedChange = candidate && await stageSourceReplacement(source, files, candidate);
      const { browserSource } = job.input;
      const changed = browserSource?.files ?? (browserSource?.file ? [browserSource.file] : []);
      const sourceSha256 = sourceFilesDigest(files);
      if (browserSource?.sourceSha256 && sourceSha256 !== browserSource.sourceSha256) {
        throw new Error('The working source no longer matches the passing browser repair. Review the workspace before rebuilding.');
      }
      if (changed.some(from => !files.some(file => file.path === from.path && file.sha256 === from.sha256 && file.bytes === from.bytes))) {
        throw new Error('The changed file no longer matches the completed source edit. Draft a build for the current project version.');
      }
      const { packages, cli, version } = await readToolchain(job.workspace, source);
      if (frozen && (version !== frozen.version || (frozen.node && process.versions.node !== frozen.node) ||
        (frozen.cliSha256 && await toolchainDigest(cli) !== frozen.cliSha256))) {
        throw new Error(browserSource?.candidateRevisionId ? 'The Vite launcher or Node version differs from the passing repair.'
          : 'The Vite launcher or Node version changed after the production roundtable was started. Start a new roundtable.');
      }
      await stageToolchain(packages, source);
      try {
        await execute(process.execPath, [cli, 'build', '--base', './', '--outDir', output], { cwd: source,
          env: { ...process.env, NODE_OPTIONS: '', VITE_GAMEBRAIN_ASSETS: JSON.stringify(assets.map(asset => asset.path)) },
          timeout: 240_000, maxBuffer: 1024 * 1024, windowsHide: true });
      } catch (error) {
        const detail = String(error.stderr?.trim() || error.message).slice(0, 2500);
        throw new Error(`Vite did not produce a browser build.\n${detail}`);
      }
      const provenance = { tool: 'vite', version, node: process.versions.node, sourceFiles: files.length,
        sourceSha256,
        ...(browserSource && { from: browserSource }), ...(stagedChange && { stagedChange }),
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
        `Source SHA-256 ${provenance.sourceSha256}. ${job.input.sourcePreview ? 'Built the staged change for private play.'
          : stagedChange ? 'The browser retest will use this candidate.' : 'Select this build when adding a private revision.'}` };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
  return { ...createLocalWorker({ jobs, perform }), freeze };
}
