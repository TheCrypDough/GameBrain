// All motion belongs to a shot frame. During a player decision the clock
// and sea stay still, even as the player walks or leaves the tab.
function ease(n){
  const t=Math.max(0,Math.min(1,n));
  return t*t*(3-2*t);
}
export function tideAt({scene,frame,branch}){
  const {reveal,handoff,reaction}=scene;
  const dial=frame<reveal?0:.36+.64*ease((frame-reveal)/Math.min(24,handoff-reveal));
  const elapsed=branch?Math.max(0,(frame-handoff)/reaction):0;
  const crossing=ease(elapsed);
  const boat=(key,enter)=>{
    const loss=key===branch?0:ease((elapsed-.16)/.66);
    const returning=key===branch?crossing:0;
    const size=enter*(1-loss);
    const sparks=4*loss*(1-loss);
    return {size,returning,sparks};
  };
  return {seconds:frame/24,dial,ferry:boat('left',1),school:boat('right',dial)};
}

// Both engines use these transforms in the same metre frame. The winning
// model crosses in front of the clock. The other disappears with its ship.
export function boatPose({size,returning:r,sparks},{seconds:t,dial},side){
  const phase=t*1.35+.69*side;
  const heave=Math.sin(phase),heel=.028*Math.cos(phase);
  const east=side*.941*(1-r)+(side<0?.30:0)*r;
  const height=1.526-(side<0?.3:.056)*r+.013*heave;
  const front=.12+(side<0?.298:.78)*r+.43*Math.sin(Math.PI*r);
  return {size,sparks,phase,position:[side*(14.5+.64*Math.cos(.32*t)-3.85*r),-3.13+.084*heave,-66+10*r],
    rotation:[.026*heave,side===-1?.18:Math.PI-.18,heel],
    platform:[east,height,-8.8+front],scale:dial*size*(.74+(side<0?.27:.68)*r),stemSize:dial*size,
    turn:(side<0?.16:Math.PI-.16)+(side<0?.66:.12)*r};
}
