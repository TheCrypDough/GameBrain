import { createStationPreview } from './station-view.mjs';
import './radio.mjs';

const suppliedAssets = JSON.parse(import.meta.env.VITE_GAMEBRAIN_ASSETS ?? '[]');
const media = path => import.meta.env.GAMEBRAIN_SAMPLE_MEDIA?.[path] ?? import.meta.env.BASE_URL + path;
let charge = 0;
let showCharge = () => {};
const frequency = document.querySelector('#frequency');
const startingChannel = frequency.value;
const status = document.querySelector('#status');
// The control keeps its original text, name and behavior with or without art.
function controlIcon(slot, element) {
  const path = 'gamebrain-assets/controls/' + slot + '.png';
  if (!suppliedAssets.includes(path)) return;
  const image = new Image(24, 24);
  image.alt = '';
  image.className = 'control-icon';
  image.addEventListener('load', () => element.prepend(image), { once: true });
  image.src = media(path);
}
controlIcon('pulse', document.querySelector('#pulse'));
controlIcon('reset', document.querySelector('#reset'));
controlIcon('radio', document.querySelector('#radio summary'));
const restored = document.createElement('span');
controlIcon('restored', restored);
const soundPath = 'gamebrain-assets/signal.wav';
let restoredSound;
if (suppliedAssets.includes(soundPath)) {
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.textContent = 'Restoration sound';
  toggle.setAttribute('aria-pressed', 'true');
  restoredSound = new Audio(media(soundPath));
  restoredSound.volume = 0.55;
  restoredSound.hidden = true;
  restoredSound.preload = 'auto';
  document.querySelector('.controls').append(toggle, restoredSound);
  toggle.addEventListener('click', () => {
    restoredSound.muted = !restoredSound.muted;
    if (restoredSound.muted) restoredSound.pause();
    toggle.setAttribute('aria-pressed', String(!restoredSound.muted));
  });
  function unavailable() {
    toggle.disabled = true;
    toggle.textContent = 'Sound unavailable';
    toggle.setAttribute('aria-pressed', 'false');
  }
  restoredSound.addEventListener('error', unavailable);
}
try {
  showCharge = createStationPreview(document.querySelector('#scene'), suppliedAssets);
} catch (error) {
  const notice = document.querySelector('#renderer-status');
  notice.hidden = false;
  notice.textContent = '3D preview unavailable. You can still play with the station controls.';
  console.warn(error);
}

function update(message) {
  status.textContent = message ?? (charge === 3 ? 'Signal restored.' : `Signal charge ${charge} / 3`);
  if (charge === 3 && !message) status.prepend(restored);
  document.querySelectorAll('.meter i').forEach((tick, index) => tick.classList.toggle('lit', index < charge));
  showCharge(charge);
}

frequency.addEventListener('change', () => {
  const ready = Number(frequency.value) === 7;
  status.textContent = ready
    ? `Channel 7 locked. Signal charge ${charge} / 3.`
    : `Channel ${frequency.value} has no carrier. Tune to channel 7.`;
});

document.querySelector('#pulse').addEventListener('click', () => {
  const ready = Number(frequency.value) === 7;
  const previous = charge;
  charge = ready ? Math.min(charge + 1, 3) : 0;
  update(ready ? undefined : 'Pulse lost. Tune to channel 7 and try again. Signal charge 0 / 3.');
  if (restoredSound && !restoredSound.muted && previous < 3 && charge === 3) {
    restoredSound.currentTime = 0;
    restoredSound.play().catch(() => {}); // The visible result also works with blocked audio.
  }
});
document.querySelector('#reset').addEventListener('click', () => {
  restoredSound?.pause();
  frequency.value = startingChannel;
  charge = 0;
  update();
});
