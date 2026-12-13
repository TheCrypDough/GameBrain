const panel = document.querySelector('.preview-progress');
const label = panel.querySelector('[role=status]');
const stages = [...panel.querySelectorAll('[data-state]')];
const play = panel.querySelector('[data-play]');
const finding = panel.querySelector('[data-finding]');

function updateLink(link, prefix, id) {
  if (!id) return;
  link.href = prefix + encodeURIComponent(id);
  link.hidden = false;
}

let delay = 1500;
async function refresh() {
  if (!document.hidden) {
    try {
      const response = await fetch(panel.dataset.monitor, { cache: 'no-store', redirect: 'error' });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.steps.length !== stages.length) throw new Error();
      for (const [index, stage] of stages.entries()) {
        const { state } = result.steps[index];
        stage.textContent = state;
        stage.dataset.state = state;
      }
      if (label.textContent !== result.message) label.textContent = result.message;
      updateLink(play, play.dataset.play, result.revisionId);
      updateLink(finding, finding.dataset.finding, result.findingId);
      if (!result.live) return;
      delay = Math.min(5000, delay + 250);
    } catch {
      label.textContent = 'Could not reach Studio. Retrying…';
      delay = 8000;
    }
  }
  setTimeout(refresh, delay);
}
setTimeout(refresh, delay);
