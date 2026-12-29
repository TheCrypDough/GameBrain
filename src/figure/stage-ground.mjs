import {createGrid,landscapePlants} from '../landscape/grid.mjs';
import {landSettings} from '../landscape/plan.mjs';
import {floorAt,radians,survey} from '../landscape/traversal.mjs';

// Score the skyline across a wide shot, not just down the centre line.
// A high bank or tree close to the stage should outweigh a distant ridge.
export function openBearing({grid,roots,east,north,height}){
  let best=0,lowest=Infinity;
  for(let angle=0;angle<360;angle+=15){
    let penalty=0;
    for(const shift of [-27,-13,0,13,27]){
      const x=Math.sin((angle+shift)*radians),y=Math.cos((angle+shift)*radians);
      let horizon=-.16;
      for(const d of [12,16,22,30,44,62,92,145]){
        const a=east+d*x,b=north+d*y;
        if(Math.max(Math.abs(a),Math.abs(b))>254)break;
        horizon=Math.max(horizon,(floorAt(grid,a,b)-height-1.45)/d);
      }
      for(const [kind,a,b,z,h] of roots){
        if(kind===2)continue;
        const front=(a-east)*x+(b-north)*y;
        if(front<10||front>70||Math.abs((a-east)*y-(b-north)*x)>h*.32)continue;
        horizon=Math.max(horizon,(z+h-height-1.45)/front);
      }
      penalty+=horizon*(shift===0?2:1);
    }
    if(penalty<lowest){best=angle;lowest=penalty;}
  }
  return best;
}

// Stage coordinates are metres around the performance. Keep the original
// map, walking route and saved elevation samples completely independent.
export function locationGround(site){
  const plan=landSettings(site.land);
  const source=createGrid(plan),plants=landscapePlants(source,plan);
  const trail=survey(source,plan,plants);
  const [shore,high,far]=trail.route;
  const point={start:trail.start,shore,high,far}[site.point];
  const {east,north,z}=point;
  const pier=z<plan.water+.8;
  const height=pier?plan.water+1.12:z;
  const grid={...source,heights:source.heights.slice()};
  for(let i=0;i<grid.heights.length;i++){
    const x=i%grid.samples*grid.step+plan.west;
    const y=grid.grid.northMeters-Math.floor(i/grid.samples)*grid.step;
    const distance=Math.hypot(x-east,y-north);
    if(distance>14)continue;
    const t=Math.max(0,(distance-7)/7);
    const flat=pier?Math.min(grid.heights[i],height-1.5):height;
    grid.heights[i]=flat+(grid.heights[i]-flat)*t*t*(3-2*t);
  }
  const roots=plants.filter(([,x,y])=>Math.hypot(x-east,y-north)>14);
  const name=point.name??'Starting point';
  return {plan,grid,roots,east,north,height,pier,name};
}
