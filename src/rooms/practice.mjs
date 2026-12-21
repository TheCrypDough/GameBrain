import { empty,addRoom,addOpening,addProp } from './plan.mjs';

// An original, entirely designed space to explore without an address or files.
export function observatory(){
  const plan=empty();
  plan.name='The Tide Room';
  plan.source='An imaginary reading room and small coastal observatory.';
  plan.start={east:0,north:-5,heading:0,pitch:0};
  addRoom(plan,[-4,0],[4,5]);
  addRoom(plan,[-4,5],[4,12]).finish='stone';
  plan.walls[0].finish='cedar';
  plan.walls[2].finish='steel';
  plan.walls[5].finish='cedar';
  function portal(w,x,width=1.8,door=false,height=2.2,sill=.65){
    const o=addOpening(plan,'w'+w,x,door?'door':'window');
    Object.assign(o,{width,height,sill:door?0:sill});
  }
  portal(1,4,2,true,2.75);
  portal(1,1.7,1.55);
  portal(1,6.3,1.55);
  portal(2,2.5,2.8);
  portal(3,4,2.7,true,2.9);
  portal(4,2.5,2.8);
  for(const w of [5,7]){
    portal(w,1.85,2.5,false,2.5,.4);
    portal(w,5.15,2.5,false,2.5,.4);
  }
  portal(6,4,6.6,false,2.55,.4);
  function prop(kind,x,y,angle=0,finish){
    const v=addProp(plan,kind,[x,y]);v.angle=angle;
    if(finish)v.finish=finish;
    return v;
  }
  prop('cabinet',-2.65,4.6);
  prop('cabinet',2.65,4.6);
  prop('bench',-2.85,2.25,90);
  prop('lamp',-2.8,3.55);
  prop('plant',-3.2,.75);
  prop('table',2.65,2.8,90);
  prop('bench',1.8,2.8,90);
  prop('plant',3.1,.85,40,'jade');
  prop('model',0,8.8);
  prop('plant',3.1,5.85,25);
  prop('plant',-3.1,5.85,-25);
  prop('sofa',-3.1,8.2,90);
  prop('sofa',3.1,8.2,-90,'red');
  prop('lamp',-3.2,10);
  prop('lamp',3.2,10);
  prop('bench',0,11.1,180);
  plan.stops=[
    {east:-1.2,north:-4.8,heading:12,pitch:4,height:1.38,fov:70,seconds:3.5},
    {east:0,north:.95,heading:356,pitch:-4,height:1.6,fov:65,seconds:3.5},
    {east:.18,north:5.65,heading:354,pitch:-6,height:1.45,fov:64,seconds:2.5},
    {east:1.46,north:7.6,heading:309,pitch:10,height:1.18,fov:53,seconds:2.5},
    {east:1.65,north:9.45,heading:248,pitch:-5,height:1.85,fov:50,seconds:2},
  ];
  return plan;
}
