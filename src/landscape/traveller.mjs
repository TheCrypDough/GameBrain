import * as T from '../cast/three.module.js';
import {action} from '../figure/action.mjs';
import {buildActor} from '../figure/mesh.mjs';
import {timing} from '../figure/recipe.mjs';
import {radians} from './traversal.mjs';

function airborne(rig,time,swim){
  const beat=time*(swim?5.3:2.5);
  rig.hips.rotation.x=swim?1.11:.96;
  rig.neck.rotation.x=swim?-.71:-.48;
  for(const {s,arm,elbow,thigh,shin,foot} of rig.sides){
    const kick=s*Math.sin(beat*2);
    arm.rotation.set(swim?-.68+s*1.29*Math.sin(beat):-.25,0,
      s*(swim ? .86+.26*s*Math.cos(beat):1.48+.05*Math.sin(beat)),'ZXY');
    elbow.rotation.x=swim?-.55-.3*Math.cos(beat):-.18;
    thigh.rotation.x=swim ? .26*kick:.1*kick;
    shin.rotation.x=swim ? .28+.27*kick:.18;
    foot.rotation.x=.4;
  }
}

// A visual layer in the 3D world. The same traversal step serves both
// cameras and the route map, so a view change never changes progress.
export function addCast(scene,{player,guest}){
  const lead=player&&addPlayer(scene,player.figure);
  const partner=guest&&addPlayer(scene,guest.figure,[guest.hello,guest.refusal,
    guest.after==='follow'?'greet':guest.after]);
  return {
    draw(subject,u,other){
      lead?.draw(subject,u);
      partner?.draw(other,u,!subject);
    },
    dispose(){lead?.dispose();partner?.dispose();}
  };
}

export function addPlayer(scene,figure,reactions=[]){
  const root=new T.Group(),rig=buildActor(T,figure);
  const mixer=new T.AnimationMixer(rig.base),layers=new Map();
  for(const motion of new Set(['still','walk','run',figure.motion,...reactions])){
    const recipe={...figure,motion,travel:false};
    const track=mixer.clipAction(action(T,rig,recipe));
    track.play();track.paused=true;
    layers.set(motion,{track,...timing(recipe)});
  }
  const sun=new T.DirectionalLight(0xffedd8,2);
  const sky=new T.HemisphereLight(0xddeeff,0xd8bd98,1.5);
  const shadow=new T.Mesh(new T.PlaneGeometry(1.6,1.34),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying vec2 v;void main(){vec2 p=v-.5;gl_FragColor=vec4(.02,.025,.04,.55*exp(-19.*dot(p,p)));}'
  }));
  root.add(rig.base,sun,sky,shadow);
  scene.add(root);
  const up=new T.Vector3(0,0,1),normal=new T.Vector3();
  function draw(subject,u,lit=true){
    root.visible=!!subject;
    if(!subject)return;
    const {player,step,site}=subject;
    const {east:x,north:y,flying,swimming}=player;
    const ground=site.ground(x,y);
    const mode=flying||swimming?'still':step.pose==='perform'?figure.motion:step.pose;
    sun.visible=sky.visible=lit;
    sun.position.copy(u.sun.value);
    sun.intensity=1.9*u.energy.value;
    sun.color.setRGB(u.sunColor.value.x,u.sunColor.value.y,u.sunColor.value.z);
    sky.intensity=.65+u.energy.value;
    for(const [name,{track,stride,seconds}] of layers){
      track.setEffectiveWeight(mode===name?1:0);
      if(mode===name)track.time=stride&&step.pose!=='perform'?
        (step.distance%stride)*seconds/stride:step.age%seconds;
    }
    mixer.update(0);
    rig.hips.rotation.x=0;
    rig.base.rotation.y=Math.PI-step.face*radians;
    const height=rig.frame.scale.y;
    let foot=ground;
    if(flying||swimming){
      airborne(rig,step.age,swimming);
      foot=(flying?player.up-.51:player.up-1.26)-rig.hips.position.y*height;
    }
    rig.base.position.set(x,foot,-y);
    shadow.visible=!swimming&&!flying;
    shadow.position.set(x,ground+.025,-y);
    normal.set(site.ground(x-.12,y)-site.ground(x+.12,y),.24,
      site.ground(x,y+.12)-site.ground(x,y-.12)).normalize();
    shadow.quaternion.setFromUnitVectors(up,normal);
  }
  return {draw,dispose(){
    scene.remove(root);
    mixer.stopAllAction();
    const parts=new Set();
    root.traverse(node=>{
      if(node.geometry)parts.add(node.geometry);
      if(node.material)parts.add(node.material);
    });
    for(const part of parts)part.dispose();
  }};
}
