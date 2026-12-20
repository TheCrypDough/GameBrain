const panel = document.querySelector('[data-gameplay-footage]');
const upload = panel.querySelector('input[type="file"]');
const preview = panel.querySelector('video');
const save = panel.querySelector('[data-save]');
const start = panel.querySelector('[data-record]');
const stop = panel.querySelector('[data-stop]');
const status = panel.querySelector('[role="status"]');
const game = document.querySelector('.web-player');
const camera = panel.querySelector('[data-camera-take]');
const windowCapture = panel.dataset.captureMode === 'window';
const surface = windowCapture ? 'window' : 'browser';
const limit = Number(panel.dataset.byteLimit);
const recordingSeconds = Number(panel.dataset.recordingSeconds);
const types = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9'];
const recorderType = (windowCapture || (game && window.CropTarget?.fromElement))
  && navigator.mediaDevices?.getDisplayMedia && window.MediaRecorder
  && types.find(type => MediaRecorder.isTypeSupported(type));
let clip;
let clipType;
let previewUrl;
let stream;
let recording;

// An embedded game can offer footage, never select or save it by itself.
// Keep any pending upload or screen recording intact until the owner chooses a take.
if (camera && game) {
  const form = document.querySelector('[data-camera-export]');
  const readPlan = form?.querySelector('[data-read-plan]');
  if (readPlan) {
    const field = form.elements.plan, notice = form.querySelector('[role=status]');
    let token, timer;
    function clearPlan() {
      token = null;
      clearTimeout(timer);
      readPlan.disabled = false;
    }
    readPlan.onclick = () => {
      token = crypto.getRandomValues(new Uint32Array(4)).join('-');
      readPlan.disabled = true;
      notice.textContent = 'Reading the camera plan…';
      timer = setTimeout(() => {
        clearPlan();
        notice.textContent = 'No response. Paste a plan or build a new environment revision.';
      }, 4000);
      game.contentWindow.postMessage({ type: 'gamebrain:camera-plan-request', token }, '*');
    };
    field.addEventListener('input', clearPlan);
    game.addEventListener('load', clearPlan);
    window.addEventListener('message', event => {
      if (event.source !== game.contentWindow || event.origin !== 'null' || !token ||
          event.data?.type !== 'gamebrain:camera-plan' || event.data.token !== token) return;
      clearPlan();
      const plan = event.data.plan;
      if (typeof plan !== 'string' || !plan || plan.length > field.maxLength) {
        notice.textContent = 'Choose a camera move in Film shot first.';
        return;
      }
      field.value = plan;
      notice.textContent = 'Plan received. Review the coordinates before downloading.';
      let sequence = false;
      try { sequence = Array.isArray(JSON.parse(plan)?.shots); } catch { /* Server validates the final form. */ }
      form.querySelector('.action').textContent = sequence ? 'Download edited sequence' : 'Download camera animation';
    });
  }
  let request, timeout, ready = false;
  function clear() {
    clearTimeout(timeout);
    request = undefined;
    camera.disabled = !ready;
  }
  function connect() {
    game.contentWindow.postMessage({ type: 'gamebrain:camera-connect' }, '*');
  }
  game.addEventListener('load', () => {
    clear();
    camera.hidden = true;
    ready = false;
    connect();
  });
  connect();
  camera.addEventListener('click', () => {
    if (!ready || request || upload.disabled) return;
    request = crypto.getRandomValues(new Uint32Array(4)).join('-');
    camera.disabled = true;
    timeout = setTimeout(() => {
      clear();
      status.textContent = 'No camera take received. Try recording another shot.';
    }, 4000);
    game.contentWindow.postMessage({ type: 'gamebrain:camera-request', token: request }, '*');
  });
  window.addEventListener('message', event => {
    if (event.source !== game.contentWindow || event.origin !== 'null') return;
    const data = event.data;
    if (data?.type === 'gamebrain:camera-online') return connect();
    if (data?.type === 'gamebrain:camera-supported') {
      camera.hidden = false;
      camera.disabled = !ready || Boolean(request);
      return;
    }
    if (data?.type === 'gamebrain:camera-ready') {
      ready = true;
      camera.hidden = false;
      if (!request) camera.disabled = false;
      return;
    }
    if (!request || data?.type !== 'gamebrain:camera-take' || data.token !== request) return;
    clear();
    if (upload.disabled) return;
    const file = data.blob;
    if (!(file instanceof Blob) || !file.size || file.size > limit || !['video/mp4', 'video/webm'].includes(file.type)) {
      status.textContent = 'The game returned an invalid camera take.';
      return;
    }
    upload.value = '';
    selectClip(file, file.type);
    preview.scrollIntoView({ block: 'center' });
  });
  upload.addEventListener('change', clear);
  start?.addEventListener('click', clear);
  save.addEventListener('click', clear);
}

function selectClip(file, type) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  clip = undefined;
  preview.hidden = true;
  preview.removeAttribute('src');
  save.disabled = true;
  if (!file) return;
  if (!['video/mp4', 'video/webm'].includes(type) || !file.size || file.size > limit) {
    status.textContent = 'Choose an MP4 or WebM file within the size limit.';
    return;
  }
  clip = file;
  clipType = type;
  preview.src = previewUrl = URL.createObjectURL(file);
  preview.hidden = false;
  save.disabled = false;
  status.textContent = 'Preview the clip, then save it to Library.';
}

