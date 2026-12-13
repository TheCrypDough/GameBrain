const booth = document.querySelector('.booth');
const get = selector => booth.querySelector(selector);
const record = get('#record'), stop = get('#stop'), count = get('#count');
const report = get('#report'), review = get('#review'), stage = get('#stage');
const canvas = get('canvas'), pen = canvas.getContext('2d');
const audio = get('audio'), picture = get('video');
const start = get('#in'), end = get('#out'), title = get('#title');
const receipt = get('#receipt'), download = get('#download');
const prompts = [...booth.querySelectorAll('#prompts li')];
const takes = [];
let current, capture, url, saving = false, serial = 0;
let sourceHash = booth.dataset.source;

function clock(seconds) {
  const tenths = Math.floor(seconds * 10);
  get('#clock').textContent = Math.floor(tenths / 600) + ':' + (Math.floor(tenths / 10) % 60).toString().padStart(2, '0') + '.' + tenths % 10;
  const at = seconds * 1000;
  for (const prompt of prompts) {
    const active = at >= Number(prompt.dataset.at) && at < Number(prompt.dataset.until);
    if (active && !prompt.hasAttribute('aria-current')) {
      prompt.setAttribute('aria-current', 'true');
      const list = prompt.parentElement;
      list.scrollTop = prompt.offsetTop - list.offsetTop - list.clientHeight / 3;
    }
    if (!active) prompt.removeAttribute('aria-current');
  }
}

function waveform(peaks, from = 0, to = 1) {
  const { width, height } = canvas;
  pen.clearRect(0, 0, width, height);
  pen.fillStyle = '#46483c';
  pen.fillRect(0, height / 2, width, 2);
  const bars = 180;
  for (let i = 0; i < bars; i++) {
    let peak = 0;
    for (let j = Math.floor(i * peaks.length / bars); j < (i + 1) * peaks.length / bars; j++) peak = Math.max(peak, peaks[j]);
    pen.fillStyle = i / bars < from || i / bars >= to ? '#505449' : peak >= 32730 ? '#ff8d78' : '#f3bf67';
    const h = Math.max(2, Math.sqrt(peak / 32767) * (height - 6));
    pen.fillRect(i * width / bars, (height - h) / 2, width / bars - 2, h);
  }
}

