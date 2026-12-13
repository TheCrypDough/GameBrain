const editor = document.querySelector('[data-film-editor]');
const rows = editor.querySelector('[data-film-scenes]');
const add = editor.querySelector('[data-add-scene]');
const template = editor.querySelector('[data-scene-template]');
const limit = Number(editor.dataset.sceneLimit);
const team = document.querySelector('[data-film-team]');
function markUnsaved() {
  if (!team) return;
  team.querySelector('button').disabled = true;
  team.querySelector('[role="status"]').hidden = false;
}
editor.addEventListener('input', markUnsaved);

function syncTiming(scene) {
  const wait = scene.querySelector('[data-wait]');
  const timing = scene.querySelector('[data-timing]');
  scene.querySelectorAll('[data-choice-label]').forEach((input, index) => {
    const label = input.value.trim();
    wait.options[index + 1].textContent = 'Choice ' + (index + 1) + (label ? ' · ' + label : '');
  });
  timing.hidden = !wait.value;
  for (const field of timing.querySelectorAll('input,select')) field.disabled = timing.hidden;
  timing.querySelector('input').required = !timing.hidden;
  timing.querySelector('[data-timing-help]').textContent = timing.querySelector('select').value === 'during'
    ? 'Choices appear in the final seconds, or from the start of a shorter scene. The selected path starts when the clip ends.'
    : 'Choices appear when the clip ends. Choosing cuts immediately. Waiting takes the timed path.';
}

function syncScenes() {
  const scenes = [...rows.querySelectorAll('[data-film-scene]')];
  const labels = scenes.map((scene, index) => {
    const text = scene.querySelector('[data-scene-title]').value.trim() || 'Untitled scene ' + (index + 1);
    scene.querySelector('[data-scene-legend]').textContent = text;
    scene.querySelector('[data-remove-scene]').disabled = scenes.length === 1;
    const place = scene.querySelector('[data-place-render]');
    if (place) place.hidden = Boolean(scene.querySelector('[name$="-render"]').value);
    syncTiming(scene);
    return [scene.dataset.filmScene, text];
  });
  for (const select of editor.querySelectorAll('[data-scene-target]')) {
    const value = select.value;
    select.replaceChildren(select.options[0], ...labels.map(([id, label]) => new Option(label, id)));
    select.value = labels.some(([id]) => id === value) ? value : '';
  }
  add.disabled = scenes.length >= limit;
}

add.addEventListener('click', () => {
  const used = new Set([...rows.children].map(row => row.dataset.filmScene));
  const id = Array.from({ length: limit }, (_, index) => 's' + (index + 1)).find(key => !used.has(key));
  if (!id) return;
  const fragment = template.content.cloneNode(true);
  const scene = fragment.querySelector('[data-film-scene]');
  scene.dataset.filmScene = id;
  for (const field of scene.querySelectorAll('[name]')) field.name = field.name.replace('scene-new', 'scene-' + id);
  rows.append(fragment);
  markUnsaved();
  syncScenes();
  scene.querySelector('[data-scene-title]').focus();
});
rows.addEventListener('click', event => {
  const place = event.target.closest('[data-place-render]');
  if (place) {
    const select = place.closest('[data-film-scene]').querySelector('[name$="-render"]');
    if (!select.value) select.value = place.dataset.placeRender;
    markUnsaved();
    syncScenes();
    select.focus();
    return;
  }
  const remove = event.target.closest('[data-remove-scene]');
  if (!remove) return;
  remove.closest('[data-film-scene]').remove();
  markUnsaved();
  syncScenes();
  add.focus();
});
rows.addEventListener('input', event => {
  if (event.target.matches('[data-scene-title], [name$="-render"]')) syncScenes();
  else if (event.target.matches('[data-wait], [data-timing] select, [data-choice-label]')) syncTiming(event.target.closest('[data-film-scene]'));
});
syncScenes();
