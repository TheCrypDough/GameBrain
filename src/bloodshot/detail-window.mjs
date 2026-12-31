// The two handles are frame indices in the excerpt, both included.
// Missing observations stay missing. Positions outside the interval are
// hidden during playback but retained with the editor's corrections.
export function within(points,span){
  if(!span)return points;
  const [from,to]=span;
  return points.map((p,i)=>i>=from&&i<=to?p:null);
}

export function availability(points){
  let count=0,streak=0,longest=0,opportunities=0;
  for(const p of points){
    if(!p){streak=0;continue;}
    if(streak===0)opportunities++;
    count++;
    longest=Math.max(longest,++streak);
  }
  return {count,longest,opportunities};
}
