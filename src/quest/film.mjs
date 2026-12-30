import {terrain} from './terrain.mjs';
import {clearance} from './roads.mjs';

// The level GLB is centred by its measured bounds when loaded as a stage
// piece. Find an approach to the chosen building with room for the actors
// and a short 28 mm shot. Return ordinary, editable stage coordinates in cm.
export function questMark(data,stop,pair=false){
  const [x,z]=data.points[stop];
  const obstacles=[];
  let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity,top=-Infinity,bottom=Infinity;
  terrain(data,(name,shape,color,u,v,y,w,d,h)=>{
    left=Math.min(left,u-w/2);right=Math.max(right,u+w/2);
    back=Math.min(back,v-d/2);front=Math.max(front,v+d/2);
    bottom=Math.min(bottom,y-h/2);top=Math.max(top,y+h/2);
    if(y+h/2>.008)obstacles.push({p:[u,v],r:Math.max(w,d)/2,tall:y+h/2>.19});
  });
  const cx=(left+right)/2,cz=(back+front)/2;
  let best;
  for(const offset of [1.4,1.55,1.7,1.85,2,2.15,2.3])for(let yaw=-180;yaw<180;yaw+=5){
    const a=-yaw*Math.PI/180,sin=Math.sin(a),cos=Math.cos(a);
    const mark=[x+offset*sin,z+offset*cos];
    const dx=mark[0]-cx,dz=mark[1]-cz;
    const sx=-dx*cos+dz*sin,sz=-dx*sin-dz*cos;
    // Prefer a full-size building. Keep the entire transform inside the
    // same slider limits even for a place against the edge of the map.
    const size=Math.min(365,999/Math.abs(sx),(sz>0?499:1499)/Math.abs(sz));
    // Even on a corner lot, keep a doorway near human scale and keep
    // the action on the board. Favor a clear floor under both sets of feet.
    const fits=size>=150&&mark[0]>.42&&mark[0]<19.58&&mark[1]>.42&&mark[1]<11.58;
    const camera=[mark[0]+sin*345/size,mark[1]+cos*345/size];
    const feet=(pair?[-82.5,82.5]:[0]).map(side=>[mark[0]+cos*side/size,mark[1]-sin*side/size]);
    let air=250,room=250;
    for(const {p,r,tall} of obstacles){
      if(Math.abs(p[0]-mark[0])>4||Math.abs(p[1]-mark[1])>4)continue;
      for(const foot of feet){
        const free=(Math.hypot(p[0]-foot[0],p[1]-foot[1])-r)*size;
        room=Math.min(room,free);
        if(tall)air=Math.min(air,(clearance(p,foot,camera)-r)*size);
      }
    }
    const score=(fits?10000:0)+Math.min(64,air)*5+Math.min(56,room)*4+size*.33-Math.abs(yaw)*.35-offset*18;
    if(!best||score>best.score)best={score,piece:{
      x:Math.round(sx*size),z:Math.round(sz*size),y:Math.ceil(bottom*size),
      height:Math.round((top-bottom)*size),yaw,shadow:false
    }};
  }
  return best.piece;
}
