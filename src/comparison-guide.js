for (const pair of document.querySelectorAll('[data-compare-pair]')) {
  const controls = pair.querySelector('.compare-switch');
  const status = pair.querySelector('[role=status]');
  const buttons = [...controls.querySelectorAll('button')];
  const sides = [...pair.querySelectorAll('figure')];
  function show(index, replay) {
    status.textContent = '';
    sides.forEach((side, i) => {
      if (i !== index) side.querySelector('video')?.pause();
      side.hidden = i !== index;
      buttons[i].setAttribute('aria-pressed', String(i === index));
    });
    const video = sides[index].querySelector('video');
    if (!video || !replay) return;
    const time = Number(video.dataset.time) / 1000;
    video.currentTime = Math.max(0, time - 1);
    video.play().catch(() => {
      if (!sides[index].hidden && video.paused) status.textContent = 'Use the video controls to start playback.';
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
