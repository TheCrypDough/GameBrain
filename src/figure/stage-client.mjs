import {attention,focusWindow,focusMode,directFocus,needsPair,rack,focusReadout} from './stage-focus.mjs';
import {stageAdvice} from './canvas-direction-client.mjs';
import {trialRoom} from './stage-choice.mjs';
import {foregroundNote} from './stage-roll.mjs';
import {pinPicture,freezeFrame} from '../floor/capture-client.mjs';
import {checkCut} from './stage-cut-check.mjs';
import {finishDesk} from './stage-finish-client.mjs';
import {rehearseLine} from './stage-rehearsal-client.mjs';
import {lookWall} from './stage-look-wall.mjs';
import {cameraDesk} from './camera-return.mjs';
import {soundDesk} from './stage-cue-client.mjs';
import {tableDesk} from './stage-reading-client.mjs';
import {voiceDesk} from './stage-voice-client.mjs';
import {opticsDesk} from './stage-optics-client.mjs';
import {opticsAt} from './stage-optics.mjs';
import {divideShot} from './stage-insert.mjs';
import {cutawayDesk} from './stage-insert-client.mjs';
import {detach} from './stage-voice.mjs';
import {foregroundDesk} from './stage-foreground-client.mjs';
import {stageModels} from './stage-model-client.mjs';
import {stageProfile,exposure,finishOnly,finishName,shotStyle,colorScope} from './stage-style.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';
import {dressingDesk,glanceDesk} from './stage-props-client.mjs';
import {plateFor,wideRehearsal,stageTime,timeShot,frameAt,poseFrame,readStage,shotList,shot,views,sizes,maxShots,maxDuration,
  moves as cameraMoves,heights,focusModes,sets,lights as stageLights} from './stage.mjs';
import {moves as motions,timing} from './recipe.mjs';

const root=document.querySelector('[data-film-stage]');
const setup=JSON.parse(root.dataset.filmStage);
const {id,base,url,printing}=setup;
let lead=setup.lead;
const el=k=>root.querySelector('[data-fs-'+k+']');
const all=k=>root.querySelectorAll('[data-fs-'+k+']');
const canvas=el('view'),time=el('time'),play=el('play'),error=el('error'),video=el('video');
const undo=[],redo=[];
const recast=root.querySelector('[data-recast]');
let lastCasting;
let plan=structuredClone(setup.plan),partner=setup.partner,clock=stageTime(plan),film=setup.film;
const {comparison}=setup;
const castView=el('cast-view');
let monitor=setup.rehearsal?'stage':'cut';
function rehearsalView(){
  const draft=cameras.display();
  const mode=castView.hidden||draft?'cut':monitor;
  const faces=mode==='faces';
  const view=mode==='stage'?wideRehearsal(plan):draft??plan;
  return {mode,faces,view};
}
function boothFrame(n,mouths){
  const {view,faces}=rehearsalView();
  return draw(n,view,.5,false,mouths,undefined,faces);
}
function drawMonitor(){
  const {mode,faces,view}=rehearsalView();
  if(!castView.hidden){
    for(const b of all('monitor-mode'))b.setAttribute('aria-pressed',String(b.dataset.fsMonitorMode===mode));
    el('monitor-frame').textContent='f '+(frame+1);
    button('monitor-back',frame===0);
    button('monitor-next',frame===clock.frames-1);
    el('monitor-labels').hidden=!faces||!partner;
    el('monitor-mode="faces"').textContent=partner?'Faces':'Face';
  }
  canvas.setAttribute('aria-label',faces?(partner?'Actor A on the left and actor B on the right, rehearsal close-ups':'Actor A, rehearsal close-up'):
    mode==='stage'?'Rehearsal on the full stage':'Stage preview');
  covered=[];
  const inspect=mode==='cut'&&view.plate?.front&&view.plate.mode==='flat'?points=>{covered=points;}:undefined;
  draw(frame,view,undefined,compare,lines.mix()?.mouths,undefined,faces,inspect);
}
for(const b of all('monitor-mode'))b.onclick=()=>{
  monitor=b.dataset.fsMonitorMode;
  paint();
};
el('monitor-back').onclick=()=>seek(frame-1);
el('monitor-next').onclick=()=>seek(frame+1);
let refreshFinish,frame=comparison?.frame??setup.rehearsal?.frame??setup.startingFrame??0,selected=-1,draw,playing=false,raf,dirty=false,busy='',leaving=false,pending;
const selectedShot=()=>plan.shots[selected];
const game=el('game');
const handoff=el('pass'),takeMenu=el('pass-take');
function offerPlay(){
  if(!takeMenu)return;
  const option=takeMenu.selectedOptions[0],link=el('pass-link');
  const path=base+'/story-lab/'+option.value;
  el('pass-source').href=path;
  link.removeAttribute('href');
  link.hidden=true;
  el('pass-note').textContent=dirty?'Save the new camera edit before choosing a handoff.':
    busy||playing?'Pause on the last picture before the choice.':
    !film?'Render this stage scene to connect the choices.':
    !film.pinned?'Pin this movie to the project again.':'Keep frames 0–'+frame+' · '+((frame+1)/24).toFixed(2)+' seconds. Review both paths before saving.';
  if(dirty||busy||playing||!film?.pinned)return;
  link.href=path+'/cut?'+new URLSearchParams({board:setup.reference.board,version:film.id,review:option.dataset.review,frame});
  link.textContent='Review cut at F'+frame+' ↗';
  link.hidden=false;
}
if(handoff){
  handoff.ontoggle=()=>{
    if(handoff.open){stop();video.pause();availability();}
  };
  if(takeMenu)takeMenu.onchange=offerPlay;
}
const button=(name,flag)=>{el(name).disabled=!!busy||flag;};
const current=()=>({plan,lead,partner,frame});
offerSettings(root,()=>{
  const cue=clock.shots.find(row=>row.end>frame)??clock.shots.at(-1);
  const shot=(cameras.display()??plan).shots[cue.index];
  return [
    ['Film',clock.width+' × '+clock.height+', '+plan.shots.length+(plan.shots.length===1?' shot, ':' shots, ')+clock.frames+' frames at '+clock.fps+' fps'],
    ['Playhead','Frame '+(frame+1)+', shot '+(cue.index+1)+', '+(frame-cue.start+1)+' of '+shot.frames],
    ['Framing',shot.track?'Blender · '+shot.track[frame-cue.start][7].toFixed(1)+'° vertical':[views[shot.view],sizes[shot.size],heights[shot.height],+opticsAt(shot,frame-cue.start).mm.toFixed(1)+' mm'].join(', ')],
    ['Camera',shot.pull?(attention[focusMode(shot)]??'Part of a focus move')+' · '+focusReadout(draw?.focus,focusMode(shot)):shot.track?'Returned camera · '+shot.track[frame-cue.start][8].toFixed(2)+' m focus':[cameraMoves[shot.move],focusModes[shot.focus],'yaw '+shot.yaw+'°'].join(', ')],
    ['Stage',[sets[plan.set],stageLights[plan.light],partner?'Two actors':'Solo'].join(', ')],
    ['Cut lengths',plan.shots.map(row=>row.frames).join(' / ')+' frames']
  ];
});
function settings({plan,lead,partner}=current()){
  const preview={};
  for(const [slot,who] of [['a',lead],['b',partner]]){
    if(!who||who.version)continue;
    const {motion,body,face,suit}=who.data;
    preview[slot]={motion,body,face,suit};
  }
  return {plan,partner:partner?.id??null,...(Object.keys(preview).length?{preview}:{})};
}
// A saved scene belongs to its lead. Include that key in draft and
// retry comparisons without changing the editor's wire format.
const signature=(state=current())=>JSON.stringify([state.lead.id,settings(state)]);
const original=signature();
const cameras=cameraDesk({
  root,el,all,source:setup.cameraSource,paint,change,fail,
  stop:()=>{stop();video.pause();},focus:()=>{strip();paint(true);},
  read:()=>({plan,index:selected,ready:draw&&!dirty&&!busy&&!incomplete()&&!cameras.display()})
});

