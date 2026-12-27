// Run a fresh game in its own sandbox. The editor and the embedded rehearsal
// stay mounted so closing the player doesn't lose edits, focus or progress.
export function connectPlayerView(openGame, edit) {
  const dialog = document.querySelector('.story-focus');
  const screen = dialog.querySelector('.story-screen');
  const jump = dialog.querySelector('[data-jump]');
  let current;

  function leave() {
    if (!current) return;
    current.port?.close();
    current.frame.remove();
    current = undefined;
    dialog.close();
  }
  dialog.querySelector('[data-close]').onclick = leave;
  dialog.addEventListener('cancel', event => { event.preventDefault(); leave(); });
  window.addEventListener('pagehide', leave);
  jump.onclick = () => {
    if (!current || current.saved || current.position === undefined) return;
    const { position } = current;
    leave();
    edit(position);
  };

  window.addEventListener('message', event => {
    const run = current;
    if (!run || run.port || event.origin !== 'null' || event.source !== run.frame.contentWindow ||
        event.data !== 'story-rehearsal' || !event.ports[0]) return;
    run.port = event.ports[0];
    run.port.onmessage = ({ data }) => {
      if (current !== run) return;
      if (data === 'close') return leave();
      const count = run.game.turns.length;
      if (!Number.isInteger(data) || data < 0 || data > count) return;
      if (run.position === undefined) run.frame.focus();
      run.position = data;
      if (run.saved) return;
      jump.textContent = data === count ? 'Edit ending' : 'Edit decision ' + (data + 1);
      jump.hidden = false;
    };
    run.port.postMessage({ game: run.game, start: 0, playerView: true });
  });

  for (const button of document.querySelectorAll('[data-player-view]')) {
    button.hidden = false;
    button.onclick = () => {
      if (current) return;
      const draft = openGame();
      if (!draft) return;
      const frame = document.createElement('iframe');
      frame.title = draft.saved ? 'Play the saved revision' : 'Play the draft';
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.src = '/story-rehearsal.html';
      current = { ...draft, frame };
      jump.hidden = true;
      dialog.querySelector('[data-version]').textContent = draft.saved ? 'Saved revision' : 'Draft';
      dialog.showModal();
      screen.append(frame);
    };
  }
}
