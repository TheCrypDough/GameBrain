import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readGlbDocument } from './glb-model.mjs';
import { maxLibraryFileBytes } from './library-files.mjs';
import { regularFile } from './studio-files.mjs';

const invoke = promisify(execFile);
const script = fileURLToPath(new URL('./blender/nedo-runtime.py', import.meta.url));
export const deformationRuntimeFile = 'deformation.glb';
const maxSamples = 64;
const maxCornerSamples = 4_000_000;
export const maxNedoRuntimeBytes = 112 * 1024 * 1024;
const kitOverhead = 1024 * 1024;

function checkedMorphClip(model, receipt) {
  const targetCount = receipt.sourceFrames - 1;
  const animation = model.animations?.[0];
  const channel = animation?.channels?.[0];
  const sampler = animation?.samplers?.[channel?.sampler];
  const mesh = model.meshes?.[model.nodes?.[channel?.target?.node]?.mesh];
  const times = model.accessors?.[sampler?.input];
  const weights = model.accessors?.[sampler?.output];
  if (model.meshes?.length !== 1 || model.skins?.length || model.animations?.length !== 1 ||
      animation.name !== 'Deformation' || animation.channels.length !== 1 ||
      channel.target.path !== 'weights' || sampler?.interpolation !== 'LINEAR' ||
      times?.type !== 'SCALAR' || times.componentType !== 5126 || times.count !== receipt.sourceFrames ||
      times.min?.[0] !== 0 || !Number.isFinite(times.max?.[0]) ||
      Math.abs(times.max[0] - receipt.durationSeconds) > Math.max(1e-6, receipt.durationSeconds * 2e-7) ||
      weights?.type !== 'SCALAR' || weights.componentType !== 5126 || weights.count !== times.count * targetCount ||
      mesh?.weights?.length !== targetCount || mesh.weights.some(weight => weight !== 0) || !mesh.primitives?.length) {
    throw new Error('The glTF weights animation does not match the recorded deformation clip.');
  }
  for (const primitive of mesh.primitives) {
    const positions = model.accessors[primitive.attributes.POSITION];
    if (positions?.type !== 'VEC3' || primitive.targets?.length !== targetCount ||
        primitive.targets.some(target => {
          const delta = model.accessors[target.POSITION];
          return delta?.type !== 'VEC3' || delta.componentType !== 5126 || delta.count !== positions.count;
        })) {
      throw new Error('The glTF mesh does not match the sampled deformation targets.');
    }
  }
  return { animation: animation.name, morphTargets: targetCount, durationSeconds: times.max[0] };
}

export async function bakeNedoRuntime({ blender, scratch, blend, rollout, receipt, kitFiles }) {
  if (receipt.sourceFrames > maxSamples || receipt.triangles * 3 * (receipt.sourceFrames - 1) > maxCornerSamples) {
    return { status: 'unavailable', reason: 'clip-budget' };
  }
  const files = await Promise.all(Object.values(kitFiles).map(path => stat(path)));
  const bytes = files.reduce((total, file) => total + file.size, 0);
  const limit = Math.min(maxNedoRuntimeBytes, maxLibraryFileBytes - bytes - kitOverhead);
  if (limit <= 0) return { status: 'unavailable', reason: 'package-budget' };
  const path = join(scratch, deformationRuntimeFile);
  try {
    await invoke(blender, ['--background', '--factory-startup', '--disable-autoexec', blend,
      '--python-exit-code', '1', '--python', script, '--', rollout, path, String(limit)],
    { cwd: scratch, windowsHide: true, timeout: 120_000, maxBuffer: 512 * 1024 });
    const { handle, info } = await regularFile(path);
    try {
      if (info.size > limit) return { status: 'unavailable', reason: 'package-budget' };
      const data = checkedMorphClip(await readGlbDocument(handle, info.size), receipt);
      const digest = createHash('sha256');
      for await (const chunk of handle.createReadStream({ start: 0, autoClose: false })) digest.update(chunk);
      return { status: 'ready', file: deformationRuntimeFile, sha256: digest.digest('hex'), ...data };
    } finally { await handle.close(); }
  } catch {
    return { status: 'unavailable', reason: 'export' };
  }
}
