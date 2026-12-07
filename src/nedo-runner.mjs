import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { createNedoAssetPreparation, nedoAssetSettings, preparedNedoFiles, preparedNedoRecipe } from './nedo-assets.mjs';
import { nedoFields, nedoSurfaceLimit } from './nedo-intake.mjs';
import { regularFile } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';

const invoke = promisify(execFile);
const bridge = fileURLToPath(new URL('./nedo-simulation.py', import.meta.url));
const recipeName = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const projectName = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const filename = /^[a-z0-9](?:[a-z0-9_.-]{0,78}[a-z0-9])?$/iu;
const hash = /^[0-9a-f]{64}$/u;
const maxRecipe = 192 * 1024 * 1024;
export const nedoSpecialist = { id: 'gamebrain-nedo', name: 'Cloth and Deformation Specialist', actions: ['build'] };

async function checkedFile(path, maxBytes, target, { allowEmpty = false } = {}) {
  const { handle, info } = await regularFile(path);
  try {
    if ((!allowEmpty && info.size === 0) || info.size > maxBytes) {
      throw new StudioError('A NeDO source file is empty or exceeds the input size limit.', 413);
    }
    const bytes = Buffer.alloc(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) throw new StudioError('A NeDO source changed while it was read.', 409);
      offset += bytesRead;
    }
    if ((await handle.stat()).size !== info.size) throw new StudioError('A NeDO source changed while it was read.', 409);
    if (target) {
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
    }
    return { sha256: createHash('sha256').update(bytes).digest('hex'), size: info.size };
  } finally { await handle.close(); }
}