async function readingRequest(run){
  const focus=document.activeElement;
  stop();video.pause();
  busy='Checking readings…';root.inert=true;
  try{return await run();}
  finally{
    root.inert=false;busy='';availability();
    if(focus?.isConnected)focus.focus({preventScroll:true});
  }
}
const lines=voiceDesk({url,base,request,loading:readingRequest,el,all,state:()=>({plan,lead,partner,clock,frame,busy,draw,boothFrame}),seek,tab,change,
  pause:()=>{stop();video.pause();availability();},
  refresh:()=>paint(true),hear,release:()=>{drag=null;}});
const rehearsal=rehearseLine({el,all,setup,state:()=>({plan,lead,partner,clock,frame}),lines,change,tab,hear,
  ready:()=>({busy:busy||!!cameras.display(),changed:dirty,canUndo:!!undo.length})});
const reading=tableDesk({base,path:url+'/'+id,setup,el,state:()=>({plan,lead,partner,frame,clock,busy}),
  change,pause:()=>{stop();video.pause();availability();},request,tab});
const sound=soundDesk({el,all,state:()=>({plan,clock,frame,busy}),change,lines,seek,hear,tab});
const incomplete=()=>!!lines.message()||waitingForImage();
let loaded=null,loading=null,broken=null,imageRequest=0;
const model=stageModels({el,all,url,change,state:()=>({plan,draw}),refresh:()=>paint(true),release:()=>{drag=null;}});
const waitingForImage=()=>!!model.message()||!!plan.plate&&(draw?plan.plate.version!==loaded:
  ![...el('image').options].some(o=>o.value===plan.plate.version&&!o.disabled));
function needImage(){
  const version=plan.plate?.version??null;
  if(!draw)return;
  if(version&&(loading===version||broken===version))return;
  if(version===loaded&&!loading&&!broken)return;
  const generation=++imageRequest;
  loading=version;loaded=broken=null;
  const path=version?base+'/content/launch-clips/images/'+version:null;
  draw.loadImage(path).then(()=>{
    if(generation!==imageRequest)return;
    loading=null;loaded=version;
    paint(true);
  }).catch(()=>{
    if(generation!==imageRequest)return;
    loading=null;broken=version;
    paint(true);
  });
}
function showImageState(){
  needImage();model.load();
  const wait=waitingForImage();
  const text=el('missing');
  text.hidden=!wait;
  text.textContent=model.message()||(!wait?'':loading?'Opening the background…':
    'Background unavailable. Pin the original image and reopen, or choose a different set.');
  canvas.hidden=wait||!draw;
  el('foreground').disabled=canvas.hidden||!!busy||!!cameras.display();
  if(canvas.hidden)el('monitor-labels').hidden=true;
  el('off').hidden=wait||!!draw;
  if(wait)stop();
  return !wait;
}
const showOutline=foregroundDesk({
  el,
  open(){
    const image=draw?.artwork();
    if(!image||plan.plate?.mode!=='flat'||waitingForImage()||cameras.display()||busy)return;
    stop();availability();
    return {image,front:plan.plate.front};
  },
  preview(front,board){
    try{
      draw(frame,{...plan,plate:{...plan.plate,front}},undefined,false,lines.mix()?.mouths);
      board.width=canvas.width;board.height=canvas.height;
      board.getContext('2d').drawImage(canvas,0,0);
    }finally{drawMonitor();}
  },
  save(front){
    change(({plan})=>{
      if(front.length)plan.plate.front=front;
      else delete plan.plate.front;
    });
  }
});
function imageControls(){
  const info=plan.plate;
  el('plan="set"').querySelector('[value="photo"]').disabled=!info;
  el('image').value=info?.version??'';
  el('art').hidden=!info;
  el('setup').hidden=!!info;
  if(!info)return;
  const sphere=info.mode==='sphere';
  el('projection').value=info.mode;
  el('flat').hidden=sphere;
  el('foreground').textContent=info.front?'Edit foreground · '+info.front.length:'Trace foreground';
  el('sphere').hidden=!sphere;
  el('notes').textContent=sphere?'Use a 2:1 equirectangular image. The view turns with the camera. Walking forward will not reveal new geometry.':
    'This image stays framed behind the cast. Zoom in to leave room for cropping. Try deep focus to keep details sharp.';
  if(sphere&&info.front)el('notes').textContent+=' Your foreground shapes return in Framed still.';
  for(const node of all('adjust')){
    const key=node.dataset.fsAdjust;
    node.value=info[key];
    el('read="'+key+'"').textContent=info[key]+(['tilt','heading'].includes(key)?'°':'%');
  }
}
const settingsFor=id=>setup.sites?.find(item=>item.id===id);
function siteControls(){
  const input=el('location');
  el('plan="set"').querySelector('[value="location"]').disabled=!input;
  if(!input)return;
  const site=plan.site;
  input.value=site?.id??'';
  el('outdoor').hidden=!site;
  if(!site)return;
  el('visit').href=base+'/landscape/'+site.id;
  el('point').value=site.point;
  el('bearing').value=site.bearing;
  const direction=['N','NE','E','SE','S','SW','W','NW'][Math.round(site.bearing/45)%8];
  const label=site.bearing+'° '+direction;
  el('bearing-label').textContent=label;
  el('bearing').setAttribute('aria-valuetext',label);
}
if(el('location')){
  el('location').onchange=()=>change(n=>{
    const choice=settingsFor(el('location').value);
    if(choice){
      delete n.plan.plate;
      n.plan.set='location';
      n.plan.site={...choice};
    }else if(n.plan.site){
      delete n.plan.site;n.plan.set='studio';
    }
  });
  el('point').onchange=()=>change(n=>{n.plan.site.point=el('point').value;});
  el('open-view').onclick=()=>change(n=>{n.plan.site.bearing=draw.opening;});
  const turn=el('bearing');
  turn.oninput=()=>change(n=>{n.plan.site.bearing=turn.valueAsNumber;},turn);
  turn.onchange=turn.onblur=()=>{drag=null;};
}

el('image').onchange=()=>change(n=>{
  const version=el('image').value;
  if(version){
    delete n.plan.site;n.plan.plate=plateFor(version);n.plan.set='photo';
  }else if(n.plan.plate){
    delete n.plan.plate;n.plan.set='studio';
  }
});
el('projection').onchange=()=>change(n=>{n.plan.plate.mode=el('projection').value;});
for(const node of all('adjust')){
  node.oninput=()=>change(n=>{n.plan.plate[node.dataset.fsAdjust]=node.valueAsNumber;},node);
  node.onchange=node.onblur=()=>{drag=null;};
}

const shotOffset=()=>frame-clock.shots[selected].start;
const optics=opticsDesk(el,change,shotOffset);
const gaze=glanceDesk(el('dressing'),{change,seek,
  place(index,span){
    if(!draw||busy||!plan.dressing?.[index]||incomplete()||cameras.display())return;
    stop();video.pause();availability();
    try{return {point:draw.objectMark(index).slice(0,3),at:frame,span};}
    catch{fail('Select a stage object after the monitor is ready.');}
  }});
const timeline={
  frame:()=>frame,
  play:(start,end)=>{if(draw&&!cameras.display())hear(start,Math.min(end,clock.frames));}
};
const dress=dressingDesk(el('dressing'),change,()=>{drag=null;},timeline);
el('frame-object').onclick=()=>frameObject(el('dressing').querySelector('[data-dress-choice]').selectedIndex);
function frameObject(select){
  if(busy||!draw||!plan.dressing?.length||incomplete()||cameras.display())return;
  stop();video.pause();availability();
  const mouths=lines.mix()?.mouths;
  canvas.style.visibility='hidden';
  cutawayDesk(el('insert'),{plan,frame,index:selected,start:clock.shots[selected].start,select,
    measure:i=>draw.objectMark(i),
    angles:(i,fn)=>draw.angles(i,fn),
    pose:(trial,n)=>draw.poseForSightline(trial,n,mouths),
    render:(trial,n)=>draw(n,trial,.7,false,mouths),
    restore(){canvas.style.visibility='';paint(true);},
    apply(shots){
      monitor='cut';compare=false;
      change(n=>{n.plan.shots=shots;});
      tab('camera');
      el('shot="size"').focus({preventScroll:true});
      el('view').scrollIntoView({block:'nearest'});
    }
  });
}
const reviewDirection=stageAdvice({el,all,change,shotOffset,frameObject,timeline,refresh:availability,pause:()=>{stop();video.pause();availability();}});

