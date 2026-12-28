const editor = document.querySelector('[data-cinematics]');
const cuts = document.querySelector('.project-cuts');
document.addEventListener('play', event => {
  for (const video of document.querySelectorAll('.game-cinematics video')) if (video !== event.target) video.pause();
}, true);
if (cuts) {
  cuts.addEventListener('toggle', event => {
    if (!event.target.open) for (const video of event.target.querySelectorAll('video')) video.pause();
  }, true);
  // Pinning returns to the saved revision. Keep edits in their own tab.
  function keepDraft() {
    for (const form of cuts.querySelectorAll('form')) {
      form.target = '_blank';
      form.rel = 'noopener';
    }
  }
  editor?.addEventListener('input', keepDraft);
  editor?.addEventListener('click', event => {
    if (event.target.closest('[data-add], [data-remove]')) keepDraft();
  });
}
const nextAction = document.querySelector('#return-to-play [name=nextAction]');
if (nextAction) {
  const question = nextAction.form.elements.question;
  nextAction.form.addEventListener('input', () => {
    const action = nextAction.value.trim();
    const limit = action ? 600 - '\nIntended next action · '.length - action.length : 600;
    question.setCustomValidity(question.value.trim().length > limit ? 'Shorten the question to ' + limit + ' characters to include the next action.' : '');
  });
}

function eventFinder(dialog) {
  const stage = dialog.querySelector('[data-stage]');
  const status = dialog.querySelector('[role=status]');
  const choices = dialog.querySelector('[data-choices]');
  const select = choices.querySelector('select');
  const use = choices.querySelector('button');
  const names = new Set();
  let frame, field, request, timeout;
  function stop() {
    clearTimeout(timeout);
    request?.abort();
    stage.replaceChildren();
    frame = field = undefined;
    names.clear();
    select.replaceChildren();
    choices.hidden = true;
  }
  // The browser queues the close event. End gameplay and audio before
  // handing focus back to the editor, even on a fast close and reopen.
  function close() {
    stop();
    dialog.close();
  }
  dialog.addEventListener('close', () => { if (!dialog.open) stop(); });
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.querySelector('[data-close]').onclick = close;
  select.onchange = () => { use.disabled = !names.has(select.value); };
  use.onclick = () => {
    if (!names.has(select.value)) return;
    const input = field;
    input.value = select.value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    close();
    input.focus();
  };
  window.addEventListener('message', ({ source, origin, data }) => {
    if (!dialog.open || !frame || source !== frame.contentWindow || origin !== 'null' ||
        data?.type !== 'gamebrain:rehearsal' || names.size >= 24) return;
    const name = data.name;
    if (name === null && !names.size) {
      clearTimeout(timeout);
      status.textContent = 'Listening for a game event…';
    }
    if (typeof name !== 'string' || name.length > 64 || !/^[a-z][a-z0-9_.-]*$/iu.test(name) || names.has(name)) return;
    names.add(name);
    clearTimeout(timeout);
    select.add(new Option(name, name));
    // Once a second event arrives the first is no longer an unambiguous
    // default. Never move a creator's explicit selection as they play.
    if (names.size === 2) {
      const prompt = new Option('Choose an event', '');
      prompt.disabled = true;
      select.add(prompt, 0);
      select.value = '';
    }
    use.disabled = !names.has(select.value);
    choices.hidden = false;
    status.textContent = names.size === 24 ? 'Showing the first 24 different events.' : 'New event · ' + name;
  });
  return async input => {
    stop();
    for (const video of document.querySelectorAll('.game-cinematics video')) video.pause();
    field = input;
    use.textContent = field.value ? 'Replace event' : 'Use event';
    dialog.querySelector('details').open = false;
    status.textContent = 'Opening the original game…';
    dialog.showModal();
    request = new AbortController();
    const { signal } = request;
    try {
      const response = await fetch('?rehearse=' + editor.elements.fingerprint.value, { signal, redirect: 'error' });
      if (!response.ok) throw new Error();
      const { src } = await response.json();
      if (signal.aborted || !dialog.open) return;
      frame = document.createElement('iframe');
      frame.className = 'web-player';
      frame.title = 'Original game rehearsal';
      frame.sandbox = 'allow-scripts allow-pointer-lock';
      frame.referrerPolicy = 'no-referrer';
      frame.src = src;
      timeout = setTimeout(() => {
        status.textContent = 'No connection yet. Check that the export allows local scripts, then reopen the game.';
      }, 10_000);
      stage.append(frame);
    } catch {
      if (!signal.aborted) status.textContent = 'Could not open the game. Check your Studio session and try again.';
    }
  };
}

