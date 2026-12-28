import {upperLeg,lowerLeg,sole} from './mesh.mjs';
import {settle} from './drape.mjs';
import {timing} from './recipe.mjs';

const {PI,sin,cos,atan2,acos,sqrt,max,min}=Math;
const cycle=2*PI;
const smooth=x=>x*x*(3-2*x);
const fade=(t,a,b)=>smooth(max(0,min(1,(t-a)/(b-a))));
const hold=(t,a,b,c,d)=>fade(t,a,b)-fade(t,c,d);
const bell=(x,w)=>Math.exp(-x*x/(w*w));

// Foot positions are relative to the moving hips. During each contact,
// forward speed and the backward local motion cancel in world space.
function step(phase,run,distance){
  const duty=run ? .35 : .56;
  const flight=max(0,(phase-duty)/(1-duty));
  const progress=smooth(flight);
  const rise=sin(PI*flight);
  return {
    z:distance*(duty*.5-phase+progress),
    lift:(run ? .241 : .096)*rise*rise*(1.21-.53*flight),
    tilt:rise*rise*(1.05-1.02*flight)*(run ? .93 : .62)
  };
}

function feet(rig,motion,t,distance,arc,guard){
  return rig.sides.map(limb=>{
    const {s}=limb;
    const phase=(t+(s<0 ? .5:0))%1;
    const {z,lift,tilt}=distance?step(phase,motion==='run',distance):
      {z:s*(.041+.187*guard)-.16*arc,lift:0,tilt:.36*arc};
    return {...limb,x:s*(.021+.117*guard),y:sole+lift+arc,z,tilt};
  });
}
function legs(T,rig,stance,sway,sink){
  // A two-link solution per leg with knee flexion in the foot's plane.
  // Lower the pelvis when a long stride would overextend either knee.
  const reach=upperLeg+lowerLeg-.009;
  for(const f of stance)sink=min(sink,f.y+sqrt(max(.01,reach**2-f.z**2-(f.x-sway)**2)));
  rig.hips.position.set(sway,sink,0);
  for(const f of stance){
    const down=sink-f.y,lateral=f.x-sway;
    const length=Math.hypot(down,lateral,f.z);
    const angle=(length**2-upperLeg**2-lowerLeg**2)/(2*upperLeg*lowerLeg);
    const knee=acos(max(-1,min(1,angle)));
    const hip=-atan2(f.z,Math.hypot(lateral,down))-atan2(lowerLeg*sin(knee),upperLeg+lowerLeg*cos(knee));
    f.thigh.rotation.set(hip,0,atan2(lateral,down),'ZXY');
    f.shin.rotation.set(knee,0,0);
    f.foot.quaternion.copy(f.thigh.quaternion).multiply(f.shin.quaternion).invert()
      .multiply(new T.Quaternion().setFromEuler(new T.Euler(f.tilt,f.s*.08,0)));
  }
}

