const players = document.querySelectorAll('.edit-options video');
for (const player of players) {
  player.addEventListener('play', () => {
    for (const other of players) if (other !== player) other.pause();
  });
  for (const segment of player.closest('section').querySelectorAll('[data-time]')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = segment.textContent;
    button.title = 'Play from ' + segment.dataset.time + ' s';
    button.addEventListener('click', () => {
      player.currentTime = Number(segment.dataset.time);
      player.play().catch(() => player.focus());
    });
    segment.replaceWith(button);
  }
}
