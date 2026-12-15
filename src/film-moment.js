// These controls only seek within the exact preview attached to each video.
const moments = [...document.querySelectorAll('[data-film-moment]')];
const versions = document.querySelectorAll('#comparison-versions video, [data-outcome-clip] video');
function pauseOtherVersions(video) {
  for (const other of versions) if (other !== video) other.pause();
}
for (const video of versions) video.addEventListener('play', () => pauseOtherVersions(video));
for (const marker of moments) {
  const video = marker.querySelector('video');
  const time = Number(marker.dataset.filmMoment) / 1000;
  const status = marker.querySelector('[role=status]');
  const jump = marker.querySelector('[data-jump]');
  const replay = marker.querySelector('[data-replay]');
  function ready() {
    const available = Number.isFinite(video.duration) && time < video.duration;
    jump.disabled = replay.disabled = !available;
    if (!available) {
      status.textContent = 'That time is outside this preview. Check the duration and choose another moment.';
      return;
    }
    video.currentTime = time;
  }
  jump.addEventListener('click', () => {
    pauseOtherVersions(video);
    video.pause();
    video.currentTime = time;
  });
  replay.addEventListener('click', () => {
    pauseOtherVersions(video);
    video.currentTime = Math.max(0, time - 1);
    video.play().catch(() => {
      if (video.paused) status.textContent = 'Use the video controls to start playback.';
    });
  });
  if (video.readyState >= 1) ready();
  else video.addEventListener('loadedmetadata', ready, { once: true });
}

// A mix cue belongs to one video. It never changes either review mark.
for (const controls of document.querySelectorAll('.saved-cues')) {
  const video = controls.parentElement.querySelector('video');
  if (!video) continue;
  const status = controls.querySelector('[role=status]');
  for (const button of controls.querySelectorAll('[data-cue-start]')) {
    const time = Number(button.dataset.cueStart) / 1000;
    function ready() {
      button.disabled = !(Number.isFinite(video.duration) && time >= 0 && time < video.duration);
    }
    if (video.readyState >= 1) ready();
    else video.addEventListener('loadedmetadata', ready, { once: true });
    button.addEventListener('click', () => {
      pauseOtherVersions(video);
      status.textContent = '';
      video.currentTime = time;
      video.play().catch(error => {
        if (error.name !== 'AbortError' && video.paused) status.textContent = 'Use the video controls to play from this cue.';
      });
    });
  }
  controls.hidden = false;
}

// Start both screenings at the same point before the earlier sound. Use the
// existing players so captions, volume and the draft verdict stay in place.
const listening = document.querySelector('[data-replay-from]');
if (listening && versions.length === 2) {
  const start = Number(listening.dataset.replayFrom) / 1000;
  const status = listening.querySelector('[role=status]');
  for (const [i, button] of listening.querySelectorAll('button').entries()) {
    const video = versions[i];
    button.addEventListener('click', async () => {
      pauseOtherVersions(video);
      status.textContent = '';
      try {
        video.currentTime = start;
        await video.play();
        video.scrollIntoView({ block: 'center' });
      } catch (error) {
        if (error.name !== 'AbortError') status.textContent = 'Open both versions to check the video controls.';
      }
    });
  }
  listening.hidden = false;
}
