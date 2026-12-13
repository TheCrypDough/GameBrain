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

function syncScenes() {
  const scenes = [...rows.querySelectorAll('[data-film-scene]')];
  const labels = scenes.map((scene, index) => {
    const text = scene.querySelector('[data-scene-title]').value.trim() || 'Untitled scene ' + (index + 1);
    scene.querySelector('[data-scene-legend]').textContent = text;
    scene.querySelector('[data-remove-scene]').disabled = scenes.length === 1;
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
  const remove = event.target.closest('[data-remove-scene]');
  if (!remove) return;
  remove.closest('[data-film-scene]').remove();
  markUnsaved();
  syncScenes();
  add.focus();
});
rows.addEventListener('input', event => {
  if (event.target.matches('[data-scene-title]')) syncScenes();
});
syncScenes();
