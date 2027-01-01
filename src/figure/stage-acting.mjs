// A direction follows the start of its own line. Its peak may precede
// a word or linger into a silent reaction. All times are 24 fps frames.
export const gestures={
  none:'No gesture',meet:'Meet their eyes',nod:'Nod',shake:'Shake head',hesitate:'Look away',
  question:'Tilt and listen',lean:'Lean closer',recoil:'Draw back',offer:'Offer a hand',
  appeal:'Open both hands',insist:'Emphasize a word'
};
// Full-strength targets for the mouth corners, brow angle and height.
// Each actor returns to their own performance on either side of the line.
const faces={
  smile:['A small smile',.49,-.12,.16],
  grin:['Break into a grin',1,0,.46],
  relief:['Relief',.72,-.61,.27],
  doubt:['Doubt',-.48,-.92,.65],
  resolve:['Resolve',-.48,1,-.65],
  surprise:['Surprise',-.12,-.16,1],
  hurt:['Hurt',-.94,-.96,.13],
  suspicion:['Suspicion',-.19,.81,-.62]
};
export const faceTarget=face=>faces[face].slice(1);
export const expressions=Object.fromEntries(Object.entries(faces).map(([k,[name]])=>[k,name]));
export function performing(beat,part){
  return !!beat&&(beat[part]!=='none'||!!beat[part+'Face']);
}
export function actingLabel(beat,part){
  return [beat[part]!=='none'&&gestures[beat[part]],expressions[beat[part+'Face']]].filter(Boolean).join(' + ');
}

export const newBeat=()=>({speaker:'none',listener:'none',offset:8,lag:6,span:24,power:80});
const range=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const known=key=>typeof key==='string'&&Object.hasOwn(gestures,key);
export function validBeat(b){
  if(!b||typeof b!=='object'||Array.isArray(b))return false;
  const extras=['speakerFace','listenerFace'].filter(key=>Object.hasOwn(b,key));
  return Object.keys(b).length===6+extras.length&&
    extras.every(key=>typeof b[key]==='string'&&Object.hasOwn(expressions,b[key]))&&
    known(b.speaker)&&known(b.listener)&&(performing(b,'speaker')||performing(b,'listener'))&&
    range(b.offset,-575,575)&&range(b.lag,0,36)&&range(b.span,8,72)&&range(b.power,10,125);
}

export function directions(plan,role){
  if(plan.acting)return plan.acting[role]??[];
  const list=[];
  for(const [slot,{at,beat}] of Object.entries(plan.sound??{})){
    if(!beat)continue;
    const lead=slot[0]===role;
    const move=lead?beat.speaker:beat.listener;
    const face=lead?beat.speakerFace:beat.listenerFace;
    if(move==='none'&&!face)continue;
    const peak=at+beat.offset+(lead?0:beat.lag);
    list.push({move,peak,span:beat.span,power:beat.power/100,...(face&&{face})});
  }
  return list;
}

// Carry the actor movements through rendering, playback and engine
// downloads without the dialogue text, Library versions or private cues.
export function publicActing(plan,pair){
  const acting={};
  for(const side of pair?['a','b']:['a']){
    const moves=directions(plan,side);
    if(moves.length&&!plan[side].avatar)acting[side]=moves;
  }
  return Object.keys(acting).length?{acting}:{};
}

const clamp=(x,limit)=>Math.max(-limit,Math.min(limit,x));
const smooth=t=>t<0?0:t>=1?1:t*t*(3-2*t);
const rise=(t,a,b)=>smooth((t-a)/(b-a));
const hold=(t,a,b,c,d)=>rise(t,a,b)-rise(t,c,d);