function pose(T,rig,d,t,stride){
  const {motion}=d,k=d.power/100;
  const moving=!!stride,running=motion==='run';
  const phase=t*cycle,beat=cos(phase),breath=sin(phase);
  const wave=motion==='greet'?hold(t,.06,.32,.67,.96):0;
  const guard=motion==='guard'?hold(t,.11,.39,.71,.99)*k:0;
  const jump=motion==='jump';
  const launch=jump?hold(t,0,.225,.24,.325)*k:0;
  const land=jump?hold(t,.655,.744,.76,.985)*k:0;
  // Constant gravity in the airborne portion, compressed knees on landing.
  const flight=jump?max(0,min(1,(t-.325)/.33)):0;
  const arc=4*flight*(1-flight)*.308*k;
  const scoop=launch*.222+land*.178+guard*.113;
  const sway=moving?(running ? .025 : .042)*sin(phase-.27):wave*.04+guard*.067;
  let y=.883+.003*breath-scoop+.716*arc;
  if(moving)y=running ? .784+.122*(.5+.5*cos(2*phase+1.09)):.81+.068*(.5-.5*cos(2*phase-.52));
  const stance=feet(rig,motion,t,stride/rig.frame.scale.x,arc,guard);
  legs(T,rig,stance,sway,y);
  rig.frame.position.z=d.travel?stride*t:0;
  const lead=jump?hold(t,.215,.39,.51,.742)*k:0;
  const lean=scoop*1.65+(running ? .213:moving ? .049 : .013)+arc*.33;
  const turn=moving?beat*(running ? .24 : .16):wave*.146+guard*.43;
  rig.spine.rotation.set(lean*.52,turn*.48,-sway*.8);
  rig.chest.rotation.set(lean*.48+.011*breath,turn*.52,-sway*.48);
  rig.neck.rotation.x=-lean*.75;
  const watch=d.face==='listen' ? .185*hold(t,.12,.34,.66,.95):d.face==='scan'?-.412*sin(phase):0;
  const nod=d.face==='nod' ? .26*(bell(t-.32,.08)+.75*bell(t-.57,.082)):0;
  rig.head.rotation.set(nod+.024*beat,watch-turn*.85+.085*wave,-watch*.24+.087*wave,'YXZ');
  const blinking=1-.975*bell(t-.708,.023);
  for(const eye of rig.lids.children)eye.scale.y=blinking;
  for(const {s,arm,elbow,hand} of rig.sides){
    const swing=moving?beat*s*(running ? .78 : .46)*k:breath*.025;
    const salute=s===1?wave:0;
    const stretch=.184+guard*.206+salute*1.28+lead*.3;
    const fold=(running?1.27:moving ? .48 : .211)+guard*(s>0?1.65:1.13)+salute*1.35;
    arm.rotation.set(.136+(running ? .69:moving ? .189:0)+swing+(launch+land)*.83-guard*.77-lead*1.46-.62*salute,
      s*(.08+salute*.73),s*stretch,'ZXY');
    elbow.rotation.set(-fold,0,s*salute*.31);
    hand.rotation.set(-.068+.26*salute*sin(phase*3),-s*.11+salute*.56,s*salute*.43*sin(phase*4));
    for(const digit of hand.children)if(digit.isGroup)digit.rotation.z=-s*(.185+guard*.74+(running ? .52:0)-salute*.157);
  }
}

// Bake rotations and translations into one glTF-compatible clip. Blender,
// the game kit and the editor can play this without the procedural solver.
export function action(T,rig,data){
  const {frames,seconds,stride}=timing(data);
  const times=[],channels=[],motion=[];
  const track=(node,property)=>channels.push({node,property,values:[]});
  track(rig.frame,'position');
  track(rig.hips,'position');
  for(const joint of [rig.spine,rig.chest,rig.neck,rig.head])track(joint,'quaternion');
  for(const eye of rig.lids.children)track(eye,'scale');
  for(const {arm,elbow,hand,thigh,shin,foot} of rig.sides){
    for(const joint of [arm,elbow,hand,thigh,shin,foot,...hand.children.filter(n=>n.isGroup)])track(joint,'quaternion');
  }
  // Preserve every display key, with subframes for nonlinear leg motion.
  // Quaternion interpolation alone lets the foot drift during contact.
  const samples=stride?frames*Math.ceil(140/frames):frames;
  for(let sample=0;sample<=samples;sample++){
    const t=sample/samples;
    pose(T,rig,data,t,stride);
    if(rig.panels.length)motion.push({x:rig.hips.position.x,y:rig.hips.position.y,
      turn:rig.spine.rotation.y+rig.chest.rotation.y,lean:rig.spine.rotation.x+rig.chest.rotation.x});
    times.push(t*seconds);
    for(const {node,property,values} of channels)values.push(...node[property].toArray());
  }
  pose(T,rig,data,0,stride);
  const tracks=channels.map(({node,property,values})=>{
    const Track=property==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack;
    return new Track(node.name+'.'+property,times,values);
  });
  if(rig.panels.length)tracks.push(...settle(T,rig.panels,data,seconds,stride,motion,times));
  return new T.AnimationClip(data.motion,seconds,tracks);
}
