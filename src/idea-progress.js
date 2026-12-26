const invite = document.querySelector('[data-invite]');
if (invite && matchMedia('(min-width: 761px)').matches) invite.open = true;
function labelMode(){
  const mode = invite?.querySelector('[name=mode]');
  if(!mode||mode.form.elements.checkModels)return;
  const label = () => {
    mode.form.querySelector('button').textContent = mode.value === 'yolo'
      ? 'Allow planning and run now' : 'Allow planning and draft discussion';
  };
  mode.addEventListener('change', label);
  label();
}
labelMode();

// A suggestion stays editable. Moving it into the note never sends a request.
function offerSuggestions() {
  const note = invite?.isConnected && invite.querySelector('[name=emphasis]');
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

for (const node of document.querySelectorAll('[data-meeting], [data-plan]')) watchReport(node);

// The creator can fill out the format and credits before inviting the leads.
// Use the normal authenticated redirect, keeping the unsent fields in this tab.
if (invite && document.querySelector('.idea-format')) {
  const form = invite.querySelector('form');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('button');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const response = await fetch(form.action, { method: 'POST', body: new URLSearchParams(new FormData(form)) });
      if ((!response.ok&&response.status!==409) || new URL(response.url).pathname !== location.pathname) throw new Error();
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const discussion = page.querySelector('#idea-discussion');
      if(response.status===409){
        const updated=discussion?.querySelector('[data-invite]');
        const notice=updated?.querySelector('[role=alert]');
        if(!updated||!notice||!page.querySelector('.idea-format'))throw new Error();
        // Leave the format, credits and even keystrokes during the request intact.
        updated.querySelector('[name=emphasis]').value=form.elements.emphasis.value;
        const before=form.elements.mode,after=updated.querySelector('[name=mode]');
        if(before&&after)after.value=before.value;
        const incoming=updated.querySelector('form');
        form.replaceChildren(...incoming.childNodes);
        const roster=invite.querySelector('details');
        const replacement=updated.querySelector('details');
        replacement.open=roster.open;
        roster.replaceWith(replacement);
        labelMode();
        notice.tabIndex=-1;
        notice.focus();
        return;
      }
      const node = discussion?.querySelector('[data-meeting]');
      if (!node || !page.querySelector('.idea-format')) throw new Error();
      const inside = form.contains(document.activeElement) || document.activeElement === document.body;
      document.querySelector('.idea-room > nav').replaceWith(page.querySelector('.idea-room > nav'));
      document.querySelector('#idea-discussion').replaceWith(discussion);
      watchReport(node);
      if (inside) {
        const heading = discussion.querySelector('h2');
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
        discussion.scrollIntoView();
      }
    } catch {
      const error = document.createElement('p');
      error.setAttribute('role', 'alert');
      error.textContent = 'Could not confirm the invitation. Check the project before sending again.';
      form.append(error);
    }
  });
}

// Each discussion or chosen plan owns its report. Leave the direction form,
// sister crew, other plans and any unsent note alone while work runs.
function watchReport(node) {
  const url = new URL(location.pathname, location.origin);
  const view = new URLSearchParams(location.search).get('view');
  if (view) url.searchParams.set('view', view);
  url.searchParams.set('progress', node.dataset.meeting || node.dataset.plan);
  let last, timer, generation = 0;
  function schedule(delay) {
    timer = setTimeout(check, delay);
  }
  function render({ html, live }) {
    if (last === html) return;
    const history = node.querySelector('[data-history]');
    const focus = document.activeElement;
    const reading = history && focus === history.querySelector('summary');
    const inside = node.contains(focus);
    const usingControl = focus.closest('[data-control]');
    const expanded = history?.open;
    node.innerHTML = html;
    node.toggleAttribute('data-live', live);
    offerSuggestions();
    if (expanded) node.querySelector('[data-history]').open = true;
    if (inside) {
      const target = (reading && node.querySelector('[data-history] summary')) ||
        (usingControl && node.querySelector('[data-control] button')) ||
        node.querySelector('[role=status], h3, [data-mission], a.action');
      if (target) {
        if (target.tabIndex < 0) target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    }
    last = html;
  }
  async function check() {
    const token = generation;
    if (!document.hidden) {
      try {
        const response = await fetch(url, { redirect: 'error', cache: 'no-store' });
        if (!response.ok) return;
        const report = await response.json();
        if (token !== generation) return;
        render(report);
        if (!report.live) return;
      } catch {
        // The manual refresh link stays available after a lost connection.
        return;
      }
    }
    schedule(2500);
  }
  if (node.hasAttribute('data-live')) schedule(1500);

  node.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.matches('[data-control]')) return;
    event.preventDefault();
    if (form.hasAttribute('aria-busy') || form.querySelector('button').disabled) return;
    // A pending poll cannot restore a previous state over a pause or resume.
    generation++;
    clearTimeout(timer);
    form.setAttribute('aria-busy', 'true');
    form.querySelector('button').setAttribute('aria-disabled', 'true');
    try {
      const response = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)), redirect: 'error' });
      if (!response.ok) throw new Error();
      const report = await response.json();
      render(report);
      if (report.live) schedule(1500);
    } catch {
      // The host may already have accepted this change. Never retry a POST.
      form.removeAttribute('aria-busy');
      form.querySelector('button').disabled = true;
      form.querySelector('[role=alert]').textContent = 'Could not confirm the change. Open the mission to check its status.';
    }
  });
}
