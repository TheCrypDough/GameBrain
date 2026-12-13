import { waveBlob } from './voice-wave.js';

const launch = document.querySelector('[data-dictate]');
const target = launch.form.elements.namedItem(launch.dataset.dictate);
const dialog = launch.nextElementSibling;
// The draft must never participate in a parent form's validation or submission.
document.body.append(dialog);
const find = selector => dialog.querySelector(selector);
const record = find('[data-record]'), stop = find('[data-stop]'), cancel = find('[data-cancel]');
const transcribe = find('[data-transcribe]'), review = find('[data-review]');
const text = find('textarea'), add = find('[data-add]'), replace = find('[data-replace]');
const status = find('[role=status]'), canvas = find('canvas'), audio = find('audio');
const rate = 16000, limit = 90;
let active, upload, take;

function display(mode, message) {
  dialog.dataset.step = mode;
  status.textContent = message;
  record.hidden = !['ready', 'listen'].includes(mode);
  record.textContent = mode === 'listen' ? 'Record again' : 'Record';
  stop.hidden = mode !== 'live';
  transcribe.hidden = mode !== 'listen';
  review.hidden = add.hidden = mode !== 'check';
  replace.hidden = mode !== 'check' || !target.value;
  cancel.textContent = mode === 'ready' ? 'Close' : 'Discard';
  audio.hidden = !take;
}

function draw(peaks, seconds) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const clock = Math.floor(seconds);
  find('[data-elapsed]').textContent = Math.floor(clock / 60) + ':' + String(clock % 60).padStart(2, '0');
  for (let i = 0; i < 100; i++) {
    const start = Math.floor(peaks.length * i / 100);
    const peak = Math.max(0, ...peaks.slice(start, Math.ceil(peaks.length * (i + 1) / 100)));
    const height = Math.max(4, Math.sqrt(peak) * 96);
    ctx.fillStyle = peak > .98 ? '#ff9577' : peak ? '#f3bf67' : '#585e52';
    ctx.fillRect(8 * i, 50 - height / 2, 5, height);
  }
}

function clearTake() {
  audio.pause();
  if (audio.hasAttribute('src')) {
    URL.revokeObjectURL(audio.src);
    audio.removeAttribute('src');
    audio.load();
  }
  take = null;
  text.value = '';
}

function release(session) {
  clearTimeout(session.timer);
  session.stream?.getTracks().forEach(track => track.stop());
  session.node?.port.close();
  if (session.context && session.context.state !== 'closed') session.context.close().catch(() => {});
}

function discard() {
  if (active) release(active);
  active = null;
  upload?.abort();
  upload = null;
  clearTake();
  draw([], 0);
  dialog.close();
}

function fail(session, message) {
  if (session !== active) return;
  release(session);
  active = null;
  display('ready', message);
  record.focus();
}

// Use the browser's resampler so a 44.1/48 kHz microphone works with the
// same 16 kHz model as recorded dialogue. No file or server-side codec.
async function convert(session) {
  const length = Math.floor(session.samples * rate / session.rate);
  const pcm = new Int16Array(length);
  const offline = new OfflineAudioContext(1, length, rate);
  const buffer = offline.createBuffer(1, session.samples, session.rate);
  const channel = buffer.getChannelData(0);
  let at = 0;
  for (const block of session.blocks) for (const sample of block) channel[at++] = sample / 32768;
  const input = offline.createBufferSource();
  input.buffer = buffer;
  input.connect(offline.destination);
  input.start();
  const converted = (await offline.startRendering()).getChannelData(0);
  for (let i = 0; i < length; i++) pcm[i] = Math.round(Math.max(-1, Math.min(1, converted[i])) * 32767);
  return waveBlob(pcm, rate);
}

async function finish(session) {
  if (session !== active || session.finishing) return;
  session.finishing = true;
  release(session);
  if (session.samples < session.rate / 2) return fail(session, 'Try a longer take. Record at least half a second.');
  display('working', 'Preparing playback…');
  try {
    const wav = await convert(session);
    if (session !== active) return;
    take = wav;
    audio.src = URL.createObjectURL(wav);
    active = null;
    draw(session.peaks, session.samples / session.rate);
    display('listen', 'Listen to this take, then transcribe it on your Studio host.');
    transcribe.focus();
  } catch { fail(session, 'Could not prepare this take. Try another recording.'); }
}

