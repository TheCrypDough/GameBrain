const form = document.querySelector('#promo-form');
const monitor = document.querySelector('.promo-monitor');
const video = monitor.querySelector('video');
const backdrop = monitor.querySelector('canvas');
const context = backdrop.getContext('2d');
const card = monitor.querySelector('.promo-card');
const swap = document.querySelector('#swap-shape');
const play = document.querySelector('#play-excerpt');
const field = name => form.elements.namedItem(name);
const value = name => field(name)?.value || '';
let mode = 'picture', pairShape = 'portrait', excerpt = false;

// Reuse the decoded frame at low resolution for the blurred bars.
function paint() {
  if (backdrop.hidden || !context || video.readyState < 2) return;
  const w = video.videoWidth, h = video.videoHeight;
  const ratio = monitor.clientWidth / monitor.clientHeight;
  if (!ratio || !Number.isFinite(ratio) || !w || !h) return;
  const sw = Math.min(w, h * ratio), sh = Math.min(h, w / ratio);
  context.drawImage(video, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, backdrop.width, backdrop.height);
}
video.addEventListener('loadeddata', paint);
video.addEventListener('seeked', paint);
video.addEventListener('timeupdate', paint);

function update() {
  const producer = value('copy') === 'producer';
  const paired = value('format') === 'pair';
  const shape = paired ? pairShape : value('format');
  const fill = value('framing') === 'fill';
  monitor.dataset.shape = shape;
  monitor.dataset.mode = mode;
  monitor.dataset.color = value('palette');
  video.style.objectFit = fill ? 'cover' : 'contain';
  backdrop.hidden = fill;
  paint();
  video.style.objectPosition = fill ? value('focus') + '% ' + value('focus') + '%' : 'center';
  swap.hidden = !paired;
  swap.textContent = shape === 'portrait' ? 'See widescreen' : 'See vertical';
  document.querySelector('#position').hidden = !fill;
  document.querySelector('#own-cards').hidden = producer;
  field('hook').required = field('action').required = !producer;
  if (field('direction')) {
    document.querySelector('#producer-direction').hidden = !producer;
    field('direction').required = producer;
  }
  const ms = Math.round(Number(value('end')) * 1000) - Math.round(Number(value('start')) * 1000);
  const valid = ms >= 500 && ms <= 180000;
  field('end').setCustomValidity(valid ? '' : 'Choose an excerpt between 0.5 and 180 seconds.');
  play.disabled = !valid;
  document.querySelector('#length').textContent = valid
    ? (ms / 1000).toFixed(2) + ' s of footage · about ' + (ms / 1000 + 3.8).toFixed(2) + ' s with both cards'
    : 'Choose 0.5–180 seconds inside the source.';
  card.hidden = mode === 'picture';
  const opening = mode === 'open';
  card.querySelector('.promo-brand').textContent = value('brand');
  card.querySelector('strong').textContent = opening ? (producer ? 'Producer’s hook' : value('hook') || 'Your opening line') : value('title');
  card.querySelector('.promo-sub').textContent = opening ? value('title') : (producer ? 'Producer’s invitation' : value('action'));
  document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === mode)));
}
function show(view) {
  excerpt = false;
  video.pause();
  mode = view;
  video.controls = view === 'picture';
  if (view !== 'picture') video.currentTime = view === 'open' ? Number(value('start')) : Math.max(0, Number(value('end')) - 1 / 30);
  update();
}
document.querySelectorAll('[data-view]').forEach(button => {
  button.onclick = () => {
    show(button.dataset.view);
    monitor.scrollIntoView({ block: 'nearest' });
  };
});
document.querySelectorAll('[data-revise]').forEach(button => {
  button.hidden = false;
  button.onclick = () => {
    const settings = JSON.parse(button.dataset.revise);
    for (const [key, setting] of Object.entries(settings)) {
      if (key === 'burn') {
        if (field(key)) field(key).checked = setting;
      } else field(key).value = setting;
    }
    show('open');
    field('hook').focus();
  };
});
document.querySelectorAll('[data-mark]').forEach(button => {
  button.onclick = () => {
    video.pause();
    const target = field(button.dataset.mark);
    target.value = Math.min(video.currentTime, Number(target.max)).toFixed(3);
    update();
  };
});
swap.onclick = () => { pairShape = pairShape === 'portrait' ? 'landscape' : 'portrait'; update(); };
play.onclick = () => {
  if (excerpt && !video.paused) return video.pause();
  if (!field('start').reportValidity() || !field('end').reportValidity()) return;
  show('picture');
  video.currentTime = Number(value('start'));
  excerpt = true;
  video.play().catch(() => { excerpt = false; video.focus(); });
  monitor.scrollIntoView({ block: 'nearest' });
};
video.onplaying = () => { if (excerpt) play.textContent = 'Pause excerpt'; };
video.onpause = () => { if (video.paused) { excerpt = false; play.textContent = 'Play excerpt'; } };
video.ontimeupdate = () => {
  if (excerpt && video.currentTime >= Number(value('end'))) video.pause();
};
form.oninput = update;
for (const section of document.querySelectorAll('.promo-modes, .promo-trims, .promo-check')) section.hidden = false;
update();
