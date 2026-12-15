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
