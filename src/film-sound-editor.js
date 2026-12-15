import { audition } from './sound-audition.js';

const editor = document.querySelector('[data-film-editor]');
const rows = editor.querySelector('[data-film-scenes]');
const { recordings, soundSource } = document.querySelector('[data-sound-source]').dataset;
const shots = new Map(Object.entries(JSON.parse(recordings)));
const project = soundSource.slice(0, -'/content/playable-film/sound'.length);
const picker = row => row.querySelector('[name$="-render"]');
const title = row => row.querySelector('[data-scene-legend]').textContent;
const changes = new WeakMap();

function refresh() {
  for (const row of rows.children) {
    const id = picker(row).value;
    const shot = shots.get(id);
    row.querySelector('[data-audition]').hidden = !shot || shot.sound === 'silence';
    if (changes.get(row)?.after !== id) changes.delete(row);
    row.querySelector('[data-undo-sound]').hidden = !changes.has(row);
    row.querySelector('.film-sound p').textContent = changes.has(row) ? 'New timing selected. Save to keep this change.' : '';
  }
}

// Derive the surrounding cut from the open form. A repeated use of a
// recording elsewhere may have entirely different neighbours.
function neighbours(row) {
  const edges = [];
  for (const other of rows.children) {
    const shot = shots.get(picker(other).value);
    if (other === row || !shot) continue;
    const leadsTo = (from, to) => [...from.querySelectorAll('[data-scene-target]')]
      .some(select => select.value === to.dataset.filmScene);
    if (leadsTo(other, row)) edges.push({ label: 'From ' + title(other), shot, before: true });
    if (leadsTo(row, other)) edges.push({ label: 'Into ' + title(other), shot });
  }
  return edges;
}

