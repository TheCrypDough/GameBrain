import { playerClimbs,ground } from './grade.mjs';
import {levelOf,levelLabel,onLevel} from './storeys.mjs';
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
  let trip,snapshot,request,last,connections;
  const ride=by('ride');
  function lifts(){
    const links=trip.lifts();
    if(connections?.length===links.length&&links.every((link,i)=>link===connections[i]))return;
    connections=links;
    ride.hidden=!links.length;
    const seen=new Set();
    ride.replaceChildren(...links.flatMap(link=>{
      const label=levelLabel(levelOf(link.to));
      if(seen.has(label))return [];
      seen.add(label);
      const button=document.createElement('button');
      button.type='button';button.textContent='Lift to '+label;
      button.onclick=()=>{
        stop();
        try{
          trip.ride(link,edit);marks();refresh();
          message('Arrived · '+label+(edit?' · Both landings marked.':''));
        }catch(error){message(error.message);}
        focus();
      };
      return [button];
    }));
  }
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
    lifts();
    by('room-readout').textContent=`E ${p.east.toFixed(2)} · N ${p.north.toFixed(2)} · tilt ${Math.round(p.pitch)}°`+
      (p.level?' · Floor '+levelLabel(p.level):snapshot.plan.climbs?.length?' · floor +'+ground(snapshot.plan.climbs,p.east,p.north).toFixed(2)+' m':'');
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
    snapshot={plan,path,frame};connections=null;
    ride.replaceChildren();ride.hidden=true;
    by('return').textContent='Back to frame '+frame;
    const count=plan.walls?.length??0;
    const barrier=(count?'Only the teal walls block movement.':'No walls drawn. You can pass through scenery.')+
      (plan.stops.some(m=>m.level)?' Amber squares mark lifts. Approach to ride.':'');
    by('foot-note').textContent=(plan.climbs?.length?'Violet arrows point uphill.':`Level walk at ${state.pose.up.toFixed(2)} m.`)+
      ` ${barrier} Range ±500 m per axis.`;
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
  return {open,close,active:()=>panel.open};
}

// The plan and ordinary undo stack own finished walls. A first point is a
// transient draft and never appears in the saved camera or the film.
export function wallDrawing({by,place,redraw}) {
  const box=by('walls'),help=by('help'),normal=help.textContent;
  const east=by('wall-east'),north=by('wall-north');
  const message=text=>{by('wall-instruction').textContent=text;};
  let anchor,lines,m,other;
  function setAnchor(point) {
    anchor=point;
    by('wall-point').textContent=point?'Finish wall':'Start wall';
    by('wall-cancel').hidden=!point;
    message(point?'Start at '+point.east+' east, '+point.north+' north. Choose the other end.':'Choose the first end.');
  }
  function reset(plan,index) {
    m=levelOf(plan.stops[index]);
    lines=onLevel(plan.walls,m);
    other=(plan.walls??[]).filter(line=>(line[4]??0)!==m);
    by('wall-floor').hidden=!plan.stops.some(p=>p.level)&&!other.length;
    by('wall-floor').textContent='Editing '+levelLabel(m)+' only · '+other.length+' walls on other floors.';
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
      place([...other,...lines,[anchor.east,anchor.north,x,y,...(m?[m]:[])]]);
      message('Wall '+lines.length+' · '+length.toFixed(2)+' m. Choose another start or close this panel.');
    }catch(error){message(error.message);}
    return true;
  }
  by('wall-point').onclick=()=>point({east:east.valueAsNumber,north:north.valueAsNumber});
  by('wall-cancel').onclick=()=>{setAnchor(null);redraw();};
  by('wall-pop').onclick=()=>place([...other,...lines.slice(0,-1)]);
  by('wall-clear').onclick=()=>place(other);
  box.ontoggle=()=>{
    if(box.open)by('climbs').open=false;
    if(!by('climbs').open)help.textContent=box.open?'Drawing player walls · tap two ends.':normal;
    setAnchor(null);redraw();
  };
  return {reset,point,anchor:()=>anchor};
}

// Draw and tune a climb in the same undo history as the camera stops.
// Keep a single provisional bottom out of the saved pass.
export function climbDrawing({by,place,redraw}) {
  const box=by('climbs'),help=by('help'),normal=help.textContent;
  const field=k=>by('climb-'+k),value=k=>field(k).valueAsNumber;
  const message=t=>{field('instruction').textContent=t;};
  const dimensions=()=>({rise:value('rise'),width:value('width'),steps:value('steps'),landing:value('landing')});
  let plan,index,anchor;
  function start(at){
    anchor=at;
    field('cancel').hidden=!at;
    field('point').textContent=at?'Mark top':'Mark bottom';
    message(at?'Bottom placed. Mark the top.':'Choose the bottom first.');
  }
  function save(items,label){
    try{
      place(playerClimbs(items));
      message(label+' Check it with Walk from here.');
    }catch(error){message(error.message);}
  }
  function reset(next,at){
    plan=next;index=at;start(null);
    const list=plan.climbs??[];
    field('leg').disabled=index===plan.stops.length-1;
    field('total').textContent=list.length?'· '+list.length:'';
    field('list').replaceChildren(...list.map((c,i)=>{
      const group=document.createElement('div'),title=document.createElement('strong');
      const id='Climb '+(i+1);
      group.className='gs-row gs-small';
      title.textContent=id+' · ↑ '+c.rise+' m · '+(c.steps?c.steps+' steps':'Slope');
      group.append(title);
      function button(text,fn){
        const b=document.createElement('button');
        b.type='button';b.textContent=text;b.setAttribute('aria-label',text+' · '+id);
        b.onclick=fn;group.append(b);
      }
      button('Read settings',()=>{
        for(const k of Object.keys(dimensions()))field(k).value=c[k];
        message(id+' loaded. Adjust the fields, then choose Update for this climb.');
        field('rise').focus();
      });
      button('Update',()=>save(list.map((a,j)=>i===j?{...a,...dimensions()}:a),id+' updated.'));
      button('Remove',()=>save(list.filter((_,j)=>j!==i),id+' removed.'));
      return group;
    }));
  }
  function add(a,b){
    const list=plan.climbs??[];
    const c={east:a.east,north:a.north,x:b.east,y:b.north,...dimensions()};
    save([...list,c],'Climb '+(list.length+1)+' added.');
  }
  function point({east,north}){
    if(!box.open)return false;
    if(![east,north].every(n=>Number.isFinite(n)&&Math.abs(n)<=500)){
      message('Keep both ends within 500 m east and north.');return true;
    }
    const p={east:+east.toFixed(3),north:+north.toFixed(3)};
    field('east').value=p.east;field('north').value=p.north;
    if(!anchor){start(p);redraw();}
    else add(anchor,p);
    return true;
  }
  field('leg').onclick=()=>add(plan.stops[index],plan.stops[index+1]);
  field('point').onclick=()=>point({east:value('east'),north:value('north')});
  field('cancel').onclick=()=>{start(null);redraw();};
  box.ontoggle=()=>{
    if(box.open)by('walls').open=false;
    if(!by('walls').open)help.textContent=box.open?'Drawing a climb · tap bottom, then top.':normal;
    start(null);redraw();
  };
  return {reset,point,anchor:()=>anchor};
}
