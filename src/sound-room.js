const room = document.querySelector('.sound-room');
const find = selector => room.querySelector(selector);
const form = find('[data-question]');
const tip = find('[data-tip]');
const state = find('[data-state]');
const yard = find('[data-yard]');
const frames = new Map();
const moves = new Map();
const approve = find('[data-approve]');
const practice = find('[data-try]');
const refresh = find('[data-refresh]');
const direction = find('[data-direction]');
const direct = find('[data-direct]');
const timing = find('[data-timing]');
const starts = JSON.parse(timing.dataset.times);
let take = 'A', mode = 'watch', current, timer, attempts = 0;

function showCues() {
  const marks = find('[data-marks]');
  const width = Math.max(140, marks.clientWidth);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 ' + width + ' 36');
  const add = (tag, attrs) => {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    svg.append(el);
    return el;
  };
  const times = Object.entries(starts);
  marks.setAttribute('aria-label', times.map(([k, t]) => k + ' at ' + t.toFixed(2) + ' seconds').join(', '));
  for (const [i, [key, time]] of times.entries()) {
    const y = 6 + i * 12;
    const x = 19 + (width - 24) * time / Number(timing.dataset.length);
    const color = take === key ? '#f3bf67' : '#a8d7c9';
    add('text', { x: 0, y: y + 4, fill: color }).textContent = key;
    add('path', { d: 'M19 ' + y + 'H' + width, stroke: '#45483f' });
    add('path', { d: 'M' + x + ' ' + y + 'H' + width, stroke: color, 'stroke-width': take === key ? 3 : 1 });
    add('circle', { cx: x, cy: y, r: 3.5, fill: color });
  }
  marks.replaceChildren(svg);
}

// Add a finished recording in place. Never rebuild A or B while the crew
// works, even if the creator is mid-game or has started another question.
function addCandidate(c) {
  if (!c || starts.C !== undefined) return;
  starts.C = c.startsAt;
  const button = find('[data-take=C]');
  button.hidden = timing.hidden = false;
  button.textContent = 'C · ' + c.startsAt.toFixed(2) + ' s';
  const clip = document.createElement('video');
  clip.controls = clip.playsInline = clip.hidden = true;
  clip.preload = 'metadata';
  clip.dataset.film = 'C';
  clip.setAttribute('aria-label', 'Film C');
  clip.src = room.dataset.project + '/content/renders/' + c.renderId + '/preview';
  yard.before(clip);
  const output = find('[data-candidate]').content.firstElementChild.cloneNode(true);
  output.querySelector('[download="scene-C.mp4"]').href = clip.src;
  output.querySelector('[download=""]').href += '&candidate=' + c.id;
  const listen = document.createElement('a');
  listen.href = location.pathname + '?listen=1&candidate=' + c.id;
  listen.download = 'gamebrain-three-takes.html';
  listen.textContent = 'Compare all three offline';
  output.querySelector('.room-files').append(listen);
  const pin = output.querySelector('[name=renderId]');
  if (pin) {
    pin.value = c.renderId;
    pin.form.elements.sha256.value = c.sha256;
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = 'candidateId';
    field.value = c.id;
    pin.form.append(field);
  }
  const film = output.querySelector('[name=filmRenderId]');
  if (c.revisionId) {
    const saved = document.createElement('a');
    saved.href = room.dataset.project + '/canvas?revision=' + c.revisionId;
    saved.textContent = 'Open film on Canvas';
    film.form.replaceWith(saved);
  } else {
    film.value = c.renderId;
    film.form.elements.label.value = c.title.slice(0, 80);
  }
  find('[data-candidate]').before(output);
  showCues();
}

function firstMove(key, { reason, muted, action, result }) {
  if (!form) return;
  const text = key + (reason === 'ended' ? ' finished' : ' skipped') + (muted ? ' on mute' : '') + ' · ' + action + ' · ' + result;
  moves.set(key, text);
  const box = find('[data-moves]');
  box.replaceChildren();
  for (const [letter, line] of moves) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet';
    button.textContent = 'Add to question · ' + line;
    button.onclick = () => {
      const field = form.elements.question;
      if (!field.value.includes(line)) {
        const value = (field.value + '\n' + line).trim();
        if (value.length > field.maxLength) { state.textContent = 'Shorten your question to include move ' + letter + '.'; return; }
        field.value = value;
      }
      field.focus();
    };
    box.append(button);
  }
  find('[data-ask]').open = true;
}

