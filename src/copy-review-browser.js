const form = document.querySelector('#copy-editor');
const comparison = document.querySelector('[data-invitation]');
const original = comparison?.querySelector('[data-invitation-a]');
const draft = comparison?.querySelector('[data-invitation-b]');
function show(version) {
  if (!comparison) return;
  original.hidden = version !== 'a';
  draft.hidden = version !== 'b';
  for (const button of comparison.querySelectorAll('[data-version]')) {
    button.setAttribute('aria-pressed', String(button.dataset.version === version));
  }
}
if (comparison) {
  comparison.querySelector('[role="group"]').hidden = false;
  for (const button of comparison.querySelectorAll('[data-version]')) {
    button.addEventListener('click', () => show(button.dataset.version));
  }
  show('b');
}
if (form) {
  if (comparison) {
    const preview = form.querySelector('[data-preview-draft]');
    const back = comparison.querySelector('[data-back-to-draft]');
    preview.hidden = back.hidden = false;
    preview.addEventListener('click', () => {
      show('b');
      comparison.querySelector('[data-version=b]').focus({ preventScroll: true });
      comparison.closest('section').scrollIntoView({ block: 'start' });
    });
    back.addEventListener('click', () => {
      form.elements.copy.focus({ preventScroll: true });
      form.scrollIntoView({ block: 'start' });
    });
  }
  const title = form.elements.title;
  const copy = form.elements.copy;
  const approve = form.querySelector('button[value="approve"]');
  const save = form.querySelector('button[value="save"]');
  const ask = form.querySelector('button[value="ask"]');
  const undo = form.querySelector('[type="reset"]');
  const suggestion = document.querySelector('#try-wording');
  const status = form.querySelector('[role="status"]');
  const help = status.textContent;
  const prompt = form.elements.publicDetail;
  const warn = event => {
    event.preventDefault();
    event.returnValue = true;
  };
  function update() {
    const edited = title.value !== title.defaultValue || copy.value !== copy.defaultValue;
    if (draft) {
      draft.querySelector('h3').textContent = title.value;
      draft.querySelector('p').textContent = copy.value;
    }
    approve.disabled = edited || approve.hasAttribute('data-unchanged');
    save.disabled = !edited;
    undo.hidden = !edited;
    if (suggestion) suggestion.disabled = edited;
    if (ask) ask.disabled = edited || Boolean(prompt && !prompt.value.trim());
    status.textContent = edited ? 'Unsaved edits. Save or undo before approval or another review.' : help;
    if (edited || (prompt && prompt.value !== prompt.defaultValue)) window.addEventListener('beforeunload', warn);
    else window.removeEventListener('beforeunload', warn);
  }
  if (suggestion) {
    suggestion.hidden = false;
    suggestion.addEventListener('click', () => {
      copy.value = document.querySelector('#suggestion').textContent;
      show('b');
      copy.focus();
      update();
    });
  }
  form.addEventListener('input', update);
  form.addEventListener('reset', () => requestAnimationFrame(update));
  form.addEventListener('submit', () => window.removeEventListener('beforeunload', warn));
  window.addEventListener('pageshow', update);
  update();
}
