import { BufferAttribute, BufferGeometry } from 'three';
import { encodeGlbDocument } from './glb-model.mjs';

export const overviewFilename = 'terrain-overview.glb';

export function overviewGrid(grid) {
  const width = grid.columns;
  const side = width - 1;
  const stride = side / 16;
  const lookup = new Map();
  const points = [];
  const triangles = [];

  function point(row, column) {
    const key = row * width + column;
    if (!lookup.has(key)) {
      lookup.set(key, points.length);
      points.push(null);
    }
    return lookup.get(key);
  }

  for (let row = 0; row < side; row += stride) {
    for (let col = 0; col < side; col += stride) {
      const bottom = row + stride;
      const right = col + stride;
      if (row && col && bottom < side && right < side) {
        const northWest = point(row, col), southWest = point(bottom, col);
        const northEast = point(row, right), southEast = point(bottom, right);
        triangles.push(northWest, southWest, southEast, northWest, southEast, northEast);
        continue;
      }
      // Retain every original perimeter sample. The coarse interior can meet a full-detail neighbor without a skirt.
      const edge = [];
      for (let x = col; x < right; x += row === 0 ? 1 : stride) edge.push(point(row, x));
      for (let y = row; y < bottom; y += right === side ? 1 : stride) edge.push(point(y, right));
      for (let x = right; x > col; x -= bottom === side ? 1 : stride) edge.push(point(bottom, x));
      for (let y = bottom; y > row; y -= col === 0 ? 1 : stride) edge.push(point(y, col));
      const centre = point(row + stride / 2, col + stride / 2);
      for (let i = 0; i < edge.length; i++) triangles.push(centre, edge[(i + 1) % edge.length], edge[i]);
    }
  }

  return {
    visit(row, col, x, y, z) {
      const key = lookup.get(row * width + col);
      if (key !== undefined && points[key] === null) points[key] = [x, y, z];
    },
    mesh() {
      if (points.includes(null)) throw new Error('A landscape overview sample is missing from its terrain grid.');
      return { points, triangles };
    }
  };
}

export function landscapeOverview(details) {
  const chunks = [];
  const bufferViews = [], accessors = [], meshes = [], nodes = [], tiles = [];
  let offset = 0;
  function accessor(bytes, count, componentType, type, target, bounds) {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    offset += bytes.length;
    chunks.push(bytes);
    const padding = (4 - offset % 4) % 4;
    if (padding) {
      chunks.push(Buffer.alloc(padding));
      offset += padding;
    }
    accessors.push({ bufferView: bufferViews.length - 1, count, componentType, type, ...bounds });
    return accessors.length - 1;
  }
  function vectors(values) {
    const bytes = Buffer.alloc(values.length * 4);
    values.forEach((value, index) => bytes.writeFloatLE(value, index * 4));
    return bytes;
  }

  for (const { model, points, triangles } of details) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from(points.flat()), 3));
    geometry.setIndex(triangles);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const name = `OverviewTile${nodes.length + 1}`;
    const position = accessor(vectors(geometry.attributes.position.array), points.length, 5126, 'VEC3', 34962,
      { min: geometry.boundingBox.min.toArray(), max: geometry.boundingBox.max.toArray() });
    const normal = accessor(vectors(geometry.attributes.normal.array), points.length, 5126, 'VEC3', 34962);
    const indices = Buffer.alloc(triangles.length * 2);
    triangles.forEach((value, index) => indices.writeUInt16LE(value, index * 2));
    const index = accessor(indices, triangles.length, 5123, 'SCALAR', 34963);
    meshes.push({ name, primitives: [{ attributes: { POSITION: position, NORMAL: normal }, indices: index, material: 0 }] });
    nodes.push({ name, mesh: meshes.length - 1 });
    tiles.push({ model, node: name });
  }
  const document = { asset: { version: '2.0', generator: 'GameBrain terrain overview' }, scene: 0,
    scenes: [{ nodes: nodes.map((_, index) => index) }], nodes, meshes, accessors, bufferViews,
    buffers: [{ byteLength: offset }], materials: [{ name: 'Terrain surface',
      pbrMetallicRoughness: { baseColorFactor: [.20, .31, .17, 1], metallicFactor: 0, roughnessFactor: .5 } }] };
  return { record: { schema: 1, file: overviewFilename, tiles }, bytes: encodeGlbDocument(document, Buffer.concat(chunks, offset)) };
}