function stopRecording() {
  const session = active;
  if (!session || session.finishing || session.stopping) return;
  if (!session.node) return fail(session, 'Microphone request cancelled.');
  session.stopping = true;
  clearTimeout(session.timer);
  session.node.port.postMessage('stop');
  session.stream.getTracks().forEach(track => track.stop());
  session.timer = setTimeout(() => finish(session), 300);
}

async function begin() {
  if (active || upload) return;
  clearTake();
  draw([], 0);
  const session = active = { blocks: [], peaks: [], samples: 0 };
  display('waiting', 'Waiting for microphone access on this device…');
  try {
    const context = session.context = new AudioContext();
    session.rate = context.sampleRate;
    const access = navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      if (session !== active) stream.getTracks().forEach(track => track.stop());
      else session.stream = stream;
    });
    await Promise.all([access, context.resume(), context.audioWorklet.addModule('/voice-input.js')]);
    if (session !== active) return;
    const track = session.stream.getAudioTracks()[0];
    if (!track || track.readyState === 'ended' || document.hidden) return fail(session, 'Microphone unavailable. Try again.');
    const node = session.node = new AudioWorkletNode(context, 'voice-input', {
      channelCount: 1, channelCountMode: 'explicit', processorOptions: { limit }
    });
    context.createMediaStreamSource(session.stream).connect(node).connect(context.destination);
    track.onended = node.onprocessorerror = () => { if (session === active) stopRecording(); };
    node.port.onmessage = ({ data: { block, done } }) => {
      if (session !== active || session.finishing) return;
      session.blocks.push(block);
      session.samples += block.length;
      let peak = 0;
      for (const n of block) peak = Math.max(peak, Math.abs(n) / 32768);
      session.peaks.push(peak);
      draw(session.peaks.slice(-100), session.samples / session.rate);
      if (done) finish(session);
    };
    display('live', 'Recording on this device. Stop to review your voice.');
    stop.focus();
    node.port.postMessage('start');
    session.timer = setTimeout(stopRecording, (limit + 1) * 1000);
  } catch {
    fail(session, 'Microphone unavailable. Check permission for this site or type your draft.');
  }
}

function combined() {
  const separator = target.value && !/\s$/u.test(target.value) ? ' ' : '';
  return target.value + separator + text.value.trim();
}
function check() {
  const extra = combined().length - target.maxLength;
  const empty = !text.value.trim();
  add.textContent = target.value ? 'Append to text' : 'Use text';
  add.disabled = empty || extra > 0;
  replace.disabled = empty || text.value.trim().length > target.maxLength;
  find('[data-space]').textContent = extra > 0
    ? 'Shorten by ' + extra + ' characters to fit alongside the existing text.'
    : (-extra) + ' characters left after inserting.';
}
function insert(value) {
  if (!value.trim() || value.length > target.maxLength || target.disabled) return;
  target.value = value;
  target.dispatchEvent(new Event('input', { bubbles: true }));
  discard();
  target.focus();
}

transcribe.onclick = async () => {
  if (!take || upload) return;
  audio.pause();
  const job = upload = new AbortController();
  display('sending', 'Transcribing with local Whisper…');
  try {
    const response = await fetch('/studio/voice-draft', {
      method: 'POST', headers: { Accept: 'application/json' }, body: take, signal: job.signal, redirect: 'error'
    });
    const result = await response.json();
    if (upload !== job) return;
    if (!response.ok) return display('listen', result.error || 'Could not transcribe. Retry this take.');
    text.value = result.text;
    display('check', 'Check names and details against your recording. Inserting text won’t post it.');
    check();
    text.focus();
    text.setSelectionRange(0, 0);
    text.scrollTop = 0;
  } catch {
    if (upload === job) display('listen', 'Could not reach Studio. Retry this take when connected.');
  } finally { if (upload === job) upload = null; }
};

launch.hidden = false;
launch.onclick = () => {
  draw([], 0);
  display('ready', 'Record up to 90 seconds. You can edit the words before using them.');
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode || !window.OfflineAudioContext) {
    record.hidden = true;
    status.textContent = 'Use localhost or private HTTPS in a browser with microphone recording. You can still type.';
  }
  dialog.showModal();
};
record.onclick = begin;
stop.onclick = stopRecording;
text.oninput = check;
add.onclick = () => insert(combined());
replace.onclick = () => insert(text.value.trim());
cancel.onclick = discard;
dialog.oncancel = event => { event.preventDefault(); discard(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) stopRecording(); });
window.addEventListener('pagehide', discard);
