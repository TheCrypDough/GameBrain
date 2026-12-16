import { createStationPreview } from './station-view.mjs';
import { installCinematics } from './cinematic-player.mjs';

const element = id => document.getElementById(id);
// Decode once without constructing a large intermediate array of characters
// on phones. Older browsers need only one small atob buffer at a time.
function unpack(name) {
  const node = element('file:' + name);
  const encoded = node.textContent;
  node.remove();
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  const bytes = new Uint8Array(encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0));
  for (let i = 0, offset = 0; i < encoded.length; i += 65536) {
    const part = atob(encoded.slice(i, i + 65536));
    for (let j = 0; j < part.length; j++) bytes[offset++] = part.charCodeAt(j);
  }
  return bytes;
}
const { story, captions } = JSON.parse(new TextDecoder().decode(unpack('message.json')));
const file = URL.createObjectURL(new Blob([unpack('transmission.bin')], { type: 'video/mp4' }));
const tones = element('tones');
let context, note;
function setSound(on) {
  if (!on) note?.disconnect();
  tones.setAttribute('aria-pressed', String(on));
}
tones.addEventListener('click', () => setSound(tones.getAttribute('aria-pressed') !== 'true'));
function ping(level) {
  if (tones.getAttribute('aria-pressed') !== 'true') return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume().catch(() => setSound(false));
    note?.disconnect();
    note = context.createGain();
    const voice = context.createOscillator();
    const at = context.currentTime;
    voice.frequency.value = [392, 493.88, 587.33][level - 1];
    note.gain.setValueAtTime(0, at);
    note.gain.linearRampToValueAtTime(.12, at + .018);
    note.gain.exponentialRampToValueAtTime(.0001, at + .6);
    voice.connect(note).connect(context.destination);
    voice.start(at);
    voice.stop(at + .61);
  } catch { setSound(false); }
}
installCinematics([['radio', { file, captions }]], {
  begin() { note?.disconnect(); },
  show(_name, _exit, muted) { if (muted) setSound(false); }
});
const film = window.GameBrainCinematics;
const page = document.querySelector('main');
const watch = element('watch');
const read = element('read');
const question = element('question');
const answers = element('choices');
const description = element('description');
const result = element('result');
const reply = element('reply');
const reset = element('reset');
const pulse = element('pulse');
const title = element('title');
const goal = element('goal');
const lamps = [...document.querySelectorAll('.meter i')];
const options = [];
let charge = 0;
let locked = false;
let playing = false;
let show = () => {};

try {
  show = createStationPreview(element('scene'), []);
} catch {
  element('renderer-status').hidden = false;
}

question.textContent = story.question;
question.dir = 'auto';
element('clue').textContent = story.clue;
element('dialogue').textContent = captions?.timings.map(([, , text]) => text).join('\n') ?? '';
reply.dir = 'auto';

function indicate(count) {
  charge = count;
  lamps.forEach((bar, i) => bar.classList.toggle('lit', i < count));
  element('arrival').textContent = count === 3 ? 'Channel open' : count ? 'Beacon active' : 'Offshore';
  show(count);
}

function tune(index) {
  if (locked || playing || answers.hidden || options[index].disabled) return;
  const choice = story.routes[index];
  reply.textContent = choice.reply;
  if (index !== story.route) {
    result.textContent = 'Channel ' + choice.channel + ' · Try again';
    options[index].disabled = true;
    const next = options.slice(index + 1).concat(options).find(option => !option.disabled);
    next.focus({ preventScroll: true });
    return;
  }
  locked = true;
  title.textContent = 'Guide them in';
  goal.hidden = false;
  goal.textContent = 'Send three pulses to bring the fleet home.';
  answers.hidden = true;
  result.textContent = 'Channel ' + choice.channel + ' locked';
  element('beacon').hidden = tones.hidden = false;
  pulse.focus({ preventScroll: true });
}

for (const [i, option] of story.routes.entries()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'route-' + i;
  const code = document.createElement('span');
  code.className = 'channel';
  code.textContent = 'CH ' + option.channel;
  const label = document.createElement('span');
  label.className = 'target';
  label.dir = 'auto';
  label.textContent = option.label;
  button.append(code, label);
  button.addEventListener('click', () => tune(i));
  options.push(button);
  answers.querySelector('.channels').append(button);
}

function begin() {
  if (playing) return;
  page.classList.remove('live', 'done');
  title.textContent = 'A call from sea';
  goal.hidden = watch.hidden = read.hidden = false;
  goal.textContent = 'The fleet is out of range. Find the clue in the transmission, then choose a channel to guide them home.';
  watch.textContent = 'Play transmission';
  note?.disconnect();
  answers.hidden = description.hidden = reset.hidden = tones.hidden = element('beacon').hidden = true;
  description.open = false;
  result.textContent = reply.textContent = '';
  for (const option of options) option.disabled = false;
  locked = false;
  indicate(0);
}
function present(showText) {
  page.classList.add('live');
  goal.hidden = !locked;
  read.hidden = true;
  reset.hidden = description.hidden = false;
  description.open = showText;
  watch.textContent = 'Replay transmission';
  if (locked) {
    (charge < 3 ? pulse : reset).focus({ preventScroll: true });
    return;
  }
  title.textContent = 'Choose a channel';
  answers.hidden = false;
  (showText ? description.querySelector('summary') : question).focus();
}

watch.addEventListener('click', async () => {
  if (playing) return;
  playing = true;
  let reason;
  try { reason = await film.play('radio'); }
  finally {
    playing = false;
    present(reason !== 'ended' && reason !== 'skipped');
  }
});
read.addEventListener('click', () => { if (!playing) present(true); });
pulse.addEventListener('click', () => {
  if (playing || !locked || charge >= 3) return;
  indicate(charge + 1);
  ping(charge);
  if (charge < 3) {
    result.textContent = `Signal charge ${charge} / 3`;
    return;
  }
  page.classList.add('done');
  title.textContent = 'Signal restored';
  goal.hidden = element('beacon').hidden = true;
  result.textContent = 'Fleet inbound';
  reply.textContent = story.ending;
  reset.focus({ preventScroll: true });
});
reset.addEventListener('click', () => {
  if (playing) return;
  begin();
  watch.focus();
});
begin();
