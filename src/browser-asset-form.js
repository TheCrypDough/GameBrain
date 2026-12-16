const rows = document.querySelector('[data-asset-rows]');
const template = document.querySelector('[data-asset-template]');
const add = document.querySelector('[data-add-asset]');

if (rows && template && add) {
  let next = rows.querySelectorAll('fieldset').length;
  add.hidden = false;
  rows.addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-asset]');
    if (!remove) return;
    remove.closest('fieldset').remove();
    add.focus();
  });
  add.addEventListener('click', () => {
    const fragment = template.content.cloneNode(true);
    const select = fragment.querySelector('select');
    const path = fragment.querySelector('input');
    select.name = `asset-${next}`;
    path.name = `path-${next}`;
    next += 1;
    rows.append(fragment);
    select.focus();
  });
}
