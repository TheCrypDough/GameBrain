import { isDeepStrictEqual } from 'node:util';
import { readGlbDocument } from './glb-model.mjs';

export const cityModelLimit = 64 * 1024 * 1024;
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const isIdentity = (value, defaults) => value === undefined ||
  (Array.isArray(value) && value.length === defaults.length && value.every((n, i) => n === defaults[i]));
const finiteBounds = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

async function meshSignatures(glb) {
  const model = await readGlbDocument(glb, glb.length);
  const nodes = model.nodes;
  const roots = model.scenes?.[model.scene ?? 0]?.nodes;
  if (!Array.isArray(nodes) || nodes.length > 4200 || !Array.isArray(roots)) throw new Error('Unexpected geographic mesh scene.');
  const meshes = [];
  const queued = [...roots];
  const visited = new Set();
  while (queued.length) {
    const index = queued.pop();
    const node = nodes[index];
    if (visited.has(index) || !node || !isIdentity(node.matrix, identity) || !isIdentity(node.translation, [0, 0, 0]) ||
        !isIdentity(node.rotation, [0, 0, 0, 1]) || !isIdentity(node.scale, [1, 1, 1])) {
      throw new Error('Geographic mesh nodes must use the original coordinate frame.');
    }
    visited.add(index);
    if (node.children) queued.push(...node.children);
    if (node.mesh === undefined) continue;
    const primitives = model.meshes?.[node.mesh]?.primitives;
    const part = primitives?.[0];
    const position = model.accessors?.[part?.attributes?.POSITION];
    const indices = model.accessors?.[part?.indices];
    const count = indices?.count;
    if (primitives?.length !== 1 || (part.mode ?? 4) !== 4 || position?.type !== 'VEC3' ||
        !Number.isSafeInteger(position.count) || position.count < 3 ||
        !finiteBounds(position.min) || !finiteBounds(position.max) || position.min.some((n, i) => n > position.max[i]) ||
        !Number.isSafeInteger(count) || count < 3 || count % 3 !== 0) throw new Error('Invalid geographic triangle mesh.');
    meshes.push({ signature: { vertices: position.count, indices: count, min: position.min, max: position.max }, position, indices });
  }
  return { meshes, views: model.bufferViews, binary: glb.subarray(28 + glb.readUInt32LE(12)) };
}

function accessorLayout(dataset, accessor, elementBytes) {
  const view = dataset.views?.[accessor.bufferView];
  const viewStart = view?.byteOffset ?? 0;
  const accessorStart = accessor.byteOffset ?? 0;
  const stride = view?.byteStride ?? elementBytes;
  const last = accessorStart + (accessor.count - 1) * stride + elementBytes;
  if (accessor.sparse || accessor.normalized || view?.buffer !== 0 ||
      ![viewStart, accessorStart, stride, view?.byteLength].every(Number.isSafeInteger) ||
      viewStart < 0 || accessorStart < 0 || stride < elementBytes || last > view.byteLength ||
      viewStart + view.byteLength > dataset.binary.length) throw new Error('Invalid geographic mesh buffer layout.');
  return { offset: viewStart + accessorStart, stride };
}

export async function terrainMeshEdges(glb, grid, visitVertex) {
  const dataset = await meshSignatures(glb);
  const [{ position, signature }] = dataset.meshes;
  if (dataset.meshes.length !== 1 || position.componentType !== 5126 ||
      signature.vertices < grid.rows * grid.columns || signature.indices !== 6 * (grid.rows - 1) * (grid.columns - 1)) {
    throw new Error('Invalid terrain grid geometry.');
  }
  const { offset, stride } = accessorLayout(dataset, position, 12);
  const edges = { west: Array(grid.rows).fill(NaN), east: Array(grid.rows).fill(NaN),
    north: Array(grid.columns).fill(NaN), south: Array(grid.columns).fill(NaN) };
  const step = grid.metersPerSample;
  const tolerance = 0.005;
  function retain(edge, index, value) {
    if (Number.isFinite(edge[index]) && Math.abs(edge[index] - value) > tolerance) throw new Error('Conflicting terrain edge vertices.');
    edge[index] = value;
  }
  for (let vertex = 0; vertex < position.count; vertex++) {
    const at = offset + vertex * stride;
    const east = dataset.binary.readFloatLE(at);
    const height = dataset.binary.readFloatLE(at + 4);
    const north = -dataset.binary.readFloatLE(at + 8);
    const col = Math.round((east - grid.westMeters) / step);
    const row = Math.round((grid.northMeters - north) / step);
    if (![east, height, north].every(Number.isFinite) || row < 0 || row >= grid.rows || col < 0 || col >= grid.columns ||
        Math.abs(east - grid.westMeters - col * step) > tolerance ||
        Math.abs(grid.northMeters - north - row * step) > tolerance) throw new Error('Terrain mesh leaves its saved grid.');
    if (col === 0) retain(edges.west, row, height);
    if (col === grid.columns - 1) retain(edges.east, row, height);
    if (row === 0) retain(edges.north, col, height);
    if (row === grid.rows - 1) retain(edges.south, col, height);
    visitVertex?.(row, col, east, height, -north);
  }
  if (Object.values(edges).some(edge => !edge.every(Number.isFinite))) throw new Error('A terrain mesh edge is incomplete.');
  return edges;
}

