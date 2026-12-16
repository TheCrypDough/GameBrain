// Studio's Blender previews use a constant frame rate and start at video
// time zero, even when the chosen scene range starts much later.
const players = document.querySelectorAll('[data-shot-frames]');
for (const panel of players) {
  const movie = panel.querySelector('video');
  const start = Number(panel.dataset.start);
  const end = Number(panel.dataset.end);
  const rate = Number(panel.dataset.rate);
  const input = panel.querySelector('input');
  const readout = panel.querySelector('output');
  const previous = panel.querySelector('[data-previous]');
  const next = panel.querySelector('[data-next]');
  const mark = panel.querySelector('[data-mark]');
  const revisit = panel.querySelector('[data-revisit]');
  const controls = panel.querySelector('[data-frame-controls]');
  const pair = panel.querySelector('.lens-pair');
  const play = panel.querySelector('[data-play]');
  let target;
  const at = () => Math.min(end, start + Math.floor(movie.currentTime * rate + 0.00001));

  const refresh = () => {
    const frame = at();
    readout.value = 'Frame ' + frame;
    previous.disabled = frame === start;
    next.disabled = frame === end;
  };
  const seek = frame => {
    movie.pause();
    // Aim inside the frame to avoid rounding onto the preceding frame.
    movie.currentTime = (Math.min(end, Math.max(start, frame)) - start + 0.5) / rate;
    refresh();
  };
  const ready = () => {
    if (!Number.isFinite(movie.duration) || (end - start + 0.5) / rate > movie.duration) return;
    controls.hidden = false;
    // Native controls on a short paused clip can hide the subject and
    // round the duration down to 0:00. Keep the picture clear for framing.
    if (movie.duration < 2) {
      movie.controls = false;
      play.hidden = false;
    }
    if (pair) pair.hidden = false;
    if (target !== undefined) seek(target);
    else if (revisit) seek(Number(revisit.dataset.revisit));
    else refresh();
    target = undefined;
  };

  for (const choice of panel.querySelectorAll('[data-lens]')) {
    choice.addEventListener('click', () => {
      if (choice.getAttribute('aria-pressed') === 'true') return;
      target ??= at();
      movie.pause();
      controls.hidden = true;
      for (const other of pair.querySelectorAll('button')) other.setAttribute('aria-pressed', String(choice === other));
      movie.src = choice.dataset.lens;
    });
  }
  previous.addEventListener('click', () => seek(at() - 1));
  play.addEventListener('click', () => {
    if (!movie.paused) return movie.pause();
    movie.currentTime = 0;
    movie.play().catch(() => { movie.controls = true; });
  });
  movie.addEventListener('pause', () => { play.textContent = 'Play shot'; });
  next.addEventListener('click', () => seek(at() + 1));
  mark?.addEventListener('click', () => {
    movie.pause();
    input.value = String(at());
    input.focus({ preventScroll: true });
  });
  revisit?.addEventListener('click', () => seek(Number(revisit.dataset.revisit)));
  input?.addEventListener('change', () => {
    if (input.value && input.validity.valid && movie.readyState) seek(input.valueAsNumber);
  });
  movie.addEventListener('timeupdate', refresh);
  movie.addEventListener('seeked', refresh);
  movie.addEventListener('play', () => {
    play.textContent = 'Pause';
    for (const other of players) if (panel !== other) other.querySelector('video').pause();
  });
  movie.addEventListener('error', () => { controls.hidden = true; });
  movie.addEventListener('loadedmetadata', ready);
  if (movie.readyState) ready();
  const details = panel.closest('details');
  const load = () => {
    if (details?.open && movie.preload === 'none') movie.preload = 'metadata';
    if (details && !details.open) movie.pause();
  };
  details?.addEventListener('toggle', load);
  load();
}
