import {walkMap} from './stage-floor.mjs';
import {readDressing} from './stage-dressing.mjs';
import {readOptics,isLens} from './stage-optics.mjs';
export {lenses,lensCue,opticsAt} from './stage-optics.mjs';
import {readPull,retimePull} from './stage-focus.mjs';
import {readSite,publicSite} from './stage-site.mjs';
import {readCues} from './stage-cues.mjs';
import {readVoices} from './stage-voice.mjs';
import {readStyle,readFinish,publicStyle,publicShot} from './stage-style.mjs';
import {timing,lights} from './recipe.mjs';
import {formats} from './shot.mjs';

export {formats,lights};
export const sets={terrace:'Rooftop',nightroof:'Midnight rooftop',arcade:'Sun court',nightcourt:'Moonlit court',
  studio:'Soundstage',key:'Green screen',photo:'Library background',location:'Project landscape'};
export const plateModes={flat:'Framed still',sphere:'360° panorama'};
// Image coordinates are top-down. Use the same window for drawing and
// inspecting a mark, even for a portrait crop of a very wide plate.
export function plateWindow(plate,aspect,picture){
  const ratio=aspect/picture;
  const w=Math.min(1,ratio)*100/plate.zoom,h=Math.min(1,1/ratio)*100/plate.zoom;
  return {w,h,u:.5+plate.x*.005*(1-w),v:.5+plate.y*.005*(1-h)};
}
export function inspectForeground(points,plate,aspect,picture){
  if(plate?.mode!=='flat'||!plate.front?.length)return points;
  const {w,h,u,v}=plateWindow(plate,aspect,picture);
  function inside(path,x,y){
    let hit=false;
    for(let i=0;i<path.length;i++){
      const [a,b]=path[i],[c,d]=path[(i+1)%path.length];
      if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
    }
    return hit;
  }
  return points.map(point=>{
    const x=(u+(point.x-.5)*w)*10000,y=(1-v+(point.y-.5)*h)*10000;
    const i=plate.front.findIndex(path=>inside(path,x,y));
    return i<0?point:{...point,coveredBy:i+1};
  });
}

export function plateFor(version){
  return {version,mode:'flat',zoom:110,x:0,y:0,heading:0,tilt:0,shadow:40};
}
// Coordinates run across and down the original image, in 1/10000 steps.
// Keep one unambiguous contour per shape for all three renderers.
const turn=([x,y],[a,b],[u,v])=>(a-x)*(v-y)-(b-y)*(u-x);
function meets(a,b,c,d){
  for(let i=0;i<2;i++){
    if(Math.max(a[i],b[i])<Math.min(c[i],d[i])||Math.max(c[i],d[i])<Math.min(a[i],b[i]))return false;
  }
  return Math.sign(turn(a,b,c))*Math.sign(turn(a,b,d))<=0&&Math.sign(turn(c,d,a))*Math.sign(turn(c,d,b))<=0;
}
export function outline(points){
  if(!Array.isArray(points)||points.length<3||points.length>32||
    !points.every(p=>Array.isArray(p)&&p.length===2&&integer(p[0],0,10000)&&integer(p[1],0,10000)))
    throw Error('Use 3 to 32 points inside the picture.');
  let area=0;
  const n=points.length;
  for(let i=0;i<n;i++){
    const a=points[i],b=points[(i+1)%n],c=points[(i+2)%n];
    area+=a[0]*b[1]-a[1]*b[0];
    if(a[0]===b[0]&&a[1]===b[1]||turn(a,b,c)===0&&
      (b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])<0)
      throw Error('Move the point away from the previous edge.');
    for(let j=i+2;j<n;j++){
      if(i===0&&j===n-1)continue;
      if(meets(a,b,points[j],points[(j+1)%n]))throw Error('Keep the outline from crossing itself.');
    }
  }
  if(!area)throw Error('Outline an area with at least three corners.');
  return points.map(([x,y])=>[x,y]);
}

