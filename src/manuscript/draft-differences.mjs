// Match intact lines in order. Repeated lines aren't reliable anchors, so keep
// ambiguous blocks together. No n × m grid for two long chapters.
function unique(lines){
  const index=new Map();
  for(const [i,line] of lines.entries())if(line.trim())index.set(line,index.has(line)?-1:i);
  return index;
}

function anchors(left,right){
  const a=unique(left),b=unique(right),ends=[];
  for(const [line,x] of a){
    const y=b.get(line);
    if(x<0||y===undefined||y<0)continue;
    let low=0,high=ends.length;
    while(low<high){
      const mid=Math.floor((low+high)/2);
      if(ends[mid].y<y)low=mid+1;
      else high=mid;
    }
    ends[low]={x,y,prev:ends[low-1]};
  }
  const pairs=[];
  for(let node=ends.at(-1);node;node=node.prev)pairs.push(node);
  return pairs.reverse();
}

export function differences(first,second){
  const a=first.split('\n'),b=second.split('\n');
  const changes=[];
  let i=0,j=0;
  for(const {x,y} of [...anchors(a,b),{x:a.length,y:b.length}]){
    let endA=x,endB=y;
    while(i<endA&&j<endB&&a[i]===b[j]){i++;j++;}
    while(i<endA&&j<endB&&a[endA-1]===b[endB-1]){endA--;endB--;}
    if(i<endA||j<endB){
      changes.push({a:a.slice(i,endA).join('\n'),b:b.slice(j,endB).join('\n'),
        fromA:i+1,fromB:j+1,linesA:endA-i,linesB:endB-j});
    }
    i=x+1;
    j=y+1;
  }
  return changes;
}
