import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { blenderSceneWriter } from './blender-scene.mjs';
import { copernicusSource, stageCopernicus } from './copernicus-elevation.mjs';
import { etopoSource, stageEtopo } from './etopo-elevation.mjs';
import { earthRadius, earthTracking } from './google-earth.mjs';
import { packageLibraryKit } from './library-kit.mjs';
import { inspectGlb } from './glb-model.mjs';
import { readMultipartForm } from './multipart-form.mjs';
import { rasterImageTypes } from './raster-image.mjs';
import { regularFile } from './studio-files.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { terrainCreditsFile, terrainNotices } from './terrain-attribution.mjs';
import { fetchUsgsElevation, usgsTerrainSource } from './usgs-elevation.mjs';

const raster = fileURLToPath(new URL('./terrain-raster.py', import.meta.url));
const mosaic = fileURLToPath(new URL('./copernicus-mosaic.py', import.meta.url));
const etopoGrid = fileURLToPath(new URL('./etopo-grid.py', import.meta.url));
const sceneScript = fileURLToPath(new URL('./blender/import-terrain.py', import.meta.url));
const runFile = promisify(execFile);
const demByteLimit = 64 * 1024 * 1024;
const commonKeys = ['title', 'cameraVersion', 'latitude', 'longitude', 'west', 'south', 'span', 'samples',
  'tileColumns', 'tileRows'];
const rangeKeys = ['verticalOffset', 'heightMin', 'heightMax'];
const rasterKeys = new Set([...commonKeys, ...rangeKeys, 'elevation', 'verticalDatum', 'credit', 'rights', 'sourceUrl']);
const downloadKeys = new Set([...commonKeys, ...rangeKeys, 'mode']);
const copernicusKeys = new Set([...downloadKeys, 'dataset']);
const generatedKeys = new Set([...commonKeys, 'mode', 'landform', 'seed', 'scale', 'elevationBase', 'relief', 'rights']);
export const terrainGridSizes = { 33: '33 × 33', 65: '65 × 65', 129: '129 × 129', 257: '257 × 257', 513: '513 × 513' };
export const terrainRegionSizes = { 1: '1', 2: '2', 3: '3', 4: '4' };
export const terrainLimits = { offset: 50_000, minSpan: 16, maxSpan: 20_000 };
export const terrainLandforms = { coast: 'Coast', hills: 'Rolling hills', mountains: 'Mountain ridges' };
export const generatedTerrainSource = 'terrain-recipe.json';
export const terrainDownloadModes = ['usgs', 'copernicus', 'etopo'];
const modes = ['procedural', ...terrainDownloadModes];
const invalidForm = () => new StudioError('Choose a terrain recipe, a public elevation download, or one georeferenced elevation GeoTIFF.');

function number(value, label, low, high) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^-?\d{1,6}(?:\.\d{1,9})?$/u.test(text) || Number(text) < low || Number(text) > high) {
    throw new StudioError(`${label} must be between ${low} and ${high}.`);
  }
  return Number(text) || 0;
}

function sourceUrl(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  const url = URL.parse(text);
  if (text.length > 2048 || url?.protocol !== 'https:' || url.username || url.password) {
    throw new StudioError('Enter an HTTPS elevation source URL without credentials.');
  }
  return url.href;
}

