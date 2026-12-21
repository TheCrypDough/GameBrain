import { furniture,layout,findItem,mark } from './plan.mjs';
import { degree,local,bearing,plus,rotate,clamp } from './geometry.mjs';
import { compile,clear,inspection,follow,newObstructions } from './navigation.mjs';

export function requestWidth(text,before){
  const words=String(text).trim().toLowerCase().replace(/[.]$/,'').replaceAll(/\s+/gu,' ');
  const bad=()=>new Error('Ask for one width. Try “20% wider”, “10 cm narrower” or “1.8 m”.');
  if(words.length>80||!Number.isFinite(before)||before<=0)throw bad();
  const absolute=words.match(/^(?:(?:set )?(?:the )?width(?: to)? )?(\d+(?:\.\d+)?) *(cm|m|metres?|meters?)$/);
  const relative=words.match(/^(?:make (?:it|this) )?(\d+(?:\.\d+)?) *(cm|m|%|percent|metres?|meters?) (wider|narrower)$/);
  const result=relative||absolute;
  if(!result)throw bad();
  const [,digits,unit,direction]=result;
  const delta=Number(digits)*(unit==='cm'?.01:unit==='%'||unit==='percent'?before/100:1);
  const width=Number((relative?before+(direction==='wider'?delta:-delta):delta).toFixed(5));
  if(!Number.isFinite(width)||width<.1||width>100||Math.abs(width-before)<.00001)throw bad();
  return width;
}
function target(plan,id){
  const match=findItem(plan,id);
  if(!match||!['openings','props'].includes(match.group))
    throw new Error('Choose one door, window or piece of furniture.');
  return match;
}
export function verifyWidth(before,after,{target:id,width}){
  const expected=structuredClone(before);
  target(expected,id).item.width=width;
  if(JSON.stringify(expected)!==JSON.stringify(after))
    throw new Error('Another property changed. Keep the placement, siblings and camera marks intact.');
  return true;
}
export function verifyChange(before,after,job){
  if(!job.placement)return verifyWidth(before,after,job);
  const expected=structuredClone(before);
  const {item,group}=target(expected,job.target);
  if(group!=='props'||job.width!==undefined)throw new Error('Move one furnishing at a time.');
  item.at=job.placement.at;
  item.angle=job.placement.angle;
  if(JSON.stringify(expected)!==JSON.stringify(after))
    throw new Error('Another property changed. Preserve the dimensions, finish, siblings and camera.');
  return true;
}
function tryPlacement(before,job){
  const base=layout(before),copy=structuredClone(base);
  const {item,group}=target(copy,job.target);
  if(group!=='props')throw new Error('Choose one furnishing.');
  const {at,angle}=job.placement;
  item.at=at;
  item.angle=angle;
  const next=layout(copy);
  verifyChange(base,next,job);
  if(JSON.stringify(next)===JSON.stringify(base))throw new Error('The prop is still in its original position. Move or turn it in Object Mode first.');
  return {next,kind:furniture[item.kind][0]};
}

export function tryWidth(before,job){
  const base=layout(before),copy=structuredClone(base);
  const {item,wall}=target(copy,job.target);
  const oldWidth=item.width;
  if(!Number.isFinite(job.width)||Math.abs(job.width-oldWidth)<.00001)throw new Error('Enter a different width.');
  item.width=job.width;
  const next=layout(copy);
  verifyWidth(base,next,job);
  const kind=wall?item.kind==='window'?'Window':'Door':furniture[item.kind][0];
  return {next,oldWidth,kind};
}

function overlaps(a,b){
  const projection=(p,c,s)=>(p.width*Math.abs(p.c*c+p.s*s)+p.depth*Math.abs(p.s*c-p.c*s))/2;
  const dx=b.center[0]-a.center[0],dy=b.center[1]-a.center[1];
  for(const v of [a,b])for(const [c,s] of [[v.c,v.s],[-v.s,v.c]]){
    if(Math.abs(c*dx+s*dy)>=projection(a,c,s)+projection(b,c,s)-.000001)return false;
  }
  return true;
}
function conflicts(plan,id){
  const {parts}=compile(plan);
  const selected=parts.find(v=>v.id===id&&v.kind==='prop');
  if(!selected)return [];
  return [...new Set(parts.filter(p=>p!==selected&&p.base<selected.height&&overlaps(selected,p)).map(p=>p.id))];
}
export function compare(before,job){
  const proof=job.placement?tryPlacement(before,job):tryWidth(before,job),{next}=proof;
  const from=inspection(before),to=inspection(next);
  const localIssues=to.blocked.length?to.issues.slice(0,-1):to.issues;
  const blockers=localIssues.filter(v=>!from.issues.includes(v));
  const {camera,standing}=newObstructions(before,next);
  if(camera!==null)blockers.push('New camera obstruction at frame '+(camera+1)+'.');
  if(standing!==null)blockers.push('The standing route is newly blocked at frame '+(standing+1)+'.');
  const oldHits=conflicts(before,job.target),hits=conflicts(next,job.target).filter(id=>!oldHits.includes(id));
  if(hits.length)blockers.push('New overlap with '+hits.join(', ')+'.');
  return {...proof,from,to,blockers};
}

function viewpoint(plan,job){
  const {item,wall}=target(plan,job.target);
  const center=wall?local(wall,item.center):job.placement?
    item.at.map((v,i)=>(v+job.placement.at[i])/2):item.at;
  const yaw=wall?bearing(wall.a,wall.b):item.angle;
  const height=(item.sill||0)+item.height*.5;
  const w=job.placement?Math.hypot(item.width,item.depth)+2*Math.hypot(center[0]-item.at[0],center[1]-item.at[1]):
    Math.max(item.width,job.width);
  const model=compile(plan),after=job.placement?compile(tryPlacement(plan,job).next):null;
  const d=clamp(Math.max(w*.94,item.height*1.46),1.7,14)+(item.depth||0)*.5;
  for(const k of [1,.82,.64,.52,1.3,1.6])for(const off of [0,180,25,-25,155,205]){
    const dist=d*k;
    const [east,north]=plus(center,rotate([0,-dist],yaw+off));
    if(!clear(model,east,north)||after&&!clear(after,east,north))continue;
    const eye=clamp(height+.9,.85,2.5),pitch=Math.atan2(height-eye,dist)/degree;
    return mark({east,north,heading:(360-yaw-off)%360,pitch,height:eye,fov:70,seconds:2});
  }
  return {...plan.start,height:1.63,fov:72,seconds:2};
}
export function frameFor(plan,job){
  if(job.focus==='auto')return viewpoint(plan,job);
  if(job.focus==='start')return {...plan.start,height:1.63,fov:72,seconds:2};
  if(job.focus==='walk')return mark(job.camera);
  const pose=Number.isInteger(job.focus)&&follow(plan)[job.focus];
  if(!pose)throw new Error('Pick a frame in the shot.');
  return pose;
}
export function settings(plan,input){
  if(!input||typeof input!=='object'||!['afternoon','sunset','blue'].includes(input.time)||
    !['full','fast','blockout'].includes(input.quality)||typeof input.coast!=='boolean')
    throw new Error('Choose a view and light for this comparison.');
  const {target,width,time,coast,quality,focus}=input;
  if(input.placement){
    tryPlacement(plan,input);
    return {target,placement:input.placement,time,coast,quality,focus,camera:frameFor(plan,input)};
  }
  tryWidth(plan,input);
  const camera=frameFor(plan,input);
  return {target,width,time,coast,quality,focus,camera};
}
