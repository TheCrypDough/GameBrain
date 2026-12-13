// Appended to the offline story only when a decision or ending has a sound.
function sceneAudio() {
  const toggle = get('sound'), replay = get('replay');
  let player, context;
  function mute() {
    player?.stop();
    toggle.setAttribute('aria-pressed', 'false');
    toggle.textContent = 'Sound off';
    replay.hidden = true;
  }
  function update() {
    if (toggle.getAttribute('aria-pressed') !== 'true') return;
    const sound = !lives ? undefined : index === count ? game.endingSound : game.turns[index].sound;
    replay.hidden = !sound;
    try { player.play(sound); } catch { mute(); }
  }
  toggle.onclick = () => {
    if (toggle.getAttribute('aria-pressed') === 'true') return mute();
    try {
      context ??= new AudioContext();
      player ??= createStoryAudio(context);
      context.resume().catch(mute);
      toggle.setAttribute('aria-pressed','true');
      toggle.textContent = 'Sound on';
      update();
    } catch {
      mute();
      toggle.textContent = 'Audio unavailable';
      toggle.disabled = true;
    }
  };
  replay.onclick = update;
  document.addEventListener('visibilitychange', () => { if (document.hidden) player?.stop(); });
  window.addEventListener('pagehide', mute);
  new MutationObserver(update).observe(get('scene'), { childList: true });
}
sceneAudio();