const warning=el('cover');
let covered=[];
function coverageCheck(){
  const note=foregroundNote(covered);
  warning.hidden=!note||playing||busy||canvas.hidden||!!cameras.display();
  if(warning.hidden)return;
  const at='Frame '+(frame+1)+' · '+note;
  const message=el('covered');
  if(message.textContent===at)return;
  message.textContent=at;
  warning.querySelector('details').open=false;
  const cue='How would you check the foreground edge and keep the action readable without changing the timing? No picture attached.';
  el('frame-note').textContent=cue;
  warning.querySelector('[name=question]').value=at+' '+cue;
}
el('adjust-cover').onclick=()=>showOutline(covered.find(p=>p.coveredBy)?.coveredBy);
function availability(){
  coverageCheck();
  // A fragment can open the crew details while the 3D module is loading.
  // The first paint selects the shot and refreshes the controls.
  if(selected<0)return;
  const s=selectedShot(),local=frame-clock.shots[selected].start;
  const full=plan.shots.length>=maxShots,remaining=maxDuration-clock.frames;
  dirty=signature()!==original;
  castStatus();
  if(el('lead'))el('lead').disabled=!!busy;
  if(el('inside'))el('inside').textContent=dirty?'Play saved scene →':'Make it playable →';
  refreshFinish?.();
  rehearsal();
  offerPlay();
  el('status').textContent=busy||`${dirty?'Unsaved · ':''}${clock.width} × ${clock.height} · 24 fps · ${(clock.frames/24).toFixed(2)} s · ${partner?'Two performances':'Solo'}`;
  for(const node of all('performer'))node.disabled=!!busy;
  for(const node of all('jump'))node.disabled=!!busy;
  const split=full||local<3||s.frames-local<3;
  el('cut-check').hidden=plan.shots.length<2;
  button('cut-check',!draw||incomplete()||!!cameras.display());
  button('choice',!draw||incomplete()||!!cameras.display());
  button('play-floor',el('choice').disabled);
  if(el('capture')){
    const shown=rehearsalView().mode==='cut'&&!cameras.display()&&!compare;
    el('capture').hidden=!shown;
    button('capture',!shown||!draw||incomplete());
  }
  button('split',split);button('reverse',!partner||split);
  button('add',full||remaining<3);button('copy',full||remaining<s.frames);
  button('remove',plan.shots.length===1);
  button('left',!selected);button('right',selected===plan.shots.length-1);
  button('less',s.frames===3);button('plus',s.frames===240||!remaining);
  for(const node of all('span'))node.disabled=!!busy||+node.dataset.fsSpan>s.frames+remaining;
  button('save',incomplete()||!!setup.guest&&!partner||!!id&&!dirty||setup.voiceCrew&&!plan.sound||setup.scouting&&!plan.site);button('reset',!dirty);button('undo',!undo.length);button('redo',!redo.length);
  button('frame-object',!draw||incomplete()||!plan.dressing?.length||!!cameras.display());
  gaze(plan,!!partner,!el('frame-object').disabled,clock.frames);
  reviewDirection?.(plan,selected,!!busy||!!cameras.display(),el('frame-object').disabled);
  el('dressing').inert=!!busy||!!cameras.display();
  castView.inert=!!busy||!!cameras.display()||canvas.hidden;
  button('play',!draw||incomplete());button('still',!draw||incomplete());button('back',!frame);button('next',frame===clock.frames-1);
  button('browse',!draw||incomplete()||!!cameras.display()||plan.set==='key');
  button('list',false);button('earlier',false);button('older',false);
  time.disabled=el('input').disabled=el('name').disabled=!!busy;
  if(id){
    el('team').hidden=dirty;
    el('focus-team').hidden=dirty||!s.pull||plan.set==='key'||!draw?.focus?.a;
    el('focus-attachment').hidden=dirty||focusCue?.index!==selected||el('department').value!=='coverage';
    if(el('ask-site'))el('ask-site').hidden=dirty;
    if(el('ask-sound'))el('ask-sound').hidden=dirty;
    if(el('ask-cue'))el('ask-cue').hidden=dirty;
    if(el('credits'))el('credits').hidden=dirty;
    button('prepare',incomplete());el('note').disabled=el('department').disabled=!!busy;
    const design=el('department').value==='staging';
    const voices=el('department').value==='dubbing';
    const effects=el('department').value==='soundscape';
    const scouting=el('department').value==='scouting';
    el('ask').textContent=scouting?'Scout the location for shot '+(selected+1):effects?'Place sound on shot '+(selected+1):voices?'Direct the voices with the crew':design?'Design the whole scene':'Direct shot '+(selected+1)+' with the crew';
    el('description').textContent=scouting?
      'A cinematics lead and six specialists receive heights, open views, weather, shot settings and your note. Try the set across the scene and the camera on this shot.':effects?
      'An audio lead and five specialists propose one new cue, timing, fades and levels. They see frame counts, cue starts and your note. Listen before saving a new scene.':voices?
      'An audio lead and five specialists direct the focus line for each performer. They receive timing and peak measurements. The balance setting covers all lines. Your audio stays private.':
      design?
      'An art lead and six specialists direct staging, lighting and timing across the scene. '+colorScope(plan,selected):
      s.track?'Compare face focus, timing and light while keeping your Blender camera. A timing change retimes its motion.':
      'A cinematics lead and five specialists propose framing, camera motion, focus and cut timing. Light affects the whole scene.';
  }
  el('export').hidden=!id||dirty||!!cameras.display();
  if(el('load-cameras')){
    const why=!draw?'Enable WebGL 2 to compare cameras.':busy||incomplete()?'Wait for the preview to finish loading.':'';
    el('load-cameras').disabled=!!why;
    el('camera-status').textContent=why;
  }
  cameras.refresh(selected);
  const show=!!film?.pinned&&!!id&&!dirty&&!cameras.display();
  for(const k of ['render','cut','pin'])button(k,false);
  button('render',incomplete());
  el('render').hidden=!!film||!printing;
  el('pin').hidden=!film||show;
  if(game){
    game.hidden=!show;
    const moment=el('moment');
    moment.disabled=!!busy;
    if(el('version'))el('version').disabled=!!busy;
    el('when').textContent=moment.selectedOptions[0]?.dataset.hint||'';
    button('use-film',!moment.value||!show);
  }
  el('cut').hidden=!show||!!film.cut;
  el('edit').hidden=!show||!film.cut;
  el('subtitles').hidden=!show||!film.cut||!plan.sound;
  el('download').hidden=video.hidden=!show;
  if(show){
    const asset='/studio/library/assets/'+film.asset+'/versions/'+film.id;
    el('download').href=asset+'/download';
    if(video.getAttribute('src')!==asset+'/preview')video.src=asset+'/preview';
    if(film.cut){
      el('edit').href=base+'/content/cuts/'+film.cut;
      el('subtitles').href=el('edit').href+'#captions';
    }
  }
  el('message').textContent=show?'The rough cut opens each camera shot separately. Edit the mix and captions in the editor.':
    film?'Pin the saved movie to use it again.':printing?(plan.cues?'Render with sound. Check permission for the recordings before sharing.':plan.sound?
      'Render with dialogue. Review voice permissions before sharing.':'Render a silent picture master and keep it in the project Library.'):
    'Enable the Library and local movie rendering on the Studio host to finish the MP4.';
}

let compare=false,focusCue,justShot=false;
const earlier=new Map();
for(const style of [setup.plan.style,...setup.plan.shots.map(s=>s.look),comparison?.left,comparison?.right]){
  if(style?.source!=='project'||style.look===setup.projectStyle?.look||earlier.has(style.look))continue;
  const key=earlier.size?'pinned'+earlier.size:'pinned';
  earlier.set(style.look,{key,style});
  el('saved-looks').hidden=false;
  el('saved-looks').append(new Option('Saved look · v'+style.version,key));
}

