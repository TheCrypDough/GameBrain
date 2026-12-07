const jsonType = 0x4e4f534a;
const binType = 0x004e4942;
const maxJsonBytes = 16 * 1024 * 1024;

export function encodeGlbDocument(model, binary) {
  const json = Buffer.from(JSON.stringify(model));
  const paddedJson = Buffer.alloc(Math.ceil(json.length / 4) * 4, 0x20);
  json.copy(paddedJson);
  const padding = (4 - binary.length % 4) % 4;
  const total = 28 + paddedJson.length + binary.length + padding;
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  header.writeUInt32LE(paddedJson.length, 12);
  header.writeUInt32LE(jsonType, 16);
  const chunk = Buffer.alloc(8);
  chunk.writeUInt32LE(binary.length + padding);
  chunk.writeUInt32LE(binType, 4);
  return Buffer.concat([header, paddedJson, chunk, binary, Buffer.alloc(padding)], total);
}

async function readSection(handle, size, at) {
  if (Buffer.isBuffer(handle)) {
    if (at + size > handle.length) throw new Error('The GLB file is incomplete.');
    return handle.subarray(at, at + size);
  }
  const bytes = Buffer.alloc(size);
  if ((await handle.read(bytes, 0, size, at)).bytesRead !== size) throw new Error('The GLB file is incomplete.');
  return bytes;
}

export async function readGlbDocument(handle, size) {
  const header = await readSection(handle, 20, 0);
  const jsonBytes = header.readUInt32LE(12);
  const binStart = 20 + jsonBytes;
  if (header.toString('ascii', 0, 4) !== 'glTF' || header.readUInt32LE(4) !== 2 || header.readUInt32LE(8) !== size
    || header.readUInt32LE(16) !== jsonType || jsonBytes > maxJsonBytes || jsonBytes % 4 !== 0 || binStart + 8 >= size) {
    throw new Error('Expected a complete glTF 2.0 binary model.');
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
  return model;
}

export async function inspectGlb(handle, size, expectedMotion) {
  const model = await readGlbDocument(handle, size);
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
  if (!triangles) throw new Error('The model does not contain triangle geometry.');
  if (expectedMotion) {
    const takes = model.animations ?? [];
    if (!model.skins?.length || takes.length !== 1 || takes[0].name !== expectedMotion.name ||
        !takes[0].channels?.some(channel => ['rotation', 'translation'].includes(channel.target?.path))) {
      throw new Error('The GLB must contain the retargeted armature animation and its skin.');
    }
    const inputs = takes[0].samplers.map(sampler => model.accessors[sampler.input]);
    const end = Math.max(...inputs.map(input => input?.max?.[0]));
    const start = Math.min(...inputs.map(input => input?.min?.[0]));
    if (!Number.isFinite(start) || !Number.isFinite(end) || Math.abs(start) > 1e-6 ||
        Math.abs(end - expectedMotion.duration) > Math.max(1e-6, expectedMotion.duration * 2e-6)) {
      throw new Error('The GLB animation timing does not match the approved motion clip.');
    }
  }
  return { meshes: meshes.length, triangles, materials: model.materials?.length ?? 0,
    images: model.images?.length ?? 0, skins: model.skins?.length ?? 0, animations: model.animations?.length ?? 0 };
}
