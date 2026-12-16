// Timing changes happen before the destination clip. Mount one complete
// player at a time so the previous clock and audio stop on every switch.
function compareHolds(controls) {
  const buttons = [...controls.querySelectorAll('button')];
  const screen = document.querySelector('[data-hold-screen]');
  const timing = document.querySelector('[data-hold-timing]');
  function select(button) {
    for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
    timing.textContent = button.dataset.timing;
    const player = document.createElement('iframe');
    player.title = button.textContent;
    player.className = 'web-player';
    player.setAttribute('sandbox', 'allow-scripts');
    player.referrerPolicy = 'no-referrer';
    player.allowFullscreen = true;
    player.src = button.dataset.src;
    screen.replaceChildren(player);
  }
  for (const button of buttons) button.addEventListener('click', () => {
    select(button);
    if (screen.getBoundingClientRect().bottom > innerHeight) controls.scrollIntoView({ block: 'start' });
  });
  select(buttons[0]);
}

function compareClips() {
  // Keep both caption tracks and native controls. Without script both clips
  // remain visible and can still be reviewed with the original links.
  const controls = document.querySelector('[data-outcome-replay]');
  const buttons = [...controls.querySelectorAll('button')];
  const panels = [...document.querySelectorAll('[data-outcome-clip]')];
  const status = controls.querySelector('[role=status]');

  function select(index) {
    for (const [i, panel] of panels.entries()) {
      if (i !== index) panel.querySelector('video').pause();
      panel.hidden = i !== index;
      buttons[i].setAttribute('aria-pressed', String(i === index));
    }
  }

  for (const [index, button] of buttons.entries()) {
    panels[index].querySelector('video').addEventListener('play', () => select(index));
    button.addEventListener('click', async () => {
      status.textContent = '';
      select(index);
      const video = panels[index].querySelector('video');
      video.currentTime = 0;
      try { await video.play(); }
      catch (error) {
        if (!panels[index].hidden && error.name !== 'AbortError') {
          status.textContent = 'Use the video controls to play this clip or reopen the saved film.';
        }
      }
    });
  }
  select(0);
  controls.hidden = false;
}

const holds = document.querySelector('[data-hold-player]');
if (holds) compareHolds(holds);
else compareClips();
