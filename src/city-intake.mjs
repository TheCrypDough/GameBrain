import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { blenderSceneWriter } from './blender-scene.mjs';
import { packageGeographicKit } from './geographic-kit.mjs';
import { inspectGlb } from './glb-model.mjs';
import { readMultipartForm } from './multipart-form.mjs';
import { regularFile } from './studio-files.mjs';
import { required, StudioError } from './studio-fields.mjs';

const compiler = fileURLToPath(new URL('./city-footprints.py', import.meta.url));
const sceneScript = fileURLToPath(new URL('./blender/import-city.py', import.meta.url));
const runFile = promisify(execFile);
const footprintLimit = 24 * 1024 * 1024;
const keys = new Set(['footprints', 'title', 'terrainVersion', 'sourceRelease', 'sourceUrl', 'credit', 'rights', 'floorHeight', 'fallbackHeight']);
const invalid = () => new StudioError('Choose one GeoJSON building footprint file and a pinned terrain tile.');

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
  if (!/^[a-f0-9-]{36}$/u.test(terrainVersion ?? '')) throw invalid();
  return { title: required(fields.title, 'District title', 100), terrainVersion, sourceRelease, sourceUrl: url?.href ?? '',
    credit: required(fields.credit, 'Footprint credit', 200), rights: required(fields.rights, 'Footprint usage rights', 400),
    floorHeight: height(fields.floorHeight, 'Typical floor height', 2, 8),
    fallbackHeight: height(fields.fallbackHeight, 'Unspecified building height', 2, 100) };
}

export function createCityIntake({ scratchRoot, python, blender, libraryFiles, loadTerrain }) {
  if (!isAbsolute(python)) throw new Error('Set the city Python environment to an absolute path.');
  const writeScene = blenderSceneWriter(blender, sceneScript);
  const run = (args, cwd, timeout) => runFile(python, ['-I', '-B', compiler, ...args],
    { cwd, timeout, windowsHide: true, maxBuffer: 256 * 1024 });
  let busy = false;
  let readiness;

  async function convert(input, bytes, projectId, scratch) {
    const terrain = loadTerrain(projectId, input.terrainVersion);
    const source = join(scratch, 'footprints.geojson');
    const terrainPath = join(scratch, 'terrain.blend');
    const settings = join(scratch, 'settings.json');
    const plan = join(scratch, 'buildings.json');
    const scene = join(scratch, 'city.blend');
    const model = join(scratch, 'district.glb');
    const manifest = join(scratch, 'city.json');
    const kit = join(scratch, 'city-kit.zip');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const config = { schema: 1, title: input.title, anchor: terrain.receipt.anchor, axisOrderGlb: ['east', 'up', 'south'],
      floorHeight: input.floorHeight, fallbackHeight: input.fallbackHeight,
      source: { filename: input.filename, sha256, url: input.sourceUrl, release: input.sourceRelease,
        credit: input.credit, rights: input.rights },
      terrain: { ...terrain.receipt, sceneVersion: terrain.id, sceneAsset: terrain.asset_id, sceneSha256: terrain.sha256,
        kitVersion: terrain.kit_version, kitAsset: terrain.kit_asset } };
    await Promise.all([writeFile(source, bytes, { mode: 0o600 }), writeFile(settings, JSON.stringify(config), { mode: 0o600 }),
      libraryFiles.stageBlender({ ...terrain, version_id: terrain.id }, terrainPath)]);
    try {
      await run([source, settings, plan], scratch, 60_000);
    } catch (error) {
      const message = /^GameBrain City: ([^\r\n]{1,270})$/mu.exec(error.stderr ?? '')?.[1];
      throw new StudioError(message ?? 'Shapely could not prepare the geographic building footprints.', 422);
    }
    let receipt;
    try {
      await writeScene(scratch, scene, [terrainPath, plan, settings, scene, model, manifest]);
      receipt = JSON.parse(await readFile(manifest, 'utf8'));
      const { placed, triangles } = receipt.summary;
      if (receipt.source.sha256 !== sha256 || receipt.terrain.sceneSha256 !== terrain.sha256 ||
          !Number.isSafeInteger(placed) || placed < 1 || !Number.isSafeInteger(triangles) || triangles < 1 ||
          receipt.buildings.length !== placed) throw new Error('The district receipt does not match its sources.');
      const { handle, info } = await regularFile(model);
      try {
        const glb = await inspectGlb(handle, info.size);
        if (glb.meshes !== placed + 1 || glb.triangles !== triangles) throw new Error('The district meshes changed during export.');
      } finally { await handle.close(); }
    } catch (error) {
      const message = /^GameBrain City: ([^\r\n]{1,270})$/mu.exec(error.stderr ?? '')?.[1];
      throw new StudioError(message ?? 'Blender did not produce the expected city district scene and GLB.', 422);
    }
    await packageGeographicKit(kit, { 'district.glb': model, 'footprints.geojson': source }, 'city.json', receipt);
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
        for (const [key, value] of form) {
          if (!keys.has(key) || form.getAll(key).length !== 1 || (key !== 'footprints' && typeof value !== 'string')) throw invalid();
        }
        const file = form.get('footprints');
        if (!(file instanceof File) || !/\.(geojson|json)$/iu.test(file.name) || file.name.startsWith('.') ||
            file.name.length > 180 || /[\\/:<>"|?*\u0000-\u001f\u007f]/u.test(file.name) || !file.size) throw invalid();
        if (file.size > footprintLimit) throw new StudioError('Building footprint GeoJSON can be up to 24 MiB.', 413);
        const input = { ...citySettings(Object.fromEntries(form)), filename: file.name };
        const bytes = Buffer.from(await file.arrayBuffer());
        await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
        scratch = await mkdtemp(join(scratchRoot, 'city-'));
        const { scene, kit, receipt } = await convert(input, bytes, projectId, scratch);
        return await retain(input, scene, kit, receipt);
      } finally {
        try { if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }); }
        finally { busy = false; if (!request.complete) request.resume(); }
      }
    }
  };
}
