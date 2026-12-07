import { Vector3 } from 'three';
import yauzl from 'yauzl';

const clothLimit = 2500;
const bodyLimit = 3500;
const frameLimit = 121;
export const liveFittingFiles = [
  ['garment.glb', 64 * 1024 ** 2],
  ['sequence/garment.npz', 512 * 1024],
  ['sequence/body.npz', 6 * 1024 ** 2]
];

export function liveFittingInputs(generation) {
  const { garmentVertices, colliderVertices, attachments } = generation?.preparation ?? {};
  if (!generation?.assets || garmentVertices > clothLimit || colliderVertices > bodyLimit || attachments < 3 ||
      ![garmentVertices, colliderVertices, attachments].every(value => Number.isSafeInteger(value) && value >= 3)) return null;
  const files = liveFittingFiles.map(([name, limit]) => generation.preparedFiles?.find(file => file.path === name &&
    Number.isSafeInteger(file.size) && file.size > 0 && file.size <= limit && /^[0-9a-f]{64}$/u.test(file.sha256)));
  return files.every(Boolean) ? files : null;
}

const invalid = () => new Error('Invalid live fitting geometry or motion.');
const arrayReaders = {
  '<i8': [8, (buffer, offset) => Number(buffer.readBigInt64LE(offset))],
  '<f4': [4, (buffer, offset) => buffer.readFloatLE(offset)],
  '<f8': [8, (buffer, offset) => buffer.readDoubleLE(offset)]
};

function numpyArray(bytes, type, dimensions) {
  if (bytes.length < 10 || bytes[0] !== 0x93 || bytes.toString('ascii', 1, 6) !== 'NUMPY' || bytes.readUInt16LE(6) !== 1) throw invalid();
  const offset = bytes.readUInt16LE(8) + 10;
  const header = bytes.toString('ascii', 10, offset).match(
    /^\{'descr': '([<>][if]\d)', 'fortran_order': False, 'shape': \((\d+(?:, \d+)*,?)\), \}\s*$/u);
  if (!header || header[1] !== type || offset > 1024) throw invalid();
  const shape = header[2].match(/\d+/gu).map(Number);
  if (shape.length !== dimensions.length || shape.some((size, i) => size < 1 || size > dimensions[i])) throw invalid();
  const elements = shape.reduce((total, size) => total * size, 1);
  const [width, read] = arrayReaders[type];
  if (offset + elements * width !== bytes.length) throw invalid();
  return { shape, values: Array.from({ length: elements }, (_, i) => {
    const value = read(bytes, offset + i * width);
    if (!Number.isFinite(value) || (type === '<i8' && !Number.isSafeInteger(value))) throw invalid();
    return value;
  }) };
}

async function numpyArchive(bytes, specs, allowedExtra = []) {
  const archive = await yauzl.fromBufferPromise(bytes, { strictFileNames: true });
  const entries = new Map();
  try {
    if (archive.entryCount !== specs.length + allowedExtra.length) throw invalid();
    for await (const entry of archive.eachEntry()) {
      const spec = specs.find(([key]) => entry.fileName === key + '.npy');
      if (!spec && !allowedExtra.some(key => entry.fileName === key + '.npy')) throw invalid();
      if (entries.has(entry.fileName) || entry.uncompressedSize > bytes.length) throw invalid();
      let data;
      if (spec) {
        const chunks = [];
        for await (const chunk of await archive.openReadStreamPromise(entry)) chunks.push(chunk);
        data = numpyArray(Buffer.concat(chunks), spec[1], spec[2]);
      }
      entries.set(entry.fileName, data);
    }
    return specs.map(([key]) => {
      const result = entries.get(key + '.npy');
      if (!result) throw invalid();
      return result;
    });
  } finally { archive.close(); }
}

function triples({ shape, values }) {
  if (shape.at(-1) !== 3) throw invalid();
  return Array.from({ length: values.length / 3 }, (_, i) => values.slice(i * 3, i * 3 + 3));
}

function triangles(array, count) {
  const faces = triples(array);
  if (faces.some(face => new Set(face).size !== 3 || face.some(i => i < 0 || i >= count))) throw invalid();
  return faces;
}