function styleControls(){
  const s=selectedShot(),own=Object.hasOwn(s,'look'),keyed=plan.set==='key';
  const style=justShot?shotStyle(plan,s):plan.style;
  const id=earlier.get(style?.look)?.key??style?.source??'';
  const count=plan.shots.filter(other=>Object.hasOwn(other,'look')).length;
  const label='Shot '+(selected+1),different=!justShot&&own;
  el('scene-look').setAttribute('aria-pressed',String(!justShot));
  el('shot-look').setAttribute('aria-pressed',String(justShot));
  el('shot-look').textContent=label+' only';
  el('scope').textContent=justShot?
    (own?label+' uses its own finish.':'This shot follows the scene. A change here makes it independent.')+
    ' Actor timing stays at '+24/(plan.style?.step??1)+' poses/s.':
    different?label+' keeps '+finishName(s.look)+'. Select “'+label+' only” to change it.':
    count?count+' of '+plan.shots.length+' shots keep their own colors. Actor timing applies to all shots.':
    'Choose a look for every shot, or select “'+label+' only” for a single cut.';
  el('inherit').hidden=!justShot;
  el('inherit').textContent='Follow scene · '+finishName(plan.style);
  el('style').value=justShot&&!own?'inherit':id;
  el('pin-look').hidden=!justShot||own;
  el('follow-look').hidden=!own;
  el('follow-look').textContent='Use scene look on shot '+(selected+1);
  el('styled').hidden=!style;
  el('timing').hidden=justShot;
  el('surface').disabled=el('amount').disabled=keyed;
  el('compare').disabled=keyed||!style?.mix||different;
  if(el('compare').disabled)compare=false;
  if(style){
    el('rate').value=plan.style?.step??1;
    el('surface').value=style.texture;
    el('amount').value=style.mix;
    el('strength').textContent=style.mix+'%';
    el('palette').replaceChildren(...style.palette.map(color=>{
      const chip=document.createElement('span');
      chip.style.backgroundColor=color;
      chip.title=color;chip.setAttribute('aria-label',color);
      return chip;
    }));
  }
  el('compare').setAttribute('aria-pressed',String(compare));
  el('compare').textContent=compare?'Show finished frame':'Compare colors';
  el('instruction').textContent=keyed?'Green screen keeps the original colors for compositing. Actor timing still applies.':
    !style?'Original light keeps the colors of the set and cast.':
    compare?'Original colors on the left, treatment on the right. Frame PNG and MP4 always use the finished picture.':
    !style.mix?'Color is off. The pose rate still applies.':
    justShot?'Play across the cut to see where the colors change.':
    style.step===1?'Both the performance and the camera update at 24 frames per second.':
      'Each pose lasts '+style.step+' frames. Watch the hand and eye line while the camera continues at 24 fps.';
}

