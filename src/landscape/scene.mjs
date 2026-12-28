import * as T from '../cast/three.module.js';
import {uniforms,light,skyDome,groundShader,seaShader,plantShader} from './light.mjs';
import {relief,woodland,rainfall,shadows} from './mesh.mjs';

export const frames={
  vista:['Vista',-18,14,225],
  water:['Low',0,6,145],
  survey:['Above',0,88,710]
};
export function angle(view){
  const [,turn,tilt,distance]=frames[view];
  return {turn,tilt,distance};
}

export function landscapeScene(canvas){
  const gpu=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  const camera=new T.PerspectiveCamera(48,16/9,.25,2600);
  const scene=new T.Scene(),u=uniforms(),rain=rainfall(),sky=skyDome(u);
  const mirror=new T.WebGLRenderTarget(576,324);
  const reflector=camera.clone(),projector=new T.Matrix4();
  const land=new T.Mesh(undefined,groundShader(u)),sea=new T.Mesh(undefined,seaShader(u,mirror.texture,projector));
  land.material.side=T.DoubleSide;
  const trees=new T.Mesh(undefined,plantShader(u));
  sea.frustumCulled=false;
  scene.add(sky,land,trees,sea,rain.lines);
  let shadeAt,roots=[];
  gpu.setSize(1152,648,false);
  return {
    setGrid(grid){
      land.geometry.dispose();
      if(sea.geometry!==land.geometry)sea.geometry.dispose();
      land.geometry=relief(grid);
      sea.geometry=land.geometry;
    },
    setPlants(plants){
      shadeAt=null;
      roots=plants;
      trees.geometry.dispose();
      trees.visible=plants.length>0;
      trees.geometry=trees.visible?woodland(plants):new T.BufferGeometry();
    },
    render({data,plan,grid,state,view}){
      light(u,data,plan,state);
      u.overhead.value=view.tilt>=78?1:0;
      if(data.light!==shadeAt){
        shadows(land.geometry,grid,roots,u.sun.value);
        shadeAt=data.light;
      }
      const turn=T.MathUtils.degToRad(view.turn),tilt=T.MathUtils.degToRad(view.tilt);
      const r=view.distance*Math.cos(tilt);
      const x=r*Math.sin(turn),z=r*Math.cos(turn);
      const target=Math.max(plan.water,grid.height(0,0));
      let y=Math.max(target+view.distance*Math.sin(tilt),grid.height(x,-z)+6,plan.water+4);
      // Keep the overview above near ridges without lifting the low shoreline view.
      if(view.tilt>=12&&view.tilt<78){
        for(let i=4;i<=10;i++){
          const t=i/10,ground=grid.height(x*t,-z*t);
          y=Math.max(y,target+(ground+5-target)/t);
        }
      }
      camera.position.set(x,y,z);
      camera.lookAt(0,target,0);
      rain.update(camera,state);
      // Mirror across the current waterline. Exclude the water and foreground
      // rain from this pass so neither is reflected back into itself.
      if(!u.overhead.value){
        reflector.position.set(x,2*plan.water-y,z);
        reflector.up.set(0,-1,0);
        reflector.lookAt(0,2*plan.water-target,0);
        reflector.updateMatrixWorld();
        projector.multiplyMatrices(reflector.projectionMatrix,reflector.matrixWorldInverse);
        u.reflected.value=1;
        sea.visible=rain.lines.visible=false;
        gpu.setRenderTarget(mirror);
        gpu.render(scene,reflector);
        gpu.setRenderTarget(null);
        sea.visible=true;
        rain.lines.visible=state.rain>0;
        u.reflected.value=0;
      }
      gpu.render(scene,camera);
    },
    dispose(){
      const resources=new Set();
      for(const object of scene.children){
        resources.add(object.geometry);
        resources.add(object.material);
      }
      for(const item of resources)item.dispose();
      mirror.dispose();
      gpu.dispose();
    }
  };
}
