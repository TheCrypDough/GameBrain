import {area,contains,degree,plus,minus} from './geometry.mjs';
import {parts} from './shell.mjs';
import {through,along,edge,rail,steps} from './flights.mjs';

function slice(points,side,out){
  const cut=[];
  const push=p=>{
    if(!cut.length||Math.hypot(...minus(cut.at(-1),p))>1e-8)cut.push(p);
  };
  for(let i=0;i<points.length;i++){
    const a=points.at(i-1),b=points[i],u=side(a),v=side(b);
    if((u>0)!==(v>0))push(plus(a,minus(b,a).map(x=>x*u/(u-v))));
    if(out?v>=0:v<=0)push(b);
  }
  if(cut.length>1&&Math.hypot(...minus(cut[0],cut.at(-1)))<1e-8)cut.pop();
  return cut;
}

// Intersect in stair coordinates, starting from the source triangulation.
// Each piece is convex. Emit its outside once and keep clipping the inside.
// Unlike a fan across the whole floor this also works around a recess.
export function aperture(slab,f){
  if(!f||!contains(slab.points,...f.center))return [slab];
  const sides=[p=>p[0]-edge,p=>-p[0]-edge,p=>p[1]-f.run/2,p=>-p[1]-f.run/2];
  const out=[];
  for(const face of slab.faces){
    let rest=face.map(i=>along(f,slab.points[i]));
    for(const side of sides){
      const outside=slice(rest,side,true);
      if(outside.length>=3&&area(outside)>1e-9){
        out.push({...slab,points:outside.map(p=>through(f,...p)),
          faces:outside.slice(2).map((_,i)=>[0,i+1,i+2])});
      }
      rest=slice(rest,side,false);
      if(rest.length<3)break;
    }
  }
  return out;
}

function stairParts(f,i,quality){
  const result=[],count=steps(f),t=f.run/count,h=f.rise/count,end=f.run/2;
  function board(surface,x,z,y,width,length,height,tilt=0){
    const [east,north]=through(f,x,z);
    result.push({id:'flight-'+(i+1),surface:quality==='blockout'?'blockout':surface,shape:'box',
      size:[width,height,length],xyz:[east,f.base+y,-north],rotation:[tilt,-f.heading,0]});
  }
  const detail=quality==='full',slope=Math.atan2(f.rise,f.run)/degree;
  const length=Math.hypot(f.run,f.rise);
  for(let k=0;k<count;k++){
    const z=(k+.5)*t-end,y=(k+1)*h;
    board('cedar',0,z,y/2-.022,rail*2,t,y-.044);
    board('oak',0,z,y-.022,rail*2+.04,t+.012,.044);
    if(detail)board('brass',0,z-t/2+.022,y+.001,rail*2,.018,.003);
  }
  // Guard the lower end of the opening when approached on the upper floor.
  board('steel',0,-end,f.rise+.45,rail*2,.05,.9);
  board('oak',0,-end,f.rise+.93,rail*2+.08,.09,.063);
  for(const sign of [-1,1]){
    const x=sign*rail;
    board('steel',x,0,f.rise/2+.03,.065,length,.24,slope);
    board('cedar',x,0,f.rise/2+.93,.072,length,.058,slope);
    if(detail)board('brass',x,0,f.rise/2+.82,.023,length,.023,slope);
    for(let k=0;k<=count;k++){
      const endPost=k===0||k===count;
      if(detail||endPost||k%3===0){
        const w=endPost?.06:.021;
        board('steel',x,k*t-end,k*h+.5,w,w,.86);
        if(k<count)board('steel',sign*(edge-.026),k*t-end,f.rise+.44,w,w,.93);
      }
    }
    board('cedar',sign*(edge-.026),0,f.rise+.93,.065,f.run,.06);
    board('steel',sign*(edge-.026),0,f.rise+.08,.044,f.run,.16);
  }
  return result;
}
export function architecture({layers,flights},quality='full',splitCeilings=false){
  const scene=[];
  for(const [i,{plan,base}] of layers.entries()){
    for(const part of parts(plan,quality)){
      const roof=splitCeilings&&part.id.startsWith('floor-')&&(part.base>0||part.xyz);
      const id='level-'+(i+1)+'-'+(roof?'ceiling-'+part.id.slice(6):part.id);
      if(part.shape==='floor'){
        // A slab is opened for the stair up to this level. Its ceiling
        // (when drawn) is opened for the next flight, never the prior one.
        const stair=part.base<0?flights[i-1]:flights[i];
        scene.push(...aperture({...part,id,base:part.base+base},stair));
      }else{
        const [x,y,z]=part.xyz;
        scene.push({...part,id,xyz:[x,y+base,z]});
      }
    }
    if(flights[i])scene.push(...stairParts(flights[i],i,quality));
  }
  return scene;
}

export function stagePlan({layers}){
  const items=key=>layers.flatMap(({plan,base})=>plan[key].map(obj=>({...obj,levelBase:base})));
  return {...layers[0].plan,walls:items('walls'),floors:items('floors'),props:items('props'),stops:[]};
}
