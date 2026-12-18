export const lineupLimit = 2048;

export function lineupFile(lead, members) {
  return JSON.stringify({ type: 'GameBrain crew', version: 1, lead, members }, null, 2) + '\n';
}

export function readLineup(bytes, roles, leads, limit) {
  if (bytes.byteLength > lineupLimit) throw new Error();
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (data?.type !== 'GameBrain crew' || data.version !== 1 || Object.keys(data).length !== 4 ||
      !leads.has(data.lead) || !Array.isArray(data.members) ||
      data.members.length < 2 || data.members.length > limit ||
      data.members.some(id => !roles.has(id)) ||
      new Set([data.lead, ...data.members]).size !== data.members.length + 1) throw new Error();
  return { lead: data.lead, members: data.members };
}

// Loading a lineup only previews the order. Never read or submit the project
// brief, and never display a string from the file without a roster lookup.
export function lineupFiles({ people, leaders, name, limit, current, use }) {
  const byId = id => document.getElementById('team-file-' + id);
  const open = byId('open');
  const save = byId('save');
  const jump = document.getElementById('team-save-jump');
  if (jump) jump.onclick = () => { document.getElementById('team-files').open = true; };
  const confirm = byId('use');
  const preview = byId('preview');
  const message = byId('message');
  let reading = 0, candidate;

  function clear() {
    reading++;
    candidate = undefined;
    confirm.hidden = true;
    preview.replaceChildren();
    message.textContent = '';
  }

  open.addEventListener('change', async () => {
    clear();
    const request = reading;
    const file = open.files[0];
    open.value = '';
    if (!file) return;
    try {
      if (file.size > lineupLimit) throw new Error();
      const data = readLineup(await file.arrayBuffer(), people, leaders, limit);
      if (reading !== request) return;
      candidate = data;
      message.textContent = 'Led by ' + name(data.lead);
      for (const id of data.members) {
        const row = document.createElement('li');
        row.textContent = name(id);
        preview.append(row);
      }
      confirm.hidden = false;
    } catch {
      if (reading === request) message.textContent = 'Choose a GameBrain crew file with a lead and two to six different members. Your lineup is unchanged.';
    }
  });

  confirm.onclick = () => {
    if (!candidate || !current()) return;
    const next = candidate;
    clear();
    use(next);
    message.textContent = 'Loaded the lineup. You can change its order.';
  };

  save.onclick = () => {
    const data = current();
    if (!data || data.members.length < 2) return;
    const file = new Blob([lineupFile(data.lead, data.members)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'GameBrain-' + data.lead + '-crew.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  return count => { save.disabled = count < 2; };
}
