import { triangles,degree,bearing,range } from './geometry.mjs';
import { compile } from './navigation.mjs';
import { furnish } from './furnish.mjs';

function frame(scene,id,center,angle){
  const c=Math.cos(angle*degree),s=Math.sin(angle*degree);
  return (surface,x,n,height,w,d,h,shape='box',options={})=>{
    if(Math.min(w,d,h)<=.000001)return;
    scene.push({id,surface,shape,size:[w,h,d],
      xyz:[center[0]+x*c-n*s,height,-center[1]-n*c-x*s],
      rotation:[options.tilt||0,angle+(options.yaw||0),options.roll||0],tint:options.tint});
  };
}

function casing(w,scene,details){
  const angle=bearing(w.a,w.b),length=range(w.a,w.b);
  const width=w.thickness,tone=w.finish==='cedar'?'steel':'cedar';
  const wall=frame(scene,w.id,w.a,angle);
  if(w.openings.every(o=>o.sill+o.height<=w.height-.05))
    wall('iron',length/2,0,w.height-.024,length,width+.072,.046);
  if(details&&w.height>.5)wall(tone,length/2,0,w.height+.035,length+.082,width+.138,.08);
  let edge=0;
  function skirting(end){
    const length=end-edge;
    if(!details||length<=0||w.height<.28)return;
    wall(tone,edge+length/2,0,.073,length,width+.037,.146);
    wall('brass',edge+length/2,0,.15,length,width+.04,.009);
  }
  for(const o of w.openings){
    const left=o.center-o.width/2,right=left+o.width,top=o.sill+o.height;
    const post=frame(scene,o.id,w.a,angle);
    skirting(left);
    edge=right;
    for(const i of [-1,1]){
      post('iron',o.center+i*(o.width/2+.024),0,o.sill+o.height/2,.048,width+.054,o.height);
      if(details)post('brass',o.center+i*(o.width/2+.05),0,o.sill+o.height/2,.009,width+.059,o.height);
    }
    if(w.height>=top+.046)post('iron',o.center,0,top+.023,o.width+.096,width+.054,.046);
    if(o.kind==='window'){
      if(o.sill>.05)post('oak',o.center,0,o.sill-.025,o.width+.168,width+.145,.05);
      const count=Math.ceil(o.width/1.38);
      for(let j=1;j<count;j++)post('iron',left+o.width*j/count,0,o.sill+o.height/2,.036,.08,o.height);
      if(details&&o.height>.6)post('iron',o.center,0,top-o.height*.23,o.width,.061,.026);
    }
  }
  skirting(length);
}

export function parts(plan,quality='full'){
  const scene=[],model=compile(plan),detail=quality==='full',grey=quality==='blockout';
  for(const f of plan.floors){
    const faces=triangles(f.points);
    scene.push({id:f.id,surface:f.finish,shape:'floor',points:f.points,faces,base:-.13,height:.13});
    if(!f.roof)continue;
    scene.push({id:f.id,surface:'lime',shape:'floor',points:f.points,faces,base:f.height,height:.2});
    if(detail)for(let i=0;i<f.points.length;i++){
      const a=f.points[i],b=f.points[(i+1)%f.points.length],draw=frame(scene,f.id,a,bearing(a,b)),len=range(a,b);
      draw('iron',len/2,0,f.height+.18,len+.157,.31,.091);
    }
  }
  for(const p of model.parts){
    if(p.kind==='prop')continue;
    frame(scene,p.id,p.center,p.angle)(p.kind==='pane'?'glass':p.finish,0,0,
      p.base+p.height/2,p.width,p.depth,p.height);
  }
  if(!grey)for(const w of plan.walls)casing(w,scene,detail);
  const simplify=grey||plan.props.length>64;
  for(const v of plan.props)
    furnish(v,frame(scene,v.id,v.at,v.angle),simplify||(!detail&&v.kind==='cabinet'));
  if(grey)for(const p of scene)if(p.surface!=='glass')p.surface='blockout';
  return scene;
}
