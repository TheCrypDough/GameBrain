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
let take = 'A', mode = 'watch', current, timer, attempts = 0;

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
  frame.src = location.pathname + '?trial=1&take=' + key;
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
  tip.textContent = check || (play ? 'Start your shift. Watch or skip the scene, then route the first train to platform 4.'
    : tip.dataset.change + ' Does the wait feel different?');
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
  find('#practice').focus();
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
  const { checks, id, selected, question, reviewKey, complete } = review;
  find('[data-thread]').hidden = false;
  find('[data-sent]').textContent = 'You · Take ' + selected + '\n' + question;
  find('[data-mission]').href = room.dataset.project + '/missions/' + id;
  const responses = find('[data-responses]');
  checks.forEach(({ name, answer }, i) => {
    if (!responses.children[i]) {
      const row = document.createElement('li');
      row.append(document.createElement('strong'), document.createElement('p'));
      responses.append(row);
    }
    const row = responses.children[i];
    row.firstChild.textContent = name;
    const follow = checks[checks[i].exercise?.follow];
    row.lastChild.textContent = i === 2 && follow ? 'Try the ' + follow.name + '’s check first.' : answer || '';
  });
  const advised = checks[checks[2]?.exercise?.follow];
  practice.hidden = !complete || !advised?.exercise;
  const jump = find('.room-shortcut');
  jump.hidden = practice.hidden;
  jump.textContent = practice.hidden ? '' : advised.name + ' · ' + ({
    watch: 'Listen first', mute: 'Try silence', finish: 'Watch before moving', skip: 'Try skipping'
  })[advised.exercise.mode] + ' · ' + advised.exercise.take + ' ↓';
  approve.hidden = !reviewKey;
  const pending = !complete && review.state === 'ready';
  state.textContent = complete ? '' : reviewKey ? 'Review these three assignments before starting.'
    : pending ? 'Waiting for ' + checks.find(item => !item.answer)?.name + '…'
      : 'Mission ' + review.state + '. Check the mission details to continue.';
  refresh.hidden = Boolean(complete || reviewKey);
  if (pending && attempts++ < 45) timer = setTimeout(() => update(), 2000);
}

async function update(fields) {
  clearTimeout(timer);
  const buttons = [approve, refresh, form?.querySelector('button.action')].filter(Boolean);
  for (const button of buttons) button.disabled = true;
  try {
    const response = await fetch(location.pathname + (fields ? '' : '?feed=1&discussion=' + current.id),
      { headers: { Accept: 'application/json' }, ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
    if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Sign in to Studio and reopen this scene.');
    const review = await response.json();
    if (!response.ok) throw new Error(review.error || 'Reopen the rehearsal.');
    if (fields?.intent === 'ask') {
      attempts = 0;
      history.replaceState(null, '', '?discussion=' + review.id);
      form.dataset.request = review.nextId;
      find('[data-ask]').open = false;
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
  update({ intent: 'ask', question: form.elements.question.value, take, requestId: form.dataset.request, scopeId: form.dataset.scope });
};
approve.onclick = () => update({ intent: 'approve', missionId: current.id, reviewed: current.reviewKey });
refresh.onclick = () => { attempts = 0; update(); };
const initial = JSON.parse(room.dataset.review);
select(initial?.selected || 'A', 'watch');
display(initial);
