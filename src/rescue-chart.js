const section = document.querySelector('[data-rescue]');
const report = section.closest('.rescue-report');
const { rules, tracks, chart } = JSON.parse(section.dataset.rescue);
const canvas = section.querySelector('canvas'), ctx = canvas.getContext('2d');
const time = section.querySelector('[type=range]'), clock = section.querySelector('output');
const play = section.querySelector('.flight-time button'), weather = section.querySelector('[aria-label="Replay weather"]');
const live = section.querySelector('[data-live]'), title = section.querySelector('[data-heading]');
const edit = report.querySelector('.rescue-edit'), placement = section.querySelector('.rescue-place');
const selected = placement.querySelector('select');
const palette = ['#89e6c5', '#ffd085'];
let start = 0, playing = false, previous = 0, placing = false, dirty = false, toPoint, frame;

function soundings({ cells, side }) {
  const values = atob(cells);
  const raster = document.createElement('canvas');
  raster.width = raster.height = side;
  const brush = raster.getContext('2d');
  const pixels = brush.createImageData(side, side);
  const colors = [[73, 61, 47], [63, 123, 115], [41, 94, 89], [12, 52, 78]];
  const half = (side - 1) / 2;
  let west = 0, east = 0, north = 0, south = 0;
  for (let i = 0; i < values.length; i++) {
    const cell = values.charCodeAt(i);
    pixels.data.set(colors[cell], i * 4);
    pixels.data[i * 4 + 3] = 255;
    if (cell !== 3) continue;
    const x = i % side - half, y = half - Math.floor(i / side);
    west = Math.min(x, west); east = Math.max(x, east);
    north = Math.max(y, north); south = Math.min(y, south);
  }
  brush.putImageData(pixels, 0, 0);
  return { raster, west, east, north, south, half,
    clear: (x, y) => values.charCodeAt((half - y) * side + x + half) === 3 };
}
const shore = chart && soundings(chart);

function sample(track, seconds) {
  const i = track.findIndex(p => p[0] > seconds);
  if (i < 1) return track.at(-1);
  const a = track[i - 1], b = track[i], f = (seconds - a[0]) / (b[0] - a[0]);
  return a.map((value, j) => j === 3 ? value : value + f * (b[j] - value));
}

