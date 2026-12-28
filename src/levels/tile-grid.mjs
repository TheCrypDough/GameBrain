export const columns=24,height=14,visible=columns;
export const blank=()=>Array(height).fill(' '.repeat(columns));
export const cell=(x,y)=>Math.floor(y)*columns+Math.floor(x);
export const center=k=>({x:k%columns+.5,y:Math.floor(k/columns)+.5});

export function connections(map){
  return map.flat().map((kind,k)=>{
    if(kind==='#')return [];
    const x=k%columns,y=Math.floor(k/columns);
    return [[1,0],[0,1],[-1,0],[0,-1]]
      .filter(([i,j])=>map[y+j]?.[x+i]&&map[y+j][x+i]!=='#')
      .map(([i,j])=>cell(x+i,y+j));
  });
}

// Uniform walking cost. The same flood fill drives hearing, authored patrols,
// chases and the editor's reachability hints.
export function distances(world,from){
  const costs=new Int16Array(columns*height).fill(-1),queue=[from];
  costs[from]=0;
  for(const here of queue){
    for(const k of world.neighbors[here]){
      if(costs[k]!==-1)continue;
      costs[k]=costs[here]+1;queue.push(k);
    }
  }
  return costs;
}
export function path(world,from,to){
  const cost=distances(world,to);
  if(cost[from]<0)return [];
  const route=[from];
  while(from!==to){
    from=world.neighbors[from].find(n=>cost[n]===cost[from]-1);
    route.push(from);
  }
  return route;
}
