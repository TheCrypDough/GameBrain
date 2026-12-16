import { createHash } from 'node:crypto';
import { encodePng } from './png.mjs';
import { StudioError, choice } from './studio-fields.mjs';

export const symbols = {
  bell: 'Bell', case: 'Suitcase', pin: 'Map pin', speech: 'Conversation',
  ticket: 'Ticket', compass: 'Compass', camera: 'Camera', reel: 'Film reel',
  play: 'Play', controller: 'Controller', cloud: 'Cloud', star: 'Star'
};
export const palettes = {
  brass: ['Brass', '#242230', '#ffc257', '#fff2b9'],
  tide: ['Tide', '#10283b', '#49cde4', '#ccfaff'],
  coral: ['Coral', '#361b30', '#ff7970', '#ffe2b7'],
  fern: ['Fern', '#0d312d', '#66da9b', '#e6ffbf'],
  iris: ['Iris', '#271c45', '#bda0ff', '#ffedf9'],
  chalk: ['Chalk', '#181c26', '#f4f4ed', '#edab2c']
};
export const iconStyles = { bold: 'Bold', detail: 'Detailed' };
export const iconSizes = [16, 24, 32, 48, 64, 128, 256, 512];

export function iconDesign(input) {
  return {
    symbol: choice(input.symbol, symbols, 'symbol'),
    palette: choice(input.palette, palettes, 'palette'),
    style: choice(input.style, iconStyles, 'style')
  };
}

export function iconSize(requested) {
  if (!iconSizes.some(size => String(size) === requested)) throw new StudioError('Choose a listed icon size.');
  return Number(requested);
}

// Original silhouettes on a 64-unit grid. Ink and highlights are part of
// the icon. The transparent exterior has no baked-in background or shadow.
function circle(x, y, r) {
  return (a, b) => (a - x) ** 2 + (b - y) ** 2 <= r * r;
}
function box(x, y, w, h, radius = 0) {
  const left = x + radius, right = x + w - radius;
  const top = y + radius, bottom = y + h - radius;
  return (a, b) => {
    if (a < x || a > x + w || b < y || b > y + h) return false;
    const dx = Math.max(left - a, 0, a - right);
    const dy = Math.max(top - b, 0, b - bottom);
    return dx * dx + dy * dy <= radius * radius;
  };
}
function polygon(...points) {
  const edges = points.map(([x, y], i) => {
    const [a, b] = points[(i + 1) % points.length];
    return [x, y, b, (a - x) / (b - y || 1)];
  });
  return (a, b) => {
    let inside = false;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if ((e[1] > b) !== (e[2] > b) && a < e[0] + (b - e[1]) * e[3]) inside = !inside;
    }
    return inside;
  };
}
function layerList({ symbol, style }) {
  const layers = [];
  const add = (color, ...regions) => { for (const region of regions) layers.push([color, region]); };
  const clear = (...areas) => add(0, ...areas);
  const ink = (...areas) => add(1, ...areas);
  const fill = (...areas) => add(2, ...areas);
  const accent = (...areas) => { if (style === 'detail') add(3, ...areas); };
  switch (symbol) {
    case 'case':
      ink(box(20, 7, 24, 20, 6));
      fill(box(22, 9, 20, 11, 4));
      clear(box(25, 12, 14, 12, 2));
      ink(box(4, 17, 56, 38, 8));
      fill(box(9, 22, 46, 28, 4));
      ink(box(16, 19, 5, 33), box(43, 19, 5, 33));
      if (style === 'detail') {
        ink(box(7, 29, 49, 4), box(26, 27, 12, 11, 2));
        accent(box(30, 30, 4, 4), polygon([33, 38], [42, 41], [39, 49], [30, 46]));
      }
      break;
    case 'bell':
      ink(circle(32, 11, 6), circle(32, 50, 10), circle(32, 28, 19),
        polygon([13, 27], [51, 27], [52, 36], [58, 44], [58, 50], [6, 50], [6, 44], [12, 36]));
      fill(circle(32, 52, 4));
      fill(circle(32, 28, 14), polygon([18, 27], [46, 27], [47, 38], [52, 45], [12, 45], [17, 38]));
      accent(circle(25, 24, 3), box(21, 25, 5, 10, 2.5), box(18, 39, 28, 3, 1.5));
      break;
    case 'pin':
      ink(circle(32, 26, 22), polygon([13, 37], [51, 37], [32, 60]));
      fill(circle(32, 26, 17), polygon([17, 34], [47, 34], [32, 52]));
      ink(circle(32, 26, 9));
      accent(circle(32, 26, 4));
      break;
    case 'speech':
      ink(box(4, 7, 56, 40, 13), polygon([15, 41], [41, 41], [14, 59]));
      fill(box(9, 12, 46, 30, 9), polygon([20, 38], [33, 38], [20, 48]));
      if (style === 'detail') {
        ink(box(16, 20, 32, 5, 2.5), box(16, 29, 21, 5, 2.5));
        accent(circle(46, 30, 3));
      }
      else ink(circle(20, 27, 3.5), circle(32, 27, 3.5), circle(44, 27, 3.5));
      break;
    case 'ticket':
      ink(box(4, 12, 56, 40, 5));
      fill(box(9, 17, 46, 30, 2));
      for (const x of [4, 60]) { ink(circle(x, 32, 11)); clear(circle(x, 32, 6)); }
      clear(box(-10, 12, 14, 40), box(60, 12, 14, 40));
      for (const y of [16, 26, 36, 46]) ink(box(38, y, 4, 6));
      accent(polygon([20, 22], [34, 32], [20, 42]));
      break;
    case 'compass':
      ink(circle(32, 32, 28));
      fill(circle(32, 32, 23));
      ink(polygon([48, 16], [39, 39], [16, 48], [25, 25]));
      accent(polygon([44, 20], [37, 37], [27, 27]), circle(32, 11, 2), circle(32, 53, 2));
      break;
    case 'camera':
      ink(box(4, 17, 56, 37, 7), box(18, 9, 28, 15, 5));
      fill(box(9, 22, 46, 27, 3), box(23, 14, 18, 13, 3));
      ink(circle(32, 34, 13));
      fill(circle(32, 34, 7));
      accent(circle(29, 31, 3), box(46, 25, 6, 4, 2));
      break;
    case 'reel':
      ink(circle(31, 31, 27), box(30, 52, 30, 6, 3));
      fill(circle(31, 31, 22));
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;
        ink(circle(31 + 13.6 * Math.sin(angle), 31 - 13.6 * Math.cos(angle), 6));
      }
      ink(circle(31, 31, 4));
      accent(circle(31, 31, 2));
      break;
    case 'play':
      ink(polygon([10, 4], [59, 32], [10, 60]));
      fill(polygon([16, 14], [47, 32], [16, 50]));
      accent(polygon([20, 21], [38, 32], [20, 32]));
      break;
    case 'controller':
      ink(box(5, 13, 54, 33, 15), circle(16, 41, 12), circle(48, 41, 12));
      fill(box(10, 18, 44, 22, 11), circle(16, 41, 7), circle(48, 41, 7));
      ink(box(13, 27, 16, 5, 1), box(18.5, 21.5, 5, 16, 1), circle(40, 33, 4), circle(48, 27, 4));
      accent(box(27, 18, 10, 3, 1.5));
      break;
    case 'cloud':
      ink(circle(18, 36, 14), circle(32, 28, 18), circle(47, 37, 13), box(18, 31, 29, 19));
      fill(circle(18, 36, 9), circle(32, 28, 13), circle(47, 37, 8), box(18, 33, 29, 12));
      accent(circle(28, 22, 3), circle(24, 26, 2));
      break;
    case 'star': {
      const star = (outer, inner) => polygon(...Array.from({ length: 10 }, (_, i) => {
        const r = i % 2 ? inner : outer;
        return [32 + r * Math.sin(i * Math.PI / 5), 34 - r * Math.cos(i * Math.PI / 5)];
      }));
      ink(star(30, 16));
      fill(star(19, 10));
      accent(star(9, 5));
      break;
    }
  }
  return layers.reverse();
}