// Eyes arrive before the head. The torso follows more slowly. A nod
// lifts slightly before the downstroke. Keep the hips and feet planted.
function impulses(list,frame,side,turn){
  let gaze=0,yaw=0,nod=0,roll=0,lean=0,twist=0,blink=0;
  let left=0,right=0,fold=0;
  for(const {move,peak,span,power} of list){
    const t=(frame-peak)/span;
    if(t<=-.5||t>=.5)continue;
    const aim=hold(t,-.5,-.29,.16,.45)*power;
    const pose=hold(t,-.39,0,.056,.47)*power;
    const body=hold(t,-.32,.04,.12,.5)*power;
    const accent=hold(t,-.22,0,.015,.25)*power;
    const prep=hold(t,-.44,-.27,-.21,-.07)*power;
    switch(move){
      case 'meet':
        gaze+=turn*1.7*aim;
        yaw+=turn*.72*pose;
        twist+=turn*.18*body;
        break;
      case 'nod':
        nod+=14*accent-5*prep-3*hold(t,.13,.27,.28,.46)*power;
        lean+=3*body;blink+=.7*accent;
        break;
      case 'shake':
        yaw+=side*(16*accent-11*prep-10*hold(t,.065,.22,.24,.46)*power);
        roll+=side*4*pose;
        break;
      case 'hesitate':
        gaze-=side*44*aim;yaw-=side*23*pose;
        roll-=side*5*body;nod+=11*pose;
        blink+=hold(t,-.41,-.31,-.30,-.18)*power;
        break;
      case 'question':
        roll+=side*14*pose;nod-=6*pose;lean+=5*body;
        gaze+=side*24*aim;
        break;
      case 'lean':
        lean+=14*body;nod-=5*pose;yaw+=turn*.35*pose;
        gaze+=turn*aim;
        break;
      case 'recoil':
        lean-=10*body;nod-=10*accent;
        blink+=hold(t,-.155,-.035,.01,.14)*power;
        break;
      case 'appeal':
        left+=.93*pose;right+=.88*body;fold+=.12*pose;
        nod-=6*pose;lean+=4*body;
        break;
      case 'insist':
        if(side===1)left+=body;else right+=body;
        fold+=.65*accent;lean+=8*body;nod+=9*accent-3*prep;
        break;
      case 'offer':
        if(side===1)left+=pose;else right+=pose;
        lean+=6*body;twist-=side*10*body;nod+=4*accent;
        break;
    }
  }
  return {gaze,yaw,nod,roll,lean,twist,blink,left,right,fold};
}

// Let the brow lead, then let the mouth settle last. Sum contributions
// before blending to keep overlapping lines independent of slot order.
function reaction(list,n){
  let brow=0,height=0,corners=0,upper=0,lower=0;
  for(const {face,peak,span,power} of list){
    if(!face)continue;
    const t=(n-peak)/span;
    if(t<=-.5||t>=.5)continue;
    const [,mouth,slope,lift]=faces[face];
    const eyes=hold(t,-.5,-.08,.07,.4)*power;
    const lips=hold(t,-.3,0,.14,.5)*power;
    upper+=eyes;lower+=lips;
    brow+=eyes*slope;height+=eyes*lift;corners+=lips*mouth;
  }
  if(!(upper||lower))return;
  const pair=(value,total)=>[Math.max(0,value)/Math.max(1,total),Math.max(0,-value)/Math.max(1,total)];
  return {brows:[...pair(brow,upper),...pair(height,upper)],lips:pair(corners,lower),
    upper:Math.min(1,upper),lower:Math.min(1,lower)};
}
const rad=Math.PI/180;

