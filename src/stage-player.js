import './stage-scene.js';
import { rate, stageSound } from './stage-sound.mjs';

const monitor = document.querySelector('.stage-monitor');
const canvas = monitor.querySelector('canvas');
const picture = canvas.getContext('2d', { alpha: false });
const video = monitor.querySelector('video');
const seek = monitor.querySelector('[data-seek]');
const slate = monitor.querySelector('[data-stand-in]');
const follow = monitor.querySelector('[data-follow-shot]');
const original = monitor.querySelector('[data-original]');
const edit = monitor.querySelector('[data-edit]');
const pause = monitor.querySelector('[data-pause]');
const status = monitor.querySelector('[data-status]');
const rows = [...document.querySelectorAll('#stage-settings fieldset')];
const settings = document.querySelector('#stage-settings');
const draft = settings.hasAttribute('data-draft');
const extend = document.querySelector('form[data-extend-cut]');
const reset = settings.querySelector('[data-reset]');
const change = monitor.querySelector('[data-change]');
const save = monitor.querySelector('[data-save]');
const next = monitor.querySelector('[data-next]');
const proposal = monitor.querySelector('[data-trim]');
const apply = proposal?.querySelector('[data-apply]');
const playTeam = monitor.querySelector('[data-team-play]');
const tryTeam = monitor.querySelector('[data-team-try]');
const saveTiming = monitor.querySelector('button[value=timing]');
const buttons = [...monitor.querySelectorAll('[data-jump]')];
const controls = [...settings.querySelectorAll('fieldset select, fieldset input[type=number]')];
const storageKey = 'studio-rehearsal';
const initial = control => control.tagName === 'SELECT' ?
  [...control.options].find(option => option.defaultSelected).value : control.defaultValue;
const ms = value => Math.round(Number(value) * 1000);
const clock = value => Number((value / 1000).toFixed(3));

let audio, source, frame, sequence, label, undoTrim, beforeTeam;
let position = 0, duration = 0, generation = 0, running = false;

function describeEdit() {
  if (undoTrim && (undoTrim.control.value !== undoTrim.applied || undoTrim.take.value !== initial(undoTrim.take))) {
    undoTrim = undefined;
  }
  if (apply) apply.textContent = undoTrim ? 'Undo team trim' : 'Try in my edit';
  const changes = [];
  let footageChanged = false;
  for (const [i, row] of rows.entries()) {
    const take = row.querySelector('[data-take]');
    const selected = Boolean(take?.value);
    const fields = row.querySelector('.stage-fields');
    if (fields) fields.hidden = selected;
    if (take) {
      const trim = row.querySelector('.stage-trim');
      trim.hidden = !selected;
      for (const input of trim.querySelectorAll('input')) input.disabled = !selected;
      const note = row.querySelector('[data-duration]');
      if (note.dataset.src !== take.selectedOptions[0]?.dataset.src) note.textContent = '';
    }
    const changed = [...row.querySelectorAll('select, input[type=number]')].filter(control => {
      if (control === take) return control.value !== initial(control);
      if (control.dataset.field) return !selected && control.value !== initial(control);
      return selected && (control.value === '' || ms(initial(control)) !== ms(control.value));
    });
    footageChanged ||= changed.some(control => !control.dataset.field);
    for (const control of changed) {
      const before = control.tagName === 'SELECT' ? [...control.options].find(option => option.defaultSelected).text : initial(control) + ' s';
      const after = control.tagName === 'SELECT' ? control.selectedOptions[0].text : control.value + ' s';
      changes.push('Shot ' + (i + 1) + ' · ' + before + ' → ' + after);
    }
  }
  if (extend) extend.hidden = footageChanged;
  if (save) {
    save.hidden = !footageChanged;
    next.hidden = footageChanged;
    if (saveTiming) saveTiming.hidden = footageChanged;
  }
  if (tryTeam) {
    if (beforeTeam?.some(([control]) => control.value !== control.dataset.team)) beforeTeam = undefined;
    tryTeam.disabled = footageChanged;
    tryTeam.textContent = beforeTeam ? 'Undo team settings' : 'Try team settings';
  }
  reset.hidden = change.hidden = !changes.length;
  change.textContent = changes.length ? 'My edit · ' + changes[0] + (changes.length > 1 ? ' · +' + (changes.length - 1) + ' more' : '') : '';
}