export function readPlate(plate){
  const front=plate&&Object.hasOwn(plate,'front');
  if(!keys(plate,['version','mode','zoom','x','y','heading','tilt','shadow',...(front?['front']:[])])||
    typeof plate.version!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(plate.version)||
    !valid(plateModes,plate.mode)||!integer(plate.zoom,100,300)||
    !integer(plate.x,-100,100)||!integer(plate.y,-100,100)||!integer(plate.heading,-180,180)||
    !integer(plate.tilt,-45,45)||!integer(plate.shadow,0,90))
      throw new Error('Check the pinned image, framing and shadow.');
  if(front&&(!Array.isArray(plate.front)||!plate.front.length||plate.front.length>6))throw Error('Keep up to six foreground shapes.');
  return {version:plate.version,...plateSettings(plate),...(front&&{front:plate.front.map(outline)})};
}
export function plateSettings({mode,zoom,x,y,heading,tilt,shadow,front}){
  return {mode,zoom,x,y,heading,tilt,shadow,...(mode==='flat'&&front&&{front})};
}

export function pieceFor(version){
  return {version,height:155,x:85,y:0,z:-80,yaw:-25,motion:0,delay:0,speed:100,repeat:true,shadow:true};
}
export function pieceSettings({height,x,y,z,yaw,motion,delay,speed,repeat,shadow}){
  return {height,x,y,z,yaw,motion,delay,speed,repeat,shadow};
}
export function readPiece(piece){
  if(!keys(piece,Object.keys(pieceFor('')))||typeof piece.version!=='string'||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(piece.version)||
    !integer(piece.height,5,3000)||!integer(piece.x,-1000,1000)||!integer(piece.y,-500,1000)||
    !integer(piece.z,-1500,500)||!integer(piece.yaw,-180,180)||!integer(piece.motion,0,64)||
    !integer(piece.delay,0,maxDuration-1)||!integer(piece.speed,10,300)||
    typeof piece.repeat!=='boolean'||typeof piece.shadow!=='boolean')
      throw new Error('Check the project model, dimensions and motion.');
  return {version:piece.version,...pieceSettings(piece)};
}

export function avatarFor(version){
  return {version,height:175,eyes:85,yaw:0,motion:0,speed:100,track:true};
}
function readAvatar(value){
  if(!keys(value,Object.keys(avatarFor('')))||typeof value.version!=='string'||
     !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value.version)||
     !integer(value.height,20,450)||!integer(value.eyes,5,100)||!integer(value.yaw,-180,180)||
     !integer(value.motion,0,64)||!integer(value.speed,10,300)||typeof value.track!=='boolean')
    throw new Error('Check the cast model, eye level and motion.');
  const {version,height,eyes,yaw,motion,speed,track}=value;
  return {version,height,eyes,yaw,motion,speed,track};
}

export function sceneModels(plan){
  return [['piece',plan?.piece],['a',plan?.a?.avatar],['b',plan?.b?.avatar]].filter(([,model])=>model);
}

export function actorSettings({delay,finish,avatar,glance}){
  if(!avatar)return {delay,finish,...(glance&&{glance:readGlance(glance)})};
  const {height,eyes,yaw,motion,speed,track}=avatar;
  return {delay,finish,avatar:{height,eyes,yaw,motion,speed,track}};
}

export const marks={inward:'Face each other',open:'Open to camera',forward:'Face forward',away:'Back to back'};
export const finishes={hold:'Play once, then hold',loop:'Repeat motion',enter:'Enter on foot, then hold'};
export const views={stage:'Full stage',a:'Follow A',b:'Follow B',detail:'Object mark'};
export const sizes={full:'Full body',medium:'Waist up',close:'Close-up',room:'Room to move'};
export const focusModes={deep:'Deep focus',soft:'Soft background',shallow:'Shallow focus'};
export const moves={fixed:'Locked',in:'Push in',out:'Pull back',left:'Arc left',right:'Arc right'};
export const heights={eye:'Eye level',low:'Low angle',high:'High angle'};
export const maxShots=12,maxDuration=576,fps=24;
const valid=(index,v)=>typeof v==='string'&&Object.hasOwn(index,v);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function keys(object,expected){
  return object&&typeof object==='object'&&!Array.isArray(object)&&Object.keys(object).length===expected.length&&
    expected.every(k=>Object.hasOwn(object,k));
}

