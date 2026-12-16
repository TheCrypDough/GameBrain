const rows = document.querySelector('[data-asset-rows]');
const template = document.querySelector('[data-asset-template]');
const add = document.querySelector('[data-add-asset]');

if (rows && template && add) {
  function enableSlots(fieldset) {
    const label = fieldset.querySelector('[data-control-slot]');
    if (!label) return;
    const slot = label.querySelector('select');
    const path = fieldset.querySelector('input');
    const reflect = () => {
      slot.value = [...slot.options].some(option => option.value === path.value) ? path.value : '';
    };
    label.hidden = false;
    reflect();
    path.addEventListener('input', reflect);
    slot.addEventListener('change', () => {
      path.value = slot.value;
      if (!slot.value) path.focus();
    });
  }
  rows.querySelectorAll('fieldset').forEach(enableSlots);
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
    enableSlots(fragment);
    next += 1;
    rows.append(fragment);
    select.focus();
  });
}
