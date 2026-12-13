import { checkedMove, checkedSequence, defaultMove, routeMarks, sequencePosition, shotPose } from './camera-move.mjs';
import { cameraGltf } from './camera-gltf.mjs';

const el = id => document.getElementById(id);
const markNames = { from: 'A', to: 'B', aim: '◎' };
const axes = ['east', 'north', 'height'];

function chart(canvas, land) {
  const ctx = canvas.getContext('2d');
  const { min, max } = land.bounds;
  const width = max.x - min.x, depth = max.y - min.y;
  let scale, left, top;
  function draw(plan, samples, eye, selected) {
    const w = canvas.width = Math.round(canvas.clientWidth * 2);
    const h = canvas.height = Math.round(canvas.clientHeight * 2);
    if (!w || !h) return;
    scale = Math.min((w - 38) / width, (h - 38) / depth);
    left = (w - width * scale) / 2;
    top = (h - depth * scale) / 2;
    const pixel = point => [left + (point.east - min.x) * scale, top + (-point.north - min.y) * scale];
    ctx.fillStyle = '#081a1c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1d515c';
    ctx.fillRect(left, top, width * scale, depth * scale);
    const image = land.mapImage?.();
    if (image) ctx.drawImage(image, left, top, width * scale, depth * scale);
    ctx.font = 'bold 22px system-ui';
    ctx.fillStyle = 'white';
    ctx.fillText('N ↑', 10, 30);
    function line(points, color, weight) {
      ctx.beginPath();
      for (const point of points) ctx.lineTo(...pixel(point));
      ctx.lineWidth = weight;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    line(samples, '#092426', 9);
    line(samples, '#ffe299', 5);
    if (plan.move !== 'travel') {
      ctx.setLineDash([7, 7]);
      line([eye, plan.aim], 'white', 3);
      ctx.setLineDash([]);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const key of routeMarks(plan.move)) {
      const [x,y] = pixel(plan[key]);
      ctx.fillStyle = key === selected ? '#ffda86' : '#e0fffc';
      ctx.beginPath(); ctx.arc(x,y,18,0,2*Math.PI); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#0c2929'; ctx.stroke();
      ctx.fillStyle = '#081619'; ctx.fillText(markNames[key],x,y);
    }
    ctx.fillStyle = '#ff7a52';
    ctx.beginPath(); ctx.arc(...pixel(eye),8,0,2*Math.PI); ctx.fill(); ctx.stroke();
  }
  return { draw, point(event) {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width - left;
    const y = (event.clientY - rect.top) * canvas.height / rect.height - top;
    if (!scale || x < 0 || y < 0 || x > width * scale || y > depth * scale) return;
    return { east: min.x + x / scale, north: -min.y - y / scale };
  } };
}

export function shotPath(land, profile) {
  const dialog = el('camera-roll'), move = el('shot-move'), panel = el('shot-path');
  const format = el('shot-frame'), limit = el('shot-limit'), cue = el('move-cue');
  const play = el('play-move'), scrub = el('move-time'), record = el('start-shot');
  const marks = [...panel.querySelectorAll('[data-mark]')];
  const weather = el('move-weather'), note = el('shot-note'), recipe = el('move-recipe');
  const map = chart(el('move-map'), land);
  const end = profile.keyframes.at(-1).at;
  const download = el('export-move');
  const offline = window.parent === window;
  let lastPlan;
  cue.max = end;
  const defaults = () => defaultMove(land.bounds, land.highPoint, el('time').valueAsNumber);
  let draft, plan, samples, availability, selected = 'from', ready = false;
  let playing, recording, fraction = 0, dirty = false;
  const alternate = () => el('other-take').getAttribute('aria-pressed') === 'true';
  const validateSequence = value => checkedSequence(value, land.bounds, end, !el('takes').hidden);
  const all = () => move.value === 'sequence' && Boolean(sequence);
  let sequence, editing, routes;
  const setWeather = other => {
    if (alternate() !== other) el(other ? 'other-take' : 'primary-take').click();
  };
  function openSequence(checked) {
    sequence = checked;
    editing = undefined;
    el('crew-mode').hidden = false;
    move.value = 'sequence';
    setup();
  }
  function loadMove(loaded) {
    draft = structuredClone(loaded);
    move.value = loaded.move;
    format.value = loaded.frame;
    format.dispatchEvent(new Event('change'));
    limit.value = loaded.duration;
    cue.value = loaded.cue;
    el('move-angle').value = loaded.angle;
    el('move-sweep').value = loaded.sweep;
    el('move-ease').value = loaded.ease ? 'ease' : 'even';
    selected = 'from';
    setup();
  }
  el('revert-shot').onclick = () => openSequence(sequence);
  el('keep-shot').onclick = () => {
    if (!ready || editing === undefined) return;
    const shots = sequence.shots.slice();
    shots[editing] = { plan, alternate: alternate() };
    try { openSequence(validateSequence({ version: 1, shots })); }
    catch (error) { el('sequence-error').textContent = error.message; }
  };
  function sequenceButtons() {
    const names = { travel: 'Fly through', orbit: 'Orbit', track: 'Track subject' };
    el('sequence-shots').replaceChildren(...sequence.shots.map(({ plan: shot, alternate: other }, index) => {
      const button = document.createElement('button');
      button.textContent = `${index + 1} · ${names[shot.move]} · ${shot.duration} s · ${other ? 'Alternate' : 'Main'}`;
      button.onclick = () => {
        editing = index;
        setWeather(other);
        loadMove(shot);
      };
      return button;
    }));
  }

  function selectMark(key) {
    selected = key;
    for (const button of marks) {
      button.hidden = !routeMarks(move.value).includes(button.dataset.mark);
      button.setAttribute('aria-pressed', String(button.dataset.mark === selected));
    }
    for (const name of axes) el('move-' + name).value = draft[key][name];
    dirty = true;
  }
  function pause() {
    playing = undefined;
    play.textContent = 'Preview';
  }
  function release() {
    land.reserveShot(null);
    plan = availability = undefined;
    ready = false;
    pause();
    recording = undefined;
    document.body.removeAttribute('data-directed');
  }
  function position(t) {
    fraction = t;
    scrub.value = t;
    el('move-counter').textContent = (t * (all() ? sequence.duration : Number(limit.value))).toFixed(1) + ' s';
    dirty = true;
  }
  function compile() {
    release();
    lastPlan = null;
    download.disabled = true;
    el('keep-shot').disabled = true;
    el('sequence-error').textContent = '';
    play.disabled = record.disabled = true;
    el('plan-result').textContent = '';
    try {
      plan = all() ? sequence : checkedMove({ ...draft, move: move.value, duration: Number(limit.value), frame: format.value,
        cue: cue.valueAsNumber, angle: el('move-angle').valueAsNumber, sweep: el('move-sweep').valueAsNumber,
        ease: el('move-ease').value === 'ease' }, land.bounds, end);
    } catch (error) {
      note.textContent = error.message;
      recipe.value = '';
      return;
    }
    const shots = all() ? sequence.shots.map(s => s.plan) : [plan];
    routes = shots.map(shot => Array.from({ length: 129 }, (_, i) => shotPose(shot, i / 128).eye));
    samples = routes.flat();
    availability = land.reserveShot([...samples, ...shots.filter(shot => shot.move !== 'travel').map(shot => shot.aim)]);
    note.textContent = 'Preparing the landscape along this route…';
    recipe.value = JSON.stringify(plan);
    position(fraction);
  }
  function setup(reset = false) {
    const on = !el('move-label').hidden && move.value !== 'free';
    panel.hidden = !on;
    dialog.toggleAttribute('data-path', on);
    const montage = on && all();
    el('single-shot').hidden = montage;
    el('sequence-view').hidden = !montage;
    panel.toggleAttribute('data-sequence', montage);
    format.disabled = montage;
    limit.parentElement.hidden = montage;
    el('sequence-edit').hidden = montage || editing === undefined;
    if (editing !== undefined) el('keep-shot').textContent = 'Update shot ' + (editing + 1);
    if (montage) {
      editing = undefined;
      sequenceButtons();
      format.value = sequence.shots[0].plan.frame;
      format.dispatchEvent(new Event('change'));
      position(0);
      compile();
      return;
    }
    if (!on) {
      release();
      record.disabled = false;
      return;
    }
    if (reset || !draft) {
      draft = defaults();
      cue.value = draft.cue;
      el('move-angle').value = draft.angle;
      el('move-sweep').value = draft.sweep;
      el('move-ease').value = 'ease';
      selected = 'from';
    }
    // Changing the move can hide a field before the operator finishes typing.
    // Keep valid marks, but never leave an unreachable invalid field blocking a take.
    const fallback = defaults();
    const { min, max } = land.bounds;
    for (const key of ['from', 'to', 'aim']) {
      if (routeMarks(move.value).includes(key)) continue;
      const { east, north, height } = draft[key];
      if (!(east >= min.x && east <= max.x && north >= -max.y && north <= -min.y &&
          height >= (key === 'aim' ? 0 : 1) && height <= 5000)) draft[key] = fallback[key];
    }
    const angle = el('move-angle'), sweep = el('move-sweep');
    if (move.value !== 'travel' && !(angle.valueAsNumber >= 1 && angle.valueAsNumber <= 85)) angle.value = fallback.angle;
    if (move.value !== 'orbit' && !(Math.abs(sweep.valueAsNumber) >= 1 && Math.abs(sweep.valueAsNumber) <= 360)) sweep.value = fallback.sweep;
    el('move-angle').parentElement.hidden = move.value !== 'travel';
    el('move-sweep').parentElement.hidden = move.value !== 'orbit';
    weather.hidden = el('takes').hidden;
    weather.textContent = alternate() ? 'Use main weather' : 'Use alternate weather';
    selectMark(routeMarks(move.value).includes(selected) ? selected : 'from');
    position(0);
    compile();
  }
  function checkReady() {
    const state = availability();
    if (state === 'loading') return;
    availability = null;
    if (state === 'failed') {
      note.textContent = 'A tile on this route could not load. Choose a different path.';
      return;
    }
    const low = samples.find(p => p.height + profile.waterLevel < land.height(p.east, -p.north) + 1);
    if (low) {
      note.textContent = (all() ? 'Shot ' + (routes.findIndex(route => route.includes(low)) + 1) + ' · ' : '') +
        `Raise the camera near east ${Math.round(low.east)} m, north ${Math.round(low.north)} m. The path meets the terrain or a building.`;
      return;
    }
    const { min, max } = land.bounds;
    const edge = samples.some(p => p.east < min.x || p.east > max.x || -p.north < min.y || -p.north > max.y);
    ready = true;
    lastPlan = plan;
    download.disabled = false;
    el('keep-shot').disabled = false;
    play.disabled = record.disabled = false;
    note.textContent = (edge ? 'The orbit leaves the mapped area. ' : '') +
      (all() ? `Recording starts at shot 1 and runs for ${sequence.duration} seconds. Preview both cuts.${offline ? '' : ' Save edits with Read plan from player above.'}` :
        `${alternate() ? 'Alternate' : 'Main'} weather from ${plan.cue} s. Recording starts at A. Check clearance in preview.`);
  }
  for (const button of marks) button.onclick = () => selectMark(button.dataset.mark);
  el('move-map').onclick = event => {
    if (all()) return;
    const point = map.point(event);
    if (!point) return;
    const { min, max } = land.bounds;
    draft[selected].east = Math.max(min.x, Math.min(max.x, Number(point.east.toFixed(2))));
    draft[selected].north = Math.max(-max.y, Math.min(-min.y, Number(point.north.toFixed(2))));
    selectMark(selected);
    compile();
  };
  for (const key of axes) el('move-' + key).oninput = event => {
    draft[selected][key] = event.target.valueAsNumber;
    compile();
  };
  for (const field of [cue, el('move-angle'), el('move-sweep'), el('move-ease'), limit, format]) {
    field.addEventListener('input', () => { if (!panel.hidden) compile(); });
  }
  weather.onclick = () => {
    el(alternate() ? 'primary-take' : 'other-take').click();
    weather.textContent = alternate() ? 'Use main weather' : 'Use alternate weather';
    compile();
  };
  el('reset-move').onclick = () => setup(true);
  download.hidden = !offline;
  el('move-export-hint').hidden = offline;
  function saveFile(content, type, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(content)], { type }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  download.onclick = () => {
    if (!offline || !ready || all()) return;
    saveFile(cameraGltf(plan, land.origin, profile.waterLevel), 'model/gltf+json', 'GameBrain-camera.gltf');
  };
  el('save-sequence').hidden = !offline;
  el('save-sequence').onclick = () => saveFile(sequence, 'application/json', 'GameBrain-sequence.json');
  function applyPlan(value) {
    if (value?.shots) openSequence(validateSequence(value));
    else loadMove(checkedMove(value?.extras?.gamebrainCamera ?? value, land.bounds, end));
    el('plan-result').textContent = 'Plan loaded.';
  }
  el('select-plan').onclick = () => { recipe.focus(); recipe.select(); };
  el('open-plan').onchange = async event => {
    const input = event.target, file = input.files[0];
    input.value = '';
    if (!file) return;
    try {
      if (file.size > 65536) throw new Error();
      const value = JSON.parse(await file.text());
      if (!dialog.open || panel.hidden || recording !== undefined) return;
      // Read just the numeric plan. No dependency, model or URI in a file is loaded.
      applyPlan(value);
    } catch { el('plan-result').textContent = 'Choose a GameBrain camera plan that fits this landscape (64 KiB max).'; }
  };
  el('apply-plan').onclick = () => {
    try { applyPlan(JSON.parse(recipe.value)); }
    catch { el('plan-result').textContent = 'Could not load this plan. Check the format, coordinates and weather cue.'; }
  };
  scrub.oninput = () => { pause(); position(scrub.valueAsNumber); };
  play.onclick = () => {
    if (playing !== undefined) return pause();
    if (fraction >= 1) position(0);
    playing = performance.now() - fraction * plan.duration * 1000;
    play.textContent = 'Pause';
  };
  new ResizeObserver(() => { dirty = true; }).observe(el('move-map'));
  return {
    setup, release, openSequence, validateSequence,
    get duration() { return plan?.duration; },
    get recipe() { return lastPlan ? JSON.stringify(lastPlan) : ''; },
    prime() { pause(); position(0); },
    get enabled() { return Boolean(plan && ready); },
    record(now) {
      recording = now;
      document.body.setAttribute('data-directed', '');
    },
    frame(now) {
      if (!plan) return;
      if (availability) checkReady();
      const epoch = recording ?? playing;
      if (epoch !== undefined) {
        position(Math.min(1, (now - epoch) / (1000 * plan.duration)));
        if (fraction === 1) pause();
      }
      const shot = all() ? sequencePosition(plan, fraction) : { plan, progress: fraction, index: 0 };
      const { eye, target } = shotPose(shot.plan, shot.progress);
      if (dirty && dialog.open) {
        map.draw(shot.plan, routes[shot.index], eye, all() ? undefined : selected);
        if (all()) {
          el('sequence-at').textContent = `Shot ${shot.index + 1} of 3 · ${(shot.progress * shot.plan.duration).toFixed(1)} s · Cue ${shot.plan.cue} s`;
          for (const [index, button] of [...el('sequence-shots').children].entries()) {
            button.setAttribute('aria-current', String(index === shot.index));
          }
        }
        dirty = false;
      }
      if (!ready) return;
      if (all()) setWeather(shot.alternate);
      return { eye, target, time: shot.plan.cue + shot.progress * shot.plan.duration };
    }
  };
}
