import { createStoryAudio } from './story-audio.js';
let context, player;
document.querySelectorAll('[data-sound-picker]').forEach(section => {
  const select = section.querySelector('select'), button = section.querySelector('button');
  button.hidden = false;
  const refresh = () => { player?.stop(); button.disabled = select.value === 'none'; };
  select.onchange = refresh;
  refresh();
  button.onclick = () => {
    const unavailable = () => { button.textContent = 'Audio unavailable'; };
    try {
      context ??= new AudioContext();
      player ??= createStoryAudio(context);
      context.resume().catch(unavailable);
      player.play(select.value);
    } catch { unavailable(); }
  };
});
window.addEventListener('pagehide', () => player?.stop());
document.addEventListener('visibilitychange', () => { if (document.hidden) player?.stop(); });