function clothConstraints(positions, triangles) {
  const points = positions.map(values => new Vector3(...values));
  const area = positions.map(() => 0);
  const edges = new Map(), links = [];
  const distance = (a, b) => points[a].distanceTo(points[b]);
  const side = new Vector3(), cross = new Vector3();
  for (const face of triangles) {
    const [a, b, c] = face.map(i => points[i]);
    const share = cross.subVectors(b, a).cross(side.subVectors(c, a)).length() / 6;
    if (share < 1e-12) throw invalid();
    for (let i = 0; i < 3; i++) {
      const vertex = face[i], adjacent = face[(i + 1) % 3], opposite = face[(i + 2) % 3];
      area[vertex] += share;
      const edge = Math.min(vertex, adjacent) * positions.length + Math.max(vertex, adjacent);
      if (edges.has(edge)) {
        const neighbor = edges.get(edge);
        const length = distance(opposite, neighbor);
        if (length > 1e-7) links.push([opposite, neighbor, length, .005]);
      } else {
        edges.set(edge, opposite);
        links.push([vertex, adjacent, distance(vertex, adjacent), .000004]);
      }
    }
  }
  if (area.some(value => !value)) throw invalid();
  return { area, links };
}

export async function liveFittingData(garment, body, preparation) {
  const [cloth, faces, anchorIds, surfaceIds, weights, offsets] = await numpyArchive(garment, [
    ['cloth_positions', '<f4', [clothLimit, 3]], ['triangles', '<i8', [clothLimit * 3, 3]],
    ['cloth_vertex_ids', '<i8', [clothLimit]], ['body_vertex_ids', '<i8', [clothLimit, 3]],
    ['barycentric', '<f4', [clothLimit, 3]], ['local_offset', '<f4', [clothLimit, 3]]
  ], ['rest', 'component_id', 'cloth_velocities']);
  const [motion, bodyFaces, time] = await numpyArchive(body, [
    ['vertices', '<f4', [frameLimit, bodyLimit, 3]], ['body_triangles', '<i8', [bodyLimit * 3, 3]],
    ['timestamps', '<f8', [frameLimit]]
  ]);
  const [frames, bodyVertices, axes] = motion.shape;
  const positions = triples(cloth);
  const clothFaces = triangles(faces, positions.length);
  const proxyFaces = triangles(bodyFaces, bodyVertices);
  const count = anchorIds.values.length;
  if (frames < 2 || axes !== 3 || positions.length !== preparation.garmentVertices || bodyVertices !== preparation.colliderVertices ||
      count !== preparation.attachments || count >= positions.length || new Set(anchorIds.values).size !== count ||
      anchorIds.values.some(i => i < 0 || i >= positions.length) || [surfaceIds, weights, offsets].some(field => field.shape[0] !== count) ||
      time.values.length !== frames || time.values.some((seconds, i) => Math.abs(seconds - i / 30) > 1e-8) ||
      [cloth, motion].some(array => array.values.some(value => Math.abs(value) > 100))) throw invalid();
  const anchorFaces = triangles(surfaceIds, bodyVertices);
  const anchorWeights = triples(weights), anchorOffsets = triples(offsets);
  const faceKeys = new Set(proxyFaces.map(face => face.join(',')));
  const anchors = anchorIds.values.map((point, i) => {
    const face = anchorFaces[i], weight = anchorWeights[i], offset = anchorOffsets[i];
    if (!faceKeys.has(face.join(',')) || weight.some(value => value < -.001 || value > 1.001) ||
        Math.abs(weight.reduce((sum, value) => sum + value, 0) - 1) > .001 || Math.hypot(...offset) > .251) throw invalid();
    return { point, face, weight, offset };
  });
  const binary = Buffer.alloc(motion.values.length * 4);
  motion.values.forEach((value, i) => binary.writeFloatLE(value, i * 4));
  return { binary, model: { schema: 1, positions, triangles: clothFaces, ...clothConstraints(positions, clothFaces),
    body: { frames, vertices: bodyVertices, fps: 30, triangles: proxyFaces }, anchors,
    fabric: { density: .24, absorption: .65, wetGain: .72 } } };
}
