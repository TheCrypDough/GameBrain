(() => {
  'use strict';
  const room = document.querySelector('.shot-room');
  const form = room.querySelector('[data-rehearse]');
  if (form) {
    const shot = form.elements.first;
    const seconds = form.elements.duration;
    const source = room.querySelector('[data-source] video');
    const describe = () => {
      const { length } = shot.selectedOptions[0].dataset;
      const extra = seconds.valueAsNumber - Number(length);
      form.querySelector('[data-time-hint]').textContent = !seconds.validity.valid
        ? `Choose a whole number from ${seconds.min} to 30 seconds.`
        : `${Number(Number(length).toFixed(3))} s of footage · ${Number(extra.toFixed(3))} s extra.`;
    };
    const change = () => {
      const { length, start, camera } = shot.selectedOptions[0].dataset;
      seconds.min = Math.max(4, Math.ceil(Number(length)));
      if (seconds.valueAsNumber < Number(seconds.min)) seconds.value = seconds.min;
      describe();
      if (source) {
        source.pause();
        source.currentTime = Number(start);
        room.querySelector('[data-direction]').textContent = camera ||
          'No camera measurements for this shot. Describe the movement in your camera note.';
      }
    };
    shot.addEventListener('change', change);
    seconds.addEventListener('input', describe);
    change();
  }

  const save = room.querySelector('[data-download]');
  if (save) {
    const field = save.form.elements.prompt;
    const drafts = { team: field.value, brief: save.form.querySelector('[data-brief]').content.textContent };
    const versions = save.form.querySelector('.shot-versions');
    let active = 'team';
    versions.hidden = false;
    for (const button of versions.querySelectorAll('button')) {
      button.addEventListener('click', () => {
        if (button.dataset.version === active) return;
        drafts[active] = field.value;
        active = button.dataset.version;
        field.value = drafts[active];
        field.scrollTop = 0;
        for (const control of versions.querySelectorAll('button')) {
          control.setAttribute('aria-pressed', String(control === button));
        }
      });
    }
    save.hidden = false;
    save.addEventListener('click', () => {
      const link = document.createElement('a');
      const text = save.form.elements.prompt.value;
      link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      link.download = 'shot-direction.txt';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1500);
    });
  }

  const player = room.querySelector('.shot-player');
  if (!player) return;
  const rate = Number(player.dataset.rate);
  const clips = [...player.querySelectorAll('video')];
  const [main, other] = clips;
  const bar = player.querySelector('.shot-transport');
  const marks = player.querySelector('.shot-marks');
  const play = bar.querySelector('[data-play]');
  const label = play.textContent;
  const range = bar.querySelector('input');
  const last = Number(range.max) - 1;
  const report = player.querySelector('[data-error]');
  let running = false;
  let token = 0;
  let animation;

  function display(index) {
    range.value = index + 1;
    range.setAttribute('aria-valuetext', `Frame ${index+1} of ${last+1}`);
    bar.querySelector('[data-clock]').textContent = `Frame ${index+1}`;
    for (const button of marks.querySelectorAll('button')) {
      if (Number(button.dataset.frame) === index) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
  }
  function pause() {
    running = false;
    token++;
    cancelAnimationFrame(animation);
    clips.forEach(video => video.pause());
    play.textContent = label;
  }
  function seek(index) {
    pause();
    for (const video of clips) {
      // Seek inside the frame so rounding at an exact boundary cannot show the previous pose.
      video.currentTime = Math.min((index + .25) / rate, Math.max(0, video.duration - .001));
    }
    display(index);
  }
  function sync() {
    if (!running) return;
    const elapsed = main.currentTime;
    display(Math.min(last, Math.floor(elapsed * rate)));
    if (other && !other.ended && elapsed < other.duration && !other.seeking &&
        Math.abs(other.currentTime - elapsed) > 1.5 / rate) other.currentTime = elapsed;
    animation = requestAnimationFrame(sync);
  }

  play.addEventListener('click', async () => {
    if (running) return seek(Number(range.value) - 1);
    if (Number(range.value) === last + 1 || main.ended) seek(0);
    const current = ++token;
    running = true;
    play.textContent = 'Pause';
    report.textContent = '';
    try {
      await Promise.all(clips.filter(video => video === main || main.currentTime < video.duration)
        .map(video => video.play()));
      if (current === token) sync();
    } catch {
      if (current !== token) return;
      pause();
      report.textContent = 'Playback was interrupted. Press Play to try again.';
    }
  });
  main.addEventListener('ended', () => seek(last));
  range.addEventListener('input', () => seek(Number(range.value) - 1));
  for (const button of marks.querySelectorAll('button')) {
    button.addEventListener('click', () => seek(Number(button.dataset.frame)));
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) pause(); });

  function ready() {
    if (!bar.hidden) return;
    if (clips.some(video => video.error)) {
      report.textContent = 'A video could not load. Check the source files or try the original controls.';
      return;
    }
    if (clips.some(video => !Number.isFinite(video.duration) || video.duration <= 0)) return;
    clips.forEach(video => { video.muted = true; video.controls = false; });
    bar.hidden = marks.hidden = false;
    seek(0);
  }
  for (const video of clips) {
    video.addEventListener('loadedmetadata', ready);
    video.addEventListener('error', () => {
      pause();
      bar.hidden = marks.hidden = true;
      clips.forEach(clip => { clip.controls = true; });
      ready();
    });
  }
  ready();
})();