export function createNedoRunner({ jobs, libraryFiles, library, intake, blender, python, sourceRoot, weights, recipesRoot, scratchRoot,
  cache = join(dirname(scratchRoot), 'nedo-cache'), execute = invoke }) {
  if (![python, sourceRoot, weights, ...(recipesRoot === undefined ? [] : [recipesRoot])]
    .every(path => typeof path === 'string' && isAbsolute(path))) {
    throw new Error('Use absolute paths for the NeDO Python interpreter, source, weights and recipes.');
  }
  const assetPreparation = blender && library && createNedoAssetPreparation({ blender, library, libraryFiles });

  async function directories(root) {
    const info = await lstat(root).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    return info?.isDirectory() && !info.isSymbolicLink() ? await readdir(root, { withFileTypes: true }) : [];
  }

  async function recipeNames(projectId) {
    if (!recipesRoot || !projectName.test(projectId)) return [];
    const projects = await directories(recipesRoot);
    if (!projects.some(entry => entry.name === projectId && entry.isDirectory())) return [];
    const entries = await directories(join(recipesRoot, projectId));
    return entries.filter(entry => entry.isDirectory() && recipeName.test(entry.name)).map(entry => entry.name).sort();
  }

  async function solverSnapshot(stage) {
    const files = ['infer.py'];
    async function pythonFiles(parts) {
      if (parts.length > 8) throw new StudioError('The NeDO source tree is too deep.', 409);
      for (const entry of await directories(join(sourceRoot, ...parts))) {
        if (entry.name.startsWith('.') || entry.name === '__pycache__') continue;
        const path = [...parts, entry.name];
        if (entry.isDirectory()) await pythonFiles(path);
        else if (entry.name.endsWith('.py')) {
          if (files.length >= 128) throw new StudioError('The NeDO source tree exceeds the Python file budget.', 409);
          files.push(path.join('/'));
        }
      }
    }
    for (const name of ['nedo', 'examples']) await pythonFiles([name]);
    const manifest = [];
    let remaining = 8 * 1024 * 1024;
    for (const path of files.sort()) {
      const snapshot = await checkedFile(join(sourceRoot, path), remaining, stage && join(stage, path), { allowEmpty: path !== 'infer.py' });
      remaining -= snapshot.size;
      manifest.push({ path, ...snapshot });
    }
    return createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
  }

  async function tools(stage) {
    const checkpoint = await checkedFile(weights, 128 * 1024 * 1024, stage && join(dirname(stage), 'checkpoint.pt'));
    const solver = await solverSnapshot(stage && join(dirname(stage), 'solver'));
    return { checkpoint: checkpoint.sha256, solver };
  }

  async function sources(projectId, recipe, stage) {
    if (!(await recipeNames(projectId)).includes(recipe)) throw new StudioError('Choose a NeDO recipe configured for this project.', 409);
    const root = join(recipesRoot, projectId, recipe);
    const names = new Set();
    const files = [];
    let remaining = maxRecipe;
    async function walk(parts) {
      const folder = join(root, ...parts);
      const entries = await directories(folder);
      for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : (a.name > b.name ? 1 : 0))) {
        const path = [...parts, entry.name].join('/');
        if (!filename.test(entry.name) || parts.length > 7 || names.size >= 128 || names.has(path.toLowerCase())) {
          throw new StudioError('Use a NeDO recipe with up to 128 entries and portable, unique filenames.', 409);
        }
        names.add(path.toLowerCase());
        if (entry.isDirectory()) await walk([...parts, entry.name]);
        else {
          if (!entry.isFile() || (path !== 'garment.glb' && !/\.(?:yaml|yml|npz)$/iu.test(entry.name))) {
            throw new StudioError('Use regular YAML and NPZ files and an optional root garment.glb in the recipe.', 409);
          }
          const target = stage ? join(stage, ...parts, entry.name) : undefined;
          const budget = path === 'garment.glb' ? Math.min(remaining, nedoSurfaceLimit) : remaining;
          const snapshot = await checkedFile(join(folder, entry.name), budget, target);
          remaining -= snapshot.size;
          files.push({ path, ...snapshot });
        }
      }
    }
    await walk([]);
    if (!files.some(file => file.path === 'plan.yaml')) throw new StudioError('The selected NeDO recipe needs plan.yaml at its root.', 409);
    return { recipe, files, ...await tools(stage) };
  }

  async function assetSources(projectId, fields, stage) {
    if (!assetPreparation) throw new StudioError('Configure Blender and the local NeDO solver for Library assets.', 409);
    const assets = await assetPreparation.review(projectId, fields);
    const config = await checkedFile(join(sourceRoot, 'config.yaml'), 32 * 1024, stage && join(stage, 'config.yaml'));
    const toolset = await tools(stage);
    const files = [
      { path: 'garment.glb', sha256: assets.garment.sha256, size: assets.garment.size },
      { path: 'collider.glb', sha256: assets.collider.sha256, size: assets.collider.size },
      { path: 'config.yaml', ...config }
    ];
    return { recipe: preparedNedoRecipe, files, ...toolset, assets };
  }

  async function draft(projectId, fields) {
    const settings = nedoFields(fields);
    return { projectId, ...settings, source: await sources(projectId, fields.recipe) };
  }

  async function draftAssets(projectId, fields) {
    const settings = nedoFields(fields);
    return { projectId, ...settings, source: await assetSources(projectId, fields) };
  }

  function validate(input) {
    if (typeof input?.projectId !== 'string' || !projectName.test(input.projectId) ||
      typeof input.source?.recipe !== 'string' || !recipeName.test(input.source.recipe) ||
      !hash.test(input.source.checkpoint) || !hash.test(input.source.solver) || !input.source.files?.length) {
      throw new StudioError('Draft a simulation from a project recipe in Cloth and deformation.', 409);
    }
    nedoFields(input);
    if (input.source.assets) nedoAssetSettings(input.source.assets);
  }

  async function perform(job) {
    const input = job.input.nedoSimulation;
    validate(input);
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'nedo-run-'));
    try {
      const recipe = join(scratch, 'recipe');
      const settings = input.source.assets;
      const source = settings ? await assetSources(input.projectId, settings, recipe)
        : await sources(input.projectId, input.source.recipe, recipe);
      if (JSON.stringify(source) !== JSON.stringify(input.source)) {
        throw new StudioError('The NeDO recipe, checkpoint or solver changed after review. Draft a new mission.', 409);
      }
      let preparation;
      let preparedFiles;
      if (settings) {
        preparation = await assetPreparation.prepare(scratch, recipe, source.assets);
        const plan = { base_config: 'config.yaml', sequence: 'sequence', physics: { dt: 1 / 300 },
          steps: settings.frames * 10, save_stride: 10, check_stride: 30,
          ...(settings.anchor > 0 && { attachment_stiffness: 1000 }) };
        // JSON is a YAML subset and avoids merging user text into the solver plan.
        await writeFile(join(recipe, 'plan.yaml'), JSON.stringify(plan, null, 2), { flag: 'wx', mode: 0o600 });
        preparedFiles = [];
        let remaining = maxRecipe;
        for (const path of preparedNedoFiles) {
          const snapshot = await checkedFile(join(recipe, path), remaining);
          remaining -= snapshot.size;
          preparedFiles.push({ path, ...snapshot });
        }
        for (const [version, role] of [[settings.garment, 'garment'], [settings.collider, 'collider']]) {
          const current = assetPreparation.pinned(input.projectId, version.id);
          if (current.sha256 !== version.sha256 || current.credit !== version.credit || current.rights !== version.rights) {
            throw new StudioError('The reviewed ' + role + ' changed while preparing the simulation.', 409);
          }
        }
      }
      const output = join(scratch, 'output');
      try {
        await execute(python, ['-I', '-B', bridge, join(scratch, 'solver'), recipe, join(scratch, 'checkpoint.pt'), output],
          { cwd: scratch, timeout: 20 * 60_000, windowsHide: true, maxBuffer: 1024 * 1024,
            env: { ...process.env, WARP_CACHE_PATH: join(cache, 'warp'), TRITON_CACHE_DIR: join(cache, 'triton') } });
      } catch (error) {
        const detail = /^GameBrain NeDO recipe: ([^\r\n]{1,200})$/mu.exec(error.stderr ?? '')?.[1];
        if (error.killed) throw new Error('NeDO exceeded the local simulation time limit.');
        throw new Error(detail ?? 'NeDO could not run the simulation. Check the installed CUDA environment and recipe.', { cause: error });
      }
      const generation = { missionDelivery: job.id, ...source, ...(preparation && { preparation, preparedFiles }) };
      const recipeFiles = Object.fromEntries((preparedFiles ?? source.files).map(({ path }) => ['recipe/' + path, join(recipe, path)]));
      const surface = recipeFiles['recipe/garment.glb'] &&
        { path: recipeFiles['recipe/garment.glb'], archivePath: 'recipe/garment.glb' };
      const [scene, kit, receipt] = await intake.bakeFiles(scratch, join(output, 'rollout.npz'), join(output, 'metrics.jsonl'),
        { generation, sourceFiles: recipeFiles, surface });
      const data = await libraryFiles.retainFilePair(scene, kit, (blend, cache) => ({
        versionId: blend.id, input: nedoFields(input), blend, cache, receipt
      }));
      return { status: 'completed', answer: `Verified ${receipt.sourceFrames} deformation samples and baked an editable Blender scene and Alembic cache.`, data };
    } finally {
      await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
    }
  }

  return { ...createLocalWorker({ jobs, perform }), recipeNames, draft, draftAssets, canPrepareAssets: Boolean(assetPreparation), validate };
}