function controls(){
  styleControls();imageControls();siteControls();model.controls();dress(plan,!!partner);
  if(document.activeElement!==el('name'))el('name').value=plan.title??'';
  el('green').hidden=plan.set!=='key';
  const s=selectedShot();
  const pull=el('pull'),mode=focusMode(s);
  const enabled=!!s.pull;
  pull.value=enabled?mode:'';
  pull.options[0].textContent=s.track?'Use Blender focus':'Use camera focus';
  for(const option of pull.options)if(needsPair(option.value))option.disabled=!partner;
  pull.disabled=plan.set==='key'&&!enabled;
  el('shot="focus"').disabled=enabled;
  el('pull-window').hidden=!rack(mode)||plan.set==='key';
  const [from,to]=focusWindow(s);
  const a=el('pull-from'),b=el('pull-to');
  a.value=from+1;a.max=to;
  b.value=to+1;b.max=s.frames;b.min=from+2;
  el('pull-reading').hidden=!enabled;
  el('pull-reading').textContent=plan.set==='key'?'Green screen keeps the full image sharp.':!draw?'Preview focus on a device with WebGL 2.':'';
  optics.refresh(s);
  el('blender-track').hidden=!s.track;
  el('shot="view"').closest('.fs-pair').hidden=!!s.track;
  el('shot="yaw"').closest('label').hidden=!!s.track;
  el('title').textContent='Shot '+(selected+1)+' of '+plan.shots.length;
  for(const node of all('shot')){
    const key=node.dataset.fsShot;
    if(key==='view'){
      node.querySelector('[value="b"]').disabled=!partner;
      const detail=node.querySelector('[value="detail"]');
      detail.hidden=detail.disabled=!s.target;
    }
    if(key==='size')for(const choice of node.options){
      choice.textContent=(s.target?{room:'Wide',full:'Whole object',medium:'Closer',close:'Detail'}:sizes)[choice.value];
    }
    if(key==='frames')node.max=Math.min(240,maxDuration-clock.frames+s.frames);
    node.value=s[key];
  }
  for(const node of all('plan'))node.value=plan[node.dataset.fsPlan];
  for(const node of all('delay'))node.value=plan[node.dataset.fsDelay].delay;
  for(const node of all('finish')){
    const key=node.dataset.fsFinish,actor=key==='a'?lead:partner;
    node.querySelector('[value="enter"]').disabled=!!plan[key].avatar||!actor||!timing(actor.data).stride;
    node.value=plan[key].finish;
  }
  for(const group of all('preview')){
    const side=group.dataset.fsPreview,who=side==='a'?lead:partner;
    group.hidden=!who||!!who.version||!!plan[side].avatar;
    if(!group.hidden)for(const field of group.querySelectorAll('select'))field.value=who.data[field.dataset.fsTrait];
  }
  if(el('lead')){
    el('lead').value=lead.id;
    el('lead-link').href=base+'/actors/'+lead.id;
    el('lead-link').textContent='← '+lead.data.name+' · v'+lead.version;
    el('lead-name').textContent='A · '+lead.data.name;
    el('lead-detail').textContent=motions[lead.data.motion][0]+' · Take v'+lead.version;
    for(const option of el('lead').options)option.disabled=option.value===partner?.id;
    for(const option of el('partner').options)option.disabled=option.value===lead.id;
  }
  el('partner').value=partner?.id??'';
  el('b').hidden=!partner;el('cast').hidden=!!partner;
  if(partner){
    const source=el('source');
    if(partner.version)source.href=base+'/actors/'+partner.id;
    else source.removeAttribute('href');
    source.textContent=motions[partner.data.motion][0]+' · '+partner.data.name+(partner.version?' v'+partner.version+' →':' · saved with this scene');
  }
  el('value="frames"').textContent=s.frames+'f · '+(s.frames/24).toFixed(2)+' s';
  el('value="yaw"').textContent=s.yaw+'°';
  el('value="gap"').textContent=(plan.gap/100).toFixed(2)+' m';
  el('hint').textContent=plan.shots.length>=maxShots?'This scene has 12 shots. Remove a shot to add another.':
    clock.frames>=maxDuration?'The scene is 24 seconds long. Shorten a shot to make room.':
    s.track?'Cut here to split this move. Each side keeps its own camera frames.':
    s.target?'Object mark holds a fixed spot on the set. Choose a performer to release the mark.':
    s.view==='stage'&&partner?'Full stage keeps both actors in view. Choose Follow A or B to see a reaction.':
    'Move inside a shot to cut here. Keep at least 3 frames on both sides of the cut.';
  const host=el('strip');
  for(const node of all('jump')){
    const active=Number(node.dataset.fsJump)===selected;
    node.setAttribute('aria-pressed',String(active));
    if(active){
      const viewport=host.getBoundingClientRect(),bounds=node.getBoundingClientRect();
      if(bounds.left<viewport.left)host.scrollLeft+=bounds.left-viewport.left-3;
      else if(bounds.right>viewport.right)host.scrollLeft+=bounds.right-viewport.right+3;
    }
  }
}
function strip(){
  const host=el('strip');
  host.replaceChildren();
  plan.shots.forEach((s,i)=>{
    const b=document.createElement('button');
    b.dataset.fsJump=i;b.style.flexGrow=s.frames;
    b.textContent=(i+1)+' · '+(s.track?'Blender':s.target?'Object':s.view==='stage'?'Stage':s.view.toUpperCase());
    const detail=document.createElement('span');
    detail.textContent=(s.track?'Camera':sizes[s.size])+' · '+s.frames+'f';
    b.append(detail);
    const own=Object.hasOwn(s,'look'),style=shotStyle(plan,s);
    const label=(own?'Shot look · ':'Scene · ')+finishName(style);
    b.title=label;
    if(plan.shots.some(row=>Object.hasOwn(row,'look'))){
      const ribbon=document.createElement('span');
      ribbon.className='fs-colors';
      ribbon.style.background=style?.mix?'linear-gradient(90deg,'+style.palette.join(',')+')':'#9ca39f';
      b.append(ribbon);
    }
    b.onclick=()=>{if(!busy)seek(clock.shots[i].start);};
    b.disabled=!!busy;
    b.setAttribute('aria-label','Shot '+(i+1)+', '+(s.track?'Blender camera':views[s.view]+', '+sizes[s.size])+', '+s.frames+' frames, '+label);
    host.append(b);
  });
}
const board=setup.reference;
let currentDirection;
function followBoard(){
  if(!board)return;
  const index=board.cues.findIndex(cue=>frame<cue.end);
  if(currentDirection===index)return;
  currentDirection=index;
  const cue=board.cues[index];
  for(const [i,target] of all('board-jump').entries())target.setAttribute('aria-pressed',String(index===i));
  el('board-title').textContent=cue?cue.title:'End of the storyboard';
  el('direction').scrollTop=0;
  el('board-picture').textContent=cue?cue.picture:'The stage continues beyond the original directions.';
  el('board-sound').textContent=cue?.notes||'';
  if(id){
    el('board-line').value=cue?[cue.picture,cue.notes].filter(Boolean).join('\n'):'';
    el('board-note').textContent=cue?'Highlight up to 132 characters. Review before sending.':'Return to a board cue to select a direction.';
  }
}
if(board){
  for(const [i,target] of all('board-jump').entries())target.onclick=()=>{
    if(!busy)seek(board.cues[i].start);
  };
  if(id){
    const area=el('board-line'),note=el('board-note');
    area.onfocus=()=>{stop();availability()};
    el('board-prepare').onclick=()=>{
      if(busy)return;
      if(dirty){note.textContent='Save your edits first to give the crew this camera setup.';return}
      const line=area.value.slice(area.selectionStart,area.selectionEnd).replace(/\s+/gu,' ').trim();
      if(!line||!line.isWellFormed()||line.length>132||/\p{Cc}/u.test(line)){
        note.textContent='Select a direction of up to 132 characters for this shot.';
        area.focus();
        return;
      }
      if(el('note').value.trim()&&el('note').value!==line&&!confirm('Replace the unsent crew note?'))return;
      el('note').value=line;
      el('team').open=true;
      note.textContent='Copied for shot '+(selected+1)+'. Review the team and direction before preparing a brief.';
      el('note').focus();
    };
  }
}
function paint(force=false){
  followBoard();
  if(handoff?.open&&!playing)offerPlay();
  const {interval,local}=frameAt(plan,frame);
  const changed=selected!==interval.index;
  selected=interval.index;
  if(force||changed)controls();
  optics.paint(selectedShot(),local);
  time.max=clock.frames;time.value=frame+1;
  if(board&&force)for(const [i,b] of all('board-jump').entries()){
    b.disabled=board.cues[i].start>=clock.frames;
    b.title=b.disabled?'This cue starts after the current edit.':'Frame '+(board.cues[i].start+1);
  }
  el('clock').textContent=`Frame ${frame+1} / ${clock.frames} · Shot ${selected+1} +${local}`;
  const cue=(who,data,key)=>{
    if(frame<who.delay)return key+' waiting';
    if(who.avatar)return key+' '+(who.avatar.motion?'Action '+who.avatar.motion:'Rest');
    return key+' '+(poseFrame(data,who,exposure(frame,who,plan.style?.step))+1)+'f';
  };
  el('pose').textContent=cue(plan.a,lead.data,'A')+(partner?' · '+cue(plan.b,partner.data,'B'):'');
  lines.sync();sound.sync();
  if(showImageState()&&draw){
    try{
      drawMonitor();
      if(selectedShot().pull&&plan.set!=='key'){
        el('pull-reading').textContent=focusReadout(draw.focus,focusMode(selectedShot()));
      }
      if(draw.location&&el('site-report')){
        el('site-report').textContent=draw.location;
        el('open-view').disabled=!Number.isInteger(draw.opening)||plan.site.bearing===draw.opening;
      }
    }
    catch{disableMonitor();}
  }
  if(changed||force||!playing)availability();
  else{
    const blocked=plan.shots.length>=maxShots||local<3||interval.end-frame<3;
    button('split',blocked);button('reverse',!partner||blocked);button('back',!frame);button('next',frame===clock.frames-1);
  }
}
function disableMonitor(){
  draw?.close();draw=null;
  el('off').hidden=false;canvas.hidden=true;
  castView.hidden=el('monitor-labels').hidden=true;
  stop();
}
function stop(){
  playing=false;lines.stop();cancelAnimationFrame(raf);play.textContent='Play';
}
function seek(n){
  stop();video.pause();frame=Math.max(0,Math.min(clock.frames-1,n));paint();
}
function fail(msg){
  error.textContent=msg;error.scrollIntoView({block:'nearest'});
}
function tab(panel){
  for(const b of all('tab'))b.setAttribute('aria-pressed',String(panel===b.dataset.fsTab));
  for(const box of all('panel'))box.hidden=panel!==box.dataset.fsPanel;
  if(castView){
    castView.hidden=panel!=='voices'||!draw;
    if(castView.hidden)el('monitor-labels').hidden=true;
    if(selected>=0)paint();
  }
}
el('cast').onclick=()=>{tab('cast');el('partner').focus();};
for(const b of all('tab'))b.onclick=()=>tab(b.dataset.fsTab);
el('input').addEventListener('pointerdown',()=>{if(playing){stop();availability();}});
video.onplay=()=>{stop();availability();};
function hear(start,end){
  if(busy||incomplete()||start>=end)return;
  seek(start);
  let tick;
  try{tick=lines.clock(start,end);}
  catch{stop();fail('Enable sound in this browser to hear the line.');return;}
  playing=true;warning.hidden=true;play.textContent='Pause';offerPlay();
  function step(){
    if(!playing)return;
    const n=Math.floor(tick());
    if(!Number.isFinite(n)){stop();fail('Enable sound in this browser, then press Play again.');return;}
    if(n>=end){seek(end-1);return;}
    if(n!==frame){frame=n;paint();}
    raf=requestAnimationFrame(step);
  }
  raf=requestAnimationFrame(step);
}
play.onclick=()=>{
  if(playing){stop();availability();return;}
  hear(frame===clock.frames-1?0:frame,clock.frames);
};
time.oninput=()=>seek(time.valueAsNumber-1);
el('back').onclick=()=>seek(frame-1);
el('next').onclick=()=>seek(frame+1);

const cutBriefs=new Map();
el('cut-check').onclick=()=>{
  const original=plan,renderer=draw;
  const available=()=>renderer&&renderer===draw&&plan===original&&!busy&&!incomplete()&&!cameras.display();
  if(!available()||plan.shots.length<2)return;
  stop();
  video.pause();
  availability();
  checkCut({plan,selected,base,draw,available,briefs:cutBriefs,sources:lines.sources,mouths:lines.mix()?.mouths,
    restore:()=>paint(),
    commit(trial,at,play){
      monitor='cut';
      compare=false;
      change(next=>{next.plan=trial;next.frame=at;});
      paint(true);
      if(play&&frame===at&&draw)hear(Math.max(0,at-12),Math.min(clock.frames,at+12));
    }});
};

