import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';

const helper = fileURLToPath(new URL('./blender/export-model.py', import.meta.url));
const execute = promisify(execFile);
const jsonType = 0x4e4f534a;
const binType = 0x004e4942;
const maxJsonBytes = 16 * 1024 * 1024;
export const blenderModelSpecialist = { id: 'gamebrain-blender-model', name: 'Blender Build Specialist', actions: ['build'] };

async function readSection(handle, size, at) {
  const bytes = Buffer.alloc(size);
  if ((await handle.read(bytes, 0, size, at)).bytesRead !== size) throw new Error('Blender exported an incomplete GLB.');
  return bytes;
}

async function inspectModel(handle, size) {
  const header = await readSection(handle, 20, 0);
  const jsonBytes = header.readUInt32LE(12);
  const binStart = 20 + jsonBytes;
  if (header.toString('ascii', 0, 4) !== 'glTF' || header.readUInt32LE(4) !== 2 || header.readUInt32LE(8) !== size
    || header.readUInt32LE(16) !== jsonType || jsonBytes > maxJsonBytes || jsonBytes % 4 !== 0 || binStart + 8 >= size) {
    throw new Error('Expected a complete glTF 2.0 binary model from Blender.');
  }
  const bin = await readSection(handle, 8, binStart);
  const bytes = bin.readUInt32LE(0);
  const model = JSON.parse((await readSection(handle, jsonBytes, 20)).toString('utf8'));
  if (bin.readUInt32LE(4) !== binType || bytes % 4 !== 0 || binStart + 8 + bytes !== size || model.asset?.version !== '2.0'
      || model.buffers?.length !== 1 || model.buffers[0].uri !== undefined || !Number.isSafeInteger(model.buffers[0].byteLength)
      || model.buffers[0].byteLength > bytes || bytes - model.buffers[0].byteLength > 3
      || model.images?.some(image => image.uri !== undefined || !model.bufferViews?.[image.bufferView])) {
    throw new Error('The GLB geometry and textures must be embedded in one binary model.');
  }
  let triangles = 0;
  const meshes = model.meshes ?? [];
  for (const mesh of meshes) {
    for (const primitive of mesh.primitives) {
      if ((primitive.mode ?? 4) !== 4) continue;
      const position = model.accessors?.[primitive.attributes.POSITION];
      const corners = primitive.indices === undefined ? position?.count : model.accessors?.[primitive.indices]?.count;
      if (position?.type !== 'VEC3' || !Number.isSafeInteger(corners) || corners <= 0 || corners % 3 !== 0) {
        throw new Error('The GLB has an invalid triangle mesh.');
      }
      triangles += corners / 3;
    }
  }
  if (!triangles) throw new Error('The selected model did not export any triangle geometry.');
  return { meshes: meshes.length, triangles, materials: model.materials?.length ?? 0,
    images: model.images?.length ?? 0, skins: model.skins?.length ?? 0, animations: model.animations?.length ?? 0 };
}

export function createBlenderModelRunner({ jobs, scratchRoot, libraryFiles, loadSource, executable }) {
  if (executable !== 'blender' && !isAbsolute(executable)) {
    throw new Error('Set GAMEBRAIN_BLENDER to blender on PATH or the absolute path to the native executable.');
  }
  const run = (args, timeout, cwd) => execute(executable, args, { timeout, cwd, maxBuffer: 2 * 1024 * 1024, windowsHide: true });

  async function perform(job) {
    const { projectId, source, title, scene, collection, animations } = job.input.blenderModel;
    const pinned = loadSource(projectId, source.version_id);
    if (pinned.sha256 !== source.sha256 || pinned.size !== source.size) throw new Error('The approved Blender source changed.');
    await mkdir(scratchRoot, { recursive: true, mode: 0o700 });
    const scratch = await mkdtemp(join(scratchRoot, 'model-'));
    try {
      await libraryFiles.stageBlender(source, join(scratch, 'source.blend'));
      const request = join(scratch, 'request.json');
      await writeFile(request, JSON.stringify({ scene, collection, animations }), { mode: 0o600 });
      await run(['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
        '--python', helper, '--', request], 180_000, scratch);
      const receipt = JSON.parse(await readFile(join(scratch, 'model.json'), 'utf8'));
      const { snapshot, counts } = await libraryFiles.retainBlenderModel(join(scratch, 'model.glb'), inspectModel);
      const count = `${counts.meshes} ${counts.meshes === 1 ? 'mesh' : 'meshes'} and ${counts.triangles} ${counts.triangles === 1 ? 'triangle' : 'triangles'}`;
      return { status: 'completed', answer: `Exported ${receipt.scene} · ${receipt.collection} from Blender ${receipt.version}. The GLB contains ${count}.`,
        data: { title, source, snapshot, blender: { ...receipt, ...counts } } };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }

  return {
    ...createLocalWorker({ jobs, perform }),
    async ready() {
      const { stdout } = await run(['--version'], 9000);
      return /^Blender \d+\.\d+/mu.test(stdout);
    }
  };
}
