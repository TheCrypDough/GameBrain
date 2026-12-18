// A private 24 fps paper edit. The boundary is the first frame of B.
// With a 0-based clock there is no duplicated frame or gap at the join.
export const cutRate=24;
export function cutLength(seconds) {
  if (!Number.isInteger(seconds) || seconds<2 || seconds>60) throw new RangeError('Choose 2 to 60 whole seconds.');
  return seconds*cutRate;
}
export function splitCut(seconds, emphasis) {
  const total=cutLength(seconds);
  const shorter=Math.round(total*2/5);
  if(emphasis==='start')return total-shorter;
  if(emphasis==='end')return shorter;
  if(emphasis==='even')return total/2;
  throw new RangeError('Choose which shot should last longer.');
}
export function cutFrames(seconds,cut) {
  const total=cutLength(seconds);
  if (!Number.isInteger(cut) || cut<=0 || cut>=total) throw new RangeError('Leave at least one frame for each shot.');
  return {total,first:cut,second:total-cut};
}
export function cutAt(frame) {
  if (!Number.isInteger(frame) || frame<0 || frame>60*cutRate) throw new RangeError('Choose a whole frame on the rehearsal clock.');
  return Math.floor(frame/cutRate)+'s '+String(frame%cutRate).padStart(2,'0')+'f';
}

export function fitStill(width,height,position=50) {
  if(![width,height,position].every(Number.isFinite) || width<=0 || height<=0 || position<0 || position>100)
    throw new RangeError('Choose a view inside the still.');
  const w=Math.min(width,height*9/16), h=Math.min(height,width*16/9);
  return {left:(width-w)*position/100,top:(height-h)*position/100,width:w,height:h};
}
