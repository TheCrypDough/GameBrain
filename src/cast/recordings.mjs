const parts = document.querySelectorAll('.cast-spoken');
for (const part of parts) {
  const player = part.querySelector('audio');
  const select = part.querySelector('select');
  if (!select) continue;
  function choose() {
    player.pause();
    const file = select.selectedOptions[0]?.dataset.file;
    player.hidden = !file;
    if (file) player.src = file;
    else player.removeAttribute('src');
    player.load();
  }
  player.addEventListener('play', () => {
    for (const other of document.querySelectorAll('.cast-room audio, .cast-room video')) {
      if (other !== player) other.pause();
    }
  });
  select.addEventListener('change', choose);
  window.addEventListener('pageshow', choose);
  choose();
}
