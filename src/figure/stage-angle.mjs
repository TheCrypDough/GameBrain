// Compare samples of the selected prop against other meshes and small
// joint bounds for the built-in cast. Scenery, plates and imported art
// need the director's eye. The view holds the original camera target.
export function visibility(T,items,index,actors,camera,frameCamera,plan,source,w,h){
  const target=items[index],boxes=[];
  for(const [i,actor] of actors.entries())actor.traverseVisible(node=>{
    if(!node.isMesh)return;
    if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
    boxes.push({i,bounds:node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld)});
  });
  const other=items.filter(item=>item!==target);
  const box=new T.Box3().setFromObject(target,true);
  const point=new T.Vector3(),screen=new T.Vector2(),contact=new T.Vector3(),ray=new T.Raycaster();
  const hits=[];
  return (yaw,height)=>{
    const view={...source,yaw,height};
    frameCamera(T,camera,[],{...plan,shots:[view]},0,w,h);
    camera.updateMatrixWorld();
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      point.set(x,y,z).project(camera);
      l=Math.min(l,point.x);r=Math.max(r,point.x);b=Math.min(b,point.y);t=Math.max(t,point.y);
    }
    if(l>=1||r<=-1||b>=1||t<=-1)return {score:0,cause:'Outside the frame'};
    const blockers=new Map();
    let total=0,clear=0;
    const block=(label,weight)=>blockers.set(label,(blockers.get(label)??0)+weight);
    for(let i=0;i<7;i++)for(let j=0;j<7;j++){
      screen.set(Math.max(-1,l)+(Math.min(1,r)-Math.max(-1,l))*(i+.5)/7,
        Math.max(-1,b)+(Math.min(1,t)-Math.max(-1,b))*(j+.5)/7);
      ray.setFromCamera(screen,camera);
      hits.length=0;ray.far=Infinity;
      ray.intersectObject(target,true,hits);
      if(!hits.length||!projected(hits[0].point))continue;
      const weight=i===3&&j===3?3:1;
      total+=weight;
      ray.far=hits[0].distance-.002;
      const actor=boxes.find(({bounds})=>ray.ray.intersectBox(bounds,contact)&&contact.distanceTo(camera.position)<ray.far);
      if(actor){block('Performer '+(actor.i?'B':'A'),weight);continue}
      hits.length=0;
      ray.intersectObjects(other,true,hits);
      if(!hits.length){clear+=weight;continue}
      let part=hits[0].object;
      while(part.parent&&part.parent!==target.parent)part=part.parent;
      block('Object '+(items.indexOf(part)+1),weight);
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
