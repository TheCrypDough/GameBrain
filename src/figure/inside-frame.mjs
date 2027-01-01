import * as T from '../cast/three.module.js';
import {mouth} from '../cast/model.mjs';
import {buildActor} from './mesh.mjs';
import {action} from './action.mjs';
import {discard} from './stage-set.mjs';
import {sides} from './inside-rules.mjs';

function puppet(root,figure){
  const group=new T.Group(),rig=buildActor(T,figure);
  group.add(rig.base);root.add(group);
  rig.base.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
  const mixer=new T.AnimationMixer(rig.base);
  const actions=new Map();
  let last,prior,blend=1,then=0;
  function show(state,step){
    const {x,z,motion,yaw,time}=state;
    group.position.set(x,0,z);
    group.rotation.y=yaw;
    if(!actions.has(motion)){
      const clip=action(T,rig,{...figure,motion,travel:false});
      actions.set(motion,mixer.clipAction(clip));
    }
    const current=actions.get(motion);
    if(current!==last){
      prior?.stop();
      prior=last;
      current.reset().play();current.paused=true;
      blend=prior?0:1;last=current;
    }
    blend=Math.min(1,blend+(time-then)/.102);then=time;
    if(prior){
      prior.setEffectiveWeight(1-blend);
      if(blend>=1){prior.stop();prior=null;}
    }
    const end=current.getClip().duration;
    const phase=state.phase*end;
    current.time=Math.min(end-.00001,step>1?Math.floor(phase*24/step)*step/24:phase);
    current.setEffectiveWeight(blend);
    mixer.update(0);
    const [open,width]=state.mouth??[0,100];
    rig.opening.scale.set(...mouth.opening(open/100));
    rig.lower.position.set(...mouth.position(open/100));
    rig.lower.scale.set(...mouth.lower(open/100));
    rig.lipFrame.scale.set(...mouth.frame(width/100));
  }
  return {show,dispose(){mixer.stopAllAction();mixer.uncacheRoot(rig.base);}};
}

function beacon(root,i,[x,z]){
  const group=new T.Group();
  group.position.set(x,.033,z);
  root.add(group);
  const paint=new T.MeshBasicMaterial({color:i?'#7bf6e8':'#ffc36b',side:T.DoubleSide});
  const ring=new T.Mesh(new T.RingGeometry(.38,.44,56),paint);
  ring.rotation.x=-Math.PI/2;
  const core=new T.Mesh(new T.CircleGeometry(.38,56),new T.MeshBasicMaterial({
    color:paint.color,transparent:true,opacity:.22,depthWrite:false}));
  core.rotation.x=-Math.PI/2;
  const marker=new T.Mesh(new T.OctahedronGeometry(.125),paint);
  const edge=new T.MeshBasicMaterial({color:'#0c1218',side:T.DoubleSide});
  const border=new T.Mesh(new T.RingGeometry(.345,.485,56),edge);
  border.rotation.x=-Math.PI/2;border.position.y=-.012;
  const line=new T.Mesh(marker.geometry,new T.MeshBasicMaterial({color:'#11151c',side:T.BackSide}));
  line.scale.setScalar(1.24);marker.add(line);
  group.add(border,ring,marker,core);
  return (state,still)=>{
    group.visible=!state.chat?.visit.conversing;
    const focus=state.side===sides[i];
    marker.visible=!focus;
    marker.position.y=.52+(still?0:Math.sin(state.time*2.7)*.058);
    marker.rotation.y=still ? .5 :state.time*1.6;
    marker.scale.y=1.38;
    core.material.opacity=focus ? .58 :.17;
    ring.scale.setScalar(focus?1.19:1);border.scale.copy(ring.scale);
  };
}

// Use the same stage, light rig, model slots and color pass as the movie.
// A controlled actor has an independent animation clock. The partner,
// prop and background stay on the exact frame handed over by the editor.
export function playerLayer(state,plan,reduced){
  const root=new T.Group();
  const rig=state.avatar?null:puppet(root,state.figure);
  const other=state.chat?.actor;
  const partner=other&&!other.avatar?puppet(root,other.figure):null;
  const markers=state.marks.map((at,index)=>beacon(root,index,at));
  const tilt=new T.Vector3(),pivot=new T.Vector3();
  let focus=0,previous=0;
  return {
    slot:state.slot,
    reaction:state,
    other,
    avatar(n,player,guest,yaw){
      const actor=guest?other:state;
      const align=other||state.floor?yaw:0;
      if(actor.controls){
        const action=actor.controls[actor.motion];
        // The film clock stops at the handoff. Walk distance or reaction
        // progress now determines the frame, independent of shot retiming.
        return {...player,x:actor.x*100,z:actor.z*100,
          yaw:player.yaw-align+actor.yaw*180/Math.PI,
          motion:action.action,time:actor.phase*action.seconds*24,delay:0,speed:100,repeat:false};
      }
      if(guest)return {...player,yaw:player.yaw-yaw+other.yaw*180/Math.PI,
        delay:0,repeat:true,time:n+Math.floor(24*other.time)};
      return {...player,x:state.x*100,z:state.z*100,
        yaw:player.yaw-align+state.yaw*180/Math.PI,delay:0,repeat:true,time:n+Math.floor(24*state.time)};
    },
    frame(scene,camera,subjects,w,h){
      if(!root.parent)scene.add(root);
      rig?.show(state,plan.style?.step??1);
      partner?.show(other,plan.style?.step??1);
      for(const show of markers)show(state,reduced);
      const tall=Math.max(1.8,...subjects.map(a=>a.top));
      const aspect=w/h;
      const speaking=!!state.chat?.visit.conversing;
      const ease=Math.min(1,(state.time-previous)*9);
      previous=state.time;
      focus=reduced?0:focus+(Number(speaking)-focus)*ease;
      const wide=Math.max(6,(tall+1.94)*1.35,9.84/aspect)+1;
      const close=Math.max((tall+.50)*1.52,3.55/aspect);
      const arm=wide+(close-wide)*focus;
      camera.aspect=aspect;camera.fov=39;
      pivot.set(other?(state.x+other.x)*.5*focus:0,tall*(.46+.08*focus),.25+.26*focus);
      const direction=other?Math.sign(other.x):0;
      tilt.set(direction*.2*focus,.32-.25*focus,1).normalize().multiplyScalar(arm);
      camera.position.copy(pivot).add(tilt);
      camera.lookAt(pivot);camera.updateProjectionMatrix();
      return {distance:arm,strength:0};
    },
    dispose(){
      rig?.dispose();partner?.dispose();
      root.removeFromParent();
      discard(root);
    }
  };
}
