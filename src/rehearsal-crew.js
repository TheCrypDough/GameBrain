const game = document.querySelector('#crew').dataset.kind === 'game';
const editor = document.querySelector(game ? '.story-edit' : '#stage-settings');
const preview = document.querySelector(game ? '#rehearsal' : '.stage-monitor');
const back = document.createElement('a');
back.href = '#crew';
back.textContent = 'Back to both options';
const note = document.createElement('div');
note.className = 'crew-trial';
note.hidden = true;
preview.querySelector(game ? 'iframe' : '.stage-note').before(note);
let trial;

function replaySaved(panel, index) {
  const kept = panel.querySelector('[data-kept]');
  const link = document.createElement('a');
  link.href = '#crew';
  link.textContent = kept.querySelector('[data-reply]') ? 'Reply to the lead' : 'Back to saved change';
  link.onclick = event => {
    event.preventDefault();
    const current = document.querySelector('#crew [data-kept]');
    if (!current) return;
    const reply = current.querySelector('[data-reply] textarea');
    const target = reply ?? current.querySelector('[data-replay-kept]');
    for (let parent = target.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
    current.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  };
  const lead = kept.querySelector('[data-saved-check]').parentElement;
  note.replaceChildren(lead.querySelector('strong').cloneNode(true), ' · ',
    kept.querySelector('[data-saved-check]').textContent + ' ', link);
  note.hidden = false;
  preview.dispatchEvent(new CustomEvent('replay-kept', { detail: index }));
  if (!game) preview.querySelector('.stage-screen').scrollIntoView({ block: 'start' });
}
preview.addEventListener('leave-saved-replay', () => { if (!trial) note.hidden = true; });

function trialMatches() {
  return trial && trial.field.value === trial.value &&
    (game || trial.field.name !== 'cue' + trial.index || editor.elements['sound' + trial.index].value !== 'silence');
}
function releaseTrial() {
  if (!trial || trialMatches()) return;
  trial = null;
  const panel = document.querySelector('#crew');
  note.hidden = true;
  const undo = panel.querySelector('[data-undo]');
  if (undo) undo.hidden = true;
  const saveTrial = panel.querySelector('[value=from-trial]');
  if (saveTrial) saveTrial.disabled = true;
  panel.querySelectorAll('[data-option]').forEach(button => button.setAttribute('aria-pressed', 'false'));
  panel.querySelector('[role=status]').textContent = 'Trial ended. Your edits are intact.';
}
editor.addEventListener(game ? 'input' : 'change', releaseTrial);
editor.addEventListener('formdata', event => {
  if (!trialMatches() || trial.archived) return;
  event.formData.set('trialMission', trial.mission);
  event.formData.set('trialOption', trial.option);
});
if (!game) document.addEventListener('click', event => {
  if (event.target.closest('[data-reset], [data-team-try]')) releaseTrial();
});

function change(field, value) {
  field.value = value;
  field.dispatchEvent(new Event(game ? 'input' : 'change', { bubbles: true }));
}

function audition(panel, button) {
  const status = panel.querySelector('[role=status]');
  const report = panel.querySelector('[data-follow]');
  const undo = panel.querySelector('[data-undo]');
  const index = button.dataset.index ?? trial?.index;
  const field = button === undo ? null : editor.elements.namedItem(button.dataset.control);
  const original = field?.options ? [...field.options].find(option => option.defaultSelected)?.value ?? field.options[0].value
    : field?.defaultValue;
  if (field && !game && editor.elements['take' + index]?.value) {
    status.textContent = 'This trial uses the saved stand-in. Your footage choice is still in place.';
    return;
  }
  if (field && !game && field.name === 'cue' + index && editor.elements['sound' + index].value === 'silence') {
    status.textContent = 'Your draft is silent here. Choose a sound before trying its timing.';
    return;
  }
  if (field && field !== trial?.field && field.value !== original) {
    status.textContent = 'You’ve edited this field. Save or restore your draft before trying this change.';
    return;
  }
  const previous = trial;
  trial = null;
  if (previous && previous.field.value === previous.value) change(previous.field, previous.original);
  if (field) {
    change(field, button.dataset.value);
    trial = { field, original, index, value: field.value, mission: panel.dataset.mission, option: button.dataset.option,
      archived: Boolean(button.closest('[data-archive]')) };
    if (report && !report.elements.observation.value && !report.elements.keep.value) {
      report.elements.option.value = button.dataset.option;
      report.elements.option.dispatchEvent(new Event('change'));
    }
    const summary = panel.querySelector('[data-summary="' + button.dataset.option + '"]');
    const contributor = summary.querySelector('strong').cloneNode(true);
    const changeLabel = game ? '' : ' · ' + summary.querySelector('span').textContent;
    note.replaceChildren(contributor, changeLabel, document.createElement('br'), panel.querySelector('[data-check]').textContent + ' ', back);
  }
  note.hidden = undo.hidden = !trial;
  const saveTrial = panel.querySelector('[value=from-trial]');
  if (saveTrial) saveTrial.disabled = !trial;
  panel.querySelectorAll('[data-option]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
  status.textContent = !trial ? 'Trial undone. Your other edits are intact.' :
    trial.archived ? 'The planning permissions changed. Saving will keep the edit without a crew link.' :
      button.textContent + ' · Save to keep the change and link its private review.';
  if (game) editor.querySelector('[data-try="' + index + '"]').click();
  else {
    preview.dispatchEvent(new CustomEvent('rehearse-shot', { detail: Number(index) }));
    preview.querySelector('.stage-screen').scrollIntoView({ block: 'start' });
  }
}

function watch(panel) {
  const status = panel.querySelector('[role=status]');
  const ask = panel.querySelector('[data-ask]');
  if (trial) {
    // The previous trial stays editable during approval, pause and dispatch.
    const undo = panel.querySelector('[data-undo]');
    if (undo) undo.hidden = false;
    const selected = [...panel.querySelectorAll('[data-option]')].find(button =>
      button.dataset.control === trial.field.name && button.dataset.value === trial.value);
    if (selected) {
      selected.setAttribute('aria-pressed', 'true');
      const report = panel.querySelector('[data-follow]');
      if (report) report.elements.option.value = selected.dataset.option;
    }
    status.textContent = selected ? 'The earlier trial is still in your draft.' : 'Your trial is still in your draft.';
  }
  const form = panel.querySelector('[data-follow]');
  if (form && !game) {
    const { option, keep } = form.elements;
    option.onchange = () => {
      keep.value = '';
      keep.disabled = !option.value;
      for (const group of keep.querySelectorAll('optgroup')) {
        group.hidden = group.disabled = group.dataset.for !== option.value;
      }
    };
    option.onchange();
  }
  if (ask?.elements.mode) ask.elements.mode.onchange = () => {
    ask.querySelector('button').textContent = ask.elements.mode.value === 'mission' ? 'Draft crew review' : 'Ask the crew now';
  };
  panel.onclick = event => {
    const replay = event.target.closest('[data-replay-kept]');
    if (replay) {
      if (trial) {
        status.textContent = 'Save or undo the current trial before replaying the saved version.';
        return;
      }
      replaySaved(panel, Number(replay.dataset.replayKept));
      return;
    }
    const button = event.target.closest('[data-option], [data-undo]');
    if (button) audition(panel, button);
  };
  let timer, pending;
  function schedule(delay = 1300) {
    if (panel.hasAttribute('data-live')) timer = setTimeout(() => update(), delay);
  }
  async function update(form) {
    clearTimeout(timer);
    pending?.abort();
    const operation = pending = new AbortController();
    const button = form?.querySelector('button');
    if (button) button.disabled = true;
    try {
      const url = new URL(location.href);
      url.searchParams.set('crewReview', '1');
      // A second tab can ask about another shot on the same board.
      if (panel.dataset.mission) url.searchParams.set('crew', panel.dataset.mission);
      const reply = await fetch(url, { signal: operation.signal, headers: { Accept: 'application/json' },
        ...(form && { method: 'POST', body: new URLSearchParams(new FormData(form)) }) });
      const result = await reply.json();
      if (operation.signal.aborted) return;
      if (!reply.ok || !result.html) {
        status.textContent = result.error || 'Reopen this rehearsal to check the crew.';
        return;
      }
      const template = document.createElement('template');
      template.innerHTML = result.html;
      const next = template.content.firstElementChild;
      if (!form && next.hasAttribute('data-live') &&
          panel.querySelector('[data-response] ol')?.textContent === next.querySelector('[data-response] ol')?.textContent) {
        if (!trial) status.textContent = '';
        return schedule();
      }
      // A first planning grant changes the controls outside this panel. Keep
      // the editors, playback, private writing and any prior findings intact.
      if (result.reviews) {
        template.innerHTML = result.reviews;
        document.querySelector('#clues .clue-header > a')?.replaceWith(template.content.querySelector('#clues form'));
        const writing = document.querySelector('#writing');
        if (!writing.querySelector('form')) writing.append(template.content.querySelector('#writing form'));
        document.dispatchEvent(new Event('review-access'));
      }
      if (result.team) {
        const setup = document.querySelector('[data-team-access]');
        if (setup) setup.outerHTML = result.team;
      }
      if (result.renderAccess) preview.querySelector('[data-next]').innerHTML = result.renderAccess;
      const focused = panel.contains(document.activeElement);
      next.open = panel.open;
      panel.replaceWith(next);
      if (focused) next.querySelector('summary').focus({ preventScroll: true });
      url.searchParams.delete('crewReview');
      url.searchParams.set('crew', result.id);
      history.replaceState(history.state, '', url);
      watch(next);
    } catch {
      if (!operation.signal.aborted) {
        status.textContent = 'Couldn’t reach the crew. Your draft is still here.';
        schedule(5000);
      }
    } finally {
      if (button) button.disabled = false;
    }
  }
  panel.onsubmit = event => {
    event.preventDefault();
    if (trial && (event.target === ask || event.target.hasAttribute('data-reply'))) {
      status.textContent = 'Save or undo this trial before asking about another moment.';
      return;
    }
    update(event.target);
  };
  schedule();
}
watch(document.querySelector('#crew'));
