import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, promisify } from 'node:util';
import { blenderSceneWriter } from './blender-scene.mjs';
import { cityPreviewKey, cityRecipe, districtPlan, reliefGrid } from './city-generator.mjs';
import { streetModels } from './city-streets.mjs';
import { terrainCreditsFile, terrainNotices } from './terrain-attribution.mjs';
import { cityModelLimit } from './environment-district.mjs';
import { loadGeographicTerrain } from './environment-geography.mjs';
import { companionFieldPrefix, composeLandscape, maxLandscapeTiles } from './environment-landscape.mjs';
import { packageLibraryKit } from './library-kit.mjs';
import { inspectGlb } from './glb-model.mjs';
import { readMultipartForm } from './multipart-form.mjs';
import { regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

const compiler = fileURLToPath(new URL('./city-footprints.py', import.meta.url));
const sceneScript = fileURLToPath(new URL('./blender/import-city.py', import.meta.url));
const runFile = promisify(execFile);
const footprintLimit = 24 * 1024 * 1024;
const keys = new Set(['footprints', 'title', 'terrainVersion', 'sourceRelease', 'sourceUrl', 'credit', 'rights', 'floorHeight', 'fallbackHeight']);
const generatedKeys = new Set(['title', 'terrainVersion', 'floorHeight', 'operation', 'previewKey', 'style', 'seed',
  'columns', 'rows', 'east', 'north', 'grade', 'water', 'streets']);
const invalid = () => new StudioError('Choose one GeoJSON building footprint file and a pinned terrain tile.');
const tileVersion = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

function height(value, label, min, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,3}(?:\.\d{1,3})?$/u.test(text) || Number(text) < min || Number(text) > max) {
    throw new StudioError(`${label} must be between ${min} and ${max} metres.`);
  }
  return Number(text);
}

export function citySettings(fields) {
  const source = fields.sourceUrl?.trim() || '';
  const url = source ? URL.parse(source) : null;
  if (source.length > 2048 || (source && (url?.protocol !== 'https:' || url.username || url.password))) {
    throw new StudioError('Enter an HTTPS building source URL without credentials.');
  }
  const sourceRelease = fields.sourceRelease?.trim() || '';
  if (sourceRelease.length > 100) throw new StudioError('The source release must be at most 100 characters.');
  const terrainVersion = fields.terrainVersion;
  if (!tileVersion.test(terrainVersion)) throw invalid();
  const companionVersions = Object.keys(fields).filter(key => key.startsWith(companionFieldPrefix))
    .map(key => key.slice(companionFieldPrefix.length)).sort();
  if (companionVersions.length >= maxLandscapeTiles || companionVersions.includes(terrainVersion) ||
      companionVersions.some(id => !tileVersion.test(id) || fields[companionFieldPrefix + id] !== 'yes')) {
    throw new StudioError(`Choose up to ${maxLandscapeTiles} distinct pinned terrain tiles.`);
  }
  const base = { title: required(fields.title, 'District title', 100), terrainVersion, companionVersions,
    floorHeight: height(fields.floorHeight, 'Typical floor height', 2, 8) };
  if (fields.operation === 'preview' || fields.operation === 'generate') {
    const generator = cityRecipe(fields);
    return { ...base, generator, filename: 'generated-footprints.geojson', sourceUrl: '', sourceRelease: `GameBrain district generator v${generator.version}`,
      credit: `GameBrain · Fictional district · Seed ${generator.seed}`, rights: 'Generated building layout. Terrain and camera rights apply separately.',
      fallbackHeight: 9 };
  }
  return { ...base, sourceRelease, sourceUrl: url?.href ?? '',
    credit: required(fields.credit, 'Footprint credit', 200), rights: required(fields.rights, 'Footprint usage rights', 400),
    fallbackHeight: height(fields.fallbackHeight, 'Unspecified building height', 2, 100) };
}

function terrainReference(tile) {
  return { ...tile.receipt, sceneVersion: tile.id, sceneAsset: tile.asset_id, sceneSha256: tile.sha256,
    kitVersion: tile.kit_version, kitAsset: tile.kit_asset };
}

