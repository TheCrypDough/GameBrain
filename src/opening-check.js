// Each private export keeps its own unsent words, only for this page. Never seek the review player.
const drafts = new WeakMap();
const project = location.pathname.match(/^\/studio\/projects\/[\da-f-]+(?=\/)/u)?.[0];
let active;

function openCheck(button, source) {
  if (active) return;
  const src = new URL(source.src);
  if (src.origin !== location.origin) return;
  const aspect = button.dataset.openingCheck, silent = button.hasAttribute('data-silent');
  const panel = document.createElement('dialog');
  panel.className = 'opening-check';
  panel.setAttribute('aria-labelledby', 'opening-heading');
  panel.innerHTML = `
    <div class="oc-bar">
      <h2 id="opening-heading">Opening test <span></span></h2>
      <button type="button" class="quiet" data-close autofocus>Close</button>
    </div>
    <div class="oc-stage">
      <div class="oc-read" role="status" aria-atomic="true"></div>
      <progress max="2" value="0" aria-label="Opening playback"></progress>
    </div>
    <div class="oc-actions">
      <button type="button" class="action" data-mute></button>
      <button type="button" class="quiet" data-hear>Play with sound</button>
      <small>Silent export</small>
      <label>Length <select><option value="1">1 s</option><option value="2" selected>2 s</option>
        <option value="3">3 s</option><option value="5">5 s</option></select></label>
    </div>
    <details>
      <summary>Ask the trailer team for two openings</summary>
      <form method="post" target="_blank" rel="noopener" autocomplete="off">
        <input type="hidden" name="recipient" value="trailer">
        <label>Brief for the team
          <textarea rows="4" required maxlength="420" name="question" aria-describedby="oc-privacy"></textarea>
        </label>
        <p id="oc-privacy">Only these words go into a new draft. The video stays here. Review the draft before asking anyone to work.</p>
        <button class="action">Open team draft in a new tab</button>
      </form>
    </details>`;
  const get = selector => panel.querySelector(selector);
  const stage = get('.oc-stage'), read = get('.oc-read'), meter = get('progress');
  const mute = get('[data-mute]'), hear = get('[data-hear]'), length = get('select');
  const brief = get('textarea'), form = get('form');
  const writing = get('details');
  get('h2 span').textContent = aspect;
  hear.hidden = silent;
  get('small').hidden = !silent;
  form.action = project + '/workspace';
  function suggestion() {
    return `Compare two openings for a ${aspect} clip. Keep one shot and make its promise clear without sound. Give me one invitation the shot can support.\n\nWhat I saw and what I expect next: `;
  }
  brief.value = drafts.get(button) ?? suggestion();
  brief.addEventListener('input', () => {
    brief.setCustomValidity('');
    drafts.set(button, brief.value);
  });
  form.addEventListener('submit', event => {
    stop();
    if (!brief.value.trim()) {
      event.preventDefault();
      brief.setCustomValidity('Write a brief for the trailer team.');
      brief.reportValidity();
    }
  });

  let player, tick, timeout;
  function message(line, tip) {
    const title = document.createElement('strong');
    title.textContent = line;
    read.replaceChildren(title, document.createTextNode(tip));
  }
  function stop(reason = 'stopped') {
    if (!player) return;
    const video = player;
    player = null;
    clearTimeout(timeout);
    cancelAnimationFrame(tick);
    const played = Math.min(meter.max, video.currentTime);
    const sound = video.muted ? 'Muted' : 'Sound on';
    video.muted = true;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    meter.value = played;
    mute.textContent = 'Replay muted';
    length.disabled = false;
    hear.disabled = false;
    if (reason === 'error') message('Couldn’t play this opening', 'Try again or check the original player.');
    else if (reason !== 'finished') message('Playback stopped', 'Replay to try the opening again.');
    else message('What do you expect next?', `${sound} · ${Number(played.toFixed(2))} s. Name the action you remember.`);
  }
  function play(muted) {
    if (player || !panel.open || document.hidden) return;
    for (const other of document.querySelectorAll('video, audio')) if (!other.paused) other.pause();
    const limit = Number(length.value);
    const video = document.createElement('video');
    player = video;
    meter.max = limit;
    meter.value = 0;
    video.muted = muted;
    video.playsInline = true;
    video.disablePictureInPicture = true;
    video.setAttribute('aria-label', muted ? 'Muted opening' : 'Opening with sound');
    for (const track of source.querySelectorAll('track')) {
      const copy = track.cloneNode();
      if (track.track.mode === 'showing') copy.default = true;
      video.append(copy);
    }
    // Ignore a viewer's saved #t mark. Bound playback in media time, even if decoding stalls.
    src.hash = `t=0,${limit}`;
    video.src = src.href;
    stage.prepend(video);
    message('Loading the opening…', muted ? 'Muted' : 'Sound on');
    mute.textContent = 'Stop playback';
    length.disabled = true;
    hear.disabled = true;
    const done = reason => { if (player === video) stop(reason); };
    video.onplaying = () => {
      if (player !== video) return;
      clearTimeout(timeout);
      read.replaceChildren();
    };
    video.onerror = () => done('error');
    video.onended = () => done('finished');
    video.onpause = () => done(video.ended || video.currentTime >= limit - .05 ? 'finished' : 'stopped');
    const update = () => {
      if (player !== video) return;
      meter.value = video.currentTime;
      if (video.currentTime >= limit) return done('finished');
      tick = requestAnimationFrame(update);
    };
    timeout = setTimeout(() => done('error'), 15000);
    tick = requestAnimationFrame(update);
    video.play().catch(() => done('error'));
  }

  mute.onclick = () => player ? stop() : play(true);
  hear.onclick = () => play(false);
  writing.ontoggle = () => { if (writing.open) stop(); };
  const hide = () => { if (document.hidden) stop(); };
  function close() {
    if (active !== panel) return;
    stop();
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pagehide', close);
    active = null;
    panel.close();
    panel.remove();
    button.focus({ preventScroll: true });
  }
  get('[data-close]').onclick = close;
  panel.oncancel = event => { event.preventDefault(); close(); };
  panel.onclose = close;
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', close);
  document.body.append(panel);
  active = panel;
  panel.showModal();
  play(true);
}

if (project && typeof HTMLDialogElement !== 'undefined') {
  for (const button of document.querySelectorAll('[data-opening-check]')) {
    const source = button.previousElementSibling;
    if (!(source instanceof HTMLVideoElement) || !source.src) continue;
    button.hidden = false;
    button.onclick = () => openCheck(button, source);
  }
}