function startGame(key) {
  const frame = document.createElement('iframe');
  frame.title = 'Signal Keeper · ' + key;
  frame.src = location.pathname + '?trial=1&take=' + key + (key === 'C' ? '&candidate=' + current.candidate.id : '');
  frame.addEventListener('firstmove', event => firstMove(key, event.detail));
  yard.append(frame);
  frames.set(key, frame);
}

function pause() {
  for (const video of room.querySelectorAll('video')) video.pause();
  for (const frame of frames.values()) frame.contentDocument?.querySelector('video')?.pause();
}

function select(key, experience, check) {
  if (key !== take || experience !== mode || check) pause();
  take = key;
  mode = experience;
  const play = mode === 'play';
  for (const item of room.querySelectorAll('[data-take]')) item.setAttribute('aria-pressed', item.dataset.take === take);
  for (const item of room.querySelectorAll('[data-mode]')) item.setAttribute('aria-pressed', item.dataset.mode === mode);
  for (const item of room.querySelectorAll('[data-output]')) item.hidden = item.dataset.output !== take;
  for (const video of room.querySelectorAll('video')) video.hidden = play || video.dataset.film !== take;
  yard.hidden = find('[data-restart]').hidden = !play;
  if (play && !frames.has(take)) startGame(take);
  for (const [id, frame] of frames) frame.hidden = !play || id !== take;
  if (!timing.hidden) showCues();
  tip.textContent = check || (take === 'C' ? 'The same picture with a new cue. Did it change when you felt ready to move?'
    : play ? 'Start your shift. Watch or skip the scene, then route the first train to platform 4.'
    : tip.dataset.change + ' Does the wait feel different?');
  if (play && yard.getBoundingClientRect().bottom > innerHeight) yard.scrollIntoView({ block: 'nearest' });
}

find('[data-restart]').onclick = () => {
  frames.get(take).remove();
  startGame(take);
};
for (const button of room.querySelectorAll('[data-take]')) button.onclick = () => select(button.dataset.take, mode);
for (const button of room.querySelectorAll('[data-mode]')) button.onclick = () => select(take, button.dataset.mode);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

practice.onclick = () => {
  const advised = current.checks[current.checks[2].exercise.follow];
  const { take: key, mode: test } = advised.exercise;
  const watch = test === 'watch' || test === 'mute';
  const resume = !watch && frames.has(key) ? ' Restart the game to replay the opening.' : '';
  select(key, watch ? 'watch' : 'play', advised.name + ' · ' + advised.answer + resume);
  find('#practice').focus({ preventScroll: true });
  if (!watch) yard.scrollIntoView({ block: 'center' });
  else find('#practice').scrollIntoView({ block: 'start' });
  if (watch) {
    const video = find('[data-film="' + key + '"]');
    video.muted = test === 'mute';
    video.currentTime = 0;
    video.play().catch(() => { tip.textContent = 'Press Play. ' + advised.answer; });
  }
};

