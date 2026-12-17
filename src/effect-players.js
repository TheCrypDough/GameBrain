// Native controls work without JavaScript. Keep an A/B switch from
// turning into an accidental mix. Never play audio on page load.
const players = document.querySelectorAll('.effect-sides audio');
for (const current of players) {
  current.addEventListener('play', () => {
    if (!current.paused) for (const other of players) {
      if (other !== current && !other.paused) other.pause();
    }
  });
}
