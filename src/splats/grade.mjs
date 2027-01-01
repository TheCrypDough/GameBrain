// A marked climb changes the walkable height at a map point. A rise starts
// at the low line, reaches its full height at the arrow, then stays level
// for the landing. Soften the outside edges to avoid a jump into empty space.
// Interior side rails and ledges are separate, explicitly drawn player walls.
export function playerClimbs(items=[]) {
  if(!Array.isArray(items)||items.length>12)throw Error('Mark up to 12 climbs per pass.');
  return items.map(item=>{
    const {east,north,x,y,rise,width,landing,steps}=item??{};
    if(![east,north,x,y].every(n=>Number.isFinite(n)&&Math.abs(n)<=500))
      throw Error('Keep both ends of the climb within 500 m east and north of the centre.');
    const run=Math.hypot(x-east,y-north);
    if(run<.25)throw Error('Put the top at least 25 cm from the bottom.');
    if(!Number.isFinite(rise)||rise<.05||rise>30||rise>run+1e-9)
      throw Error('Set the rise between 0.05 and 30 m, no higher than the horizontal run.');
    if(!Number.isFinite(width)||width<.6||width>500||!Number.isFinite(landing)||landing<0||landing>500)
      throw Error('Choose a width from 0.6 to 500 m and a landing length from 0 to 500 m.');
    if(!Number.isInteger(steps)||steps<0||steps>160)
      throw Error('Use 0 for a smooth slope or 1 to 160 whole steps.');
    if(steps&&(rise>steps*.25+1e-9||run+1e-9<steps*.15))
      throw Error('Allow up to 25 cm rise and at least 15 cm depth per step. Use 0 steps for a slope.');
    return {east,north,x,y,rise,width,landing,steps};
  });
}

export function profile({east,north,x,y,width,rise,landing}) {
  const dx=x-east,dy=y-north,run=Math.hypot(dx,dy);
  return {run,u:dx/run,v:dy/run,half:width/2,end:run+landing,edge:Math.max(1,rise*1.5)};
}

function position(c,e,n) {
  const {run,u,v,half,end,edge}=profile(c);
  const x=e-c.east,y=n-c.north;
  const along=x*u+y*v,side=Math.abs(x*v-y*u);
  const fade=Math.max(0,1-Math.max(0,side-half,along-end)/edge);
  const t=Math.max(0,Math.min(1,along/run));
  return {t,fade};
}
export function ground(climbs,e,n) {
  let level=0;
  for(const c of climbs??[]){
    const {t,fade}=position(c,e,n);
    let height=t;
    if(c.steps){
      // Ease between treads so moving slowly never snaps the lens.
      const k=t*c.steps,i=Math.floor(k),f=k-i;
      height=(i+f*f*(3-2*f))/c.steps;
    }
    level+=height*c.rise*fade;
  }
  return level;
}

// A foot lands on each tread during a climb. A lateral traverse, the soft
// shoulders and any remaining flat path keep the ordinary stride cadence.
export function footTravel(climbs,a,b,e,n){
  let beats=0;
  for(const c of climbs)if(c.steps){
    const p=position(c,a,b),q=position(c,e,n);
    beats=Math.max(beats,Math.abs(p.t-q.t)*c.steps*Math.min(p.fade,q.fade));
  }
  return beats;
}
