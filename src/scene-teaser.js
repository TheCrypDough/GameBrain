import { promoFrame } from './promo-frame.js';

const clips = document.querySelectorAll('.teaser-comparison video');
for (const clip of clips) {
  const solo = () => {
    for (const other of clips) if (other !== clip) other.pause();
  };
  // Native controls can also start playback. Ignore queued play events for
  // a clip that a later tap has already stopped.
  clip.addEventListener('play', () => { if (!clip.paused) solo(); });
  for (const button of clip.closest('section').querySelectorAll('[data-reaction]')) {
    button.hidden = false;
    button.onclick = async () => {
      solo();
      clip.muted = button.dataset.muted === '1';
      clip.currentTime = Math.max(0, Number(button.dataset.reaction) / 1000 - 0.75);
      clip.scrollIntoView({ block: 'nearest' });
      try { await clip.play(); } catch (error) { if (error.name !== 'AbortError') clip.focus(); }
    };
  }
}

const form = document.querySelector('[data-trim]');
if (form) {
  const video = document.querySelector('.teaser-room video');
  const frame = promoFrame(video.parentElement);
  const focus = form.elements.namedItem('focus');
  function reframe() {
    const fill = form.elements.framing.value === 'fill';
    focus.parentElement.hidden = !fill;
    frame(form.elements.format.value, fill, focus.value);
  }
  form.addEventListener('input', reframe);
  reframe();
  const start = form.elements.start, end = form.elements.end;
  const play = form.querySelector('[data-replay]');
  const message = form.querySelector('[role=status]');
  const clock = document.querySelector('[data-time]');
  const showTime = () => { clock.textContent = video.currentTime.toFixed(2) + ' s'; };
  video.addEventListener('timeupdate', showTime);
  video.addEventListener('seeked', showTime);
  showTime();
  const ms = seconds => Math.round(seconds * 1000);
  let stopAt, ticking;

  function check() {
    const duration = ms(end.valueAsNumber) - ms(start.valueAsNumber);
    const valid = duration >= 100 && duration <= 30000;
    end.setCustomValidity(valid ? '' : 'Choose 0.1 to 30 seconds after the start.');
    message.textContent = valid ? (duration / 1000) + ' s selected' : 'Choose 0.1 to 30 seconds.';
    play.disabled = !valid || !start.validity.valid || !end.validity.valid;
  }
  function ready() {
    if (!Number.isFinite(video.duration)) return;
    start.max = end.max = String(ms(video.duration) / 1000);
    if (!end.value) end.value = String(Math.min(5, Number(end.max)));
    play.hidden = false;
    for (const button of form.querySelectorAll('[data-mark]')) button.hidden = false;
    check();
  }
  video.addEventListener('loadedmetadata', ready);
  if (video.readyState) ready();
  for (const field of [start, end]) field.addEventListener('input', check);
  for (const button of form.querySelectorAll('[data-mark]')) {
    button.addEventListener('click', () => {
      video.pause();
      form.elements[button.dataset.mark].value = String(ms(video.currentTime) / 1000);
      check();
    });
  }
  function tick() {
    if (stopAt === undefined) return;
    if (video.currentTime < stopAt) {
      ticking = requestAnimationFrame(tick);
      return;
    }
    const endTime = stopAt;
    stopAt = undefined;
    video.pause();
    video.currentTime = endTime;
  }
  video.addEventListener('pause', () => { stopAt = undefined; });
  play.addEventListener('click', async () => {
    video.currentTime = start.valueAsNumber;
    try {
      await video.play();
      cancelAnimationFrame(ticking);
      stopAt = end.valueAsNumber;
      tick();
    } catch (error) {
      if (error.name !== 'AbortError') message.textContent = 'Use the video controls to check the scene.';
    }
  });
}
