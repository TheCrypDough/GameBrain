import { createStoryAudio } from './story-audio.js';

// Render only the oscillator and filtered-noise envelopes used by the browser score.
// This keeps the original score and previously fingerprinted player bytes unchanged.
const rate = 24000;
const bank = new Map();
function envelope() {
  const events = [];
  let index = 0;
  return {
    setValueAtTime(value, at) { events.push({ value, at }); },
    linearRampToValueAtTime(value, at) { events.push({ value, at }); },
    exponentialRampToValueAtTime(value, at) { events.push({ value, at, exponential: true }); },
    sample(time) {
      while (events[index + 1]?.at <= time) index++;
      const a = events[index], b = events[index + 1];
      if (!b || time <= a.at) return a.value;
      const t = (time - a.at) / (b.at - a.at);
      return b.exponential ? a.value * (b.value / a.value) ** t : a.value + (b.value - a.value) * t;
    }
  };
}

function render(id) {
  const samples = new Float32Array(rate * 5);
  let length = 0;
  const node = () => ({ connect(to) { this.target = to; return to; } });
  function voice() {
    return { ...node(), frequency: envelope(), start(at) { this.at = at; },
      stop(end) {
        const filter = this.buffer && this.target;
        const { gain, target: bus } = filter ? filter.target : this.target;
        const frequency = filter ? filter.frequency : this.frequency;
        const first = Math.round(this.at * rate), last = Math.round(end * rate);
        if (last > samples.length) throw new Error('Sound exceeds the story cue duration.');
        length = Math.max(length, last);
        let phase = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = first; i < last; i++) {
          const time = i / rate;
          const step = 2 * Math.PI * frequency.sample(time) / rate;
          let value;
          if (filter) {
            // Band-pass biquad with a moving center frequency and constant peak gain.
            const x = this.buffer.data[i - first] ?? 0;
            const alpha = Math.sin(step) / (2 * filter.Q.value);
            value = (alpha * (x - x2) + 2 * Math.cos(step) * y1 - (1 - alpha) * y2) / (1 + alpha);
            x2 = x1; x1 = x; y2 = y1; y1 = value;
          } else {
            value = Math.sin(phase);
            phase += step;
          }
          samples[i] += value * gain.sample(time) * bus.gain.value;
        }
      } };
  }
  createStoryAudio({
    sampleRate: rate, currentTime: 0, destination: {},
    createGain: () => ({ ...node(), gain: envelope() }),
    createOscillator: voice, createBufferSource: voice,
    createBiquadFilter: () => ({ ...node(), frequency: envelope(), Q: {} }),
    createBuffer: (_, size) => ({ data: new Float32Array(size), getChannelData() { return this.data; } })
  }).play(id);
  if (!length) throw new Error('Unknown story sound.');
  const wav = Buffer.alloc(44 + length * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + 2 * i);
  return wav;
}

export function storyWave(id) {
  if (!bank.has(id)) bank.set(id, render(id));
  return bank.get(id);
}
