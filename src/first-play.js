import { moveText, readMove } from './cue-moves.js';

const link = document.querySelector('[data-link]');
const expiry = document.querySelector('[data-expires]');
if (link) {
  document.querySelector('[data-copy]').onclick = async () => {
    const result = document.querySelector('[data-copied]');
    try {
      await navigator.clipboard.writeText(link.value);
      result.textContent = 'Copied. Share privately with one player.';
    } catch {
      link.focus();
      link.select();
      result.textContent = 'Copy the selected link.';
    }
  };
}
if (expiry) {
  function refresh() {
    const remaining = Number(expiry.dataset.expires) - Date.now();
    expiry.textContent = remaining > 0 ? Math.ceil(remaining / 60_000) + ' min left' : 'Expired. Refresh to try again.';
    if (remaining <= 0 && link) document.querySelector('[data-copy]').disabled = true;
  }
  refresh();
  // This tab only holds the invitation. The creator's draft stays open in
  // the original tab. Never poll for a link secret or player observations.
  async function checkStatus() {
    refresh();
    try {
      const result = await fetch(location.pathname + '?status', { redirect: 'error' });
      if (result.ok) {
        const state = await result.json();
        if (state.id !== expiry.dataset.id || state.waiting !== Boolean(link)) {
          location.reload();
          return;
        }
      }
    } catch { /* The refresh link remains available while offline. */ }
    setTimeout(checkStatus, 4000);
  }
  setTimeout(checkStatus, 4000);
}

const guest = document.querySelector('[data-guest]');
if (guest) {
  const find = name => guest.querySelector('[data-' + name + ']');
  const form = guest.querySelector('form');
  const message = find('message');
  let token = location.hash.slice(1), frame, target, trial, move, timer, closed = false, sending = false;
  history.replaceState(null, '', location.pathname);
  function close(text) {
    closed = true;
    clearInterval(timer);
    frame?.remove();
    token = '';
    for (const section of guest.querySelectorAll('section, [data-leave]')) section.hidden = true;
    message.textContent = text;
    message.focus();
  }
  async function request(action, fields) {
    try {
      const result = await fetch('/first-play', { method: 'POST', credentials: 'omit',
        body: new URLSearchParams({ token, action, ...fields }) });
      if (closed || (action === 'active' && sending)) return;
      if (result.status === 410) {
        close('This playtest has ended or the link was already used. Ask the creator for a fresh link.');
        return;
      }
      const data = await result.json();
      if (result.ok) return data;
      message.textContent = data.error;
    } catch {
      if (!closed && action !== 'active') message.textContent = 'Could not reach the creator’s Studio. Check the connection and retry.';
    }
  }
  if (!/^[a-zA-Z0-9_-]{32}$/u.test(token)) close('Open a fresh playtest link from the creator.');
  window.addEventListener('message', event => {
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (data?.type === 'gamebrain:cue-ready') {
      event.source.postMessage({ type: 'gamebrain:compare-cue', event: target }, '*');
      return;
    }
    if (data?.event !== target) return;
    if (!trial && data.type === 'gamebrain:cue' && ['skipped', 'ended'].includes(data.reason) &&
        typeof data.muted === 'boolean' && Number.isSafeInteger(data.attempt)) {
      trial = { exit: data.reason, muted: data.muted, attempt: data.attempt };
    }
    if (!move && trial && data.type === 'gamebrain:first-move' && data.attempt === trial.attempt) {
      move = readMove({ action: data.action, result: data.result, ms: data.ms, muted: trial.muted });
    }
  });
  find('start').onclick = async () => {
    find('start').disabled = true;
    const start = await request('start');
    if (!start) { find('start').disabled = false; return; }
    message.textContent = '';
    token = start.token;
    target = start.event;
    find('intro').hidden = true;
    find('play').hidden = find('leave').hidden = false;
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
    frame.setAttribute('allow', 'fullscreen *; gamepad *');
    frame.referrerPolicy = 'no-referrer';
    frame.title = 'Play the game';
    frame.className = 'web-player';
    frame.src = start.src;
    find('player').append(frame);
    frame.focus();
    window.scrollTo(0, 0);
    timer = setInterval(() => { if (!sending) request('active'); }, 10_000);
  };
  find('finish').onclick = () => {
    frame.remove();
    frame = null;
    find('play').hidden = true;
    find('reflect').hidden = false;
    find('exit').textContent = trial ? 'Game reported · ' + (trial.exit === 'skipped' ? 'Skip' : 'Full playback') +
      (trial.muted ? ' · Muted' : '') : 'No scene exit reported. You can still describe what happened.';
    if (move) {
      const label = find('include').parentElement;
      label.hidden = false;
      label.querySelector('span').textContent = 'Also share first move · ' + moveText(move);
    }
    window.scrollTo(0, 0);
    form.querySelector('input').focus({ preventScroll: true });
  };
  async function finish(action, fields) {
    if (sending) return;
    sending = true;
    const result = await request(action, fields);
    if (result) close(action === 'send' ? 'Response shared. Thanks for playing!' : 'Playtest ended. No feedback sent.');
    sending = false;
  }
  form.onsubmit = event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    if (trial) Object.assign(fields, { exit: trial.exit, muted: trial.muted });
    if (move && find('include').checked) fields.move = JSON.stringify(move);
    finish('send', fields);
  };
  find('leave').onclick = () => finish('leave');
}