// One tab-local rehearsal, keyed to a single board version. Keep menu values,
// opaque version IDs and times only. Never cache the media or the writing.
function remember(path = location.pathname, fields = controls) {
  describeEdit();
  if (draft) return;
  try {
    if (reset.hidden) sessionStorage.removeItem(storageKey);
    else sessionStorage.setItem(storageKey, JSON.stringify({ path,
      values: Object.fromEntries(fields.map(control => [control.name, control.value])) }));
  } catch { /* The rehearsal also works with browser storage disabled. */ }
}

function read(mode, only) {
  const value = control => mode === 'edit' ? control.value :
    mode === 'suggestion' && control.dataset.team ? control.dataset.team : initial(control);
  const shots = [];
  let offset = 0;
  for (const [i, row] of rows.entries()) {
    if (only !== undefined && only !== i) continue;
    const shot = { index: i, number: i + 1, offset };
    if (follow) shot.picture = draft ? value(settings.elements['picture' + i]) :
      row.querySelector('[data-saved-direction]').textContent;
    const take = row.querySelector('[data-take]');
    if (take && value(take)) {
      const selected = [...take.options].find(option => option.value === value(take));
      const from = value(row.querySelector('[data-in]'));
      const to = value(row.querySelector('[data-out]'));
      const trim = mode === 'team' && Number(proposal.dataset.trim) === i;
      shot.start = trim ? Number(proposal.dataset.start) : ms(from);
      shot.end = trim ? Number(proposal.dataset.end) : ms(to);
      shot.url = selected.dataset.src;
      if (!from || !to || shot.start < 0 || shot.end > 3600000 || shot.end - shot.start < 100) {
        throw new Error('Shot ' + shot.number + ' needs an in and out point at least 0.1 s apart.');
      }
      shot.length = shot.end - shot.start;
    } else {
      for (const select of row.querySelectorAll('[data-field]')) {
        shot[select.dataset.field] = select.dataset.field === 'seconds' ? Number(value(select)) : value(select);
      }
      shot.length = shot.seconds * 1000;
    }
    offset += shot.length;
    shots.push(shot);
  }
  return shots;
}

function stop() {
  generation++;
  running = false;
  cancelAnimationFrame(frame);
  video.onloadedmetadata = video.onerror = video.onended = null;
  video.pause();
  source?.stop();
  source = null;
  pause.textContent = 'Resume';
}

function unavailable(message) {
  stop();
  pause.disabled = true;
  status.textContent = message;
}

function update(at) {
  position = Math.max(0, Math.min(at, duration));
  seek.value = position / 1000;
  monitor.querySelector('[data-clock]').textContent = (position / 1000).toFixed(1) + ' / ' + clock(duration) + ' s';
}

function paint(shot) {
  const local = Math.min(shot.seconds - 1 / 24, Math.max(0, position - shot.offset) / 1000);
  picture.drawImage(window.stagePicture(shot, Math.floor(local * 24) / 24, canvas.height > canvas.width), 0, 0);
}

function advance(shot, token) {
  if (token !== generation) return;
  const end = shot.offset + shot.length;
  if (end < duration) return present(end, true);
  stop();
  update(duration);
  pause.disabled = true;
  status.textContent = label + ' ended. Your settings are unchanged.';
}

