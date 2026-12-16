// The practice check stays in this tab until the creator chooses to add
// their observation to the editable brief and submits the crew request.
function setUpIconCheck(studio) {
  const dialog = studio?.querySelector('.icon-test');
  if (!dialog?.showModal) return;
  const { size, target, url } = dialog.dataset;
  const goals = JSON.parse(dialog.dataset.goals);
  const brief = studio.querySelector('[name=goal]');
  const grid = dialog.querySelector('[data-icon-grid]');
  const result = dialog.querySelector('[data-icon-result]');
  const next = dialog.querySelector('[data-icon-next]');
  const note = dialog.querySelector('[data-note]');
  const start = studio.querySelector('[data-icon-start]');
  const surface = dialog.querySelector('[data-surface]');
  const title = studio.querySelector('.icon-current h2').textContent;
  let observation = '';
  let light = false;
  function shuffle(list) {
    for (let n = list.length; n > 1; n--) {
      const other = Math.floor(Math.random() * n);
      [list[n - 1], list[other]] = [list[other], list[n - 1]];
    }
    return list;
  }
  function begin() {
    next.hidden = true;
    result.textContent = '';
    observation = '';
    const others = shuffle(Object.keys(goals).filter(key => key !== target)).slice(0, 3);
    grid.replaceChildren();
    for (const key of shuffle([target, ...others])) {
      const picture = new URL(url, location.href);
      picture.searchParams.set('symbol', key);
      picture.searchParams.set('size', size);
      const button = document.createElement('button');
      button.type = 'button';
      const img = new Image(Number(size), Number(size));
      img.alt = key === 'case' ? 'Suitcase' : key[0].toUpperCase() + key.slice(1);
      button.append(img);
      grid.append(button);
      button.disabled = true;
      img.onload = () => {
        if (grid.contains(button) && [...grid.querySelectorAll('img')].every(image => image.naturalWidth)) {
          for (const choice of grid.children) choice.disabled = false;
        }
      };
      img.onerror = () => {
        if (grid.contains(button)) result.textContent = 'A symbol failed to load. Close this check and refresh the workshop.';
      };
      img.src = picture.href;
      button.onclick = () => {
        if (observation) return;
        const answer = key === target ? 'I chose the intended symbol.' : 'I chose ' + img.alt + ' instead.';
        observation = title + ' at ' + size + ' px on ' + (light ? 'light' : 'dark') + ' · ' + goals[target] + '. ' + answer;
        result.textContent = (key === target ? 'You found it.' : 'You chose ' + img.alt + '.') +
          ' The intended symbol is marked. Was it the shape, color or placement that guided you?';
        for (const choice of grid.children) {
          choice.setAttribute('aria-disabled', 'true');
          if (choice.dataset.answer === target) {
            choice.classList.add('is-answer');
            choice.setAttribute('aria-label', choice.firstChild.alt + ' · Intended action');
          }
        }
        next.hidden = false;
        note.hidden = !brief;
      };
      button.dataset.answer = key;
    }
  }
  start.hidden = false;
  start.onclick = () => {
    begin();
    dialog.showModal();
  };
  surface.onclick = () => {
    light = !light;
    grid.classList.toggle('icon-light', light);
    grid.classList.toggle('icon-dark', !light);
    surface.textContent = light ? 'Switch to dark' : 'Switch to light';
  };
  dialog.querySelector('[data-repeat]').onclick = () => {
    begin();
    surface.focus();
  };
  dialog.querySelector('[data-icon-done]').onclick = () => dialog.close();
  note.onclick = () => {
    const updated = [brief.value.trim(), observation].filter(Boolean).join('\n');
    if (updated.length > brief.maxLength) {
      result.textContent = 'No text changed. Shorten the brief to fit your note. ' + observation;
      return;
    }
    brief.value = updated;
    dialog.close();
    brief.focus();
    brief.setSelectionRange(updated.length, updated.length);
  };
}

// Palette changes use only design IDs. Keep the unsent brief in its original
// form, out of URLs, requests, local storage and browser history.
(() => {
  const studio = document.querySelector('.icon-workshop');
  if (!studio) return;
  setUpIconCheck(studio);
  const feedback = document.createElement('p');
  feedback.dataset.iconError = '';
  feedback.setAttribute('role', 'status');
  studio.querySelector('.stage-heading').append(feedback);
  let request;
  let displayed = location.href;
  async function preview(url, push) {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    feedback.textContent = '';
    studio.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(url, { signal: controller.signal, redirect: 'error' });
      if (!response.ok) throw new Error();
      const next = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (controller.signal.aborted) return;
      const sections = ['.icon-current', '.icon-save', '.icon-custom', '.icon-team']
        .map(selector => [studio.querySelector(selector), next.querySelector(selector)]);
      if (sections.some(([a, b]) => Boolean(a) !== Boolean(b)) || !sections[0][1]) throw new Error();
      const size = studio.querySelector('.icon-save select').value;
      for (const [old, replacement] of sections) if (old) old.replaceWith(replacement);
      studio.querySelector('.icon-save select').value = size;
      setUpIconCheck(studio);
      if (push) history.pushState(null, '', url);
      displayed = url;
      if (!studio.querySelector('.icon-brief')?.contains(document.activeElement)) {
        const heading = studio.querySelector('.icon-current > h2');
        heading.focus({ preventScroll: true });
        heading.scrollIntoView({ block: 'nearest' });
      }
    } catch {
      if (controller.signal.aborted) return;
      if (!push) history.replaceState(null, '', displayed);
      feedback.textContent = 'The preview could not load. Your draft is still here. Check the Studio connection and try again.';
      feedback.scrollIntoView({ block: 'nearest' });
    } finally {
      if (request === controller) {
        studio.removeAttribute('aria-busy');
        request = null;
      }
    }
  }
  studio.addEventListener('click', event => {
    const link = event.target.closest('.icon-pair a, .icon-options a');
    if (!link || event.button !== 0 || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey ||
        link.origin !== location.origin || link.pathname !== location.pathname) return;
    event.preventDefault();
    if (link.href !== displayed || studio.hasAttribute('aria-busy')) preview(link.href, true);
  });
  window.addEventListener('popstate', () => {
    if (location.href === displayed) request?.abort();
    else preview(location.href, false);
  });
})();
