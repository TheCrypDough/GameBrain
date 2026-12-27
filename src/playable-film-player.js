const film = JSON.parse(document.getElementById('film').textContent);
const scenes = new Map(film.scenes.map(scene => [scene.id, scene]));
const start = document.getElementById('start-film');
const screen = document.getElementById('screen');
const title = document.getElementById('scene-title');
const video = screen.querySelector('video');
const status = document.getElementById('playback-status');
const decision = document.getElementById('decision');
const decisionTitle = document.getElementById('decision-title');
const actions = decision.querySelector('.actions');
const untimed = document.getElementById('untimed');
const timer = document.getElementById('choice-timer');
const marks = pictureChoices();
let countdown;
let selected;
let current;
let pendingPath;
let watchedPath = true;
let reportedStart = false;
let reportedCompletion = false;
if (location.protocol !== 'file:') video.crossOrigin = 'anonymous';

// A real camera cut already has words in the picture. Keep a second,
// scalable line clear of the phone's native video controls at the decision.
const lines=document.getElementById('picture-text');
const skipOpening=document.getElementById('skip-opening');
let skipping=false;
let visibleCue;

function showLines(time=video.currentTime){
  if(!lines)return;
  const text=current?.pictureText;
  const skip=!!text?.afterSkip&&!video.ended&&!video.error;
  if(skipOpening.hidden===skip)skipOpening.hidden=!skip;
  const disabled=skipping||!Number.isFinite(video.duration);
  if(skipOpening.disabled!==disabled)skipOpening.disabled=disabled;
  if(!text||video.error){lines.hidden=true;visibleCue=undefined;return}
  const position=Math.floor(time*text.fps+1e-4);
  const cue=skipping||video.ended?text.decision??text.cues.at(-1):
    text.cues.findLast(row=>row.start<=position)??text.cues[0];
  const words=skipping?text.afterSkip:cue.line;
  if(visibleCue?.cue===cue&&visibleCue.words===words)return;
  visibleCue={cue,words};
  const display=(node,value)=>{if(node.textContent!==value)node.textContent=value};
  display(lines.querySelector('p'),words);
  display(lines.querySelector('strong'),cue.clue);
  lines.hidden=!words&&!cue.clue;
}

if(lines){
  for(const event of ['loadedmetadata','seeked','ended','error'])
    video.addEventListener(event,()=>showLines());
  // timeupdate can lag the rendered picture by several frames. Follow the
  // frame on screen when available, including after a pause or a seek.
  if(video.requestVideoFrameCallback){
    function onFrame(_,frame){
      showLines(frame.mediaTime);
      video.requestVideoFrameCallback(onFrame);
    }
    video.requestVideoFrameCallback(onFrame);
  }else video.addEventListener('timeupdate',()=>showLines());
  video.addEventListener('seeking',()=>{
    if(video.currentTime+0.1<video.duration)skipping=false;
  });
  skipOpening.addEventListener('click',()=>{
    if(!current?.pictureText?.afterSkip||!Number.isFinite(video.duration)||video.ended||skipping)return;
    const scene=current;
    skipping=true;
    // Let the last actual frame play. The normal ended event opens both
    // paths and handles the five-second hold, including unlimited time.
    video.currentTime=Math.max(0,video.duration-1/current.pictureText.fps);
    showLines();
    video.play().catch(()=>{
      if(current===scene&&!video.error)status.textContent='Select Play on the video to continue.';
    });
  });
}

function reportExperience(phase) {
  if (window.parent !== window) window.parent.postMessage({ type: 'gamebrain:experience', phase }, '*');
}

function playScene(id, trigger = 'button') {
  pendingPath = current?.choices.some(choice => choice.next === id)
    ? current.id + '-' + id + (trigger === 'wait' ? '-wait' : '') : undefined;
  if (id === film.opening && current && !current.choices.length) watchedPath = true;
  else if (current) watchedPath = watchedPath && mediaMostlyPlayed(video);
  const scene = scenes.get(id);
  current = scene;
  skipping = false;
  start.hidden = true;
  screen.hidden = false;
  video.controls = true;
  clearDecision();
  status.textContent = '';
  title.textContent = scene.label;
  screen.dataset.scene = id;
  video.replaceChildren();
  video.src = scene.clip;
  showLines(0);
  if (scene.captions) {
    const track = document.createElement('track');
    track.kind = 'captions';
    track.src = scene.captions.path;
    track.srclang = scene.captions.language;
    track.label = scene.captions.label;
    track.default = true;
    video.append(track);
  }
  title.focus({ preventScroll: true });
  video.play().catch(() => {
    if (current === scene && !video.error) status.textContent = 'Select Play on the video to continue.';
  });
}

