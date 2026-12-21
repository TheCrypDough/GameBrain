// The capture can include roll. Preserve it in a matched view, independent
// of the level horizon and rounded angles used in the editable camera pass.
export function matchedBasis({q,forward},mark){
  const [w,x,y,z]=q;
  return {
    eye:[mark.east,mark.height,-mark.north],
    right:[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y)],
    up:[-2*(x*y+w*z),2*(x*x+z*z)-1,-2*(y*z-w*x)],
    forward
  };
}
