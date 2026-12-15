import './stage-scene.js';
import { rate, stageSound } from './stage-sound.mjs';
import { audition } from './sound-audition.js';

const root = document.querySelector('.plan-stage');
const one = selector => root.querySelector(selector);
const all = selector => [...root.querySelectorAll(selector)];
const monitor = one('.fork-monitor');
const form = one('#direct-shots');
const canvas = one('canvas');
const context = canvas.getContext('2d', { alpha: false });
const rows = all('[data-shot]');
const selects = all('[data-select]');
const choices = all('[data-choice]');
const pause = one('[data-pause]');
const reset = one('[data-stop]');
const status = one('[data-status]');
const timer = one('[data-time]');
const wait = Number(monitor.dataset.wait);
const moving = monitor.dataset.mode === 'during';
const muted = one('[data-muted]');
const untimed = one('[data-untimed]');
const timed = () => wait && !untimed.checked;
let audio, source, frame, startTime, elapsed = 0, running = false;
let scene = 0, mode, selected, length, active = 0;
const duration = () => Number(form.elements['seconds' + scene].value);
const title = index => rows[index].querySelector('legend').textContent;
const shot = index => Object.fromEntries([...rows[index].querySelectorAll('select')].map(control =>
  [control.dataset.field, control.dataset.field === 'seconds' ? Number(control.value) : control.value]));
const label = index => choices[index - 1].textContent;

function draw() {
  const shotLength = duration();
  const t = Math.min(Math.max(0, shotLength - 1 / 24), elapsed);
  context.drawImage(window.stagePicture(shot(scene), Math.floor(t * 24) / 24, false), 0, 0);
  one('[data-title]').textContent = title(scene);
  monitor.dataset.scene = String(scene);
  timer.value = Math.min(elapsed, shotLength).toFixed(1) + ' / ' + shotLength + ' s';
}

function stopAudio() {
  source?.stop();
  source = null;
}