export function terrainSettings(fields) {
  if (fields.mode !== undefined && !modes.includes(fields.mode)) throw invalidForm();
  const { offset, minSpan, maxSpan } = terrainLimits;
  const cameraVersion = fields.cameraVersion || '';
  if (cameraVersion && (fields.latitude?.trim() || fields.longitude?.trim())) {
    throw new StudioError('Choose the camera origin or enter a latitude and longitude.');
  }
  const defaultOrigin = fields.mode === 'procedural' && !fields.latitude?.trim() && !fields.longitude?.trim();
  const anchor = cameraVersion ? null : { latitude: defaultOrigin ? 0 : number(fields.latitude, 'Latitude', -89.99, 89.99),
    longitude: defaultOrigin ? 0 : number(fields.longitude, 'Longitude', -180, 180), radius: earthRadius };
  const west = number(fields.west, 'West edge', -offset, offset);
  const south = number(fields.south, 'South edge', -offset, offset);
  const span = number(fields.span, 'Tile width', minSpan, maxSpan);
  const columns = Number(choice(fields.tileColumns ?? '1', terrainRegionSizes, 'number of tile columns'));
  const rows = Number(choice(fields.tileRows ?? '1', terrainRegionSizes, 'number of tile rows'));
  const shift = (edge, count) => Math.round(edge * 1e9) + count * Math.round(span * 1e9);
  if (shift(west, columns) > offset * 1e9 || shift(south, rows) > offset * 1e9) {
    throw new StudioError('Keep all tile edges within 50 km of the origin.');
  }
  const tile = { title: required(fields.title, 'Terrain title', 100), anchor, cameraVersion, west, south, span,
    samples: Number(choice(fields.samples, terrainGridSizes, 'grid size')),
    ...(columns * rows > 1 && { region: { columns, rows } }) };
  if (fields.mode === 'procedural') {
    const seed = fields.seed?.trim();
    if (!/^\d{1,10}$/u.test(seed ?? '') || Number(seed) > 0xffffffff) {
      throw new StudioError('Terrain seed must be a whole number from 0 to 4294967295.');
    }
    const generator = { algorithm: 'gamebrain-terrain-v1', landform: choice(fields.landform, terrainLandforms, 'landform'),
      seed: Number(seed), scaleMeters: number(fields.scale, 'Landform scale', 32, 40_000),
      baseElevationMeters: number(fields.elevationBase, 'Base elevation', -1000, 6000),
      reliefMeters: number(fields.relief, 'Relief', 1, 3000) };
    const { baseElevationMeters: base, reliefMeters: relief } = generator;
    return { ...tile, generator, heightEncoding: { min: base - relief, max: base + relief },
      verticalDatum: 'Local up', verticalOffset: 0, credit: 'GameBrain terrain generator',
      rights: required(fields.rights, 'Generated terrain usage rights', 400), sourceUrl: '', sourceName: generatedTerrainSource };
  }
  let heightEncoding = null;
  if (fields.heightMin?.trim() || fields.heightMax?.trim()) {
    const min = number(fields.heightMin, 'Minimum heightmap elevation', -15_000, 12_000);
    const max = number(fields.heightMax, 'Maximum heightmap elevation', -15_000, 12_000);
    if (max <= min) throw new StudioError('The maximum heightmap elevation must exceed the minimum.');
    heightEncoding = { min, max };
  }
  const verticalOffset = number(fields.verticalOffset ?? (terrainDownloadModes.includes(fields.mode) ? '0' : undefined), 'Vertical offset', -1000, 1000);
  if (fields.mode === 'usgs') return { ...tile, ...usgsTerrainSource, heightEncoding, verticalOffset };
  if (fields.mode === 'copernicus') return { ...tile, ...copernicusSource(fields.dataset), heightEncoding, verticalOffset };
  if (fields.mode === 'etopo') return { ...tile, ...etopoSource, heightEncoding, verticalOffset };
  return { ...tile, heightEncoding, verticalOffset,
    verticalDatum: required(fields.verticalDatum, 'Source vertical datum', 100),
    credit: required(fields.credit, 'Elevation credit', 200), rights: required(fields.rights, 'Elevation usage rights', 400),
    sourceUrl: sourceUrl(fields.sourceUrl) };
}

function tileSettings(settings) {
  const { region, ...single } = settings;
  if (!region) return [single];
  const step = Math.round(single.span * 1e9);
  const west = Math.round(single.west * 1e9);
  const south = Math.round(single.south * 1e9);
  const tiles = [];
  for (let row = 0; row < region.rows; row++) {
    for (let column = 0; column < region.columns; column++) {
      const label = ` · E${column + 1} N${row + 1}`;
      tiles.push({ ...single, title: single.title.slice(0, 100 - label.length).trimEnd() + label,
        west: (west + step * column) / 1e9, south: (south + step * row) / 1e9 });
    }
  }
  return tiles;
}

function tiff(bytes) {
  const magic = bytes.readUInt32BE(0);
  return [0x49492a00, 0x4d4d002a, 0x49492b00, 0x4d4d002b].includes(magic);
}