// Per-frame numeric camera samples use stage coordinates in metres, a unit
// quaternion (xyzw), vertical field of view in degrees, focus and blur.
// Do not carry the source token, paths, labels or arbitrary Blender data.
export function readCameraTrack(track,frames){
  const invalid=()=>{throw Error('Use one valid Blender camera sample per frame.');};
  if(!integer(frames,3,240)||!Array.isArray(track)||track.length!==frames)invalid();
  return Array.from(track,row=>{
    if(!Array.isArray(row)||row.length!==10||!Array.from(row).every(Number.isFinite)||
        row.slice(0,3).some(n=>Math.abs(n)>2600)||Math.abs(Math.hypot(...row.slice(3,7))-1)>.0001||
        row[7]<1||row[7]>150||row[8]<.01||row[8]>2600||row[9]<0||row[9]>10)invalid();
    return row.map(n=>Math.round(n*1e6)/1e6);
  });
}

// Retiming a camera keeps both endpoints. Negate antipodal quaternion
// samples before interpolation so a sign change cannot spin the camera.
export function timeShot(shot,frames){
  const source=shot.track;
  if(source&&integer(frames,3,240)&&frames!==source.length){
    shot.track=Array.from({length:frames},(_,i)=>{
      const u=i*(source.length-1)/(frames-1),k=Math.floor(u),t=u-k;
      if(!t)return source[k];
      const a=source[k],b=source[k+1];
      const flip=a.slice(3,7).reduce((d,x,j)=>d+x*b[j+3],0)<0;
      const v=a.map((x,j)=>x*(1-t)+t*(flip&&j>=3&&j<7?-b[j]:b[j]));
      const norm=Math.hypot(...v.slice(3,7));
      for(let j=3;j<7;j++)v[j]/=norm;
      return v;
    });
  }
  if(shot.pull&&integer(frames,3,240)&&frames!==shot.frames)shot.pull=retimePull(shot.pull,frames);
  shot.frames=frames;
}

