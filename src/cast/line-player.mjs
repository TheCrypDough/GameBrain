import { unpack } from './portable-data.mjs';

// One active line at a time, including when the player switches replies
// before playback or decoding finishes. A blocked start always leaves text.
export function sceneVoice(speech, toggle, repeat) {
  const tracks = new Map();
  for (const [key, levels] of Object.entries(speech ?? {})) {
    const sound = new Blob([unpack('voice-' + key.toLowerCase() + '.bin')], { type: 'audio/wav' });
    const audio = new Audio();
    audio.preload = 'none';
    audio.src = URL.createObjectURL(sound);
    tracks.set(key, { audio, levels: levels.opening ?? levels, width: levels.width });
  }
  let enabled = true;
  let active;
  let attempt = 0;
  function sync() {
    toggle.textContent = enabled ? 'Mute voice' : 'Enable voice';
    repeat.hidden = !active;
    repeat.textContent = active && !active.audio.paused ? 'Stop voice' : 'Hear line';
  }
  function stop() {
    attempt++;
    if (active) active.audio.pause();
  }
  function play() {
    if (!active) return;
    const id = ++attempt;
    const { audio } = active;
    audio.currentTime = 0;
    audio.play().catch(() => {
      if (id === attempt) sync();
    });
    sync();
  }
  function select(key) {
    stop();
    active = tracks.get(key);
    if (active && enabled) play();
    else sync();
  }
  toggle.hidden = !tracks.size;
  toggle.addEventListener('click', () => {
    enabled = !enabled;
    if (enabled) play();
    else stop();
    sync();
  });
  repeat.addEventListener('click', () => {
    if (active?.audio.paused) {
      play();
    } else {
      stop();
      sync();
    }
  });
  for (const { audio } of tracks.values()) {
    for (const event of ['ended', 'error', 'playing', 'pause']) audio.addEventListener(event, sync);
  }
  window.addEventListener('pagehide', event => {
    stop();
    if (!event.persisted) for (const { audio } of tracks.values()) URL.revokeObjectURL(audio.src);
  });
  sync();
  return {
    select,
    read() { enabled = false; sync(); },
    level() {
      if (!active || active.audio.paused || active.audio.ended) return [0, 1];
      const frame = active.audio.currentTime * 24;
      const i = Math.floor(frame);
      const interpolate = (values, rest) => {
        const a = values?.[i] ?? rest, b = values?.[i+1] ?? rest;
        return (a + (b-a)*(frame-i)) / 100;
      };
      return [interpolate(active.levels, 0), interpolate(active.width, 100)];
    }
  };
}
