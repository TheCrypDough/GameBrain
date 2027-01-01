import {exercises, guideLimit, indexStudies, readGuide} from './field-guide.mjs';

function timestamp(time) {
  return Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0');
}

function sourcePoint(id, [time, note]) {
  const item = document.createElement('li');
  const link = document.createElement('a');
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.href = 'https://www.youtube.com/watch?v=' + id + '&t=' + time + 's';
  link.textContent = timestamp(time) + ' ↗';
  link.setAttribute('aria-label', 'Watch on YouTube at ' + timestamp(time) + ' in a new tab');
  item.append(link, document.createTextNode(note));
  return item;
}

export function createFieldGuide(root, {limit, withTeam, prepare}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'lc-guide';
  dialog.setAttribute('aria-labelledby', 'lc-guide-title');
  dialog.innerHTML = `
    <header><h2 id="lc-guide-title">Field guide</h2>
      <button class="quiet" type="button" data-exit>Close</button></header>
    <div class="lc-guide-body">
      <div class="lc-guide-library">
        <label>Find a lesson
          <input type="search" autofocus autocomplete="off" maxlength="120" placeholder="Try cartoon, sound or Blender">
        </label>
        <p data-count-guide role="status"></p>
        <div data-entries role="toolbar" aria-label="Lessons" aria-orientation="vertical"></div>
        <details data-files>
          <summary>Your playlist guide</summary>
          <p>Choose a GameBrain field guide HTML file. It stays in this tab until you remove it or reload.</p>
          <button type="button" class="quiet" data-browse>Open guide file</button>
          <input type="file" hidden accept=".html,text/html" aria-label="Field guide file">
          <button type="button" class="quiet" data-unload hidden>Remove from tab</button>
          <p data-load role="status"></p>
        </details>
      </div>
      <section aria-label="Selected lesson" data-lesson>
        <p data-source-label></p>
        <h3 tabindex="-1" dir="auto"></h3>
        <p data-why dir="auto"></p>
        <p class="lc-guide-try" dir="auto"></p>
        <details data-watch>
          <summary></summary><p dir="auto"></p><ol></ol>
        </details>
        <p data-roles></p>
        <label>Question for this project
          <textarea rows="4" dir="auto" spellcheck="true" autocomplete="off"></textarea>
        </label>
        <p data-privacy></p>
        <button type="button" class="action" data-prepare></button>
        <p data-problem role="alert"></p>
      </section>
    </div>`;
  root.append(dialog);
  const get = key => dialog.querySelector(key);
  const search = get('[type=search]');
  const results = get('[data-entries]');
  const draft = get('textarea');
  draft.maxLength = limit;
  const panel = get('[data-lesson]');
  const title = get('h3');
  const watch = get('[data-watch]');
  const file = get('[type=file]');
  const loading = get('[data-load]');
  const error = get('[data-problem]');
  const browse = get('[data-browse]');
  const clear = get('[data-unload]');
  const drafts = new WeakMap();
  const starters = [...exercises];
  if (root.dataset.medium === 'film') starters.unshift(starters.splice(1, 1)[0]);
  let active, library = [], find = indexStudies(starters);

  function select(row, focus = false) {
    active = row;
    panel.hidden = !row;
    error.textContent = '';
    for (const item of results.children) {
      const chosen = item.row === row;
      item.tabIndex = chosen ? 0 : -1;
      item.setAttribute('aria-pressed', String(chosen));
    }
    if (!row) return;
    get('[data-source-label]').textContent = row.n
      ? '#' + row.n + ' · ' + row.channel + ' · ' + row.length
      : 'Studio exercise';
    title.textContent = row.title;
    get('[data-why]').textContent = row.technique;
    get('.lc-guide-try').textContent = row.application;
    watch.open = false;
    watch.hidden = !row.id;
    get('[data-watch] summary').textContent = row.moments.length + ' moments on YouTube';
    get('[data-watch] p').textContent = row.caution ?? '';
    get('[data-watch] ol').replaceChildren();
    get('[data-roles]').textContent = 'Suggested crew · ' + row.names.join(' + ');
    draft.value = drafts.get(row) ?? row.draft;
    updateRecipients();
    if (focus) title.focus();
  }
  function updateRecipients(){
    get('[data-privacy]').textContent = withTeam
      ? 'Check the words and recipients before sending. The guide file stays here.'
      : 'This fills an empty Canvas draft. Set up team chat to ask specialists.';
    get('[data-prepare]').textContent = withTeam ? 'Draft and review crew' : 'Move draft to Canvas';
  }
  dialog.addEventListener('canvas-team',({detail})=>{
    withTeam=true;
    limit=draft.maxLength=Math.min(limit,detail.limit);
    updateRecipients();
  });
  watch.ontoggle = () => {
    const list = get('[data-watch] ol');
    if (watch.open && active?.id && !list.childElementCount)
      list.replaceChildren(...active.moments.map(point => sourcePoint(active.id, point)));
  };
  function render() {
    const rows = find(search.value);
    get('[data-count-guide]').textContent = rows.length
      ? rows.length + (rows.length === 1 ? ' lesson' : ' lessons') + (search.value ? ' found' : '')
      : 'No matches. Try another craft or clear the search.';
    results.replaceChildren(...rows.map(row => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dir = 'auto';
      button.row = row;
      button.textContent = row.n ? '#' + row.n + '  ' + row.title : row.title;
      button.onclick = () => select(row, true);
      return button;
    }));
    results.scrollTop = 0;
    select(rows[0]);
  }
  function use(rows) {
    library = rows;
    find = indexStudies([...library, ...starters]);
    search.value = '';
    const count = rows.length + (rows.length === 1 ? ' study' : ' studies');
    get('[data-files] summary').textContent = rows.length ? 'Playlist guide · ' + count : 'Your playlist guide';
    get('[data-files]').open = false;
    clear.hidden = !rows.length;
    browse.hidden = !!rows.length;
    render();
    loading.textContent = rows.length ? count + ' added to this tab.' : 'Removed from this tab.';
    search.focus();
  }
  search.oninput = render;
  search.onkeydown = event => {
    if (event.isComposing || !active) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      title.focus();
    }
  };
  // One tab stop even in a long library. Enter moves from the result to
  // its instructions, while arrow keys let a reader scan without jumping.
  results.onkeydown = event => {
    const entries = [...results.children];
    const index = entries.indexOf(event.target);
    if (index < 0) return;
    const next = {ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: entries.length - 1};
    if (!Object.hasOwn(next, event.key)) return;
    event.preventDefault();
    const button = entries[next[event.key]];
    if (button) {
      select(button.row);
      button.focus();
    }
  };
  draft.oninput = () => {
    drafts.set(active, draft.value);
    error.textContent = '';
  };
  browse.onclick = () => file.click();
  file.onchange = async () => {
    const source = file.files[0];
    file.value = '';
    if (!source || browse.disabled) return;
    if (source.size > guideLimit) {
      loading.textContent = 'Choose a guide under 2 MiB.';
      return;
    }
    browse.disabled = true;
    loading.textContent = 'Reading on this device…';
    try {
      use(readGuide(await source.text()));
    } catch {
      loading.textContent = 'Choose an intact GameBrain playlist field guide HTML file. The current lessons are unchanged.';
    } finally {
      browse.disabled = false;
    }
  };
  clear.onclick = () => use([]);
  get('[data-exit]').onclick = () => dialog.close();
  get('[data-prepare]').onclick = () => {
    const question = draft.value.trim();
    if (!question || question.length > limit) {
      error.textContent = 'Use 1 to ' + limit + ' characters for the question.';
      draft.focus();
      return;
    }
    error.textContent = prepare(active.names, question, () => dialog.close()) ?? '';
  };
  render();
  return dialog;
}
