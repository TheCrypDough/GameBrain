// Give each named action a photograph before distributing extra pictures.
// Split the longest average hold next, then round cumulative boundaries
// inside the action. Each proposed action still starts on its exact frame.
export function fitPictures({poses,frames,pace},count){
  if(pace&&count!==pace.count)return null;
  if(count<poses.length||count>frames)return null;
  const sizes=poses.map(()=>1);
  for(let rest=count-poses.length;rest>0;rest--){
    let best=0;
    for(let i=1;i<sizes.length;i++){
      if(poses[i].hold*sizes[best]>poses[best].hold*sizes[i])best=i;
    }
    sizes[best]++;
  }
  return poses.flatMap(({hold,note},i)=>{
    const n=sizes[i],edge=j=>Math.round(j*hold/n);
    return Array.from({length:n},(_,j)=>({note,hold:edge(j+1)-edge(j),part:j+1,count:n}));
  });
}