function apply(next){
  stop();video.pause();
  if(lead!==next.lead){
    lead=next.lead;
    try{draw?.lead(lead.data);}catch{disableMonitor();}
  }
  if(partner!==next.partner){
    try{draw?.cast(next.partner?.data);}catch{disableMonitor();}
  }
  partner=next.partner;plan=next.plan;clock=stageTime(plan);
  frame=Math.max(0,Math.min(clock.frames-1,next.frame));
  error.textContent='';
  strip();paint(true);
}
let drag;
function change(mutate,source){
  if(busy)return;
  if(cameras.display())return;
  const prior=current();
  const next={...prior,plan:structuredClone(plan)};
  mutate(next,next.plan.shots[selected]);
  try{next.plan=readStage(next.plan,!!next.partner);}
  catch(e){fail(e.message);controls();return;}
  if(signature(next)===signature()){
    if(next.frame!==frame)seek(next.frame);
    return;
  }
  if(!source||drag!==source){
    undo.push(prior);
    if(undo.length>60)undo.shift();
  }
  drag=source;redo.length=0;
  apply(next);
}
function back(from,to){
  if(busy||!from.length)return;
  drag=null;to.push(current());apply(from.pop());
}
el('undo').onclick=()=>back(undo,redo);
el('redo').onclick=()=>back(redo,undo);
el('name').oninput=()=>{
  const name=el('name').value.trim();
  change(n=>{if(name)n.plan.title=name;else delete n.plan.title;},el('name'));
};
el('name').onblur=()=>{drag=null;el('name').value=plan.title??'';};
el('reset').onclick=()=>change(n=>Object.assign(n,{plan:setup.plan,lead:setup.lead,partner:setup.partner,frame:0}));
for(const field of all('performer'))field.onchange=()=>change(n=>{
  const side=field.dataset.fsPerformer,key=side==='a'?'lead':'partner',who=n[key];
  if(!who||who.version||n.plan[side].avatar)return;
  const data={...who.data,[field.dataset.fsTrait]:field.value};
  n[key]={...who,data};
  if(n.plan[side].finish==='enter'&&!timing(data).stride)n.plan[side].finish='hold';
});
el('pull').onchange=()=>change((n,s)=>{
  if(el('pull').value)directFocus(s,el('pull').value);
  else delete s.pull;
});
function markFocus(which,point){
  const s=selectedShot(),window=focusWindow(s);
  window[which]=point;
  if(!Number.isInteger(point)||window[0]<0||window[1]>=s.frames||window[0]>=window[1]){
    controls();fail('Start before the finish and keep both focus marks in this shot.');
    return;
  }
  change((n,chosen)=>directFocus(chosen,focusMode(chosen),window));
}
for(const [i,key] of ['from','to'].entries()){
  const field=el('pull-'+key);
  field.onchange=()=>markFocus(i,field.valueAsNumber-1);
  el('pull-mark="'+i+'"').onclick=()=>markFocus(i,frame-clock.shots[selected].start);
}
el('restore-camera').onclick=()=>{
  change((n,s)=>{delete s.track;});
  el('shot="view"').focus();
};
function length(next,s,n){
  timeShot(s,n);
  next.frame=Math.min(frame,clock.shots[selected].start+n-1);
}
for(const b of all('span'))b.onclick=()=>change((n,s)=>length(n,s,+b.dataset.fsSpan));
el('less').onclick=()=>change((n,s)=>length(n,s,s.frames-1));
el('plus').onclick=()=>change((n,s)=>length(n,s,s.frames+1));
for(const node of [...all('plan'),...all('shot')]){
  node.oninput=()=>change((n,s)=>{
    const k=node.dataset.fsShot||node.dataset.fsPlan;
    const value=node.tagName==='INPUT'||k==='lens'?Number(node.value):node.value;
    if(k==='set'){
      if(value!=='photo')delete n.plan.plate;
      if(value==='location')n.plan.site??={...setup.sites[0]};
      else delete n.plan.site;
    }
    if(k==='view'&&value!=='detail')delete s.target;
    if(k==='frames')length(n,s,value);
    else (node.dataset.fsPlan?n.plan:s)[k]=value;
  },node.type==='range'?node:null);
  node.onchange=node.onblur=()=>{drag=null;};
}
function finishLink(take,scene,intent){
  return base+'/actors/'+take+'/stage/'+scene+'?finish=finish.'+take+'.'+scene+'.'+intent+'#finish-team';
}
function askAbout(intent){
  if(!id||dirty)return saveScene(intent);
  location.assign(finishLink(lead.id,id,intent));
}
refreshFinish=finishDesk(el,{
  base,comparison,ready:()=>({canShow:draw&&!incomplete()&&!cameras.display(),changed:dirty,busy}),
  tryLook(look){
    seek(comparison.frame);
    justShot=true;compare=false;
    change((n,s)=>{s.look=structuredClone(look);});
    tab('look');paint(true);el('view').scrollIntoView({block:'nearest'});
  },
  showPair(){seek(comparison.frame);browseLooks(comparison);}
});
el('browse').onclick=()=>browseLooks();
function browseLooks(pair){
  if(busy||!draw||incomplete()||cameras.display()||plan.set==='key')return;
  stop();video.pause();availability();
  const mouths=lines.mix()?.mouths;
  canvas.style.visibility='hidden';
  lookWall(el,{plan,index:selected,frame,project:setup.projectStyle,earlier:[...earlier.values()].map(item=>item.style),
    pair,needsSave:!id||dirty,ask:setup.guest||setup.review||el('note')?.value.trim()||lines.pending()?null:askAbout,
    render:trial=>draw(frame,trial,.55,false,mouths),
    restore(){canvas.style.visibility='';paint(true);},
    apply(targets,look){
      justShot=true;compare=false;
      change(n=>{for(const i of targets)n.plan.shots[i].look=structuredClone(look);});
      if(!targets.has(selected))seek(clock.shots[Math.min(...targets)].start);
      paint(true);
    }
  });
};
function scope(local){
  if(busy)return;
  justShot=local;compare=false;paint(true);
}
el('scene-look').onclick=()=>scope(false);
el('shot-look').onclick=()=>scope(true);
el('pin-look').onclick=()=>change((n,s)=>{s.look=finishOnly(n.plan.style);});
el('follow-look').onclick=()=>change((n,s)=>{delete s.look;});
el('style').onchange=()=>change((n,s)=>{
  const id=el('style').value;
  if(id==='inherit'){delete s.look;return;}
  const saved=[...earlier.values()].find(item=>item.key===id)?.style;
  const palette=id==='project'?setup.projectStyle:saved??stageProfile(id);
  if(justShot)s.look=finishOnly(palette);
  else if(!palette)delete n.plan.style;
  else n.plan.style={...palette,step:palette.step??n.plan.style?.step??1};
});
function finishControl(n,s){
  if(!justShot)return n.plan.style;
  if(!Object.hasOwn(s,'look'))s.look=finishOnly(n.plan.style);
  return s.look;
}
el('surface').onchange=()=>change((n,s)=>{finishControl(n,s).texture=el('surface').value;});
el('rate').onchange=()=>change(n=>{n.plan.style.step=Number(el('rate').value);});
el('amount').oninput=()=>change((n,s)=>{finishControl(n,s).mix=el('amount').valueAsNumber;},el('amount'));
el('amount').onchange=el('amount').onblur=()=>{drag=null;};
el('compare').onclick=()=>{compare=!compare;paint(true);};
for(const node of all('delay'))node.onchange=()=>change(n=>{n.plan[node.dataset.fsDelay].delay=node.valueAsNumber;});
for(const node of all('finish'))node.onchange=()=>change(n=>{n.plan[node.dataset.fsFinish].finish=node.value;});

function cut(reverse){
  change((n,s)=>{
    const split=frame-clock.shots[selected].start;
    const tail=divideShot(s,split,reverse);
    delete tail.section;
    n.plan.shots.splice(selected+1,0,tail);
  });
  tab('camera');
}
el('split').onclick=()=>cut(false);
el('reverse').onclick=()=>cut(true);
function insert(duplicate){
  change((n,s)=>{
    const extra=duplicate?{...s}:shot(s.view==='a'&&partner?'b':'a',Math.min(48,maxDuration-clock.frames));
    delete extra.section;
    n.plan.shots.splice(selected+1,0,extra);
    n.frame=clock.shots[selected].end;
  });
  tab('camera');
}
el('copy').onclick=()=>insert(true);
el('add').onclick=()=>insert(false);
el('remove').onclick=()=>change(n=>{
  n.plan.shots.splice(selected,1);
  n.frame=clock.shots[selected].start;
});
function reorder(offset){
  change(n=>{
    const shots=n.plan.shots;
    shots.splice(selected+offset,0,shots.splice(selected,1)[0]);
    n.frame=stageTime(n.plan).shots[selected+offset].start;
  });
}
el('left').onclick=()=>reorder(-1);
el('right').onclick=()=>reorder(1);

