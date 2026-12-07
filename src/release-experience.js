const experience = document.querySelector('[data-release-experience]');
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
