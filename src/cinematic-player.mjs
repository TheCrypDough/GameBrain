// Embedded in each browser revision. Keep all runtime dependencies inside this
// function. The game and videos are served from the same reviewed package.
export function installCinematics(cues) {
  const folder = new URL('.', document.currentScript.src);
  const clips = new Map(cues);
  let active;
  let muted = false;
  function play(name) {
    if (!clips.has(name)) return Promise.resolve('unbound');
    if (active) return active.name === name ? active.promise : Promise.resolve('busy');
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    const previous = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.id = 'gb-cinematic';
    dialog.setAttribute('aria-label', 'Game cinematic');
    dialog.innerHTML = `<style>
      #gb-cinematic {position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;border:0;
        box-sizing:border-box;margin:0;padding:0;color:#f8fafb;background:#070a0e;font:16px/1.3 system-ui;overflow:hidden}
      #gb-cinematic[open] {display:grid;grid-template-rows:minmax(0,1fr) auto}
      #gb-cinematic video {width:100%;height:100%;object-fit:contain;display:block}
      #gb-cinematic footer {position:static;display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:0;
        padding:6px 8px max(6px,env(safe-area-inset-bottom));background:#10151c}
      #gb-cinematic button {width:auto;min-width:0;min-height:44px;height:auto;cursor:pointer;
        border:1px solid #6c7a85;border-radius:6px;padding:4px 10px;background:#202b35;color:inherit;margin:0;font:inherit}
      #gb-cinematic button:last-child {margin-left:auto;background:#b5f3db;color:#0c1b16}
      #gb-cinematic button:focus-visible {outline:2px solid white;outline-offset:2px}
      #gb-cinematic [role=status]:not(:empty) {flex-basis:100%;text-align:left}
    </style>
    <video playsinline></video><footer>
    <span role="status"></span>
    <button type="button" id="gb-pause">Pause</button>
    <button type="button" id="gb-mute">Mute</button>
    <button type="button" id="gb-skip">Skip</button></footer>`;
    const video = dialog.querySelector('video');
    const status = dialog.querySelector('[role=status]');
    const [pause, mute, skip] = dialog.querySelectorAll('button');
    active = { name, promise };
    let finished = false;
    function finish(reason) {
      if (finished) return;
      finished = true;
      window.removeEventListener('keydown', keys, true);
      if (dialog.open) dialog.close();
      video.pause();
      video.removeAttribute('src');
      video.load();
      dialog.remove();
      active = undefined;
      if (reason === 'error' && document.body) {
        const warning = document.createElement('span');
        warning.setAttribute('role', 'status');
        warning.textContent = 'Video unavailable. Returning to game.';
        warning.style.cssText = 'position:fixed;z-index:2147483647;top:6px;left:6px;padding:8px;background:black;color:white;pointer-events:none';
        document.body.append(warning);
        setTimeout(() => warning.remove(), 3500);
      }
      const focus = previous?.isConnected && previous !== document.body && !previous.disabled && !previous.hidden
        ? previous : document.querySelector('#action:not(:disabled):not([hidden]),#reset');
      focus?.focus({ preventScroll: true });
      resolve(reason);
    }
    function keys(event) {
      // The illustrated and 3D games also listen for keyboard controls.
      event.stopImmediatePropagation();
      if (event.key === 'Escape') { event.preventDefault(); finish('skipped'); }
    }
    function start() {
      video.play().catch(() => {
        if (finished || !video.paused || video.error) return;
        status.textContent = 'Press Play to start the video.';
        pause.textContent = 'Play';
      });
    }
    dialog.oncancel = event => { event.preventDefault(); finish('skipped'); };
    dialog.onclose = () => finish('skipped');
    skip.onclick = () => finish('skipped');
    pause.onclick = () => video.paused ? start() : video.pause();
    function setMuted(value) {
      video.muted = muted = value;
      mute.textContent = muted ? 'Unmute' : 'Mute';
    }
    setMuted(muted);
    mute.onclick = () => setMuted(!muted);
    video.onplaying = () => { pause.textContent = 'Pause'; status.textContent = ''; };
    video.onpause = () => { pause.textContent = 'Play'; };
    video.onwaiting = () => { status.textContent = 'Loading video…'; };
    video.onended = () => finish('ended');
    video.onerror = () => finish('error');
    try {
      (document.body || document.documentElement).append(dialog);
      dialog.showModal();
      window.addEventListener('keydown', keys, true);
      skip.focus({ preventScroll: true });
      video.src = new URL(clips.get(name), folder).href;
      start();
    } catch { finish('error'); }
    return promise;
  }
  window.GameBrainCinematics = Object.freeze({
    play, get active() { return Boolean(active); }, get finished() { return active?.promise; }
  });
}
