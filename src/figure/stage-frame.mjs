import {modelSlot} from './stage-model.mjs';
import {decodePlate,photoSet} from './stage-photo.mjs';
import {exposure} from './stage-style.mjs';
import {lensPass} from './stage-material.mjs';
import * as T from '../cast/three.module.js';
import {mouth} from '../cast/model.mjs';
import {buildActor} from './mesh.mjs';
import {action} from './action.mjs';
import {lighting} from './viewer.mjs';
import {timing} from './recipe.mjs';
import {stageTime,frameAt,poseFrame,fps} from './stage.mjs';
import {scenery,discard} from './stage-set.mjs';
import {exterior} from './stage-landscape.mjs';

const angles={inward:60,open:27,forward:0,away:-56};
function mark(plan,pair,side){
  return {x:pair?-side*plan.gap/2:0,yaw:pair?angles[plan.marks]*side:0};
}

function performer(scene,data){
  const rig=buildActor(T,data);
  const group=new T.Group();
  scene.add(group);group.add(rig.base);
  const mixer=new T.AnimationMixer(rig.base);
  const clip=action(T,rig,{...data,travel:true});
  mixer.clipAction(clip).setLoop(T.LoopOnce,1).play().clampWhenFinished=true;
  const box=new T.Box3().setFromObject(rig.base,true);
  const top=box.max.y+(data.motion==='jump' ? .48 :data.motion==='run' ? .2 :.08);
  const headRadius=(new T.Box3().setFromObject(rig.head,true).getSize(new T.Vector3())).y*.5;
  const face=new T.Vector3();
  const {stride}=timing(data);
  rig.base.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
  function place(plan,n,pair,side,[open,width]=[0,100]){
    const player=side===1?plan.a:plan.b;
    mixer.setTime(poseFrame(data,player,exposure(n,player,plan.style?.step))/fps);
    const {x,yaw}=mark(plan,pair,side);
    group.position.x=x/100;
    group.rotation.y=yaw*Math.PI/180;
    // A travel take can enter from one full stride behind its mark.
    // Otherwise keep the action in place, as in Performance Studio.
    rig.base.position.z=player.finish==='enter'?-stride:-rig.frame.position.z;
    rig.opening.scale.set(...mouth.opening(open/100));
    rig.lower.position.set(...mouth.position(open/100));
    rig.lower.scale.set(...mouth.lower(open/100));
    rig.lipFrame.scale.set(...mouth.frame(width/100));
    rig.head.getWorldPosition(face);
  }
  return {top,face,headRadius,place,show(visible){group.visible=visible;},dispose(){
    mixer.stopAllAction();mixer.uncacheRoot(rig.base);
    scene.remove(group);discard(group);
  }};
}

function frameCamera(camera,actors,plan,n,w,h){
  const {shot,local}=frameAt(plan,n);
  const r=local/(shot.frames-1),t=r*r*(3-2*r);
  const stage=shot.view==='stage',pair=actors.length===2;
  const main=actors[shot.view==='b'?1:0];
  const height=stage?Math.max(...actors.map(a=>a.top)):main.top;
  const close=shot.size==='close',full=shot.size==='full';
  const aspect=w/h;
  const face=main.face;
  const centre=new T.Vector3(0,height*.48,0);
  if(!full){
    centre.copy(face);
    centre.y-=close ? .022 :height*.141;
    if(stage&&pair)centre.lerp(actors[1].face,.5).setX(0);
  }
  if(!stage&&full){centre.x=face.x;centre.z=face.z;}
  if(!stage&&pair&&!full)centre.x+=shot.view==='a' ? .087 :-.087;
  const margin=full?1.14:close ? .435 :.7;
  let span=height*margin;
  if(close)span=Math.max(span,main.headRadius*2.96+.087);
  if(stage&&pair)span=Math.max(span,(plan.gap/100+(full?1.52:1.12))/aspect);
  else span=Math.max(span,(full?1.34:close ? .61 :1.05)/aspect);
  // Lens changes perspective while the selected size sets the framing.
  camera.aspect=aspect;
  camera.fov=2*Math.atan(10.125/shot.lens)*180/Math.PI;
  const push=shot.move==='in'?1-t:shot.move==='out'?t:0;
  const arm=span*shot.lens/20.25*(1+.24*push);
  const arc=shot.move==='left'?-1:shot.move==='right'?1:0;
  const reverse=pair&&!stage&&plan.marks==='inward'?(shot.view==='a'?29:-29):0;
  const yaw=(reverse+shot.yaw+arc*(t-.5)*24)*Math.PI/180;
  const pitch=shot.height==='high' ? .23 :shot.height==='low'?-.095:full ? .016 :.007;
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  camera.position.multiplyScalar(arm).add(centre);
  camera.lookAt(centre);camera.updateProjectionMatrix();
  return {distance:arm,strength:{deep:0,soft:3,shallow:10}[shot.focus]};
}

