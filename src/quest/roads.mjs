import {road} from './track.mjs';

export const gap=([x,z],[a,b])=>Math.hypot(x-a,z-b);
export function clearance([x,z],[a,b],[u,v]){
  const dx=u-a,dz=v-b;
  const t=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a-t*dx,z-b-t*dz);
}

// Roads can cross other towns. Walk around the buildings without making an
// extra stop. Each visit starts and finishes at the same south entrance.
const count=12,radius=1.2;
export const entrance=([x,z])=>[x,z+radius];
function lanes(points){
  const nodes=points.flatMap(([x,z])=>Array.from({length:count},(_,i)=>{
    const a=i*2*Math.PI/count;
    return [x+Math.sin(a)*radius,z+Math.cos(a)*radius];
  }));
  const links=nodes.map(()=>[]);
  for(const [i,p] of nodes.entries())for(let j=0;j<i;j++){
    const q=nodes[j];
    if(points.some(c=>clearance(c,p,q)<1.11))continue;
    const cost=gap(p,q);
    links[i].push([j,cost]);links[j].push([i,cost]);
  }
  function path(start,end){
    const distances=nodes.map(()=>Infinity),seen=new Set(),parent=[];
    distances[start]=0;
    while(!seen.has(end)){
      let best=-1,least=Infinity;
      for(let i=0;i<nodes.length;i++)if(!seen.has(i)&&distances[i]<least){
        best=i;least=distances[i];
      }
      if(best===-1)throw new Error('Make space between places to walk in 3D.');
      seen.add(best);
      for(const [j,cost] of links[best]){
        if(least+cost>=distances[j])continue;
        distances[j]=least+cost;parent[j]=best;
      }
    }
    const steps=[];
    for(let at=end;at!==start;at=parent[at])steps.unshift(nodes[at]);
    return steps;
  }
  function portal(a,b){
    const [x,z]=points[a],[u,v]=points[b];
    const offset=Math.round(Math.atan2(u-x,v-z)*count/(2*Math.PI));
    return a*count+(offset+count)%count;
  }
  return (a,b)=>{
    const from=portal(a,b),to=portal(b,a);
    return [nodes[a*count],...path(a*count,from),...path(from,to),...path(to,b*count)];
  };
}

function itinerary(points){
  let length=0;
  const spans=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],size=gap(a,b);
    const dx=b[0]-a[0],dz=b[1]-a[1];
    spans.push({a,b,start:length,size,yaw:Math.atan2(dx,dz)});
    length+=size;
  }
  function sample(distance){
    const d=Math.min(length,Math.max(0,distance));
    const {a,b,start,size,yaw}=spans.find(s=>d<s.start+s.size)??spans.at(-1);
    const t=(d-start)/size;
    return {x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,yaw};
  }
  return {length,sample,spans};
}

export function trails(data){
  const connect=lanes(data.points),paths=new Map();
  for(const id of data.roads){
    const points=connect(Number(id[0]),Number(id[1]));
    paths.set(id,itinerary(points));
    paths.set(id[1]+id[0],itinerary([...points].reverse()));
  }
  const spans=data.roads.flatMap(id=>paths.get(id).spans);
  return {
    get:(from,to)=>paths.get(''+from+to),
    near:(point,margin)=>spans.some(({a,b})=>clearance(point,a,b)<margin)
  };
}

// Choose only an available exit. A straight line crossing another road is
// never a junction. Ties favor the closer stop. Buttons reach every exit.
export function heading(data,from,choices,dx,dz){
  const [x,z]=data.points[from];
  let best=null,score=.48,nearest=Infinity;
  for(const to of choices){
    if(!data.roads.includes(road(from,to)))continue;
    const [a,b]=data.points[to],distance=Math.hypot(a-x,b-z);
    const dot=((a-x)*dx+(b-z)*dz)/(distance*Math.hypot(dx,dz));
    if(dot>score+1e-6||Math.abs(score-dot)<1e-6&&distance<nearest){
      best=to;score=dot;nearest=distance;
    }
  }
  return best;
}
