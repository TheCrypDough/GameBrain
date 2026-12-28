import { tryTrailer } from '../workspace/try-trailer.mjs';

const form = document.querySelector('[data-trailer-edit]');
if (form) {
  const get = name => form.querySelector('[data-' + name + ']');
  const field = name => form.elements.namedItem(name);
  const value = name => field(name).value;
  const video = get('play'), card = get('card'), modes = form.querySelectorAll('[data-mode]');
  let mode = 'play', playingRange = false;
  function update() {
    const from = Math.round(Number(value('start')) * 30), to = Math.round(Number(value('end')) * 30);
    const num = to - from, ok = num >= 30 && num <= 900 && from >= 0 && (!Number.isFinite(video.duration) || to <= Math.round(video.duration * 30));
    get('range').disabled = !ok;
    get('span').textContent = ok ? (num / 30).toFixed(2) + ' s' : '—';
    get('time').textContent = ok ? ((num + 114) / 30).toFixed(2) + ' s total · ' + num + ' frames of gameplay' :
      'Choose 1 to 30 seconds inside this recording.';
    const stage = get('format');
    stage.dataset.format = value('format');
    stage.dataset.color = value('palette');
    video.style.objectFit = value('framing') === 'fill' ? 'cover' : 'contain';
    video.style.objectPosition = value('framing') === 'fill' ? value('focus') + '% ' + value('focus') + '%' : 'center';
    card.querySelector('span').textContent = value('brand') || 'Creator';
    card.querySelector('strong').textContent = mode === 'open' ? value('hook') || 'Your opening line' : value('title');
    card.querySelector('small').textContent = mode === 'open' ? value('title') : value('action');
    for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    card.hidden = mode === 'play';
    video.controls = card.hidden;
  }
  function show(part) {
    mode = part;
    video.pause();
    if (video.readyState >= 1 && part !== 'play') {
      video.currentTime = Math.max(0, part === 'open' ? Number(value('start')) : Number(value('end')) - 1 / 30);
    }
    update();
  }
  for (const button of modes) button.addEventListener('click', () => show(button.dataset.mode));
  for (const button of form.querySelectorAll('[data-set]')) button.addEventListener('click', () => {
    video.pause();
    field(button.dataset.set).value = String(Math.round(Math.round(video.currentTime * 30) * 1000 / 30) / 1000);
    show('play');
  });
  get('range').addEventListener('click', async () => {
    show('play');
    video.currentTime = Number(value('start'));
    try { await video.play(); playingRange = true; }
    catch { get('time').textContent = 'Use the recording controls to start playback.'; }
  });
  video.addEventListener('pause', () => { playingRange = false; });
  function advance() {
    if (playingRange && video.currentTime >= Number(value('end'))) video.pause();
    if (!video.paused) requestAnimationFrame(advance);
  }
  video.addEventListener('play', () => requestAnimationFrame(advance));
  video.addEventListener('loadedmetadata', update);
  for (const key of ['voice','insert']) {
    const picker = field(key), monitor = get(key);
    function load() {
      monitor.pause();
      monitor.hidden = !picker.value;
      if (!monitor.hidden) monitor.src = picker.selectedOptions[0].dataset.media;
      else monitor.removeAttribute('src');
      monitor.load();
    }
    picker.addEventListener('change', load);
    load();
  }
  tryTrailer(form, () => {
    playingRange = false;
    show('open');
    get('format').scrollIntoView({ block: 'nearest' });
  });
  get('strip').hidden = get('mark').hidden = false;
  form.addEventListener('input', update);
  form.addEventListener('invalid', event => {
    const parent = event.target.closest('details');
    if (parent) parent.open = true;
  }, true);
  update();
}
const render = document.querySelector('[data-render]');
if (render) {
  const status = render.querySelector('[role=status]');
  render.addEventListener('submit', () => {
    render.querySelector('button').disabled = true;
    status.textContent = 'Rendering on the Studio host. Keep this page open.';
  });
  window.addEventListener('pageshow', () => { render.querySelector('button').disabled = false; status.textContent = ''; });
}