export function createTerrainIntake({ scratchRoot, python, blender, libraryFiles, loadCamera, requestElevation }) {
  if (!isAbsolute(python)) throw new Error('Set GAMEBRAIN_TERRAIN_PYTHON to the absolute path of a Python environment with Rasterio.');
  const writeScene = blenderSceneWriter(blender, sceneScript);
  const run = (args, cwd, timeout, script = raster) => runFile(python, ['-I', '-B', script, ...args],
    { cwd, timeout, windowsHide: true, maxBuffer: 256 * 1024 });
  let pending = false;
  let readiness;

  async function cameraSettings(projectId, id, scratch) {
    const { scene, source } = loadCamera(projectId, id);
    if (source.size > 12 * 1024 * 1024) throw new StudioError('The camera tracking JSON exceeds the Studio limit.');
    const chunks = [];
    for await (const chunk of libraryFiles.archiveChunks(source)) chunks.push(chunk);
    const { anchor } = earthTracking(Buffer.concat(chunks));
    const path = join(scratch, 'earth-camera.blend');
    await libraryFiles.stageBlender({ ...scene, version_id: scene.id }, path);
    return { anchor, path, camera: { title: scene.title, sceneAsset: scene.asset_id, sceneVersion: scene.id, sceneSha256: scene.sha256,
      sourceAsset: source.asset_id, sourceVersion: source.id, sourceSha256: source.sha256,
      credit: source.credit, rights: source.rights } };
  }

  async function prepareTile(settings, camera, rasterSource, scratch) {
    const resolved = { ...settings, anchor: camera?.anchor ?? settings.anchor, camera: camera?.camera ?? null };
    if (!settings.generator) return { settings: resolved, source: rasterSource.path, sourceHash: rasterSource.sha256, directory: scratch };
    const { generator, anchor, west, south, span, samples, heightEncoding } = resolved;
    const source = join(scratch, generatedTerrainSource);
    const recipe = Buffer.from(JSON.stringify({ schema: 1, generator, anchor, west, south, span, samples, heightEncoding }, null, 2) + '\n');
    await writeFile(source, recipe, { mode: 0o600 });
    return { settings: resolved, source, sourceHash: createHash('sha256').update(recipe).digest('hex'), directory: scratch };
  }

  async function assembleProviderRaster(mode, settings, anchor, scratch) {
    const copernicus = mode === 'copernicus';
    const label = copernicus ? 'Copernicus' : 'ETOPO';
    const stage = copernicus ? stageCopernicus : stageEtopo;
    const staged = await stage({ ...settings, anchor }, scratch, requestElevation);
    const plan = join(scratch, 'downloaded-source.json');
    const path = join(scratch, 'source.tif');
    await writeFile(plan, JSON.stringify({ ...staged, credit: settings.credit, rights: settings.rights }), { mode: 0o600 });
    try {
      await run([plan, path], scratch, 90_000, copernicus ? mosaic : etopoGrid);
    } catch (error) {
      const message = /^GameBrain (?:Mosaic|ETOPO): ([^\r\n]{1,270})$/mu.exec(error.stderr ?? '')?.[1];
      throw new StudioError(message ?? `The ${label} source could not be assembled into a terrain raster.`, 422);
    }
    const { handle, info } = await regularFile(path);
    try {
      if (info.size > demByteLimit) throw new StudioError(`The assembled ${label} raster exceeds 64 MiB. Try a smaller region.`, 422);
    } finally { await handle.close(); }
    const hash = createHash('sha256');
    for await (const part of createReadStream(path)) hash.update(part);
    const source = { requestedBounds: staged.bounds,
      inputs: staged.sources.map(({ id, url, bytes, sha256 }) => ({ ...(id && { id }), url, bytes, sha256 })) };
    if (copernicus) settings.sourceGeocells = { ...source, missing: staged.missing };
    else settings.sourceSubsets = source;
    return { path, sha256: hash.digest('hex') };
  }

  async function compileElevations(jobs, scratch) {
    const plan = join(scratch, 'region.json');
    await writeFile(plan, JSON.stringify(jobs), { mode: 0o600 });
    try {
      await run(['--region', plan], scratch, 90_000 * jobs.length);
    } catch (error) {
      const message = /^GameBrain Terrain: ([^\r\n]{1,270})$/mu.exec(error.stderr ?? '')?.[1];
      if (error.code === 'ENOENT') throw new StudioError('Configure Python with Rasterio on the Studio host.', 409);
      throw new StudioError(message ?? (jobs[0].settings.generator ? 'The terrain recipe could not be built.'
        : 'The elevation GeoTIFF could not be projected into the selected terrain.'), 422);
    }
  }

  async function finishTile({ settings, source, sourceHash, directory: scratch }, camera) {
    const sourceFilename = settings.generator ? generatedTerrainSource : 'source.tif';
    const blend = join(scratch, 'terrain.blend');
    const model = join(scratch, 'terrain.glb');
    const heightmap = join(scratch, 'heightmap.png');
    const zip = join(scratch, 'terrain-kit.zip');
    const receipt = JSON.parse(await readFile(join(scratch, 'terrain.json'), 'utf8'));
    const png = await readFile(heightmap);
    if (receipt.source.sha256 !== sourceHash ||
        !rasterImageTypes.get('image/png')(png) || png.readUInt32BE(16) !== settings.samples ||
        png.readUInt32BE(20) !== settings.samples || png[24] !== 16 || png[25] !== 0) {
      throw new StudioError('The compiler did not return a matching 16-bit elevation grid.', 422);
    }
    try {
      receipt.blender = await writeScene(scratch, blend, [scratch, blend, model, camera?.path ?? '']);
      const { handle, info } = await regularFile(model);
      try {
        const result = await inspectGlb(handle, info.size);
        if (result.meshes !== 1 || result.triangles !== 2 * (settings.samples - 1) ** 2) throw new Error('Terrain grid changed.');
      } finally { await handle.close(); }
    } catch (error) {
      if (error.code === 'ENOENT') throw new StudioError('Configure native Blender on the Studio host.', 409);
      throw new StudioError('Blender did not produce the expected terrain mesh and scene.', 422);
    }
    const notices = terrainNotices([receipt.source]);
    await packageLibraryKit(zip, { [sourceFilename]: source, 'terrain.glb': model, 'heightmap.png': heightmap,
      ...(notices && { [terrainCreditsFile]: notices }) }, 'terrain.json', receipt);
    return { input: settings, scene: { path: blend, filename: 'terrain.blend' }, kit: { path: zip, filename: 'terrain-kit.zip' }, receipt };
  }

  return {
    ready() {
      readiness ??= run(['--check'], undefined, 10_000).then(({ stdout }) => stdout.includes('GameBrain Rasterio'), () => false)
        .then(ready => { if (!ready) readiness = undefined; return ready; });
      return readiness;
    },
    async receive(request, projectId, retain) {
      if (pending) {
        request.resume();
        throw new StudioError('Another terrain import is running. Retry after it finishes.', 409);
      }
      pending = true;
      let scratch;
      try {
        const form = await readMultipartForm(request, { fileLimit: demByteLimit, wrongForm: invalidForm().message,
          tooLarge: 'Elevation GeoTIFFs can be up to 64 MiB per tile.', unreadable: invalidForm().message });
        const mode = form.get('mode') ?? 'elevation';
        const keys = mode === 'procedural' ? generatedKeys : mode === 'copernicus' ? copernicusKeys
          : terrainDownloadModes.includes(mode) ? downloadKeys : rasterKeys;
        for (const [key, value] of form) {
          if (!keys.has(key) || form.getAll(key).length !== 1 || (key !== 'elevation' && typeof value !== 'string')) throw invalidForm();
        }
        const settings = terrainSettings(Object.fromEntries(form));
        let bytes;
        if (mode === 'elevation') {
          const file = form.get('elevation');
          if (!(file instanceof File) || !/\.tiff?$/iu.test(file.name) || file.name.startsWith('.') || file.name.length > 180 ||
              /[\\/:<>"|?*\u0000-\u001f\u007f]/u.test(file.name) || file.size < 16) throw invalidForm();
          if (file.size > demByteLimit) throw new StudioError('Elevation GeoTIFFs can be up to 64 MiB per tile.', 413);
          bytes = Buffer.from(await file.arrayBuffer());
          if (!tiff(bytes)) throw invalidForm();
          settings.sourceName = file.name;
        }
        await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
        scratch = await mkdtemp(join(scratchRoot, 'terrain-'));
        const camera = settings.cameraVersion ? await cameraSettings(projectId, settings.cameraVersion, scratch) : null;
        if (mode === 'usgs') {
          const downloaded = await fetchUsgsElevation({ ...settings, anchor: camera?.anchor ?? settings.anchor }, requestElevation);
          bytes = downloaded.bytes;
          if (bytes.length < 16 || !tiff(bytes)) throw new StudioError('USGS did not return a valid elevation GeoTIFF.', 502);
          settings.sourceUrl = downloaded.url;
          settings.sourceRaster = downloaded.raster;
        }
        let rasterSource = mode === 'copernicus' || mode === 'etopo'
          ? await assembleProviderRaster(mode, settings, camera?.anchor ?? settings.anchor, scratch) : null;
        if (bytes) {
          rasterSource = { path: join(scratch, 'source.tif'), sha256: createHash('sha256').update(bytes).digest('hex') };
          await writeFile(rasterSource.path, bytes, { mode: 0o600 });
          bytes = undefined;
        }
        const jobs = [];
        for (const tile of tileSettings(settings)) {
          const directory = join(scratch, `tile-${jobs.length + 1}`);
          await mkdir(directory, { mode: 0o700 });
          jobs.push(await prepareTile(tile, camera, rasterSource, directory));
        }
        await compileElevations(jobs, scratch);
        const finished = [];
        for (const job of jobs) finished.push(await finishTile(job, camera));
        return { mode, tiles: await retain(finished) };
      } finally {
        try { if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }); }
        finally { pending = false; if (!request.complete) request.resume(); }
      }
    }
  };
}