function display(review) {
  current = review;
  if (!review) return;
  const { checks, id, selected, question, reviewKey, complete, candidate, revision } = review;
  addCandidate(candidate);
  direction.hidden = !complete || Boolean(candidate || revision);
  const earlier = find('[data-earlier]');
  earlier.hidden = !revision && !candidate;
  if (!earlier.hidden) earlier.href = '?discussion=' + (revision?.parent || candidate.id) + '#team';
  if (form) {
    const submit = form.querySelector('.action');
    submit.textContent = candidate ? (submit.dataset.yolo === 'true' ? 'Check all three now' : 'Draft three-take review')
      : submit.dataset.yolo === 'true' ? 'Ask team now' : 'Draft team review';
    find('[data-ask] summary').textContent = candidate ? 'Check all three with the team' : 'Ask the team';
  }
  find('[data-thread]').hidden = false;
  find('[data-sent]').textContent = (revision ? 'Your verdict · ' + (selected === 'neither' ? 'Neither' : 'Closer to ' + selected)
    + '\n' + revision.label + ' · frames ' + revision.frames.join(', ') + ' at 24 fps' : 'You · Take ' + selected) + '\n' + question;
  find('[data-mission]').href = room.dataset.project + '/missions/' + id;
  const responses = find('[data-responses]');
  while (responses.children.length > checks.length) responses.lastChild.remove();
  checks.forEach(({ name, answer }, i) => {
    if (!responses.children[i]) {
      const row = document.createElement('li');
      row.append(document.createElement('strong'), document.createElement('p'));
      responses.append(row);
    }
    const row = responses.children[i];
    row.firstChild.textContent = name;
    const follow = checks[checks[i].exercise?.follow];
    row.lastChild.textContent = i === 2 && follow ? (revision ? 'Record the ' + follow.name + '’s version.'
      : 'Try the ' + follow.name + '’s check first.') : answer || '';
  });
  const advised = checks[checks[2]?.exercise?.follow];
  practice.hidden = !complete || !advised?.exercise;
  const jump = find('.room-shortcut');
  jump.hidden = practice.hidden;
  jump.textContent = practice.hidden ? '' : advised.name + ' · ' + ({
    watch: 'Listen first', mute: 'Try silence', finish: 'Watch before moving', skip: 'Try skipping'
  })[advised.exercise.mode] + ' · ' + advised.exercise.take + ' ↓';
  approve.hidden = !reviewKey;
  approve.textContent = revision ? 'Approve team and one render' : 'Approve team review';
  const pending = !complete && review.state === 'ready';
  state.textContent = complete ? (revision ? 'Take C is ready. Your original edit is unchanged.' : '') :
    reviewKey ? 'Check the assignments before starting.'
    : pending ? 'Waiting for ' + checks.find(item => !item.answer)?.name + '…'
      : 'Mission ' + review.state + '. Check the mission details to continue.';
  refresh.hidden = Boolean(complete || reviewKey);
  if (pending && attempts++ < 45) timer = setTimeout(() => update(), 2000);
}

async function update(fields) {
  clearTimeout(timer);
  const buttons = [approve, refresh, form?.querySelector('button.action'), direct?.querySelector('button')].filter(Boolean);
  for (const button of buttons) button.disabled = true;
  try {
    const response = await fetch(location.pathname + (fields ? '' : '?feed=1&discussion=' + current.id),
      { headers: { Accept: 'application/json' }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
    if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Sign in to Studio and reopen this scene.');
    const review = await response.json();
    if (!response.ok) throw new Error(review.error || 'Reopen the rehearsal.');
    if (fields?.intent === 'ask' || fields?.intent === 'revise') {
      attempts = 0;
      history.replaceState(null, '', '?discussion=' + review.id);
      if (fields.intent === 'ask') {
        form.dataset.request = review.nextId;
        find('[data-ask]').open = false;
      } else {
        direct.dataset.request = review.nextId;
        direction.open = false;
        find('[data-thread]').scrollIntoView({ block: 'nearest' });
      }
    }
    display(review);
  } catch (error) {
    state.textContent = error.message;
    if (current) refresh.hidden = false;
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

if (form) form.onsubmit = event => {
  event.preventDefault();
  update({ intent: 'ask', question: form.elements.question.value, take, requestId: form.dataset.request, scopeId: form.dataset.scope,
    ...(current?.candidate && { candidateId: current.candidate.id }) });
};
if (direct) direct.onsubmit = event => {
  event.preventDefault();
  update({ intent: 'revise', question: direct.elements.verdict.value, take: direct.elements.favorite.value,
    direction: direct.elements.direction.value, parent: current.id, requestId: direct.dataset.request, scopeId: direct.dataset.scope });
};
approve.onclick = () => update({ intent: 'approve', missionId: current.id, reviewed: current.reviewKey });
refresh.onclick = () => { attempts = 0; update(); };
const initial = JSON.parse(room.dataset.review);
display(initial);
const requestedTake = new URLSearchParams(location.search).get('take');
select(initial?.candidate ? 'C' : requestedTake === 'B' || initial?.selected === 'B' ? 'B' : 'A', 'watch');
new ResizeObserver(() => { if (!timing.hidden) showCues(); }).observe(timing);
