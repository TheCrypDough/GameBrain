import { choice, StudioError } from './studio-fields.mjs';

export const extensions = {
  tail: 'Hold the last frame',
  head: 'Hold the first frame',
  ease: 'Slow the action evenly'
};
const ratios = { landscape: '16:9', portrait: '9:16', square: '1:1' };
const invalid = () => new StudioError('Open a checked Blender render with a continuous camera shot.', 409);
const round = n => Number(n.toFixed(3));
export const time = n => round(n) + ' s';

export function cameraShots(render) {
  const { blender, format } = render;
  if (!blender || !Object.hasOwn(ratios, format) || render.preview?.type !== 'video/mp4') throw invalid();
  const { startFrame, endFrame, frames, fps, cuts } = blender;
  if (![startFrame, endFrame, frames].every(Number.isSafeInteger) || startFrame < 1 || frames !== endFrame - startFrame + 1 ||
      !Number.isFinite(fps) || fps < 12 || fps > 60 || !Array.isArray(cuts) || cuts[0]?.frame !== startFrame) throw invalid();
  return cuts.map(({ frame }, i) => {
    const last = i + 1 === cuts.length ? endFrame : cuts[i + 1].frame - 1;
    if (!Number.isSafeInteger(frame) || last < frame || last > endFrame) throw invalid();
    const count = last - frame + 1;
    return { first: frame, last, count, sourceOffset: frame - startFrame, fps, ratio: ratios[format], seconds: count / fps };
  });
}

// Opening-camera coordinates, in scene units. The summary preserves a return
// to the starting point without implying a subject or what is visible.
export function measuredCamera(blender, shot) {
  const { sourceOffset: begin, count } = shot;
  const optics = blender.lenses?.slice(begin, begin + count);
  const trace = blender.movement?.slice(begin, begin + count);
  const summary = {};
  if (optics?.length === count && optics.every(n => Number.isFinite(n) && n > 0 && n <= 100000)) {
    summary.lens = [optics[0], Math.min(...optics), Math.max(...optics), optics.at(-1)].map(round);
  }
  if (count > 1 && trace?.length === count && trace.every(sample => Array.isArray(sample) && sample.length === 4 &&
    sample.every(Number.isFinite) && sample[3] >= 0 && sample[3] <= 180) && trace[0].every(n => Math.abs(n) < .1)) {
    const end = trace.at(-1);
    const max = Math.max(...trace.map(([x, y, z]) => Math.hypot(x, y, z)));
    summary.travel = { right: round(end[0]), rise: round(end[1]), forward: round(end[2]), max: round(max),
      maxTurn: round(Math.max(...trace.map(row => row[3]))) };
  }
  return summary;
}

export function cameraWords({ lens, travel }) {
  const words = [];
  if (travel) {
    const { right, rise, forward, max, maxTurn } = travel;
    if (max < .001) words.push('Keep the camera position fixed.');
    else {
      const moves = [[right, 'right', 'left'], [rise, 'up', 'down'], [forward, 'forward', 'back']]
        .filter(([distance]) => Math.abs(distance) >= Math.max(.001, .035 * max))
        .map(([distance, positive, negative]) => distance > 0 ? positive : negative);
      if (moves.length) words.push(`Move the camera ${new Intl.ListFormat('en').format(moves)} relative to its opening view.`);
      else words.push('Move the camera and return to its opening position.');
    }
    if (maxTurn >= .1) words.push('Change the camera orientation during the move.');
    else words.push('Keep the viewing direction steady.');
  }
  if (lens) {
    const [first, min, max, last] = lens;
    if (max - min < .01) words.push(`Keep a ${first} mm lens throughout.`);
    else if (Math.abs(last - first) < .01) words.push(`Vary the lens between ${min} and ${max} mm and return to ${last} mm.`);
    else words.push(`Start at ${first} mm and finish at ${last} mm.`);
  }
  return words.join(' ');
}

export function blockingPlan(render, { first, extension, duration }) {
  const shot = cameraShots(render).find(segment => String(segment.first) === first);
  if (!shot) throw invalid();
  const mode = choice(extension, extensions, 'timing');
  if (!/^(?:[4-9]|[12]\d|30)$/u.test(duration ?? '') || Number(duration) < shot.seconds) {
    throw new StudioError('Choose a whole duration from 4 to 30 seconds that fits the entire camera shot.');
  }
  const rate = Math.ceil(shot.fps);
  const frames = rate * Number(duration);
  const active = mode === 'ease' && shot.count > 1 ? frames : Math.round(rate * shot.seconds);
  const before = mode === 'head' ? frames - active : 0;
  const after = frames - active - before;
  const camera = measuredCamera(render.blender, shot);
  return { ...shot, mode, rate, frames, before, active, after, duration: Number(duration), camera,
    width: render.width, height: render.height };
}

export function timingWords(plan) {
  const { duration, before, after, rate, active, count, ratio } = plan;
  const timing = count === 1 ? 'Hold the single pose throughout.'
    : before ? `Hold the opening picture for ${time(before / rate)}, then play the action for ${time(active / rate)}.`
      : after ? `Play the action for ${time(active / rate)}, then hold the final picture for ${time(after / rate)}.`
        : 'Spread the action over the full shot.';
  return `One continuous ${duration}-second shot, ${ratio}. ${timing}`;
}
