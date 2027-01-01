import {profile,ground} from './grade.mjs';
import {landings,levelOf} from './storeys.mjs';

// Editable wire references only. Keep the same east, up, minus north
// coordinates as the shot and derive labels exclusively from geometry.
export function setGuides(plan){
  const result=[];
  function strip(name,rows,loop=false){
    const vertices=rows.flat(),edges=[[0,1]];
    for(let i=2;i<vertices.length;i+=2)edges.push([i-2,i],[i-1,i+1],[i,i+1]);
    if(loop)edges.push([vertices.length-2,0],[vertices.length-1,1]);
    result.push({name,vertices,edges});
  }
  for(const [i,[e,n,x,y,level=0]] of (plan.walls??[]).entries()){
    const count=!level&&plan.climbs?.length?Math.min(256,Math.ceil(Math.hypot(x-e,y-n)/.25)):1;
    const rows=[];
    for(let j=0;j<=count;j++){
      const east=e+(x-e)*j/count,north=n+(y-n)*j/count;
      const h=level||ground(plan.climbs,east,north);
      rows.push([[east,h,-north],[east,h+2.4,-north]]);
    }
    strip('Wall '+(i+1)+' at '+level+' m',rows);
  }
  for(const [i,c] of (plan.climbs??[]).entries()){
    const {run,u,v,half,end}=profile(c),rows=[];
    function row(at){
      rows.push([-half,half].map(side=>{
        const e=c.east+at*u-side*v,n=c.north+at*v+side*u;
        return [e,ground(plan.climbs,e,n),-n];
      }));
    }
    const count=c.steps||1;
    for(let j=0;j<=count;j++)row(run*j/count);
    if(c.landing)row(end);
    strip((c.steps?'Stairs ':'Ramp ')+(i+1),rows);
  }
  for(const {a,b,start} of landings(plan.stops)){
    const rows=[];
    for(let i=0;i<16;i++){
      const angle=i*Math.PI/8;
      rows.push([a,b].map(p=>[p.east+.45*Math.cos(angle),levelOf(p),-p.north-.45*Math.sin(angle)]));
    }
    strip('Lift at stop '+(start+1),rows,true);
  }
  return result;
}
