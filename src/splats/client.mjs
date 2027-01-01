import { filmControls } from '../film-print/controls.mjs';
import { listening } from './listen.mjs';
import { fps } from '../scout/plan.mjs';
import { aligned,defaults } from './align.mjs';
import { firstContact } from './foot.mjs';
import { wallSurvey } from './survey-client.mjs';
import {changing,insertLift,removeLift,levelOf,levelLabel,moveShaft} from './storeys.mjs';
import { walker,wallDrawing,climbDrawing } from './walk.mjs';
import { cameraPlan,firstWalk,preview,playerWalls } from './plan.mjs';
import { lighting,receive } from './radiance.mjs';
import { panorama } from './panorama.mjs';
import { viewer } from './renderer.mjs';
import { cameraComparison } from './camera-return.mjs';
import { mapView } from './map.mjs';

const root=document.querySelector('[data-splats]');
const by=k=>root.querySelector('[data-'+k+']');
const info=JSON.parse(root.dataset.info);
if(location.hash==='#scan-game'&&by('trail'))by('trail').open=true;
const {base,key,stamp,edit}=info;
const clock=n=>String(Math.floor(n/fps)).padStart(2,'0')+':'+String(n%fps).padStart(2,'0');
const whole=n=>new Intl.NumberFormat('en-US').format(n);
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
const round=n=>Math.round(n*10000)/10000;
const rotation=h=>((Math.round(h)%360)+360)%360;
const status=text=>{by('status').textContent=text;};

