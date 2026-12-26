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
