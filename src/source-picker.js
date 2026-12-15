const picker = document.querySelector('.source-picker');
const form = picker.closest('form');
const editBrief = form.querySelector('[data-edit-brief]');
const filesUrl = editBrief?.dataset.filesUrl ?? form.action + '/files';
if (editBrief) {
  const choice = form.elements.sourceEdit;
  const run = form.querySelector('[data-edit-run]');
  function chooseEdit() {
    editBrief.hidden = editBrief.disabled = run.hidden = !choice.checked;
    run.querySelector('button').disabled = !choice.checked;
    for (const item of form.querySelectorAll('[data-prepared]')) {
      item.hidden = choice.checked;
      if (item.matches('button')) item.disabled = choice.checked;
    }
  }
  form.querySelector('[data-edit-choice]').hidden = false;
  choice.addEventListener('change', chooseEdit);
  window.addEventListener('pageshow', chooseEdit);
  chooseEdit();
}
const paths = form.elements.paths;
const heading = picker.querySelector('strong');
const statusLine = picker.querySelector('[role=status]');
const list = picker.querySelector('.source-list');
const filter = picker.querySelector('input[type=search]');
const team = form.elements.sourceTeam;
const lead = form.elements.sourceLead;
const panel = form.querySelector('.source-team');
const assignments = panel.querySelector('.assignments');
const filePaths = () => paths.value.split('\n').map(line => line.trim()).filter(Boolean);
const briefs = new Map();
const automatic = () => team.checked && lead?.checked;
let current = '';
let pending;

function updateAssignments() {
  const selected = filePaths();
  panel.querySelector('div').hidden = !team.checked;
  if (lead) {
    lead.disabled = !team.checked;
    panel.querySelector('.source-shortlist').hidden = !automatic();
    panel.querySelector('.source-shortlist button').disabled = Boolean(selected.length);
    panel.querySelector('.manual-briefs').hidden = automatic();
  }
  if (form.elements.proposeChange) form.elements.proposeChange.disabled = team.checked;
  const valid = selected.length >= 2 && selected.length <= (automatic() ? 6 : 4) &&
    new Set(selected.map(path => path.normalize('NFC').toLowerCase())).size === selected.length;
  const hint = valid ? '' : automatic() ? 'Choose two to six different files for the lead.' : 'Choose two to four different files for a team edit.';
  panel.querySelector('.assignment-hint').textContent = hint;
  paths.setCustomValidity(team.checked ? hint : '');
  assignments.replaceChildren();
  if (!team.checked || automatic()) return;
  for (const [index, path] of [...new Set(selected)].slice(0, 4).entries()) {
    const row = panel.querySelector('template').content.firstElementChild.cloneNode(true);
    row.querySelector('legend').textContent = path;
    row.querySelector('input').name = 'teamPath' + index;
    row.querySelector('input').value = path;
    row.querySelector('select').name = 'role' + index;
    row.querySelector('textarea').name = 'instruction' + index;
    row.querySelector('select').value = briefs.get(path)?.role ?? '';
    row.querySelector('textarea').value = briefs.get(path)?.brief ?? '';
    assignments.append(row);
  }
  checkRoles();
}

function checkRoles() {
  const chosen = new Set();
  for (const select of assignments.querySelectorAll('select')) {
    select.setCustomValidity(select.value && chosen.has(select.value) ? 'Choose a different specialist for this file.' : '');
    chosen.add(select.value);
  }
}

assignments.addEventListener('input', event => {
  const row = event.target.closest('fieldset');
  briefs.set(row.querySelector('input').value, { role: row.querySelector('select').value, brief: row.querySelector('textarea').value });
  if (event.target.tagName === 'SELECT') checkRoles();
});
team.addEventListener('change', updateAssignments);
lead?.addEventListener('change', updateAssignments);
panel.querySelector('.source-shortlist button')?.addEventListener('click', async event => {
  const button = event.currentTarget;
  const status = panel.querySelector('.source-shortlist [role=status]');
  button.disabled = true;
  status.textContent = 'Checking project file names and sizes…';
  try {
    const response = await fetch(filesUrl, { method: 'POST', headers: { Accept: 'application/json' },
      body: new URLSearchParams({ scopeId: form.elements.scopeId.value, suggest: 'yes' }) });
    const result = await response.json();
    if (!response.ok) throw new Error();
    if (!automatic() || filePaths().length) {
      status.textContent = 'Kept your current selection.';
      return;
    }
    paths.value = result.files.map(file => file.path).join('\n');
    paths.rows = Math.max(3, result.files.length);
    status.textContent = result.files.length + ' suggested · ' + result.total + ' bytes. Check the list above and remove anything private.';
    if (result.files.length) paths.focus();
  } catch {
    status.textContent = 'Could not suggest files. Reopen source review or browse the project.';
  } finally {
    updateAssignments();
  }
});
paths.addEventListener('input', updateAssignments);
function resetSuggestions() {
  if (!lead) return;
  panel.querySelector('.source-shortlist [role=status]').textContent = filePaths().length
    ? 'Check the shortlist and remove anything private. Clear the list to get suggestions.'
    : 'Suggestions use names and sizes only.';
}
paths.addEventListener('input', resetSuggestions);
panel.hidden = false;
updateAssignments();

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
  const selected = new Set(paths.hasAttribute('data-single') && !team.checked ? [] : filePaths());
  selected.add(path);
  if (!team.checked && selected.size > 1 && form.elements.proposeChange?.checked) {
    statusLine.textContent = 'A proposed edit uses one file. Clear the other paths first.';
    return;
  }
  const value = [...selected].join('\n');
  if (selected.size > (team.checked && !automatic() ? 4 : Number(picker.dataset.limit)) || value.length > paths.maxLength) {
    statusLine.textContent = 'Remove a path before adding another file.';
    return;
  }
  paths.value = value;
  updateAssignments();
  resetSuggestions();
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
    const response = await fetch(filesUrl, { method: 'POST', signal: controller.signal,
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
