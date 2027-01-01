import * as T from '../cast/three.module.js';
import {buildActor} from './mesh.mjs';
import {action} from './action.mjs';
import {lensPass} from './stage-material.mjs';
import {lighting} from './viewer.mjs';
import {garden} from './game-garden.mjs';
import {moves} from './recipe.mjs';

export function playStage(canvas,figure,visitor,gesture=null){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.05,100);
  const [sky,earth,ambient,main,intensity,rimColor,rimLevel]=lighting[figure.light];
  const sun=new T.DirectionalLight(main,intensity);
  sun.position.set(-6.3,8.7,5.4);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.normalBias=.011;sun.shadow.bias=-.00028;
  Object.assign(sun.shadow.camera,{left:-10,right:10,top:9,bottom:-8,near:.12,far:28});
  sun.shadow.camera.updateProjectionMatrix();
  const rim=new T.DirectionalLight(rimColor,rimLevel*.7);
  rim.position.set(3,3,-4.4);
  scene.add(new T.HemisphereLight(sky,earth,ambient),sun,rim);
  const update=garden(scene);
  function performer(figure,signal=null){
    const rig=buildActor(T,figure);
    rig.base.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
    const player=new T.Group();player.add(rig.base);scene.add(player);
    const contact=new T.Mesh(new T.PlaneGeometry(1.55,1.35),new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:'varying vec2 v;void main(){vec2 p=v-.5;gl_FragColor=vec4(.073,.045,.023,.47*exp(-24.*dot(p,p)));}'
    }));
    contact.rotation.x=-Math.PI/2;contact.position.y=.017;player.add(contact);
    const mixer=new T.AnimationMixer(rig.base),actions=new Map();
    for(const motion of Object.keys(moves)){
      const clip=action(T,rig,{...figure,motion,travel:false},signal);
      const target=mixer.clipAction(clip);
      target.paused=true;
      actions.set(motion,target);
    }
    let last,from,blend=0;
    function animate(state,dt,step){
      const active=actions.get(state.motion);
      if(active!==last){
        from?.stop();from=last;
        active.reset().play();active.paused=true;
        blend=from?.isScheduled()?0:1;
        last=active;
      }
      blend=Math.min(1,blend+dt/.085);
      if(from){
        from.setEffectiveWeight(1-blend);
        if(blend>=1){from.stop();from=null;}
      }
      // Pose holds change only the rig. Collision, travel and camera tracking
      // continue to use the original phase and full input frame rate.
      const seconds=state.phase*active.getClip().duration;
      active.time=step>1?Math.floor(seconds*24/step)*step/24:seconds;
      active.setEffectiveWeight(blend);
      mixer.update(0);
      player.position.set(state.x,0,state.z);player.rotation.y=state.yaw;
    }
    return {animate,close:()=>mixer.stopAllAction()};
  }
  const hero=performer(figure,gesture),npc=visitor&&performer(visitor.figure);
  let time=0,film;
  function draw(state,dt,guest,look){
    const ratio=Math.min(1.6,devicePixelRatio);
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio));
    const h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    time+=dt;
    update(state,time);
    hero.animate(state,dt,look?.step);
    npc?.animate(guest,dt,look?.step);
    const {x,z,view}=state;
    camera.aspect=w/h;
    const k=Math.max(1,1.04/camera.aspect);
    camera.fov=view==='lane'?26:38;
    if(view==='above'){
      camera.position.set(x*.63,9*k,z*.62+3.7*k);
      camera.lookAt(x*.63,0,z*.62);
    }else if(view==='lane'){
      camera.position.set(x,1.32,7.8*k);camera.lookAt(x,1.15,0);
    }else if(guest){
      const span=Math.hypot(guest.x-x,guest.z-z);
      const weight=Math.min(.5,Math.max(0,(4.1-span)*.31));
      const cx=x+weight*(guest.x-x),cz=z+weight*(guest.z-z);
      const inset=Math.min(1,span/2.6);
      camera.position.set(cx,(2.04+inset*.42)*k,cz+(3.94+inset*.65)*k);
      camera.lookAt(cx,1.01,cz);
    }else{
      camera.position.set(x,2.64*k,z+4.48*k);
      camera.lookAt(x,1.02,z);
    }
    camera.updateProjectionMatrix();
    if(look){
      film??=lensPass(renderer);
      film.render(scene,camera,w,h,1,0,look,false);
    }else renderer.render(scene,camera);
  }
  function close(){
    hero.close();npc?.close();film?.dispose();
    const items=new Set();
    scene.traverse(item=>{
      if(item.isSkinnedMesh)items.add(item.skeleton);
      if(item.geometry)items.add(item.geometry);
      if(item.material)items.add(item.material);
      if(item.isInstancedMesh)items.add(item);
    });
    for(const item of items)item.dispose();
    scene.background.dispose();sun.shadow.dispose();renderer.dispose();
  }
  return {draw,close};
}
