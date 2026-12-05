const panel = document.querySelector('[data-gameplay-footage]');
const upload = panel.querySelector('input[type="file"]');
const preview = panel.querySelector('video');
const save = panel.querySelector('[data-save]');
const start = panel.querySelector('[data-record]');
const stop = panel.querySelector('[data-stop]');
const status = panel.querySelector('[role="status"]');
const game = document.querySelector('.web-player');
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
  start.hidden = false;
  start.addEventListener('click', async () => {
    start.disabled = true;
    upload.disabled = true;
    save.disabled = true;
    status.textContent = windowCapture ? 'Choose the game window in the browser picker.' : 'Choose this GameBrain tab in the browser picker.';
    try {
      if (!windowCapture) game.scrollIntoView({ block: 'center' });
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
        stop.hidden = true;
        upload.disabled = false;
        if (failed || !chunks.length) {
          save.disabled = !clip;
          status.textContent = 'No clip was saved. Try a shorter recording or upload footage.';
          return;
        }
        upload.value = '';
        selectClip(new Blob(chunks, { type: 'video/webm' }), 'video/webm');
      }, { once: true });
      track.addEventListener('ended', finish, { once: true });
      recorder.start(500);
      timer = setTimeout(finish, recordingSeconds * 1000);
      recording = finish;
      stop.hidden = false;
      status.textContent = windowCapture ? 'Recording the game window. Return here to stop and preview.'
        : 'Recording the player. Stop when you have the clip you want.';
    } catch {
      releaseStream();
      start.disabled = false;
      upload.disabled = false;
      save.disabled = !clip;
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