async function request(path, fields) {
  const response = await fetch(path, { headers: { Accept: 'application/json' },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Sign in to Studio and reopen the scene.');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Reopen this scene before continuing.');
  return data;
}

function place(row, original, recording, shot) {
  const field = picker(row);
  if (field.value !== original || !rows.contains(row)) throw new Error('The scene changed. Open Compare sound again.');
  shots.set(recording.id, shot);
  const template = editor.querySelector('[data-scene-template]').content;
  for (const select of [...editor.querySelectorAll('[name$="-render"]'), picker(template)]) {
    if (![...select.options].some(option => option.value === recording.id)) select.add(new Option(recording.title, recording.id));
  }
  changes.set(row, { before: original, after: recording.id });
  field.value = recording.id;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

function open(row) {
  const original = picker(row).value, shot = shots.get(original);
  if (!shot || shot.sound === 'silence') return;
  const path = soundSource + '/' + original;
  for (const clip of editor.querySelectorAll('video')) clip.pause();
  let setup, take, timer, attempt = 0, retries = 0, checkCandidate;
  const view = audition({ shot, title: title(row), edges: neighbours(row),
    close: () => { clearTimeout(timer); attempt++; window.removeEventListener('focus', onReturn); } });
  const { dialog, cue, action, status, extra } = view;
  const takes = new Map();
  const onReturn = () => checkCandidate?.();
  window.addEventListener('focus', onReturn);

  function display() {
    clearTimeout(timer);
    checkCandidate = null;
    extra.replaceChildren();
    view.setCandidate(null, null);
    const option = dialog.querySelector('[data-revision]');
    option.replaceChildren();
    delete option.dataset.versions;
    take = takes.get(cue.value);
    action.hidden = false;
    action.disabled = false;
    if (take) {
      const link = document.createElement('a');
      link.href = project + '/missions/' + take.id;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Open render mission in a new tab';
      extra.append(link);
    }
    if (take?.recording) {
      const video = document.createElement('video');
      video.src = project + '/content/renders/' + take.recording.id + '/preview';
      video.preload = 'metadata';
      video.controls = video.playsInline = true;
      video.setAttribute('aria-label', 'Recorded B');
      video.addEventListener('play', view.halt);
      const download = document.createElement('a');
      download.href = path + '?mission=' + take.id + '&download=1';
      download.textContent = 'Download offline A/B comparison';
      download.download = 'gamebrain-sound-comparison.html';
      const room = document.createElement('a');
      room.href = path + '/room/' + take.id;
      room.target = '_blank';
      room.rel = 'noopener';
      room.textContent = 'Watch or play with the team ↗';
      room.onclick = () => { video.pause(); view.halt(); };
      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'quiet';
      check.textContent = 'Check for take C';
      let serial = 0;
      checkCandidate = async (explicit = false) => {
        const ticket = ++serial;
        try {
          const candidates = await request(room.href + '?recordings=1');
          if (!check.isConnected || ticket !== serial) return;
          if (!candidates.length) {
            if (explicit) option.textContent = 'No third take yet. Direct a new take after the team review.';
            return;
          }
          const identity = candidates.map(c => c.id).join(',');
          if (option.dataset.versions === identity) return;
          option.dataset.versions = identity;
          const choose = document.createElement('select');
          choose.setAttribute('aria-label', 'Which take C?');
          choose.add(new Option('Choose a recorded version of C', ''));
          for (const c of candidates) choose.add(new Option(c.title + ' · ' + c.note.slice(0, 50), c.id));
          choose.hidden = candidates.length === 1;
          let candidate;
          const description = document.createElement('p');
          const apply = () => {
            if (!candidate) return;
            try {
              place(row, original, { id: candidate.renderId, title: candidate.title }, { ...shot, cue: candidate.cue });
              view.dismiss();
            } catch (error) { status.textContent = error.message; }
          };
          const see = room.cloneNode(false);
          see.textContent = 'Review C ↗';
          see.onclick = room.onclick;
          const history = document.createElement('details');
          const summary = document.createElement('summary');
          const note = document.createElement('p');
          summary.textContent = 'Your direction and the team discussion';
          history.append(summary, note, see);
          choose.onchange = () => {
            candidate = choose.hidden ? candidates[0] : candidates.find(item => item.id === choose.value);
            view.setCandidate(candidate, apply);
            see.hidden = !candidate;
            description.textContent = candidate ? candidate.contributor + ' · ' + candidate.check : '';
            note.textContent = candidate?.note || '';
            history.hidden = !candidate;
            if (candidate) see.href = room.href + '?discussion=' + candidate.id;
          };
          choose.onchange();
          option.replaceChildren(choose, description, history);
        } catch (error) {
          if (explicit && check.isConnected && ticket === serial) status.textContent = error.message;
        }
      };
      check.onclick = () => checkCandidate?.(true);
      extra.append(video, room, download, check);
      checkCandidate();
      status.textContent = 'B is ready. Only this scene will change in the editor. Save there to keep it.';
      action.textContent = 'Use B in this scene';
    } else if (take?.reviewKey) {
      status.textContent = 'Local FFmpeg worker · Copy the picture and use B’s sound in a new private clip.';
      action.textContent = 'Approve one render';
    } else if (take?.state === 'ready') {
      status.textContent = 'Waiting for the local render. You can close this window and come back.';
      action.textContent = 'Check render';
      if (retries++ < 45) timer = setTimeout(() => update(() => request(path + '?mission=' + take.id)), 1500);
    } else if (take) {
      status.textContent = take.state === 'draft' ? 'Permissions changed. Check the mission before continuing.' :
        'This render is ' + take.state + '. Open the mission to review it.';
      action.hidden = true;
    } else if (setup.mode) {
      const automatic = setup.mode === 'yolo';
      status.textContent = automatic ? 'Scoped YOLO starts one private render immediately.' :
        'Make a separate recording of B. Review the mission before it runs.';
      action.textContent = automatic ? 'Render B now' : 'Draft render of B';
    } else {
      status.textContent = 'To make a recording, check Render permission and the local film tools in Missions.';
      action.hidden = true;
    }
  }

  async function update(operation) {
    clearTimeout(timer);
    const ticket = ++attempt;
    action.disabled = cue.disabled = true;
    try {
      const result = await operation();
      if (ticket !== attempt || !dialog.open) return;
      if (result.takes) {
        setup = result;
        view.setCrew(setup);
        for (const item of setup.takes) if (!takes.has(item.cue)) takes.set(item.cue, item);
      } else takes.set(result.cue, result);
      display();
    } catch (error) {
      if (ticket === attempt) {
        status.textContent = error.message;
        action.textContent = 'Check saved takes';
        action.hidden = action.disabled = false;
        setup = null;
      }
    } finally { if (ticket === attempt) cue.disabled = false; }
  }

  cue.addEventListener('change', () => { retries = 0; if (setup) display(); });
  action.addEventListener('click', () => {
    if (!setup) return update(() => request(path));
    if (take?.recording) {
      try {
        place(row, original, take.recording, { ...shot, cue: take.cue });
        view.dismiss();
      } catch (error) { status.textContent = error.message; }
    } else if (take?.reviewKey) {
      update(() => request(path, { intent: 'approve', missionId: take.id, reviewed: take.reviewKey }));
    } else if (take) update(() => request(path + '?mission=' + take.id));
    else {
      update(() => request(path, { scopeId: setup.scopeId, requestId: setup.requestIds[cue.value], intent: 'sound', cue: cue.value }));
    }
  });
  dialog.addEventListener('click', event => {
    if (event.target.closest('button, input, select')) extra.querySelector('video')?.pause();
  });
  action.textContent = 'Checking saved takes…';
  update(() => request(path));
}

rows.addEventListener('click', event => {
  const row = event.target.closest('[data-film-scene]');
  if (event.target.closest('[data-audition]')) open(row);
  if (event.target.closest('[data-undo-sound]') && changes.has(row)) {
    const field = picker(row);
    field.value = changes.get(row).before;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (event.target.closest('[data-replace-render], [data-place-render]')) refresh();
});
rows.addEventListener('input', event => { if (event.target.matches('[name$="-render"]')) refresh(); });
refresh();
