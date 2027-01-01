import {opticsAt} from './stage-optics.mjs';
import {discard} from './stage-set.mjs';
import {directions,actingLayer} from './stage-acting.mjs';
import {exposure} from './stage-style.mjs';
import {mouth} from '../cast/model.mjs';
import {buildActor} from './mesh.mjs';
import {action} from './action.mjs';
import {timing} from './recipe.mjs';
import {actorFocus} from './stage-focus.mjs';
import {frameAt,poseFrame,fps} from './stage.mjs';

// The browser director and engine downloads share the same lens, marks,
// subject heights and animation samples. No renderer or DOM is required.
const angles={inward:60,open:27,forward:0,away:-56};
export function mark(plan,pair,side){
  const x=pair?-side*plan.gap/2:0,yaw=pair?angles[plan.marks]*side:0;
  const glance=(side===1?plan.a:plan.b)?.glance;
  if(!glance)return {x,yaw};
  // Set the stance once. A distant mark behind a shoulder should never
  // force a spinning neck or turn the feet during the shot.
  const [px,,pz]=glance.point,dx=px-x*10;
  if(Math.hypot(dx,pz)<100)return {x,yaw};
  const delta=Math.atan2(dx,pz)-yaw*Math.PI/180;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI;
  return {x,yaw:yaw+Math.sign(turn)*Math.max(0,Math.abs(turn)-40)};
}

export function performer(T,scene,data){
  const rig=buildActor(T,data);
  const group=new T.Group();
  scene.add(group);group.add(rig.base);
  const mixer=new T.AnimationMixer(rig.base);
  const clip=action(T,rig,{...data,travel:true});
  const acting=actingLayer(rig);
  mixer.clipAction(clip).setLoop(T.LoopOnce,1).play().clampWhenFinished=true;
  const box=new T.Box3().setFromObject(rig.base,true);
  const top=box.max.y+(data.motion==='jump' ? .48 :data.motion==='run' ? .2 :.08);
  const headRadius=(new T.Box3().setFromObject(rig.head,true).getSize(new T.Vector3())).y*.5;
  const face=new T.Vector3();
  const {stride}=timing(data);
  rig.base.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
  function place(plan,n,pair,side,[open,width]=[0,100]){
    const player=side===1?plan.a:plan.b;
    const key=exposure(n,player,plan.style?.step);
    const time=poseFrame(data,player,key)/fps;
    acting.restore();
    mixer.setTime(time);
    const {x,yaw}=mark(plan,pair,side);
    group.position.set(x/100,0,0);
    group.rotation.y=yaw*Math.PI/180;
    const turn=pair?side*Math.min(48,90-angles[plan.marks]):16;
    // A travel take can enter from one full stride behind its mark.
    // Otherwise keep the action in place, as in Performance Studio.
    rig.base.position.z=player.finish==='enter'?-stride:-rig.frame.position.z;
    acting.apply(directions(plan,side===1?'a':'b'),key,side,turn,player.glance);
    rig.opening.scale.set(...mouth.opening(open/100));
    rig.lower.position.set(...mouth.position(open/100));
    rig.lower.scale.set(...mouth.lower(open/100));
    rig.lipFrame.scale.set(...mouth.frame(width/100));
    rig.head.getWorldPosition(face);
    return [time,rig.base.position.z+rig.frame.position.z];
  }
  return {top,face,headRadius,monitor:group,place,animation:{rig,clip},show(visible){group.visible=visible;},dispose(){
    mixer.stopAllAction();mixer.uncacheRoot(rig.base);
    scene.remove(group);discard(group);
  }};
}

// A consequence keeps its set changes even on ordinary floor marks.
// Only an object destination carries the player position into the shot.
export function playbackState(playback){
  const outcome=playback?.outcome;
  return {
    control:outcome?null:playback,
    arrival:outcome?.floor?.routes[outcome.chosen].face?outcome:null,
    reaction:outcome??playback?.reaction
  };
}

// Resume the recorded performance at the position actually reached,
// including manual stops near the edge of the interaction circle. Move
// a following lens by the same distance. Set marks and tracks stay put.
export function rejoinPlayer(T,play,camera,subjects,plan,n,focus){
  const {slot,x,z,yaw}=play,actor=subjects[slot==='b'?1:0];
  const root=actor.monitor,rig=actor.animation?.rig;
  const {shot,local}=frameAt(plan,n);
  const travel=rig?rig.base.position.z+rig.frame.position.z:0;
  const was=root.localToWorld(new T.Vector3(0,0,travel));
  root.worldToLocal(actor.face);
  if(rig){
    rig.base.position.z-=travel;
    actor.face.z-=travel;
  }
  root.position.x=x;root.position.z=z;
  root.rotation.y=yaw+(plan[slot].avatar?.yaw??0)*Math.PI/180;
  root.localToWorld(actor.face);
  if(!shot.track&&(shot.view===slot||shot.view==='stage'&&subjects.length===1)){
    camera.position.x+=x-was.x;
    camera.position.z+=z-was.z;
    camera.updateMatrixWorld();
  }
  return shot.pull?actorFocus(T,camera,subjects,shot.pull[local]):focus;
}

