// Add a suggestion only on request. Never replace a draft or choose the
// outcome for the creator. The same form works with scripting disabled.
const excerpts = document.querySelector('[data-excerpts]');
if (excerpts) {
  const field = excerpts.closest('form').elements.direction;
  const status = excerpts.querySelector('[role=status]');
  const selected = excerpts.querySelector('[data-passage]');
  excerpts.hidden = false;
  excerpts.querySelector('[data-add-passage]').addEventListener('click', () => {
    const line = selected.value;
    const text = field.value;
    const next = text + (text && !text.endsWith('\n') ? '\n' : '') + line;
    if (('\n' + text + '\n').includes('\n' + line + '\n')) {
      status.textContent = 'Already in your direction.';
    } else if (next.length > field.maxLength) {
      status.textContent = 'This would exceed ' + field.maxLength + ' characters. Shorten the direction or choose another line.';
    } else {
      field.value = next;
      status.textContent = 'Added. Edit the wording to match your decision.';
      field.focus();
      field.setSelectionRange(next.length, next.length);
    }
  });
  for (const control of [field, selected]) control.addEventListener('input', () => { status.textContent = ''; });
}
