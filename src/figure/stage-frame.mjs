import {modelSlot} from './stage-model.mjs';
import {decodePlate,photoSet} from './stage-photo.mjs';
import {lensPass} from './stage-material.mjs';
import * as T from '../cast/three.module.js';
import {shotStyle} from './stage-style.mjs';
import {stageTime,frameAt,fps} from './stage.mjs';
import {scenery} from './stage-set.mjs';
import {lighting} from './recipe.mjs';
import {mark,performer,frameCamera} from './stage-blocking.mjs';
import {exterior} from './stage-landscape.mjs';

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
  const actors=figures.map(data=>performer(T,scene,data));
  function picture(n,plan=initial,factor=scale,compare=false,mouths=initial.mouths,control){
    const {width,height}=stageTime(plan);
    const w=Math.round(width*factor),h=Math.round(height*factor);
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    const site=plan.site;
    const keyForSet=site?JSON.stringify([site.land,site.surface,site.point]):plan.set;
    if(keyForSet!==set){
      environment?.dispose();
      scene.background=scene.fog=null;
      environment=site?exterior(site):plan.set==='photo'?photoSet(scene,image):scenery(T,scene,plan.set);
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
    const focus=control?control.frame(scene,camera,subjects,w,h):frameCamera(T,camera,subjects,plan,n,w,h);
    const {distance,strength}=focus;
    picture.focus=focus;
    const keyed=plan.set==='key';
    const style=keyed?null:shotStyle(plan,frameAt(plan,n).shot);
    const paint=(world,view)=>lens.render(world,view,w,h,distance,keyed?0:strength,style,compare,focus.a!==undefined);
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
    const actor=performer(T,scene,data);
    actors[0].dispose();
    actors[0]=actor;
  };
  picture.cast=(data)=>{
    while(actors.length>1)actors.pop().dispose();
    if(data)actors.push(performer(T,scene,data));
  };
  picture.close=()=>{
    for(const a of actors)a.dispose();
    for(const slot of Object.values(models))slot.close();
    abortPhoto();image?.dispose();
    lens.dispose();environment?.dispose();key.shadow.dispose();renderer.dispose();
  };
  return picture;
}
