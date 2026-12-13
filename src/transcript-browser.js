'use strict';

const form = document.querySelector('form.transcript');
const video = form.querySelector('video');
const statusLine = form.querySelector('[role="status"]');
const list = form.querySelector('ol');
const track = video.addTextTrack('captions', form.elements.label.value, form.elements.language.value);
track.mode = 'showing';
let stopAt = null;
let playing;

function values(row) {
  const [start, end] = row.querySelectorAll('input');
  return { start: start.valueAsNumber, end: end.valueAsNumber, text: row.querySelector('textarea').value.trim().replace(/\s+/gu, ' ') };
}

function update() {
  for (const cue of Array.from(track.cues)) track.removeCue(cue);
  statusLine.textContent = '';
  let previous = 0;
  let count = 0;
  for (const [i, row] of Array.from(list.children).entries()) {
    const { start, end, text } = values(row);
    const valid = !text || (start >= previous && end > start && end <= Number(row.querySelector('input').max) && !text.includes('-->'));
    row.toggleAttribute('data-invalid', !valid);
    if (!valid && !statusLine.textContent) statusLine.textContent = `Check line ${i + 1}. Keep each line within the recording and clear of the next one.`;
    if (text && valid) {
      const cue = new VTTCue(start, end, text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'));
      cue.id = String(i);
      track.addCue(cue);
      previous = end;
      count++;
    }
  }
  if (!count && !statusLine.textContent) statusLine.textContent = 'Keep at least one caption.';
  return !statusLine.textContent;
}

function renumber() {
  for (const [i, row] of Array.from(list.children).entries()) {
    for (const button of row.querySelectorAll('button')) button.hidden = false;
    row.querySelector('[data-replay]').textContent = 'Play ' + (i + 1);
    row.querySelector('[data-insert]').textContent = 'Add line after ' + (i + 1);
    row.querySelector('textarea').setAttribute('aria-label', 'Caption ' + (i + 1));
    row.querySelectorAll('input, textarea').forEach((field, j) => {
      field.name = ['start-', 'end-', 'line-'][j] + (i + 1);
    });
  }
}

list.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const row = button.closest('li');
  const { start, end } = values(row);
  if (!(start >= 0 && end > start && end <= Number(row.querySelector('input').max))) {
    statusLine.textContent = 'Set a valid start and end before playing or adding a line.';
    return;
  }
  if (button.hasAttribute('data-insert')) {
    const next = row.nextElementSibling ? values(row.nextElementSibling).start : Number(row.querySelector('input').max);
    const added = row.cloneNode(true);
    const [from, to] = added.querySelectorAll('input');
    const split = next - end < 0.2;
    from.value = (split ? (start + end) / 2 : end).toFixed(3);
    to.value = (split ? end : Math.min(next, end + 2)).toFixed(3);
    if (split) row.querySelectorAll('input')[1].value = from.value;
    added.querySelector('textarea').value = '';
    added.removeAttribute('aria-current');
    row.after(added);
    renumber();
    update();
    added.querySelector('textarea').focus();
  } else {
    video.currentTime = start;
    stopAt = end;
    video.play().catch(() => { statusLine.textContent = 'Press play on the video to hear this line.'; });
  }
});

video.addEventListener('timeupdate', () => {
  if (stopAt !== null && video.currentTime >= stopAt) {
    video.pause();
    stopAt = null;
  }
});
video.addEventListener('pause', () => { stopAt = null; });
track.addEventListener('cuechange', () => {
  playing?.removeAttribute('aria-current');
  playing = list.children[track.activeCues[0]?.id];
  playing?.setAttribute('aria-current', 'true');
});
list.addEventListener('input', update);
form.addEventListener('submit', event => {
  if (!update()) {
    event.preventDefault();
    list.querySelector('[data-invalid] input')?.focus();
  }
});
renumber();
update();
