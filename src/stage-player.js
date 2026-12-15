import './stage-scene.js';
import { rate, stageSound } from './stage-sound.mjs';

const monitor = document.querySelector('.stage-monitor');
const canvas = monitor.querySelector('canvas');
const picture = canvas.getContext('2d', { alpha: false });
const seek = monitor.querySelector('[data-seek]');
const original = monitor.querySelector('[data-original]');
const edit = monitor.querySelector('[data-edit]');
const pause = monitor.querySelector('[data-pause]');
const status = monitor.querySelector('[data-status]');
const rows = [...document.querySelectorAll('#stage-settings fieldset')];
const settings = document.querySelector('#stage-settings');
const reset = settings.querySelector('[data-reset]');
const change = monitor.querySelector('[data-change]');
const controls = [...settings.querySelectorAll('select')];
const key = 'studio-rehearsal';
let audio, source, sequence, started, frame, generation = 0;
let position = 0, length = 0, label;

// One unsaved edit in this tab. Keep only menu choices and their exact
// board route across a permissions or planning handoff. No writing or media.
function describeEdit() {
  const changes = controls.filter(control => !control.selectedOptions[0].defaultSelected);
  reset.hidden = change.hidden = !changes.length;
  if (!changes.length) return;
  const first = changes[0];
  const before = [...first.options].find(option => option.defaultSelected);
  const number = Number(first.closest('fieldset').dataset.shot) + 1;
  const more = changes.length > 1 ? ` · +${changes.length - 1} more` : '';
  change.textContent = `My edit · Shot ${number} · ${before.text} → ${first.selectedOptions[0].text}${more}`;
}
function remember() {
  describeEdit();
  try {
    if (reset.hidden) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify({ path: location.pathname,
      values: Object.fromEntries(controls.map(control => [control.name, control.value])) }));
  } catch { /* The rehearsal also works with browser storage disabled. */ }
}

function read(original) {
  return rows.map(row => {
    const shot = { number: Number(row.dataset.shot) + 1 };
    for (const select of row.querySelectorAll('select')) {
      const value = original ? [...select.options].find(option => option.defaultSelected).value : select.value;
      shot[select.dataset.field] = select.dataset.field === 'seconds' ? Number(value) : value;
    }
    return shot;
  });
}

function draw(at) {
  position = Math.min(at, length);
  seek.value = position;
  let local = Math.floor(Math.min(position, length - 1 / 24) * 24) / 24;
  for (const shot of sequence) {
    if (local < shot.seconds) {
      const image = window.stagePicture(shot, local, canvas.height > canvas.width);
      picture.drawImage(image, 0, 0);
      monitor.querySelector('[data-scene]').textContent = `${label} · Shot ${shot.number}`;
      break;
    }
    local -= shot.seconds;
  }
  monitor.querySelector('[data-clock]').textContent = `${position.toFixed(1)} / ${length} s`;
}

function stop() {
  generation++;
  cancelAnimationFrame(frame);
  source?.stop();
  source = null;
  pause.textContent = 'Resume';
}

function load(shots, name, at = 0) {
  stop();
  sequence = shots;
  length = shots.reduce((sum, shot) => sum + shot.seconds, 0);
  seek.max = length;
  label = name;
  draw(at);
}

function tick() {
  draw(audio.currentTime - started);
  if (position < length) frame = requestAnimationFrame(tick);
  else {
    stop();
    pause.disabled = true;
    status.textContent = label + ' ended. Your settings are unchanged.';
  }
}

async function play() {
  stop();
  const token = generation;
  try {
    audio ??= new AudioContext();
    await audio.resume();
    if (token !== generation) return;
    const buffer = audio.createBuffer(1, rate * length, rate);
    const samples = buffer.getChannelData(0);
    let offset = 0;
    for (const shot of sequence) {
      for (const sample of stageSound(shot)) samples[offset++] = sample / 32768;
    }
    source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    started = audio.currentTime - position;
    source.start(0, position);
    pause.disabled = false;
    pause.textContent = 'Pause';
    status.textContent = label + ' playing. Only stand-ins are included.';
    tick();
  } catch {
    stop();
    status.textContent = 'Allow sound to play this preview. You can still scrub the picture.';
  }
}

original.onclick = () => { load(read(true), original.textContent); play(); };
edit.onclick = () => { load(read(false), 'My edit'); play(); };
pause.onclick = () => {
  if (!source) return play();
  stop();
  status.textContent = label + ' paused.';
};
seek.oninput = () => {
  stop();
  draw(Number(seek.value));
  pause.disabled = position >= length;
  status.textContent = label + ' paused.';
};
for (const [i, row] of rows.entries()) {
  const button = row.querySelector('[data-audition]');
  button.hidden = false;
  button.onclick = () => {
    load([read(false)[i]], 'My edit');
    play();
    monitor.scrollIntoView({ block: 'nearest' });
  };
  row.onchange = () => {
    remember();
    const shots = read(false);
    const at = shots.slice(0, i).reduce((sum, shot) => sum + shot.seconds, 0);
    load(shots, 'My edit', at);
    pause.disabled = false;
    status.textContent = 'Ready from shot ' + shots[i].number + '. Play my edit starts at the beginning.';
  };
}
reset.onclick = () => {
  settings.reset();
  remember();
  load(read(false), 'My edit');
  pause.disabled = true;
  pause.textContent = 'Pause';
  status.textContent = 'Restored the settings for this rehearsal.';
};
window.addEventListener('pagehide', stop);
try {
  const saved = JSON.parse(sessionStorage.getItem(key));
  if (saved?.path === location.pathname) {
    for (const control of controls) {
      const value = saved.values[control.name];
      if ([...control.options].some(option => option.value === value)) control.value = value;
    }
  }
} catch { /* No draft available. */ }
describeEdit();
load(read(false), 'My edit');
pause.textContent = 'Pause';
original.disabled = edit.disabled = false;
