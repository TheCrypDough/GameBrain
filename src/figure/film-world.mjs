import * as T from 'three';
import {dressingRig} from './stage-furniture.mjs';
import {readDressing} from './stage-dressing.mjs';
import {scenery} from './stage-set.mjs';
import {locationGround} from './stage-ground.mjs';
import {habitat} from '../landscape/surfaces.mjs';
import {writeGlb} from '../cast/write-glb.mjs';

// Combine static instances into indexed meshes. This keeps the individual
// colours even in importers that ignore EXT_mesh_gpu_instancing.
function batch(root,name,unlit=false){
  const vertices=[],indices=[],colors=[],sway=[];
  const vertex=new T.Vector3();
  function add(geometry,matrix,tint,tree){
    const offset=vertices.length/3,p=geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      vertex.fromBufferAttribute(p,i).applyMatrix4(matrix);
      vertices.push(vertex.x,vertex.y,vertex.z);
      colors.push(tint.r,tint.g,tint.b);
      if(tree)sway.push(tree.phase,(vertex.y-tree.base)**2/tree.h);
    }
    const index=geometry.index;
    for(let i=0;i<(index?.count??p.count);i++)indices.push(offset+(index?index.getX(i):i));
  }
  function finish(){
    if(!indices.length)return;
    const geometry=new T.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(sway.length)geometry.setAttribute('uv',new T.Float32BufferAttribute(sway,2));
    geometry.computeVertexNormals();
    const paint=unlit?new T.MeshBasicMaterial({vertexColors:true}):
      new T.MeshStandardMaterial({vertexColors:true,roughness:.91});
    const mesh=new T.Mesh(geometry,paint);
    mesh.name=name;
    root.add(mesh);
  }
  return {add,finish};
}

function soundstage(key){
  const scene=new T.Scene(),set=scenery(T,scene,key),root=new T.Group();
  const paint=batch(root,'Architecture'),glow=batch(root,'Lights',true);
  scene.updateMatrixWorld(true);
  const tx=new T.Matrix4(),tint=new T.Color();
  scene.traverse(node=>{
    if(!node.isMesh||node.material.isShaderMaterial)return;
    const target=node.material.isMeshBasicMaterial?glow:paint;
    if(!node.isInstancedMesh)return target.add(node.geometry,node.matrixWorld,node.material.color);
    for(let i=0;i<node.count;i++){
      node.getMatrixAt(i,tx);
      node.getColorAt(i,tint);
      target.add(node.geometry,tx.premultiply(node.matrixWorld),tint);
    }
  });
  paint.finish();glow.finish();set.dispose();
  return root;
}

// Bake the flattened playing area, trees, shoreline and selected compass
// bearing. The native scene has editable water and daylight instead of
// depending on the web player's custom wave, wind and rain shaders.
function landscape(site,location){
  const {plan,grid,roots,east,north,height,pier}=location;
  const root=new T.Group(),ground=new T.Group();
  root.add(ground);
  ground.rotation.y=site.bearing*Math.PI/180;
  const {samples,heights,step}=grid;
  const palette=habitat[site.surface]??habitat.grove;
  const inks=palette.slice(0,9).map(t=>new T.Color('#'+t));
  const geometry=new T.PlaneGeometry(plan.span,plan.span,samples-1,samples-1);
  const p=geometry.attributes.position;
  for(let i=0;i<heights.length;i++){
    p.setXYZ(i,plan.west+i%samples*step-east,heights[i]-height,north-grid.grid.northMeters+Math.floor(i/samples)*step);
  }
  geometry.computeVertexNormals();
  const colors=new Float32Array(p.count*3),tint=new T.Color();
  for(let i=0;i<p.count;i++){
    const y=heights[i],slope=1-geometry.attributes.normal.getY(i);
    const mix=.5+.23*Math.sin(p.getX(i)*.09)+.27*Math.cos(p.getZ(i)*.07);
    tint.copy(inks[1]).lerp(inks[2],mix);
    tint.lerp(inks[0],T.MathUtils.clamp(1-(y-plan.water)/2.1,0,1));
    tint.lerp(inks[3],T.MathUtils.clamp((slope-.05)*4,0,1));
    if(y>palette[9])tint.lerp(inks[4],Math.min(1,(y-palette[9])*.19));
    tint.toArray(colors,i*3);
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  const hills=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));
  hills.name='Terrain';ground.add(hills);
  const sea=new T.Mesh(new T.PlaneGeometry(1700,1700),new T.MeshStandardMaterial({
    color:site.surface==='lunar'?0x553d99:0x236680,roughness:.28,metalness:.12
  }));
  sea.name='Water';sea.geometry.rotateX(-Math.PI/2);sea.position.y=plan.water-height;ground.add(sea);
  const tx=new T.Matrix4(),trees=batch(ground,'Woodland');
  const pine=new T.ConeGeometry(1,1,6,1,true),crown=new T.IcosahedronGeometry(1);
  const trunk=new T.CylinderGeometry(.76,1,1,5,1,true),bark=new T.Color(0x755440);
  for(const [kind,x,y,z,h,r] of roots){
    if(kind===2)continue;
    const shape=kind?crown:pine;
    const tree={phase:x*.12+y*.09,base:z-height,h};
    trees.add(trunk,tx.makeScale(.04*h,.67*h,.04*h).setPosition(x-east,z-height+.3*h,north-y),bark,tree);
    const w=h*(kind ? .27 : .32),up=h*(kind ? .33 : .91);
    trees.add(shape,tx.makeScale(w,up,w).setPosition(x-east,z-height+.66*h,north-y),inks[5+Math.abs(Math.floor(r*13))%4],tree);
  }
  trees.finish();
  if(pier){
    const boards=batch(root,'Landing'),cube=new T.BoxGeometry();
    for(let k=-10;k<=10;k++)boards.add(cube,tx.makeScale(9,.18,.285).setPosition(0,-.09,k*.29),
      new T.Color(k%2?0x875e4f:0x976d57));
    for(const x of [-4.19,4.19])for(const z of [-2.81,2.81]){
      boards.add(trunk,tx.makeScale(.17,4.6,.17).setPosition(x,-1.88,z),bark);
    }
    boards.finish();
  }
  return root;
}

export function outdoor(site){
  const location=locationGround(site);
  const {east,north,height,plan}=location;
  const weather={east,north,light:site.land.light,bearing:site.bearing,clock:site.clock,
    ...(plan.snow&&{snow:plan.snow,height}),conditions:{...plan.profile,waterLevel:plan.water-height}};
  return {weather,location};
}

export async function worldGlb(plan,location){
  const world=plan.site?landscape(plan.site,location):
    ['key','photo'].includes(plan.set)?new T.Group():soundstage(plan.set);
  world.name='Location';
  if(!plan.dressing)return writeGlb(world);
  const dressing=dressingRig(T);
  try{
    dressing.arrange(readDressing(plan.dressing));
    world.add(dressing.group);
    return await writeGlb(world);
  }finally{dressing.close();}
}
