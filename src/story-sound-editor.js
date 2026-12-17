import { createStoryAudio } from './story-audio.js';
let context, player;
const form = document.querySelector('.story-edit');
const reviewedFields = [...form.querySelectorAll('textarea,select,input:not([type=hidden],[name=label])')].map(field =>
  [field, field.tagName === 'SELECT' ? ([...field.options].find(option => option.defaultSelected) ?? field.options[0]).value : field.defaultValue]);
const panel = document.getElementById('rehearsal');
const frame = panel.querySelector('iframe');
const sections = [...form.querySelectorAll('[id^=decision-]')];
const savedFields = new Map(reviewedFields.map(([field, original]) => [field.name, original]));
let port, theme, start = 0, savedReplay = false;
function rehearse() {
  if (!panel.hasAttribute('data-open') && matchMedia('(max-width: 820px)').matches) return;
  const back = panel.querySelector('[data-return]');
  back.href = start === sections.length ? '#ending' : '#decision-' + (start + 1);
  back.textContent = start === sections.length ? 'Edit ending' : 'Edit decision ' + (start + 1);
  const field = name => (savedReplay ? savedFields.get(name) : form.elements[name].value).trim();
  const cue = name => field(name) === 'none' ? undefined : field(name);
  const game = { title: field('title'), objective: field('objective'), theme: field('theme'),
    ending: field('ending'), endingSound: cue('endingSound'),
    turns: sections.map((section, i) => ({ advanceButton: section.dataset.advanceButton, scene: field('scene' + i), advance: field('advance' + i),
      mistake: field('mistake' + i), setback: field('setback' + i), sound: cue('sound' + i) })) };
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
panel.hidden = false;
matchMedia('(max-width: 820px)').addEventListener('change', rehearse);
function playFrom(index, saved) {
  start = index;
  if (savedReplay && !saved) panel.dispatchEvent(new Event('leave-saved-replay'));
  savedReplay = saved;
  panel.querySelector('h2').textContent = saved ? 'Saved revision' : 'Try your draft';
  player?.stop();
  panel.dataset.open = '';
  rehearse();
  if (matchMedia('(max-width: 820px)').matches) panel.scrollIntoView({ block: 'start' });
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
document.querySelectorAll('[data-sound-picker]').forEach(section => {
  const select = section.querySelector('select'), button = section.querySelector('button');
  button.hidden = false;
  const refresh = () => { player?.stop(); button.disabled = select.value === 'none'; };
  select.onchange = refresh;
  refresh();
  button.onclick = () => {
    const unavailable = () => { button.textContent = 'Audio unavailable'; };
    try {
      context ??= new AudioContext();
      player ??= createStoryAudio(context);
      context.resume().catch(unavailable);
      player.play(select.value);
    } catch { unavailable(); }
  };
});
window.addEventListener('pagehide', () => player?.stop());
document.addEventListener('visibilitychange', () => { if (document.hidden) player?.stop(); });
