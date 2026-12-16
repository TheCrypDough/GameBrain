const radio = document.querySelector('#radio');
const status = document.querySelector('#radio-status');
const controls = document.querySelector('#radio-controls');
const input = document.querySelector('#radio-message');
const button = document.querySelector('#radio-send');
const dialogue = document.querySelector('#radio-dialogue');
const endpoint = new URL('.gamebrain/characters', document.baseURI);

function appendLine(speaker, reply) {
  const line = document.createElement('li');
  line.textContent = speaker + ' · ' + reply;
  dialogue.append(line);
  dialogue.scrollTop = dialogue.scrollHeight;
}

async function connectRadio() {
  const response = await fetch(endpoint, { credentials: 'omit' });
  if (!response.ok) return;
  const { characters } = await response.json();
  const keeper = characters.find(card => card.id === 'relay-keeper');
  if (!keeper) return;
  let turn = keeper.turn;
  status.textContent = keeper.name + ' is listening.';
  appendLine(keeper.name, keeper.greeting);
  controls.hidden = false;
  async function send() {
    const message = input.value.trim();
    if (!message || button.disabled) return;
    button.disabled = input.disabled = true;
    status.textContent = 'Waiting for a reply…';
    try {
      const request = await fetch(new URL(encodeURIComponent(keeper.id), endpoint.href + '/'), {
        method: 'POST',
        credentials: 'omit',
        body: new URLSearchParams({ message, turn: String(turn) })
      });
      const result = await request.json();
      if (!request.ok) {
        status.textContent = result.error;
        return;
      }
      turn = result.turn;
      appendLine('You', message);
      appendLine(keeper.name, result.reply);
      status.textContent = result.source === 'live' ? keeper.name + ' is listening.' : 'Recorded reply from ' + keeper.name + '.';
      input.value = '';
    } catch {
      status.textContent = 'Could not reach the keeper. Send your message again.';
    } finally {
      button.disabled = input.disabled = false;
      input.focus();
    }
  }
  button.addEventListener('click', send);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) void send();
  });
}

radio.addEventListener('toggle', () => {
  if (radio.open && !import.meta.env.GAMEBRAIN_OFFLINE) void connectRadio().catch(() => {});
}, { once: true });
