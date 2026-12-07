import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readGlbDocument } from './glb-model.mjs';
import { nedoSurfaceLimit } from './nedo-intake.mjs';
import { StudioError } from './studio-fields.mjs';

const invoke = promisify(execFile);
const script = fileURLToPath(new URL('./blender/prepare-nedo.py', import.meta.url));
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const digest = value => createHash('sha256').update(value).digest('hex');
export const preparedNedoRecipe = 'library-garment';
export const preparedNedoFiles = ['config.yaml', 'garment.glb', 'plan.yaml', 'sequence/body.npz', 'sequence/garment.npz'];

function integer(value, low, high, label) {
  if ((typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/u.test(value))) ||
      !Number.isSafeInteger(Number(value)) || Number(value) < low || Number(value) > high) {
    throw new StudioError(label + ' must be a whole number from ' + low + ' to ' + high + '.');
  }
  return Number(value);
}

export function nedoAssetSettings(fields) {
  const garmentVersion = fields.garmentVersion;
  const colliderVersion = fields.colliderVersion;
  if (!uuid.test(garmentVersion ?? '') || !uuid.test(colliderVersion ?? '') || garmentVersion === colliderVersion) {
    throw new StudioError('Choose separate pinned garment and animated collider versions.');
  }
  return {
    garmentVersion, colliderVersion,
    firstFrame: integer(fields.firstFrame, 0, 108_000, 'Start frame'),
    frames: integer(fields.frames, 1, 120, 'Frame intervals'),
    anchor: integer(fields.anchor, 0, 20, 'Upper attachment band')
  };
}

function modelInfo(model, role) {
  const meshes = model.meshes ?? [];
  const clips = model.animations ?? [];
  const primitives = meshes.flatMap(mesh => mesh.primitives);
  if (!primitives.length || primitives.length > 100) throw new Error('Invalid input mesh');
  const triangles = primitives.reduce((sum, part) => {
    const vertices = model.accessors[part.attributes.POSITION];
    const corners = part.indices === undefined ? vertices?.count : model.accessors[part.indices]?.count;
    if (vertices?.type !== 'VEC3' || (part.mode ?? 4) !== 4 || !Number.isSafeInteger(corners) || corners < 3 || corners % 3) {
      throw new Error('The input is not triangle geometry.');
    }
    if (role === 'garment' && (part.targets?.length || !model.materials?.[part.material] || part.attributes.TEXCOORD_0 === undefined)) {
      throw new Error('The garment needs materials, UVs and a static pose.');
    }
    return sum + corners / 3;
  }, 0);
  if (triangles > 80_000) throw new Error('The input has too many triangles.');
  if (role === 'garment') {
    if (clips.length || model.skins?.length) throw new Error('The garment must be static.');
    return {};
  }
  if (clips.length !== 1 || !clips[0].channels?.length || !clips[0].samplers?.length) {
    throw new Error('The collider needs one animation.');
  }
  const ranges = clips[0].samplers.map(sampler => {
    const time = model.accessors[sampler.input];
    if (time?.type !== 'SCALAR' || time.componentType !== 5126 || !Number.isFinite(time.max?.[0]) ||
        !Number.isFinite(time.min?.[0]) || time.min[0] < 0 || time.max[0] < time.min[0]) throw new Error('Invalid animation times.');
    return [time.min[0], time.max[0]];
  });
  const start = Math.min(...ranges.map(([first]) => first));
  const end = Math.max(...ranges.map(([, last]) => last));
  if (end <= start) throw new Error('The animation is empty.');
  return { start, end };
}

export function createNedoAssetPreparation({ blender, library, libraryFiles }) {
  if (blender !== 'blender' && !isAbsolute(blender)) throw new Error('Configure the native Blender executable.');

  function pinned(projectId, versionId) {
    const row = library.browserAsset(projectId, versionId);
    if (!/\.glb$/iu.test(row.filename) || row.size > nedoSurfaceLimit) {
      throw new StudioError('Choose a pinned GLB up to 64 MiB for each source.', 409);
    }
    return { id: row.version_id, title: row.title, filename: row.filename, sha256: row.sha256,
      size: row.size, credit: row.credit, rights: row.rights };
  }

  async function describe(version, role) {
    return libraryFiles.withVerifiedVersion(version, async (handle, info) => {
      try {
        return { ...version, ...modelInfo(await readGlbDocument(handle, info.size), role) };
      } catch {
        throw new StudioError(role === 'garment'
          ? 'Use a static, posed garment GLB with UVs, materials and up to 80,000 triangles.'
          : 'Use a collider GLB with one animation and up to 80,000 triangles.', 422);
      }
    });
  }

  async function review(projectId, fields) {
    const settings = nedoAssetSettings(fields);
    const garment = pinned(projectId, settings.garmentVersion);
    const collider = pinned(projectId, settings.colliderVersion);
    const [body] = await Promise.all([describe(collider, 'collider'), describe(garment, 'garment')]);
    if (settings.firstFrame / 30 < body.start - 1e-6 || (settings.firstFrame + settings.frames) / 30 > body.end + 1e-6) {
      throw new StudioError('Choose a 30-fps sample range within the collider animation.', 422);
    }
    return { ...settings, garment, collider, preparer: digest(await readFile(script)) };
  }

  return {
    review, pinned,
    async prepare(scratch, recipe, context) {
      await mkdir(join(recipe, 'sequence'), { recursive: true, mode: 0o700 });
      const cloth = join(recipe, 'garment.glb');
      const body = join(scratch, 'collider.glb');
      for (const [asset, path] of [[context.garment, cloth], [context.collider, body]]) {
        await libraryFiles.stageBrowserAsset({ ...asset, version_id: asset.id }, path);
      }
      const spec = join(scratch, 'prepare.json');
      const bridge = join(scratch, 'prepare-nedo.py');
      const code = await readFile(script);
      if (digest(code) !== context.preparer) throw new StudioError('The garment preparation script changed after review.', 409);
      await writeFile(bridge, code, { flag: 'wx', mode: 0o600 });
      await writeFile(spec, JSON.stringify({ firstFrame: context.firstFrame, frames: context.frames, anchor: context.anchor }));
      try {
        const { stdout } = await invoke(blender, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
          '--python', bridge, '--', spec, cloth, body, join(recipe, 'sequence')], {
          cwd: scratch, windowsHide: true, timeout: 120_000, maxBuffer: 512 * 1024
        });
        const line = /^GameBrain garment: (.+)$/mu.exec(stdout)?.[1];
        const result = JSON.parse(line ?? '');
        if (result.frames !== context.frames + 1 || !Number.isSafeInteger(result.attachments)) throw new Error('Missing garment receipt.');
        return result;
      } catch (error) {
        const detail = /^GameBrain garment input: ([^\r\n]{1,240})$/mu.exec(error.stderr ?? '')?.[1];
        throw new StudioError(detail ?? 'Blender could not prepare the reviewed garment and animated collider.', 422);
      }
    }
  };
}
