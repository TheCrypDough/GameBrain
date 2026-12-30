// Keep the original amplitude tracks for imported voices. A verified timed
// reading also supplies the lip shape at each frame. Mix levels into vowel
// openness while preserving complete closure on p, b and m.
const target = {
  p: [0, 0, 100], f: [4, 12, 102], s: [7, 17, 105],
  n: [11, 34, 99], u: [10, 34, 66], o: [23, 52, 77],
  a: [35, 65, 101], e: [19, 44, 111], '.': [0, 0, 100]
};
export function speechShapes(levels, articulation) {
  if (!articulation) return levels;
  if (typeof articulation !== 'string' || !/^[.pfuosaen]{1,288}$/u.test(articulation)) {
    throw new Error('Reopen the original voice take to check its timing.');
  }
  const frames = levels.map((rms, i) => {
    const [rest, strength, width] = target[articulation[i] ?? '.'];
    return [rest + strength * rms / 100, width];
  });
  // Coarticulation anticipates the next vowel. Keep short closures and
  // sustained silence intact instead of smoothing over a full stop.
  const shape = (i, key) => {
    const here = frames[i][key];
    const prior = frames[i-1]?.[key] ?? here;
    const next = frames[i+1]?.[key] ?? here;
    return Math.round(here * .66 + prior * .14 + next * .20);
  };
  return {
    opening: frames.map((value, i) => value[0] === 0 ? 0 : shape(i, 0)),
    width: frames.map((_, i) => shape(i, 1))
  };
}
