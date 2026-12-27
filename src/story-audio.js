// Original procedural cues. The editor and exported player share this source.
// Each cue owns one output bus so mute, replay and restart can stop it immediately.
export function createStoryAudio(context) {
  let current;
  function stop() {
    if (!current) return;
    const { bus, sources } = current;
    current = null;
    bus.disconnect();
    for (const source of sources) source.stop();
  }
  function play(id) {
    stop();
    if (!id || id === 'none') return;
    const bus = context.createGain(), sources = [];
    current = { bus, sources };
    bus.gain.value = .72;
    bus.connect(context.destination);
    const start = context.currentTime + .025;
    function voice(source, signal, offset, span, level, attack, hold = 0) {
      const at = start + offset;
      const volume = context.createGain();
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(level, at + attack);
      if (hold) volume.gain.linearRampToValueAtTime(level * .9, at + attack + hold);
      volume.gain.exponentialRampToValueAtTime(.0001, at + span);
      signal.connect(volume).connect(bus);
      sources.push(source);
      source.start(at);
      source.stop(at + span);
    }
    function tone(hz, offset, span, level, attack = .008, end = hz, hold = 0) {
      const osc = context.createOscillator();
      osc.frequency.setValueAtTime(hz, start + offset);
      osc.frequency.exponentialRampToValueAtTime(end, start + offset + span);
      voice(osc, osc, offset, span, level, attack, hold);
    }
    function noise(hz, end, offset, span, level, attack, q) {
      const samples = context.createBuffer(1, Math.ceil(context.sampleRate * span), context.sampleRate);
      const data = samples.getChannelData(0);
      let seed = 1807;
      for (let i = 0; i < data.length; i++) {
        seed = Math.imul(1664525, seed) + 1013904223 | 0;
        data[i] = seed / 2147483648;
      }
      const source = context.createBufferSource(), filter = context.createBiquadFilter();
      source.buffer = samples;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(hz, start + offset);
      filter.frequency.exponentialRampToValueAtTime(end, start + offset + span);
      filter.Q.value = q;
      source.connect(filter);
      voice(source, filter, offset, span, level, attack);
    }
    switch (id) {
      case 'bell':
        // The low hum, strike and inharmonic upper modes decay at different rates.
        for (const [partial, level, span] of [[.5,.13,3.9],[1,.25,3.5],[1.19,.14,2.8],[1.506,.09,2],[2.01,.095,1.6],[2.73,.06,1],[4.15,.035,.45]]) {
          tone(392 * partial, 0, span, level);
          tone(392 * partial + 1.4, .085, span, level * .28);
        }
        noise(1400, 300, 0, .18, .22, .003, 1);
        break;
      case 'two-bells':
        // Two distinct strikes from one harbor bell. Leave a quiet interval
        // so the second attack can be counted, including on a phone.
        for (const offset of [0, .76]) {
          for (const [ratio, span, level] of [[.51,1.2,.11],[1,1.55,.23],[1.21,1.05,.12],[2.06,.56,.09],[2.74,.42,.05]]) {
            tone(547 * ratio, offset, span, level, .005);
          }
          noise(1900, 640, offset, .12, .19, .002, .95);
        }
        break;
      case 'whistle':
        for (const [offset, hold] of [[0,.7],[1.16,.32]]) {
          noise(1250, 600, offset, hold + .65, .24, .08, .8);
          for (const hz of [414, 495, 586]) {
            tone(hz, offset, hold + .52, .115, .12, hz * .94, hold);
            tone(hz * 2.004, offset, hold + .39, .046, .14, hz * 1.9, hold);
          }
        }
        break;
      case 'knock':
        for (const [offset, pitch] of [[0,1],[.245,1.08],[.54,.94]]) {
          noise(1650, 260, offset, .095, .62, .002, 1);
          tone(190 * pitch, offset, .31, .37, .002, 105);
          tone(520 * pitch, offset, .118, .15, .002, 390);
        }
        break;
      case 'radio':
        noise(1900, 750, 0, 1.7, .25, .025, 1);
        for (const [at, span] of [[.1,.1],[.29,.1],[.5,.35],[.98,.1]]) {
          tone(960, at, span + .04, .16, .01, 955, span);
        }
        break;
      case 'wave':
        noise(200, 70, 0, 3.7, .64, .72, .6);
        noise(1100, 390, .26, 3.2, .55, .66, .74);
        noise(4000, 550, .7, 3, .26, .45, .85);
        break;
      case 'wind':
        noise(280, 540, 0, 3.6, .54, .9, 1.6);
        noise(740, 185, .5, 3.3, .52, .8, 2.2);
        tone(397,.48,2.4,.038,.82,285);
        break;
      case 'bird':
        for (const [at, hz] of [[0,1340],[.15,1550],[.32,1970],[.87,1400],[1.05,1600]]) {
          tone(hz, at, .21, .082, .025, hz * 1.8, .033);
          tone(hz * 1.36, at + .075, .16, .058, .025, hz * .8);
        }
        break;
      case 'chime':
        for (const [i, hz] of [523.25,659.25,783.99,1046.5].entries()) {
          tone(hz, i * .135, 1.8, .15, .014);
          tone(hz * 2.5, i * .135, .56, .04);
        }
        break;
    }
  }
  return { play, stop };
}
