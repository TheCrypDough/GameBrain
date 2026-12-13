// These controls only seek within the exact preview attached to each video.
const moments = [...document.querySelectorAll('[data-film-moment]')];
for (const marker of moments) {
  const video = marker.querySelector('video');
  const time = Number(marker.dataset.filmMoment) / 1000;
  const status = marker.querySelector('[role=status]');
  const jump = marker.querySelector('[data-jump]');
  const replay = marker.querySelector('[data-replay]');
  function pauseOthers() {
    for (const other of moments) if (other !== marker) other.querySelector('video').pause();
  }
  function ready() {
    const available = Number.isFinite(video.duration) && time < video.duration;
    jump.disabled = replay.disabled = !available;
    if (!available) {
      status.textContent = 'That time is outside this preview. Check the duration and choose another moment.';
      return;
    }
    video.currentTime = time;
  }
  video.addEventListener('play', pauseOthers);
  jump.addEventListener('click', () => {
    pauseOthers();
    video.pause();
    video.currentTime = time;
  });
  replay.addEventListener('click', () => {
    pauseOthers();
    video.currentTime = Math.max(0, time - 1);
    video.play().catch(() => {
      if (video.paused) status.textContent = 'Use the video controls to start playback.';
    });
  });
  if (video.readyState >= 1) ready();
  else video.addEventListener('loadedmetadata', ready, { once: true });
}
