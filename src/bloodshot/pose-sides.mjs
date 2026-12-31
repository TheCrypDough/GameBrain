// Pose slots alternate actor left, actor right. The head has no partner.
export const opposite=k=>k===0?0:k%2?k+1:k-1;
const round=x=>+x.toFixed(5);

// Work from the original observations each time. Corrections and history
// stay in that coordinate system even while the rehearsal is mirrored.
export function reflectTake({width,height,fps,frames}){
  function flip(row){
    if(!row)return null;
    return row.map((_,k)=>{
      const [x,y,X,Y,Z,v,a,b,c,d,e,f]=row[opposite(k)];
      // Swapping the ears reverses the lateral axis a second time.
      // The face direction only needs its horizontal component negated.
      const point=[Math.max(-width,round(width-1-x)),y,-X,Y,Z,v];
      if(k===0&&a!==undefined)point.push(a,-b,-c,-d,e,f);
      return point;
    });
  }
  return {fps,width,height,frames:frames.map(flip)};
}

const sorted=list=>[...list].sort((a,b)=>a-b);
const at=(list,q)=>list[Math.floor((list.length-1)*q)];

// Compare both sides in the same visible frames. Measure relative to
// the nearby shoulder or hip so a camera pan or a walk is not a signal.
// Ignore isolated extremes and abstain if neither side clearly travels more.
export function compareSides({frames,width,height},k=5){
  const left=k%2?k:k-1,root=left<7?1:7;
  const samples=[];
  for(const [i,row] of frames.entries()){
    if(!row||![1,2,7,8,left,left+1].every(key=>{
      const [x,y,,,,v]=row[key];
      return v>=.65&&x>=0&&x<width&&y>=0&&y<height;
    }))continue;
    const size=Math.hypot(row[1][0]+row[2][0]-row[7][0]-row[8][0],
      row[1][1]+row[2][1]-row[7][1]-row[8][1])/2;
    if(size<8)continue;
    const point=side=>[0,1].map(axis=>(row[left+side][axis]-row[root+side][axis])/size);
    samples.push({i,points:[point(0),point(1)]});
  }
  if(samples.length<frames.length*.65)return;
  function travel(side){
    const delta=[0,1].map(axis=>{
      const values=sorted(samples.map(({points})=>points[side][axis]));
      return at(values,.9)-at(values,.1);
    });
    return Math.hypot(...delta);
  }
  const a=travel(0),b=travel(1);
  if(Math.max(a,b)<.38||Math.max(a,b)<Math.min(a,b)*1.6||Math.abs(a-b)<.23)return;
  const side=Number(b>a);
  // Find a sustained position far from rest for a human check. A single
  // uncertain sample must not pull the scrubber to a bad detection.
  const first=[0,1].map(axis=>at(sorted(samples.slice(0,3).map(s=>s.points[side][axis])),.5));
  const distances=samples.map(({points})=>Math.hypot(points[side][0]-first[0],points[side][1]-first[1]));
  let best;
  for(let n=1;n<samples.length-1;n++){
    if(samples[n+1].i-samples[n-1].i!==2)continue;
    const score=Math.min(distances[n-1],distances[n],distances[n+1]);
    if(score>.2&&(!best||score>best.score))best={i:samples[n].i,score};
  }
  if(best)return {i:best.i,k:left+side};
}