function work(file) {
  const {points,count,directional,degree}=file;
  const version=info.renderer===3&&!degree&&edit?2:info.renderer;
  let model=aligned(points,info.plan?.scale??defaults);
  let plan=cameraPlan(info.plan??firstWalk(model.size,key==='orrery'));
  let path=preview(plan),frame=info.frame,index=path.images[frame].leg;
  let start=null,request,undo=[],drag;
  let gpu,error,sound,walkerUI,compare;
  const lens=by('view'),range=by('frame'),map=mapView(by('map'));
  const fields=[...root.querySelectorAll('[data-key]')];
  const reopen=by('camera-reopen');
  const plate=by('save-backdrop');
  let refreshPlate=()=>{};
  const note=by('note'),permission=by('checked'),nativeFrame=by('blender-frame');
  const approve=note?.querySelector('[value=approve]'),hold=note?.querySelector('[value=hold]');
  const ready=()=>!!gpu&&!error;
  const scaleOf=(draft,k)=>Object.hasOwn(draft.scale,k)?draft.scale:
    Object.hasOwn(draft,k)?draft:draft.stops[index];
  function dropped(message){
    sound?.halt();
    error=message;
    walkerUI?.close();
    by('explore').disabled=true;
    status(message);
    by('mode').textContent='Map only';
    if(plate)by('stage-view').disabled=true;
    by('lite').disabled=by('play').disabled=true;
    if(approve)approve.disabled=true;
    if(request!==undefined)cancelAnimationFrame(request);
    start=null;
  }
  try{
    if(version===3&&!degree)throw new Error('The original color channels are unavailable. Reopen the saved capture.');
    gpu=viewer(lens,version);gpu.use(model.data,lighting(file,plan.scale));
  }
  catch(e){dropped(e.message);}
  lens.addEventListener('webglcontextlost',()=>dropped('The graphics context closed. Save your path and reopen it to check the picture.'));
  function transport(){
    refreshPlate();
    if(plate)by('stage-view').disabled=!ready()||start!==null||!!sound?.active();
    if(sound?.active()){
      by('play').textContent='Stop mix';
      by('mode').textContent='Sound check';
      return;
    }
    by('play').textContent=start!==null?'Pause':frame>0&&frame<path.images.length-1?'Resume':'Preview silent pass';
    if(ready())by('mode').textContent=start===null?'Silent · '+lens.width+' px':'Silent pass';
  }
  function pinNote(){
    if(!note||note.elements.note.value)return;
    note.elements.frame.value=frame;
    by('anchor').textContent='Note on frame '+frame;
  }
  function picture(f){
    frame=clamp(f,0,path.images.length-1);
    const pose=(compare?.before?compare.original:path).images[frame];
    compare?.frame(frame);
    if(reopen)reopen.search='?frame='+frame;
    if(ready()){
      try{gpu.draw(pose);}catch(e){dropped(e.message);}
    }
    showMap();
    by('time').textContent='Frame '+frame;
    if(plate)by('backdrop-at').textContent='frame '+frame;
    if(nativeFrame)nativeFrame.textContent='Studio frame '+frame+' → Blender frame '+(frame+1);
    by('clock').textContent=clock(frame)+' / '+clock(path.images.length);
    range.value=frame;
    pinNote();
    transport();
  }
  function pause(){
    sound?.halt();
    cancelAnimationFrame(request);
    start=null;transport();
  }
  function seek(f){
    pause();
    picture(f);
    if(ready())status('Paused on frame '+frame+'. '+(edit?'Choose a stop to change the path.':'Type a note to pin it here.'));
  }
  function run(t){
    if(start===null)return;
    const f=Math.floor((t-start)*fps/1000);
    if(f>=path.images.length-1){
      pause();picture(path.images.length-1);
      if(ready())status(edit?'Save a version to pin notes to its frames.':'Check for gaps, distracting edges and people before approving.');
      return;
    }
    if(f>=0&&f!==frame)picture(f);
    if(start!==null)request=requestAnimationFrame(run);
  }
  by('play').onclick=()=>{
    if(sound?.active()||start!==null){seek(frame);return;}
    if(frame===path.images.length-1)picture(0);
    start=performance.now()-frame*1000/fps;
    status('Watching at 24 fps. On a slower device, pause and scrub for precise frames.');
    transport();
    request=requestAnimationFrame(run);
  };
  by('back').onclick=()=>seek(0);
  range.oninput=()=>seek(range.valueAsNumber);
  by('lite').onclick=()=>{
    const draft=by('lite').getAttribute('aria-pressed')!=='true';
    by('lite').setAttribute('aria-pressed',String(draft));
    lens.width=draft?640:960;lens.height=draft?360:540;
    picture(frame);
    if(ready()&&start===null)status(draft?'Draft uses 640 × 360 for smoother playback.':'Inspect the same points at 960 × 540.');
  };
  function showMap(){
    if(compare?.before)map.show(compare.base,compare.original,index,frame);
    else map.show(plan,path,index,frame,walls?.anchor()??climbs?.anchor());
  }
  const walls=edit?wallDrawing({by,place:lines=>change({...plan,walls:playerWalls(lines)},index,true,frame),
    redraw:()=>{pause();showMap();}}):null;
  if(edit)wallSurvey({by,
    read(){pause();return {plan,model,path,index};},
    apply(source,lines){
      if(source!==plan||!lines.length)return;
      change({...plan,walls:playerWalls([...(plan.walls??[]),...lines])},index,true,frame);
      status('Added '+lines.length+' wall segments on this floor. Walk the route or undo.');
    }
  });
  const climbs=edit?climbDrawing({by,place:items=>change({...plan,climbs:items},index,true,frame),
    redraw:()=>{pause();showMap();}}):null;
  walkerUI=walker({by,edit,lens,draw:pose=>gpu.draw(pose),failed:dropped,
    finish:(replacement,heldFrame)=>{
      if(!ready())return;
      if(!replacement){seek(heldFrame);return;}
      change(replacement.next,0);
      const hit=replacement.hit;
      status(hit?'The new path touches wall '+hit.id+' at frame '+hit.frame+'. Move a stop or undo.':
        'Views placed. Preview the timing, adjust stops or undo. Save when you’re ready.');
    }
  });
  by('explore').onclick=()=>{
    pause();
    if(!ready()||compare?.before)return;
    try{walkerUI.open({plan,path,frame});}
    catch(error){status(error.message);}
  };
  by('wall-hit').onclick=()=>seek(Number(by('wall-hit').value));
  function metrics(){
    const {size}=model;
    by('metrics').textContent=`${path.images.length/fps} seconds · ${path.distance.toFixed(1)} m · ${path.contacts.length} foot cues`;
    by('size').textContent=`Approx. ${size[0].toFixed(2)} m wide × ${size[2].toFixed(2)} m deep × ${size[1].toFixed(2)} m high.`;
    const subset=points.length/14;
    const color=degree?' · View-dependent color · degree '+degree:
      directional?' · Constant color only. View-dependent lighting is omitted.':'';
    by('count').textContent=`${whole(model.data.length/16)} of ${whole(count)} points · ${subset<count?'Fixed sample of '+whole(subset):'All points loaded'}${color}`;
    const fast=path.rapid||path.contacts.length&&path.peak/plan.stride>3.5;
    by('caution').textContent=fast?'Fast for walking. Lengthen the shot or choose No footsteps for a moving camera.':'';
  }
  function set(indexOfStop,at){
    pause();
    index=indexOfStop;
    map.use(model,plan.stops);
    const stop=plan.stops[index],level=levelOf(stop);
    const floors=new Set(plan.stops.map(levelOf));
    const exit=plan.stops[index+1],departure=changing(stop,exit);
    by('mark').textContent='Stop '+(index+1)+(level||floors.size>1?' · '+levelLabel(level):'');
    by('step').textContent='Frame '+path.stops[index];
    by('stops').replaceChildren(...plan.stops.map((point,i)=>{
      const b=document.createElement('button');
      b.type='button';b.textContent=i+1;
      const floor=levelLabel(levelOf(point));
      b.setAttribute('aria-label','Stop '+(i+1)+(floors.size>1?' · '+floor:''));
      if(floors.size>1)b.title=floor;
      b.setAttribute('aria-pressed',String(i===index));
      b.onclick=()=>{set(i);by('stops').children[i].focus({preventScroll:true});};
      return b;
    }));
    const keyed=!!plan.track;
    for(const field of fields){
      const k=field.dataset.key;
      field.value=scaleOf(plan,k)[k];
      if(edit)field.disabled=keyed&&!['exposure','stride','surface'].includes(k);
      if(['seconds','surface'].includes(k)&&(!edit||index===plan.stops.length-1))field.disabled=true;
    }
    if(edit){
      by('undo').disabled=!undo.length;
      by('trace').disabled=!!compare?.before;
      by('fit').disabled=keyed;
      by('storeys').hidden=keyed;
      by('climbs').hidden=keyed||!!level;
      if(keyed||level)by('climbs').open=false;
      by('floor-count').textContent=floors.size>1?' · '+floors.size:'';
      const full=plan.stops.length===8||path.images.length>fps*18;
      by('add-lift').disabled=keyed||departure||full;
      by('remove-lift').hidden=!departure;
      by('remove-lift').disabled=plan.stops.length<=2;
      by('destination').value=level?'0':'3';
      by('lift-note').textContent=departure?'Lift to '+levelLabel(levelOf(exit))+' · Move either landing to shift both.':
        full?'A new ride needs an empty stop and two seconds. Shorten the route to make room.':
        'Depart from stop '+(index+1)+' · '+levelLabel(level)+'.';
      by('remove').disabled=keyed||plan.stops.length<=2||departure||changing(plan.stops[index-1],stop);
      by('add').disabled=keyed||plan.stops.length>=8||path.images.length>=fps*20;
      by('submit').disabled=false;
    }
    range.max=path.images.length-1;range.disabled=false;
    by('back').disabled=false;
    by('lite').disabled=by('play').disabled=by('explore').disabled=!ready();
    walls?.reset(plan,index);climbs?.reset(plan,index);
    compare?.update(plan,path,!!undo.length);
    const hit=firstContact(plan,path);
    by('wall-hit').hidden=!hit;
    if(hit){
      by('wall-hit').textContent='Player meets wall '+hit.id+' · frame '+hit.frame;
      by('wall-hit').value=hit.frame;
    }
    metrics();
    picture(at??path.stops[index]);
    if(ready())status(edit?(keyed?'Blender move. Use stops only to reshape the path here.':'Move a stop on the map or drag this view to aim.'):'Scrub to a frame, then write a note to hold or approve this version.');
  }
  function change(draft,to=index,remember=true,at) {
    try{
      const next=cameraPlan(draft);
      if(JSON.stringify(next.scale)!==JSON.stringify(plan.scale)){
        const scene=aligned(points,next.scale);
        if(ready())gpu.use(scene.data,lighting(file,next.scale));
        model=scene;
      }
      if(remember){
        undo.push({plan,index,frame});
        if(undo.length>40)undo.shift();
      }
      plan=next;path=preview(plan);set(to,at);
    }catch(e){set(index);status(e.message);}
  }
  function adjust(values){
    const draft=structuredClone(plan);
    for(const [k,v] of Object.entries(values))scaleOf(draft,k)[k]=v;
    if('east' in values||'north' in values)moveShaft(draft.stops,index);
    const levels=draft.stops.some(p=>p.level);
    const realign=(draft.walls?.length||draft.climbs?.length||levels)&&(draft.scale.unit!==plan.scale.unit||draft.scale.axis!==plan.scale.axis);
    if(realign){
      delete draft.walls;delete draft.climbs;
      for(const stop of draft.stops)delete stop.level;
    }
    change(draft);
    if(realign&&!plan.walls&&!plan.climbs)status(levels?'The new alignment cleared floor connections, walls and climbs. Undo to restore.':'Player walls and climbs cleared for the new alignment. Undo to restore both.');
  }
  by('map').onclick=event=>{
    const {near,east,north}=map.point(event,plan.stops,index);
    if(walls?.point({east,north})||climbs?.point({east,north}))return;
    if(near>=0)set(near);
    else if(edit&&!plan.track)adjust({east:round(east),north:round(north)});
  };
  if(edit){
    if(by('return-camera'))compare=cameraComparison({by,base:info.plan,match:info.match,read:()=>plan,
      replace:next=>change(next,index,true,frame),seek,
      switchView:()=>{
        pause();
        map.use(model,(compare.before?compare.base:plan).stops);
        by('explore').disabled=!ready()||compare.before;
        by('trace').disabled=compare.before;
        picture(frame);
        status(compare.before?'Original framing. Switch to Blender to walk or save.':'Blender framing. Check the whole move before saving.');
      }});
    by('title').value=plan.name;
    by('title').disabled=false;
    for(const field of fields)field.onchange=()=>{
      if(!field.checkValidity()){set(index);status('Use a value within the indicated range.');return;}
      adjust({[field.dataset.key]:field.type==='number'?field.valueAsNumber:field.value});
    };
    by('undo').onclick=()=>{
      const before=undo.pop();
      if(before)change(before.plan,before.index,false,before.frame);
    };
    by('fit').onclick=()=>{
      const next=firstWalk(model.size,false,plan.scale);
      change({...plan,stops:next.stops},0);
    };
    const lift=remove=>{
      try{
        const result=remove?removeLift(plan,index):insertLift(plan,index,by('destination').valueAsNumber);
        cameraPlan(result);
        change(result,remove?index:index+1);
        by('lift-note').textContent=remove?'Removed the ride. Undo restores it.':
          'Arrived at stop '+(index+1)+' · '+levelLabel(levelOf(plan.stops[index]))+'. Draw walls here or walk from either landing.';
      }catch(error){by('lift-note').textContent=error.message;}
    };
    by('add-lift').onclick=()=>lift(false);
    by('remove-lift').onclick=()=>lift(true);
    by('add').onclick=()=>{
      const draft=structuredClone(plan);
      const i=Math.min(index,draft.stops.length-2);
      const a=draft.stops[i],b=draft.stops[i+1];
      if(changing(a,b)){
        // Extend an arrival instead of splitting a vertical leg.
        const after=index===i+1;
        draft.stops.splice(index+(after?1:0),0,{...draft.stops[index],seconds:1});
        change(draft,after?index+1:index);
        return;
      }
      const point=path.images[Math.round((path.stops[i]+path.stops[i+1])/2)];
      const split=Math.max(1,Math.floor(a.seconds/2));
      const seconds=Math.max(1,a.seconds-split);
      a.seconds=split;
      draft.stops.splice(i+1,0,{...a,east:round(point.east),north:round(point.north),height:(a.height+b.height)/2,
        heading:rotation(point.heading),pitch:clamp(Math.round(point.pitch),-85,85),fov:Math.round(point.fov),seconds});
      change(draft,i+1);
    };
    by('remove').onclick=()=>{
      const draft=structuredClone(plan);
      draft.stops.splice(index,1);
      change(draft,Math.min(index,draft.stops.length-1));
    };
    lens.onkeydown=e=>{
      if(lens.inert||plan.track)return;
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();
      const m=plan.stops[index];
      adjust({heading:rotation(m.heading+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)),
        pitch:clamp(m.pitch+(e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0),-85,85)});
    };
    lens.onpointerdown=e=>{
      if(lens.inert||plan.track||!e.isPrimary||e.button!==0)return;
      set(index);
      lens.setPointerCapture(e.pointerId);
      drag={x:e.clientX,y:e.clientY,stop:plan.stops[index],id:e.pointerId};
    };
    lens.onpointermove=e=>{
      if(lens.inert||drag?.id!==e.pointerId)return;
      const {stop,x,y}=drag,ratio=stop.fov/lens.clientWidth;
      const draft=structuredClone(plan);
      Object.assign(draft.stops[index],{heading:rotation(stop.heading+(x-e.clientX)*ratio),
        pitch:clamp(Math.round(stop.pitch+(e.clientY-y)*ratio),-85,85)});
      change(draft,index,!drag.moved);
      drag.moved=true;
    };
    lens.onlostpointercapture=()=>{drag=null;};
    by('save').onsubmit=e=>{
      if(compare?.before){e.preventDefault();status('Switch to Blender before saving.');return;}
      pause();
      try{
        const clean=cameraPlan({...plan,name:by('title').value});
        by('save').elements.plan.value=JSON.stringify(clean);
      }catch(error){e.preventDefault();status(error.message);}
    };
  }else{
    hold.disabled=false;
    permission.onchange=()=>{approve.disabled=!permission.checked||!ready();};
    note.elements.note.onfocus=()=>{pause();pinNote();};
    note.elements.note.oninput=()=>{pause();pinNote();};
    for(const seekButton of root.querySelectorAll('[data-seek]'))seekButton.onclick=()=>{
      seek(+seekButton.dataset.seek);
      lens.scrollIntoView({block:'center'});lens.focus({preventScroll:true});
    };
  }
  if(plate){
    const projection=plate.elements.projection;
    const send=by('stage-view'),message=by('backdrop-status'),tip=message.textContent;
    const draft=by('view-draft');
    let timer,shown;
    refreshPlate=()=>{
      clearTimeout(timer);
      if(!by('backdrop').open||!ready()||start!==null||sound?.active()){draft.hidden=true;return;}
      const key=frame+'.'+projection.value+'.'+lens.width;
      if(shown===key){draft.hidden=false;return;}
      draft.hidden=true;
      timer=setTimeout(()=>{
        if(!ready()||start!==null||sound?.active()||walkerUI?.active())return;
        const pose=path.images[frame],w=lens.width,h=lens.height;
        try{
          draft.width=640;
          if(projection.value==='sphere'){
            draft.height=320;
            try{
              lens.width=lens.height=256;
              panorama(gpu,lens,pose,draft);
            }finally{lens.width=w;lens.height=h;gpu.draw(pose);}
          }else{
            draft.height=360;
            draft.getContext('2d').drawImage(lens,0,0,640,360);
          }
          draft.hidden=false;shown=key;
        }catch{draft.hidden=true;}
      },125);
    };
    const before=()=>{
      by('backdrop-help').textContent=projection.value==='sphere'?
        'Look around from this point. Gaps in the scan will show. The view can turn but cannot move closer to objects.':
        'The picture stays fixed as the camera moves. Good for a locked shot.';
      plate.elements.confirm.checked=false;
      refreshPlate();
    };
    by('backdrop').ontoggle=()=>{if(by('backdrop').open)pause();};
    projection.onchange=before;
    before();
    plate.onsubmit=e=>{
      if(!ready()||start!==null||sound?.active()){e.preventDefault();return;}
      plate.elements.frame.value=frame;
      send.disabled=true;
      message.textContent='Drawing a private background on the Studio host…';
    };
    window.addEventListener('pageshow',e=>{
      if(e.persisted){before();message.textContent=tip;transport();}
    });
  }
  if(by('mix'))sound=listening({box:by('mix'),path:location.pathname,show:picture,stop:pause,
    end:path.images.length-1,ready,lens,status,refresh:transport});
  lens.width=640;lens.height=360;
  set(path.stops.includes(frame)?path.stops.indexOf(frame):index,frame);
}

