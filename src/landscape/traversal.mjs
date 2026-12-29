// East and north are metres in the same frame as the exported heightmap.
// Heading is clockwise from north. Only the renderer reverses north to Z.
export const radians=Math.PI/180;
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const distance=(a,b)=>Math.hypot(a.east-b.east,a.north-b.north);
export const bearing=(a,b)=>Math.atan2(b.east-a.east,b.north-a.north)/radians;
const edge=254;
export const radius=11;

// The orbit preview uses a triangular grid. Walking on that same pair of
// triangles avoids sinking through the diagonal on sharp ridges.
export function floorAt(grid,east,north){
  const {samples,step,heights}=grid;
  const half=(samples-1)/2;
  const x=clamp(half+east/step,0,samples-1),y=clamp(half-north/step,0,samples-1);
  const col=Math.min(Math.floor(x),samples-2),row=Math.min(Math.floor(y),samples-2);
  const i=col+row*samples,a=heights[i],b=heights[i+1],c=heights[i+samples],d=heights[i+samples+1];
  const u=x-col,v=y-row;
  return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
}

export function survey(grid,plan,plants){
  const trees=plants.filter(([kind])=>kind!==2);
  const clear=(east,north,pad)=>!trees.some(([,x,y,,h])=>
    (east-x)**2+(north-y)**2<(.052*h+pad)**2);
  const ground=(east,north)=>floorAt(grid,east,north);
  const field=[];
  for(let y=-210;y<=210;y+=10)for(let x=-210;x<=210;x+=10){
    const {grade}=grid.ground(x,y);
    const z=ground(x,y),delta=z-plan.water;
    field.push({east:x,north:y,z,delta,grade});
  }
  const used=[];
  function pick(score,limit){
    let best,cost=Infinity;
    for(const p of field){
      if(used.some(q=>distance(p,q)<limit))continue;
      const value=score(p);
      if(value<cost&&clear(p.east,p.north,2)){
        cost=value;
        best=p;
      }
    }
    used.push(best);
    return best;
  }
  const start=pick(p=>Math.abs(p.delta-4)*2+p.grade*97+Math.hypot(p.east,p.north)*.25+
    (p.delta<.9?175:0),0);
  const shore=pick(p=>Math.abs(p.delta)*5+p.grade*12+distance(p,start)*.08,63);
  const high=pick(p=>-p.delta*3+p.grade*27+distance(p,shore)*.16,90);
  const far=pick(p=>-distance(p,start)+p.grade*14+distance(p,high)*.37,93);
  const route=[{...shore,name:Math.abs(shore.delta)<=3?'Shoreline':shore.delta<0?'Open water':'Low ground'},
    {...high,name:high.delta>1?'Lookout':'Horizon'},{...far,name:'Far side'}];
  return {start,route,ground,clear,trees,water:plan.water};
}

export function face(player,site){
  const to=site.route[player.index]??site.start;
  player.heading=(bearing(player,to)+360)%360;
  const diff=Math.max(site.water,to.z)+1-player.up;
  player.pitch=clamp(Math.atan2(diff,Math.max(1,distance(player,to)))/radians,-60,38);
}
export function arrival(site){
  const {east,north,z}=site.start;
  const player={east,north,up:Math.max(z+1.68,site.water+1.1),heading:0,pitch:0,
    swimming:site.start.delta<-.88,flying:false,index:0,blocked:''};
  face(player,site);
  return player;
}

export function changeFlight(player,site){
  player.flying=!player.flying;
  player.blocked='';
  if(player.flying){
    player.up=Math.max(site.water,site.ground(player.east,player.north),player.up)+8;
    player.swimming=false;
  }else{
    const {east,north}=player;
    if(!site.clear(east,north,.38)){
      player.flying=true;
      player.blocked='Move clear of the tree before landing.';
      return;
    }
    const z=site.ground(east,north);
    player.swimming=z<site.water-.88;
    player.up=Math.max(z+1.68,site.water+1.1);
  }
}

export function travel(player,site,weather,input,seconds){
  const dt=clamp(seconds,0,.2);
  const {forward,right,lift,boost}=input;
  const phi=player.heading*radians;
  const speed=player.onFoot&&!player.flying&&!player.swimming?(boost?5:1.94):
    (player.flying?26:player.swimming?3.6:6)*(boost?1.8:1);
  const scale=speed/Math.max(1,Math.hypot(forward,right));
  const drift=player.swimming?1:0;
  const dx=dt*((forward*Math.sin(phi)+right*Math.cos(phi))*scale+drift*weather.currentEast);
  const dy=dt*((forward*Math.cos(phi)-right*Math.sin(phi))*scale+drift*weather.currentNorth);
  // Keep walking steps smaller than a trunk even after a slow frame.
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.21));
  function step(x,y){
    const a=player.east,b=player.north;
    const east=clamp(a+x,-edge,edge),north=clamp(b+y,-edge,edge);
    if(a===east&&b===north)return 'Edge of the map';
    if(!player.flying){
      if(!site.clear(east,north,.38))return 'Tree ahead';
      const rise=site.ground(east,north)-Math.max(site.water-.88,site.ground(a,b));
      if(rise>Math.hypot(east-a,north-b)*1.17)return 'Steep slope · fly to cross';
    }
    player.east=east;
    player.north=north;
    return '';
  }
  player.blocked='';
  if(dx||dy)for(let i=0;i<steps;i++){
    const x=dx/steps,y=dy/steps;
    const blocked=step(x,y);
    if(!blocked)continue;
    player.blocked=blocked;
    // Preserve the obstacle hint when sliding along it, including cardinal
    // bearings where a tiny sine or cosine should not count as movement.
    if(Math.abs(x)>1e-8&&Math.abs(y)>1e-8&&(!step(x,0)||!step(0,y)))continue;
    break;
  }
  const floor=site.ground(player.east,player.north);
  player.swimming=!player.flying&&floor<site.water-.88;
  if(player.flying){
    const minimum=Math.max(floor,site.water)+1.4;
    player.up=clamp(player.up+dt*speed*lift,minimum,360);
  }else{
    const bob=player.swimming?Math.sin(weather.time*2.2)*Math.min(.19,weather.waveHeight*.07):0;
    player.up=Math.max(floor+1.68,site.water+1.1+bob);
  }
  const next=site.route[player.index];
  if(next&&distance(player,next)<=radius){
    player.index++;
    return next.name;
  }
}