// Screen-space reference points for the private cut comparison. A mark can
// fall inside the frame even when another object hides it.
export function screenMarks(T,camera,actors,piece){
  camera.updateMatrixWorld();
  const marks=actors.map((a,i)=>[i?'B':'A',a.face.clone()]);
  if(piece)marks.push(['P',new T.Vector3(piece.x/100,(piece.y+piece.height/2)/100,piece.z/100)]);
  return marks.flatMap(([label,point])=>{
    const {x,y,z}=point.project(camera);
    return Math.abs(x)<=1&&Math.abs(y)<=1&&Math.abs(z)<=1?[{label,x:(x+1)/2,y:(1-y)/2}]:[];
  });
}

// A 200 mm portrait of two full-height performers can start more than
// 150 metres away. Match the distance range used by Blender and returns.
export function stageCamera(T){
  return new T.PerspectiveCamera(30,1,.04,2600);
}

// Fit a fixed mark measured from a prop's world-space bounds. The lens
// can move or zoom independently. Removing scenery leaves the empty mark.
function objectCamera(T,camera,shot,local,w,h){
  const [x,y,z,width,height,depth]=shot.target.map(n=>n/1000);
  const {t,mm,arm:lens}=opticsAt(shot,local),aspect=w/h;
  const arc=shot.move==='left'?-1:shot.move==='right'?1:0;
  const yaw=(shot.yaw+arc*(t-.5)*24)*Math.PI/180;
  let pitch=shot.height==='high' ? .39:shot.height==='low'?-.105:.025;
  const framing={room:1.55,full:1.11,medium:.78,close:.5}[shot.size];
  const radius=Math.hypot(width,depth);
  const projected=Math.abs(Math.sin(pitch))*radius+Math.cos(pitch)*height;
  const span=Math.max(.22,radius/aspect,projected);
  const push=shot.move==='in'?1-t:shot.move==='out'?t:0;
  const arm=(span*framing*lens/20.25+.5*Math.hypot(radius,height))*(1+.24*push);
  if(y+arm*Math.sin(pitch)<.125)pitch=Math.asin(Math.min(1,(.125-y)/arm));
  camera.aspect=aspect;
  camera.fov=2*Math.atan(10.125/mm)*180/Math.PI;
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  const centre=new T.Vector3(x,y,z);
  camera.position.multiplyScalar(arm).add(centre);
  camera.lookAt(centre);camera.updateProjectionMatrix();
  return {distance:arm,strength:{deep:0,soft:3,shallow:10}[shot.focus]};
}

