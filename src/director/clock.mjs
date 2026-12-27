// Keep browser rehearsal and saved directions on the same frame boundaries.
// Only editor trims use rounded milliseconds. Never round each shot in isolation.
export function filmClock(lengths){
  let end=0;
  return lengths.map(frames=>{
    const start=end;
    end+=frames;
    return {start,end,frames,startMs:Math.round(start*1000/24),endMs:Math.round(end*1000/24)};
  });
}

// A frame belongs to one placement, even when the picture occurs twice.
export function filmMark(lengths,frame){
  if(!Number.isSafeInteger(frame)||frame<0)return null;
  const clock=filmClock(lengths);
  const index=clock.findIndex(s=>frame<s.end);
  return index<0?null:{frame,shot:index+1,offset:frame-clock[index].start};
}
