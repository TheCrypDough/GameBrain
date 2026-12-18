import { shotPath } from './shot-path.mjs';

// Copy the completed 3D framebuffer before WebGL discards it. Only the picture
// enters the recorder. The player's menus, other windows and audio stay local.
const sizes = { wide: [1280, 720], tall: [720, 1280], square: [960, 960] };
const mimeTypes = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/mp4;codecs=avc1.42E01F'];
const byteLimit = 32 * 1024 * 1024;

export function frameCrop(width, height, aspect) {
  const w = Math.min(width, height * aspect), h = Math.min(height, width / aspect);
  return [(width - w) / 2, (height - h) / 2, w, h];
}

// A wide crop from a narrow device throws away the top and bottom of the
// sensor. Widen the lens first so the planned shot keeps its vertical field.
export function directedFov(degrees, sourceAspect, frameAspect) {
  return 360 / Math.PI * Math.atan(Math.tan(degrees * Math.PI / 360) * Math.max(1, frameAspect / sourceAspect));
}

export function shotCamera(source, land, profile) {
  const byId = id => document.getElementById(id);
  const dialog = byId('camera-roll');
  if (!dialog || !source?.isConnected || !land?.reserveShot || !window.MediaRecorder?.isTypeSupported) return;
  const canvas = byId('composition'), preview = byId('shot-preview'), link = byId('download-shot');
  const mime = mimeTypes.find(type => MediaRecorder.isTypeSupported(type));
  if (!mime || !canvas.captureStream) return;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return;
  const type = mime.split(';')[0];
  const setup = byId('shot-options'), format = byId('shot-frame'), note = byId('shot-note');
  const start = byId('start-shot'), stop = byId('end-shot'), clock = stop.querySelector('span');
  const buttons = document.querySelectorAll('[data-film]');
  const standalone = window.parent === window;
  const path = shotPath(land, profile);
  let priming = false;
  let take, session, resume = false, connected = false;
  const inTrial = () => Boolean(document.body.dataset.trial);
  const paused = () => byId('play').getAttribute('aria-pressed') === 'false';
  const setVisible = () => { for (const button of buttons) button.hidden = false; };
  const announce = () => {
    if (connected && take) parent.postMessage({ type: 'gamebrain:camera-ready' }, '*');
  };

  function openSequence(value) {
    if (session || priming || document.querySelector('dialog[open]') ||
        (inTrial() && (document.body.dataset.trial !== 'menu' || !byId('trial-retry').hidden))) return false;
    let sequence;
    try { sequence = path.validateSequence(value); } catch { return false; }
    if (inTrial()) byId('trial-exit').click();
    if (!paused()) { resume = true; byId('play').click(); }
    show(false);
    path.openSequence(sequence);
    return true;
  }
  if (standalone) {
    setVisible();
    const encoded = document.querySelector('meta[name="gamebrain-sequence"]')?.content;
    if (encoded && encoded.length < 16384) {
      let sequence;
      try { sequence = JSON.parse(atob(encoded)); } catch { /* Leave the regular player available. */ }
      if (sequence) for (const button of document.querySelectorAll('[data-sequence-open]')) {
        button.hidden = false;
        button.onclick = () => openSequence(sequence);
      }
    }
  }
  else {
    // The private player opts in. Discover never asks for takes.
    window.addEventListener('message', event => {
      if (event.source !== parent) return;
      if (event.data?.type === 'gamebrain:camera-connect') {
        connected = true;
        parent.postMessage({ type: 'gamebrain:camera-supported', sequence: true }, '*');
        setVisible();
        announce();
      } else if (connected && event.data?.type === 'gamebrain:open-sequence') {
        const opened = openSequence(event.data.sequence);
        parent.postMessage({ type: 'gamebrain:sequence-opened', opened }, '*');
      } else if (connected && event.data?.type === 'gamebrain:camera-plan-request' &&
          typeof event.data.token === 'string' && event.data.token.length <= 64) {
        parent.postMessage({ type: 'gamebrain:camera-plan', plan: path.recipe, token: event.data.token }, '*');
      } else if (connected && take && event.data?.type === 'gamebrain:camera-request' &&
          typeof event.data.token === 'string' && event.data.token.length <= 64) {
        parent.postMessage({ type: 'gamebrain:camera-take', token: event.data.token, blob: take }, '*');
      }
    });
    parent.postMessage({ type: 'gamebrain:camera-online' }, '*');
  }

  function resize() {
    [canvas.width, canvas.height] = sizes[format.value];
  }
  format.value = source.clientWidth < source.clientHeight ? 'tall' : 'wide';
  format.addEventListener('change', resize);
  function show(review, error) {
    priming = false;
    byId('move-label').hidden = review || inTrial() || document.body.hasAttribute('data-pilot');
    setup.hidden = canvas.hidden = start.hidden = review;
    byId('new-shot').hidden = preview.hidden = !review;
    byId('review-shot').hidden = review || !take;
    link.hidden = !standalone || !review;
    byId('shot-title').textContent = review ? 'Review take' : 'Film a shot';
    if (!review) {
      preview.pause();
      resize();
    }
    note.textContent = error || (review
      ? standalone ? 'Download this silent take before recording another.' :
        'Choose Preview camera take above the player, then Save to Library. A new recording replaces this take.'
      : inTrial() ? 'Recording starts the flight. Steer to begin. Only the game picture is recorded.'
        : byId('sea-detail')?.hidden === false
          ? 'Full sea detail for filming. Steer as you record. Controls and sound stay out of the shot.'
          : 'Recording plays the weather from here. Change your view as you go. Controls and sound stay out of the shot.');
    if (!dialog.open) dialog.showModal();
    path.setup();
    if (error) note.textContent = error;
  }
  byId('shot-move').addEventListener('change', () => show(false));
  for (const button of buttons) button.addEventListener('click', () => {
    resume = !inTrial() && !paused();
    if (resume) byId('play').click();
    show(false);
  });
  byId('review-shot').addEventListener('click', () => show(true));
  byId('new-shot').addEventListener('click', () => show(false));
  byId('close-shot').addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => {
    preview.pause();
    if (!session) { priming = false; path.release(); }
    if (resume && !inTrial() && paused()) byId('play').click();
    resume = false;
  });

  function finish() {
    if (session?.recorder.state === 'recording') session.recorder.stop();
  }
  function release(active) {
    path.release();
    clearTimeout(active.timer);
    active.stream.getTracks().forEach(track => track.stop());
    document.body.removeAttribute('data-filming');
    stop.hidden = true;
    session = undefined;
  }
  start.addEventListener('click', () => {
    if (session || priming) return;
    if (path.enabled) {
      // Prime from the first pose even when the last preview ended elsewhere.
      path.prime();
      priming = true;
    } else begin();
  });
  function begin() {
    const duration = path.enabled ? path.duration : Number(byId('shot-limit').value);
    const chunks = [];
    let bytes = 0, failed = false, stream;
    try {
      stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 });
      const active = { stream, recorder, trial: inTrial(), until: performance.now() + duration * 1000 };
      recorder.addEventListener('dataavailable', ({ data }) => {
        bytes += data.size;
        if (bytes > byteLimit) { failed = true; finish(); }
        else if (data.size) chunks.push(data);
      });
      recorder.addEventListener('error', () => { failed = true; finish(); });
      recorder.addEventListener('stop', () => {
        if (session !== active) return;
        release(active);
        if (!inTrial() && !paused()) byId('play').click();
        if (document.body.dataset.trial === 'playing') byId('trial-pause').click();
        if (failed || !chunks.length) {
          show(false, 'The camera could not finish this take. Try a shorter recording.');
          return;
        }
        take = new Blob(chunks, { type });
        if (link.href) URL.revokeObjectURL(link.href);
        preview.src = link.href = URL.createObjectURL(take);
        link.download = 'GameBrain-shot.' + type.slice(6);
        show(true);
        announce();
      }, { once: true });
      recorder.start(500);
      session = active;
      active.timer = setTimeout(finish, duration * 1000);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      note.textContent = 'Recording is unavailable in this browser. Try Studio’s gameplay recorder.';
      return;
    }
    resume = false;
    dialog.close();
    if (path.enabled) path.record(performance.now());
    else if (inTrial()) byId('trial-go').click();
    else if (paused()) byId('play').click();
    document.body.setAttribute('data-filming', '');
    clock.textContent = duration + ' s';
    stop.hidden = false;
    source.focus({ preventScroll: true });
  }
  window.addEventListener('keydown', event => {
    if (session && path.enabled) {
      if (event.key === 'Escape') finish();
      event.stopImmediatePropagation();
    }
  }, true);
  stop.addEventListener('click', finish);
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); });
  window.addEventListener('pagehide', event => {
    finish();
    if (event.persisted) return;
    if (session) release(session);
    if (link.href) URL.revokeObjectURL(link.href);
  });

  return { get active() { return dialog.open || Boolean(session); }, pose() {
    const pose = path.frame(performance.now());
    if (pose) return { ...pose, aspect: canvas.width / canvas.height };
  }, frame() {
    if (!session && (!dialog.open || canvas.hidden)) return;
    if (session) {
      if (session.trial && document.body.dataset.trial !== 'playing') finish();
      const count = Math.max(0, Math.ceil((session.until - performance.now()) / 1000)) + ' s';
      if (clock.textContent !== count) clock.textContent = count;
    }
    if (!source.width || !source.height) return;
    context.drawImage(source, ...frameCrop(source.width, source.height, canvas.width / canvas.height),
      0, 0, canvas.width, canvas.height);
    if (priming) {
      priming = false;
      if (path.enabled && dialog.open) begin();
    }
  } };
}
