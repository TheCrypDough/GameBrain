// Synthesise the twin motors, wash and crew signal locally after an explicit tap.
// The separate thunder track still belongs to the authored weather.
export function launchSound(button) {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  let audio, volume, wash, motors;
  function start() {
    audio = new Context();
    volume = audio.createGain();
    volume.gain.value = 0;
    volume.connect(audio.destination);
    motors = [1, 1.023].map(ratio => {
      const motor = audio.createOscillator();
      motor.type = 'triangle';
      motor.frequency.value = 44 * ratio;
      motor.connect(volume);
      motor.start();
      return { motor, ratio };
    });
    const noise = audio.createBufferSource();
    noise.buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const channel = noise.buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = 2 * Math.random() - 1;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    wash = audio.createGain();
    wash.gain.value = 0;
    noise.loop = true;
    noise.connect(filter).connect(wash).connect(audio.destination);
    noise.start();
  }
  function stop() {
    if (audio) void audio.close().catch(() => {});
    audio = motors = volume = wash = undefined;
    button.textContent = 'Boat sound off';
    button.setAttribute('aria-pressed', 'false');
  }
  button.addEventListener('click', async () => {
    if (audio) return stop();
    try {
      start();
      const context = audio;
      await context.resume();
      if (audio !== context) return;
      button.textContent = 'Boat sound on';
      button.setAttribute('aria-pressed', 'true');
    } catch { stop(); }
  });
  window.addEventListener('pagehide', stop);
  return {
    available(active) {
      button.hidden = !active || !Context;
      if (!active) stop();
    },
    drive(hull, state) {
      if (!audio) return;
      const power = Math.min(1, hull.speed / 12), time = audio.currentTime;
      for (const { motor, ratio } of motors) {
        motor.frequency.setTargetAtTime((44 + power * 93 + Math.sin(hull.elapsed * 11) * 1.8) * ratio, time, .065);
      }
      volume.gain.setTargetAtTime(.026 + .041 * power, time, .11);
      wash.gain.setTargetAtTime(Math.min(.33, .025 + power * .22 + .005 * hull.impact + .003 * state.rain), time, .12);
    },
    rescue(finished) {
      if (!audio) return;
      const notes = finished ? [440, 554, 659, 880] : [440, 659];
      for (const [index, hz] of notes.entries()) {
        const signal = audio.createOscillator(), gain = audio.createGain();
        const time = audio.currentTime + index * .125;
        signal.frequency.value = hz;
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(.15, time + .012);
        gain.gain.exponentialRampToValueAtTime(.0001, time + .6);
        signal.connect(gain).connect(audio.destination);
        signal.start(time);
        signal.stop(time + .61);
      }
    }
  };
}
