import './stage-scene.js';
import { cueTime, rate, stageSound } from './stage-sound.mjs';

const sounds = { clock: 'Ticking', bell: 'Bell and strings', train: 'Low rumble', silence: 'Silence' };
const cues = { start: 'At the start', middle: 'Halfway in', late: 'Last 0.75 s' };
const timing = shot => cueTime(shot).toFixed(2) + ' s';
const description = shot => sounds[shot.sound] + (shot.sound === 'silence' ? '' : ' at ' + timing(shot));

// This player owns a separate clock. It never seeks the source player or
// changes a form field. All sound starts and durations are sample-aligned.
export function audition({ shot, title, edges, close }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'sound-audition';
  dialog.setAttribute('aria-labelledby', 'audition-title');
  dialog.innerHTML = `<header><div><small>COMPARE SOUND</small><h2 id="audition-title"></h2></div>
    <button class="quiet" data-close>Close</button></header>
    <div class="sound-stage"><canvas width="1280" height="720" aria-label="Shot rehearsal"></canvas>
      <strong data-pass></strong></div>
    <div class="sound-clock"><span data-now></span><span data-total></span></div>
    <input type="range" min="0" step="0.01" value="0" aria-label="Scrub comparison">
    <div class="sound-pair">
      <button data-listen="A"><b>▶ A <span>Current</span></b><span></span></button>
      <button data-listen="B"><b>▶ B <span>Alternative</span></b><span></span></button>
      <button data-listen="C" hidden><b>▶ C <span>Crew</span></b><span></span></button>
    </div>
    <div data-revision></div>
    <div class="row"><button data-pair class="action">Play A then B</button>
      <button data-pause class="quiet" disabled>Pause</button></div>
    <div class="sound-pair"><label>Start B<select data-cue></select></label>
      <label>Include the cut<select data-context></select></label></div>
    <p data-check></p><p data-crew></p>
    <div data-extra></div>
    <p role="alert" data-audio-error></p><p role="status" data-state></p>
    <div class="row sound-actions"><button class="action" data-apply></button><button class="action" data-place-c hidden>Use C in this scene</button><button class="quiet" data-keep>Keep A</button></div>`;
  const one = selector => dialog.querySelector(selector);
  const cue = one('[data-cue]'), context = one('[data-context]');
  const canvas = one('canvas').getContext('2d', { alpha: false });
  const seek = one('[type=range]'), pause = one('[data-pause]');
  const buttons = [...dialog.querySelectorAll('[data-listen]')];
  const action = one('[data-apply]'), status = one('[data-state]');
  one('h2').textContent = title;
  for (const [key, label] of Object.entries(cues)) {
    if (cueTime(shot) !== cueTime({ ...shot, cue: key })) cue.add(new Option(label, key));
  }
  cue.value = cueTime(shot) === 0 ? 'late' : 'start';
  edges.forEach((edge, i) => context.add(new Option(edge.label, String(i))));
  context.add(new Option('This shot only', 'solo'));
  context.closest('label').hidden = !edges.length;
  let audio, track, frame, start, edge, lead, end, position = 0, pass = 0, follow = false, generation = 0;
  let candidate;
  const current = i => i === 2 ? candidate : i ? { ...shot, cue: cue.value } : shot;

  function labels() {
    for (const [i, button] of buttons.entries()) {
      if (!button.hidden) button.lastElementChild.textContent = candidate ? timing(current(i)) : description(current(i));
    }
  }

  function draw() {
    let part = shot, local = position - lead;
    if (local < 0) {
      part = edge.shot;
      local += part.seconds;
    } else if (edge && !edge.before && local >= shot.seconds) {
      part = edge.shot;
      local -= shot.seconds;
    }
    const t = Math.floor(Math.max(0, Math.min(part.seconds - 1 / 24, local)) * 24) / 24;
    canvas.drawImage(window.stagePicture(part, t, false), 0, 0);
    one('[data-pass]').textContent = 'ABC'[pass] + (part !== shot ? ' · Adjacent shot' : ' · ' + sounds[shot.sound]);
    one('[data-now]').textContent = position.toFixed(2) + ' s';
    seek.value = position;
    for (const [i, button] of buttons.entries()) button.setAttribute('aria-pressed', String(pass === i));
  }

  function halt() {
    generation++;
    cancelAnimationFrame(frame);
    track?.stop();
    track = null;
    pause.textContent = 'Resume';
    pause.disabled = position >= end;
  }

  function play(i, both = false, offset = 0) {
    halt();
    const ticket = generation;
    pass = i;
    follow = both;
    position = offset;
    draw();
    const failure = () => {
      if (ticket !== generation) return;
      halt();
      one('[data-audio-error]').textContent = 'Audio unavailable. Check this browser’s sound settings and try again.';
    };
    try {
      audio ??= new AudioContext();
      one('[data-audio-error]').textContent = '';
      const buffer = audio.createBuffer(1, rate * end, rate);
      const channel = buffer.getChannelData(0);
      const mix = (samples, at) => {
        for (let n = 0; n < samples.length; n++) channel[at + n] = samples[n] / 32768;
      };
      mix(stageSound(current(i)), rate * lead);
      if (edge) {
        const adjacent = stageSound(edge.shot);
        if (lead) mix(adjacent.subarray(-rate), 0);
        else mix(adjacent.subarray(0, rate), rate * shot.seconds);
      }
      audio.resume().then(() => {
        if (ticket !== generation) return;
        track = audio.createBufferSource();
        track.buffer = buffer;
        track.connect(audio.destination);
        start = audio.currentTime - offset;
        track.start(0, offset);
        pause.disabled = false;
        pause.textContent = 'Pause';
        const tick = () => {
          if (ticket !== generation) return;
          position = Math.min(end, audio.currentTime - start);
          draw();
          if (position < end) frame = requestAnimationFrame(tick);
          else if (follow) play(1);
          else halt();
        };
        tick();
      }).catch(failure);
    } catch { failure(); }
  }

  function reset() {
    halt();
    edge = edges[context.value];
    lead = edge?.before ? 1 : 0;
    end = shot.seconds + (edge ? 1 : 0);
    position = pass = 0;
    follow = false;
    seek.max = end;
    pause.disabled = true;
    pause.textContent = 'Pause';
    one('[data-total]').textContent = end + ' s' + (edge ? ' · Cut at ' + (lead || shot.seconds) + ' s' : '');
    labels();
    const earlier = cueTime(shot) < cueTime(current(1)) ? 'A' : 'B';
    one('[data-check]').textContent = earlier + ' starts earlier. ' +
      (edge?.before ? 'Does it reveal the ending before the picture does?' :
        edge ? 'Does the wait feel shorter even though the cut stays put?' : 'Which makes you look for the source of the sound?');
    draw();
  }

  buttons.forEach((button, i) => button.addEventListener('click', () => play(i)));
  one('[data-pair]').addEventListener('click', () => play(0, true));
  pause.addEventListener('click', () => track ? halt() : play(pass, follow, position));
  seek.addEventListener('input', () => { position = Number(seek.value); halt(); follow = false; draw(); });
  cue.addEventListener('change', reset);
  context.addEventListener('change', reset);
  const hide = () => { if (document.hidden) halt(); };
  const dismiss = () => {
    if (!dialog.isConnected) return;
    dialog.close();
    halt();
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pagehide', dismiss);
    audio?.close().catch(() => {});
    dialog.remove();
    close?.();
  };
  one('[data-keep]').addEventListener('click', dismiss);
  one('[data-close]').addEventListener('click', dismiss);
  dialog.addEventListener('close', dismiss, { once: true });
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', dismiss);
  document.body.append(dialog);
  reset();
  dialog.showModal();
  return { dialog, action, status, cue, extra: one('[data-extra]'), halt, dismiss,
    setCandidate(recording, apply) {
      // A completed team job must not interrupt the current A/B rehearsal.
      if (pass === 2 && candidate?.cue !== recording?.cue) {
        halt();
        pass = 0;
        follow = false;
        draw();
      }
      candidate = recording && { ...shot, cue: recording.cue };
      const place = one('[data-place-c]');
      place.hidden = buttons[2].hidden = !candidate;
      place.onclick = apply;
      labels();
    },
    setCrew({ editor, proposal }) {
      if (editor) one('[data-crew]').textContent = 'Editor’s original take · ' + description(proposal) + ' — ' + editor;
    }
  };
}
