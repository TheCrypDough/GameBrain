// Keep the two screenings, the creator's scratch notes and any draft verdict
// alive while the creator switches versions or asks for a team discussion.
{
  const panel = document.querySelector('#comparison-verdict');
  const decision = panel.querySelector('[data-decision]');
  const practice = panel.querySelector('[data-pair-practice]');
  const notes = [...panel.querySelectorAll('[data-pass-note]')];
  const labels = ['Original', 'Revision'];
  const status = practice?.querySelector('[role=status]');
  const comparison = location.pathname.split('/').at(-1);
  const base = location.pathname.slice(0, location.pathname.lastIndexOf('/comparisons/'));
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'quiet back-to-passes';
  back.textContent = 'Back to notes';

  function openSide(button, index) {
    const pair = document.querySelector('[data-compare-pair]');
    const play = pair?.querySelector('[data-compare-play]');
    const choose = document.querySelectorAll('[data-outcome-replay] button, [data-hold-player] button, [data-crew-version] button')[index] ??
      (play || pair?.querySelector('video') ? pair.querySelectorAll('.compare-switch button')[index] : null);
    const side = document.querySelectorAll('#comparison-versions .comparison-version')[index];
    const player = side?.querySelector('iframe,video');
    if (!choose && !player) return;
    button.hidden = false;
    button.addEventListener('click', () => {
      if (choose) {
        choose.click();
        if (play && !pair.querySelector('iframe')) play.click();
        (choose.closest('[data-crew-version]') ?? choose).scrollIntoView({ block: 'start' });
        choose.focus({ preventScroll: true });
      } else {
        // With no matching mark the creator chooses the point in the cut.
        side.querySelector('[data-replay]')?.click();
        player.scrollIntoView({ block: 'center' });
        player.focus({ preventScroll: true });
      }
      const container = choose?.closest('#compare-outcomes, [data-compare-pair], .crew-view') ?? player;
      container.after(back);
      back.onclick = () => {
        const active = choose && [...choose.parentElement.querySelectorAll('button')].findIndex(b => b.getAttribute('aria-pressed') === 'true');
        practice.querySelector('details').open = true;
        const target = notes[choose && active >= 0 ? active : index];
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'center' });
      };
    });
  }

  // Adding notes is explicit, never replaces a draft and never truncates it.
  function append(target, text, output) {
    if (!text) {
      output.textContent = 'Write a note first.';
      return;
    }
    const draft = target.value;
    const updated = draft ? draft + '\n\n' + text : text;
    if (draft === text || draft.endsWith('\n\n' + text)) output.textContent = 'Already in your draft.';
    else if (updated.length > target.maxLength) output.textContent = 'Shorten the text first. Your draft is unchanged.';
    else {
      target.value = updated;
      output.textContent = 'Added to your draft. Review it before sending.';
      target.focus();
    }
  }

  if (practice) {
    practice.hidden = false;
    practice.querySelectorAll('[data-try-side]').forEach(openSide);
    const add = practice.querySelector('[data-add-passes]');
    add.addEventListener('click', () => {
      const observations = decision.querySelector('[name=observations]');
      const lines = notes.map((note, i) => note.value.trim() && labels[i] + ' · ' + note.value.trim());
      append(observations, lines.filter(Boolean).join('\n'), status);
    });
  }

  function discuss() {
    const form = decision.querySelector('#revision-discussion form');
    if (!form) return;
    const message = form.elements.message;
    const version = form.elements.revisionId;
    const output = document.createElement('p');
    output.setAttribute('role', 'status');
    form.append(output);
    if (notes.length) {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'quiet';
      const selected = () => notes.find(note => note.dataset.passNote === version.selectedOptions[0]?.dataset.side);
      function update() {
        const note = selected();
        add.hidden = !note?.value.trim();
        add.textContent = 'Copy ' + (note === notes[0] ? 'original' : 'revision') + ' note into message';
      }
      version.addEventListener('change', update);
      for (const note of notes) note.addEventListener('input', update);
      message.closest('label').after(add);
      add.addEventListener('click', () => append(message, selected()?.value.trim(), output));
      update();
    }
    submit(form, output, true, ({ id, mode }) => {
      const canvas = base + '/canvas?comparison=' + comparison + '&revision=' + version.value + '&discussion=' + id + '#lc-chat';
      const ready = mode === 'yolo';
      output.textContent = ready ? 'Queued under Scoped YOLO. ' : 'Draft saved. ';
      for (const [label, href] of [[ready ? 'Open mission' : 'Review draft', base + '/missions/' + id], ['Follow on Canvas', canvas]]) {
        const link = document.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = label + ' ↗';
        output.append(' ', link);
      }
      output.querySelector('a').focus();
    });
  }

  function submit(form, output, planning, complete) {
    let pending = false;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (pending) return;
      pending = true;
      const fields = new URLSearchParams(new FormData(form));
      const headers = { Accept: 'application/json' };
      if (planning) fields.set('intent', 'discuss');
      else headers['X-Comparison-Review'] = comparison;
      const inputs = [...form.elements].filter(input => !input.disabled);
      for (const input of inputs) input.disabled = true;
      if (!planning) practice.querySelector('[data-add-passes]').disabled = true;
      output.textContent = 'Saving…';
      let confirmed = false;
      try {
        const response = await fetch(form.action, { method: 'POST', body: fields, headers, redirect: 'error' });
        if (!response.ok) {
          if (response.status === 409 || response.status === 412) {
            output.textContent = response.status === 412 ? 'The evidence changed. Check the latest results. Your draft is still here.'
              : planning ? 'Check the latest evidence and permissions before asking again.'
              : 'A different verdict is already saved. Your draft is still here.';
            const link = document.createElement('a');
            link.href = location.pathname + '#comparison-verdict';
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = 'Open saved comparison ↗';
            output.append(' ', link);
            return;
          }
          throw new Error();
        }
        complete(await response.json());
        confirmed = true;
      } catch {
        output.textContent = 'Save unconfirmed. Check your Studio connection and retry the same draft.';
      } finally {
        if (!confirmed && form.isConnected) {
          for (const input of inputs) input.disabled = false;
          if (!planning) practice.querySelector('[data-add-passes]').disabled = false;
          pending = false;
        }
      }
    });
  }

  const form = decision.querySelector(':scope > form');
  if (form && practice) {
    submit(form, form.querySelector('[role=status]'), false, result => {
      decision.innerHTML = result.decision;
      const conversation = decision.querySelector('#revision-discussion');
      if (conversation) conversation.open = true;
      if (result.next) document.querySelector('[data-next-revision]').outerHTML = result.next;
      practice.querySelector('[data-add-passes]').remove();
      status.textContent = 'Verdict saved. Your notes stay here until you leave.';
      for (const link of document.querySelectorAll('a[href="#comparison-verdict"]')) link.textContent = 'View verdict';
      const saved = decision.querySelector('[data-recorded]');
      saved.focus({ preventScroll: true });
      saved.scrollIntoView({ block: 'start' });
      discuss();
    });
  } else discuss();
}
