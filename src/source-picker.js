const picker = document.querySelector('.source-picker');
const form = picker.closest('form');
const paths = form.elements.paths;
const heading = picker.querySelector('strong');
const statusLine = picker.querySelector('[role=status]');
const list = picker.querySelector('.source-list');
const filter = picker.querySelector('input[type=search]');
let current = '';
let pending;

function addChoice(name, detail, choose, searchable = true) {
  const button = document.createElement('button');
  button.type = 'button';
  if (searchable) button.dataset.name = name.toLowerCase();
  const label = document.createElement('span');
  label.textContent = name;
  const note = document.createElement('small');
  note.textContent = detail;
  button.append(label, note);
  button.addEventListener('click', choose);
  list.append(button);
}

function selectFile(path) {
  const selected = new Set(paths.tagName === 'INPUT' ? [] : paths.value.split('\n').map(line => line.trim()).filter(Boolean));
  selected.add(path);
  if (selected.size > 1 && form.elements.proposeChange?.checked) {
    statusLine.textContent = 'A proposed edit uses one file. Clear the other paths first.';
    return;
  }
  const value = [...selected].join('\n');
  if (selected.size > Number(picker.dataset.limit) || value.length > paths.maxLength) {
    statusLine.textContent = 'Remove a path before adding another file.';
    return;
  }
  paths.value = value;
  picker.open = false;
  paths.focus();
}

async function browse(folder) {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  list.replaceChildren();
  filter.hidden = true;
  filter.value = '';
  heading.textContent = folder || 'Project folder';
  statusLine.textContent = 'Reading file names…';
  try {
    const response = await fetch(form.action + '/files', { method: 'POST', signal: controller.signal,
      headers: { Accept: 'application/json' }, body: new URLSearchParams({ scopeId: form.elements.scopeId.value, folder }) });
    const result = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) {
      statusLine.textContent = result.error || 'Reopen source review to browse project files.';
      return;
    }
    current = folder;
    if (folder) addChoice('Up one folder', '↑', () => browse(folder.split('/').slice(0, -1).join('/')), false);
    for (const item of result.entries) {
      const path = folder ? folder + '/' + item.name : item.name;
      if (item.folder) addChoice(item.name, 'Folder ›', () => browse(path));
      else addChoice(item.name, item.bytes + ' B', () => selectFile(path));
    }
    filter.hidden = result.entries.length < 10;
    statusLine.textContent = result.truncated ? 'Checked the first 256 entries. You can type a missing path.'
      : result.entries.length ? '' : 'No matching files or folders here.';
    statusLine.dataset.message = statusLine.textContent;
    list.scrollTop = 0;
    heading.focus();
  } catch {
    if (!controller.signal.aborted) statusLine.textContent = 'Could not load this folder. Reopen the picker or enter the path above.';
  }
}

picker.hidden = false;
filter.addEventListener('keydown', event => {
  if (event.key === 'Enter') event.preventDefault();
});
filter.addEventListener('input', () => {
  const query = filter.value.trim().toLowerCase();
  for (const button of list.querySelectorAll('[data-name]')) button.hidden = !button.dataset.name.includes(query);
  statusLine.textContent = list.querySelector('[data-name]:not([hidden])') ? statusLine.dataset.message : 'No matches in the listed entries.';
  list.scrollTop = 0;
});
picker.addEventListener('toggle', () => {
  if (picker.open) browse(current);
  else pending?.abort();
});
