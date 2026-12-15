export const rate = 48000;
// Rehearsals are 24 fps. Each frame is exactly 2,000 audio samples.
export function frameCue(cue, seconds) {
  if (!/^frame-(0|[1-9]\d{0,2})$/u.test(cue)) return false;
  return Number(cue.slice(6)) <= seconds * 24 - 6;
}
export function cueTime({ seconds, cue }) {
  if (frameCue(cue, seconds)) return Number(cue.slice(6)) / 24;
  return cue === 'middle' ? seconds * .5 : cue === 'late' ? seconds - .75 : 0;
}
const tone = (hz, t) => Math.sin(2 * Math.PI * hz * t);
export function stageSound({ sound, seconds, cue }) {
  const shot = ['clock', 'bell', 'train'].indexOf(sound);
  const samples = new Int16Array(seconds * rate);
  if (sound === 'silence') return samples;
  const start = cueTime({ seconds, cue });
  const chord = [[110, 164.81, 246.94], [146.83, 220, 293.66, 369.99, 554.37], [98, 146.83, 220, 293.66, 349.23]][shot];
  let seed = 47, air = 0;
  for (let i = 0; i < seconds * rate; i++) {
    const t = i / rate - start;
    if (t < 0) continue;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    air = air * .95 + .05 * (seed / 2147483648 - 1);
    const swell = Math.min(1, t / 1.8, (seconds - start - t) / 1.7);
    let mix = .1 * air;
    for (const [n, hz] of chord.entries()) {
      const at = Math.max(0, t - n * .34);
      mix += .095 * swell * (1 - Math.exp(-at * 3)) * tone(hz, at) * (.8 + .2 * tone(.32, at));
    }
    if (!shot) {
      const tick = t % .86;
      mix += .13 * Math.exp(-tick * 38) * tone(880, tick) + .06 * tone(54, t);
    } else {
      const slide = Math.max(0, 1 - Math.abs(t - 1.09) / .74);
      mix += slide * (.51 * air + .06 * tone(87, t));
      if (shot === 1) {
        mix += (.24 * tone(659.25, t) + .13 * tone(1321, t) + .09 * tone(1749, t)) * Math.exp(-1.68 * t);
      } else {
        mix += (.08 * tone(63, t) + air * .55) * Math.sin(Math.PI * t / (seconds - start)) ** 2;
        mix += .13 * tone(392, t) * Math.exp(-2.1 * (t - 4) ** 2);
      }
    }
    const fade = Math.min(1, t * 120, (seconds - start - t) * 6);
    samples[i] = Math.round(Math.tanh(mix) * fade * 31000);
  }
  return samples;
}