export function setup({figures,plan:initial},canvas=document.createElement('canvas'),scale=1){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.04,150);
  const key=new T.DirectionalLight(),rim=new T.DirectionalLight(),fill=new T.HemisphereLight();
  key.position.set(-4,6.5,3.8);
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias=.005;key.shadow.bias=-.00025;
  Object.assign(key.shadow.camera,{left:-3.2,right:3.2,top:3.8,bottom:-1.86,near:.1,far:18});
  key.shadow.camera.updateProjectionMatrix();
  rim.position.set(2.38,3.4,-3.67);
  scene.add(key,rim,fill,key.target,rim.target);
  const models={piece:modelSlot(scene),a:modelSlot(scene),b:modelSlot(scene)};
  const lens=lensPass(renderer);
  let set,environment;
  const actors=figures.map(data=>performer(scene,data));
  function picture(n,plan=initial,factor=scale,compare=false,mouths=initial.mouths,control){
    const {width,height}=stageTime(plan);
    const w=Math.round(width*factor),h=Math.round(height*factor);
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    const site=plan.site;
    const keyForSet=site?JSON.stringify([site.land,site.surface,site.point]):plan.set;
    if(keyForSet!==set){
      environment?.dispose();
      scene.background=scene.fog=null;
      environment=site?exterior(site):plan.set==='photo'?photoSet(scene,image):scenery(scene,plan.set);
      set=keyForSet;
      picture.location=environment.note;
      picture.opening=environment.opening;
    }
    const [above,below,ambient,main,power,edge,level]=lighting[plan.light];
    fill.color.setHex(above);fill.groundColor.setHex(below);fill.intensity=ambient;
    key.color.setHex(main);key.intensity=power;rim.color.setHex(edge);rim.intensity=level;
    const step=plan.style?.step;
    models.piece.place(n,plan.piece,step);
    if(actors.length<2)models.b.place(n,null,step);
    const subjects=actors.map((actor,index)=>{
      const slot=index?'b':'a',side=index?-1:1,pair=actors.length===2;
      const player=plan[slot],{avatar}=player;
      const partner=control?.other?.slot===slot;
      const playing=control?.slot===slot||partner;
      actor.show(!avatar&&!playing);
      if(!avatar){
        models[slot].place(n,null,step);
        if(!playing)actor.place(plan,n,pair,side,mouths?.[slot]?.[n]);
        return actor;
      }
      const {x,yaw}=mark(plan,pair,side);
      const pose={...avatar,x,y:0,z:0,yaw:avatar.yaw+yaw,shadow:true,delay:player.delay,repeat:player.finish==='loop'};
      const view=playing?control.avatar(n,pose,partner,yaw):pose;
      models[slot].place(view.time??n,view,step);
      return models[slot].subject(avatar);
    });
    const {distance,strength}=control?control.frame(scene,camera,subjects,w,h):frameCamera(camera,subjects,plan,n,w,h);
    const keyed=plan.set==='key';
    const paint=(world,view)=>lens.render(world,view,w,h,distance,keyed?0:strength,keyed?null:plan.style,compare);
    if(site)environment.render(scene,camera,site,n/fps,paint);
    else{
      environment.update(n,camera,plan.plate);
      paint(scene,camera);
    }
    return canvas;
  }
  let image,pendingImage;
  const abortPhoto=()=>{pendingImage?.abort();pendingImage=null;};
  picture.loadImage=async url=>{
    abortPhoto();
    const controller=new AbortController();
    pendingImage=controller;
    const next=url?await decodePlate(url,controller.signal):null;
    if(controller.signal.aborted){next?.dispose();return;}
    if(set==='photo'){
      environment.dispose();environment=null;set=null;
    }
    image?.dispose();image=next;
    pendingImage=null;
  };
  picture.loadModel=(url,slot='piece')=>models[slot].load(url);
  picture.lead=data=>{
    const actor=performer(scene,data);
    actors[0].dispose();
    actors[0]=actor;
  };
  picture.cast=(data)=>{
    while(actors.length>1)actors.pop().dispose();
    if(data)actors.push(performer(scene,data));
  };
  picture.close=()=>{
    for(const a of actors)a.dispose();
    for(const slot of Object.values(models))slot.close();
    abortPhoto();image?.dispose();
    lens.dispose();environment?.dispose();key.shadow.dispose();renderer.dispose();
  };
  return picture;
}