export function iconLabel(design) {
  const { symbol, palette, style } = iconDesign(design);
  return `${symbols[symbol]} · ${palettes[palette][0]} · ${iconStyles[style]}`;
}

export function renderIcon(input, size) {
  const design = iconDesign(input);
  if (!iconSizes.includes(size)) throw new StudioError('Choose a listed icon size.');
  const colors = palettes[design.palette].map((hex, index) => index && Buffer.from(hex.slice(1), 'hex'));
  const layers = layerList(design);
  const pixels = Buffer.alloc((4 * size + 1) * size);
  const samples = size <= 64 ? 6 : size <= 128 ? 4 : 2;
  const scale = 64 / (samples * size);
  let transparent = 0;
  let partial = 0;
  let edge = size;
  let highlights = 0;
  let opaque = 0;
  let offset = 0;
  for (let y = 0; y < size; y++) {
    offset++;
    for (let x = 0; x < size; x++, offset += 4) {
      let r = 0, g = 0, b = 0, count = 0, glint = 0;
      for (let j = 0; j < samples; j++) {
        const py = (samples * y + j + 0.5) * scale;
        for (let i = 0; i < samples; i++) {
          const px = (samples * x + i + 0.5) * scale;
          for (let k = 0; k < layers.length; k++) {
            const layer = layers[k];
            if (!layer[1](px, py)) continue;
            const color = colors[layer[0]];
            if (color) {
              r += color[0];
              g += color[1];
              b += color[2];
              count++;
              if (layer[0] === 3) glint++;
            }
            break;
          }
        }
      }
      if (!count) { transparent++; continue; }
      // Straight alpha. Never average transparent black into the visible edge.
      pixels[offset] = Math.round(r / count);
      pixels[offset + 1] = Math.round(g / count);
      pixels[offset + 2] = Math.round(b / count);
      pixels[offset + 3] = Math.round(255 * count / (samples * samples));
      if (count === samples * samples) opaque++;
      else partial++;
      if (glint * 2 >= samples * samples) highlights++;
      edge = Math.min(edge, x, size - x - 1, y, size - y - 1);
    }
  }
  const bytes = encodePng(size, size, pixels, 4);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const file = `${design.symbol}-${design.palette}-${design.style}-${size}.png`;
  const pixelHash = createHash('sha256').update(pixels).digest('hex');
  return { bytes, sha256, pixelHash, file, measurement: { size, transparent, partial, opaque, edge, highlights } };
}
