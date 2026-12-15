// A rehearsal lasts for this page only. Links and text come from the saved
// revision outside the sandbox. Playback never saves a note or a QA verdict.
const guide = document.querySelector('[data-practice]');
const frame = document.querySelector('iframe.web-player');
const routes = Array.from(guide.querySelectorAll('[data-path]'));
const link = row => row.querySelector('a');
const played = new Set();
const note = guide.querySelector('[data-note]');

window.addEventListener('message', event => {
  if (event.source !== frame.contentWindow || event.origin !== 'null' || event.data?.type !== 'gamebrain:film-path') return;
  const row = routes.find(route => route.dataset.path === event.data.key);
  if (!row) return;
  played.add(row);
  row.querySelector('span').hidden = false;
  guide.querySelector('[data-count]').textContent = played.size + ' of ' + routes.length + ' tried';
  guide.querySelector('[data-result]').textContent = row.dataset.resultLabel;
  note.href = link(row).href;
  note.hidden = false;
  const remaining = routes.filter(route => !played.has(route));
  const next = remaining.find(route => route.dataset.from === row.dataset.to) ?? remaining[0];
  guide.querySelector('[data-next]').textContent = next
    ? 'Next, in ' + next.querySelector('b').textContent + ' · ' + link(next).textContent
    : 'You tried every path. Which choice had the clearest consequence?';
});
