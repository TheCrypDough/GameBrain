const floor = document.querySelector('.fl-studio');
const refresh = floor.querySelector('[data-refresh]');
const rooms = Array.from(floor.querySelectorAll('[data-room]'));
const panels = Array.from(floor.querySelectorAll('[data-detail]'));
const watch = floor.querySelector('[data-watch]');
const announcement = floor.querySelector('[data-announcement]');

function closeScreen(panel) {
  const screen = panel.querySelector('.fl-screen');
  if (!screen || screen.hidden) return;
  const button = panel.querySelector('[data-peek]');
  button.textContent = 'Watch here';
  button.setAttribute('aria-expanded','false');
  screen.hidden = true;
  const video = screen.querySelector('video');
  video.pause();
  video.removeAttribute('src');
  video.querySelector('track')?.removeAttribute('src');
  video.load();
}

for (const room of rooms) {
  const panel = panels.find(el => el.dataset.detail === room.dataset.room);
  const peek = panel.querySelector('[data-peek]');
  if (peek) {
    const screen = panel.querySelector('.fl-screen');
    const video = screen.querySelector('video');
    const track = video.querySelector('track');
    const report = screen.querySelector('p');
    peek.hidden = false;
    peek.addEventListener('click',() => {
      if (!screen.hidden) return closeScreen(panel);
      report.textContent = '';
      peek.textContent = 'Close video';
      peek.setAttribute('aria-expanded','true');
      screen.hidden = false;
      if (track) track.src = track.dataset.captions;
      video.src = video.dataset.source;
      video.play().catch(() => {
        if (!screen.hidden) report.textContent = 'Check playback here or open the full preview.';
      });
    });
  }
  room.addEventListener('click', event => {
    if (event.metaKey || event.altKey || event.shiftKey || event.ctrlKey || event.button || event.defaultPrevented) return;
    event.preventDefault();
    const url = room.href.split('#')[0];
    refresh.href = url;
    try { history.replaceState(null, '', url); } catch { /* Refresh still has the exact link. */ }
    for (const other of rooms) other.removeAttribute('aria-current');
    room.setAttribute('aria-current','true');
    for (const other of panels) {
      if (other !== panel) closeScreen(other);
      other.hidden = other !== panel;
    }
    announcement.textContent = 'Selected ' + room.querySelector('.fl-name').textContent;
    if (event.detail === 0) panel.focus({preventScroll:true});
    const {top, bottom} = panel.querySelector('h2').getBoundingClientRect();
    if (bottom > window.innerHeight - 300 || top < 0) panel.scrollIntoView({block:'start'});
  });
  const setup = panel.querySelector('.fl-arrange');
  const key = 'gamebrain:room:1:'+room.dataset.room;
  const colors = Array.from(setup.querySelectorAll('[data-hue]'));
  const seats = Array.from(setup.querySelectorAll('[data-place]'));
  const original = room.dataset.colour;
  const message = setup.querySelector('[role=status]');
  const paint = (hue,place) => {
    const colour = colors.some(b=>b.dataset.hue===hue) ? hue : original;
    const position = seats.some(b=>b.dataset.place===place) ? place : '1';
    for (const b of colors) b.setAttribute('aria-pressed',String(b.dataset.hue === colour));
    for (const b of seats) b.setAttribute('aria-pressed',String(b.dataset.place === position));
    room.parentElement.dataset.colour = room.dataset.colour = panel.dataset.colour = colour;
    room.dataset.seat = position;
  };
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* Optional local colors. */ }
  paint(saved?.colour,saved?.place);
  setup.hidden = false;
  setup.addEventListener('click', event => {
    const b = event.target.closest('button');
    if (!b) return;
    const reset = b.hasAttribute('data-reset');
    paint(reset ? original : b.dataset.hue ?? room.dataset.colour,
      reset ? '1' : b.dataset.place ?? room.dataset.seat);
    try {
      if (reset) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify({colour:room.dataset.colour,place:room.dataset.seat}));
      message.textContent = reset ? 'Restored' : 'Saved here';
    } catch { message.textContent = 'For this visit only'; }
  });
}

if (watch) {
  const message = floor.querySelector('.fl-update');
  let timer, controller, end;
  const finish = report => {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
    message.textContent = report;
    watch.textContent = 'Watch for changes';
    watch.setAttribute('aria-pressed','false');
  };
  const schedule = () => { timer = setTimeout(check,15000); };
  const check = async () => {
    if (Date.now() >= end || document.hidden) return finish('Checks ended. Refresh for current work.');
    const current = controller;
    const timeout = setTimeout(()=>current.abort(),8000);
    try {
      const url = new URL('/studio/floor',location.origin);
      url.searchParams.set('level',floor.dataset.level);
      url.searchParams.set('check',floor.dataset.floor);
      const response = await fetch(url, {cache:'no-store',redirect:'error',signal:current.signal});
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (current !== controller) return;
      if (data.changed !== false) {
        finish('Work changed. Refresh to see it.');
        refresh.classList.add('fl-ready');
        watch.hidden = true;
      } else schedule();
    } catch {
      if (current === controller) finish('Unable to check. Refresh or sign in again.');
    } finally { clearTimeout(timeout); }
  };
  watch.hidden = false;
  watch.addEventListener('click',() => {
    if (controller) return finish('Checks stopped.');
    controller = new AbortController();
    end = Date.now()+600000;
    watch.setAttribute('aria-pressed','true');
    watch.textContent = 'Stop watching';
    message.textContent = 'Checking every 15 seconds for up to 10 minutes while this tab is visible.';
    schedule();
  });
  const stop = () => { if (controller) finish('Checks stopped when you left this tab.'); };
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) stop(); });
  window.addEventListener('pagehide',stop);
}
