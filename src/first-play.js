import { moveText, readMove } from './cue-moves.js';

// Keep native touch and keyboard selection while allowing a long question
// to wrap. With scripts disabled the standard select remains usable.
for (const select of document.querySelectorAll('.retest-plan select')) {
  const wrapper = document.createElement('span');
  wrapper.className = 'retest-choice';
  const text = document.createElement('span');
  text.setAttribute('aria-hidden', 'true');
  const show = () => { text.textContent = select.selectedOptions[0].textContent; };
  select.before(wrapper);
  wrapper.append(select, text);
  show();
  select.addEventListener('input', show);
  window.addEventListener('pageshow', show);
}

for (const expiry of document.querySelectorAll('[data-expires]')) {
  const panel = expiry.closest('section');
  const link = panel.querySelector('[data-link]');
  if (link) panel.querySelector('[data-copy]').onclick = async () => {
    const result = panel.querySelector('[data-copied]');
    try {
      await navigator.clipboard.writeText(link.value);
      const who = link.value.includes('/first-reader#') ? 'reader' : link.value.includes('/first-invitation#') ? 'guest' :
        link.value.includes('/first-play#') ? 'player' : 'viewer';
      result.textContent = 'Copied. Share privately with one ' + who + '.';
    } catch {
      link.focus();
      link.select();
      result.textContent = 'Copy the selected link.';
    }
  };
  function refresh() {
    const remaining = Number(expiry.dataset.expires) - Date.now();
    expiry.textContent = remaining > 0 ? Math.ceil(remaining / 60_000) + ' min left' : 'Expired. Refresh to try again.';
    if (remaining <= 0 && link) panel.querySelector('[data-copy]').disabled = true;
  }
  refresh();
  // Invitation pages have no draft. Poll only for state, never for a link
  // secret or observations. Once the retest has both replies polling stops.
  async function checkStatus() {
    refresh();
    try {
      const url = new URL(location.pathname, location.origin);
      const trial = panel.querySelector('[name=retest]');
      if (trial) url.searchParams.set('retest', trial.value);
      url.searchParams.set('status', panel.querySelector('[name=slot]')?.value ?? '');
      const result = await fetch(url, { redirect: 'error' });
      if (result.ok) {
        const state = await result.json();
        if (state.id !== expiry.dataset.id || state.waiting !== Boolean(link)) {
          // Keep a creator's open rehearsal and current cue intact as
          // another reader starts or finishes. The inbox still refreshes.
          if (panel.hasAttribute('data-reader') || panel.hasAttribute('data-reading-invitation')) {
            const same = state.id === expiry.dataset.id;
            panel.querySelector('[data-reader-status]').textContent = same ? 'Guest is reading' : 'Invitation closed';
            expiry.textContent = same ? 'In use' : 'Refresh responses to continue';
            if (link) {
              link.value = '';
              panel.querySelector('[data-copy]').hidden = link.closest('label').hidden = true;
              panel.querySelector('[data-copied]').textContent = '';
            }
            if (!same) {
              panel.querySelector('form').hidden = true;
              return;
            }
            setTimeout(checkStatus, 4000);
            return;
          }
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
  const video = guest.querySelector('video');
  const interactive = guest.dataset.guest === 'choice';
  const reading = guest.dataset.guest === 'reader';
  const viewing = video || interactive;
  const test = reading ? 'reading' : viewing ? 'screening' : 'playtest';
  const played = new Set();
  let routes;
  let mark;
  const message = find('message');
  let token = location.hash.slice(1), frame, target, trial, move, timer, closed = false, sending = false;
  history.replaceState(null, '', location.pathname);
  // Pasting a fresh invitation into a finished tab changes only the fragment.
  // Restart the guest page without replacing a response still being written.
  window.addEventListener('hashchange', () => {
    if (closed && /^#[a-zA-Z0-9_-]{32}$/u.test(location.hash)) location.reload();
  });
  function close(text) {
    closed = true;
    clearInterval(timer);
    frame?.remove();
    if (video) {
      video.pause();
      video.replaceChildren();
      video.removeAttribute('src');
      video.load();
    }
    token = '';
    for (const section of guest.querySelectorAll('section, [data-leave]')) section.hidden = true;
    message.textContent = text;
    message.focus();
  }
  async function request(action, fields) {
    try {
      const result = await fetch(location.pathname, { method: 'POST', credentials: 'omit',
        body: new URLSearchParams({ token, action, ...fields }) });
      if (closed || (action === 'active' && sending)) return;
      if (result.status === 410) {
        close('This ' + test + ' has ended or the link was already used. Ask the creator for a fresh link.');
        return;
      }
      const data = await result.json();
      if (result.ok) return data;
      message.textContent = data.error;
    } catch {
      if (!closed && action !== 'active') message.textContent = 'Could not reach the creator’s Studio. Check the connection and retry.';
    }
  }
  if (!/^[a-zA-Z0-9_-]{32}$/u.test(token)) close('Open a fresh ' + test + ' link from the creator.');
  function screenFilm({ src, durationMs, track }) {
    const button = find('mark');
    const replay = find('return');
    if (track) {
      const captions = document.createElement('track');
      captions.kind = 'captions';
      captions.srclang = track.language;
      captions.default = !track.burned;
      captions.src = src + '/captions';
      video.append(captions);
    }
    video.onloadeddata = () => { button.disabled = false; };
    video.onerror = () => {
      if (!closed) message.textContent = 'Playback failed. Check your connection or ask the creator for a compatible video.';
    };
    video.src = src + '/media';
    video.focus();
    button.onclick = () => {
      video.pause();
      const positionMs = Math.min(Math.floor(video.currentTime * 1000), durationMs - 1);
      const muted = video.muted || video.volume === 0;
      const captions = Boolean(track && (track.burned || video.textTracks[0]?.mode === 'showing'));
      mark = { positionMs, muted, captions };
      find('at').textContent = [(positionMs / 1000).toFixed(3) + ' s', muted ? 'Muted' : 'Sound on',
        captions ? 'Captions on' : 'Captions off'].join(' · ');
      find('reflect').hidden = replay.hidden = false;
      button.textContent = 'Move mark here';
      form.querySelector('textarea').focus({ preventScroll: true });
    };
    replay.onclick = () => {
      video.currentTime = Math.max(0, mark.positionMs / 1000 - 1);
      video.play().catch(() => { if (!closed) message.textContent = 'Use the video controls to start playback.'; });
    };
  }
  window.addEventListener('message', event => {
    if (reading || !frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (interactive) {
      if (event.origin === 'null' && data?.type === 'gamebrain:film-path' && routes.has(data.key)) played.add(data.key);
      return;
    }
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
    if (interactive) routes = new Map(start.paths.map(path => [path.key, path]));
    if (start.question) {
      find('instruction').textContent = start.instruction;
      find('instruction').hidden = false;
      form.querySelector('textarea').removeAttribute('placeholder');
      if (video) video.muted = start.muted;
      // Let the guest encounter the scene before showing the review question.
      find('question').textContent = start.question;
    }
    find('intro').hidden = true;
    find('play').hidden = find('leave').hidden = false;
    timer = setInterval(() => { if (!sending) request('active'); }, 10_000);
    window.scrollTo(0, 0);
    if (video) return screenFilm(start);
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', interactive || reading ? 'allow-scripts' : 'allow-scripts allow-pointer-lock');
    frame.setAttribute('allow', 'fullscreen *; gamepad *');
    frame.referrerPolicy = 'no-referrer';
    frame.title = reading ? 'Read, watch and play' : interactive ? 'Play the film' : 'Play the game';
    frame.className = 'web-player';
    frame.src = start.src;
    find('player').append(frame);
    frame.focus();
  };
  if (!video) find('finish').onclick = () => {
    frame.remove();
    frame = null;
    find('play').hidden = true;
    find('reflect').hidden = false;
    if (reading) {
      window.scrollTo(0, 0);
      form.querySelector('input').focus({ preventScroll: true });
      return;
    }
    if (interactive) {
      const list = find('routes');
      list.hidden = !played.size;
      for (const key of played) {
        const { from, action, to, trigger } = routes.get(key);
        const label = document.createElement('label');
        const field = document.createElement('input');
        field.type = 'radio';
        field.name = 'route';
        field.value = key;
        const how = trigger === 'wait' ? 'I waited' : 'I chose “' + action + '”';
        label.append(field, from + ' → ' + how + ' → ' + to);
        list.append(label);
      }
      if (!played.size) find('exit').textContent = 'No path recorded. You can still describe what happened.';
      window.scrollTo(0, 0);
      form.querySelector('input').focus({ preventScroll: true });
      return;
    }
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
    if (result) {
      const thanks = reading ? 'Thanks for reading!' : viewing ? 'Thanks for watching!' : 'Thanks for playing!';
      close(action === 'send' ? 'Response shared. ' + thanks
        : (reading ? 'Reading' : viewing ? 'Screening' : 'Playtest') + ' ended. No feedback sent.');
    }
    sending = false;
  }
  form.onsubmit = event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    if (mark) Object.assign(fields, mark);
    if (trial) Object.assign(fields, { exit: trial.exit, muted: trial.muted });
    if (move && find('include').checked) fields.move = JSON.stringify(move);
    finish('send', fields);
  };
  find('leave').onclick = () => finish('leave');
}
