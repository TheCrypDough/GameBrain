// The workshop is a toy world. A very large site or a tiny model
// still gets a bounded avatar. Stay on the walkable layer above water.
export function walker(w,cell){
  const scale=Math.max(.085,Math.min(cell,.52));
  const radius=Math.max(.65,.26/scale),height=Math.max(3.5,1.8/scale);
  const eye=height*.88,step=Math.max(1,Math.floor(.32/scale));
  function clear(x,floor,z){
    if(x<radius||x>=w.nx-radius||z<radius||z>=w.nz-radius||floor<9)return false;
    const top=Math.ceil(floor+height);
    for(let a=Math.floor(x-radius);a<=x+radius;a++)for(let c=Math.floor(z-radius);c<=z+radius;c++){
      const dx=Math.max(a-x,0,x-a-1),dz=Math.max(c-z,0,z-c-1);
      if(dx*dx+dz*dz>=radius*radius)continue;
      for(let y=floor;y<top;y++)if(w.get(a,y,c))return false;
    }
    return true;
  }
  function footing(x,y,z){
    return w.get(Math.floor(x),y-1,Math.floor(z))!==0&&clear(x,y,z);
  }
  function spawn(){
    // Search the near bank first, then the rest of the cutaway.
    for(let z=w.nz-9;z>=1;z--)for(let i=0;i<w.nx;i++){
      const x=Math.floor(w.nx/2)+.5+(i%2===0?i/2:-(i+1)/2);
      for(const y of [12,11,13,10,14,9])if(footing(x,y,z+.5))
        return {feet:[x,y+eye,z+.5],yaw:0,pitch:-.07};
    }
    return null;
  }
  function valid({feet:[x,y,z]}){
    return footing(x,Math.round(y-eye),z);
  }
  function move(pose,forward,side,seconds){
    if(!forward&&!side)return;
    const pos=pose.feet,a=pose.yaw;
    const distance=Math.min(.08,seconds)*2.85/scale/Math.max(1,Math.hypot(forward,side));
    const n=Math.max(1,Math.ceil(distance/.22));
    function attempt(x,z){
      const current=Math.round(pos[1]-eye);
      for(let h=current+step;h>=current-step;h--){
        if(!footing(x,h,z))continue;
        if(h>current&&!clear(pos[0],h,pos[2]))return;
        if(h<current&&!clear(x,current,z))return;
        pos[0]=x;pos[1]=h+eye;pos[2]=z;
        return;
      }
    }
    for(let i=0;i<n;i++){
      attempt(pos[0]+distance/n*(Math.sin(a)*forward+Math.cos(a)*side),pos[2]);
      attempt(pos[0],pos[2]+distance/n*(Math.sin(a)*side-Math.cos(a)*forward));
    }
  }
  return {spawn,move,valid};
}
