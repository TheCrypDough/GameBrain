import {world} from './world.mjs';
import {tideAction} from './tide-action.mjs';
import {movement} from './visit-input.mjs';
import {planView} from './visit-plan.mjs';
import {compile,walk} from './navigation.mjs';
import {closestAction,distance,markAt,shotPaths} from './story-path.mjs';

function renderSet(canvas,set,full){
  const renderer=world(canvas,set.plan,{quality:full?'full':'light',time:set.light,coast:set.coast,
    action:set.coast&&set.event==='ferries'?tideAction:null});
  return {draw:renderer.draw,edge:renderer.edge,dispose:renderer.dispose};
}

// The render worker uses the same camera as the player. It must fail if a
// 3D frame can't be made, rather than silently printing the fallback map.
export function stageCamera(canvas,set,width=1280){
  const view=renderSet(canvas,set,true);
  const paths=shotPaths(set);
  return {dispose:view.dispose,draw({scene,frame,branch}){
    view.draw(markAt(paths,scene,frame,branch),width,width*9/16,{scene,frame,branch});
  }};
}

const directions=['↑','↗','→','↘','↓','↙','←','↖'];
function bearing(eye,mark){
  const angle=Math.atan2(mark.east-eye.east,mark.north-eye.north)*180/Math.PI-eye.heading;
  return directions[(Math.round(angle/45)%8+8)%8];
}

export function stageWalk(canvas,set,root){
  const find=key=>root.querySelector('[data-'+key+']');
  const ui=find('walk'),home=find('return'),notice=find('near');
  const model=compile(set.plan),paths=shotPaths(set);
  const start=paths.opening.at(-1),state={walking:false,pose:{...start}};
  const choices=[...root.querySelectorAll('[data-choice]')].map(button=>({button,key:button.dataset.choice}));
  let view;
  try{
    view=renderSet(canvas,set,!matchMedia('(max-width: 670px)').matches);
    canvas.dataset.view='world';
  }catch{
    view={draw:planView(canvas,set.plan),edge:Infinity};
    canvas.dataset.view='plan';
    find('map-only').hidden=false;
  }
  const region=canvas.parentElement;
  canvas.tabIndex=-1;
  let raf=0,previous=0;
  function draw(){
    const size=canvas.getBoundingClientRect();
    const scale=Math.min(devicePixelRatio||1,1280/Math.max(size.width,1),900/Math.max(size.height,1));
    view.draw(state.pose,Math.max(1,size.width*scale),Math.max(1,size.height*scale),state.cue);
    if(!state.walking)return;
    const near=closestAction(set,state.pose);
    for(const {button,key} of choices){
      const mark=set.plan.stops[set[key]-1];
      const text=key===near?'At this mark':bearing(state.pose,mark)+' '+distance(state.pose,mark).toFixed(1)+' m';
      if(button.dataset.bearing!==text)button.dataset.bearing=text;
      button.classList.toggle('sl-reached',key===near);
    }
    const text=near?'Press Enter here or choose below':'Walk or pick a route';
    if(notice.textContent!==text)notice.textContent=text;
  }
  function schedule(){
    if(!raf&&state.walking&&!document.hidden)raf=requestAnimationFrame(update);
  }
  function update(now){
    raf=0;
    if(!state.walking)return;
    const dt=Math.max(.001,Math.min(.09,(now-previous)/1000));
    previous=now;
    const {forward,right,active}=controls.motion(dt);
    if(active){
      const after=walk(model,state.pose,forward,right);
      if(after.north<=view.edge)state.pose=after;
      schedule();
    }
    draw();
  }
  function reset(){
    if(!state.walking)return;
    controls.release();
    state.pose={...start};
    canvas.focus({preventScroll:true});
    draw();
  }
  function stop(){
    controls.release();
    cancelAnimationFrame(raf);
    raf=0;
    previous=0;
  }
  const controls=movement(key=>key==='stage'?canvas:find(key),state,
    {refresh:schedule,reset,within:root,pause:stop});
  canvas.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.repeat||!state.walking)return;
    const near=closestAction(set,state.pose);
    if(near){
      event.preventDefault();
      choices.find(item=>item.key===near).button.click();
    }
  });
  home.onclick=reset;
  function drawFrame({scene,frame,view:moment,branch,reduced,walkFrom}){
    const walking=moment==='choice';
    if(walking!==state.walking||walking&&walkFrom!==undefined){
      stop();
      state.walking=walking;
      ui.hidden=!walking;
      region.classList.toggle('sl-walking',walking);
      canvas.tabIndex=walking?0:-1;
      canvas.setAttribute('aria-label',walking?'Walk with WASD, turn with Q or E, Enter chooses a nearby mark':'Rehearsal stage');
      if(walking)state.pose={...(walkFrom??start)};
    }
    // Cut both staging and action to their resting pose for reduced motion.
    const at=!reduced?frame:branch?scene.handoff+scene.reaction:moment==='opening'?0:scene.handoff;
    state.cue={scene,frame:at,branch};
    if(!walking)state.pose=markAt(paths,scene,at,branch);
    draw();
  }
  return {draw:drawFrame,stop,walker:()=>state.walking?{...state.pose}:null};
}
