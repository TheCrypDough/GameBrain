// A sound cue sets a moment, not a tracking result. User positions are
// pins. The starting track never invents a match or confidence score.
export function cueTrack(receipt,{first,frames,fps},mark){
  const {width,height,proof,digest}=receipt;
  return {first,frames,mark,fps,width,height,points:Array(frames).fill(null),proof,digest};
}

export function cueWindow(receipt,range,offset,count){
  const last=receipt.cuts.find(i=>i>offset)??range.frames;
  return [offset,Math.min(last,offset+count)-1];
}

export function cuePath(frames,[a,b],x,y){
  return Array.from({length:frames},(_,i)=>i<a||i>b?null:[x,y,i===a||i===b?'pin':'bridge']);
}
