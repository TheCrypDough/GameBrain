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

// Each source is used once, at its original speed. Because the split is
// the first frame of the second image, moving it one tick later spends
// one more frame from the first source and releases one from the second.
export function cutSupply(seconds,cut,first,second) {
  const {total}=cutFrames(seconds,cut);
  if(![first,second].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=999999)){
    throw new RangeError('Use 1 to 999999 whole frames per shot, or leave both lengths blank.');
  }
  const min=Math.max(1,total-second), max=Math.min(total-1,first);
  const missing=Math.max(0,total-first-second);
  const nearest=missing?null:Math.min(max,Math.max(min,cut));
  return {min,max,missing,nearest};
}

export function frameCount(n){
  return n+(n===1?' frame':' frames');
}

export function supplyNote(seconds,cut,first,second) {
  const {min,max,nearest,missing}=cutSupply(seconds,cut,first,second);
  if(missing)return 'The two shots supply '+frameCount(first+second)+' of '+cutLength(seconds)+'. Short by '+frameCount(missing)+(missing%cutRate===0?' ('+missing/cutRate+'s)':'')+'. Moving the cut cannot fill the gap. Shorten the teaser or find more approved footage.';
  const range=min===max?'Only a cut at frame '+min+' fits.':'Cut between frames '+min+' and '+max+', inclusive.';
  return (nearest===cut?'This timing fits. ':'Move the cut '+frameCount(Math.abs(nearest-cut))+(nearest<cut?' earlier. ':' later. '))+range;
}
