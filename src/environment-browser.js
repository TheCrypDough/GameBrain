import { clothDefaults, environmentWaves, parseEnvironment, sampleEnvironment, sampleWater, sampleWind, stormCoverage, stormDefaults,
  stormFlash, stormPeriod, stormStrike } from '/environment/sampler.mjs';

const root = document.querySelector('[data-environment-preview]');
const timeline = document.querySelector('[name=timeline]');
const play = root.querySelector('[data-play]');
const scrub = root.querySelector('[type=range]');
const canvas = root.querySelector('canvas');
const context = canvas.getContext('2d');
const output = root.querySelector('[data-conditions]');
const status = root.querySelector('[data-preview-status]');
const comparison = root.querySelector('[data-original]');
const original = comparison && parseEnvironment(comparison.dataset.original);
const score = root.querySelector('[data-score]');
const plot = score?.querySelector('canvas').getContext('2d');
const sourceView = () => comparison?.querySelector('[value=source]').checked;
let tracks;
const editor = document.querySelector('[data-keyframe-editor]');
const form = editor.closest('form');
const keyframes = editor.querySelector('[data-keyframes]');
const inputs = [...editor.querySelectorAll('[data-keyframe-field]')];
const editorStatus = editor.querySelector('[data-keyframe-status]');
const stormEditor = form.querySelector('[data-storm-editor]');
const stormToggle = stormEditor.querySelector('[data-storm-enabled]');
const thunderToggle = stormEditor.querySelector('[data-storm-thunder]');
const stormInputs = [...stormEditor.querySelectorAll('[data-storm-field]')];
const stormStatus = stormEditor.querySelector('[data-storm-status]');
const clothEditor = form.querySelector('[data-cloth-editor]');
const clothToggle = clothEditor.querySelector('[data-cloth-enabled]');
const clothInputs = [...clothEditor.querySelectorAll('[data-cloth-field]')];
const clothStatus = clothEditor.querySelector('[data-cloth-status]');
const add = editor.querySelector('[data-add-keyframe]');
const remove = editor.querySelector('[data-remove-keyframe]');
const terrain = document.querySelector('[name=terrainVersion]');
const coastalWaves = document.querySelector('[name=coastalWaves]');
const regionalWater = document.querySelector('[name=regionalWater]');
const woodland = document.querySelector('[name=woodland]');
const city = document.querySelector('[name=cityVersion]');
const traffic = document.querySelector('[name=traffic]');
const extent = document.querySelector('[data-terrain-extent]');
const citySelection = document.querySelector('[data-city-selection]');
const companions = [...document.querySelectorAll('[data-landscape-tile]')];
let profile;
let waves;
let frame = 0;
let cityUsesRegion = false;
let started = null;
let position = 0;
let selected = 0;

function sky(wet) {
  return `rgb(${Math.round(164 - wet * 69)}, ${Math.round(199 - wet * 75)}, ${Math.round(203 - wet * 69)})`;
}

function drawClouds(width, horizon, coverage, drift) {
  for (let layer = 0; layer < 3; layer++) {
    context.beginPath();
    context.moveTo(0, 0);
    for (let x = 0; x <= width; x += 8) {
      const position = x - drift * (0.32 + layer * 0.14);
      const detail = Math.sin(position * 0.02 + layer * 2.7) + Math.sin(position * 0.051 - layer * 1.3) * 0.33;
      const bottom = horizon * (coverage * (0.57 - layer * 0.15) + 0.09 + detail * coverage * 0.15);
      context.lineTo(x, bottom);
    }
    context.lineTo(width, 0);
    context.fillStyle = `rgba(42, 53, 72, ${0.23 * coverage})`;
    context.fill();
  }
}

