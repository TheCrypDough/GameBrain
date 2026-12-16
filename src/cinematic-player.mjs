export const isGameEvent = value => typeof value === 'string' && /^[a-z][a-z0-9_.-]{0,63}$/iu.test(value);

// Embedded in each browser revision. Keep all runtime dependencies inside this
// function. The game and videos are served from the same reviewed package.
export function installCinematics(cues, returns) {
  const folder = new URL('.', document.currentScript.src || location.href);
  const clips = new Map(cues);
  const local = location.protocol === 'file:';
  let active;
  let muted = false;
  function play(name) {
    if (!clips.has(name)) return Promise.resolve('unbound');
    if (active) return active.name === name ? active.promise : Promise.resolve('busy');
    returns?.begin(name);
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    const previous = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.id = 'gb-cinematic';
    // Two different moves may intentionally play the same packaged shot.
    dialog.dataset.gbEvent = name;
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
      if (reason === 'ended' || reason === 'skipped') returns?.show(name, reason, muted);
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
      const clip = clips.get(name);
      // Studio serves the game in a sandbox with an opaque origin.
      if (clip.captions && !local && !clip.captions.timings) video.crossOrigin = 'anonymous';
      video.src = new URL(clip.file ?? clip, folder).href;
      if (clip.captions && (local || clip.captions.timings)) {
        const track = video.addTextTrack('captions', clip.captions.label, clip.captions.language);
        track.mode = 'showing';
        const timings = clip.captions.timings ?? JSON.parse(document.getElementById('gb-cinematic-tracks').textContent)[clip.captions.file];
        for (const [start, end, text] of timings) {
          const plain = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
          track.addCue(new VTTCue(start / 1000, end / 1000, plain));
        }
      } else if (clip.captions) {
        const track = document.createElement('track');
        track.kind = 'captions';
        track.label = clip.captions.label;
        track.srclang = clip.captions.language;
        track.src = new URL(clip.captions.file, folder).href;
        track.default = true;
        video.append(track);
        track.track.mode = 'showing';
      }
      start();
    } catch { finish('error'); }
    return promise;
  }
  window.GameBrainCinematics = Object.freeze({
    play, get active() { return Boolean(active); }, get finished() { return active?.promise; },
    reportMove(action, result) { if (!active) returns?.reportMove?.(action, result); }
  });
}

// A private screening can ask about a single event even before the editor
// adds a hint. Preserve the exact game and never observe raw controls.
export function observeReturns(events, hints) {
  if (window.parent === window || !location.pathname.startsWith('/screen-assets/') || !/^https?:$/u.test(location.protocol)) return hints;
  let compare, pending, attempt = 0;
  window.addEventListener('message', event => {
    if (event.source === window.parent && event.origin === location.origin &&
        event.data?.type === 'gamebrain:compare-cue' && events.includes(event.data.event)) compare = event.data.event;
  });
  window.parent.postMessage({ type: 'gamebrain:cue-ready' }, location.origin);
  function reportMove(action, result) {
    if (!pending) return;
    const { event, started } = pending;
    pending = undefined;
    if (typeof action !== 'string' || typeof result !== 'string' || action.length > 60 || result.length > 60) return;
    const ms = Math.round(performance.now() - started);
    window.parent.postMessage({ type: 'gamebrain:first-move', event, attempt, ms, action, result }, location.origin);
  }
  return {
    begin(name) { pending = undefined; hints?.begin(name); },
    show(name, reason, muted) {
      hints?.show(name, reason, muted);
      if (name !== compare) return;
      pending = { event: name, started: performance.now() };
      window.parent.postMessage({ type: 'gamebrain:cue', event: name, reason, muted, attempt: ++attempt }, location.origin);
    },
    reportMove
  };
}

