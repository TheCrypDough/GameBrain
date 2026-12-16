const panel = document.querySelector('.preview-progress');
let label = panel.querySelector('[role=status]');
const production = panel.hasAttribute('data-production');
const stages = [...panel.querySelectorAll('[data-state]')];
const play = panel.querySelector('[data-play]');
const finding = panel.querySelector('[data-finding]');
const cards = [...document.querySelectorAll('.mission-steps > li')];

// Fetch the full reports once, after polling ends. Keep any already completed card
// and its forms intact, including an in-progress request for another preview.
async function finishReports() {
  const response = await fetch(location.pathname, { cache: 'no-store', redirect: 'error' });
  if (!response.ok) throw new Error();
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  const scene = page.querySelector('.preview-progress [data-add-scene]');
  if (scene && !panel.querySelector('[data-add-scene]')) play.before(scene);
  const list = document.querySelector('.mission-steps');
  for (const report of page.querySelectorAll('.mission-steps > li')) {
    if (!document.getElementById(report.id)) list.append(report);
  }
  for (const card of cards) {
    const report = page.getElementById(card.id);
    if (!report || !card.hasAttribute('data-awaiting-report')) continue;
    const focused = document.activeElement;
    let restore;
    for (const summary of card.querySelectorAll('details > summary')) {
      const next = [...report.querySelectorAll('details > summary')].find(item => item.textContent === summary.textContent);
      if (!next) continue;
      next.parentElement.open = summary.parentElement.open;
      if (summary === focused) restore = next;
    }
    if (card.contains(focused) && focused.matches('a[href]')) {
      restore = [...report.querySelectorAll('a[href]')].find(link => link.getAttribute('href') === focused.getAttribute('href'));
    }
    card.replaceWith(report);
    restore?.focus({ preventScroll: true });
  }
  const history = page.querySelector('#repairs');
  if (production && history) {
    const prior = document.querySelector('#repairs');
    if (prior) prior.replaceWith(history);
    else panel.after(history);
  }
  const authority = page.querySelector('[data-preview-authority]');
  if (authority) document.querySelector('[data-preview-authority]')?.replaceWith(authority);
  const result = page.querySelector('[data-direction-result] a');
  const previous = document.querySelector('[data-direction-result] a');
  if (result && previous && result.getAttribute('href') !== previous.getAttribute('href')) {
    const focused = previous === document.activeElement;
    previous.replaceWith(result);
    if (focused) result.focus({ preventScroll: true });
  }
}

function updateLink(link, prefix, id) {
  if (!id) return;
  link.href = prefix + encodeURIComponent(id);
  link.hidden = false;
}

function enableShotReplay() {
  const video = panel.querySelector('video');
  for (const button of panel.querySelectorAll('[data-review-at]')) {
    button.hidden = false;
    button.addEventListener('click', async () => {
      try {
        video.currentTime = Math.max(0, Number(button.dataset.reviewAt) / 1000 - 0.5);
        video.scrollIntoView({ block: 'nearest' });
        await video.play();
      } catch (error) {
        if (error.name !== 'AbortError') label.textContent = 'Use the player controls to replay this cut.';
      }
    });
  }
}

let delay = 1500;
let retries = 0;
async function refresh() {
  if (!document.hidden) {
    try {
      const response = await fetch(panel.dataset.monitor, { cache: 'no-store', redirect: 'error' });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.steps.length < stages.length) throw new Error();
      for (const step of result.steps.slice(stages.length)) {
        const row = document.createElement('li');
        const name = document.createElement('span');
        const state = document.createElement('b');
        name.textContent = step.specialist;
        row.append(name, state);
        panel.querySelector('ol').append(row);
        stages.push(state);
      }
      for (const [index, stage] of stages.entries()) {
        const { state } = result.steps[index];
        stage.textContent = state;
        stage.dataset.state = state;
        const header = cards[index]?.querySelector(':scope > header > .type');
        if (header) header.textContent = state[0].toUpperCase() + state.slice(1);
      }
      if (production && !result.live) {
        const inside = panel.contains(document.activeElement);
        panel.removeAttribute('data-live');
        panel.innerHTML = result.html;
        label = panel.querySelector('[role=status]');
        enableShotReplay();
        if (inside) {
          label.tabIndex = -1;
          label.focus({ preventScroll: true });
        }
      } else if (label.textContent !== result.message) label.textContent = result.message;
      if (production && result.live) {
        const advice = panel.querySelector('[data-advice]');
        if (advice.innerHTML !== result.advice) advice.innerHTML = result.advice;
      } else if (!production) {
        updateLink(play, play.dataset.play, result.revisionId);
        updateLink(finding, finding.dataset.finding, result.findingId);
      }
      if (!result.live) {
        await finishReports().catch(() => { label.textContent += ' · Refresh task reports for details.'; });
        return;
      }
      retries = 0;
      delay = Math.min(5000, delay + 250);
    } catch {
      if (++retries > 3) {
        label.textContent = 'Could not reach Studio. Refresh task reports to reconnect.';
        return;
      }
      label.textContent = 'Could not reach Studio. Retrying…';
      delay = 8000;
    }
  }
  setTimeout(refresh, delay);
}
if (production) enableShotReplay();
if (!production || panel.hasAttribute('data-live')) setTimeout(refresh, delay);
