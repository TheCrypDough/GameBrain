import { createStoryAudio } from './story-audio.js';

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
  const variants = screen.querySelectorAll('template');
  let current;
  function show(index) {
    current = index;
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === current));
      screen.querySelector('[data-hint="' + i + '"]').hidden = i !== current;
    });
    game.replaceChildren(variants[current].content.cloneNode(true));
    write.hidden = true;
    for (const input of screen.querySelectorAll('textarea')) input.classList.remove('cue-current');
    status.textContent = 'Trigger ' + screen.dataset.event + ' and try Skip first. Restart and let the movie finish.';
  }
  buttons.forEach((button, i) => { button.onclick = () => { if (current !== i) show(i); }; });
  screen.querySelector('[data-restart-cue]').onclick = () => show(current);
  window.addEventListener('message', event => {
    const frame = game.querySelector('iframe');
    const data = event.data;
    if (!frame || event.source !== frame.contentWindow || data?.type !== 'gamebrain:cue' ||
        data.event !== screen.dataset.event || !['skipped', 'ended'].includes(data.reason)) return;
    const exit = data.reason === 'ended' ? 'Full playback' : 'Skip';
    const variant = current ? 'Sound' : 'Marker';
    status.textContent = variant + ' · ' + exit + (data.muted ? ' · Muted' : '') + '. What did you do next?';
    const field = (current ? 'sound' : 'marker') + (data.reason === 'ended' ? 'Full' : 'Skip');
    if (document.getElementById('cue-' + field)) {
      write.href = '#cue-' + field;
      write.hidden = false;
    }
    for (const input of screen.querySelectorAll('textarea')) input.classList.toggle('cue-current', input.name === field);
  });
  show(0);
}