function cancelHold() {
  if (countdown) clearInterval(countdown.handle);
  countdown = undefined;
}

function clearDecision() {
  cancelHold();
  selected = undefined;
  decision.hidden = true;
  timer.hidden = true;
  marks?.clear();
  actions.replaceChildren();
}

function addChoice(label, id, moving = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'action';
  button.textContent = label;
  if (moving) button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    // The same scene can return on another visit. Only the controls
    // attached to this decision can change its outcome.
    if (button.parentNode !== actions || decision.hidden || document.hidden || video.error || video.seeking) return;
    if (moving) {
      if (untimed.checked || video.ended || !(video.currentTime < video.duration) ||
          video.duration - video.currentTime > current.timing.seconds) return;
      selected = id;
      for (const option of actions.children) option.setAttribute('aria-pressed', String(option === button));
      updateMoving();
      return;
    }
    if (!video.ended) return;
    // Expiration is a clock boundary even between timer notifications.
    if (countdown && performance.now() >= countdown.deadline) return playScene(current.timing.next, 'wait');
    playScene(id);
  });
  actions.append(button);
}

function showTimer(seconds) {
  const next = current.choices.find(choice => choice.next === (selected ?? current.timing.next));
  timer.hidden = false;
  timer.textContent = (selected ? 'Your choice' : 'Without input') + ' · ' + next.label + ' · ' +
    Math.max(1, Math.ceil(seconds)) + 's left';
}

function showChoices(moving) {
  decisionTitle.textContent = 'Choose what happens next';
  for (const { label, next } of current.choices) addChoice(label, next, moving);
  decision.hidden = false;
  if (!moving) marks?.show();
  decisionTitle.focus();
}

function updateMoving() {
  if (current?.timing?.mode !== 'during' || video.error || video.ended || !Number.isFinite(video.duration)) return;
  const left = video.duration - video.currentTime;
  if (untimed.checked || left > current.timing.seconds) {
    if (!decision.hidden) clearDecision();
    return;
  }
  if (decision.hidden) showChoices(true);
  showTimer(left);
}

function holdFrame() {
  cancelHold();
  timer.hidden = true;
  if (current?.timing?.mode !== 'after' || untimed.checked || !video.ended || document.hidden || video.error) return;
  const { seconds, next } = current.timing;
  const hold = { deadline: performance.now() + seconds * 1000 };
  countdown = hold;
  showTimer(seconds);
  hold.handle = setInterval(() => {
    if (countdown !== hold) return;
    if (!video.ended || document.hidden || untimed.checked || video.error) return cancelHold();
    const remaining = hold.deadline - performance.now();
    if (remaining <= 0) playScene(next, 'wait');
    else showTimer(remaining / 1000);
  }, 100);
}

untimed?.addEventListener('change', () => {
  if (video.ended) holdFrame();
  else updateMoving();
});
document.addEventListener('visibilitychange', () => {
  if (!current?.timing || untimed.checked) return;
  if (document.hidden && !video.paused) video.pause();
  if (video.ended) holdFrame();
});
video.addEventListener('timeupdate', updateMoving);
video.addEventListener('seeking', () => {
  if (current?.timing && !video.ended) clearDecision();
});
start.addEventListener('click', () => playScene(film.opening), { once: true });
video.addEventListener('playing', () => {
  // Only the private Studio frame reports a path. A selection can change
  // before the cut, and a failed media load never reaches this point.
  if (pendingPath && window.parent !== window && location.pathname.startsWith('/screen-assets/')) {
    window.parent.postMessage({ type: 'gamebrain:film-path', key: pendingPath }, location.origin);
  }
  pendingPath = undefined;
  status.textContent = '';
  if (timer.hidden || current?.timing?.mode !== 'during') clearDecision();
  updateMoving();
  if (!reportedStart) {
    reportedStart = true;
    reportExperience('start');
  }
});
video.addEventListener('error', () => {
  clearDecision();
  status.textContent = 'This scene could not be played. Reload the page to try again.';
});
video.addEventListener('ended', () => {
  if (!current || video.error || !video.ended) return;
  status.textContent = '';
  if (current.timing?.mode === 'during' && !untimed.checked && !document.hidden) {
    return playScene(selected ?? current.timing.next, selected ? 'button' : 'wait');
  }
  clearDecision();
  if (current.choices.length) {
    showChoices(false);
    holdFrame();
    return;
  }
  decisionTitle.textContent = 'The end';
  addChoice('Start over', film.opening);
  if (watchedPath && mediaMostlyPlayed(video) && !reportedCompletion) {
    reportedCompletion = true;
    reportExperience('complete');
  }
  decision.hidden = false;
  decisionTitle.focus();
});
// Packaged timed films open on the creator's first frame. Rehearsals stay
// idle until the creator starts playback, as do films without timers.
if (document.body.hasAttribute('data-timed-film')) {
  screen.hidden = false;
  video.controls = false;
  video.src = scenes.get(film.opening).clip;
}
start.disabled = false;

