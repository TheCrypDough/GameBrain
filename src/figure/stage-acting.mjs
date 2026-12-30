// A direction follows the start of its own line. Its peak may precede
// a word or linger into a silent reaction. All times are 24 fps frames.
export const gestures={
  none:'No gesture',meet:'Meet their eyes',nod:'Nod',shake:'Shake head',hesitate:'Look away',
  question:'Tilt and listen',lean:'Lean closer',recoil:'Draw back',offer:'Offer a hand',
  appeal:'Open both hands',insist:'Emphasize a word'
};
export const newBeat=()=>({speaker:'none',listener:'none',offset:8,lag:6,span:24,power:80});
const range=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const known=key=>typeof key==='string'&&Object.hasOwn(gestures,key);
export function validBeat(b){
  return !!b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===6&&
    known(b.speaker)&&known(b.listener)&&(b.speaker!=='none'||b.listener!=='none')&&
    range(b.offset,-575,575)&&range(b.lag,0,36)&&range(b.span,8,72)&&range(b.power,10,125);
}

export function directions(plan,role){
  if(plan.acting)return plan.acting[role]??[];
  const list=[];
  for(const [slot,{at,beat}] of Object.entries(plan.sound??{})){
    if(!beat)continue;
    const lead=slot[0]===role;
    const move=lead?beat.speaker:beat.listener;
    if(move==='none')continue;
    const peak=at+beat.offset+(lead?0:beat.lag);
    list.push({move,peak,span:beat.span,power:beat.power/100});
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

const rad=Math.PI/180;

// Restore the unmodified local channels before seeking the animation
// mixer. It can omit unchanged channels when a pose repeats or holds.
export function actingLayer(rig){
  const saved=[];
  const joints=[rig.spine,rig.chest,rig.neck,rig.head,...rig.sides.flatMap(s=>[s.arm,s.elbow,s.hand])];
  const values=[...joints.map(j=>j.quaternion),...rig.gaze.map(g=>g.position),...rig.lids.children.map(l=>l.scale)];
  const base=values.map(v=>v.clone());
  const apply=(list,n,side,angle)=>{
    if(!list.some(d=>Math.abs(n-d.peak)<d.span*.5))return;
    for(const [i,value] of values.entries()){base[i].copy(value);saved.push(value);}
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
  };
  return {apply,restore(){
    for(const [i,value] of saved.entries())value.copy(base[i]);
    saved.length=0;
  }};
}