export function shot(view='stage',frames=48){
  return {view,frames,focus:view==='stage'?'soft':'shallow',size:view==='stage'?'full':'medium',move:'fixed',height:'eye',lens:view==='stage'?40:65,yaw:0};
}
// Reframe both actors without changing shot timing or grading. An
// explicit null disables a scene finish for this shot.
export function wideRehearsal(plan){
  return {...plan,shots:plan.shots.map(s=>({...shot('stage',s.frames),focus:'deep',
    ...(Object.hasOwn(s,'look')&&{look:s.look})}))};
}
export function coverage(pair=false,light='amber'){
  const shots=[{...shot('stage',36),move:'in'},shot('a',48),
    {...shot(pair?'b':'a',36),size:'close',move:'left'}];
  return {format:'wide',set:'terrace',light,marks:'inward',gap:165,
    a:{delay:0,finish:'loop'},b:{delay:36,finish:'loop'},shots};
}
// World centre and full extents, in millimetres. Keep the shot
// independent of object ordering or the continued presence of a prop.
export function readTarget(t){
  if(!Array.isArray(t)||t.length!==6||!Array.from(t).every((n,i)=>
    integer(n,i<3?(i===1?0:-16000):1,i<3?16000:20000)))
    throw Error('Frame an object on this set first.');
  return [...t];
}
// All coordinates are stage millimetres. Treat a mark as a point in space,
// so the actor can notice the absence even after the set is struck.
export function readGlance(cue){
  if(!keys(cue,['point','at','span'])||!integer(cue.at,0,maxDuration-1)||
    ![12,24,48,96].includes(cue.span)||!Array.isArray(cue.point)||cue.point.length!==3||
    !Array.from(cue.point).every((n,i)=>integer(n,i===1?0:-16000,16000)))
    throw Error('Choose a set object and a frame for the glance.');
  return {point:[...cue.point],at:cue.at,span:cue.span};
}
export function readStage(plan,pair){
  const styled=plan&&Object.hasOwn(plan,'style');
  const named=plan&&Object.hasOwn(plan,'title');
  const dressed=plan&&Object.hasOwn(plan,'dressing');
  if(named&&(typeof plan.title!=='string'||!plan.title.trim()||plan.title.length>80||
    !plan.title.isWellFormed()||/\p{Cc}/u.test(plan.title)))throw new Error('Name this scene in up to 80 characters.');
  if(!keys(plan,['format','set','light','marks','gap','a','b','shots',...(named?['title']:[]),...(dressed?['dressing']:[]),...(plan&&Object.hasOwn(plan,'cues')?['cues']:[]),...(plan&&Object.hasOwn(plan,'sound')?['sound']:[]),...(plan&&Object.hasOwn(plan,'balance')?['balance']:[]),...(styled?['style']:[]),...(plan&&Object.hasOwn(plan,'piece')?['piece']:[]),...(plan?.set==='photo'?['plate']:[]),...(plan?.set==='location'?['site']:[])])||
      !valid(formats,plan.format)||!valid(sets,plan.set)||!valid(lights,plan.light)||!valid(marks,plan.marks)||
      !integer(plan.gap,110,300))throw new Error('Check the set, lighting and marks.');
  function player(d){
    const imported=d&&Object.hasOwn(d,'avatar');
    const glancing=d&&Object.hasOwn(d,'glance');
    if(!keys(d,['delay','finish',...(imported?['avatar']:[]),...(glancing?['glance']:[])])||!integer(d.delay,0,maxDuration-1)||!valid(finishes,d.finish)){
      throw new Error('Check when each actor starts and finishes.');
    }
    if(imported&&(d.finish==='enter'||d===plan.b&&!pair))throw new Error('Use hold or loop and cast an actor on this mark first.');
    if(glancing&&(imported||d===plan.b&&!pair))throw Error('Choose a built-in actor for the glance.');
    return {delay:d.delay,finish:d.finish,...(glancing&&{glance:readGlance(d.glance)}),...(imported&&{avatar:readAvatar(d.avatar)})};
  }
  if(!Array.isArray(plan.shots)||!integer(plan.shots.length,1,maxShots))throw new Error('Use 1 to 12 shots.');
  const shots=plan.shots.map(s=>{
    const part=s&&Object.hasOwn(s,'section'),detail=s?.view==='detail',tracked=s&&Object.hasOwn(s,'track'),aimed=s&&Object.hasOwn(s,'pull'),colored=s&&Object.hasOwn(s,'look');
    const optics=readOptics(s);
    if(!keys(s,['view','frames','focus','size','move','height','lens','yaw',...Object.keys(optics),...(detail?['target']:[]),...(part?['section']:[]),...(tracked?['track']:[]),...(aimed?['pull']:[]),...(colored?['look']:[])])||!valid(views,s.view)||!valid(focusModes,s.focus)||
      !valid(sizes,s.size)||!valid(moves,s.move)||!valid(heights,s.height)||!integer(s.frames,3,240)||
      !integer(s.yaw,-32,32)||!isLens(s.lens)){
      throw new Error('Use a camera setting from this stage and 3 to 240 frames per shot.');
    }
    if(part&&!integer(s.section,1,maxShots))throw Error('Check the playable shot group.');
    if(s.view==='b'&&!pair)throw new Error('Add a second take or change the camera to A.');
    const {view,frames,focus,size,move,height,lens,yaw}=s;
    return {view,frames,focus,size,move,height,lens,yaw,...optics,...(part&&{section:s.section}),...(detail&&{target:readTarget(s.target)}),...(tracked&&{track:readCameraTrack(s.track,frames)}),
      ...(aimed&&{pull:readPull(s.pull,frames,pair)}),...(colored&&{look:readFinish(s.look)})};
  });
  const {format,set,light,gap}=plan;
  const dressing=dressed?readDressing(plan.dressing,maxDuration):null;
  if(dressing?.some(obj=>obj.role)){
    walkMap(dressing,pair,gap);
    if(pair)walkMap(dressing,true,gap,'b');
  }
  if(Object.hasOwn(plan,'balance')&&(!['a','b'].includes(plan.balance)||!plan.sound?.a||!plan.sound.b))
    throw Error('Choose a focus for two active voice tracks.');
  if(shots.reduce((n,s)=>n+s.frames,0)>maxDuration)throw new Error('Shorten the scene to 24 seconds or less.');
  return {format,set,light,...(named&&{title:plan.title.trim()}),marks:plan.marks,gap,a:player(plan.a),b:player(plan.b),shots,...(styled&&{style:readStyle(plan.style)}),
    ...(Object.hasOwn(plan,'cues')&&{cues:readCues(plan.cues)}),
    ...(Object.hasOwn(plan,'sound')&&{sound:readVoices(plan.sound,pair)}),...(plan.balance&&{balance:plan.balance}),
    ...(dressed&&{dressing}),
    ...(set==='location'&&{site:readSite(plan.site)}),
    ...(set==='photo'&&{plate:readPlate(plan.plate)}),...(Object.hasOwn(plan,'piece')&&{piece:readPiece(plan.piece)})};
}

