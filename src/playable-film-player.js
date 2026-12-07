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
let current;
let watchedPath = true;
let reportedStart = false;
let reportedCompletion = false;
if (location.protocol !== 'file:') video.crossOrigin = 'anonymous';

function reportExperience(phase) {
  if (window.parent !== window) window.parent.postMessage({ type: 'gamebrain:experience', phase }, '*');
}

function playScene(id) {
  if (id === film.opening && current && !current.choices.length) watchedPath = true;
  else if (current) watchedPath = watchedPath && mediaMostlyPlayed(video);
  const scene = scenes.get(id);
  current = scene;
  start.hidden = true;
  screen.hidden = false;
  decision.hidden = true;
  actions.replaceChildren();
  status.textContent = '';
  title.textContent = scene.label;
  video.replaceChildren();
  video.src = scene.clip;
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

function addChoice(label, id) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'action';
  button.textContent = label;
  button.addEventListener('click', () => playScene(id));
  actions.append(button);
}

start.addEventListener('click', () => playScene(film.opening));
video.addEventListener('playing', () => {
  status.textContent = '';
  decision.hidden = true;
  actions.replaceChildren();
  if (!reportedStart) {
    reportedStart = true;
    reportExperience('start');
  }
});
video.addEventListener('error', () => { status.textContent = 'This scene could not be played. Reload the page to try again.'; });
video.addEventListener('ended', () => {
  if (!current || video.error) return;
  status.textContent = '';
  actions.replaceChildren();
  decisionTitle.textContent = current.choices.length ? 'Choose what happens next' : 'The end';
  for (const { label, next } of current.choices) addChoice(label, next);
  if (!current.choices.length) {
    addChoice('Start over', film.opening);
    if (watchedPath && mediaMostlyPlayed(video) && !reportedCompletion) {
      reportedCompletion = true;
      reportExperience('complete');
    }
  }
  decision.hidden = false;
  decisionTitle.focus();
});
start.disabled = false;
