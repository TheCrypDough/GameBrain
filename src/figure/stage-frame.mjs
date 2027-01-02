import {dressingRig,objectBounds} from './stage-furniture.mjs';
import {responseCamera} from './stage-dressing.mjs';
import {modelSlot} from './stage-model.mjs';
import {decodePlate,photoSet} from './stage-photo.mjs';
import {lensPass} from './stage-material.mjs';
import * as T from '../cast/three.module.js';
import {shotStyle} from './stage-style.mjs';
import {stageTime,frameAt,fps,inspectForeground} from './stage.mjs';
import {scenery,stageLight} from './stage-set.mjs';
import {lighting} from './recipe.mjs';
import {mark,performer,stageCamera,frameCamera,screenMarks,rejoinPlayer,playbackState} from './stage-blocking.mjs';
import {exterior} from './stage-landscape.mjs';

// Two camera views of the same moment, with one renderer and a single
// animation sample. Set dressing and grading can obscure the eyes. Keep
// the chosen lights and isolate the performances for this monitor only.
function closeUps(renderer,scene,camera,subjects,w,h){
  const panel=w/subjects.length;
  const saved=scene.children.map(child=>[child,child.visible]);
  const {fog,background}=scene,shadows=renderer.shadowMap.enabled;
  try{
    scene.fog=null;
    renderer.shadowMap.enabled=false;
    renderer.setScissorTest(true);
    for(const [i,{monitor,top,face,headRadius}] of subjects.entries()){
      for(const [node,visible] of saved)node.visible=visible&&(node===monitor||node.isLight===true);
      scene.background=new T.Color(i?0x382f32:0x223538);
      const height=Math.max(top*.337,headRadius*2.54);
      const aim=face.clone();
      aim.y+=.045;
      camera.aspect=panel/h;
      camera.fov=15;
      const angle=monitor.rotation.y*.82;
      camera.position.set(Math.sin(angle),.014,Math.cos(angle))
        .multiplyScalar(height/(2*Math.tan(camera.fov*Math.PI/360))).add(aim);
      camera.lookAt(aim);
      camera.updateProjectionMatrix();
      renderer.setViewport(i*panel,0,panel,h);
      renderer.setScissor(i*panel,0,panel,h);
      renderer.render(scene,camera);
    }
  }finally{
    renderer.setScissorTest(false);
    renderer.setScissor(0,0,w,h);
    renderer.setViewport(0,0,w,h);
    renderer.shadowMap.enabled=shadows;
    scene.fog=fog;
    scene.background=background;
    for(const [node,visible] of saved)node.visible=visible;
  }
}

export function setup({figures,plan:initial},canvas=document.createElement('canvas'),scale=1){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=stageCamera(T);
  const key=new T.DirectionalLight(),rim=new T.DirectionalLight(),fill=new T.HemisphereLight();
  key.position.set(-4,6.5,3.8);
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias=.005;key.shadow.bias=-.00025;
  Object.assign(key.shadow.camera,{left:-3.2,right:3.2,top:3.8,bottom:-1.86,near:.1,far:18});
  key.shadow.camera.updateProjectionMatrix();
  rim.position.set(2.38,3.4,-3.67);
  scene.add(key,rim,fill,key.target,rim.target);
  const dressing=dressingRig(T);
  scene.add(dressing.group);
  const models={piece:modelSlot(scene),a:modelSlot(scene),b:modelSlot(scene)};
  const lens=lensPass(renderer);
  let set,environment;
  const actors=figures.map(data=>performer(T,scene,data));
  function picture(n,plan=initial,factor=scale,compare=false,mouths=initial.mouths,playback,faces=false,inspect){
    const {arrival,control,reaction}=playbackState(playback);
    const {width,height}=stageTime(plan);
    const w=faces?960:Math.round(width*factor),h=faces?480:Math.round(height*factor);
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    dressing.arrange(plan.dressing);
    dressing.respond(reaction,n);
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
    const [above,below,ambient,main,power,edge,level]=stageLight(plan,lighting);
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
    camera.near=.04;
    const walk=control?.reaction;
    const insert=walk?.chosen&&walk.phase<.94&&plan.dressing?.find(item=>item.response==='detail'&&item.role===walk.chosen);
    let lensFocus;
    if(insert){
      const cue=responseCamera(insert,w/h);
      camera.fov=cue.fov;
      camera.aspect=w/h;
      camera.near=cue.near;
      camera.position.fromArray(cue.position);
      camera.lookAt(...cue.center);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      lensFocus={distance:cue.arm,strength:0};
    }else lensFocus=control?control.frame(scene,camera,subjects,w,h):frameCamera(T,camera,subjects,plan,n,w,h);
    const focus=arrival?rejoinPlayer(T,arrival,camera,subjects,plan,n,lensFocus):lensFocus;
    const {distance,strength}=focus;
    picture.focus=focus;
    if(inspect){
      const points=screenMarks(T,camera,subjects,plan.piece);
      inspect(control||faces?points:inspectForeground(points,plan.plate,camera.aspect,image?.aspect));
    }
    if(faces){
      closeUps(renderer,scene,camera,subjects,w,h);
      return canvas;
    }
    const keyed=plan.set==='key';
    const style=keyed?null:shotStyle(plan,frameAt(plan,n).shot);
    const paint=(world,view)=>lens.render(world,view,w,h,distance,keyed?0:strength,style,compare,focus.a!==undefined);
    if(site)environment.render(scene,camera,site,n/fps,paint,canvas.height);
    else{
      environment.update(n,camera,plan.plate,!!control);
      paint(scene,camera);
    }
    return canvas;
  }
  let image,pendingImage;
  const abortPhoto=()=>{pendingImage?.abort();pendingImage=null;};
  picture.angles=(index,fn)=>{
    dressing.group.updateMatrixWorld(true);
    for(const actor of actors)actor.monitor.updateMatrixWorld(true);
    return fn(T,dressing.group.children,index,actors.map(actor=>actor.monitor),stageCamera(T),frameCamera);
  };
  // Pose just the built-in cast and the props. The scan shares the
  // timeline with the monitor, but never renders or decodes a background.
  picture.poseForSightline=(plan,n,mouths)=>{
    dressing.arrange(plan.dressing);
    dressing.respond(null,n);
    for(const [index,actor] of actors.entries()){
      const slot=index?'b':'a';
      const visible=!plan[slot].avatar;
      actor.show(visible);
      if(visible)actor.place(plan,n,actors.length===2,index?-1:1,mouths?.[slot]?.[n]);
    }
  };
  picture.objectMark=index=>objectBounds(T,dressing.group.children[index]);
  picture.artwork=()=>image?.texture.image;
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
    dressing.close();
    for(const a of actors)a.dispose();
    for(const slot of Object.values(models))slot.close();
    abortPhoto();image?.dispose();
    lens.dispose();environment?.dispose();key.shadow.dispose();renderer.dispose();
  };
  return picture;
}
