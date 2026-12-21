const players = document.querySelectorAll('.edit-options video, [data-edit-decision] video');
const comparison = document.querySelector('[data-compare-edits]');
if (comparison && matchMedia('(min-width: 1100px)').matches) comparison.open = true;
comparison?.addEventListener('toggle', () => {
  if (!comparison.open) for (const player of players) player.pause();
});
for (const player of players) {
  player.addEventListener('play', () => {
    if (!player.paused) for (const other of players) if (other !== player) other.pause();
  });
  const section = player.closest('[data-edit-preview], section');
  const swap = section.querySelector('.switch-cut');
  if (swap && players.length === 2) {
    const other = players[0] === player ? players[1] : players[0];
    swap.hidden = false;
    swap.addEventListener('click', () => {
      const playing = !player.paused;
      player.pause();
      other.currentTime = player.currentTime;
      other.playbackRate = player.playbackRate;
      other.focus({ preventScroll: true });
      other.scrollIntoView({ block: 'nearest' });
      if (playing) other.play().catch(() => other.focus());
    });
  }
  for (const segment of section.querySelectorAll('[data-time]')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = segment.textContent;
    button.title = 'Play from ' + segment.dataset.time + ' s';
    button.addEventListener('click', () => {
      player.currentTime = Number(segment.dataset.time);
      player.scrollIntoView({ block: 'nearest' });
      player.play().catch(() => player.focus());
    });
    segment.replaceWith(button);
  }
}
