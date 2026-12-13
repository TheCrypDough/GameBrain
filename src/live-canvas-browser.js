const root = document.querySelector('.lc');
const find = selector => root.querySelector(selector);
const posts = find('[data-posts]');
const unread = find('[data-unread]');
const state = find('[data-state]');
const result = find('[data-result]');
const latest = find('[data-latest]');
const working = find('[data-working]');
const compose = find('[data-compose]');
const capture = find('[data-capture-form]');
const feedback = find('[data-player-status]');
const player = find('iframe.web-player');
const video = find('video.review-video');
const mark = find('[data-mark]');
const base = root.dataset.project;

function scrollToEnd() {
  posts.scrollTop = posts.scrollHeight;
  unread.hidden = true;
}
function atEnd() {
  return posts.scrollHeight - posts.scrollTop - posts.clientHeight < 30;
}
scrollToEnd();
posts.addEventListener('scroll', () => { if (atEnd()) unread.hidden = true; });
unread.addEventListener('click', scrollToEnd);

// Keep the focused controls and current reading position across a rolling page
// of posts. No feed refresh remounts the player, capture form or composer.
function updatePosts(html, own) {
  const bottom = own || atEnd();
  const top = posts.getBoundingClientRect().top;
  const anchor = Array.from(posts.children).find(el => el.getBoundingClientRect().bottom > top);
  const before = anchor?.getBoundingClientRect().top;
  const template = document.createElement('template');
  template.innerHTML = html;
  const current = new Map(Array.from(posts.children, li => [li.dataset.post, li]));
  const rows = Array.from(template.content.children, li => {
    const old = current.get(li.dataset.post);
    // Keep the comparison open as new replies or a linked draft arrive.
    for (const item of old?.querySelectorAll('details[data-option][open]') ?? []) {
      const next = li.querySelector(`details[data-option="${item.dataset.option}"]`);
      if (next) next.open = true;
    }
    return old?.outerHTML === li.outerHTML ? old : li;
  });
  for (const item of current.values()) if (!rows.includes(item)) item.remove();
  rows.forEach((item, i) => {
    if (posts.children[i] !== item) posts.insertBefore(item, posts.children[i] ?? null);
  });
  if (bottom) scrollToEnd();
  else {
    if (anchor?.isConnected) posts.scrollTop += anchor.getBoundingClientRect().top - before;
    unread.hidden = atEnd();
  }
}

let previous, tag, running, timer;
async function refresh(own = false) {
  clearTimeout(timer);
  if (running) {
    if (!own) return;
    await running;
    return refresh(true);
  }
  if (document.hidden && !own) return;
  running = (async () => {
    const src = player?.getAttribute('src');
    const response = await fetch(base + '/canvas/feed', {
      headers: { Accept: 'application/json', ...(tag && { 'If-None-Match': tag }),
        ...(working && { 'X-Canvas-Revision': root.dataset.revision }),
        ...(src && { 'X-Canvas-Screening': src.split('/')[2] }) },
      redirect: 'error', signal: AbortSignal.timeout(12000)
    });
    if (src && src === player.getAttribute('src') && response.headers.has('X-Canvas-Expired')) {
      notice(feedback, 'The private player expired. Restart to open this build again.');
    }
    if (response.status !== 304) {
      if (!response.ok) throw new Error();
      const feed = await response.json();
      if (feed.posts !== previous?.posts) updatePosts(feed.posts, own);
      if (feed.queue !== previous?.queue) find('[data-queue]').innerHTML = feed.queue;
      if (working && feed.versionKey !== working.firstElementChild?.dataset.versionKey) {
        working.innerHTML = feed.working;
        const status = find('[data-working-status]');
        if (status.dataset.saved && status.dataset.saved !== feed.versionKey) status.textContent = '';
      }
      const versions = find('select[name="revision"]');
      if (feed.latest && versions && versions.options[0].value !== feed.latest.id) {
        const choice = versions.value;
        versions.options[0].text = versions.options[0].text.replace(/^Latest · /u, '');
        const { id, label } = feed.latest;
        versions.prepend(new Option(`Latest · ${label} · ${id.slice(0, 7)}`, id));
        versions.value = choice;
      }
      latest.hidden = !feed.latest || feed.latest.id === root.dataset.revision;
      if (!latest.hidden) {
        latest.href = base + '/canvas?revision=' + encodeURIComponent(feed.latest.id);
        latest.textContent = 'Open latest · ' + feed.latest.label;
        const first = find('[data-first]');
        if (first) {
          find('[data-empty]').hidden = true;
          first.hidden = false;
          first.href = latest.href;
          first.textContent = 'Open ' + feed.latest.label;
        }
      }
      previous = feed;
      tag = response.headers.get('ETag');
    }
    if (own) scrollToEnd();
    state.textContent = 'Live';
  })().catch(() => { state.textContent = 'Updates paused · Check connection or sign in'; });
  await running;
  running = undefined;
  if (!document.hidden) timer = setTimeout(refresh, 4000);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(timer);
  else refresh();
});
window.addEventListener('online', () => refresh());
refresh();

