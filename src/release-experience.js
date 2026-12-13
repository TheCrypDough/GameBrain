const experience = document.querySelector('[data-release-experience]');
const momentForm = document.querySelector('[data-film-feedback]');
if (experience instanceof HTMLVideoElement && momentForm) {
  const mark = momentForm.querySelector('[data-mark]');
  const repeat = document.querySelector('[data-return-moment]');
  const markedTime = () => Math.max(0, Math.min(Math.floor(experience.currentTime * 1000), Math.ceil(experience.duration * 1000) - 1));
  const form = momentForm.querySelector('form');
  const receipt = momentForm.querySelector('[data-receipt]');
  let sending = false;
  const update = () => {
    mark.disabled = sending || !Number.isFinite(experience.duration) || experience.duration <= 0 || experience.duration >= 86400 || experience.seeking;
    if (repeat) repeat.disabled = mark.disabled;
  };
  for (const event of ['loadedmetadata', 'durationchange', 'seeking', 'seeked', 'emptied']) experience.addEventListener(event, update);
  update();
  momentForm.hidden = false;
  if (repeat) {
    repeat.hidden = false;
    repeat.addEventListener('click', () => {
      experience.pause();
      location.assign(repeat.dataset.returnMoment + '&positionMs=' + markedTime());
    });
  }
  mark.addEventListener('click', () => {
    experience.pause();
    receipt.replaceChildren();
    const ms = markedTime();
    form.elements.positionMs.value = ms;
    form.querySelector('[role="status"]').textContent = 'Note at ' + (ms / 1000).toFixed(3) + ' s. Replaying keeps this time.';
    mark.textContent = 'Move note to current time';
    form.hidden = false;
    form.elements.note.focus();
  });
  form.addEventListener('reset', () => {
    form.hidden = true;
    mark.textContent = 'Leave a note at this moment';
    mark.focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    const body = new URLSearchParams(new FormData(form));
    sending = true;
    update();
    const controls = form.querySelectorAll('button, textarea, input');
    controls.forEach(control => { control.disabled = true; });
    receipt.textContent = 'Sending…';
    try {
      const response = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' }, body });
      const result = response.ok && await response.json();
      if (!result?.sent) throw new Error();
      receipt.textContent = 'Private note sent at ' + (Number(body.get('positionMs')) / 1000).toFixed(3) + ' s. ';
      if (result.thread) {
        const link = document.createElement('a');
        link.href = result.thread;
        link.textContent = 'Open private updates';
        receipt.append(link);
      }
      form.reset();
    } catch {
      receipt.textContent = 'Could not confirm delivery. Your draft is still here. Check your connection and sign-in.';
    } finally {
      sending = false;
      controls.forEach(control => { control.disabled = false; });
      update();
      if (form.hidden) mark.focus();
    }
  });
}
if (experience && globalThis.crypto?.randomUUID) {
  let browser;
  let start;
  let finished = false;
  async function sendExperience(phase) {
    const body = new URLSearchParams({ phase, browser, campaign: experience.dataset.campaign });
    try {
      const response = await fetch(experience.dataset.releaseExperience, { method: 'POST', body, keepalive: true, credentials: 'omit' });
      return response.ok;
    } catch { return false; }
  }
  async function report(phase) {
    if (phase === 'start' && !start) {
      try { browser = audienceBrowserId('gamebrain-release-activity'); } catch { return; }
      start = sendExperience('start');
    } else if (phase === 'complete' && start && !finished) {
      finished = true;
      const started = await start || await sendExperience('start');
      if (!started || !await sendExperience('complete')) finished = false;
    }
  }
  if (experience instanceof HTMLVideoElement) {
    experience.addEventListener('playing', event => { if (event.isTrusted) void report('start'); });
    experience.addEventListener('ended', event => {
      if (event.isTrusted && mediaMostlyPlayed(experience)) void report('complete');
    });
  } else if (experience instanceof HTMLIFrameElement) {
    window.addEventListener('message', event => {
      if (event.origin !== 'null' || event.source !== experience.contentWindow || event.data?.type !== 'gamebrain:experience') return;
      void report(event.data.phase);
    });
  }
}
