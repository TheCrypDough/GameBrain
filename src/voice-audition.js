const room = document.querySelector('.voice-audition');
const tracks = [...room.querySelectorAll('[data-take]')];
const message = room.querySelector('[data-player-error]');

for (const track of tracks) {
  const letter = track.dataset.take;
  const audio = track.querySelector('audio');
  const play = track.querySelector('[data-play]');
  const restart = track.querySelector('[data-replay]');
  const head = track.querySelector('[data-playhead]');
  let frame;
  let attempt = 0;

  function updateHead() {
    if (!audio.duration || !Number.isFinite(audio.duration)) return;
    const x = Math.min(audio.currentTime / audio.duration, 1) * Number(head.dataset.end);
    head.setAttribute('visibility', audio.ended || !x ? 'hidden' : 'visible');
    head.setAttribute('transform', 'translate(' + x + ' 0)');
    if (!audio.paused && !matchMedia('(prefers-reduced-motion: reduce)').matches) frame = requestAnimationFrame(updateHead);
  }
  function sync() {
    cancelAnimationFrame(frame);
    play.textContent = (audio.paused ? audio.currentTime && !audio.ended ? 'Resume ' : 'Play ' : 'Pause ') + letter;
    updateHead();
  }
  function start(rewind) {
    message.textContent = '';
    const token = ++attempt;
    for (const other of tracks) if (other !== track) other.querySelector('audio').pause();
    if (rewind) audio.currentTime = 0;
    audio.play().catch(error => {
      if (token === attempt && error.name !== 'AbortError') {
        message.textContent = 'Could not play take ' + letter + '. Open the mission to check the original recording.';
        sync();
      }
    });
  }

  play.addEventListener('click', () => audio.paused ? start(false) : audio.pause());
  restart.addEventListener('click', () => start(true));
  for (const event of ['play', 'pause', 'ended', 'loadedmetadata', 'seeked']) audio.addEventListener(event, sync);
  audio.addEventListener('timeupdate', () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) sync();
  });
  audio.hidden = true;
  play.hidden = false;
  restart.hidden = false;
}