// Restore the unmodified local channels before seeking the animation
// mixer. It can omit unchanged channels when a pose repeats or holds.
export function actingLayer(rig){
  const saved=[],weights=[];
  function blend(meshes,targets,amount){
    for(const mesh of meshes){
      const current=mesh.morphTargetInfluences;
      weights.push([current,current.slice()]);
      for(const [i,value] of targets.entries())current[i]=(1-amount)*current[i]+value;
    }
  }
  const joints=[rig.spine,rig.chest,rig.neck,rig.head,...rig.sides.flatMap(s=>[s.arm,s.elbow,s.hand])];
  const values=[...joints.map(j=>j.quaternion),...rig.gaze.map(g=>g.position),...rig.lids.children.map(l=>l.scale)];
  const base=values.map(v=>v.clone());
  const local=rig.head.position.clone(),rotation=rig.head.rotation.clone(),target=rig.head.quaternion.clone();
  function look({point},t){
    // The eyes lead. Direct from the animated parent space, preserving
    // the current body motion, facial performance and planted footwork.
    const {head,chest}=rig;
    const fromNeck=()=>head.parent.worldToLocal(local.fromArray(point).multiplyScalar(.001)).sub(head.position);
    fromNeck();
    const body=hold(t,-.36,.02,.1,.5);
    chest.rotateY(clamp(Math.atan2(local.x,local.z)*.28,.27)*body);
    chest.rotateX(clamp(-Math.atan2(local.y,Math.hypot(local.x,local.z))*.17,.14)*body);
    fromNeck();
    const yaw=clamp(Math.atan2(local.x,local.z),.95);
    const pitch=clamp(-Math.atan2(local.y,Math.hypot(local.x,local.z)),.65);
    target.setFromEuler(rotation.set(pitch,yaw,head.rotation.z*.36,'YXZ'));
    head.quaternion.slerp(target,hold(t,-.41,-.03,.12,.48));
    head.worldToLocal(local.fromArray(point).multiplyScalar(.001));
    const eyes=hold(t,-.5,-.34,.2,.43);
    const x=clamp(.043*Math.atan2(local.x,local.z),.026);
    const y=clamp(.023*Math.atan2(local.y,Math.hypot(local.x,local.z)),.014);
    for(const iris of rig.gaze){
      iris.position.x+=(x-iris.position.x)*eyes;
      iris.position.y+=(y-iris.position.y)*eyes;
    }
  }
  const apply=(list,n,side,angle,glance)=>{
    const t=glance?(n-glance.at)/glance.span:1;
    if(Math.abs(t)>=.5&&!list.some(d=>Math.abs(n-d.peak)<d.span*.5))return;
    for(const [i,value] of values.entries()){base[i].copy(value);saved.push(value);}
    const face=reaction(list,n);
    if(face){
      rig.expression??=rig.expressionKeys();
      blend(rig.expression.brows,face.brows,face.upper);
      blend(rig.expression.lips,face.lips,face.lower);
    }
    const {gaze,yaw,nod,roll,lean,twist,blink,left,right,fold}=impulses(list,n,side,angle);
    const bend=clamp(lean,16)*rad,turn=clamp(twist,16)*rad;
    rig.spine.rotateX(bend*.53);rig.spine.rotateY(turn*.46);
    rig.chest.rotateX(bend*.47);rig.chest.rotateY(turn*.54);
    rig.neck.rotateX(-bend*.64);
    rig.head.rotateY(clamp(yaw,38)*rad);
    rig.head.rotateX(clamp(nod,23)*rad);
    rig.head.rotateZ(clamp(roll,21)*rad);
    for(const iris of rig.gaze)iris.position.x=clamp(iris.position.x+.00042*gaze,.029);
    for(const eye of rig.lids.children)eye.scale.y=Math.min(eye.scale.y,1-Math.min(.97,blink));
    for(const {s,arm,elbow,hand} of rig.sides){
      const strength=Math.min(1.15,s===1?left:right);
      if(!strength)continue;
      arm.rotateX(-.85*strength);arm.rotateZ(s*.22*strength);
      const curl=Math.min(1.58,.78*strength+fold);
      elbow.rotation.x=Math.max(-2.42,elbow.rotation.x-curl);
      hand.rotateY(s*.94*strength);hand.rotateX(-.2*strength);
    }
    if(Math.abs(t)<.5)look(glance,t);
  };
  return {apply,restore(){
    for(const [i,value] of saved.entries())value.copy(base[i]);
    saved.length=0;
    for(const [current,old] of weights)for(const [i,w] of old.entries())current[i]=w;
    weights.length=0;
  }};
}