function releaseStream() {
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
}

upload.addEventListener('change', () => {
  const file = upload.files[0];
  const extension = file?.name.split('.').at(-1)?.toLowerCase();
  selectClip(file, extension === 'webm' ? 'video/webm' : extension === 'mp4' ? 'video/mp4' : '');
});

if (recorderType && start && stop) {
  // In the large world player the export controls and engine projects can
  // span several screens. Keep capture within reach of the game.
  const stage = !windowCapture && game.closest('.world-stage');
  let notice;
  if (stage) {
    const controls = document.createElement('div'), link = document.createElement('a');
    controls.className = 'player-capture';
    notice = document.createElement('span');
    notice.setAttribute('role', 'status');
    notice.textContent = 'Player only · Silent · Up to ' + recordingSeconds + ' s';
    panel.id = 'gameplay-review';
    link.href = '#gameplay-review';
    link.textContent = 'Upload or review';
    controls.append(start, stop, notice, link);
    stage.insertBefore(controls, game);
  }
  start.hidden = false;
  start.addEventListener('click', async () => {
    start.disabled = true;
    upload.disabled = true;
    save.disabled = true;
    if (notice) notice.textContent = 'Choose this tab in the picker.';
    status.textContent = windowCapture ? 'Choose the game window in the browser picker.' : 'Choose this GameBrain tab in the browser picker.';
    try {
      if (!windowCapture) (stage || game).scrollIntoView({ block: 'center' });
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: surface, frameRate: { max: 30 } }, audio: false,
        preferCurrentTab: !windowCapture, selfBrowserSurface: windowCapture ? 'exclude' : 'include',
        surfaceSwitching: 'exclude', monitorTypeSurfaces: 'exclude'
      });
      const [track] = stream.getVideoTracks();
      if (track?.getSettings().displaySurface !== surface) throw new Error();
      if (!windowCapture) await track.cropTo(await CropTarget.fromElement(game));
      if (track.readyState !== 'live') throw new Error();
      const recorder = new MediaRecorder(stream, { mimeType: recorderType, videoBitsPerSecond: 4_000_000 });
      let bytes = 0;
      let failed = false;
      const chunks = [];
      let timer;
      const finish = () => {
        if (recorder.state !== 'inactive') recorder.stop();
      };
      recorder.addEventListener('dataavailable', ({ data }) => {
        bytes += data.size;
        if (bytes > limit || (track.readyState === 'live' && track.getSettings().displaySurface !== surface)) {
          failed = true;
          finish();
        } else if (data.size) chunks.push(data);
      });
      recorder.addEventListener('error', () => { failed = true; finish(); });
      recorder.addEventListener('stop', () => {
        clearTimeout(timer);
        track.removeEventListener('ended', finish);
        releaseStream();
        recording = undefined;
        start.disabled = false;
        start.hidden = false;
        if (notice) notice.textContent = !failed && chunks.length ? 'Preview ready' : 'Recording stopped';
        stop.hidden = true;
        upload.disabled = false;
        if (failed || !chunks.length) {
          save.disabled = !clip;
          status.textContent = 'No clip was saved. Try a shorter recording or upload footage.';
          return;
        }
        upload.value = '';
        selectClip(new Blob(chunks, { type: 'video/webm' }), 'video/webm');
        if (stage && document.visibilityState === 'visible') {
          panel.scrollIntoView({ block: 'start' });
          if (!preview.hidden) preview.focus({ preventScroll: true });
        }
      }, { once: true });
      track.addEventListener('ended', finish, { once: true });
      recorder.start(500);
      timer = setTimeout(finish, recordingSeconds * 1000);
      recording = finish;
      if (notice) {
        start.hidden = true;
        notice.textContent = 'Recording · Player only · Silent';
      }
      stop.hidden = false;
      status.textContent = windowCapture ? 'Recording the game window. Return here to stop and preview.'
        : 'Recording the player. Stop when you have the clip you want.';
    } catch {
      releaseStream();
      start.disabled = false;
      upload.disabled = false;
      save.disabled = !clip;
      if (notice) notice.textContent = 'Select this tab to record, or upload a clip.';
      status.textContent = windowCapture ? 'Choose a game window in a browser that supports window capture. You can also upload footage.'
        : 'Recording needs this tab and a browser that can crop it. You can also upload footage.';
    }
  });
  stop.addEventListener('click', () => recording?.());
}

save.addEventListener('click', async () => {
  if (!clip) return;
  save.disabled = true;
  upload.disabled = true;
  if (start) start.disabled = true;
  status.textContent = 'Checking and saving the video…';
  try {
    const response = await fetch(panel.dataset.gameplayFootage, { method: 'POST',
      headers: { 'Content-Type': clipType, Accept: 'application/json' }, body: clip });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.url) {
      status.textContent = result?.error ?? 'The video could not be saved. Check your Studio session and try again.';
      return;
    }
    location.assign(result.url);
  } catch {
    status.textContent = 'The video could not be saved. Check your connection and try again.';
  } finally {
    save.disabled = !clip;
    upload.disabled = false;
    if (start) start.disabled = false;
  }
});

window.addEventListener('pagehide', () => {
  releaseStream();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
});
