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
