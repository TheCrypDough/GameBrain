import * as T from '../cast/three.module.js';
import {lensPass} from '../figure/stage-material.mjs';
import {canopy} from './canopy.mjs';
import {uniforms,light,terrainPaint,skyDome,groundShader,seaShader,plantShader} from './light.mjs';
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

export function eye(view,grid,plan){
  if(view.lens){
    const yaw=T.MathUtils.degToRad(view.heading),pitch=T.MathUtils.degToRad(view.pitch);
    const x=view.east,y=view.up,z=-view.north;
    const tx=x+Math.sin(yaw)*Math.cos(pitch),tz=z-Math.cos(yaw)*Math.cos(pitch);
    const target=y+Math.sin(pitch);
    return {x,y,z,tx,tz,target,fov:T.MathUtils.radToDeg(2*Math.atan(10.125/view.lens))};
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
  return {x,y,z,tx:0,tz:0,target,fov:48};
}

export function landscapeScene(canvas){
  const gpu=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  // Landscape shaders already return display RGB. Film stage supplies linear light.
  // A failed program normally logs to the console and skips a draw. Never
  // encode the remaining layers as if they were the complete landscape.
  let failed=false;
  gpu.debug.onShaderError=()=>{failed=true;};
  const grade=lensPass(gpu,true);
  const camera=new T.PerspectiveCamera(48,16/9,.25,2600);
  const scene=new T.Scene(),u=uniforms(),rain=rainfall(),sky=skyDome(u);
  const mirror=new T.WebGLRenderTarget(576,324);
  const reflector=camera.clone(),projector=new T.Matrix4();
  const land=new T.Mesh(undefined,groundShader(u)),sea=new T.Mesh(undefined,seaShader(u,mirror.texture,projector));
  land.material.side=T.DoubleSide;
  const trees=new T.Mesh(undefined,plantShader(u));
  sea.frustumCulled=false;
  scene.add(sky,land,trees,sea,rain.lines);
  let shadeAt,roots=[],performer;
  gpu.setSize(canvas.width,canvas.height,false);
  return {
    setPlayer(build){
      performer?.dispose();
      performer=build?.(scene);
    },
    setGrid(grid){
      land.geometry.dispose();
      if(sea.geometry!==land.geometry)sea.geometry.dispose();
      land.geometry=relief(grid);
      sea.geometry=land.geometry;
    },
    setPlants(plants,surface='classic'){
      terrainPaint(u,surface);
      shadeAt=null;
      roots=plants;
      trees.geometry.dispose();
      trees.visible=plants.length>0;
      trees.geometry=!trees.visible?new T.BufferGeometry():surface==='classic'?woodland(plants):canopy(plants,surface);
    },
    render({data,plan,grid,state,view,style,compare=false,subject,guest}){
      light(u,data,plan,state);
      performer?.draw(subject,u,guest);
      const actor=subject?.player;
      if(actor?.swimming)u.swimmer.value.set(actor.east,-actor.north,actor.up-1.1-plan.water,1);
      else u.swimmer.value.w=0;
      u.overhead.value=view.tilt>=78?1:0;
      if(data.light!==shadeAt){
        shadows(land.geometry,grid,roots,u.sun.value);
        shadeAt=data.light;
      }
      const {x,y,z,tx,tz,target,fov}=eye(view,grid,plan);
      if(fov!==camera.fov){
        camera.fov=fov;
        camera.near=view.lens ? .075 : .25;
        camera.updateProjectionMatrix();
        reflector.projectionMatrix.copy(camera.projectionMatrix);
        reflector.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      }
      camera.position.set(x,y,z);
      camera.lookAt(tx,target,tz);
      rain.update(camera,state);
      // Mirror across the current waterline. Exclude the water and foreground
      // rain from this pass so neither is reflected back into itself.
      if(!u.overhead.value){
        reflector.position.set(x,2*plan.water-y,z);
        reflector.up.set(0,-1,0);
        reflector.lookAt(tx,2*plan.water-target,tz);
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
      grade.render(scene,camera,canvas.width,canvas.height,1,0,style,compare);
      if(failed)throw new Error('This graphics device could not render all landscape layers.');
    },
    dispose(){
      performer?.dispose();performer=null;
      const resources=new Set();
      for(const object of scene.children){
        resources.add(object.geometry);
        resources.add(object.material);
      }
      for(const item of resources)item.dispose();
      grade.dispose();
      mirror.dispose();
      gpu.dispose();
    }
  };
}
