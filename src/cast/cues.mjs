// The labels describe the animation and its source. They make no claim
// about whether the result looks or sounds right to a viewer.
export function mouthMarks(levels, articulation) {
  if (!levels) return [];
  const opening = levels.opening ?? levels;
  const width = levels.width;
  const result = [];
  const add = (key, label, hint, frame) => {
    if (frame < 0 || frame >= opening.length || result.some(item => item.frame === frame + 1)) return;
    result.push({ key, frame: frame + 1, label, hint });
  };
  const first = test => opening.findIndex((level, i) => test(i, level));
  const timed = width && articulation;
  const peak = Math.max(...opening);
  const start = first((i, level) => level > 0);
  if (start < 0) return [];
  if (timed) {
    const shut = first(i => articulation[i] === 'p');
    add('meet', 'Closed', 'Do the lips meet as you hear M, B or P?', shut);
    const closest = test => opening.reduce((best, _, i) =>
      test(i) && (best < 0 || Math.abs(i - shut) < Math.abs(best - shut)) ? i : best, -1);
    add('wide', 'Spread', 'Do the corners move apart on the vowel?',
      closest(i => articulation[i] === 'e' && width[i] >= 110));
    add('round', 'Round', 'Do the lips narrow and move forward?',
      closest(i => 'ou'.includes(articulation[i]) && width[i] < 80));
  }
  if (result.length < 2) add('start', 'Onset', 'Replay the start. Do the sound and movement begin together?', start);
  add('peak', 'Open', 'Does this wide opening suit the delivery?', opening.indexOf(peak));
  if (result.length < 4) add('rest', 'Rest', 'Listen for a pause while the mouth is still.',
    first((i, level) => i > start && level === 0 && opening[i+1] === 0 && opening[i+2] === 0));
  return result.sort((a,b) => a.frame - b.frame);
}

export function cueWindow(frame) {
  const start = Math.max(1, Math.min(73, frame - 11));
  return { start, stop: (start - 1 + 24) / 24, frame };
}

export function cueControls({ box, scrub, face, seek, replay, redraw, stop }) {
  const find = name => box.querySelector('[data-' + name + ']');
  const hint = find('cue-hint');
  const marks = find('marks');
  const time = find('cue-time');
  const cursor = find('cue-current');
  const listen = find('loop-cue');
  const shape = find('shape');
  let track;
  let selected;
  let advice = '';
  function update() {
    if (box.hidden || !box.open) return;
    const frame = Number(scrub.value);
    const marker = [...marks.children].find(node => Number(node.value) === frame);
    if (marker !== selected) {
      selected?.setAttribute('aria-pressed', 'false');
      selected = marker;
      marker?.setAttribute('aria-pressed', 'true');
      hint.textContent = marker?.dataset.tip ?? advice;
    }
    time.textContent = 'Frame ' + frame + ' · ' + ((frame-1)/24).toFixed(3) + ' s';
    if (shape && track) {
      const opening = (track.opening ?? track)[frame - 1];
      shape.textContent = opening + '% open' + (track.width ? ' · ' + track.width[frame - 1] + '% wide' : '');
    }
    cursor.setAttribute('d', 'M' + (frame*10-5) + ' 0v68');
  }
  function set(levels, cues) {
    track = levels;
    box.hidden = !levels || !cues?.length;
    if (box.hidden) {
      box.open = false;
      face.checked = false;
      return;
    }
    const opening = levels.opening ?? levels;
    advice = levels.width ? 'Bars show how far the lips open. Pick a mark to check the sound.' :
      'These bars use volume. Check the movement against the voice.';
    hint.textContent = advice;
    selected = undefined;
    marks.replaceChildren(...cues.map(cue => {
      const button = document.createElement('button');
      button.type = 'button';
      button.value = cue.frame;
      button.dataset.tip = cue.hint;
      button.setAttribute('aria-pressed', 'false');
      button.className = 'quiet';
      button.setAttribute('aria-label', cue.label + ' · frame ' + cue.frame);
      const number = document.createElement('span');
      number.textContent = String(cue.frame).padStart(2, '0');
      button.append(cue.label, number);
      button.addEventListener('click', () => seek(cue.frame));
      return button;
    }));
    find('cue-chart').setAttribute('d', opening.map((value, i) =>
      'M' + (i*10+5) + ' 66v-' + (1 + Math.round(value*.62))).join(' '));
    update();
  }
  for (const step of box.querySelectorAll('[data-step]')) {
    step.addEventListener('click', () => seek(Number(scrub.value) + Number(step.dataset.step)));
  }
  // A press on Stop can outlast the short preview. Its release must not
  // start a second replay just because the label changed in the meantime.
  let running = false;
  let pressed;
  listen.addEventListener('pointerdown', () => { pressed = running; });
  listen.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat) return event.preventDefault();
    pressed = running;
  });
  for (const event of ['blur', 'pointercancel']) {
    listen.addEventListener(event, () => { pressed = undefined; });
  }
  listen.addEventListener('click', () => {
    const intended = pressed ?? running;
    pressed = undefined;
    if (intended === running) replay(cueWindow(Number(scrub.value)));
  });
  box.addEventListener('toggle', () => {
    if (!box.open) {
      face.checked = false;
      stop();
    }
    update();
    redraw();
  });
  face.addEventListener('change', redraw);
  return { set, update, playing(value) {
    running = value;
    listen.textContent = value ? 'Stop replay' : 'Replay 1 second';
  } };
}
