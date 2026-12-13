import { BoxGeometry, Color, CylinderGeometry } from 'three';
import { encodeGlbDocument } from './glb-model.mjs';

// One indexed, vertex-painted mesh per vehicle. Local +Z is the nose, Y=0 the tyre contact plane.
function vehicle(kind, paint) {
  const positions = [], colors = [], normals = [], indices = [];
  function part(shape, color, x, y, z) {
    const first = positions.length / 3;
    const tint = new Color(color);
    shape.translate(x, y, z);
    positions.push(...shape.attributes.position.array);
    normals.push(...shape.attributes.normal.array);
    for (let i = 0; i < shape.attributes.position.count; i++) colors.push(tint.r, tint.g, tint.b);
    for (const i of shape.index.array) indices.push(first + i);
    shape.dispose();
  }
  function box(color, x, y, z, width, height, length, taper = 0) {
    const mesh = new BoxGeometry(width, height, length);
    if (taper) {
      const p = mesh.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) {
        p.setX(i, p.getX(i) * .86);
        p.setZ(i, p.getZ(i) * (1 - taper));
      }
      mesh.computeVertexNormals();
    }
    part(mesh, color, x, y, z);
  }
  const van = kind === 'Van', cab = kind === 'Taxi', rubber = 0x121925, glass = 0x254158;
  const length = van ? 4.48 : cab ? 4.20 : 3.87, edge = length / 2;
  const roof = van ? 1.95 : cab ? 1.49 : 1.31;
  const cabin = van ? 3.46 : cab ? 2.88 : 2.5;
  const taper = van ? .09 : .32;
  box(rubber, 0, .32, 0, 1.66, .23, length - .12);
  box(paint, 0, .66, 0, 1.78, .57, length, .045);
  box(glass, 0, (.94 + roof) / 2, -.18, 1.7, roof - .94, cabin, taper);
  box(paint, 0, roof, -.18, 1.5, .09, cabin * (1 - taper));
  for (const side of [-1,1]) {
    for (const axle of [-1,1]) {
      const disk = (r, width) => new CylinderGeometry(r, r, width, 12).rotateZ(Math.PI / 2);
      part(disk(.32,.22), rubber, side * .82, .32, axle * length * .32);
      part(disk(.18,.025), 0xc8cbd1, side * .94, .32, axle * length * .32);
    }
    box(0xfffbd0, side * .57,.70,edge - .02,.45,.21,.12);
    box(0xff3420, side * .57,.71,-edge + .02,.44,.26,.12);
  }
  box(rubber, 0,.56,edge,.60,.25,.06);
  box(rubber, 0,.43,-edge,1.62,.12,.12);
  box(0xdde3dd, 0,.65,-edge-.02,.48,.18,.04);
  box(0x304456, 0,.65,-edge-.045,.32,.06,.012);
  if (van) {
    box(paint, 0, 1.45, -.65, 1.72, 1.06, 2.65);
    box(0xff5125, 0, 1.99, -.65, .56, .06, 2.65);
  } else if (cab) {
    box(0xfff2ba, 0, 1.63, 0, .80, .22, .36);
    box(rubber, 0, 1.68, .19, .64, .09, .02);
    for (let i = 0; i < 8; i++) {
      box(rubber, -.32 + i * .09, 1.63 + (i % 2 ? -.038 : .038), -.185, .08, .08, .02);
    }
    for (const side of [-1, 1]) {
      box(rubber, side * .91, .98, .88, .23, .14, .14);
      box(paint, side * .80, 1.19, -.16, .08, .56, .10);
    }
  } else {
    box(rubber, 0, roof + .05, -.19, 1.08, .03, 1.30);
  }
  return { positions, colors, normals, indices };
}

export function trafficFleet() {
  const chunks = [], meshes = [], nodes = [], accessors = [], bufferViews = [];
  let size = 0;
  function accessor(values, indexed = false, bounds = {}) {
    const bytes = Buffer.from((indexed ? new Uint16Array(values) : new Float32Array(values)).buffer);
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, target: indexed ? 34963 : 34962 });
    size += bytes.length;
    chunks.push(bytes);
    accessors.push({ bufferView: bufferViews.length - 1, componentType: indexed ? 5123 : 5126,
      type: indexed ? 'SCALAR' : 'VEC3', count: indexed ? values.length : values.length / 3, ...bounds });
    return accessors.length - 1;
  }
  for (const [name, paint] of [['Taxi',0xffbd14], ['Van',0xfff5df], ['Coupe',0x20d2db]]) {
    const { positions, colors, normals, indices } = vehicle(name, paint);
    const range = fn => [0,1,2].map(i => fn(...positions.filter((_, j) => j % 3 === i)));
    const attributes = { POSITION: accessor(positions, false, { min: range(Math.min), max: range(Math.max) }),
      NORMAL: accessor(normals), COLOR_0: accessor(colors) };
    nodes.push({ name, mesh: meshes.length });
    meshes.push({ name, primitives: [{ attributes, indices: accessor(indices, true), material: 0 }] });
  }
  return encodeGlbDocument({ asset: { version: '2.0', generator: 'GameBrain city traffic' }, scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews, buffers: [{ byteLength: size }],
    materials: [{ name: 'Vehicle paint', pbrMetallicRoughness: { metallicFactor: .08, roughnessFactor: .42 } }]
  }, Buffer.concat(chunks));
}