function notice(node, text, path, label) {
  node.textContent = text;
  if (path) {
    const link = document.createElement('a');
    link.href = base + path;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = label;
    node.append(' ', link);
  }
}

root.addEventListener('submit', async event => {
  const form = event.target;
  const finding = form === capture;
  const brief = form === compose;
  const version = form.matches('[data-working-choice]');
  const proposal = form.matches('[data-proposal]');
  if (!finding && !brief && !version && !proposal && !form.matches('[data-leads]')) return;
  event.preventDefault();
  if (form.getAttribute('aria-busy') === 'true') return;
  const output = version ? find('[data-working-status]') : finding ? feedback : result;
  if (finding && find('[data-capture]')?.disabled) {
    notice(output, 'Wait for the requested frame before saving.');
    return;
  }
  const fields = new FormData(form, event.submitter);
  const controls = Array.from(form.elements).filter(el => !el.disabled);
  form.setAttribute('aria-busy', 'true');
  controls.forEach(el => { el.disabled = true; });
  notice(output, 'Saving…');
  try {
    const response = await fetch(form.action, {
      method: 'POST', headers: { Accept: 'application/json' }, redirect: 'error',
      body: finding ? fields : new URLSearchParams(fields), signal: AbortSignal.timeout(45000)
    });
    const data = await response.json();
    if (!response.ok) {
      notice(output, data.error || 'Could not save this change.');
      if (version) refresh();
      return;
    }
    if (brief || finding) {
      form.reset();
      form.elements.id.value = data.nextId;
    }
    if (brief) {
      if (mark) clearMark();
      if (fields.get('standalone') === 'yes') notice(output, 'New brief saved.', '/prototype/' + data.id, 'Build prototype ↗');
      else if (data.revise) notice(output, 'Note saved.', '/prototype/' + data.id, 'Revise this game ↗');
      else notice(output, 'Posted to the project conversation.');
    } else if (version) {
      output.dataset.saved = data.key;
      notice(output, data.pinned ? 'Working version saved.' : 'Canvas will follow the newest revision.');
      if (running) await running;
    } else if (finding) {
      notice(output, 'Finding saved.', '/workbench/' + data.id, 'Open finding ↗');
    } else if (proposal) {
      notice(output, data.existing ? 'This option already has a mission.' : 'Mission drafted for review.', '/missions/' + data.id, 'Open mission ↗');
      if (running) await running;
    } else {
      const ready = data.mode === 'yolo';
      notice(output, ready ? 'Queued under Scoped YOLO.' : 'Mission drafted.', '/missions/' + data.id,
        ready ? 'Open mission ↗' : 'Review mission ↗');
    }
    refresh(brief);
  } catch {
    notice(output, 'Save unconfirmed. Check your connection and project history before retrying.');
  } finally {
    controls.forEach(el => { el.disabled = false; });
    form.removeAttribute('aria-busy');
    if (brief) compose.elements.brief.focus({ preventScroll: true });
  }
});

function clearMark() {
  compose.elements.positionMs.value = '';
  mark.textContent = 'Mark time';
}
if (video) {
  const seek = () => {
    if (!video.dataset.seek) return;
    const time = Number(video.dataset.seek) / 1000;
    if (time > video.duration + .001) notice(feedback, 'This note is beyond the end of the footage.');
    else video.currentTime = time;
  };
  if (video.readyState) seek();
  else video.addEventListener('loadedmetadata', seek, { once: true });
  video.addEventListener('error', () => notice(feedback, 'Could not load the saved video. Check its source on the revision.'));
  mark.addEventListener('click', () => {
    if (compose.elements.positionMs.value) return clearMark();
    if (!video.readyState || video.seeking) return notice(result, 'Wait for the video position to load.');
    video.pause();
    const ms = Math.round(video.currentTime * 1000);
    compose.elements.positionMs.value = ms;
    mark.textContent = 'Clear ' + (ms / 1000).toFixed(3) + ' s';
    compose.elements.brief.focus();
  });
}
if (player) {
  const restart = find('[data-restart]');
  restart.addEventListener('click', async () => {
    restart.disabled = true;
    try {
      const response = await fetch(base + '/canvas/restart', { method: 'POST', headers: { Accept: 'application/json' },
        body: new URLSearchParams({ revisionId: root.dataset.revision }), redirect: 'error', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error();
      player.src = (await response.json()).src;
      player.focus();
      notice(feedback, '');
    } catch {
      notice(feedback, 'Unable to restart. Check your connection or sign in again.');
    } finally {
      restart.disabled = false;
    }
  });
  const expand = find('[data-expand]');
  expand.hidden = !document.fullscreenEnabled;
  expand.addEventListener('click', () => player.requestFullscreen()
    .catch(() => notice(feedback, 'Full screen is unavailable in this browser.')));
}
window.addEventListener('beforeunload', event => {
  if (compose.elements.brief.value || capture && (capture.elements.title.value || capture.elements.observed.value ||
      capture.elements.expected.value || capture.elements.image.files.length)) {
    event.preventDefault();
    event.returnValue = true;
  }
});
