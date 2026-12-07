import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import { StudioError } from './studio-fields.mjs';

const components = {
  5120: [1, 'readInt8', 127], 5121: [1, 'readUInt8', 255], 5122: [2, 'readInt16LE', 32767],
  5123: [2, 'readUInt16LE', 65535], 5126: [4, 'readFloatLE', 0]
};

function attribute(document, binary, index, axes) {
  const accessor = document.accessors?.[index];
  const view = document.bufferViews?.[accessor?.bufferView];
  const component = components[accessor?.componentType];
  if (!component || accessor.type !== `VEC${axes}` || accessor.sparse || view?.buffer !== 0 ||
      !Number.isSafeInteger(accessor.count) || accessor.count < 1 || accessor.count > 80_000) throw new Error('Unsupported garment vertex attribute.');
  const [width, read, scale] = component;
  const start = view.byteOffset ?? 0, first = accessor.byteOffset ?? 0, stride = view.byteStride ?? width * axes;
  if (![start, first, stride, view.byteLength].every(Number.isSafeInteger) || start < 0 || first < 0 || stride < width * axes ||
      first + (accessor.count - 1) * stride + width * axes > view.byteLength || start + view.byteLength > binary.length) {
    throw new Error('The garment vertex buffer is incomplete.');
  }
  return Array.from({ length: accessor.count }, (_, vertex) => Array.from({ length: axes }, (_, axis) => {
    const value = binary[read](start + first + vertex * stride + axis * width);
    if (!Number.isFinite(value)) throw new Error('Invalid garment vertex value.');
    return accessor.normalized && scale ? Math.max(-1, value / scale) : value;
  }));
}

function fittingPoints(positions) {
  const tolerance = .00001;
  const cell = value => Math.floor(value / tolerance);
  const grid = new Map();
  for (const point of positions) {
    const key = point.map(cell).join(',');
    const points = grid.get(key) ?? [];
    points.push(point);
    grid.set(key, points);
  }
  return ({ x, y, z }) => {
    const [a, b, c] = [cell(x), cell(y), cell(z)];
    let match, distance = tolerance ** 2;
    for (let i = a - 1; i <= a + 1; i++) {
      for (let j = b - 1; j <= b + 1; j++) {
        for (let k = c - 1; k <= c + 1; k++) {
          for (const point of grid.get(`${i},${j},${k}`) ?? []) {
            const delta = (point[0] - x) ** 2 + (point[1] - y) ** 2 + (point[2] - z) ** 2;
            if (delta < distance) { match = point; distance = delta; }
          }
        }
      }
    }
    if (!match) throw new Error('A rendered garment vertex did not match the pinned cloth geometry.');
    return match;
  };
}

