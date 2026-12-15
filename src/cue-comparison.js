import { createStoryAudio } from './story-audio.js';
import { moveCheck, moveText, readMove } from './cue-moves.js';

const setup = document.querySelector('.cue-setup');
if (setup) {
  const listen = setup.querySelector('[data-listen]');
  const output = setup.querySelector('[data-listening]');
  const sound = setup.elements.sound;
  let context, player;
  listen.hidden = false;
  listen.onclick = async () => {
    try {
      context ??= new AudioContext();
      player ??= createStoryAudio(context);
      await context.resume();
      player.play(sound.value);
      output.textContent = 'Playing ' + sound.selectedOptions[0].text;
    } catch { output.textContent = 'Sound preview unavailable.'; }
  };
  function stop() { player?.stop(); output.textContent = ''; }
  sound.addEventListener('change', stop);
  window.addEventListener('pagehide', stop);
}

const screen = document.querySelector('.cue-review');
if (screen) {
  const game = screen.querySelector('[data-cue-game]');
  const status = screen.querySelector('[data-cue-status]');
  const write = screen.querySelector('[data-cue-write]');
  const buttons = [...screen.querySelectorAll('[data-variant]')];
  const cuts = [...screen.querySelectorAll('[data-cut]')];
  const resume = screen.querySelector('[data-resume-cut]');
  const variants = screen.querySelectorAll('template');
  const keep = screen.querySelector('[data-keep-move]');
  const check = screen.querySelector('[data-move-check]');
  const kept = {};
  let current, trial, earlier = false;
  function update() {
    const next = moveCheck(kept);
    check.hidden = !next;
    check.textContent = next ? 'Next check · ' + next : '';
    keep.hidden = !trial?.move || kept[trial.field] === trial.move;
    keep.textContent = kept[trial?.field] ? 'Replace first move' : 'Keep first move';
  }
  for (const row of screen.querySelectorAll('.kept-move')) {
    const input = row.querySelector('input');
    const field = input.name.slice(0, -4);
    row.querySelector('button').onclick = () => {
      delete kept[field];
      row.hidden = true;
      input.value = '';
      update();
      if (trial?.field === field && trial.move) status.textContent = trial.label + ' · Game reported ' + moveText(trial.move);
      document.getElementById('cue-' + field).focus();
    };
  }
  keep.onclick = () => {
    if (!trial?.move) return;
    const { field, move } = trial;
    const input = screen.querySelector('input[name="' + field + 'Move"]');
    const row = input.parentElement;
    kept[field] = move;
    input.value = JSON.stringify(move);
    row.querySelector('span').textContent = moveText(move);
    row.hidden = false;
    update();
    status.textContent = trial.label + ' · Kept with your draft. ' + moveText(move);
    write.focus({ preventScroll: true });
  };
  function show(index) {
    current = index;
    trial = undefined;
    keep.hidden = true;
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === current));
      screen.querySelector('[data-hint="' + i + '"]').hidden = i !== current;
    });
    game.replaceChildren(variants[(earlier ? 2 : 0) + current].content.cloneNode(true));
    write.hidden = true;
    for (const input of screen.querySelectorAll('textarea')) input.classList.remove('cue-current');
    const action = screen.dataset.event === 'shift.start' ? 'Start the shift' : 'Play to ' + screen.dataset.moment;
    status.textContent = earlier ? 'Earlier cut for reference. Switch to the revised cut to ' +
      (check ? 'record a first move.' : 'replay the latest test.') :
      check ? action + ' and try Skip first. Restart and let the movie finish.' :
      action + ' to revisit your verdict. Replaying leaves your notes unchanged.';
  }
  cuts.forEach((button, index) => {
    button.onclick = () => {
      if (earlier === Boolean(index)) return;
      earlier = Boolean(index);
      for (const item of cuts) item.setAttribute('aria-pressed', String(item === button));
      if (resume) {
        resume.hidden = !earlier;
        screen.querySelector('[data-record-verdict]').disabled = earlier;
      }
      show(current);
    };
  });
  if (resume) resume.onclick = () => {
    cuts[0].click();
    cuts[0].focus();
    screen.scrollIntoView({ block: 'start' });
  };
  buttons.forEach((button, i) => { button.onclick = () => { if (current !== i) show(i); }; });
  screen.querySelector('[data-restart-cue]').onclick = () => show(current);
  window.addEventListener('message', event => {
    const frame = game.querySelector('iframe');
    const data = event.data;
    if (earlier || !frame || event.source !== frame.contentWindow || !check) return;
    if (data?.type === 'gamebrain:cue-ready') {
      // Sandboxed frames have an opaque origin. Only send the public event name.
      event.source.postMessage({ type: 'gamebrain:compare-cue', event: screen.dataset.event }, '*');
      return;
    }
    if (data?.event !== screen.dataset.event) return;
    if (data.type === 'gamebrain:first-move') {
      if (!check || !trial || trial.move || !Number.isSafeInteger(trial.attempt) || data.attempt !== trial.attempt) return;
      const move = readMove({ action: data.action, result: data.result, ms: data.ms, muted: trial.muted });
      if (!move) return;
      trial.move = move;
      status.textContent = trial.label + ' · Game reported ' + moveText(move);
      update();
      return;
    }
    if (data.type !== 'gamebrain:cue' || typeof data.muted !== 'boolean' || !['skipped', 'ended'].includes(data.reason)) return;
    const exit = data.reason === 'ended' ? 'Full playback' : 'Skip';
    const variant = current ? 'Sound' : 'Marker';
    const label = variant + ' · ' + exit;
    status.textContent = label + (data.muted ? ' · Muted' : '') + '. What did you do next?';
    const field = (current ? 'sound' : 'marker') + (data.reason === 'ended' ? 'Full' : 'Skip');
    trial = { field, label, muted: data.muted, attempt: data.attempt };
    keep.hidden = true;
    if (document.getElementById('cue-' + field)) {
      write.href = '#cue-' + field;
      write.hidden = false;
    }
    for (const input of screen.querySelectorAll('textarea')) input.classList.toggle('cue-current', input.name === field);
  });
  show(0);
}
