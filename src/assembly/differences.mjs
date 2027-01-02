// Compare what is actually scheduled at each millisecond. A repeated
// Library version can appear at a different source time. No inferred
// moves or edit history based on labels, filenames or similar pixels.
function layout(shots){
  let head=0;
  return shots.map(([file,from,to,take,decision],i)=>{
    const start=head;
    head+=to-from;
    return {start,end:head,shot:i+1,file,shift:from-start,take,decision};
  });
}
export function differences(one,two){
  const left=layout(one),right=layout(two);
  const times=[...new Set([0,...left.map(s=>s.end),...right.map(s=>s.end)])].sort((a,b)=>a-b);
  const changes=[];
  for(const [i,start] of times.slice(0,-1).entries()){
    const end=times[i+1],a=left.find(s=>s.end>start),b=right.find(s=>s.end>start);
    const reason=!a?'B continues':!b?'A continues':
      a.file!==b.file?'Different clip':a.shift!==b.shift?'Different source time':
      a.take!==b.take?'Different take link':a.decision!==b.decision?'Different take review':
      a.start!==b.start?'Different shot boundary':'';
    if(reason)changes.push({start,end,a:a?.shot,b:b?.shot,reason});
  }
  return changes;
}
