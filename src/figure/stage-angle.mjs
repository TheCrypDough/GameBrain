// Compare samples of the selected prop against other meshes and small
// joint bounds for the built-in cast. Scenery, plates and imported art
// need the director's eye. The view holds the original camera target.
export function visibility(T,items,index,actors,camera,frameCamera,plan,source,w,h,cache){
  const target=items[index],boxes=[];
  for(const [i,actor] of actors.entries())actor.traverseVisible(node=>{
    if(!node.isMesh)return;
    if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
    boxes.push({i,bounds:node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld)});
  });
  const other=items.filter(item=>item!==target);
  let box;
  const point=new T.Vector3(),screen=new T.Vector2(),contact=new T.Vector3(),ray=new T.Raycaster();
  const hits=[];
  // A scan holds a single camera mark. Reuse intersections only while
  // all the stage objects are stationary. Cast boxes change on every pose.
  const fixed=plan.dressing?.some(item=>item.cue)?undefined:cache;
  function rays(yaw,height){
    const key=yaw+'/'+height;
    if(fixed?.has(key))return fixed.get(key);
    box??=new T.Box3().setFromObject(target,true);
    const view={...source,yaw,height};
    frameCamera(T,camera,[],{...plan,shots:[view]},0,w,h);
    camera.updateMatrixWorld();
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      point.set(x,y,z).project(camera);
      l=Math.min(l,point.x);r=Math.max(r,point.x);b=Math.min(b,point.y);t=Math.max(t,point.y);
    }
    if(l>=1||r<=-1||b>=1||t<=-1)return null;
    const points=[];
    for(let i=0;i<7;i++)for(let j=0;j<7;j++){
      screen.set(Math.max(-1,l)+(Math.min(1,r)-Math.max(-1,l))*(i+.5)/7,
        Math.max(-1,b)+(Math.min(1,t)-Math.max(-1,b))*(j+.5)/7);
      ray.setFromCamera(screen,camera);
      hits.length=0;ray.far=Infinity;
      ray.intersectObject(target,true,hits);
      if(!hits.length||!projected(hits[0].point))continue;
      const weight=i===3&&j===3?3:1;
      ray.far=hits[0].distance-.002;
      hits.length=0;
      ray.intersectObjects(other,true,hits);
      let part=hits[0]?.object;
      while(part?.parent&&part.parent!==target.parent)part=part.parent;
      points.push({weight,sight:ray.ray.clone(),distance:hits[0]?.distance??ray.far,
        blocker:part?'Object '+(items.indexOf(part)+1):null});
    }
    fixed?.set(key,points);
    return points;
  }
  return (yaw,height)=>{
    const points=rays(yaw,height);
    if(!points)return {score:0,cause:'Outside the frame'};
    const blockers=new Map();
    let total=0,clear=0;
    for(const {weight,sight,distance,blocker} of points){
      total+=weight;
      const actor=boxes.find(({bounds})=>sight.intersectBox(bounds,contact)&&contact.distanceTo(sight.origin)<distance);
      const name=actor?'Performer '+(actor.i?'B':'A'):blocker;
      if(name)blockers.set(name,(blockers.get(name)??0)+weight);
      else clear+=weight;
    }
    if(!total)return {score:0,cause:'No sample on the subject'};
    const cause=Array.from(blockers).sort((a,b)=>b[1]-a[1])[0]?.[0];
    return {score:clear/total,cause};
  };
  function projected(hit){
    point.copy(hit).project(camera);
    return point.z>=-1&&point.z<=1;
  }
}

export function findAngle(T,items,index,actors,camera,frameCamera,plan,source,w,h){
  const sample=visibility(T,items,index,actors,camera,frameCamera,plan,source,w,h);
  const score=(yaw,height)=>sample(yaw,height).score;
  const initial=score(source.yaw,source.height);
  let best={yaw:source.yaw,height:source.height,score:initial,initial};
  for(const height of new Set([source.height,'high','eye','low'])){
    for(const yaw of [0,-16,16,-32,32]){
      if(best.score===1)return best;
      if(yaw===source.yaw&&height===source.height)continue;
      const value=score(yaw,height);
      if(value>best.score)best={yaw,height,score:value,initial};
    }
  }
  return best;
}

// Check the most obstructed pictures first. Remove an angle immediately
// if it loses visibility anywhere, even if its average would be better.
// One step finishes the whole frame before yielding the shared rig.
export function* searchInterval(source,baseline,at){
  const heights=[...new Set([source.height,'eye','high','low'])];
  const yaws=[...new Set([source.yaw,0,-16,16,-32,32])]
    .sort((a,b)=>Math.abs(a-source.yaw)-Math.abs(b-source.yaw));
  let candidates=heights.flatMap(height=>yaws.flatMap(yaw=>
    height===source.height&&yaw===source.yaw?[]:[{height,yaw,rows:[],minimum:1,sum:0}]));
  const order=baseline.map((_,i)=>i).sort((a,b)=>baseline[a].score-baseline[b].score);
  let total=0;
  for(const [k,i] of order.entries()){
    const sample=at(i),previous=baseline[i].score;
    total+=previous;
    candidates=candidates.filter(candidate=>{
      const row=sample(candidate.yaw,candidate.height);
      if(row.score<previous)return false;
      candidate.rows[i]=row;
      candidate.sum+=row.score;
      candidate.minimum=Math.min(candidate.minimum,row.score);
      return true;
    });
    if(!candidates.length)return;
    yield k+1;
  }
  // Favour a clear worst moment, then total visibility. In a tie keep
  // the existing camera height and minimize the change in angle.
  return candidates.filter(c=>c.sum>total)
    .sort((a,b)=>b.minimum-a.minimum||b.sum-a.sum)[0];
}
