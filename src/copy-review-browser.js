const form = document.querySelector('#copy-editor');
if (form) {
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
    approve.disabled = edited;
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
