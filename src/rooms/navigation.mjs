import { degree,bearing,local,range,clamp,contains,segment } from './geometry.mjs';

export const radius=.28,body=1.8;
export function compile(plan){
  const parts=[],ceilings=plan.floors.filter(v=>v.roof);
  function part(id,kind,center,angle,width,depth,base,height,finish){
    if(width<.000001||height<.000001)return;
    const c=Math.cos(angle*degree),s=Math.sin(angle*degree);
    const halfX=(Math.abs(width*c)+Math.abs(depth*s))/2,halfY=(Math.abs(width*s)+Math.abs(depth*c))/2;
    parts.push({id,kind,center,angle,width,depth,base,height,finish,c,s,halfX,halfY});
  }
  for(const w of plan.walls){
    const angle=bearing(w.a,w.b),length=range(w.a,w.b);
    let edge=0;
    for(const o of w.openings){
      const left=o.center-o.width/2;
      part(w.id,'wall',local(w,(edge+left)/2),angle,left-edge,w.thickness,0,w.height,w.finish);
      const p=local(w,o.center);
      part(o.id,'sill',p,angle,o.width,w.thickness,0,o.sill,w.finish);
      if(o.kind==='window')part(o.id,'pane',p,angle,o.width,.025,o.sill,o.height,'jade');
      part(o.id,'lintel',p,angle,o.width,w.thickness,o.sill+o.height,w.height-o.sill-o.height,w.finish);
      edge=left+o.width;
    }
    part(w.id,'wall',local(w,(edge+length)/2),angle,length-edge,w.thickness,0,w.height,w.finish);
  }
  for(const v of plan.props)
    part(v.id,'prop',v.at,v.angle,v.width,v.depth,0,v.height,v.finish);
  return {parts,ceilings,solid:parts.filter(v=>v.base<body),low:ceilings.filter(f=>f.height<body)};
}

function localXY(p,e,n){
  const x=e-p.center[0],y=n-p.center[1];
  return [x*p.c+y*p.s,y*p.c-x*p.s];
}
function contact(p,e,n,r){
  if(Math.abs(e-p.center[0])>=p.halfX+r||Math.abs(n-p.center[1])>=p.halfY+r)return null;
  const [x,y]=localXY(p,e,n),dx=x-clamp(x,-p.width/2,p.width/2),dy=y-clamp(y,-p.depth/2,p.depth/2);
  const d2=dx*dx+dy*dy;
  if(d2>=r*r-1e-12)return null;
  if(!d2)return [0,0];
  const k=(r+.000001)/Math.sqrt(d2)-1;
  return [(dx*p.c-dy*p.s)*k,(dx*p.s+dy*p.c)*k];
}
export function clear(model,e,n){
  return Math.abs(e)<=500&&Math.abs(n)<=500&&!model.solid.some(p=>contact(p,e,n,radius))&&
    !model.low.some(f=>contains(f.points,e,n));
}
export function walk(model,pose,forward,right){
  let {east,north}=pose;
  if(!clear(model,east,north))return pose;
  const h=pose.heading*degree,c=Math.cos(h),s=Math.sin(h);
  const count=Math.ceil(Math.hypot(forward,right)/.06);
  if(!count||!Number.isFinite(count)||count>25000)return pose;
  const de=(s*forward+c*right)/count,dn=(c*forward-s*right)/count;
  // A step shorter than the radius cannot cross a pane. Resolve in the
  // obstacle's local frame so glancing contacts slide even on angled walls.
  for(let i=0;i<count;i++){
    let e=east+de,n=north+dn;
    for(const p of model.solid){
      const push=contact(p,e,n,radius);
      if(push){e+=push[0];n+=push[1];}
    }
    if(clear(model,e,n)){east=e;north=n;}
  }
  return {...pose,east,north};
}

const fps=24;
export function follow(plan){
  const frames=[],stops=plan.stops;
  let duration=0;
  for(let leg=0;leg+1<stops.length;leg++){
    const a=stops[leg],b=stops[leg+1],last=leg===stops.length-2;
    duration+=a.seconds;
    const count=Math.round(duration*fps)-frames.length;
    for(let j=0;j<count;j++){
      const t=j/(count-(last?1:0)),ease=t*t*(3-2*t);
      const pose={leg};
      for(const key of ['east','north','pitch','height','fov'])
        pose[key]=a[key]+(b[key]-a[key])*ease;
      const turn=((b.heading-a.heading)%360+540)%360-180;
      pose.heading=(a.heading+turn*ease+720)%360;
      frames.push(pose);
    }
  }
  return frames;
}

function spans(p,a,b){
  // Clip the entire segment to the local bounds. Fast camera moves must
  // still detect the glass between two rendered frames.
  if(Math.min(a.height,b.height)>p.base+p.height+.04||Math.max(a.height,b.height)<p.base-.04||
    Math.min(a.east,b.east)>p.center[0]+p.halfX+.04||Math.max(a.east,b.east)<p.center[0]-p.halfX-.04||
    Math.min(a.north,b.north)>p.center[1]+p.halfY+.04||Math.max(a.north,b.north)<p.center[1]-p.halfY-.04)return false;
  const [x,y]=localXY(p,a.east,a.north),[u,v]=localXY(p,b.east,b.north);
  let near=0,far=1;
  for(const [left,right,min,max] of [[x,u,-p.width/2,p.width/2],[y,v,-p.depth/2,p.depth/2],
    [a.height,b.height,p.base,p.base+p.height]]){
    const d=right-left;
    if(Math.abs(d)<1e-10){
      if(left<min-.04||left>max+.04)return false;
    }else{
      const l=(min-.04-left)/d,r=(max+.04-left)/d;
      near=Math.max(near,Math.min(l,r));far=Math.min(far,Math.max(l,r));
      if(far<near)return false;
    }
  }
  return true;
}