async function request(path,values){
  const response=await fetch(path,{headers:{accept:'application/json'},
    ...(values&&{method:'POST',body:new URLSearchParams(values)})});
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in again to continue.');
  const data=await response.json();
  if(!response.ok)throw new Error(data.error??'Reopen the stage.');
  return data;
}
const roles=[el('lead'),el('partner')].filter(Boolean);
async function changeCast(side,value,offered=false){
  if(busy||cameras.display())return;
  stop();
  busy='Loading performance…';availability();
  try{
    const next=value?await request(url+'?performer='+value):null;
    busy='';
    if(next&&next.id===(side==='a'?partner:lead)?.id)throw new Error('Choose a different take on each mark.');
    const previous=undo.at(-1);
    change(n=>{
      if(side==='a')n.lead=next;
      else n.partner=next;
      delete n.plan[side].avatar;
      if(!next){detach(n.plan,'b');delete n.plan[side].glance;}
      if(!next)for(const s of n.plan.shots){
        if(s.view==='b')s.view='a';
        if(s.pull?.some(v=>v!==0))delete s.pull;
      }
      if(n.plan[side].finish==='enter'&&(!next||!timing(next.data).stride))n.plan[side].finish='hold';
    });
    if(offered&&undo.at(-1)!==previous)lastCasting=undo.at(-1);
  }catch(e){fail(e.message);controls();}
  finally{busy='';availability();}
}
el('partner').onchange=()=>changeCast('b',el('partner').value);
if(el('lead'))el('lead').onchange=()=>changeCast('a',el('lead').value);
if(recast){
  for(const button of recast.querySelectorAll('[data-recast-role]')){
    button.onclick=()=>changeCast(button.dataset.recastRole,recast.dataset.recast,true);
  }
  recast.querySelector('[data-recast-undo]').onclick=()=>{
    if(undo.at(-1)===lastCasting)back(undo,redo);
  };
}
function castStatus(){
  if(!recast)return;
  const role=recast.dataset.recast===lead.id?'a':recast.dataset.recast===partner?.id?'b':null;
  const restore=recast.querySelector('[data-recast-undo]');
  restore.hidden=!lastCasting||undo.at(-1)!==lastCasting;
  restore.disabled=!!busy;
  for(const button of recast.querySelectorAll('[data-recast-role]')){
    button.setAttribute('aria-pressed',button.dataset.recastRole===role);
    button.disabled=!!busy||!!role||!!cameras.display();
  }
  const note=recast.querySelector('[data-recast-message]');
  const text=role?'In '+(role==='a'?'A · Lead':'B · Partner')+'. '+(dirty?'Play and save as new to keep the change.':'Already in this scene.'):
    'Choose a mark to replace its model. An entrance needs a walk or run, otherwise the new actor holds.';
  if(note.textContent!==text)note.textContent=text;
}
el('earlier').onclick=async e=>{
  if(busy)return;
  stop();
  const node=e.currentTarget;
  busy='Loading cast…';availability();
  try{
    const list=await request(url+'?cast='+node.dataset.fsEarlier);
    for(const select of roles){
      const known=new Set([...select.options].map(v=>v.value));
      for(const r of list.rows){
        if((el('lead')||r.id!==lead.id)&&!known.has(r.id))select.add(new Option(r.name+' · v'+r.version,r.id));
      }
    }
    node.hidden=!list.before;node.dataset.fsEarlier=list.before;
  }catch(err){fail(err.message);}
  finally{busy='';availability();}
};
el('older').onclick=async e=>{
  if(busy)return;
  stop();
  const node=e.currentTarget;
  busy='Loading scenes…';availability();
  try{
    const list=await request(url+(setup.scouting?'?outdoors=':setup.voiceCrew?'?spoken=':'?history=')+node.dataset.fsOlder);
    for(const r of list.rows){
      const item=document.createElement('li'),a=document.createElement('a');
      a.textContent=(r.title?r.title+' · ':'')+'Scene '+r.number+' · '+r.shots+' shot'+(r.shots===1?'':'s')+' · '+(r.printed?'Movie ready':'Saved');
      if(!lead.id)a.textContent+=' · '+r.lead;
      a.href=base+'/actors/'+r.take+'/stage/'+r.id+setup.review;item.append(a);el('history').append(item);
    }
    node.hidden=!list.before;node.dataset.fsOlder=list.before;
  }catch(err){fail(err.message);}
  finally{busy='';availability();}
};