export function frameCamera(T,camera,actors,plan,n,w,h){
  const {shot,local}=frameAt(plan,n);
  if(shot.track){
    const [x,y,z,qx,qy,qz,qw,fov,distance,strength]=shot.track[local];
    camera.aspect=w/h;camera.fov=fov;
    camera.position.set(x,y,z);
    camera.quaternion.set(qx,qy,qz,qw).normalize();
    camera.updateProjectionMatrix();
    return shot.pull?actorFocus(T,camera,actors,shot.pull[local]):{distance,strength};
  }
  if(shot.view==='detail'){
    const focus=objectCamera(T,camera,shot,local,w,h);
    return shot.pull?actorFocus(T,camera,actors,shot.pull[local]):focus;
  }
  const {t,mm,arm:distanceLens}=opticsAt(shot,local);
  const stage=shot.view==='stage',pair=actors.length===2;
  const main=actors[shot.view==='b'?1:0];
  const height=stage?Math.max(...actors.map(a=>a.top)):main.top;
  const room=shot.size==='room',close=shot.size==='close',full=room||shot.size==='full';
  const aspect=w/h;
  const face=main.face;
  // Extra headroom for raised hands, and enough width to extend an
  // arm on a portrait frame. Existing shot sizes keep their exact aim.
  const centre=new T.Vector3(0,height*(room ? .59 : .48),0);
  if(!full){
    centre.copy(face);
    centre.y-=close ? .022 :height*.141;
    if(stage&&pair)centre.lerp(actors[1].face,.5).setX(0);
  }
  if(!stage&&full){centre.x=face.x;centre.z=face.z;}
  if(!stage&&pair&&!full)centre.x+=shot.view==='a' ? .087 :-.087;
  const margin=room?1.45:full?1.14:close ? .435 :.7;
  let span=height*margin;
  if(close)span=Math.max(span,main.headRadius*2.96+.087);
  if(stage&&pair)span=Math.max(span,(plan.gap/100+(full?1.52:1.12))/aspect);
  else span=Math.max(span,(full?1.34:close ? .61 :1.05)/aspect);
  if(room)span=Math.max(span,(height*1.2+(stage&&pair?plan.gap/100:0))/aspect);
  // With framing held, distance scales with focal length. With distance
  // held, only the field of view changes. A push or arc can still run.
  camera.aspect=aspect;
  camera.fov=2*Math.atan(10.125/mm)*180/Math.PI;
  const push=shot.move==='in'?1-t:shot.move==='out'?t:0;
  const arm=span*distanceLens/20.25*(1+.24*push);
  const arc=shot.move==='left'?-1:shot.move==='right'?1:0;
  const reverse=pair&&!stage&&plan.marks==='inward'?(shot.view==='a'?29:-29):0;
  const yaw=(reverse+shot.yaw+arc*(t-.5)*24)*Math.PI/180;
  let pitch=shot.height==='high' ? .23 :shot.height==='low'?-.095:full ? .016 :.007;
  // A long lens can put the low rig below the deck. Ease the optical
  // centre toward 12 cm above the floor, keeping the target and arm length
  // intact. Match the incoming slope at 20 cm so a push has no hard stop.
  const y=centre.y+arm*Math.sin(pitch);
  if(shot.height==='low'&&y<.2){
    const lift=.12+.08/(1+(.2-y)/.08);
    pitch=Math.asin(Math.min(1,(lift-centre.y)/arm));
  }
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  camera.position.multiplyScalar(arm).add(centre);
  camera.lookAt(centre);camera.updateProjectionMatrix();
  if(shot.pull)return actorFocus(T,camera,actors,shot.pull[local]);
  return {distance:arm,strength:{deep:0,soft:3,shallow:10}[shot.focus]};
}


export function modelPlacement(T,scene,animations,release){
  scene.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(scene,true);
  const centre=bounds.getCenter(new T.Vector3());
  const height=bounds.max.y-bounds.min.y;
  if(![...centre,height].every(Number.isFinite)||height<=1e-6||
    animations.some(clip=>!clip.validate()||!Number.isFinite(clip.duration)))throw new Error('Check the model and its motion.');
  const pivot=new T.Group(),origin=new T.Group();
  pivot.add(origin);origin.add(scene);
  origin.position.set(-centre.x,-bounds.min.y,-centre.z);
  const aim=scene.getObjectByName('AimPoint');
  const reference=aim?.getWorldPosition(new T.Vector3());
  const rest=new T.Vector3(),face=new T.Vector3();
  const mixer=new T.AnimationMixer(scene);
  const info=animations.map((action,i)=>({number:i+1,frames:Math.ceil(action.duration*fps),head:!!aim}));
  let active,shadow;
  function place(n,piece,step){
    const {x,y,z,speed,delay,motion}=piece;
    pivot.scale.setScalar(piece.height/(100*height));
    pivot.position.set(x/100,y/100,z/100);
    pivot.rotation.y=piece.yaw*Math.PI/180;
    if(shadow!==piece.shadow){
      shadow=piece.shadow;
      scene.traverse(node=>{if(node.isMesh){node.castShadow=shadow;node.receiveShadow=true;}});
    }
    if(active!==motion){
      mixer.stopAllAction();
      active=motion;
    }
    if(!active)return 0;
    const clip=animations[active-1];
    if(!clip)throw new Error('Missing model action.');
    const t=Math.max(0,exposure(n,{delay},step)-delay)*speed/(100*fps);
    const time=piece.repeat&&clip.duration?t%clip.duration:Math.min(t,clip.duration);
    // Restart sampling on each seek, including jumps out of an end hold.
    const action=mixer.clipAction(clip).reset().setLoop(T.LoopOnce,1);
    action.clampWhenFinished=true;
    action.play();
    mixer.setTime(time);
    return time;
  }
  function subject({eyes,height:cm,track}){
    const top=cm/100;
    face.copy(pivot.position);
    face.y+=top*eyes/100;
    // Preserve the creator's eye line. A rig's head bone may be at
    // the neck. Only add its change in position since the rest pose.
    if(track&&aim){
      rest.copy(reference);
      pivot.localToWorld(rest);
      aim.getWorldPosition(delta);
      face.add(delta.sub(rest));
    }
    return {face,top,headRadius:top*.126};
  }
  const delta=new T.Vector3();
  return {pivot,origin,height,info,place,subject,close(){
    mixer.stopAllAction();mixer.uncacheRoot(scene);
    pivot.removeFromParent();release(scene);
  }};
}