function crossesRoof(f,a,b){
  if(Math.max(a.height,b.height)<f.height-.04||Math.min(a.height,b.height)>f.height+.24)return false;
  const d=b.height-a.height;
  const at=t=>[a.east+t*(b.east-a.east),a.north+t*(b.north-a.north)];
  const p=at(d?clamp((f.height-.04-a.height)/d,0,1):0);
  const q=at(d?clamp((f.height+.24-a.height)/d,0,1):1);
  return contains(f.points,...p)||contains(f.points,...q)||
    f.points.some((v,i)=>segment(p,q,v,f.points[(i+1)%f.points.length]));
}
function crossesSolid(p,a,b){
  if(Math.min(a.east,b.east)>p.center[0]+p.halfX+radius||Math.max(a.east,b.east)<p.center[0]-p.halfX-radius||
    Math.min(a.north,b.north)>p.center[1]+p.halfY+radius||Math.max(a.north,b.north)<p.center[1]-p.halfY-radius)return false;
  if(contact(p,a.east,a.north,radius)||contact(p,b.east,b.north,radius))return true;
  const start=localXY(p,a.east,a.north),end=localXY(p,b.east,b.north);
  const dx=end[0]-start[0],dy=end[1]-start[1],length=dx*dx+dy*dy;
  if(!length)return false;
  // The closest pair on two non-intersecting segments includes an endpoint.
  // Contacts at the two path endpoints were tested above. Check box corners
  // against the interior of the path, then true crossings through long faces.
  const x=p.width/2,y=p.depth/2;
  const corners=[[-x,-y],[x,-y],[x,y],[-x,y]];
  for(let i=0;i<4;i++){
    const c=corners[i];
    if(segment(start,end,c,corners[(i+1)%4]))return true;
    const u=c[0]-start[0],v=c[1]-start[1];
    const t=clamp((u*dx+v*dy)/length,0,1);
    if((u-t*dx)**2+(v-t*dy)**2<radius*radius-1e-12)return true;
  }
  return false;
}
// A film can deliberately travel over a table or through a very low gap.
// Separately check the entire horizontal path for a standing person.
export function walkingPath(model,frames){
  for(let i=0;i<frames.length;i++){
    const a=frames[Math.max(0,i-1)],b=frames[i];
    const hit=model.solid.find(p=>crossesSolid(p,a,b))||
      model.low.find(f=>crossesRoof(f,{...a,height:f.height},{...b,height:f.height}));
    if(hit)return {frame:i,id:hit.id};
  }
  return null;
}
export function cameraHit(model,a,b=a){
  return model.parts.find(p=>spans(p,a,b))||model.ceilings.find(f=>crossesRoof(f,a,b));
}
export function inspection(plan){
  const model=compile(plan),issues=[],blocked=[];
  let doors=0,windows=0;
  if(!clear(model,plan.start.east,plan.start.north))issues.push('Move the start to open space.');
  for(const w of plan.walls)for(const o of w.openings){
    if(o.kind==='window'){windows++;continue;}
    doors++;
    if(o.width<radius*2)issues.push(`Door ${o.id} is too narrow. Allow at least 56 cm.`);
    else if(o.height<body)issues.push(`Door ${o.id} needs at least 1.8 m headroom.`);
    else{
      const d=w.thickness/2+radius+.12;
      for(let i=-16;i<=16;i++){
        if(!clear(model,...local(w,o.center,d*i/16))){
          issues.push(`Clear both sides of door ${o.id}.`);break;
        }
      }
    }
  }
  const frames=follow(plan);
  for(let i=0;i<frames.length;i++){
    const a=frames[Math.max(i-1,0)],b=frames[i];
    const hit=cameraHit(model,a,b);
    if(hit)blocked.push({frame:i,id:hit.id});
  }
  if(blocked.length)issues.push(`Camera crosses ${blocked[0].id} at frame ${blocked[0].frame+1}. Move a mark.`);
  return {rooms:plan.floors.length,doors,windows,issues,blocked,walkHit:walkingPath(model,frames)};
}

// A width or placement change keeps the order and ownership of parts.
// Visit each changed solid on every segment. An earlier collision or even
// another hit in the same video frame cannot conceal a newly blocked leg.
export function newObstructions(before,after){
  const prior=compile(before).parts,current=compile(after).parts;
  if(prior.length!==current.length)throw new Error('The object count changed.');
  const changed=[];
  current.forEach((p,i)=>{
    const a=prior[i];
    if(p.id!==a.id||p.kind!==a.kind)throw new Error('The selected parts changed.');
    if(p.angle!==a.angle||p.width!==a.width||p.center[0]!==a.center[0]||p.center[1]!==a.center[1])
      changed.push([a,p]);
  });
  const frames=follow(before);
  const result={camera:null,standing:null};
  for(let i=0;i<frames.length;i++){
    const a=frames[Math.max(i-1,0)],b=frames[i];
    for(const [old,p] of changed){
      if(result.camera===null&&spans(p,a,b)&&!spans(old,a,b))result.camera=i;
      if(result.standing===null&&p.base<body&&crossesSolid(p,a,b)&&!crossesSolid(old,a,b))result.standing=i;
    }
  }
  return result;
}