// Follow each source's own clock. A buffering video cannot eat into the
// next shot, and a long take never requires a sequence-sized audio buffer.
function playVideo(shot, local, play, token) {
  if (!shot.url) {
    video.removeAttribute('src');
    video.load();
    return unavailable('Shot ' + shot.number + ' needs its Library version pinned again. Choose another take or re-pin it.');
  }
  const problem = 'Shot ' + shot.number + ' could not play. Check the pinned video and browser format.';
  const ready = async () => {
    if (token !== generation) return;
    const length = ms(video.duration);
    const row = rows[shot.index];
    if (Number.isFinite(length) && row.querySelector('[data-take]').selectedOptions[0]?.dataset.src === shot.url) {
      const note = row.querySelector('[data-duration]');
      note.dataset.src = shot.url;
      note.textContent = 'Source length · ' + clock(length) + ' s';
    }
    if (length < shot.end) return unavailable('Shot ' + shot.number + ' ends after its source. Set Out to ' + clock(length) + ' s or earlier.');
    video.currentTime = (shot.start + Math.min(local, shot.length - 1)) / 1000;
    if (!play) return;
    try {
      await video.play();
    } catch (error) {
      if (token !== generation) return;
      if (error.name !== 'NotAllowedError') return unavailable(problem);
      stop();
      status.textContent = 'Tap Resume to play shot ' + shot.number + ' with sound.';
      return;
    }
    if (token !== generation) return;
    status.textContent = label + ' playing · Library footage';
    const tick = () => {
      if (token !== generation) return;
      const elapsed = Math.max(0, ms(video.currentTime) - shot.start);
      if (elapsed >= shot.length || video.ended) return advance(shot, token);
      update(shot.offset + elapsed);
      frame = requestAnimationFrame(tick);
    };
    video.onended = () => advance(shot, token);
    tick();
  };
  video.onerror = () => { if (token === generation) unavailable(problem); };
  if (video.getAttribute('src') !== shot.url || video.error) {
    video.onloadedmetadata = ready;
    video.src = shot.url;
  } else if (video.readyState >= 1) void ready();
  else video.onloadedmetadata = ready;
}

