const invite = document.querySelector('[data-invite]');
if (invite && matchMedia('(min-width: 761px)').matches) invite.open = true;
const mode = invite?.querySelector('[name=mode]');
if (mode) {
  const label = () => {
    mode.form.querySelector('button').textContent = mode.value === 'yolo'
      ? 'Allow planning and run now' : 'Allow planning and draft discussion';
  };
  mode.addEventListener('change', label);
  label();
}

// A suggestion stays editable. Moving it into the note never sends a request.
function offerSuggestions() {
  const note = invite?.querySelector('[name=emphasis]');
  if (!note) return;
  for (const goal of document.querySelectorAll('.idea-earlier [data-suggestion]')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet';
    button.textContent = 'Add to my note';
    button.addEventListener('click', () => {
      const next = note.value ? note.value + '\n' + goal.textContent : goal.textContent;
      if (next.length > note.maxLength) {
        button.textContent = 'Shorten your note to fit this idea';
        return;
      }
      note.value = next;
      invite.open = true;
      note.focus();
    });
    goal.parentElement.append(button);
    goal.removeAttribute('data-suggestion');
  }
}
offerSuggestions();

// Keep an unsent note in its own tab. Never persist or copy it to a different crew.
for (const link of document.querySelectorAll('[data-switch]')) {
  const keepNote = () => {
    link.target = invite?.querySelector('[name=emphasis]')?.value ? '_blank' : '_self';
    link.rel = 'noopener';
  };
  link.addEventListener(link.tagName === 'FORM' ? 'submit' : 'click', keepNote);
}

// Only refresh the report. The creator may be typing, reading a reply or choosing a format.
for (const node of document.querySelectorAll('[data-meeting][data-live]')) {
  const url = new URL(location.pathname, location.origin);
  const view = new URLSearchParams(location.search).get('view');
  if (view) url.searchParams.set('view', view);
  url.searchParams.set('progress', node.dataset.meeting);
  let last;
  async function check() {
    if (!document.hidden) {
      try {
        const response = await fetch(url, { redirect: 'error', cache: 'no-store' });
        if (!response.ok) return;
        const { html, live } = await response.json();
        if (last !== html) {
          const history = node.querySelector('[data-history]');
          const focus = document.activeElement;
          const restore = focus === history.querySelector('summary') ? '[data-history] summary' :
            node.contains(focus) ? '[data-mission]' : null;
          const expanded = history.open;
          node.innerHTML = html;
          offerSuggestions();
          node.querySelector('[data-history]').open = expanded;
          if (restore) node.querySelector(restore).focus({ preventScroll: true });
          last = html;
        }
        if (!live) return;
      } catch {
        // A manual refresh link stays available after a lost connection or expired session.
        return;
      }
    }
    setTimeout(check, 2500);
  }
  setTimeout(check, 1500);
}