// Positions in the stage are zero-based. Keep the source performances on one
// continuous clock. Only the camera restarts at a cut. Round cumulative
// boundaries once, so short shots still join without gaps in the editor.
export function stageTime(plan){
  let frames=0;
  const shots=plan.shots.map((s,index)=>{
    const start=frames;
    frames+=s.frames;
    return {index,start,end:frames,inMs:Math.round(start*1000/fps),outMs:Math.round(frames*1000/fps)};
  });
  const [,width,height]=formats[plan.format];
  return {fps,frames,width,height,shots};
}
export function poseFrame(actor,player,n){
  const {frames}=timing(actor);
  const elapsed=Math.max(0,n-player.delay);
  return player.finish==='loop'?elapsed%frames:Math.min(frames-1,elapsed);
}
export function frameAt(plan,n){
  const clock=stageTime(plan);
  const frame=Math.max(0,Math.min(n,clock.frames-1));
  const interval=clock.shots.find(s=>s.end>frame);
  return {frame,interval,shot:plan.shots[interval.index],local:frame-interval.start};
}
export function shotList(plan,pair){
  const {fps,frames,width,height,shots}=stageTime(plan);
  return {version:1,fps,frames,width,height,cast:pair?2:1,set:sets[plan.set],light:lights[plan.light],
    ...(plan.style&&{style:publicStyle(plan.style)}),
    ...(plan.balance&&{balance:plan.balance}),
    ...(plan.cues&&{cues:plan.cues.map(({version,...cue})=>cue)}),
    ...(plan.sound&&{lines:Object.entries(plan.sound).map(([slot,{version,...timing}])=>({slot,...timing}))}),
    ...(plan.site&&{site:publicSite(plan.site)}),
    ...(plan.plate&&{background:plateSettings(plan.plate)}),
    ...(plan.dressing&&{dressing:readDressing(plan.dressing,maxDuration)}),
    ...(plan.piece&&{model:pieceSettings(plan.piece)}),
    marks:marks[plan.marks],spacingCm:plan.gap,A:actorSettings(plan.a),...(pair&&{B:actorSettings(plan.b)}),
    shots:shots.map(({index,start,end,inMs,outMs})=>({
      number:index+1,firstFrame:start,endExclusive:end,inMs,outMs,...publicShot(plan.shots[index])
    }))};
}
