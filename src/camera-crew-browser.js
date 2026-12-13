const panel = document.querySelector('[data-camera-sequence]');
const open = panel.querySelector('[data-open-sequence]');
const notice = panel.querySelector('[role=status]');
const game = document.querySelector('iframe.web-player');
const sequence = JSON.parse(panel.dataset.cameraSequence);
const save = panel.querySelector('[data-save-sequence]');
save.onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(sequence)], { type: 'application/json' }));
  link.download = 'GameBrain-sequence.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
save.disabled = false;
if (open && game) {
  let waiting;
  function connect() {
    open.disabled = true;
    waiting = false;
    game.contentWindow.postMessage({ type: 'gamebrain:camera-connect' }, '*');
  }
  game.addEventListener('load', connect);
  connect();
  window.addEventListener('message', event => {
    if (event.source !== game.contentWindow || event.origin !== 'null') return;
    if (event.data?.type === 'gamebrain:camera-supported' && event.data.sequence) {
      open.disabled = false;
      notice.textContent = 'Check the path in preview. Recording starts only when you choose it.';
    }
    if (waiting && event.data?.type === 'gamebrain:sequence-opened') {
      waiting = false;
      if (!event.data.opened) {
        notice.textContent = 'Finish recording, close any open view and choose Explore world before opening the sequence.';
        return;
      }
      notice.textContent = 'Sequence open. Preview it or select a shot to adjust.';
      game.scrollIntoView({ block: 'center' });
    }
  });
  open.onclick = () => {
    waiting = true;
    game.contentWindow.postMessage({ type: 'gamebrain:open-sequence', sequence }, '*');
  };
}