function download(blob,name){
  if(!blob){fail('Unable to export this frame.');return;}
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
el('list').onclick=()=>download(new Blob([JSON.stringify(shotList(plan,!!partner),null,2)],{type:'application/json'}),'scene-shots.json');
// A second GPU draw can round a few colors differently. Hold one exact
// full-size still so retrying a pin or downloading it reuses the same pixels.
let lastFrame;
function fullFrame(){
  const mouths=lines.mix()?.mouths;
  const key=JSON.stringify([signature(),frame,mouths]);
  if(lastFrame?.key!==key)lastFrame={key,picture:freezeFrame(draw(frame,plan,1,false,mouths))};
  return lastFrame.picture;
}
if(el('capture')){
  const box=el('captured'),text=el('kept'),asset=el('open-still'),art=el('try-art');
  el('dismiss').onclick=()=>{box.hidden=true;el('capture').focus();};
  el('capture').onclick=async()=>{
    if(busy||!draw||incomplete()||cameras.display()||rehearsalView().mode!=='cut'||compare)return;
    stop();video.pause();
    const at=frame+1,shot=selected+1;
    busy='Pinning frame '+at+'…';
    text.textContent=busy;
    asset.hidden=art.hidden=el('make-title').hidden=el('dismiss').hidden=true;
    box.hidden=false;
    availability();
    try{
      let picture;
      try{picture=fullFrame();}finally{paint();}
      const saved=await pinPicture(base,picture,{source:'film',frame:at,shot});
      asset.href=saved.asset;
      art.href=saved.art;
      el('make-title').href=base+'/titles?image='+saved.version;
      text.textContent='Shot '+shot+' · Frame '+at+' pinned privately.';
      asset.hidden=art.hidden=el('make-title').hidden=false;
    }catch(err){text.textContent=err.message||'Could not pin this picture. Your scene is still here.';}
    finally{busy='';el('dismiss').hidden=false;paint();}
  };
}
el('still').onclick=()=>{
  stop();availability();
  if(!draw||incomplete())return;
  const name='scene-frame-'+(frame+1)+'.png';
  try{
    fullFrame().toBlob(blob=>download(blob,name),'image/png');
  }catch{fail('The full size frame could not be captured.');}
  finally{paint();}
};
if(id){
  el('team').addEventListener('toggle',()=>{if(el('team').open){stop();availability();}});
  el('department').onchange=availability;
  el('focus-team').onclick=()=>{
    stop();video.pause();
    if(busy||dirty||!draw?.focus?.a)return;
    const {a,b,distance}=draw.focus;
    const text='Shot '+(selected+1)+' +'+(frame-clock.shots[selected].start)+' · Focus '+distance.toFixed(2)+'m · A '+a.toFixed(2)+'m'+(b===null?'':' B '+b.toFixed(2)+'m');
    focusCue={index:selected,text};
    el('focus-include').checked=true;
    el('focus-label').textContent=text;
    el('department').value='coverage';availability();el('team').open=true;el('note').focus();
  };
  if(el('ask-site'))el('ask-site').onclick=()=>{
    el('department').value='scouting';availability();el('team').open=true;el('note').focus();
  };
  if(el('ask-cue'))el('ask-cue').onclick=()=>{
    el('department').value='soundscape';availability();el('team').open=true;el('note').focus();
  };
  if(el('ask-sound'))el('ask-sound').onclick=()=>{
    el('department').value='dubbing';availability();el('team').open=true;el('note').focus();
  };
  el('note').onfocus=()=>{stop();availability();};
  el('prepare').onclick=async()=>{
    if(dirty||busy)return;
    const attach=!el('focus-attachment').hidden&&el('focus-include').checked;
    const note=attach?[focusCue.text,el('note').value.trim()].filter(Boolean).join('. '):el('note').value;
    if(note.length>132)return fail('Shorten the direction by '+(note.length-132)+' characters or uncheck the reading.');
    stop();video.pause();busy='Preparing crew brief…';availability();
    error.textContent='';
    try{
      const result=await request(url+'/'+id+'/crew',{data:JSON.stringify({index:selected,note,team:el('department').value})});
      leaving=true;
      location.assign(base+'/workspace/'+result.id);
    }catch(e){busy='';availability();fail(e.message);}
  };
}

function sceneRequest(){
  const production=root.querySelector('[data-keep-piece]:checked')?.value;
  const destination=lead.id&&lead.id!==setup.lead.id?base+'/actors/'+lead.id+'/stage':url;
  const body={...settings(),production,...(board&&{board:board.key})};
  return {destination,body};
}

let choiceRequest;
el('play-floor').onclick=()=>el('choice').click();
const placeActions=el('place-actions');
if(placeActions)placeActions.onclick=()=>{
  tab('set');
  const desk=el('dressing');
  desk.open=desk.querySelector('[data-dress-actions]').open=true;
  const first=desk.querySelector('[data-dress-target-left]');
  first.focus();
  first.scrollIntoView({block:'center'});
};
const trial=trialRoom({
  button:el('choice'),template:el('trial'),canvas,fail,story:setup.story,
  prepare(){
    if(!draw||busy||incomplete()||cameras.display())return;
    stop();video.pause();availability();
    const issue=reading.pending()||lines.pending()||el('note')?.value.trim()?'Finish the pending recording, reading or crew note before saving.':
      setup.guest||setup.review||setup.rehearsal||comparison?'This is a team review. Save the scene from Film stage first.':'';
    return {plan,frame,figures:partner?[lead.data,partner.data]:[lead.data],draw,sound:lines.mix(),
      unchanged:!!id&&!dirty,signature:signature(),issue};
  },
  restore:()=>paint(true),
  async save(play,view){
    if(busy||!draw||incomplete()||view.signature!==signature()||lines.pending()||reading.pending()||cameras.display())
      throw Error('Check the current film and reopen your choice.');
    const {destination,body}=sceneRequest();
    const key=JSON.stringify([destination,body,play,view.unchanged]);
    if(choiceRequest?.key!==key)choiceRequest={key,scene:crypto.randomUUID(),draft:crypto.randomUUID()};
    const {scene,draft}=choiceRequest;
    const choice={id:draft,settings:play,decision:setup.story?.key};
    if(view.unchanged){
      const path=destination+'/'+id+'/inside';
      const record=await request(path+'?rehearsal=save',{data:JSON.stringify({...choice,parent:null,note:'',department:'film'})});
      leaving=true;
      location.assign(path+'?rehearsal='+record.id);
    }else{
      const record=await request(destination,{data:JSON.stringify({id:scene,...body,choice})});
      leaving=true;
      location.assign(base+'/actors/'+(record.take??lead.id)+'/stage/'+record.id+'/inside?rehearsal='+record.rehearsal);
    }
  }
});

el('save').onclick=()=>saveScene();
async function saveScene(intent){
  if(busy||trial.pending()&&!window.confirm('Save only the film and leave this unsaved choice behind? Cancel and use Resume choice to keep both.'))return;
  stop();video.pause();
  busy='Saving scene…';root.inert=true;error.textContent='';availability();
  try{
    const {destination,body}=sceneRequest(),key=JSON.stringify([destination,body]);
    if(key!==pending?.key)pending={key,id:crypto.randomUUID()};
    const saved=await request(destination,{data:JSON.stringify({id:pending.id,...body})});
    const target=setup.guest?'/inside?conversation='+setup.guest:setup.review;
    leaving=true;location.assign(intent?finishLink(saved.take??lead.id,saved.id,intent):base+'/actors/'+(saved.take??lead.id)+'/stage/'+saved.id+target);
  }catch(err){fail(err.message);busy='';root.inert=false;availability();}
};
if(game){
  const moment=el('moment'),version=el('version'),problem=el('problem');
  moment.onchange=availability;
  el('use-film').onclick=async()=>{
    if(!film?.pinned||!id||dirty||busy||cameras.display()||!moment.reportValidity())return;
    if(lines.pending()||el('note')?.value.trim()){
      problem.textContent='Finish your dialogue or crew note before leaving Film stage.';
      return;
    }
    stop();video.pause();problem.textContent='';
    const level=game.dataset.fsGame;
    const query=new URLSearchParams({onSet:lead.id,shot:id,movie:film.id,moment:moment.value});
    busy=version?'Opening cinematics…':'Building the private game…';
    root.inert=true;availability();
    try{
      const label='Level v'+game.dataset.version+' · '+level.slice(0,7);
      const revision=version?version.value:(await request(base+'/levels/'+level+'/build',{data:JSON.stringify({label})})).id;
      leaving=true;location.assign(base+'/revisions/'+revision+'/cinematics?'+query);
    }catch(err){
      problem.textContent=err.message;busy='';leaving=false;root.inert=false;availability();
    }
  };
}

async function finish(action){
  if(!id||dirty||busy)return;
  stop();video.pause();error.textContent='';
  const printing=action==='print',path=url+'/'+id;
  busy=printing?'Rendering on the Studio host…':'Updating project…';availability();
  let timer,watching=true;
  async function watch(){
    try{
      const job=await request(path,{action:'progress'});
      if(watching&&job.total){
        busy='Rendering · '+job.done+' / '+job.total+' frames';availability();
      }
    }catch{ /* The print response carries any error. */ }
    if(watching)timer=setTimeout(watch,1400);
  }
  try{
    if(printing)timer=setTimeout(watch,850);
    const movie=await request(path,{action});
    if(movie.scene!==id)throw new Error('Reopen this scene before continuing.');
    film=movie;
  }catch(err){fail(err.message);}
  finally{watching=false;clearTimeout(timer);busy='';availability();}
}
for(const [k,v] of [['render','print'],['cut','cut'],['pin','pin']])el(k).onclick=()=>finish(v);
window.addEventListener('beforeunload',event=>{
  if(reading.pending()||!leaving&&(dirty||busy||trial.pending()||cameras.display()||lines.pending()||el('note')?.value.trim())){event.preventDefault();event.returnValue=true;}
});
window.addEventListener('pageshow',event=>{if(event.persisted&&(busy||leaving))location.reload();});
window.addEventListener('pagehide',event=>{stop();if(!event.persisted){lines.close();draw?.close();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();availability();}});
try{
  const {setup:preview}=await import('./stage-frame.mjs');
  draw=preview({figures:partner?[lead.data,partner.data]:[lead.data],plan},canvas,.75);
}catch{disableMonitor();}
if(setup.rehearsal)lines.selectLine(setup.rehearsal.slot);
tab(setup.panel);strip();paint(true);
const variation=root.querySelector('[data-try-change]');
if(variation){
  const {index,key,value}=JSON.parse(variation.dataset.tryChange);
  change(next=>{
    if(index!==undefined){
      next.frame=clock.shots[index].start;
      next.plan.shots[index][key]=value;
    }else next.plan[key]=value;
  });
}
root.inert=false;
if(id&&location.hash==='#direction-crew'&&el('team')){
  el('team').open=true;
  el('team').scrollIntoView({block:'start'});
}
if(handoff&&/^#story-frame-\d{1,3}$/u.test(location.hash)){
  handoff.open=true;
  seek(Number(location.hash.slice('#story-frame-'.length)));
  handoff.scrollIntoView({block:'center'});
}
await reading.entry();
if(await lines.entry()){
  tab('voices');
  el('dialogue').scrollIntoView({block:'nearest'});
}
if(location.hash==='#saved-scenes'){
  const list=el('history').closest('details');list.open=true;list.scrollIntoView();
}
