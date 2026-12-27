import { stopSample } from './story-fields.js';
import { connectPlayerView } from './story-player-view.js';
const form = document.querySelector('.story-edit');
const reviewedFields = [...form.querySelectorAll('textarea,select,input:not([type=hidden],[name=label])')].map(field =>
  [field, field.tagName === 'SELECT' ? ([...field.options].find(option => option.defaultSelected) ?? field.options[0]).value : field.defaultValue]);
const panel = document.getElementById('rehearsal');
const frame = panel.querySelector('iframe');
const sections = [...form.querySelectorAll('[id^=decision-]')];
const savedFields = new Map(reviewedFields.map(([field, original]) => [field.name, original]));
let port, theme, start = 0, savedReplay = false;
function readDraft() {
  const field = name => (savedReplay ? savedFields.get(name) : form.elements[name].value).trim();
  const cue = name => field(name) === 'none' ? undefined : field(name);
  return { title: field('title'), objective: field('objective'), theme: field('theme'),
    ending: field('ending'), endingSound: cue('endingSound'),
    turns: sections.map((section, i) => ({ advanceButton: section.dataset.advanceButton, scene: field('scene' + i), advance: field('advance' + i),
      mistake: field('mistake' + i), setback: field('setback' + i), sound: cue('sound' + i) })) };
}
const narrow = matchMedia('(max-width: 820px)');
let deferred = false;
function rehearse() {
  deferred = !panel.hasAttribute('data-open') && narrow.matches;
  if (deferred) return;
  const back = panel.querySelector('[data-return]');
  back.href = start === sections.length ? '#ending' : '#decision-' + (start + 1);
  back.textContent = start === sections.length ? 'Edit ending' : 'Edit decision ' + (start + 1);
  const game = readDraft();
  if (theme !== game.theme) {
    // The offline renderer creates its palette once, when the player loads.
    theme = game.theme;
    port?.close();
    port = null;
    frame.src = '/story-rehearsal.html';
  } else port?.postMessage({ game, start });
}
window.addEventListener('message', event => {
  if (event.source !== frame.contentWindow || event.origin !== 'null' || event.data !== 'story-rehearsal' ||
      !event.ports[0] || port) return;
  port = event.ports[0];
  rehearse();
});
let invalid;
const warning = document.createElement('p');
warning.id = 'draft-problem';
warning.setAttribute('role', 'alert');
function clearProblem() {
  invalid?.removeAttribute('aria-invalid');
  invalid?.removeAttribute('aria-describedby');
  invalid = undefined;
  warning.remove();
}
form.addEventListener('input', clearProblem);
connectPlayerView(() => {
  clearProblem();
  if (!savedReplay) {
    for (const [field] of reviewedFields) {
      const value = field.value.trim();
      const other = field.name.startsWith('mistake') && form.elements.namedItem('advance' + field.name.slice('mistake'.length));
      if (!value || (other && value.toLowerCase() === other.value.trim().toLowerCase())) {
        invalid = field;
        warning.textContent = !value ? 'Finish this line before playing.' : 'Give the player two different moves.';
        field.closest('label').after(warning);
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', warning.id);
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: 'center' });
        return;
      }
      if (!field.reportValidity()) return;
    }
  }
  stopSample();
  port?.postMessage('mute');
  return { game: readDraft(), saved: savedReplay };
}, position => {
  start = position;
  rehearse();
  const field = form.elements.namedItem(position === sections.length ? 'ending' : 'scene' + position);
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'center' });
});
panel.hidden = false;
// Only catch up on edits made while the preview was hidden. Resizing the
// canvas alone must not reset the rehearsal running behind Player view.
narrow.addEventListener('change', () => { if (deferred) rehearse(); });
function playFrom(index, saved) {
  start = index;
  if (savedReplay && !saved) panel.dispatchEvent(new Event('leave-saved-replay'));
  savedReplay = saved;
  panel.querySelector('h2').textContent = saved ? 'Saved revision' : 'Try your draft';
  stopSample();
  panel.dataset.open = '';
  rehearse();
  if (narrow.matches) panel.scrollIntoView({ block: 'start' });
  frame.focus({ preventScroll: true });
}
panel.addEventListener('replay-kept', event => playFrom(event.detail, true));
form.querySelectorAll('[data-try]').forEach(button => {
  button.hidden = false;
  button.onclick = () => playFrom(Number(button.dataset.try), false);
});
for (const link of document.querySelectorAll('#clues a[href^="#decision-"]')) {
  link.onclick = () => { start = Number(link.hash.split('-')[1]) - 1; rehearse(); };
}
rehearse();
form.addEventListener('input', event => {
  const selected = sections.indexOf(event.target.closest('section'));
  if (selected !== -1) start = selected;
  else if (event.target.name.startsWith('ending')) start = sections.length;
  if (event.target.name !== 'label') {
    if (savedReplay) {
      panel.dispatchEvent(new Event('leave-saved-replay'));
      panel.querySelector('h2').textContent = 'Try your draft';
    }
    savedReplay = false;
    rehearse();
  }
  refreshReviews();
});
document.addEventListener('review-access', refreshReviews);
function refreshReviews() {
  const changed = reviewedFields.some(([field, original]) => field.value !== original);
  for (const review of document.querySelectorAll('#clues form, #writing form')) {
    review.querySelector('button').disabled = changed;
    review.querySelector('[role=status]').hidden = !changed;
  }
}
form.querySelectorAll('[data-rewrite]').forEach(button => {
  const field = form.elements.namedItem(button.dataset.rewrite);
  const suggestion = button.parentElement.querySelector('[data-wording]').textContent;
  let applied = false;
  const refresh = () => {
    if (field.value === field.defaultValue) applied = false;
    button.disabled = field.value !== (applied ? suggestion : field.defaultValue);
    button.textContent = applied ? 'Undo wording' : 'Try wording';
    button.nextElementSibling.hidden = !button.disabled;
  };
  button.hidden = false;
  refresh();
  field.addEventListener('input', refresh);
  button.onclick = () => {
    refresh();
    if (button.disabled) return;
    applied = !applied;
    field.value = applied ? suggestion : field.defaultValue;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
});
document.querySelectorAll('[data-swap]').forEach(button => {
  button.hidden = false;
  button.onclick = () => {
    const fields = button.form.elements, index = button.dataset.swap;
    const advance = fields['advance' + index], mistake = fields['mistake' + index];
    [advance.value, mistake.value] = [mistake.value, advance.value];
    advance.dispatchEvent(new Event('input', { bubbles: true }));
    button.nextElementSibling.hidden = false;
  };
});
