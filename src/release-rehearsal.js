// Load the build only when the creator asks. Returning to the teaser
// leaves a film paused in place. Stop a running game explicitly.
const rehearsal = document.querySelector('.rehearsal');
const original = rehearsal.querySelector('#original-moment');
const clips = rehearsal.querySelectorAll('video');
const stage = rehearsal.querySelector('[data-player]');
// A play event doesn't bubble. Listen in capture so the full cut, which
// is mounted on demand, also pauses the teaser and the original moment.
rehearsal.addEventListener('play', event => {
  if (stage?.querySelector('iframe')) return event.target.pause();
  for (const clip of rehearsal.querySelectorAll('video')) if (clip !== event.target) clip.pause();
}, true);
for (const cue of rehearsal.querySelectorAll('[data-cue]')) {
  cue.hidden = false;
  cue.addEventListener('click', async () => {
    const video = original.querySelector('video');
    const status = original.querySelector('[role=status]');
    status.textContent = '';
    try {
      video.currentTime = Number(cue.dataset.cue);
      await video.play();
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'Check the source and press play on the original scene.';
    }
  });
}
const start = rehearsal.querySelector('[data-start]');
if (start) {
  const player = stage;
  const initial = start.textContent;
  start.hidden = false;
  start.setAttribute('aria-expanded', 'false');
  start.addEventListener('click', () => {
    if (player.childElementCount) {
      player.replaceChildren();
      start.textContent = initial;
      start.setAttribute('aria-expanded', 'false');
      for (const clip of clips) clip.controls = true;
      for (const cue of rehearsal.querySelectorAll('[data-cue]')) cue.disabled = false;
      return;
    }
    const preview = rehearsal.querySelector('template').content.firstElementChild.cloneNode(true);
    const game = preview.tagName === 'IFRAME';
    for (const clip of clips) {
      clip.pause();
      if (game) clip.controls = false;
    }
    for (const cue of rehearsal.querySelectorAll('[data-cue]')) cue.disabled = game;
    player.append(preview);
    start.textContent = game ? 'Stop player' : 'Close film';
    start.setAttribute('aria-expanded', 'true');
    start.scrollIntoView({ block: 'start' });
  });
}
