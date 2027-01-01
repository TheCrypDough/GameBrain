// Sample the visible surface of the selected object. Use the real mesh
// for each prop and small joint bounds for the stock cast. Imported art,
// backdrops and foreground layers still need the director's eye.
export function findAngle(T,items,index,actors,camera,frameCamera,plan,source,w,h){
  const target=items[index],boxes=[];
  for(const actor of actors)actor.traverseVisible(node=>{
    if(!node.isMesh)return;
    if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
    boxes.push(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld));
  });
  const other=items.filter(item=>item!==target);
  const box=new T.Box3().setFromObject(target,true);
  const point=new T.Vector3(),screen=new T.Vector2(),contact=new T.Vector3(),ray=new T.Raycaster();
  const hits=[];
  function score(yaw,height){
    const view={...source,yaw,height};
    frameCamera(T,camera,[],{...plan,shots:[view]},0,w,h);
    camera.updateMatrixWorld();
    let l=1,r=-1,b=1,t=-1;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      point.set(x,y,z).project(camera);
      l=Math.min(l,point.x);r=Math.max(r,point.x);b=Math.min(b,point.y);t=Math.max(t,point.y);
    }
    let total=0,clear=0;
    for(let i=0;i<7;i++)for(let j=0;j<7;j++){
      screen.set(Math.max(-1,l)+(Math.min(1,r)-Math.max(-1,l))*(i+.5)/7,
        Math.max(-1,b)+(Math.min(1,t)-Math.max(-1,b))*(j+.5)/7);
      ray.setFromCamera(screen,camera);
      hits.length=0;ray.far=Infinity;
      ray.intersectObject(target,true,hits);
      if(!hits.length)continue;
      const weight=i===3&&j===3?3:1;
      total+=weight;
      ray.far=hits[0].distance-.002;
      if(boxes.some(bounds=>ray.ray.intersectBox(bounds,contact)&&contact.distanceTo(camera.position)<ray.far))continue;
      hits.length=0;
      ray.intersectObjects(other,true,hits);
      if(!hits.length)clear+=weight;
    }
    return total?clear/total:0;
  }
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