function path(points, color, width, dash = []) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function dot([x, y], r, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function text(label, [x, y], color, size = 12) {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 ' + size + 'px system-ui, sans-serif';
  ctx.fillText(label, x, y);
}

function positions() {
  if (!placing) return rules.rafts.map(p => [p.x, -p.z]);
  return Array.from({ length: +edit.elements.crews.value }, (_, i) =>
    ['east', 'north'].map(key => Math.min(180, Math.max(-180, +edit.elements[key + i].value || 0))));
}

function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const scale = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const routes = tracks.slice(start, start + 2);
  const t = +time.value, crews = positions();
  const current = routes.map(route => sample(route, t));
  const drift = current[0][0] >= current[1][0] ? current[0] : current[1];
  let west = 0, south = 0, east = 0, north = 0;
  function include(x, y) {
    west = Math.min(west, x); east = Math.max(east, x);
    south = Math.min(south, y); north = Math.max(north, y);
  }
  if (placing && shore) { include(shore.west, shore.south); include(shore.east, shore.north); }
  else if (placing) { include(-180, -180); include(180, 180); }
  else for (const route of routes) for (const p of route) {
    include(p[1], p[2]);
    for (let i = p[3]; i < crews.length; i++) include(crews[i][0] + p[4], crews[i][1] + p[5]);
  }
  const unit = Math.max(.001, Math.min((w - 66) / Math.max(40, east - west), (h - 76) / Math.max(40, north - south)));
  const ox = w / 2 - (east + west) / 2 * unit, oy = h / 2 + (north + south) / 2 * unit;
  const map = (x, y) => [ox + x * unit, oy - y * unit];
  toPoint = (x, y) => [Math.round((x - ox) / unit), Math.round((oy - y) / unit)];
  const step = [5,10,20,25,50,100,200,500,1000,2000].find(v => v * unit >= 36) ?? 5000;
  const spacing = step * unit;
  const sea = ctx.createRadialGradient(w * .5, h * .5, 0, w * .5, h * .5, Math.max(w, h) * .6);
  sea.addColorStop(0, '#16404b'); sea.addColorStop(1, '#0e252c');
  ctx.fillStyle = sea; ctx.fillRect(0, 0, w, h);
  if (shore) {
    const [left, top] = map(-shore.half - .5, shore.half + .5);
    ctx.fillStyle = '#493d2f'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(shore.raster, left, top, chart.side * unit, chart.side * unit);
  }
  const grid = '#98cfd31c';
  for (let x = ox % spacing; x < w; x += spacing) path([[x, 6], [x, h - 6]], grid, 1);
  for (let y = oy % spacing; y < h; y += spacing) path([[0, y], [w, y]], grid, 1);
  for (let r = spacing; r < Math.hypot(w, h); r += spacing) dot([ox, oy], r, 'transparent', '#98cfd31f');
  text('N', [w - 18, 21], '#b5d4d4', 11);
  path([[w - 24, 43], [w - 18, 31], [w - 12, 43]], '#b5d4d4', 2);
  path([[12, h - 18], [12, h - 14], [12 + spacing, h - 14], [12 + spacing, h - 18]], '#a9c9ca', 1.5);
  text(step + ' m', [12 + spacing / 2, h - 28], '#b5d4d4', 11);
  if (placing) {
    path([map(-180, -180), map(-180, 180), map(180, 180), map(180, -180), map(-180, -180)], '#83ccc4', 1);
    path([map(0, 0), ...crews.map(p => map(...p))], '#d5e5df', 1.5, [4, 6]);
  } else {
    for (const [index, route] of routes.entries()) {
      const line = route.map(p => map(p[1], p[2]));
      const point = current[index];
      const next = route.findIndex(p => p[0] > t);
      const trail = line.slice(0, next < 0 ? route.length : next);
      trail.push(map(point[1], point[2]));
      const dash = index ? [6, 6] : [];
      path(line, palette[index] + '88', index ? 2 : 3, dash);
      path(trail, palette[index], index ? 2 : 3, dash);
    }
  }
  dot([ox, oy], 5, '#f1f7ef', '#0d2529', 2);
  text('Start', [ox, oy + 19], '#d5e6de', 11);
  crews.forEach(([x, y], i) => {
    const rescued = !placing && current.every(p => p[3] > i);
    if (rescued) return;
    const pos = placing ? map(x, y) : map(x + drift[4], y + drift[5]);
    if (!placing && t > 0) path([map(x, y), pos], '#f7f1dd66', 1, [2, 3]);
    if (!placing) dot(pos, unit * rules.pickupRadius, '#ffbb6930', '#ffdc9180');
    const active = placing && +selected.value === i;
    dot(pos, active ? 14 : 10, active ? '#ffd085' : '#102933', '#ffca75', 2);
    text(i + 1, pos, active ? '#091f26' : '#fff3d5');
  });
  if (!placing && t > 0) current.forEach((p, i) => {
    dot(map(p[1], p[2]), i ? 4 : 7, palette[i], '#0d2529', 1.5);
  });
  clock.textContent = t.toFixed(2) + ' s';
  live.textContent = placing ? shore ? 'Tap blue water to move the selected raft.' : 'Tap a point inside the square to move the selected raft.' :
    current.map((p, i) => (i ? 'Single ' : 'Combined ') + p[3] + '/' + crews.length).join('   ·   ');
}

