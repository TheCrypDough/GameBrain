import * as T from '../cast/three.module.js';
import {GLTFExporter} from '../cast/GLTFExporter.js';
import {woodland} from './mesh.mjs';
import {canopy} from './canopy.mjs';
import {eye} from './scene.mjs';
import {groundColor} from './ground-color.mjs';

const vector=(x,y,z)=>new T.Vector3(x,y,z);
function part(name,geometry,material){
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;
  return mesh;
}
function paint(geometry,read){
  // RGB bytes in linear space. Plant and ground pigments are authored in sRGB.
  const count=geometry.attributes.position.count;
  const colors=new Uint8Array(count*3);
  const color=new T.Color();
  for(let i=0;i<count;i++){
    const [r,g,b]=read(i);
    color.setRGB(r,g,b,T.SRGBColorSpace);
    colors[i*3]=Math.round(255*T.MathUtils.clamp(color.r,0,1));
    colors[i*3+1]=Math.round(255*T.MathUtils.clamp(color.g,0,1));
    colors[i*3+2]=Math.round(255*T.MathUtils.clamp(color.b,0,1));
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3,true));
}
function terrain({plan,grid,surface}){
  const {samples,step,heights}=grid;
  const geometry=new T.PlaneGeometry(plan.span,plan.span,samples-1,samples-1);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const east=(i%samples)*step+plan.west;
    const south=Math.floor(i/samples)*step-grid.grid.northMeters;
    p.setXYZ(i,east,heights[i],south);
  }
  geometry.computeVertexNormals();
  const normal=geometry.attributes.normal,base=groundColor(surface,plan);
  paint(geometry,i=>base(p.getX(i),p.getY(i),p.getZ(i),normal.getY(i),normal.getZ(i)));
  return part('Terrain',geometry,new T.MeshStandardMaterial({name:'Ground',vertexColors:true,roughness:.93}));
}
function sea({plan}){
  const plane=new T.PlaneGeometry(plan.span,plan.span);
  plane.rotateX(-Math.PI*.5);
  const water=part('Water',plane,new T.MeshStandardMaterial({name:'Water',color:0x207e8f,
    side:T.DoubleSide,roughness:.22,transparent:true,opacity:.78}));
  water.position.y=plan.water;
  return water;
}
function forest({plants,surface,mode,plan}){
  const layer=new T.Group();
  layer.name='Vegetation';
  const material=new T.MeshStandardMaterial({name:'Leaves and bark',vertexColors:true,roughness:.84,side:T.DoubleSide});
  const groups=new Map();
  for(const [i,plant] of plants.entries()){
    const [type,east,north]=plant;
    const name=mode==='individual'?['Pine','Broadleaf','Shrub'][type]+'_'+(i+1):
      'Grove_'+Math.floor((east-plan.west)/64)+'_'+Math.floor((north-plan.south)/64);
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(plant);
  }
  for(const [name,group] of groups){
    const geometry=surface==='classic'?woodland(group):canopy(group,surface);
    const {color}=geometry.attributes;
    paint(geometry,i=>[color.getX(i),color.getY(i),color.getZ(i)]);
    geometry.deleteAttribute('root');
    geometry.deleteAttribute('reach');
    const mesh=part(name,geometry,material);
    if(mode==='individual'){
      const [,east,north,up]=group[0];
      geometry.translate(-east,-up,north);
      mesh.position.set(east,up,-north);
    }else{
      geometry.computeBoundingBox();
      geometry.boundingBox.getCenter(mesh.position);
      geometry.translate(-mesh.position.x,-mesh.position.y,-mesh.position.z);
    }
    layer.add(mesh);
  }
  return layer;
}
function viewCamera({view,grid,plan}){
  const {x,y,z,tx,target,tz,fov}=eye(view,grid,plan);
  const camera=new T.PerspectiveCamera(fov,16/9,.25,2600);
  camera.name='Landscape camera';
  camera.position.set(x,y,z);
  camera.lookAt(vector(tx,target,tz));
  return camera;
}

// Build an independent scene from the same grid and roots as the viewport.
// Never clone a running renderer or include editor state and private receipts.
export async function sceneFile(source){
  const scene=new T.Scene();
  scene.name='GameBrain Landscape';
  try{
    scene.add(terrain(source),sea(source),viewCamera(source));
    if(source.mode!=='bare'&&source.plants.length)scene.add(forest(source));
    return await new GLTFExporter().parseAsync(scene,{binary:true,trs:true});
  }finally{
    const materials=new Set();
    scene.traverse(node=>{
      node.geometry?.dispose();
      if(node.material)materials.add(node.material);
    });
    for(const material of materials)material.dispose();
  }
}
