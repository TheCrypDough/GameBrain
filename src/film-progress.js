for (const panel of document.querySelectorAll('[data-film-progress]')) {
  const label = panel.querySelector('[role=status]');
  const meter = panel.querySelector('progress');
  async function update() {
    if (!document.hidden) {
      try {
        const response = await fetch(panel.dataset.filmProgress, { cache: 'no-store', redirect: 'error' });
        if (!response.ok) throw new Error();
        const { state, completed, total } = await response.json();
        if (!['queued', 'sending', 'starting', 'running'].includes(state)) {
          if (state === 'completed') {
            meter.value = total;
            label.textContent = 'Film ready.';
            panel.querySelector('a').textContent = 'Open finished mission';
          } else label.textContent = 'Render stopped. Refresh the mission for details.';
          return;
        }
        meter.value = completed;
        label.textContent = completed === total ? 'Preparing the stereo MP4…'
          : `${completed} of ${total} frames verified · ${state}`;
      } catch {
        label.textContent = 'Progress unavailable. Refresh the mission to reconnect.';
        return;
      }
    }
    setTimeout(update, 8000);
  }
  update();
}