async function playDrawing(shot, local, token) {
  paint(shot);
  try {
    audio ??= new AudioContext();
    await audio.resume();
    if (token !== generation) return;
    const buffer = audio.createBuffer(1, rate * shot.seconds, rate);
    const samples = buffer.getChannelData(0);
    let offset = 0;
    for (const sample of stageSound(shot)) samples[offset++] = sample / 32768;
    source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    const started = audio.currentTime - local / 1000;
    source.start(0, local / 1000);
    status.textContent = label + ' playing · Animated stand-in';
    const tick = () => {
      if (token !== generation) return;
      const elapsed = ms(audio.currentTime - started);
      if (elapsed >= shot.length) return advance(shot, token);
      update(shot.offset + elapsed);
      paint(shot);
      frame = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    if (token === generation) unavailable('Allow sound to play this preview. You can still scrub the picture.');
  }
}

function present(at, play) {
  stop();
  update(at);
  const shot = sequence.find(item => item.offset + item.length > position) ?? sequence.at(-1);
  const local = position - shot.offset;
  running = play && position < duration;
  pause.textContent = running || position >= duration ? 'Pause' : 'Resume';
  pause.disabled = position >= duration;
  for (const button of buttons) {
    if (Number(button.dataset.jump) === shot.index) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  const clip = shot.start !== undefined;
  canvas.hidden = clip;
  video.hidden = !clip;
  if (slate) slate.hidden = clip;
  if (follow) follow.textContent = shot.picture;
  monitor.querySelector('[data-scene]').textContent = label + ' · Shot ' + shot.number;
  status.textContent = running ? 'Preparing shot ' + shot.number + '…' : label + ' paused.';
  if (clip) playVideo(shot, local, running, generation);
  else if (running) void playDrawing(shot, local, generation);
  else paint(shot);
}

function load(mode, play = false, index, solo = false) {
  if (mode !== 'original') monitor.dispatchEvent(new Event('leave-saved-replay'));
  try {
    sequence = read(mode, solo ? index : undefined);
    if (draft) {
      const format = settings.elements.format;
      const tall = (follow && mode === 'original' ? initial(format) : format.value) === 'portrait';
      canvas.parentElement.classList.toggle('tall', tall);
      canvas.width = tall ? 720 : 1280;
      canvas.height = tall ? 1280 : 720;
    }
    label = mode === 'team' ? 'Team trim' : mode === 'suggestion' ? 'Team timing' :
      mode === 'edit' ? 'My edit' : original.textContent;
    duration = sequence.at(-1).offset + sequence.at(-1).length;
    seek.max = duration / 1000;
    for (const shot of sequence) buttons[shot.index].dataset.kind = shot.start === undefined ? 'stand-in' : 'clip';
    if (play && sequence.some(shot => shot.seconds)) {
      audio ??= new AudioContext();
      void audio.resume().catch(() => {});
    }
    present(sequence.find(shot => shot.index === index)?.offset ?? 0, play);
  } catch (error) {
    unavailable(error.message);
  }
}

original.onclick = () => load('original', true);
edit.onclick = () => load('edit', true);
monitor.addEventListener('rehearse-shot', event => load('edit', true, event.detail));
monitor.addEventListener('replay-kept', event => load('original', true, event.detail));
pause.onclick = () => {
  if (!running) return present(position, true);
  stop();
  status.textContent = label + ' paused.';
};
seek.oninput = () => present(ms(seek.value), false);
for (const [i, row] of rows.entries()) {
  const button = row.querySelector('[data-audition]');
  button.hidden = false;
  button.onclick = () => {
    load('edit', true, i, true);
    monitor.scrollIntoView({ block: 'nearest' });
  };
  buttons[i].onclick = () => {
    const shot = sequence?.find(shot => shot.index === i);
    if (shot && sequence.length === rows.length) present(shot.offset, running);
    else load('edit', false, i);
  };
  row.oninput = event => {
    if (event.target.type === 'number') remember();
  };
  row.onchange = event => {
    if (!controls.includes(event.target)) return;
    remember();
    load('edit', false, i);
  };
}
if (proposal) {
  proposal.querySelector('[data-compare]').onclick = () => load('team', true);
  apply.onclick = () => {
    const index = Number(proposal.dataset.trim);
    const row = rows[index];
    const take = row.querySelector('[data-take]');
    if (take.value !== initial(take)) {
      status.textContent = 'The suggestion is for a different take. Return to the saved clip to try it.';
      return;
    }
    const from = row.querySelector('[data-in]');
    const to = row.querySelector('[data-out]');
    const start = Number(proposal.dataset.start);
    const end = Number(proposal.dataset.end);
    if (undoTrim) {
      undoTrim.control.value = undoTrim.previous;
      undoTrim = undefined;
    } else {
      // The team chose one edge. Leave the creator's other edge alone.
      const later = start !== ms(initial(from));
      const control = later ? from : to;
      const applied = String(clock(later ? start : end));
      if (!(later ? to : from).value || (later ? ms(to.value) - start : end - ms(from.value)) < 100) {
        status.textContent = 'This trim would leave less than 0.1 s. Check the other end of shot ' + (index + 1) + '.';
        return;
      }
      if (ms(control.value) === ms(applied)) {
        status.textContent = 'Your edit already uses this trim.';
        return;
      }
      undoTrim = { take, control, previous: control.value, applied };
      control.value = applied;
    }
    remember();
    load('edit', false, index);
  };
}

if (playTeam) {
  playTeam.hidden = tryTeam.hidden = false;
  playTeam.onclick = () => load('suggestion', true);
  tryTeam.onclick = () => {
    if (beforeTeam) {
      for (const [control, previous] of beforeTeam) control.value = previous;
      beforeTeam = undefined;
    } else {
      beforeTeam = controls.filter(control => control.dataset.team).map(control => [control, control.value]);
      for (const [control] of beforeTeam) control.value = control.dataset.team;
    }
    remember();
    load('edit');
  };
}
if (extend) {
  const saved = JSON.parse(extend.dataset.extendCut);
  const field = name => settings.elements.namedItem(name);
  const note = extend.querySelector('[role=status]');
  extend.onsubmit = event => {
    note.textContent = '';
    const required = [field('title'),field('intent'),field('title0'),field('picture0'),field('title1'),field('picture1')];
    const empty = draft && required.find(el => !el.value.trim());
    if (extend.hidden || empty || !settings.reportValidity()) {
      event.preventDefault();
      note.textContent = 'Check both shots and the direction before continuing.';
      if (empty) empty.focus();
      return;
    }
    if (running) pause.click();
  };
  // Use a separate POST. The player might be showing the original timing
  // but the creator is continuing from the fields in the editor.
  extend.onformdata = ({formData}) => {
    for (const key of ['title','format','intent']) formData.set(key, draft ? field(key).value : saved[key]);
    for (const i of [0,1]) {
      const value = key => draft ? field(key + i).value : saved.shots[i][key];
      formData.set('name' + (i + 1), value('title'));
      formData.set('picture' + (i + 1), value('picture'));
      formData.set('notes' + (i + 1), value('notes'));
      formData.set('frames' + (i + 1), String(Number(field('seconds' + i).value) * 24));
    }
  };
}

if (draft) settings.elements.format.onchange = () => load('edit');
reset.onclick = () => {
  // Reset timing without losing private writing or changing the save request.
  beforeTeam = undefined;
  for (const control of controls) control.value = initial(control);
  remember();
  load('edit');
};

settings.onsubmit = async event => {
  if (event.submitter !== save?.querySelector('button')) {
    if (!event.submitter || next.hidden) event.preventDefault();
    return;
  }
  event.preventDefault();
  if (save.hidden || !rows.some(row => row.querySelector('[data-take]')?.value)) return;
  const button = event.submitter;
  const body = new URLSearchParams(new FormData(settings));
  stop();
  button.disabled = true;
  const fields = rows.filter(row => !row.querySelector('[data-take]')?.value).flatMap(row => [...row.querySelectorAll('[data-field]')]);
  for (const row of rows) row.disabled = true;
  reset.disabled = true;
  if (apply) apply.disabled = true;
  try {
    status.textContent = 'Checking the selected footage…';
    const response = await fetch(button.formAction, { method: 'POST', body, headers: { Accept: 'application/json' }, redirect: 'error' });
    const result = await response.json();
    if (!response.ok) {
      status.textContent = result.error || 'Could not save these takes. Check the storyboard version.';
      return;
    }
    if (!Number.isSafeInteger(result.version)) throw new Error('Invalid version');
    const path = location.pathname.replace(/\/\d+\/rehearse$/, '/' + result.version + '/rehearse');
    remember(path, fields);
    location.assign(path);
  } catch {
    status.textContent = 'Check the latest storyboard before retrying. The save could not be confirmed.';
  } finally {
    button.disabled = false;
    for (const row of rows) row.disabled = false;
    reset.disabled = false;
    if (apply) apply.disabled = false;
  }
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden && running) pause.click();
});
window.addEventListener('pagehide', stop);
try {
  const saved = JSON.parse(sessionStorage.getItem(storageKey));
  if (!draft && saved?.path === location.pathname) {
    for (const control of controls) {
      const value = saved.values[control.name];
      if (value === undefined) continue;
      if (control.tagName === 'SELECT' ? [...control.options].some(option => option.value === value)
        : /^\d{1,4}(?:\.\d{1,3})?$/.test(value)) control.value = value;
    }
  }
} catch { /* No draft available. */ }
describeEdit();
load('edit');
original.disabled = edit.disabled = false;
