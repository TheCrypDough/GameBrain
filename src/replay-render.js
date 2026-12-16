// Jump inside the actual private MP4. The editor's stand-in player and
// unsaved timing are independent of this video.
const button = document.querySelector('[data-replay-render]');
const video = document.querySelector('.stage-layout > video');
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
  status.textContent = '';
  follow();
};
video.ontimeupdate = follow;
button.hidden = false;