function playAudio() {
  stopAudio();
  if (!running || muted.checked || elapsed >= duration()) return;
  try {
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
    const pcm = stageSound(shot(scene));
    const buffer = audio.createBuffer(1, pcm.length, rate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
    source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start(0, elapsed);
  } catch {
    muted.checked = true;
    one('[data-change]').textContent = 'Audio unavailable. Check this scene on the host.';
  }
}

function halt() {
  running = false;
  cancelAnimationFrame(frame);
  stopAudio();
}

function clearChoices() {
  one('.fork-choice').hidden = true;
  selected = undefined;
  for (const button of choices) button.removeAttribute('aria-pressed');
}

function resetPlayer(index = active) {
  halt();
  clearChoices();
  scene = index;
  mode = undefined;
  elapsed = 0;
  reset.hidden = pause.hidden = true;
  status.textContent = 'Rehearsal · No footage needed';
  draw();
}

function showChoices(inMotion) {
  const panel = one('.fork-choice');
  if (panel.hidden) {
    panel.hidden = false;
    if (inMotion) for (const button of choices) button.setAttribute('aria-pressed', 'false');
    status.textContent = inMotion ? 'Choose before the cut' : 'Choose an ending';
  }
  if (timed()) {
    const left = Math.ceil((inMotion ? length : length + 5) - elapsed);
    timer.value = (selected ? 'Selected' : 'Without input') + ' · ' + label(selected || wait) + ' · ' + Math.max(1, left) + ' s';
  }
}

function tick(now) {
  if (!running) return;
  elapsed = Math.max(0, (now - startTime) / 1000);
  draw();
  if (scene === 0 && mode === 'play' && moving && timed() && elapsed >= length - 5) showChoices(true);
  if (elapsed >= length) {
    if (scene === 0 && mode === 'play') {
      if (timed() && (moving || elapsed >= length + 5)) return begin(selected || wait, 'play');
      showChoices(false);
      if (!timed()) {
        halt();
        pause.hidden = true;
        return;
      }
    } else if (scene === 0 && typeof mode === 'number') {
      return begin(mode, 'watch');
    } else {
      halt();
      pause.hidden = true;
      status.textContent = mode === 'solo' ? 'Shot complete' : 'End · ' + title(scene);
      return;
    }
  }
  frame = requestAnimationFrame(tick);
}

function soloCheck() {
  if (muted.checked) return 'Muted · Can you follow the action from the picture alone?';
  const { sound } = shot(scene);
  if (sound === 'silence') return 'Silence · Where would you expect to hear something?';
  const name = key => form.elements[key + scene].selectedOptions[0].text;
  const question = scene ? 'Does the sound give the ending away?' : 'Does the sound hurry your decision?';
  return name('sound') + ' · ' + name('cue') + ' · ' + question;
}

function resume() {
  for (const film of films) film.pause();
  running = true;
  pause.textContent = 'Pause';
  status.textContent = mode === 'solo' ? soloCheck() : mode === 'play' ? 'Playable film' : 'Watching a film';
  if (!one('.fork-choice').hidden) status.textContent = moving && timed() ? 'Choose before the cut' : 'Choose an ending';
  startTime = performance.now() - elapsed * 1000;
  playAudio();
  frame = requestAnimationFrame(tick);
}

function begin(index, how) {
  halt();
  clearChoices();
  mode = how;
  scene = index;
  elapsed = 0;
  length = duration();
  reset.hidden = pause.hidden = false;
  draw();
  resume();
}

function hold() {
  halt();
  status.textContent = 'Paused';
  pause.textContent = 'Resume';
}

pause.addEventListener('click', () => running ? hold() : resume());
reset.addEventListener('click', () => resetPlayer());
one('[data-play]').addEventListener('click', () => begin(0, 'play'));
all('[data-watch]').forEach((button, i) => button.addEventListener('click', () => begin(0, i + 1)));
choices.forEach((button, i) => button.addEventListener('click', () => {
  if (scene !== 0 || mode !== 'play') return;
  if (moving && timed() && elapsed < length) {
    selected = i + 1;
    choices.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    showChoices(true);
  } else begin(i + 1, 'play');
}));
muted.addEventListener('change', () => {
  playAudio();
  if (mode === 'solo' && running) status.textContent = soloCheck();
});
untimed?.addEventListener('change', () => resetPlayer(0));
document.addEventListener('visibilitychange', () => { if (document.hidden && running) hold(); });
window.addEventListener('pagehide', halt);
const films = all('video');
films.forEach(video => video.addEventListener('play', () => {
  if (running) hold();
  for (const other of films) if (other !== video) other.pause();
}));

// Keep just one unsaved rehearsal in the tab across a permission review.
// Scope to the source mission, without storing the brief or model replies.
const draftKey = 'gamebrain-plan-stage';
const identity = location.pathname + '/' + form.dataset.source;
const controls = all('[data-field]');
try {
  const item = JSON.parse(sessionStorage.getItem(draftKey));
  if (item?.identity === identity) {
    for (const control of controls) {
      const value = item.settings[control.name];
      if ([...control.options].some(option => option.value === value)) control.value = value;
    }
  }
} catch { /* Storage is optional for playback. */ }

function select(index, keepPosition = false) {
  active = index;
  rows.forEach((row, i) => {
    row.hidden = index !== i;
    const silent = form.elements['sound' + i].value === 'silence';
    const shift = row.querySelector('[data-shift]');
    shift.hidden = silent;
    row.querySelector('[data-audition]').hidden = silent;
    shift.textContent = form.elements['cue' + i].value === 'start' ? 'Try late sound' : 'Try sound at the start';
    row.querySelector('[data-field=cue]').closest('label').hidden = silent;
    if (i === index) selects[i].setAttribute('aria-current', 'true');
    else selects[i].removeAttribute('aria-current');
  });
  const changes = controls.filter(control => !control.selectedOptions[0].defaultSelected);
  try {
    if (changes.length) sessionStorage.setItem(draftKey, JSON.stringify({ identity,
      settings: Object.fromEntries(controls.map(control => [control.name, control.value])) }));
    else if (JSON.parse(sessionStorage.getItem(draftKey))?.identity === identity) sessionStorage.removeItem(draftKey);
  } catch { /* Still allow a rehearsal when session storage is disabled. */ }
  one('button[type=reset]').hidden = !changes.length;
  one('[data-change]').textContent = changes.length ? 'Changes in this tab · ' +
    changes.map(control => control.selectedOptions[0].text).join(' · ') : '';
  if (!keepPosition) resetPlayer();
}

selects.forEach((button, i) => button.addEventListener('click', () => select(i)));
rows.forEach((row, i) => {
  row.querySelector('[data-audition]').addEventListener('click', () => {
    if (running) hold();
    for (const film of films) film.pause();
    const edges = i ? [{ label: 'From ' + title(0), shot: shot(0), before: true }] :
      [1, 2].map(next => ({ label: 'Into ' + title(next), shot: shot(next) }));
    const view = audition({ shot: shot(i), title: title(i), edges });
    if (form.dataset.crew) {
      const crew = JSON.parse(form.dataset.crew);
      view.setCrew({ editor: crew.editor, proposal: crew.shots[i] });
    }
    view.action.textContent = 'Use B in rehearsal';
    view.action.addEventListener('click', () => {
      form.elements['cue' + i].value = view.cue.value;
      select(i, true);
      view.dismiss();
    });
  });
  row.querySelector('[data-solo]').addEventListener('click', () => {
    begin(i, 'solo');
    monitor.scrollIntoView({ block: 'nearest' });
  });
  row.querySelector('[data-shift]').addEventListener('click', () => {
    const cue = form.elements['cue' + i];
    cue.value = cue.value === 'start' ? 'late' : 'start';
    select(i);
    begin(i, 'solo');
    monitor.scrollIntoView({ block: 'nearest' });
  });
});
form.addEventListener('change', () => select(active));
form.addEventListener('reset', () => setTimeout(() => select(active)));
select(0);