function waveBlob(samples, rate) {
  const view = new DataView(new ArrayBuffer(44));
  const bytes = samples.byteLength;
  for (const [at, label] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
    for (let i = 0; i < label.length; i++) view.setUint8(at + i, label.charCodeAt(i));
  }
  for (const [at, value] of [[4, bytes + 36], [16, 16], [24, rate], [28, rate * 2], [40, bytes]]) view.setUint32(at, value, true);
  for (const [at, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(at, value, true);
  return new Blob([view, samples], { type: 'audio/wav' });
}

function clearPreview() {
  audio.pause();
  picture?.pause();
  audio.removeAttribute('src');
  audio.load();
  download.removeAttribute('href');
  if (url) URL.revokeObjectURL(url);
  url = undefined;
}

function trim() {
  clearPreview();
  receipt.textContent = '';
  get('#links').hidden = true;
  const { rate, samples } = current;
  const first = Math.round(start.valueAsNumber * rate);
  const last = Math.min(samples.length, Math.round(end.valueAsNumber * rate));
  const valid = start.validity.valid && end.validity.valid && last - first >= 0.1 * rate;
  if (current.from !== start.value || current.to !== end.value) current.saved = false;
  current.blob = null;
  get('#save').disabled = download.hidden = !valid;
  if (get('#attach')) get('#attach').disabled = !valid;
  const range = get('#range');
  if (!valid) {
    range.textContent = 'Choose at least 0.1 seconds within this take.';
    return;
  }
  current.from = start.value;
  current.to = end.value;
  current.blob = waveBlob(samples.subarray(first, last), rate);
  audio.src = download.href = url = URL.createObjectURL(current.blob);
  waveform(current.peaks, first / samples.length, last / samples.length);
  const seconds = (last - first) / rate;
  clock(seconds);
  const pictureLength = Number(booth.dataset.length);
  range.textContent = seconds.toFixed(3) + ' s selected' + (pictureLength && seconds > pictureLength
    ? ' · This extends past the current picture. A regular render cuts off at the end of the picture.' : '');
}

function showTake(take) {
  if (current) current.blob = null;
  current = take;
  review.hidden = !take;
  record.disabled = takes.length >= 3;
  record.textContent = takes.length ? 'Record another' : 'Record';
  if (!take) {
    clearPreview();
    waveform([]);
    clock(0);
    return;
  }
  get('#takes').replaceChildren(...takes.map(item => {
    const button = document.createElement('button');
    button.className = 'quiet';
    button.textContent = 'Take ' + item.number;
    button.setAttribute('aria-pressed', String(item === take));
    button.onclick = () => showTake(item);
    return button;
  }));
  title.value = take.title;
  end.max = start.max = String(Math.ceil(1000 * take.samples.length / take.rate) / 1000);
  start.value = take.from ?? '0';
  end.value = take.to ?? end.max;
  trim();
}

function finish(session, reason) {
  if (capture !== session) return;
  capture = null;
  clearTimeout(session.timer);
  session.stream?.getTracks().forEach(track => track.stop());
  session.node?.port.close();
  session.context?.close().catch(() => {});
  picture?.pause();
  stage.textContent = 'Microphone off';
  stage.removeAttribute('data-live');
  booth.removeAttribute('data-live');
  stop.hidden = true;
  count.disabled = record.hidden = false;
  if (get('#picture')) get('#picture').disabled = false;
  if (session.size >= session.rate / 10) {
    const samples = new Int16Array(session.size);
    let at = 0;
    for (const block of session.blocks) {
      samples.set(block, at);
      at += block.length;
    }
    const number = ++serial;
    takes.push({ number, samples, peaks: session.peaks, rate: session.rate, title: title.dataset.default + ' · Take ' + number });
    showTake(takes.at(-1));
    const peak = Math.max(...session.peaks);
    const level = peak < 100 ? 'Very quiet. Check the microphone before saving.' :
      peak >= 32730 ? 'Some peaks hit the limit. Try another take farther from the microphone.' : 'Play back your take. Trim the ends to adjust what you save.';
    report.textContent = [reason, level, takes.length === 3 ? 'Discard a take to record another.' : ''].filter(Boolean).join(' ');
  } else {
    showTake(current);
    report.textContent = reason || 'No take kept. Record at least 0.1 seconds.';
  }
}

function stopRecording(reason) {
  const session = capture;
  if (!session || session.stopping) return;
  session.stopping = true;
  session.reason = reason;
  session.stream?.getTracks().forEach(track => track.stop());
  if (!session.started) return finish(session, reason || 'Recording cancelled.');
  session.node.port.postMessage('stop');
  clearTimeout(session.timer);
  session.timer = setTimeout(() => finish(session, 'Input interrupted. Check the end of this take.'), 500);
}

async function begin() {
  if (capture || saving || takes.length >= 3) return;
  const session = capture = { size: 0, blocks: [], peaks: [] };
  audio.pause();
  review.hidden = record.hidden = count.disabled = true;
  if (picture) get('#picture').disabled = true;
  stop.hidden = false;
  stop.textContent = 'Cancel';
  stage.textContent = 'Waiting for microphone';
  report.textContent = 'Allow microphone access on this device to begin.';
  waveform([]);
  clock(0);
  try {
    const context = session.context = new AudioContext();
    session.rate = context.sampleRate;
    if (session.rate < 8000 || session.rate > 96000 || !context.audioWorklet) throw new Error('Unsupported audio device');
    const microphone = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false }).then(stream => {
      if (capture !== session) stream.getTracks().forEach(track => track.stop());
      else session.stream = stream;
    });
    await Promise.all([microphone, context.resume(), context.audioWorklet.addModule('/voice-input.js')]);
    if (capture !== session) return;
    const node = session.node = new AudioWorkletNode(context, 'voice-input', {
      channelCount: 1, channelCountMode: 'explicit', processorOptions: { limit: Number(booth.dataset.limit) }
    });
    context.createMediaStreamSource(session.stream).connect(node).connect(context.destination);
    const interrupted = () => { if (capture === session) stopRecording('Microphone interrupted.'); };
    const track = session.stream.getAudioTracks()[0];
    if (!track || track.readyState === 'ended') return interrupted();
    track.onended = interrupted;
    node.onprocessorerror = interrupted;
    node.port.onmessage = ({ data: { block, done } }) => {
      if (capture !== session) return;
      if (block.length) {
        session.blocks.push(block);
        session.size += block.length;
        let peak = 0;
        for (const sample of block) peak = Math.max(peak, Math.abs(sample));
        session.peaks.push(peak);
        waveform(session.peaks.slice(-180));
        clock(session.size / session.rate);
      }
      if (done) finish(session, session.stopping ? session.reason : 'Three-minute limit reached.');
    };
    booth.setAttribute('data-live', '');
    stage.setAttribute('data-live', '');
    booth.scrollIntoView({ block: 'start' });
    function countdown(left) {
      if (capture !== session) return;
      if (left) {
        stage.textContent = 'Ready in ' + left;
        report.textContent = 'Microphone active. The countdown is excluded from the take.';
        session.timer = setTimeout(() => countdown(left - 1), 1000);
        return;
      }
      session.started = true;
      node.port.postMessage('start');
      stage.textContent = 'Recording';
      stop.textContent = 'Stop';
      report.textContent = 'Recording on this device. Press Stop to review.';
      if (picture && get('#picture').checked) {
        picture.muted = true;
        picture.currentTime = 0;
        picture.play().catch(() => {
          if (capture === session) report.textContent = 'Recording continues without the preview.';
        });
      }
      session.timer = setTimeout(() => stopRecording('Recording stopped at the time limit.'), (Number(booth.dataset.limit) + 1) * 1000);
    }
    countdown(count.checked ? 3 : 0);
  } catch (error) {
    finish(session, error.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow access in browser settings to try again.' :
      'Could not start recording. Check your microphone and use a current browser on HTTPS or localhost.');
  }
}