async function start(){
  const query=new URLSearchParams({source:key,stamp});
  if(info.renderer===3)query.set('color','sh');
  const r=await fetch(base+'/points?'+query,{cache:'no-store',redirect:'error'});
  if(!r.ok)throw new Error('Cannot read the capture. Check its Library pin, size and Gaussian export format, then reload.');
  work(await receive(r));
}
filmControls(root,'Check the camera pass, current review, source file, WebGL and local render tools. Reopen this version to look for the movie.');
start().catch(e=>{by('mode').textContent='Unavailable';status(e.message);});

const game=by('trail')?.querySelector('form');
const consent=game?.elements.permission;
if(consent){
  const download=game.querySelector('button[value=download]');
  const update=()=>{download.disabled=!consent.checked;};
  consent.addEventListener('change',update);
  window.addEventListener('pageshow',update);
  update();
}

const photoForm=by('photo-form');
if(photoForm){
  const {photo,pin}=photoForm.elements;
  photo.addEventListener('change',()=>{if(photo.files.length)pin.value='';});
  pin.addEventListener('change',()=>{if(pin.value)photo.value='';});
  photoForm.addEventListener('submit',event=>{
    if(!photo.files.length&&!pin.value){
      event.preventDefault();
      photo.focus();
      by('photo-progress').textContent='Choose a photograph or pick a pinned image.';
      return;
    }
    if(photoForm.getAttribute('aria-busy')==='true'){event.preventDefault();return;}
    photoForm.setAttribute('aria-busy','true');
    by('photo-progress').textContent='Checking the photograph and building depth on the Studio host…';
  });
  window.addEventListener('pageshow',()=>{
    photoForm.removeAttribute('aria-busy');
    by('photo-progress').textContent='Runs on this Studio host. Keep the page open for up to a minute.';
  });
}
