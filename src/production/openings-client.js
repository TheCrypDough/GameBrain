// Loaded with idea-progress.js on the private idea page, including live replies.
function offerOpenings(report) {
  const invite = report.querySelector('button[data-openings][hidden]');
  if (!invite || !window.HTMLDialogElement) return;
  const proposal = JSON.parse(invite.dataset.openings);
  let trial;
  invite.hidden = false;
  invite.addEventListener('click', () => {
    trial ??= makeRehearsal(report, proposal);
    document.body.append(trial);
    trial.showModal();
  });
}

function makeRehearsal(report, {takes,preferred,pitch,reason}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'paper-opening';
  dialog.setAttribute('aria-labelledby','rehearse-title');
  // Keep all lead and creator text out of markup.
  dialog.innerHTML = `<header><h2 id="rehearse-title" tabindex="-1" autofocus>Paper rehearsal</h2>
    <button type="button" data-done>Close</button></header>
    <div class="paper-body">
      <div class="paper-duet" role="group" aria-label="Choose an opening">
        <button type="button" data-opening="0">Page first</button>
        <button type="button" data-opening="1">Play first</button>
      </div>
      <div class="paper-steps" role="group" aria-label="Try one part">
        <button type="button" data-beat="book">Book</button>
        <button type="button" data-beat="film">Film</button>
        <button type="button" data-beat="game">Game</button>
      </div>
      <div class="paper-scene" aria-live="polite" aria-atomic="true">
        <strong data-credit></strong>
        <p dir="auto" data-line></p>
        <small data-format></small>
      </div>
      <div class="paper-controls">
        <button type="button" data-next class="action"></button>
        <button type="button" data-skip>Skip film</button>
        <button type="button" data-hold>Hold to peek</button>
        <button type="button" data-look aria-expanded="false" aria-controls="paper-cost"></button>
      </div>
      <div aria-live="polite" id="paper-cost">
        <div hidden><strong>From your pitch · Project Lead</strong><p dir="auto"></p></div>
      </div>
      <p data-observe dir="auto"></p>
      <details data-why>
        <summary></summary>
        <p dir="auto"></p>
        <strong>Risk in this opening</strong>
        <p dir="auto"></p>
      </details>
      <details data-reaction>
        <summary>Make a private note</summary>
        <label>What would you keep?<textarea rows="2" maxlength="600" placeholder="I’d keep…"></textarea></label>
        <small>Stays here until you leave the page. Only your words go into your unsaved direction.</small>
        <button type="button" data-add>Add to my direction</button>
        <small role="status"></small>
      </details>
      <div class="paper-links"></div>
    </div>`;
  const get = selector => dialog.querySelector(selector);
  const buttons = [...dialog.querySelectorAll('[data-opening]')];
  const beats = [...dialog.querySelectorAll('[data-beat]')];
  const next = get('[data-next]'), skip = get('[data-skip]');
  const hold = get('[data-hold]'), look = get('[data-look]');
  const reveal = get('#paper-cost div');
  reveal.querySelector('p').textContent = pitch;
  buttons[preferred].append(Object.assign(document.createElement('small'),{textContent:'Lead pick'}));
  get('[data-why] summary').textContent = 'Why the Main Studio Agent picked ' + (preferred ? 'play' : 'the page');
  get('[data-why] p').textContent = reason;
  const credits = {book:'Creative Director',film:'Cinematics & Editorial Lead',game:'Game Systems Lead'};
  let index, part, held = null, pinned = false;
  function showCost() {
    const visible = part === 'game' && (held !== null || pinned);
    reveal.hidden = !visible;
    look.setAttribute('aria-expanded',String(visible));
    look.textContent = pinned ? 'Hide the cost' : index ? 'Tap instead' : 'Tap to inspect';
  }
  function release() { held = null; showCost(); }
  function show(which, medium, skipped = false) {
    index = which;
    part = medium;
    pinned = false;
    release();
    const take = takes[index], game = part === 'game';
    for (const [i,button] of buttons.entries()) button.setAttribute('aria-pressed',String(index === i));
    for (const button of beats) button.setAttribute('aria-pressed',String(button.dataset.beat === part));
    get('.paper-scene').dataset.medium = part;
    get('[data-credit]').textContent = credits[part];
    get('[data-line]').textContent = take[part];
    get('[data-format]').textContent = game ? (skipped ? 'Film skipped · Can you tell what it costs?' :
      'Test the control with a line from your pitch.') : part === 'book' ? 'Proposed first line' : 'Silent shot direction';
    next.hidden = game;
    next.textContent = part === 'book' ? 'Frame the shot' : 'Take control';
    skip.hidden = game;
    hold.hidden = !game || !index;
    look.hidden = !game;
    look.className = index ? '' : 'action';
    get('[data-observe]').textContent = take.check;
    get('[data-why] p:last-child').textContent = take.risk;
    const links = get('.paper-links');
    links.replaceChildren();
    for (const selector of ['a[data-try-book]','a[data-try-film]','a[data-try-scene]']) {
      const source = report.querySelectorAll(selector)[index];
      if (source) links.append(source.cloneNode(true));
    }
  }
  buttons.forEach((button,i) => button.addEventListener('click', () => show(i,i ? 'game' : 'book')));
  for (const button of beats) button.addEventListener('click', () => show(index,button.dataset.beat));
  next.addEventListener('click', () => {
    show(index, part === 'book' ? 'film' : 'game');
    if (part === 'game') (index ? hold : look).focus({preventScroll:true});
  });
  skip.addEventListener('click', () => {
    show(index,'game',true);
    (index ? hold : look).focus({preventScroll:true});
  });
  look.addEventListener('click', () => { pinned = !pinned; showCost(); });
  hold.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    hold.setPointerCapture(event.pointerId);
    held = event.pointerId;
    showCost();
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    hold.addEventListener(type, event => { if (held === event.pointerId) release(); });
  }
  hold.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    held = event.key;
    showCost();
  });
  hold.addEventListener('keyup', event => { if (held === event.key) release(); });
  hold.addEventListener('blur',release);
  const direction = document.querySelector('[name=directionNote]');
  const words = get('textarea'), status = get('[role=status]');
  get('[data-reaction]').hidden = !direction;
  words.addEventListener('input', () => { status.textContent = ''; });
  get('[data-add]').addEventListener('click', () => {
    if (!words.value.trim()) {
      words.focus();
      status.textContent = 'Write your own observation first.';
      return;
    }
    const value = withThought(direction.value,words.value.trim());
    if (value.length > direction.maxLength) {
      status.textContent = `Shorten by ${value.length-direction.maxLength} to fit. Both notes are unchanged.`;
      return;
    }
    direction.value = value;
    direction.dispatchEvent(new Event('input',{bubbles:true}));
    dialog.close();
    direction.focus();
    direction.scrollIntoView({block:'center'});
  });
  get('[data-done]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (!dialog.open) { release(); dialog.remove(); } });
  show(preferred,preferred ? 'game' : 'book');
  return dialog;
}
