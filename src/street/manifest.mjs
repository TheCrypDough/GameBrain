import { layout,shots,camera } from './plan.mjs';

export function streetManifest(take) {
  const set=layout(take.config);
  return { format:'GameBrain street set', version:1, layoutVersion:take.version,
    space:'Local metres. X east, Y up, Z south. d increases north. Scene z = 32 - d.',
    settings:take.config, lots:set.lots, fixtures:set.props, beacon:set.tower, stars:set.stars,
    road:set.spine.map((x,i)=>[x,set.heights[i],32-i*.5]),
    checks:take.checks, film:{ rate:24, shots, frames:Array.from({length:288},(_,f)=>camera(set,f)) } };
}
