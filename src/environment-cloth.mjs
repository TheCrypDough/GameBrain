// Portable cloth topology and physical parameters. The runtimes operate in wearer-local metres.
const fabrics = {
  canvas: { density: .43, wetGain: .45, absorption: .44, stretch: .000003, bend: .00025, color: '#efb745' },
  shell: { density: .19, wetGain: .13, absorption: .32, stretch: .000008, bend: .00065, color: '#57c4bf' },
  wool: { density: .36, wetGain: .9, absorption: .66, stretch: .000011, bend: .00042, color: '#cd745f' }
};

export function environmentCloth({ material, width, length }) {
  const rows = 13, columns = 9;
  const positions = [], triangles = [], links = [], uv = [], area = [];
  const fabric = fabrics[material];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const u = column / (columns - 1);
      const v = row / (rows - 1);
      positions.push([(u - .5) * width * (.79 + .21 * v), 1.25 - length * v - .055 * (2 * u - 1) ** 2,
        .235 + .18 * v + .063 * Math.sin(3 * Math.PI * u) * v]);
      uv.push([u, v]);
      area.push(0);
      if (row && column) {
        const corner = row * columns + column;
        triangles.push(corner - columns - 1, corner - 1, corner - columns, corner - columns, corner - 1, corner);
      }
    }
  }
  for (let index = 0; index < triangles.length; index += 3) {
    const indices = triangles.slice(index, index + 3);
    const [a, b, c] = indices.map(i => positions[i]);
    const [ux, uy, uz] = b.map((value, i) => value - a[i]);
    const [vx, vy, vz] = c.map((value, i) => value - a[i]);
    const share = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6;
    for (const i of indices) area[i] += share;
  }
  const patterns = [[1, 0, 0], [0, 1, 0], [1, 1, 1], [-1, 1, 1], [2, 0, 2], [0, 2, 2]];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * columns + column;
      for (const [across, down, kind] of patterns) {
        const next = column + across;
        if (next < 0 || next >= columns || row + down >= rows || (!row && !down)) continue;
        const b = (row + down) * columns + next;
        const distance = Math.hypot(...positions[a].map((value, i) => value - positions[b][i]));
        links.push([a, b, distance, [fabric.stretch, fabric.stretch * 2.7, fabric.bend][kind]]);
      }
    }
  }
  return { schema: 1, rows, columns, positions, triangles, uv, links, area, fabric,
    collider: { x: 0, z: -.105, low: .51, high: 1.11, radius: .287,
      deck: .355, bottom: -.24, halfWidth: .65, halfLength: .90 } };
}