// The two marks are shortcuts to the ordinary choices. Keep one clock and
// one route through the guards, including late clicks and full replays.
function pictureChoices() {
  const plane = document.querySelector('[data-picture-actions]');
  if (!plane) return;
  const frame = plane.parentNode;
  const placement = document.querySelector('[data-place-actions]');
  const adjust = placement?.querySelector('button');
  let trial = scenes.get(film.opening).points, points;
  function clear() {
    if (placement) placement.hidden = true;
    plane.replaceChildren();
    plane.hidden = true;
    points = undefined;
    for (const button of actions.children) delete button.dataset.letter;
  }
  function fit() {
    if (!points || !video.videoWidth || !video.videoHeight) return;
    // The movie is object-fit:contain. Letterboxing is never a target.
    const {clientWidth:w, clientHeight:h} = video;
    const scale = Math.min(w/video.videoWidth,h/video.videoHeight);
    const width = video.videoWidth*scale, height = video.videoHeight*scale;
    const locations = points.map(([x,y]) => [x*width/100,y*height/100]);
    const [[ax,ay],[bx,by]] = locations;
    const inside = locations.every(([x,y])=>x>=22 && y>=22 && width-x>=22 && height-y>=22);
    const fits = inside && (Math.abs(ax-bx)>=46 || Math.abs(ay-by)>=46);
    plane.hidden = !fits;
    if (placement) placement.querySelector('small').textContent = fits
      ? 'Try A or B in the picture, or use the buttons.'
      : inside ? 'Too close at this size. Use the buttons or spread the marks apart.'
        : 'A mark is near the edge. Use the buttons or move the marks inward.';
    if (!fits) return;
    plane.style.width = width + 'px';
    plane.style.height = height + 'px';
    for (const [i,node] of [...plane.children].entries()) {
      const [x,y] = locations[i];
      node.style.left = x + 'px';
      node.style.top = y + 'px';
    }
  }
  function show() {
    if (actions.children.length !== 2 || current.id !== film.opening || !video.ended) return;
    if (placement) {
      placement.hidden = false;
      adjust.textContent = trial ? 'Move choices' : 'Place choices on the picture';
    }
    points = trial;
    if (!points) return;
    video.controls = false;
    plane.replaceChildren();
    for (const [i,choice] of [...actions.children].entries()) {
      const mark = document.createElement('button');
      mark.type = 'button';
      // Keep the action's spoken name stable as the picture resizes.
      choice.setAttribute('aria-label',choice.textContent);
      mark.textContent = choice.dataset.letter = i ? 'B' : 'A';
      mark.setAttribute('aria-label',mark.textContent+' on picture · '+choice.textContent);
      mark.addEventListener('click', () => {
        if (!plane.hidden && plane.contains(mark)) choice.click();
      });
      plane.append(mark);
    }
    fit();
  }
  new ResizeObserver(fit).observe(frame);
  video.addEventListener('resize', fit);
  placement?.addEventListener('gamebrain:placed', event => {
    if (placement.hidden || !video.ended) return;
    trial = event.detail;
    clear();
    video.controls = !trial;
    placement.querySelector('small').textContent = '';
    show();
    adjust.focus({preventScroll:true});
  });
  return {clear,show};
}
