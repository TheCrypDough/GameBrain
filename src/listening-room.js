// The embedded edition uses this same script with no network access.
(() => {
  const room = document.querySelector('[data-listening]');
  if (!room) return;
  const clips = [...room.querySelectorAll('video[data-recording]')];
  const buttons = [...room.querySelectorAll('button[data-play]')];
  const status = room.querySelector('[data-status]');
  const time = room.querySelector('[data-time]');
  const swap = room.querySelector('[data-switch]');
  const note = room.querySelector('[name=observation]');
  const mark = room.querySelector('[name=position]');
  const selected = note?.form?.elements.namedItem('take');
  const labels = 'ABC';
  const fps = Number(room.dataset.rate);
  const length = Number(room.dataset.seconds);
  const last = Number(room.dataset.frames) - 1;
  let selection = 0;
  let sequence = false;
  let version = 0;

  function describe(text) {
    status.textContent = 'Take ' + labels[selection] + ' · ' + text;
  }

  function measure() {
    const seconds = clips[selection].currentTime;
    const frame = Math.max(0, Math.min(last, Math.floor(seconds * fps + 0.00001)));
    time.textContent = seconds.toFixed(mark ? 3 : 2) + ' s · Frame ' + frame;
    if (mark) mark.value = Math.min(Math.floor(seconds * 1000), Math.ceil(length * 1000) - 1);
    if (selected) selected.value = labels[selection];
  }

  function choose(index, position, run, together = false) {
    const source = clips[selection];
    const next = clips[index];
    const token = ++version;
    sequence = together;
    source.pause();
    next.muted = source.muted;
    if (next.volume !== source.volume) next.volume = source.volume;
    if (next.playbackRate !== source.playbackRate) next.playbackRate = source.playbackRate;
    if (next.textTracks[0] && source.textTracks[0]) next.textTracks[0].mode = source.textTracks[0].mode;
    selection = index;
    clips.forEach((clip, i) => {
      clip.hidden = index !== i;
      buttons[i].setAttribute('aria-pressed', String(index === i));
    });
    swap.textContent = 'Switch to ' + labels[(index + 1) % clips.length] + ' here';
    next.currentTime = position;
    measure();
    if (next.error) {
      describe('Video unavailable. Reopen the original or try the other take.');
      return;
    }
    describe(run ? 'Starting…' : 'Paused');
    if (run) next.play().catch(() => {
      if (version === token && next.paused) describe('Press Play on the video to continue.');
    });
  }

  for (const [i, clip] of clips.entries()) {
    buttons[i].onclick = () => choose(i, 0, true);
    for (const event of ['loadedmetadata', 'timeupdate', 'seeked']) {
      clip.addEventListener(event, () => { if (i === selection) measure(); });
    }
    clip.onplaying = () => {
      if (i !== selection) return clip.pause();
      describe(sequence && clips[i + 1] ? labels[i + 1] + ' plays next' : 'Playing');
    };
    clip.onpause = () => {
      if (i !== selection || !clip.paused || clip.ended) return;
      sequence = false;
      describe('Paused');
    };
    clip.onwaiting = () => { if (i === selection && !clip.paused) describe('Loading…'); };
    clip.onerror = () => {
      if (i === selection) describe('Video unavailable. Reopen the original or try the other take.');
    };
    clip.onended = () => {
      if (i !== selection || !clip.ended) return;
      if (sequence && clips[i + 1]) choose(i + 1, 0, true, true);
      else {
        sequence = false;
        describe('Finished');
      }
    };
  }
  room.querySelector('[data-both]').onclick = () => choose(0, 0, true, true);
  swap.onclick = () => {
    const current = clips[selection];
    const position = current.ended ? Math.max(0, last / fps) : current.currentTime;
    choose((selection + 1) % clips.length, position, !current.paused);
  };
  for (const button of room.querySelectorAll('[data-near]')) {
    button.onclick = () => choose(Number(button.dataset.near), Number(button.dataset.at), true);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      sequence = false;
      clips[selection].pause();
    }
  });
  note?.form?.addEventListener('submit', measure);
  const resume = room.querySelector('[data-resume]');
  if (resume) {
    const i = labels.indexOf(resume.dataset.resume);
    const restore = () => choose(i, Number(resume.dataset.mark) / 1000, false);
    resume.onclick = () => {
      restore();
      clips[i].focus({ preventScroll: true });
      clips[i].scrollIntoView({ block: 'nearest' });
    };
    // Reopen at the creator's mark without starting playback or moving focus.
    restore();
  }
  const check = room.querySelector('[data-check]');
  if (check) check.onclick = () => {
    const i = labels.indexOf(check.dataset.start);
    const cue = Number(room.querySelector('[data-near="' + i + '"]').dataset.at);
    const point = check.dataset.check === 'mark' ? Math.max(0, Number(check.dataset.mark) / 1000 - 1) : cue;
    if (check.dataset.check === 'mute') clips[selection].muted = true;
    choose(i, point, true);
    buttons[i].focus({ preventScroll: true });
    clips[i].scrollIntoView({ block: 'nearest' });
  };
  const save = room.querySelector('[data-save-note]');
  if (save) save.addEventListener('click', () => {
    const verdict = room.querySelector('select[name=favorite]');
    const lines = [document.title, room.querySelector('[data-question]').textContent,
      'Take ' + labels[selection] + ' · ' + time.textContent, verdict.selectedOptions[0].text, note.value.trim()];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
    link.download = 'listening-note.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    room.querySelector('[data-note-status]').textContent = 'Note prepared. Check your downloads for listening-note.txt.';
  });

  measure();
  if (clips[selection].error) clips[selection].onerror();
})();
