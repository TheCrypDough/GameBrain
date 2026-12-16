// Load the build only when the creator asks. Returning to the teaser
// leaves a film paused in place. Stop a running game explicitly.
const rehearsal = document.querySelector('.rehearsal');
const original = rehearsal.querySelector('#original-moment');
const clips = rehearsal.querySelectorAll('video');
const stage = rehearsal.querySelector('[data-player]');
// A play event doesn't bubble. Listen in capture so the full cut, which
// is mounted on demand, also pauses the teaser and the original moment.
rehearsal.addEventListener('play', event => {
  if (stage?.querySelector('iframe')) return event.target.pause();
  for (const clip of rehearsal.querySelectorAll('video')) if (clip !== event.target) clip.pause();
}, true);
for (const cue of rehearsal.querySelectorAll('[data-cue]')) {
  cue.hidden = false;
  cue.addEventListener('click', async () => {
    const video = original.querySelector('video');
    const status = original.querySelector('[role=status]');
    status.textContent = '';
    try {
      video.currentTime = Number(cue.dataset.cue);
      await video.play();
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'Check the source and press play on the original scene.';
    }
  });
}
const start = rehearsal.querySelector('[data-start]');
if (start) {
  const player = stage;
  const initial = start.textContent;
  const mark = rehearsal.querySelector('[data-return-mark]');
  const skip = rehearsal.querySelector('[data-skip-player]');
  function seek() {
    const video = player.querySelector('video');
    if (!video) return;
    video.pause();
    video.currentTime = Number(mark.dataset.returnMark);
  }
  mark?.addEventListener('click', seek);
  start.hidden = false;
  start.setAttribute('aria-expanded', 'false');
  start.addEventListener('click', () => {
    if (player.childElementCount) {
      player.replaceChildren();
      if (mark) mark.hidden = true;
      if (skip) skip.hidden = true;
      start.textContent = initial;
      start.setAttribute('aria-expanded', 'false');
      for (const clip of clips) clip.controls = true;
      for (const cue of rehearsal.querySelectorAll('[data-cue]')) cue.disabled = false;
      return;
    }
    const preview = rehearsal.querySelector('template').content.firstElementChild.cloneNode(true);
    const game = preview.tagName === 'IFRAME';
    for (const clip of clips) {
      clip.pause();
      if (game) clip.controls = false;
    }
    for (const cue of rehearsal.querySelectorAll('[data-cue]')) cue.disabled = game;
    if (mark) preview.addEventListener('loadedmetadata', seek, { once: true });
    player.append(preview);
    if (mark) mark.hidden = false;
    if (skip) skip.hidden = false;
    start.textContent = game ? 'Stop player' : 'Close film';
    start.setAttribute('aria-expanded', 'true');
    start.scrollIntoView({ block: 'start' });
  });
}

// Checking in on a mission must not replace the player or reset the cut.
const meeting = rehearsal.querySelector('[data-meeting]');
if (meeting) {
  const status = rehearsal.querySelector('[data-meeting-status]');
  let pending = false;
  let timer;
  let stale = false;
  const watching = () => Boolean(meeting.querySelector('[data-waiting]'));
  const schedule = () => {
    clearTimeout(timer);
    if (watching() && !stale && !document.hidden) timer = setTimeout(refresh, 3500);
  };
  async function refresh() {
    if (pending || stale || document.hidden || meeting.querySelector('.rehearse-choice')) return;
    pending = true;
    try {
      const res = await fetch(location.href, { headers: { Accept: 'application/json' } });
      const data = res.ok && await res.json();
      if (data.key !== meeting.dataset.meeting || data.scope !== meeting.dataset.scope) {
        stale = true;
        meeting.replaceChildren();
        status.textContent = 'Reopen the rehearsal to check the current permissions and release step.';
        return;
      }
      const content = document.createElement('template');
      content.innerHTML = data.html;
      if (content.innerHTML !== meeting.innerHTML) {
        const focused = meeting.contains(document.activeElement);
        meeting.replaceChildren(content.content);
        if (focused) meeting.querySelector('a, button')?.focus({ preventScroll: true });
      }
      status.textContent = '';
    } catch {
      status.textContent = 'Could not refresh team replies. Your player is still open.';
    } finally {
      pending = false;
      schedule();
    }
  }
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  schedule();
}
