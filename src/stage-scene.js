// Draw the three shots in camera space. The door leaves travel on separate
// rails. The final push moves the foreground faster than the distant skyline.
const canvas = document.createElement('canvas');
canvas.width = 1280;
canvas.height = 720;
const c = canvas.getContext('2d', { alpha: false });
const { sin, cos, PI } = Math;
let seed;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
function ease(x) {
  const p = Math.max(0, Math.min(1, x));
  return p * p * (3 - 2 * p);
}
function ramp(x, y, endX, endY, ...colors) {
  const g = c.createLinearGradient(x, y, endX, endY);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}
function rect(x, y, w, h, fill) {
  c.fillStyle = fill;
  c.fillRect(x, y, w, h);
}
function disk(x, y, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * PI);
  c.fill();
}
function line(color, width, ...points) {
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function glow(x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  disk(x, y, r, g);
}
function landscape(t, night) {
  const push = ease(t / 6);
  const x = night ? 797 : 516;
  const y = night ? 184 : 345 - push * 89;
  rect(0, 0, 1280, 720, night
    ? ramp(0, 0, 0, 520, '#091433', '#354985', '#ac89ad', '#fca090')
    : ramp(0, 0, 0, 510, '#6e6a96', '#ef8b70', '#ffd987', '#e96744'));
  for (let i = 0; i < 180; i++) {
    const sx = random() * 1280, sy = random() * 240;
    disk(sx, sy, (night ? 1.1 : .45) + sin(i + t * 2) * .4, '#fff4d6ac');
  }
  const light = night ? '#f9fcff' : '#fff7b0';
  glow(x, y, night ? 258 : 385, night ? '#99d9ffad' : '#ffd663ec');
  disk(x, y, night ? 77 : 103, light);
  for (let i = 0; i < 46; i++) {
    const left = random() * 1530 - 260 + t * (5 + i % 3);
    const top = 85 + random() * 305;
    rect(left, top, 20 + random() * 220, random() * 5, night ? '#d8c6e74a' : '#fff3c766');
  }
  for (let layer = 0; layer < 3; layer++) {
    const tone = (night ? ['#56547a', '#36345e', '#151f40'] : ['#b8645b', '#813e50', '#39283e'])[layer];
    const scale = 1 + push * .04 * (layer + 1);
    c.save();
    c.translate(640, 430);
    c.scale(scale, scale);
    c.translate(-640, -430);
    for (let left = -25; left < 1280;) {
      const w = 18 + Math.floor(random() * (40 + layer * 16));
      const top = 322 + 50 * layer + random() * 113 - Math.min(110, Math.abs(left - x) / 5);
      rect(left, top, w + 1, 600 - top, tone);
      rect(left + 6, top - 6, w * .4, 8, tone);
      if (random() < .23) {
        rect(left + 10, top - 35, 2, 35, tone);
        disk(left + 11, top - 36, 2, '#ffe68c');
      }
      for (let a = left + 6; a < left + w - 4; a += 9) {
        for (let b = top + 9; b < 508; b += 13) {
          if (random() < (night ? .35 : .18)) rect(a, b, 4, 6, '#ffd988aa');
        }
      }
      left += w;
    }
    c.restore();
  }
  const dark = night ? '#0a1429' : '#221829';
  // Rails and a passing electric train on the far side of the platform.
  rect(0, 485, 1280, 148, dark);
  if (night) {
    const train = 1230 - 877 * (1 - (1 - Math.min(1, t / 5.85)) ** 2);
    for (let car = 0; car < 4; car++) {
      const left = train + car * 352;
      rect(left, 389, 348, 93, '#365578');
      rect(left + 9, 384, 324, 7, '#7094b9');
      rect(left, 448, 348, 9, '#ee6939');
      rect(left, 462, 348, 16, '#15243a');
      for (let n = 0; n < 10; n++) rect(left + n * 34 + 7, 401, 27, 32, n % 4 ? '#ffe8a3' : '#ffae65');
      if (!car) {
        disk(left + 7, 449, 6, '#fffbc6');
        glow(left + 7, 449, 84, '#ffb34299');
      }
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const bx = 980 + i * 32 - t * 118, by = 171 + sin(i * 5) * 46 - t * 7;
      const wave = sin(t * 7.8 + i * 2.1);
      line(dark, 3, bx - 11, by + wave * 7, bx - 5, by - 2, bx, by + 3, bx + 6, by - 2, bx + 12, by + wave * 7);
    }
  }
  rect(0, 492, 1280, 228, ramp(0, 492, 0, 708, night ? '#405778' : '#d2815c', dark));
  for (let i = -12; i <= 12; i++) line(dark, 1, 640 + i * 58, 492, 640 + i * 184, 735);
  for (const offset of [3, 8, 17, 34, 64, 121, 208]) rect(0, 492 + offset, 1280, 2, dark);
  rect(0, 505, 1280, 6, '#edb465');
  // Station canopy, trusses and illuminated brass lamps.
  const beam = 85 - push * 51;
  rect(0, 0, 1280, beam, dark);
  for (const side of [-1, 1]) {
    const post = 640 + side * (380 + push * 115);
    rect(post - 13, beam, 26, 485, dark);
    rect(post - 22, 495, 44, 74, dark);
    line(dark, 16, post, beam + 150, post - side * 186, beam - 4);
    line(dark, 4, post - side * 158, beam, post - side * 158, beam + 85);
    const bulb = post - side * 158;
    disk(bulb, beam + 94, 14, '#fff8c0');
    rect(bulb - 24, beam + 78, 48, 10, dark);
    glow(bulb, beam + 94, 83, '#ffbd4d8a');
  }
}

function lift(t, opening, gap) {
  const dark = '#0e191f', brass = '#c89355';
  for (const side of [-1, 1]) {
    c.save();
    c.translate(640 + side * gap, 0);
    c.scale(side, 1);
    c.beginPath();
    c.rect(0, 0, 650, 720);
    c.clip();
    rect(0, 0, 650, 720, ramp(0, 0, 650, 0, dark, '#31605c', '#153032', '#25453c', dark));
    for (let n = 0; n < 4; n++) {
      const m = n * 13;
      line(n % 2 ? brass : '#102427', 3, 36 + m, 720, 36 + m, 398 - m, 398 - m, 36 + m, 542 - m, 36 + m, 542 - m, 720);
    }
    for (let n = 0; n < 18; n++) {
      const angle = n * PI / 36;
      line('#c796544d', 2, 0, 480, 474 * sin(angle), 480 - 474 * cos(angle));
    }
    rect(1, 0, 14, 720, ramp(0, 0, 15, 0, '#633817', '#ffdc85', '#785434'));
    for (const [r, color] of [[154, dark], [145, brass], [139, dark], [121, '#995527'], [117, '#102729']]) disk(0, 478, r, color);
    for (let n = 0; n <= 16; n++) {
      const a = n * PI / 16;
      line(brass, 3, sin(a) * 100, 478 + cos(a) * 100, sin(a) * 111, 478 + cos(a) * 111);
    }
    const flicker = opening ? .7 + .3 * sin(4 * t) : 1;
    disk(0, 478, 75, '#c99151');
    disk(0, 478, 67, '#ffda81');
    glow(0, 478, 170 * flicker, '#ffb53e96');
    rect(-2, 0, 4, 720, dark);
    c.restore();
  }
  const angle = -.97 + ease(t / 5.85) * 1.94;
  const pivot = 640 + gap + 12;
  line(dark, 7, pivot, 478, pivot + sin(angle) * 87, 478 - cos(angle) * 87);
  disk(pivot, 478, 14, dark);
  disk(pivot, 478, 8, brass);
  rect(0, 0, 1280, 71, dark);
  rect(0, 65, 1280, 5, brass);
  for (const x of [0, 1210]) {
    rect(x, 0, 70, 720, dark);
    for (let i = 0; i < 3; i++) rect(x + 12 + i * 17, 0, 6, 720, brass);
  }
  for (let i = -3; i <= 3; i++) {
    const active = i + 3 <= Math.floor(t / .86);
    disk(640 + i * 55, 35, 9, active ? '#ffe09e' : '#644331');
    if (active) glow(640 + i * 55, 35, 33, '#ffba429b');
  }
}

function beacon(t) {
  rect(0, 0, 1280, 720, ramp(0, 0, 0, 414, '#081635', '#27566d', '#eba680'));
  for (let i = 0; i < 160; i++) disk(random() * 1280, random() * 290, random() * 1.5, '#ffecdea6');
  disk(768, 194, 50, '#ffdcac');
  for (let i = 0; i < 55; i++) {
    const x = random() * 1500 - 220 - t * 6;
    rect(x, random() * 240 + 76, random() * 175, 1 + random() * 6, '#82668288');
  }
  rect(0, 414, 1280, 310, ramp(0, 414, 0, 720, '#2a5666', '#0b1a32'));
  for (let i = 0; i < 900; i++) {
    const depth = random() ** 2;
    const x = random() * 1280 + 9 * sin(t + i);
    const y = 414 + 310 * depth + 4 * depth * cos(t * 2 + i);
    rect(x, y, 3 + random() * 50 * depth, 1 + depth * 2,
      Math.abs(x - 768) < 22 + random() * 100 * depth ? '#fdb676aa' : '#94cdc733');
  }
  for (let i = 0; i < 35; i++) {
    const x = 410 + random() * 405;
    disk(x, 452, 17 + random() * (66 - Math.abs(x - 610) * .29), '#0e2234');
  }
  rect(594, 246, 52, 168, '#152a3a');
  rect(629, 246, 17, 168, '#d39a79');
  for (let i = 0; i < 3; i++) rect(605, 277 + 39 * i, 7, 13, '#e6a967');
  rect(583, 240, 74, 13, '#0b1826');
  rect(595, 207, 50, 33, '#ffd380');
  for (const x of [595, 619, 641]) rect(x, 207, 4, 33, '#4e342e');
  rect(585, 201, 70, 9, '#122131');
  rect(618, 164, 4, 38, '#0b1826');
  const sweep = cos(t * 1.4);
  c.save();
  c.translate(620, 224);
  c.scale(sweep, 1);
  c.fillStyle = ramp(0, 0, 850, 0, '#ffe2a287', '#ffdf8c00');
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(850, -87);
  c.lineTo(850, 87);
  c.fill();
  c.restore();
  glow(620, 224, 82 + 150 * (1 - Math.abs(sweep)), '#ffe4a8ba');
}

const vertical = document.createElement('canvas');
vertical.width = 720;
vertical.height = 1280;
const portrait = vertical.getContext('2d', { alpha: false });
window.stagePicture = ({ scene, move, seconds }, t, tall) => {
  seed = 48;
  const shot = scene === 'reveal' ? 1 : scene === 'arrival' ? 2 : 0;
  const progress = ease(t / seconds);
  const zoom = move === 'push' ? 1 + progress * .32 : move === 'pull' ? 1.32 - progress * .32 : 1;
  const push = shot ? ease((t - .65) / 4.8) : 0;
  c.save();
  c.translate(640, 360);
  c.scale(zoom, zoom);
  c.translate(-640, -360);
  if (scene === 'beacon') beacon(t);
  else if (shot || scene !== 'lift') landscape(t, shot === 2 || scene === 'rail');
  c.translate(640, 360);
  const scale = 1 + push * .47;
  c.scale(scale, scale);
  c.translate(-640, -360);
  if ((shot || scene === 'lift') && push < 1) lift(shot ? 6 : t, !shot, shot ? 642 * ease((t - .35) / 1.48) : 0);
  c.restore();
  const shade = c.createRadialGradient(640, 345, 200, 640, 345, 760);
  shade.addColorStop(0, '#06061600');
  shade.addColorStop(1, '#060616a3');
  rect(0, 0, 1280, 720, shade);
  if (!tall) return canvas;
  portrait.drawImage(canvas, 437.5, 0, 405, 720, 0, 0, 720, 1280);
  return vertical;
};