function meshPoint(dataset, mesh) {
  const { binary } = dataset;
  const { position, indices } = mesh;
  const indexBytes = { 5121: 1, 5123: 2, 5125: 4 }[indices.componentType];
  if (position.componentType !== 5126 || indices.type !== 'SCALAR' || !indexBytes) throw new Error('Invalid building vertex or index type.');
  const indexLayout = accessorLayout(dataset, indices, indexBytes);
  const vertices = accessorLayout(dataset, position, 12);
  return i => {
    const at = indexLayout.offset + i * indexLayout.stride;
    const index = binary.readUIntLE(at, indexBytes);
    if (index >= position.count) throw new Error('Invalid building mesh index.');
    const offset = vertices.offset + index * vertices.stride;
    const x = binary.readFloatLE(offset);
    const y = binary.readFloatLE(offset + 4);
    const z = binary.readFloatLE(offset + 8);
    if (![x, y, z].every(Number.isFinite)) throw new Error('Invalid building vertex.');
    return [x, -z, y];
  };
}

// Verified district kits store terrain and facades together for a single
// tile, and buildings separately for a region. Keep their exact triangles.
export async function districtTriangles(glb, terrainMesh, visit) {
  const dataset = await meshSignatures(glb);
  for (const mesh of dataset.meshes) {
    if (terrainMesh && isDeepStrictEqual(mesh.signature, terrainMesh)) continue;
    const point = meshPoint(dataset, mesh);
    for (let i = 0; i < mesh.indices.count; i += 3) visit(point(i), point(i+1), point(i+2));
  }
}

export async function streetTriangles(glb, visit) {
  const dataset = await meshSignatures(glb);
  if (dataset.meshes.length !== 1) throw new Error('Invalid street mesh.');
  const [mesh] = dataset.meshes;
  const point = meshPoint(dataset, mesh);
  for (let i = 0; i < mesh.indices.count; i += 3) visit(point(i), point(i + 1), point(i + 2));
}

function buildingFootprint(dataset, mesh) {
  const { indices, signature: { min, max } } = mesh;
  const roof = max[1];
  const footprint = [];
  const vertex = meshPoint(dataset, mesh);
  function point(i) {
    const [x, north, y] = vertex(i);
    return y >= roof - 0.005 ? [x, north] : null;
  }
  for (let i = 0; i < indices.count; i += 3) {
    const a = point(i);
    const b = point(i + 1);
    const c = point(i + 2);
    if (!a || !b || !c || Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-8) continue;
    const east = [a[0], b[0], c[0]];
    const north = [a[1], b[1], c[1]];
    footprint.push({ west: Math.min(...east), east: Math.max(...east), south: Math.min(...north), north: Math.max(...north),
      axes: [[a, b], [b, c], [c, a]].map(([from, to]) => {
        const x = to[1] - from[1];
        const y = from[0] - to[0];
        const projections = [a, b, c].map(([e, n]) => e * x + n * y);
        return { x, y, low: Math.min(...projections), high: Math.max(...projections) };
      }) });
  }
  if (!footprint.length) throw new Error('The district building has no roof triangles.');
  return { west: min[0], east: max[0], south: -max[2], north: -min[2], base: min[1], roof, footprint };
}

export async function districtGeometry(terrainGlb, districtGlb, placed) {
  const [terrain, district] = await Promise.all([meshSignatures(terrainGlb), meshSignatures(districtGlb)]);
  if (terrain.meshes.length !== 1 || district.meshes.length !== placed + 1) throw new Error('The district mesh count does not match its receipt.');
  const terrainMesh = terrain.meshes[0].signature;
  const terrainMatches = district.meshes.filter(mesh => isDeepStrictEqual(mesh.signature, terrainMesh));
  if (terrainMatches.length !== 1) throw new Error('The original terrain mesh could not be uniquely identified in the district.');
  const buildings = district.meshes.filter(mesh => mesh !== terrainMatches[0]).map(mesh => buildingFootprint(district, mesh));
  return { terrainMesh, buildings };
}

export async function buildingChunkGeometry(glb, expected, terrainMesh) {
  const dataset = await meshSignatures(glb);
  const meshes = terrainMesh ? dataset.meshes.filter(mesh => !isDeepStrictEqual(mesh.signature, terrainMesh)) : dataset.meshes;
  if (meshes.length !== expected || dataset.meshes.length !== expected + (terrainMesh ? 1 : 0)) {
    throw new Error('The city chunk mesh count does not match its receipt.');
  }
  const buildings = meshes.map(mesh => buildingFootprint(dataset, mesh));
  return { buildings, bounds: { westMeters: Math.min(...buildings.map(box => box.west)), eastMeters: Math.max(...buildings.map(box => box.east)),
    southMeters: Math.min(...buildings.map(box => box.south)), northMeters: Math.max(...buildings.map(box => box.north)) } };
}

export function insideBuilding(buildings, east, north, width = 0, length = width) {
  const intersectsBounds = bounds => east + width >= bounds.west && east - width <= bounds.east &&
    north + length >= bounds.south && north - length <= bounds.north;
  return buildings.some(building => intersectsBounds(building) && building.footprint.some(triangle =>
    intersectsBounds(triangle) && triangle.axes.every(({ x, y, low, high }) => {
      const center = x * east + y * north;
      const extent = Math.abs(x) * width + Math.abs(y) * length;
      return center + extent >= low && center - extent <= high;
    })));
}