function prepareComparison() {
  if (!comparison) return;
  comparison.querySelector('[value=pass]').checked = true;
  score.hidden = false;
  const buttons = root.querySelector('[data-beats]');
  buttons.replaceChildren(...profile.keyframes.map(({ at }, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet';
    button.textContent = at + ' s';
    button.addEventListener('click', () => {
      keyframes.value = String(index);
      keyframes.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return button;
  }));
  const duration = Math.max(profile.keyframes.at(-1).at, original.keyframes.at(-1).at);
  const times = [...new Set([...Array.from({ length: 151 }, (_, i) => duration * i / 150),
    ...profile.keyframes.map(key => key.at), ...original.keyframes.map(key => key.at)])].sort((a, b) => a - b);
  const samples = [original, profile].map(item => times.map(time => sampleEnvironment(item, time)));
  tracks = { duration, times, rows: [
    ['Rain', '#a1d8ff', state => state.rain],
    ['Wind', '#abd89c', state => Math.hypot(state.windEast, state.windNorth)],
    ['Waves', '#f3bf67', state => state.waveHeight]
  ].map(([label, color, measure]) => {
    const lines = samples.map(line => line.map(measure));
    return { label, color, lines, max: Math.max(0.01, ...lines.flat()) };
  }) };
}

function drawComparison(time) {
  if (!plot) return;
  const { width, height } = plot.canvas;
  const x = at => 110 + at / tracks.duration * (width - 124);
  plot.fillStyle = '#141514';
  plot.fillRect(0, 0, width, height);
  plot.font = '24px system-ui';
  tracks.rows.forEach(({ color, label, lines, max }, i) => {
    const base = i * 78 + 68;
    plot.fillStyle = color;
    plot.fillText(label, 12, base - 19);
    for (const active of [false, true]) {
      const line = lines[Number(active !== sourceView())];
      plot.strokeStyle = active ? color : '#bbb9ae';
      plot.lineWidth = active ? 4 : 2;
      plot.setLineDash(active ? [] : [5, 6]);
      plot.beginPath();
      line.forEach((value, j) => plot.lineTo(x(tracks.times[j]), base - 55 * value / max));
      plot.stroke();
    }
  });
  plot.fillStyle = '#f5f1e7';
  plot.fillRect(x(time) - 1, 0, 2, height);
}

function draw(time, scene = sourceView() ? original : profile) {
  if (!profile) return;
  drawComparison(time);
  const state = sampleEnvironment(scene, time);
  position = time;
  scrub.value = time;
  scrub.setAttribute('aria-valuetext', `${time.toFixed(1)} seconds`);
  const clouds = scene.storm && stormCoverage(scene.storm, state);
  const flash = scene.storm && stormFlash(stormStrike(scene, Math.floor(time / stormPeriod)), time);
  const cloudText = scene.storm ? ` · Cloud cover ${Math.round(clouds * 100)}%` : '';
  output.textContent = `${time.toFixed(1)} s · Rain ${state.rain.toFixed(1)} mm/h · Wind ${Math.hypot(state.windEast, state.windNorth).toFixed(1)} m/s · Visibility ${Math.round(state.visibility)} m${cloudText} · Waves ${state.waveHeight.toFixed(2)} m`;
  if (!context) return;

  const { width, height } = canvas;
  const wet = Math.min(state.rain / 46, 1);
  const horizon = height * 0.42;
  const waterAt = (x, depth) => sampleWater(scene, waves, state, x / 16 - 22, depth) - scene.waterLevel;
  context.fillStyle = sky(wet);
  context.fillRect(0, 0, width, height);
  if (clouds > 0) drawClouds(width, horizon, clouds, state.windDriftEast);
  context.fillStyle = '#4a6264';
  context.beginPath();
  context.moveTo(0, horizon);
  for (let x = 0; x <= width; x += 20) {
    const ridge = Math.sin(x * 0.014) * Math.cos(x * 0.032) * 14 + Math.sin(x * 0.006) * 15;
    context.lineTo(x, horizon - 24 - ridge);
  }
  context.lineTo(width, horizon + 16);
  context.lineTo(0, horizon + 16);
  context.fill();
  context.globalAlpha = Math.max(0, 1 - state.visibility / 240) * 0.75;
  context.fillStyle = sky(wet);
  context.fillRect(0, 0, width, horizon + 16);
  context.globalAlpha = 1;
  context.fillStyle = '#13585e';
  context.fillRect(0, horizon + 10, width, height - horizon);

  for (let depth = 0; depth < 9; depth++) {
    context.beginPath();
    for (let x = 0; x <= width; x += 8) {
      const y = horizon + 20 + depth ** 1.42 * 8 - waterAt(x, depth * 1.8) * (8 + depth * 1.9);
      if (x === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.lineWidth = 1.4;
    context.strokeStyle = depth % 3 === 0 ? '#5b9694' : '#317578';
    context.stroke();
  }

  const buoyX = width * 0.49 + Math.sin(state.driftEast / 8) * width * 0.16;
  const buoyY = height * 0.68 - waterAt(buoyX, 8) * 20;
  context.fillStyle = '#e79258';
  context.fillRect(buoyX - 15, buoyY - 3, 30, 8);
  context.fillRect(buoyX, buoyY - 24, 3, 23);
  context.fillRect(buoyX + 3, buoyY - 23, 14, 7);

  context.fillStyle = '#293d3c';
  context.beginPath();
  context.moveTo(0, height);
  context.lineTo(0, height - 35);
  context.lineTo(width * 0.25, height - 17);
  context.lineTo(width * 0.51, height);
  context.fill();
  context.strokeStyle = '#b4bd86';
  for (let i = 0; i < 27; i++) {
    const x = 3 + i * 11;
    const base = height - 34 + i * 0.91;
    const rise = 12 + 12 * (1 + Math.sin(i * 2.7 + scene.seed)) / 2;
    const wind = sampleWind(scene, state, x / 16 - 22, 15);
    const bend = Math.tanh(wind.east * Math.hypot(wind.east, wind.north) / 190) * rise * 0.79;
    context.beginPath();
    context.moveTo(x, base);
    context.quadraticCurveTo(x, base - rise * 0.6, x + bend, base - rise);
    context.stroke();
  }

  context.strokeStyle = 'rgba(218, 242, 242, 0.42)';
  context.lineWidth = 1;
  context.beginPath();
  for (let i = 0; i < Math.round(120 * wet); i++) {
    const x = ((i * 137 + time * state.windEast * 10) % width + width) % width;
    const y = (i * 89 + time * 174) % height;
    context.moveTo(x, y);
    context.lineTo(x + state.windEast * 0.31, y + 10);
  }
  context.stroke();
  if (flash > 0.03) {
    context.fillStyle = `rgba(173, 198, 241, ${flash * 0.39})`;
    context.fillRect(0, 0, width, height);
  }
}

function pause() {
  cancelAnimationFrame(frame);
  frame = 0;
  started = null;
  play.textContent = 'Play preview';
}

function tick(now) {
  started ??= now - position * 1000;
  const time = Math.min(Number(scrub.max), (now - started) / 1000);
  if (time - position > 0.03 || time === Number(scrub.max)) draw(time);
  if (time === Number(scrub.max)) pause();
  else frame = requestAnimationFrame(tick);
}

function loadTimeline() {
  pause();
  try {
    profile = parseEnvironment(timeline.value);
    waves = environmentWaves(profile.seed);
    scrub.max = profile.keyframes.at(-1).at;
    play.disabled = false;
    scrub.disabled = false;
    status.textContent = '';
    editor.disabled = false;
    stormEditor.disabled = false;
    clothEditor.disabled = false;
    stormStatus.textContent = '';
    clothStatus.textContent = '';
    stormToggle.checked = Boolean(profile.storm);
    const settings = profile.storm ?? stormDefaults;
    thunderToggle.checked = settings.thunder;
    thunderToggle.disabled = !profile.storm;
    for (const input of stormInputs) {
      const field = input.dataset.stormField;
      input.value = field === 'clearCoverage' ? settings[field] * 100 : settings[field];
      input.disabled = !profile.storm;
    }
    clothToggle.checked = Boolean(profile.cloth);
    for (const input of clothInputs) {
      input.value = (profile.cloth ?? clothDefaults)[input.dataset.clothField];
      input.disabled = !profile.cloth;
    }
    selected = Math.min(selected, profile.keyframes.length - 1);
    displayKeyframes();
    prepareComparison();
    draw(Math.min(Number(scrub.max), position));
  } catch (error) {
    profile = undefined;
    if (score) score.hidden = true;
    play.disabled = true;
    scrub.disabled = true;
    editor.disabled = true;
    stormEditor.disabled = true;
    clothEditor.disabled = true;
    status.textContent = error.message;
  }
}

function showTerrainExtent() {
  if (coastalWaves) coastalWaves.disabled = !terrain.value;
  if (regionalWater) regionalWater.disabled = !terrain.value;
  if (woodland) woodland.disabled = !terrain.value;
  if (traffic) {
    traffic.disabled = !city?.selectedOptions[0]?.hasAttribute('data-paved');
    if (traffic.disabled) traffic.value = 'off';
  }
  const cityTiles = city?.selectedOptions[0]?.dataset.cityTiles;
  const required = cityTiles && new Set(cityTiles.split(' '));
  for (const tile of companions) {
    const isPrimary = tile.dataset.landscapeTile === terrain.value;
    tile.disabled = Boolean(required) || isPrimary;
    if (required) tile.checked = required.has(tile.dataset.landscapeTile);
    else if (isPrimary || cityUsesRegion) tile.checked = false;
  }
  cityUsesRegion = Boolean(required);
  const summary = terrain.selectedOptions[0]?.dataset.terrain;
  if (!summary) {
    extent.textContent = terrain.value ? 'Pin both files for this terrain before exporting it again.' : '';
    return;
  }
  const { grid, min, max } = JSON.parse(summary);
  extent.textContent = `East ${grid.westMeters} to ${grid.eastMeters} m · North ${grid.southMeters} to ${grid.northMeters} m · Up ${min.toFixed(2)} to ${max.toFixed(2)} m`;
}

function displayKeyframes() {
  const keys = profile.keyframes;
  keyframes.replaceChildren(...keys.map((key, index) => new Option(`${key.at} s`, index)));
  keyframes.value = selected;
  for (const input of inputs) {
    input.value = keys[selected][input.dataset.keyframeField];
    input.readOnly = selected === 0 && input.dataset.keyframeField === 'at';
  }
  add.disabled = keys.length >= 48;
  remove.disabled = selected === 0 || keys.length <= 2;
}

function updateKeyframes(keys, selectedIndex) {
  try {
    const source = JSON.stringify({ ...profile, keyframes: keys }, null, 2);
    parseEnvironment(source);
    timeline.value = source;
    selected = selectedIndex;
    editorStatus.textContent = '';
    loadTimeline();
    draw(keys[selected].at);
  } catch (error) {
    editorStatus.textContent = error.message;
  }
}

function editKeyframe(input) {
  const keys = profile.keyframes.map(key => ({ ...key }));
  keys[selected][input.dataset.keyframeField] = input.valueAsNumber;
  updateKeyframes(keys, selected);
}

stormEditor.addEventListener('change', () => {
  const settings = { ...profile };
  delete settings.storm;
  if (stormToggle.checked) {
    const [base, depth, coverage] = stormInputs.map(input => input.valueAsNumber);
    settings.storm = { base, depth, clearCoverage: coverage / 100, thunder: thunderToggle.checked };
  }
  try {
    const source = JSON.stringify(settings, null, 2);
    parseEnvironment(source);
    timeline.value = source;
    loadTimeline();
  } catch (error) {
    stormStatus.textContent = error.message;
  }
});

function editCloth() {
  const settings = { ...profile };
  delete settings.cloth;
  if (clothToggle.checked) {
    if (garmentOperator) garmentOperator.value = '';
    delete settings.garment;
    const [material, width, length] = clothInputs;
    settings.cloth = { material: material.value, width: width.valueAsNumber, length: length.valueAsNumber };
  }
  try {
    const source = JSON.stringify(settings, null, 2);
    parseEnvironment(source);
    timeline.value = source;
    loadTimeline();
  } catch (error) {
    clothStatus.textContent = error.message;
  }
}
const garmentOperator = document.querySelector('[data-garment-operator]');
garmentOperator?.addEventListener('change', () => {
  if (garmentOperator.value && clothToggle.checked) {
    clothToggle.checked = false;
    editCloth();
  }
});
clothEditor.addEventListener('change', editCloth);

comparison?.addEventListener('change', () => {
  if (!profile) return;
  pause();
  const scene = sourceView() ? original : profile;
  waves = environmentWaves(scene.seed);
  scrub.max = scene.keyframes.at(-1).at;
  draw(Math.min(position, Number(scrub.max)));
});

editor.addEventListener('change', event => {
  if (event.target === keyframes) {
    pause();
    if (comparison) {
      comparison.querySelector('[value=pass]').checked = true;
      waves = environmentWaves(profile.seed);
      scrub.max = profile.keyframes.at(-1).at;
    }
    selected = Number(keyframes.value);
    editorStatus.textContent = '';
    displayKeyframes();
    draw(profile.keyframes[selected].at);
  } else if (event.target.dataset.keyframeField) {
    editKeyframe(event.target);
  }
});
add.addEventListener('click', () => {
  const keys = [...profile.keyframes];
  const previous = keys[selected];
  const next = keys[selected + 1];
  const at = next ? (previous.at + next.at) / 2 : Math.min(900, previous.at + 5);
  const rounded = Math.round(at * 1000) / 1000;
  keys.splice(selected + 1, 0, { ...previous, at: rounded });
  updateKeyframes(keys, selected + 1);
});
remove.addEventListener('click', () => {
  const keys = profile.keyframes.filter((_, index) => index !== selected);
  updateKeyframes(keys, selected - 1);
});

play.addEventListener('click', () => {
  if (frame) return pause();
  if (position >= Number(scrub.max)) draw(0);
  play.textContent = 'Pause preview';
  frame = requestAnimationFrame(tick);
});
scrub.addEventListener('input', () => {
  pause();
  draw(Number(scrub.value));
});
timeline.addEventListener('change', () => {
  editorStatus.textContent = '';
  loadTimeline();
});
form.addEventListener('submit', event => {
  const focused = document.activeElement;
  if (profile && inputs.includes(focused) && focused.valueAsNumber !== profile.keyframes[selected][focused.dataset.keyframeField]) {
    editKeyframe(focused);
  }
  if (profile?.cloth && clothInputs.includes(focused)) editCloth();
  if (status.textContent || editorStatus.textContent || stormStatus.textContent || clothStatus.textContent) event.preventDefault();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
terrain.addEventListener('change', () => {
  if (city?.value && city.selectedOptions[0].dataset.terrainVersion !== terrain.value) {
    city.value = '';
    citySelection.textContent = 'Choose a district built on the selected terrain.';
  }
  showTerrainExtent();
});
city?.addEventListener('change', () => {
  const source = city.selectedOptions[0]?.dataset.terrainVersion;
  if (source) terrain.value = source;
  citySelection.textContent = city.selectedOptions[0]?.dataset.cityTiles ? 'This district uses its saved terrain region.' : '';
  showTerrainExtent();
});
showTerrainExtent();
editor.hidden = false;
stormEditor.hidden = false;
clothEditor.hidden = false;
document.querySelector('[data-environment-json]').open = false;
loadTimeline();
