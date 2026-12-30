import {techniques,controls} from '../look/profiles.mjs';

// The movie needs the five swatches and ten sliders. Keep the creator's notes,
// project title and source names out of the scene payload and shot list.
const neon={name:'Neon future',palette:['#0a1026','#143163','#7441bc','#31d8dc','#fff2bd'],
  grade:{...techniques.custom.grade,light:-8,color:120,contrast:22,glow:52,bands:18,ink:40,tint:62}};
const comic={name:'Comic print',palette:['#1d182b','#3b476b','#db4c48','#ffb94a','#fff3d2'],
  grade:{...techniques.cartoon.grade,contrast:16,tint:38,ink:96,grain:8}};
export const stageStyles=Object.fromEntries(Object.entries({...techniques,comic,neon})
  .filter(([id])=>id!=='custom').map(([id,v])=>[id,v.name]));
export const surfaceModes={clean:'Color and contours',halftone:'Halftone dots',hatch:'Ink hatching',rim:'Luminous edges',fiber:'Paper grain'};
export const intervals={1:'Smooth · 24 poses/s',2:'On twos · 12 poses/s',3:'On threes · 8 poses/s',4:'Stepped · 6 poses/s'};

const skinFor=key=>({comic:'halftone',ink:'hatch',neon:'rim',cutout:'fiber',gouache:'fiber'}[key]??'clean');
const intervalFor=key=>['comic','anime','cartoon','ink','clay','cutout','pixel'].includes(key)?2:1;
export function stageProfile(key,project){
  const record=key==='project';
  const source=record?project?.look:key==='neon'?neon:key==='comic'?comic:
    Object.hasOwn(stageStyles,key)?techniques[key]:null;
  if(!source)return;
  const primary=record?source.primary:key;
  return {source:key,...(record&&{look:project.id,version:project.version}),
    grade:{...source.grade},palette:[...source.palette],
    texture:skinFor(primary),step:intervalFor(primary),mix:100};
}

function requireStyle(ok){
  if(!ok)throw new Error('Use a Film stage look, valid color controls and a supported pose rate.');
}
const bounded=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function readStyle(style,{allowPalette=false}={}){
  const project=style?.source==='project';
  const keys=['source','grade','palette','texture','step','mix',...(project?['look','version']:[])];
  requireStyle(style&&typeof style==='object'&&keys.length===Object.keys(style).length&&keys.every(k=>Object.hasOwn(style,k)));
  const {source,grade,palette,texture,step,mix}=style;
  requireStyle(typeof source==='string'&&(project||Object.hasOwn(stageStyles,source)||allowPalette&&source==='palette')&&
    typeof texture==='string'&&Object.hasOwn(surfaceModes,texture)&&bounded(step,1,4)&&bounded(mix,0,100));
  if(project)requireStyle(typeof style.look==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(style.look)&&
    Number.isSafeInteger(style.version)&&style.version>0);
  requireStyle(Array.isArray(palette)&&palette.length===5&&palette.every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/u.test(c)));
  requireStyle(grade&&typeof grade==='object'&&Object.keys(grade).length===Object.keys(controls).length);
  const values=Object.fromEntries(Object.entries(controls).map(([key,[,lo,hi]])=>{
    requireStyle(bounded(grade[key],lo,hi));
    return [key,grade[key]];
  }));
  return {source,...(project&&{look:style.look,version:style.version}),grade:values,palette:[...palette],texture,step,mix};
}
export function sameGrade(a,b){
  return !!a&&!!b&&a.source===b.source&&a.look===b.look&&a.version===b.version&&
    a.palette.every((hex,i)=>hex===b.palette[i])&&Object.keys(controls).every(k=>a.grade[k]===b.grade[k]);
}

// A saved project version, an existing shot and a named preset can share
// the same picture. Compare render inputs, ignoring source identity.
export function finishKey(style){
  if(!style?.mix)return 'natural';
  const {grade,palette,texture,mix}=style;
  return JSON.stringify([Object.keys(controls).map(k=>grade[k]),palette,texture,mix]);
}
export const finishCode=style=>style?.source==='project'?'p'+style.version+'-'+style.mix+'-'+style.texture:style?.source??'natural';

// Color can change at a cut. Pose cadence belongs to the performance and
// continues across every camera, including an explicit return to natural light.
// Missing look follows the scene. A null look keeps the shot untreated.
export const shotStyle=(plan,shot)=>Object.hasOwn(shot,'look')?shot.look:plan.style;
export function finishOnly(style){
  if(!style)return null;
  const {step,...finish}=style;
  return finish;
}
export function readFinish(value){
  if(value===null)return null;
  requireStyle(value&&typeof value==='object'&&!Array.isArray(value)&&!Object.hasOwn(value,'step'));
  return finishOnly(readStyle({...value,step:1}));
}
export function publicShot(shot){
  return shot.look?{...shot,look:finishOnly(publicStyle(shot.look))}:shot;
}
export function colorScope(plan,index){
  if(Object.hasOwn(plan.shots[index],'look'))return 'Color and surface apply only to shot '+(index+1)+'.';
  return plan.shots.some(s=>Object.hasOwn(s,'look'))?
    'Color and surface apply to shots following the scene default.':'Color and surface apply to all shots.';
}
export function finishName(style){
  return style?.source==='project'?'Project v'+style.version:stageStyles[style?.source]??'Original light';
}

// Keep the camera and edit clock at 24 fps. Each actor holds whole poses,
// starting at that actor's cue, even across a cut to the reverse angle.
export function exposure(n,player,step=1){
  return n<=player.delay?n:n-(n-player.delay)%step;
}

export function publicStyle({source,grade,palette,texture,step,mix}){
  return {source,grade,palette,texture,step,mix};
}
