// Jump inside the actual private MP4. The editor's stand-in player and
// unsaved timing are independent of this video.
for (const button of document.querySelectorAll('[data-replay-render]')) {
  const side = button.closest('[data-crew-version]');
  replay(button, side ? side.querySelector('video') : document.querySelector('.stage-layout > video'));
}

function replay(button, video) {
  const status = button.nextElementSibling;
  const start = Number(button.dataset.start);
  const end = Number(button.dataset.end);
  let segment = false, frame;

  function release() {
    segment = false;
    cancelAnimationFrame(frame);
  }

  function follow() {
    cancelAnimationFrame(frame);
    if (!segment || video.paused) return;
    if (!video.seeking && video.currentTime >= end - 1 / 24) {
      release();
      video.pause();
      if (video.currentTime >= end) video.currentTime = end - 1 / 24;
      status.textContent = 'Shot finished.';
      return;
    }
    frame = requestAnimationFrame(follow);
  }

  button.onclick = async () => {
    release();
    status.textContent = '';
    video.currentTime = start;
    segment = true;
    video.scrollIntoView({ block: 'nearest' });
    try {
      await video.play();
      if (segment) follow();
    } catch {
      release();
      status.textContent = 'Use the video controls to play this shot.';
    }
  };
  video.onseeking = () => {
    if (video.currentTime < start - .01 || video.currentTime >= end) release();
  };
  video.onpause = () => cancelAnimationFrame(frame);
  video.onended = release;
  video.onplay = () => {
    for (const other of document.querySelectorAll('video')) if (other !== video) other.pause();
    status.textContent = '';
    follow();
  };
  video.ontimeupdate = follow;
  button.hidden = false;
}
