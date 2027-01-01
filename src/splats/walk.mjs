import { movement } from '../rooms/visit-input.mjs';
import { onFoot } from './foot.mjs';
import { compass } from './map.mjs';

// Borrow the actual WebGL canvas during a rehearsal. The original frame,
// editing fields and typed review stay with the pass behind the dialog.
export function walker({by,edit,lens,draw,finish,failed}) {
  const panel=by('on-foot'),stage=by('stage'),host=lens.parentElement;
  const tracker=compass(by('tracker'));
  const message=text=>{by('guide').textContent=text;};
  const focus=()=>stage.focus({preventScroll:true});
  let trip,snapshot,request,last;
  const state={get walking(){return !!trip;},get pose(){return trip.state.pose;}};
  const input=movement(by,state,{within:panel,refresh,pause:stop,reset});
  function stop(){
    input.release();
    cancelAnimationFrame(request);request=undefined;last=null;
  }
  function reset(){
    stop();trip.reset();message('Back at the start of this walk.');refresh();
  }
  function refresh(){
    if(trip&&request===undefined)request=requestAnimationFrame(tick);
  }
  function tick(time){
    request=undefined;
    if(!trip)return;
    const dt=last===null?1/60:Math.min(.08,(time-last)/1000);
    const move=input.motion(dt);
    trip.advance(move);last=move.active?time:null;
    const p=state.pose;
    try{draw(p);}catch(error){close();failed(error.message);return;}
    by('direction').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(p.heading/45)%8]+' · '+Math.round(p.heading)%360+'°';
    by('room-readout').textContent=`E ${p.east.toFixed(2)} · N ${p.north.toFixed(2)} · tilt ${Math.round(p.pitch)}°`;
    tracker(snapshot.plan,snapshot.path,p,edit?trip.views:[]);
    if(move.active)refresh();
  }
  function marks(){
    if(!edit)return;
    const n=trip.views.length;
    by('record').disabled=n===8;
    by('unmark').disabled=n===1;
    by('use-views').disabled=n===1;
    by('use-views').textContent=n===1?'Mark a second view':'Use '+n+' views as path';
    refresh();
  }
  function close(replace){
    if(!trip)return;
    stop();
    const heldFrame=snapshot.frame;
    trip=null;snapshot=null;
    host.prepend(lens);lens.inert=false;
    panel.close();
    finish(replace,heldFrame);
  }
  function open(options) {
    const {plan,path,frame}=options;
    trip=onFoot(plan,path.images[frame]);
    snapshot={plan,path,frame};
    by('return').textContent='Back to frame '+frame;
    const count=plan.walls?.length??0;
    const barrier=count?'Only the teal walls block movement.':'No walls drawn. You can pass through scenery.';
    by('foot-note').textContent=`Level walk at ${state.pose.up.toFixed(2)} m. ${barrier} Range ±500 m per axis.`;
    message(edit?'Start marked. Move to your next view.':'Explore freely. Edit a copy to mark new views.');
    lens.inert=true;stage.prepend(lens);
    panel.showModal();panel.scrollTop=0;focus();
    last=null;marks();refresh();
  }
  panel.addEventListener('cancel',event=>{event.preventDefault();close();});
  panel.addEventListener('close',()=>{if(!panel.open)close();});
  window.addEventListener('pagehide',()=>close());
  by('return').onclick=()=>close();
  by('reset').onclick=()=>{reset();focus();};
  function step(turn) {
    if(turn)state.pose.heading=(state.pose.heading+turn+360)%360;
    else if(trip.advance({forward:.4,right:0})<.39)message('The way ahead is blocked. Try another direction.');
    else message('Stepped forward.');
    focus();refresh();
  }
  by('ahead').onclick=()=>step(0);
  by('look-left').onclick=()=>step(-15);
  by('look-right').onclick=()=>step(15);
  panel.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const key=e.key.toLowerCase();
    if(!['i','k'].includes(key))return;
    e.preventDefault();
    state.pose.pitch=Math.min(85,Math.max(-85,state.pose.pitch+(key==='i'?2:-2)));
    refresh();
  };
  if(edit) {
    by('record').onclick=()=>{
      try{trip.remember();marks();message('View '+trip.views.length+' marked.');}
      catch(error){message(error.message);}
      focus();
    };
    by('unmark').onclick=()=>{trip.undo();marks();message('Last view removed.');focus();};
    by('use-views').onclick=()=>{
      try{close(trip.draft());}catch(error){message(error.message);}
    };
  }
  return {open,close};
}

// The plan and ordinary undo stack own finished walls. A first point is a
// transient draft and never appears in the saved camera or the film.
export function wallDrawing({by,place,redraw}) {
  const box=by('walls'),help=by('help'),normal=help.textContent;
  const east=by('wall-east'),north=by('wall-north');
  const message=text=>{by('wall-instruction').textContent=text;};
  let anchor,lines;
  function setAnchor(point) {
    anchor=point;
    by('wall-point').textContent=point?'Finish wall':'Start wall';
    by('wall-cancel').hidden=!point;
    message(point?'Start at '+point.east+' east, '+point.north+' north. Choose the other end.':'Choose the first end.');
  }
  function reset(plan) {
    lines=plan.walls??[];
    setAnchor(null);
    by('wall-total').textContent=lines.length?'· '+lines.length:'';
    by('wall-pop').disabled=by('wall-clear').disabled=!lines.length;
  }
  function point(p) {
    if(!box.open)return false;
    if(![p.east,p.north].every(n=>Number.isFinite(n)&&Math.abs(n)<=500)){
      message('Place both ends within 500 m east and north of the centre.');return true;
    }
    const x=+p.east.toFixed(3),y=+p.north.toFixed(3);
    east.value=x;north.value=y;
    if(!anchor){setAnchor({east:x,north:y});redraw();return true;}
    try{
      const length=Math.hypot(x-anchor.east,y-anchor.north);
      place([...lines,[anchor.east,anchor.north,x,y]]);
      message('Wall '+lines.length+' · '+length.toFixed(2)+' m. Choose another start or close this panel.');
    }catch(error){message(error.message);}
    return true;
  }
  by('wall-point').onclick=()=>point({east:east.valueAsNumber,north:north.valueAsNumber});
  by('wall-cancel').onclick=()=>{setAnchor(null);redraw();};
  by('wall-pop').onclick=()=>place(lines.slice(0,-1));
  by('wall-clear').onclick=()=>place([]);
  box.ontoggle=()=>{
    help.textContent=box.open?'Drawing player walls · tap two ends.':normal;
    setAnchor(null);redraw();
  };
  return {reset,point,anchor:()=>anchor};
}