function showClip(row,clip){
  const option = clip.selectedOptions[0];
  const video = row.querySelector('video');
  video.pause();
  video.removeAttribute('src');
  video.replaceChildren();
  if (option?.dataset.src) video.src = option.dataset.src;
  if (option?.dataset.track) {
    const track = document.createElement('track');
    track.kind = 'captions';
    track.label = option.dataset.label;
    track.srclang = option.dataset.language;
    track.src = option.dataset.track;
    track.default = true;
    video.append(track);
  }
  video.load();
  row.querySelector('[data-preview]').hidden = !option?.dataset.src;
  row.querySelector('[data-credit-line]').textContent = option?.dataset.rights || '';
}

const cutPlan=document.querySelector('[data-cut-plan]');
if(cutPlan){
  const a=cutPlan.querySelector('[name=a]'),b=cutPlan.querySelector('[name=b]');
  const clip=cutPlan.querySelector('[name=video]');
  const different=()=>b.setCustomValidity(a.value===b.value?'Choose a different moment for B.':'');
  a.addEventListener('change',different);
  b.addEventListener('change',different);
  different();
  clip.addEventListener('change',()=>showClip(cutPlan,clip));
  cutPlan.addEventListener('toggle',()=>{
    if(!cutPlan.open)cutPlan.querySelector('video').pause();
    else showClip(cutPlan,clip);
  });
}

if (editor) {
  const dialog = document.querySelector('.event-finder');
  const findEvent = dialog && eventFinder(dialog);
  const rows = editor.querySelector('[data-events]');
  const add = editor.querySelector('[data-add]');
  function refresh() {
    const count = rows.children.length;
    add.hidden = count >= Number(editor.dataset.limit);
    [...rows.children].forEach((row, i) => {
      row.querySelector('[data-number]').textContent = i + 1;
      row.querySelector('[data-remove]').hidden = count === 1;
      for (const field of row.querySelectorAll('[data-key]')) field.name = field.dataset.key + i;
    });
  }
  function bind(row) {
    const when = row.querySelector('[data-key=when]');
    const move = row.querySelector('[data-key=move]');
    const clip = row.querySelector('[data-key=clip]');
    const swap = row.querySelector('[data-swap]');
    if (findEvent) {
      const button = row.querySelector('[data-find-event]');
      button.hidden = false;
      button.onclick = () => findEvent(row.querySelector('[data-key=event]'));
    }
    function showMove() {
      if (move) move.disabled = move.parentElement.hidden = when.value !== 'move';
    }
    const preview=()=>showClip(row,clip);
    when.addEventListener('change', showMove);
    clip.addEventListener('change', () => {
      if (swap) {
        swap.hidden = clip.value === swap.dataset.swap;
        swap.textContent = 'Try new cut here';
      }
      preview();
    });
    if (swap) {
      swap.hidden = false;
      swap.onclick = () => {
        if (clip.value === swap.dataset.swap) {
          clip.value = swap.dataset.previous;
          swap.textContent = 'Try new cut here';
        } else {
          swap.dataset.previous = clip.value;
          clip.value = swap.dataset.swap;
          swap.textContent = 'Undo replacement';
        }
        preview();
      };
    }
    row.querySelector('[data-remove]').onclick = () => {
      const focus = row.nextElementSibling || row.previousElementSibling;
      row.querySelector('video').pause();
      row.remove();
      refresh();
      focus.querySelector('[data-find-event], select').focus();
    };
    showMove();
    preview();
  }
  add.onclick = () => {
    const row = editor.querySelector('template').content.firstElementChild.cloneNode(true);
    const move = row.querySelector('[data-key=move]');
    if (move) move.value = rows.children.length + 1;
    rows.append(row);
    bind(row);
    refresh();
    row.querySelector('[data-find-event], select').focus();
  };
  for (const row of rows.children) bind(row);
  refresh();
}
