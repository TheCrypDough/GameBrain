// Whole percentages in picture space, independent of screen size and letterboxing.
export function validPlaces(points) {
  return Array.isArray(points) && points.length===2 &&
    points.every(pair=>Array.isArray(pair) && pair.length===2 &&
      pair.every(n=>Number.isInteger(n) && n>=10 && n<=90)) &&
    points[0].some((n,axis)=>Math.abs(n-points[1][axis])>=30);
}
