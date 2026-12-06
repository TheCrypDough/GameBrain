const [releaseAction, ...otherActions] = document.querySelectorAll('[data-release-activity]');
const activity = releaseAction ?? document.querySelector('[data-announcement-activity]');
if (activity && globalThis.crypto?.randomUUID) {
  const endpoint = activity.dataset.releaseActivity ?? activity.dataset.announcementActivity;
  const campaign = activity.dataset.campaign;
  const storageKey = releaseAction ? 'gamebrain-release-activity' : 'gamebrain-announcement-activity';
  function record(kind, destination) {
    let browser;
    try {
      const day = new Date().toISOString().slice(0, 10);
      const saved = localStorage.getItem(storageKey);
      if (saved?.startsWith(day + ':')) browser = saved.slice(day.length + 1);
      else {
        browser = crypto.randomUUID();
        localStorage.setItem(storageKey, day + ':' + browser);
      }
    } catch { return; }
    const body = new URLSearchParams({ kind, browser, campaign });
    if (destination) body.set('destination', destination);
    void fetch(endpoint, { method: 'POST', body, keepalive: true, credentials: 'omit' }).catch(() => {});
  }
  function recordVisit() {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', recordVisit);
    record('visit');
  }
  document.addEventListener('visibilitychange', recordVisit);
  recordVisit();
  if (releaseAction) {
    for (const type of ['click', 'auxclick']) {
      for (const action of [releaseAction, ...otherActions]) {
        action.addEventListener(type, event => {
          if (event.isTrusted && [0, 1].includes(event.button)) record('open', action.dataset.destinationKey);
        });
      }
    }
  }
}