async function save(attach) {
  if (saving || capture || !current?.blob || !title.reportValidity()) return;
  const form = new FormData();
  form.append('title', title.value);
  form.append('audio', current.blob, 'voice-take.wav');
  if (attach) form.append('sourceHash', sourceHash);
  saving = true;
  const controls = [...review.querySelectorAll('input,button'), record].filter(control => !control.disabled);
  controls.forEach(control => { control.disabled = true; });
  receipt.textContent = 'Saving to the project Library…';
  get('#links').hidden = true;
  try {
    const response = await fetch(attach ? location.pathname : booth.dataset.library, {
      method: 'POST', headers: { Accept: 'application/json' }, body: form, redirect: 'error'
    });
    const result = await response.json();
    if (!response.ok) {
      receipt.textContent = result.error || 'Could not save this take. Try again or download the WAV.';
      return;
    }
    current.saved = true;
    if (attach) {
      sourceHash = result.sourceHash;
      get('#replace').textContent = 'Current narration · ' + title.value + '. Saving another narration keeps this take in Library.';
    }
    receipt.textContent = attach ? 'Saved to Library and selected as narration.' : 'Saved and pinned to this project.';
    get('#asset').href = '/studio/library/assets/' + result.assetId + '#version-' + result.versionId;
    get('#links').hidden = false;
  } catch {
    receipt.textContent = 'Could not confirm the save. Retry with the same title or download the WAV before leaving.';
  } finally {
    saving = false;
    controls.forEach(control => { control.disabled = false; });
  }
}

// Review the selection from the beginning of the picture, just as Studio
// will mix it. The audio element is the clock, including after a seek.
function audition() {
  if (capture || !current || !url) return;
  const at = audio.currentTime;
  clock(at);
  if (!picture) return;
  if (!get('#picture').checked || at >= picture.duration) {
    picture.pause();
    return;
  }
  if (Math.abs(picture.currentTime - at) > 0.12 || audio.seeking) picture.currentTime = at;
  if (!audio.paused && picture.paused) {
    picture.muted = true;
    picture.play().catch(() => {});
  }
}
audio.onplay = audio.onseeking = audio.ontimeupdate = audition;
audio.onpause = () => { if (!capture) picture?.pause(); };
if (picture) get('#picture').onchange = audition;
start.oninput = end.oninput = trim;
title.oninput = () => {
  current.title = title.value;
  current.saved = false;
  receipt.textContent = '';
  get('#links').hidden = true;
};
get('#reset').onclick = () => {
  start.value = 0;
  end.value = end.max;
  trim();
};
get('#discard').onclick = () => {
  if (!window.confirm('Discard this take from this page? Any saved Library version stays in the project.')) return;
  takes.splice(takes.indexOf(current), 1);
  showTake(takes.at(-1));
  report.textContent = 'Take discarded from this page.';
};
get('#save').onclick = () => save(false);
if (get('#attach')) get('#attach').onclick = () => save(true);
record.onclick = begin;
stop.onclick = () => stopRecording();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopRecording('Recording stopped when this page was hidden.');
});
window.addEventListener('beforeunload', event => {
  if (capture || saving || takes.some(take => !take.saved)) {
    event.preventDefault();
    event.returnValue = true;
  }
});
window.addEventListener('pagehide', () => {
  if (capture) finish(capture, 'Recording stopped.');
  clearPreview();
  takes.length = 0;
  current = undefined;
});
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
waveform([]);
if (window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode) {
  record.disabled = false;
  report.textContent = 'Press Record to use your microphone. Each take can run for three minutes.';
} else {
  report.textContent = 'Microphone recording needs a current browser over HTTPS or localhost.';
}
