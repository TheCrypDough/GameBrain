const rows = document.querySelector('[data-asset-rows]');
const template = document.querySelector('[data-asset-template]');
const add = document.querySelector('[data-add-asset]');
let next = 1;

if (rows && template && add) {
  add.hidden = false;
  add.addEventListener('click', () => {
    const fragment = template.content.cloneNode(true);
    const select = fragment.querySelector('select');
    const path = fragment.querySelector('input');
    select.name = `asset-${next}`;
    path.name = `path-${next}`;
    next += 1;
    const row = fragment.querySelector('fieldset');
    fragment.querySelector('[data-remove-asset]').addEventListener('click', () => {
      row.remove();
      add.focus();
    });
    rows.append(fragment);
    select.focus();
  });
}