// Kept self-contained for the exported player. Unlock audio on the game
// gesture. If autoplay is unavailable the written cue still reaches the player.
export function returnPlayer(entries, synth) {
  const cues = new Map(entries);
  let context, player, hint, timer;
  function fit() {
    if (!hint) return;
    const label = hint.firstElementChild;
    label.style.transform = '';
    const box = label.getBoundingClientRect();
    // Keep the chosen column. Shift just enough to clear nearby controls
    // and text, even after a resize or phone rotation. Canvas artwork has
    // no DOM bounds of its own and still needs a creator's placement check.
    const selector = 'button, a, input, select, textarea, [role="button"], h1, p, output, #goal, #scene, #turn, #lives';
    const controls = Array.from(document.querySelectorAll(selector)).slice(0, 160)
      .map(node => node.getBoundingClientRect()).filter(rect => rect.width && rect.height &&
        rect.left < box.right && rect.right > box.left && rect.bottom > 0 && rect.top < innerHeight);
    // Godot draws the title and story choices inside the canvas. Keep hints
    // in the illustration when the chosen column intersects the artwork.
    const canvas = document.querySelector('canvas[data-gb-story-art]');
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const [width, top, bottom] = canvas.dataset.gbStoryArt.split(',', 3).map(Number);
      if (width > 0 && width <= 1 && top >= 0 && top < bottom && bottom <= 1 &&
          box.left < rect.left + rect.width * width && box.right > rect.left) {
        controls.push({ top: rect.top, bottom: rect.top + rect.height * top },
          { top: rect.top + rect.height * bottom, bottom: rect.bottom });
      }
    }
    const positions = [box.top, ...controls.flatMap(rect => [rect.bottom + 8, rect.top - box.height - 8])];
    let best = box.top, score = Infinity;
    for (const top of positions) {
      if (top < 4 || top + box.height > innerHeight - 4) continue;
      const overlap = controls.reduce((sum, rect) => sum + Math.max(0,
        Math.min(rect.bottom, top + box.height) - Math.max(top, rect.top)), 0);
      const cost = overlap * innerHeight + Math.abs(top - box.top);
      if (cost < score) { best = top; score = cost; }
    }
    label.style.transform = 'translateY(' + (best - box.top) + 'px)';
  }
  function clear() {
    clearTimeout(timer);
    window.removeEventListener('resize', fit);
    hint?.remove();
    hint = undefined;
    player?.stop();
  }
  function begin(name) {
    clear();
    if (cues.get(name)?.kind !== 'sound') return;
    try {
      context ??= new AudioContext();
      player ??= synth(context);
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch { /* Caption only. */ }
  }
  function show(name, reason, muted) {
    const cue = cues.get(name);
    if (!cue) return;
    const visual = cue.kind === 'landmark';
    const anchor = cue.anchor ?? 'bottom-center';
    const [row, column] = anchor.split('-');
    const node = document.createElement('div');
    node.id = 'gb-return-cue';
    node.dataset.kind = cue.kind;
    node.dataset.exit = reason;
    node.setAttribute('role', 'status');
    node.style.cssText = 'position:fixed;inset:0;display:flex;pointer-events:none;z-index:2147483646;' +
      'box-sizing:border-box;padding:clamp(10px,5vh,42px) 5%;' +
      'align-items:' + ({ top:'flex-start', middle:'center', bottom:'flex-end' })[row] + ';' +
      'justify-content:' + ({ left:'flex-start', center:'center', right:'flex-end' })[column];
    const label = document.createElement('span');
    label.style.cssText = 'display:flex;gap:9px;align-items:center;max-width:min(80%,32ch);background:#101a21f5;' +
      'border:1px solid #eee8;color:#fff;padding:8px 12px;border-radius:6px;font:600 16px/1.35 system-ui;overflow-wrap:anywhere';
    if (visual) {
      const marker = document.createElement('span');
      marker.setAttribute('aria-hidden', 'true');
      marker.style.cssText = 'display:block;flex:none;width:10px;height:10px;transform:rotate(45deg);' +
        'background:#ffc652;box-shadow:0 0 0 3px #ffc65244,0 0 16px #ffb62d;margin:3px';
      label.append(marker);
    } else if (!muted && context?.state === 'running') {
      try { player.play(cue.sound); } catch { /* Caption only. */ }
    }
    label.append(document.createTextNode(cue.label));
    hint = node;
    document.body.append(node);
    node.append(label);
    fit();
    window.addEventListener('resize', fit);
    timer = setTimeout(clear, 5200);
  }
  for (const type of ['pointerdown', 'keydown', 'pagehide']) {
    window.addEventListener(type, event => { if (!event.repeat && hint) clear(); }, true);
  }
  return { begin, show };
}