export function unrealGarmentSource(document, original, prepared) {
  const binary = original.subarray(28 + original.readUInt32LE(12));
  const accessors = [...document.accessors];
  const bufferViews = [...document.bufferViews];
  const parts = [], appended = [];
  const seen = new Set();
  const nearest = fittingPoints(prepared);
  let offset = binary.length, vertices = 0;

  function add(values, axes, bounds) {
    const bytes = Buffer.alloc(values.length * axes * 4);
    values.forEach((row, i) => row.forEach((value, axis) => bytes.writeFloatLE(value, (i * axes + axis) * 4)));
    const view = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target: 34962 });
    offset += bytes.length;
    const index = accessors.length;
    const accessor = { bufferView: view, count: values.length, componentType: 5126, type: `VEC${axes}` };
    if (bounds) {
      const coordinates = [0, 1, 2].map(axis => values.map(row => row[axis]));
      accessor.min = coordinates.map(axis => Math.min(...axis));
      accessor.max = coordinates.map(axis => Math.max(...axis));
    }
    accessors.push(accessor);
    appended.push(bytes);
    return index;
  }

  function visit(index, parent, depth) {
    const node = document.nodes?.[index];
    if (!node || seen.has(index) || depth > 128 || seen.size > 4000) throw new Error('Unsupported garment scene hierarchy.');
    seen.add(index);
    const local = node.matrix ? new Matrix4().fromArray(node.matrix) : new Matrix4().compose(new Vector3(...(node.translation ?? [0, 0, 0])),
      new Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new Vector3(...(node.scale ?? [1, 1, 1])));
    const world = parent.clone().multiply(local);
    if (!world.elements.every(Number.isFinite) || world.determinant() <= 0) throw new Error('Use a garment with non-mirrored scene transforms.');
    if (node.mesh !== undefined) {
      const normalMatrix = new Matrix3().getNormalMatrix(world);
      for (const part of document.meshes[node.mesh].primitives) {
        if ((part.mode ?? 4) !== 4 || part.targets?.length || parts.length >= 100) throw new Error('Unsupported garment primitive.');
        const attributes = { ...part.attributes };
        if (Object.keys(attributes).some(name => name.startsWith('TEXCOORD_') && Number(name.slice(9)) > 3)) {
          throw new Error('Unreal live fitting supports up to four authored UV channels.');
        }
        const positions = attribute(document, binary, attributes.POSITION, 3);
        vertices += positions.length;
        if (vertices > 80_000) throw new Error('Unreal fitting supports at most 80,000 authored surface vertices.');
        attributes.POSITION = add(positions.map(row => nearest(new Vector3(...row).applyMatrix4(world))), 3, true);
        if (attributes.NORMAL !== undefined) {
          const normals = attribute(document, binary, attributes.NORMAL, 3);
          attributes.NORMAL = add(normals.map(row => new Vector3(...row).applyNormalMatrix(normalMatrix).toArray()), 3);
        }
        if (attributes.TANGENT !== undefined) {
          const tangents = attribute(document, binary, attributes.TANGENT, 4);
          attributes.TANGENT = add(tangents.map(([x, y, z, sign]) =>
            [...new Vector3(x, y, z).transformDirection(world).toArray(), sign]), 4);
        }
        parts.push({ ...part, attributes });
      }
    }
    for (const child of node.children ?? []) visit(child, world, depth + 1);
  }
  for (const root of document.scenes?.[document.scene ?? 0]?.nodes ?? []) visit(root, new Matrix4(), 0);
  if (!parts.length) throw new Error('The garment scene has no rendered triangles.');
  return { document: { ...document, accessors, bufferViews, nodes: [{ mesh: 0, name: 'GarmentSurface' }],
    meshes: [{ name: 'GarmentSurface', primitives: parts }], scenes: [{ nodes: [0] }], scene: 0, buffers: [{ byteLength: offset }] },
  appended: Buffer.concat(appended) };
}

export function unrealGarmentFiles(document, garment, positions) {
  try {
    const render = unrealGarmentSource(document, garment, positions);
    return { 'GarmentSurface.json': Buffer.from(JSON.stringify(render.document, null, 2) + '\n'), 'GarmentSurface.bin': render.appended };
  } catch (error) { throw new StudioError(error.message, 409); }
}

export function unrealFittingBytes(model, tree) {
  const { positions, triangles, body, area, links, anchors, fabric, mount } = model;
  const words = 12 + positions.length * 4 + (triangles.length + body.triangles.length) * 3 + links.length * 4 + anchors.length * 10
    + tree.reduce((count, branch) => count + 1 + (branch.faces?.length ?? 2), 0) + (mount ? 11 : 0);
  const bytes = Buffer.alloc(words * 4);
  let offset = 0;
  const integer = value => { bytes.writeUInt32LE(value, offset); offset += 4; };
  const number = value => { bytes.writeFloatLE(value, offset); offset += 4; };
  [mount ? 0x32464247 : 0x31464247, positions.length, triangles.length, body.triangles.length, links.length, anchors.length, tree.length, body.vertices,
    body.frames].forEach(integer);
  [fabric.density, fabric.absorption, fabric.wetGain].forEach(number);
  for (const point of positions) point.forEach(number);
  area.forEach(number);
  for (const face of [...triangles, ...body.triangles]) face.forEach(integer);
  for (const [a, b, length, compliance] of links) { integer(a); integer(b); number(length); number(compliance); }
  for (const { point, face, weight, offset: local } of anchors) {
    integer(point);
    face.forEach(integer);
    weight.forEach(number);
    local.forEach(number);
  }
  for (const branch of tree) {
    integer(branch.faces?.length ?? 0);
    (branch.faces ?? [branch.left, branch.right]).forEach(integer);
  }
  if (mount) [mount.scale, mount.centreHeight, ...mount.origin, ...mount.deck.flat()].forEach(number);
  return bytes;
}
