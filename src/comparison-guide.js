for (const pair of document.querySelectorAll('[data-compare-pair]')) {
  const controls = pair.querySelector('.compare-switch');
  const status = pair.querySelector('[role=status]');
  const buttons = [...controls.querySelectorAll('button')];
  const sides = [...pair.querySelectorAll('figure')];
  const play = pair.querySelector('[data-compare-play]');
  let selected = 0;
  let playing = false;
  function show(index, replay) {
    if (play && replay && selected === index) return;
    selected = index;
    status.textContent = '';
    sides.forEach((side, i) => {
      if (i !== index) side.querySelector('video')?.pause();
      side.hidden = i !== index;
      buttons[i].setAttribute('aria-pressed', String(i === index));
    });
    if (play) {
      // Unload before switching. A hidden game can still run and play audio.
      pair.querySelector('iframe')?.remove();
      const side = sides[index];
      side.querySelector('[data-compare-frame]').hidden = playing;
      if (playing) {
        const player = side.querySelector('template').content.querySelector('iframe').cloneNode();
        player.style.visibility = 'hidden';
        status.textContent = 'Opening player…';
        player.addEventListener('load', () => {
          // Let the browser lay out the new frame and finish the scroll
          // before exposing its controls to a first tap.
          requestAnimationFrame(() => requestAnimationFrame(() => {
            if (!player.isConnected) return;
            player.style.visibility = '';
            status.textContent = '';
          }));
        }, { once: true });
        side.append(player);
        const bounds = pair.getBoundingClientRect();
        if (bounds.top < 0 || bounds.bottom > innerHeight) {
          pair.scrollIntoView({ block: 'start', behavior: 'instant' });
        }
      }
      return;
    }
    const video = sides[index].querySelector('video');
    if (!video || !replay) return;
    const time = Number(video.dataset.time) / 1000;
    video.currentTime = Math.max(0, time - 1);
    video.play().catch(() => {
      if (!sides[index].hidden && video.paused) status.textContent = 'Use the video controls to start playback.';
    });
  }
  if (play) {
    play.hidden = false;
    play.addEventListener('click', () => {
      playing = !playing;
      play.textContent = playing ? 'Show test frame' : 'Play here';
      show(selected, false);
    });
  }
  buttons.forEach((button, i) => button.addEventListener('click', () => show(i, true)));
  sides.forEach((side, i) => {
    const video = side.querySelector('video');
    video?.addEventListener('play', () => {
      if (side.hidden) video.pause();
      else sides[1 - i].querySelector('video')?.pause();
    });
  });
  show(0, false);
  controls.hidden = false;
}