export function createCityIntake({ scratchRoot, python, blender, libraryFiles, loadTerrain, loadTerrainKit }) {
  if (!isAbsolute(python)) throw new Error('Set the city Python environment to an absolute path.');
  const writeScene = blenderSceneWriter(blender, sceneScript);
  const run = (args, cwd, timeout) => runFile(python, ['-I', '-B', compiler, ...args],
    { cwd, timeout, windowsHide: true, maxBuffer: 256 * 1024 });
  let busy = false;
  let readiness;

  async function convert(input, bytes, projectId, scratch, fields) {
    const [terrain, ...companions] = [input.terrainVersion, ...input.companionVersions].map(id => loadTerrain(projectId, id));
    let generation;
    if (companions.length || input.generator) {
      const tiles = [];
      for (const tile of [terrain, ...companions]) {
        tiles.push(await loadGeographicTerrain({ terrain: tile, kit: loadTerrainKit(tile.kit_asset, tile.kit_version) },
          libraryFiles, scratch, tiles.length + 1));
      }
      const landscape = await composeLandscape(tiles, { elevations: Boolean(input.generator) });
      if (input.generator) {
        const plan = districtPlan(terrain.receipt.anchor, landscape, input.generator);
        bytes = plan.bytes;
        const key = cityPreviewKey(input, bytes, plan.streets);
        if (fields.operation === 'preview') {
          return { preview: { input, key, lots: plan.lots, area: plan.area, summary: plan.summary, streets: plan.streets,
            relief: reliefGrid(landscape, plan.area, input.generator.water) } };
        }
        if (fields.previewKey !== key) throw new StudioError('The city plan changed. Preview this district again before building.', 409);
        if (!plan.lots.length) throw new StudioError('No building sites remain. Change the location, water level or maximum grade.', 422);
        generation = { generator: input.generator, area: plan.area, summary: plan.summary, ...(plan.streets && { streets: plan.streets }) };
      }
    }
    const source = join(scratch, 'footprints.geojson');
    const terrainPath = join(scratch, 'terrain.blend');
    const settings = join(scratch, 'settings.json');
    const plan = join(scratch, 'buildings.json');
    const scene = join(scratch, 'city.blend');
    const model = join(scratch, 'district.glb');
    const manifest = join(scratch, 'city.json');
    const kit = join(scratch, 'city-kit.zip');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const config = { schema: companions.length ? 2 : 1, title: input.title, anchor: terrain.receipt.anchor, axisOrderGlb: ['east', 'up', 'south'],
      floorHeight: input.floorHeight, fallbackHeight: input.fallbackHeight,
      source: { filename: input.filename, sha256, url: input.sourceUrl, release: input.sourceRelease,
        credit: input.credit, rights: input.rights, ...(generation && { generation }) },
      terrain: terrainReference(terrain), ...(companions.length && { companions: companions.map(terrainReference) }) };
    await Promise.all([writeFile(source, bytes, { mode: 0o600 }), writeFile(settings, JSON.stringify(config), { mode: 0o600 }),
      libraryFiles.stageBlender({ ...terrain, version_id: terrain.id }, terrainPath)]);
    for (const [index, tile] of companions.entries()) {
      await libraryFiles.stageBlender({ ...tile, version_id: tile.id }, join(scratch, `source-scene-${index + 2}.blend`));
    }
    try {
      await run([source, settings, plan], scratch, 60_000);
    } catch (error) {
      const message = /^GameBrain City: ([^\r\n]{1,270})$/mu.exec(error.stderr ?? '')?.[1];
      throw new StudioError(message ?? 'Shapely could not prepare the geographic building footprints.', 422);
    }
    let receipt, models;
    try {
      await writeScene(scratch, scene, [terrainPath, plan, settings, scene, model, manifest]);
      receipt = JSON.parse(await readFile(manifest, 'utf8'));
      const { placed, triangles } = receipt.summary;
      if (receipt.source.sha256 !== sha256 || receipt.terrain.sceneSha256 !== terrain.sha256 ||
          (generation && (!isDeepStrictEqual(receipt.source.generation, generation) ||
            placed !== generation.summary.buildings || receipt.summary.floors !== placed || receipt.summary.skipped !== 0)) ||
          !isDeepStrictEqual(receipt.companions, config.companions) ||
          !Number.isSafeInteger(placed) || placed < 1 || !Number.isSafeInteger(triangles) || triangles < 1 ||
          receipt.buildings.length !== placed) throw new Error('The district receipt does not match its sources.');
      const chunks = companions.length ? receipt.chunks : [{ model: 'district.glb', buildings: placed + 1 }];
      models = {};
      let modelBytes = 0, modelMeshes = 0, modelTriangles = 0;
      for (const chunk of chunks) {
        const owner = [terrain, ...companions].findIndex(tile => tile.id === chunk.terrain);
        if (companions.length && (owner < 0 || chunk.model !== `buildings-${owner + 1}.glb` || Object.hasOwn(models, chunk.model) ||
            !Number.isSafeInteger(chunk.buildings) || chunk.buildings < 1)) {
          throw new Error('Invalid regional city chunk.');
        }
        const path = join(scratch, chunk.model);
        const { handle, info } = await regularFile(path);
        try {
          modelBytes += info.size;
          if (companions.length && modelBytes > cityModelLimit) {
            throw new StudioError('The regional building models exceed 64 MiB. Build a smaller district.', 422);
          }
          const glb = await inspectGlb(handle, info.size);
          if (glb.meshes !== chunk.buildings) throw new Error('The district meshes changed during export.');
          modelMeshes += glb.meshes;
          modelTriangles += glb.triangles;
          models[chunk.model] = path;
        } finally { await handle.close(); }
      }
      if (modelMeshes !== placed + (companions.length ? 0 : 1) || modelTriangles !== triangles) {
        throw new Error('The district meshes changed during export.');
      }
      for (const street of streetModels(receipt, companions.length + 1)) {
        const file = join(scratch, street.model);
        const { handle, info } = await regularFile(file);
        try {
          modelBytes += info.size;
          if (modelBytes > cityModelLimit) throw new StudioError('City models with streets exceed 64 MiB. Build a smaller district.', 422);
          const glb = await inspectGlb(handle, info.size);
          if (glb.meshes !== 1 || glb.images !== 1 || glb.triangles !== street.triangles ||
              createHash('sha256').update(await readFile(file)).digest('hex') !== street.sha256) {
            throw new Error('The street surface changed during export.');
          }
          models[street.model] = file;
        } finally { await handle.close(); }
      }
    } catch (error) {
      if (error instanceof StudioError) throw error;
      const message = /^GameBrain City: ([^\r\n]{1,270})$/mu.exec(error.stderr ?? '')?.[1];
      throw new StudioError(message ?? 'Blender did not produce the expected city district scene and GLB.', 422);
    }
    const notices = terrainNotices([receipt.terrain, ...(receipt.companions ?? [])].map(tile => tile.source));
    await packageLibraryKit(kit, { ...models, 'footprints.geojson': source,
      ...(notices && { [terrainCreditsFile]: notices }) }, 'city.json', receipt);
    return { scene: { path: scene, filename: 'city.blend' }, kit: { path: kit, filename: 'city-kit.zip' }, receipt };
  }

  return {
    ready() {
      readiness ??= run(['--check'], undefined, 10_000).then(({ stdout }) => stdout.includes('GameBrain Shapely'), () => false)
        .then(ready => { if (!ready) readiness = undefined; return ready; });
      return readiness;
    },
    async receive(request, projectId, retain) {
      if (busy) {
        request.resume();
        throw new StudioError('Another city import is running. Retry after it finishes.', 409);
      }
      busy = true;
      let scratch;
      try {
        const form = await readMultipartForm(request, { fileLimit: footprintLimit, wrongForm: invalid().message,
          tooLarge: 'Building footprint GeoJSON can be up to 24 MiB.', unreadable: invalid().message });
        const generated = ['preview', 'generate'].includes(form.get('operation'));
        const allowed = generated ? generatedKeys : keys;
        for (const [key, value] of form) {
          if ((!allowed.has(key) && !key.startsWith(companionFieldPrefix)) || form.getAll(key).length !== 1 ||
              (key !== 'footprints' && typeof value !== 'string')) throw invalid();
        }
        const fields = Object.fromEntries(form);
        const input = citySettings(fields);
        let bytes;
        if (!generated) {
          const file = form.get('footprints');
          if (!(file instanceof File) || !/\.(geojson|json)$/iu.test(file.name) || file.name.startsWith('.') ||
              file.name.length > 180 || /[\\/:<>"|?*\u0000-\u001f\u007f]/u.test(file.name) || !file.size) throw invalid();
          if (file.size > footprintLimit) throw new StudioError('Building footprint GeoJSON can be up to 24 MiB.', 413);
          input.filename = file.name;
          bytes = Buffer.from(await file.arrayBuffer());
        }
        await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
        scratch = await mkdtemp(join(scratchRoot, 'city-'));
        const result = await convert(input, bytes, projectId, scratch, fields);
        if (result.preview) return result;
        return await retain(input, result.scene, result.kit, result.receipt);
      } finally {
        try { if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }); }
        finally { busy = false; if (!request.complete) request.resume(); }
      }
    }
  };
}
