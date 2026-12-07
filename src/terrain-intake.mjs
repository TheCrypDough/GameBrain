import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ZipFile } from 'yazl';
import { blenderSceneWriter } from './blender-scene.mjs';
import { earthRadius, earthTracking } from './google-earth.mjs';
import { inspectGlb } from './glb-model.mjs';
import { readMultipartForm } from './multipart-form.mjs';
import { rasterImageTypes } from './raster-image.mjs';
import { regularFile } from './studio-files.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

const raster = fileURLToPath(new URL('./terrain-raster.py', import.meta.url));
const sceneScript = fileURLToPath(new URL('./blender/import-terrain.py', import.meta.url));
const runFile = promisify(execFile);
const demByteLimit = 64 * 1024 * 1024;
const keys = new Set(['elevation', 'title', 'cameraVersion', 'latitude', 'longitude', 'west', 'south', 'span', 'samples',
  'verticalDatum', 'verticalOffset', 'heightMin', 'heightMax', 'credit', 'rights', 'sourceUrl']);
export const terrainGridSizes = { 33: '33 × 33', 65: '65 × 65', 129: '129 × 129', 257: '257 × 257', 513: '513 × 513' };
export const terrainLimits = { offset: 50_000, minSpan: 16, maxSpan: 20_000 };
const invalidForm = () => new StudioError('Choose one georeferenced elevation GeoTIFF and enter its terrain settings.');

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
  const { offset, minSpan, maxSpan } = terrainLimits;
  const cameraVersion = fields.cameraVersion || '';
  if (cameraVersion && (fields.latitude?.trim() || fields.longitude?.trim())) {
    throw new StudioError('Choose the camera origin or enter a latitude and longitude.');
  }
  const anchor = cameraVersion ? null : { latitude: number(fields.latitude, 'Latitude', -89.99, 89.99),
    longitude: number(fields.longitude, 'Longitude', -180, 180), radius: earthRadius };
  const west = number(fields.west, 'West edge', -offset, offset);
  const south = number(fields.south, 'South edge', -offset, offset);
  const span = number(fields.span, 'Tile width', minSpan, maxSpan);
  if (west + span > offset || south + span > offset) throw new StudioError('Keep all tile edges within 50 km of the origin.');
  let heightEncoding = null;
  if (fields.heightMin?.trim() || fields.heightMax?.trim()) {
    const min = number(fields.heightMin, 'Minimum heightmap elevation', -15_000, 12_000);
    const max = number(fields.heightMax, 'Maximum heightmap elevation', -15_000, 12_000);
    if (max <= min) throw new StudioError('The maximum heightmap elevation must exceed the minimum.');
    heightEncoding = { min, max };
  }
  return { title: required(fields.title, 'Terrain title', 100), anchor, cameraVersion, west, south, span,
    samples: Number(choice(fields.samples, terrainGridSizes, 'grid size')), heightEncoding,
    verticalDatum: required(fields.verticalDatum, 'Source vertical datum', 100),
    verticalOffset: number(fields.verticalOffset, 'Vertical offset', -1000, 1000),
    credit: required(fields.credit, 'Elevation credit', 200), rights: required(fields.rights, 'Elevation usage rights', 400),
    sourceUrl: sourceUrl(fields.sourceUrl) };
}

function tiff(bytes) {
  const magic = bytes.readUInt32BE(0);
  return [0x49492a00, 0x4d4d002a, 0x49492b00, 0x4d4d002b].includes(magic);
}

async function packageTerrain(path, files, receipt) {
  const archive = new ZipFile();
  archive.on('error', error => archive.outputStream.destroy(error));
  for (const [filename, filePath] of Object.entries(files)) archive.addFile(filePath, filename);
  archive.addBuffer(Buffer.from(JSON.stringify(receipt, null, 2) + '\n'), 'terrain.json');
  archive.end();
  await pipeline(archive.outputStream, createWriteStream(path, { flags: 'wx', mode: 0o600 }));
}

export function createTerrainIntake({ scratchRoot, python, blender, libraryFiles, loadCamera }) {
  if (!isAbsolute(python)) throw new Error('Set GAMEBRAIN_TERRAIN_PYTHON to the absolute path of a Python environment with Rasterio.');
  const writeScene = blenderSceneWriter(blender, sceneScript);
  const run = (args, cwd, timeout) => runFile(python, ['-I', '-B', raster, ...args],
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

  async function convert(settings, bytes, projectId, scratch) {
    const source = join(scratch, 'source.tif');
    const config = join(scratch, 'settings.json');
    const blend = join(scratch, 'terrain.blend');
    const model = join(scratch, 'terrain.glb');
    const heightmap = join(scratch, 'heightmap.png');
    const zip = join(scratch, 'terrain-kit.zip');
    const camera = settings.cameraVersion ? await cameraSettings(projectId, settings.cameraVersion, scratch) : null;
    const { anchor, ...rest } = settings;
    await Promise.all([writeFile(source, bytes, { mode: 0o600 }), writeFile(config, JSON.stringify({
      ...rest, anchor: camera?.anchor ?? anchor, camera: camera?.camera ?? null
    }), { mode: 0o600 })]);
    try {
      await run([source, config, scratch], scratch, 90_000);
    } catch (error) {
      const message = /^GameBrain Terrain: ([^\r\n]{1,270})$/mu.exec(error.stderr ?? '')?.[1];
      if (error.code === 'ENOENT') throw new StudioError('Configure Python with Rasterio on the Studio host.', 409);
      throw new StudioError(message ?? 'The elevation GeoTIFF could not be projected into the selected tile.', 422);
    }
    const receipt = JSON.parse(await readFile(join(scratch, 'terrain.json'), 'utf8'));
    const png = await readFile(heightmap);
    if (receipt.source.sha256 !== createHash('sha256').update(bytes).digest('hex') ||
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
    await packageTerrain(zip, { 'source.tif': source, 'terrain.glb': model, 'heightmap.png': heightmap }, receipt);
    return { scene: { path: blend, filename: 'terrain.blend' }, kit: { path: zip, filename: 'terrain-kit.zip' }, receipt };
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
        for (const [key, value] of form) {
          if (!keys.has(key) || form.getAll(key).length !== 1 || (key !== 'elevation' && typeof value !== 'string')) throw invalidForm();
        }
        const file = form.get('elevation');
        if (!(file instanceof File) || !/\.tiff?$/iu.test(file.name) || file.name.startsWith('.') || file.name.length > 180 ||
            /[\\/:<>"|?*\u0000-\u001f\u007f]/u.test(file.name) || file.size < 16) throw invalidForm();
        if (file.size > demByteLimit) throw new StudioError('Elevation GeoTIFFs can be up to 64 MiB per tile.', 413);
        const bytes = Buffer.from(await file.arrayBuffer());
        if (!tiff(bytes)) throw invalidForm();
        const settings = { ...terrainSettings(Object.fromEntries(form)), sourceName: file.name };
        await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
        scratch = await mkdtemp(join(scratchRoot, 'terrain-'));
        const { scene, kit, receipt } = await convert(settings, bytes, projectId, scratch);
        return await retain(settings, scene, kit, receipt);
      } finally {
        try { if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }); }
        finally { pending = false; if (!request.complete) request.resume(); }
      }
    }
  };
}
