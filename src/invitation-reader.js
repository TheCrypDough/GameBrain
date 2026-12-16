const get = key => document.querySelector('[data-' + key + ']');
const first = get('before').querySelector('form');
const last = get('after').querySelector('form');
const status = get('message');
let token = location.hash.slice(1), medium, timer, expectation, pending = false;
history.replaceState(null, '', location.pathname);

function close(text) {
  clearInterval(timer);
  token = '';
  expectation = '';
  get('player').replaceChildren();
  for (const section of document.querySelectorAll('section, [data-leave]')) section.hidden = true;
  first.reset();
  last.reset();
  for (const key of ['title', 'words', 'expectation']) get(key).textContent = '';
  status.textContent = text;
  status.focus();
}

async function request(action, fields = {}) {
  if (pending) return;
  const ping = action === 'active';
  if (!ping) pending = true;
  try {
    const response = await fetch(location.pathname, { method: 'POST', credentials: 'omit', redirect: 'error',
      body: new URLSearchParams({ token, action, ...fields }) });
    if (!token || (ping && pending)) return;
    if (response.status === 410) return close('This invitation has ended or is already in use.');
    if (ping) return;
    const result = await response.json();
    if (!response.ok) {
      status.textContent = result.error;
      return;
    }
    status.textContent = '';
    return result;
  } catch {
    if (action !== 'active') status.textContent = 'Check your connection and try again.';
  } finally {
    if (!ping) pending = false;
  }
}

get('start').onclick = async () => {
  const result = await request('start');
  if (!result) return;
  token = result.token;
  medium = result.medium;
  get('title').textContent = result.title;
  get('words').textContent = result.copy;
  get('intro').hidden = true;
  get('before').hidden = get('leave').hidden = false;
  get('reveal').textContent = medium === 'words' ? 'Continue' : medium === 'game' ? 'Try the game' : 'Watch the preview';
  timer = setInterval(() => request('active'), 10000);
};

first.onsubmit = async event => {
  event.preventDefault();
  const answer = first.elements.expectation.value.trim();
  if (!answer) return first.elements.expectation.focus();
  const result = await request('reveal');
  if (!result) return;
  expectation = answer;
  get('expectation').textContent = answer;
  get('before').hidden = true;
  get('after').hidden = false;
  get('preview').hidden = medium === 'words';
  if (medium === 'words') {
    last.querySelector('fieldset').disabled = last.querySelector('fieldset').hidden = true;
    get('question').textContent = 'Which words led you to expect that?';
  } else if (medium === 'game') {
    const frame = document.createElement('iframe');
    frame.className = 'web-player';
    frame.title = 'Private playtest';
    frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
    frame.setAttribute('allow', 'fullscreen *; gamepad *');
    frame.referrerPolicy = 'no-referrer';
    frame.src = result.src;
    get('player').append(frame);
  } else {
    const video = document.createElement('video');
    video.controls = video.playsInline = true;
    if (result.track && !result.track.burned) {
      const track = document.createElement('track');
      track.kind = 'captions';
      track.srclang = result.track.language;
      track.src = result.src + '/captions';
      video.append(track);
    }
    video.src = result.src + '/media';
    get('player').append(video);
  }
  window.scrollTo(0, 0);
};

get('reflect').onclick = () => {
  get('player').querySelector('video')?.pause();
  get('after').focus({ preventScroll: true });
  get('after').scrollIntoView({ block: 'start' });
};

last.onsubmit = async event => {
  event.preventDefault();
  const result = await request('send', { ...Object.fromEntries(new FormData(last)), expectation });
  if (result?.closed) close('Thank you. Your notes went to the creator.');
};
get('leave').onclick = async () => {
  const result = await request('leave');
  if (result?.closed) close('You left without sharing your notes.');
};
window.addEventListener('hashchange', () => {
  if (!token && /^#[a-zA-Z0-9_-]{32}$/u.test(location.hash)) location.reload();
});