function pause() {
  playing = false;
  cancelAnimationFrame(frame);
  play.textContent = 'Replay';
}
function animate(now) {
  if (!playing) return;
  time.value = Math.min(+time.max, +time.value + (now - previous) / 1000);
  previous = now;
  draw();
  if (+time.value >= +time.max) pause();
  else frame = requestAnimationFrame(animate);
}
function weatherChanged() {
  pause();
  start = +(weather?.value ?? 0);
  time.max = Math.max(tracks[start].at(-1)[0], tracks[start + 1].at(-1)[0]);
  time.value = 0;
  for (const card of section.querySelectorAll('[data-run]')) card.hidden = Math.floor(+card.dataset.run / 2) !== start / 2;
  draw();
}
weather?.addEventListener('change', weatherChanged);
time.addEventListener('input', () => { pause(); draw(); });
play.addEventListener('click', () => {
  if (playing) return pause();
  if (+time.value >= +time.max) time.value = 0;
  playing = true;
  play.textContent = 'Pause';
  previous = performance.now();
  frame = requestAnimationFrame(animate);
});
for (const button of section.querySelectorAll('[data-at]')) button.addEventListener('click', () => {
  if (placing) mode(false);
  pause();
  time.value = button.dataset.at;
  draw();
});

function mode(on) {
  pause();
  placing = on;
  title.textContent = on ? 'Place rafts' : dirty ? 'Last test' : shore ? 'Coastal rescue' : 'Open water';
  canvas.toggleAttribute('data-place', on);
  placement.hidden = !on;
  if (weather) weather.disabled = on;
  section.querySelector('.flight-time').hidden = on;
  edit.querySelector('[data-edit]').setAttribute('aria-pressed', String(on));
  draw();
}
if (edit) {
  const rows = [...edit.querySelectorAll('.rescue-points > div')];
  function syncCount() {
    const n = +edit.elements.crews.value;
    rows.forEach((row, i) => {
      row.hidden = i >= n;
      for (const box of row.querySelectorAll('input')) box.disabled = row.hidden;
    });
    const index = Math.min(n - 1, +selected.value);
    selected.replaceChildren(...rows.slice(0, n).map((_, i) => new Option('Crew ' + (i + 1), i)));
    selected.value = index;
  }
  function changed() {
    dirty = true;
    const seen = [[0, 0]];
    for (const row of rows) {
      const [east, north] = row.querySelectorAll('input');
      east.setCustomValidity('');
      if (row.hidden || !east.value || !north.value) continue;
      const x = +east.value, y = +north.value;
      if (shore && Number.isInteger(x) && Number.isInteger(y) && Math.max(Math.abs(x), Math.abs(y)) <= shore.half && !shore.clear(x, y)) {
        east.setCustomValidity('Choose blue water connected to the launch.');
      } else if (seen.some(([px, py]) => Math.hypot(x - px, y - py) < 20)) {
        east.setCustomValidity('Keep each raft 20 metres from the start and other crews.');
      }
      seen.push([x, y]);
    }
    report.dataset.changed = '';
    if (!placing) title.textContent = 'Last test';
    edit.querySelector('[data-dirty]').textContent = 'Route settings changed. Test again to update the replay and times.';
    draw();
  }
  edit.addEventListener('input', event => {
    if (event.target.name === 'label') return;
    if (event.target.name === 'crews') syncCount();
    changed();
  });
  edit.querySelector('[data-edit]').addEventListener('click', () => {
    mode(!placing);
    if (placing) canvas.scrollIntoView({ block: 'center' });
  });
  section.querySelector('[data-done]').addEventListener('click', () => {
    mode(false);
    edit.scrollIntoView({ block: 'start' });
  });
  selected.addEventListener('change', draw);
  canvas.addEventListener('click', event => {
    if (!placing) return;
    const box = canvas.getBoundingClientRect();
    const [x, y] = toPoint(event.clientX - box.left, event.clientY - box.top);
    if (Math.abs(x) > 180 || Math.abs(y) > 180) return;
    if (shore && !shore.clear(x, y)) {
      live.textContent = 'Too shallow or disconnected. Tap blue water.';
      return;
    }
    edit.elements['east' + selected.value].value = x;
    edit.elements['north' + selected.value].value = y;
    changed();
  });
  syncCount();
}
new ResizeObserver(draw).observe(canvas);
weatherChanged();
