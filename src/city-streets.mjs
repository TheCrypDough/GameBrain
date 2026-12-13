// Local east/north metres. A link and its two junctions occupy one closed rectangle.
function segmentBox([x, y], [u, v], r) {
  return { x: Math.min(x, u) - r, y: Math.min(y, v) - r, right: Math.max(x, u) + r, top: Math.max(y, v) + r };
}

export function streetBoxes({ nodes, links, width }) {
  return links.map(([a, b]) => segmentBox(nodes[a], nodes[b], width / 2));
}

export function streetPlan({ west, south, pitch }, { columns, rows, style }, risk) {
  const width = style === 'village' ? 5 : 8;
  const coordinate = (i, count) => pitch * i + (i === 0 ? width / 2 : i === count ? -width / 2 : 0);
  const nodes = [], links = [], ids = new Map();
  const blocked = { steep: 0, water: 0 };
  function node(point) {
    const key = point.join(',');
    if (!ids.has(key)) {
      ids.set(key, nodes.length);
      nodes.push(point);
    }
    return ids.get(key);
  }
  function join(i, j, dx, dy) {
    const point = (x, y) => [west + coordinate(x, columns), south + coordinate(y, rows)];
    const a = point(i, j), b = point(i + dx, j + dy);
    const reason = risk(segmentBox(a, b, width / 2));
    if (reason) blocked[reason]++;
    else links.push([node(a), node(b)]);
  }
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      if (i < columns) join(i, j, 1, 0);
      if (j < rows) join(i, j, 0, 1);
    }
  }
  return { schema: 1, width, nodes, links, blocked };
}

export function streetClearance(streets) {
  const boxes = streets ? streetBoxes(streets) : [];
  return (x, y, margin) => boxes.some(box => x + margin >= box.x && y + margin >= box.y &&
    x - margin <= box.right && y - margin <= box.top);
}

export function streetModels(receipt, tileCount) {
  const segments = receipt.source.generation?.streets?.links.length ?? 0;
  if (!segments && !receipt.streets) return [];
  const models = receipt.streets?.models;
  if (!segments || receipt.streets?.segments !== segments || !Array.isArray(models) || !models.length ||
      new Set(models.map(item => item.tile)).size !== models.length ||
      models.some(item => !Number.isSafeInteger(item.tile) || item.tile < 1 || item.tile > tileCount ||
        item.model !== `streets-${item.tile}.glb` || !Number.isSafeInteger(item.triangles) || item.triangles < 1 ||
        !/^[0-9a-f]{64}$/u.test(item.sha256))) throw new Error('The street models do not match the planned district.');
  return models;
}
