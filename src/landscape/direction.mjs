import {readStyle,stageProfile,sameGrade,publicStyle} from '../figure/stage-style.mjs';

// A still, a walk and a shot all sample the same grade. Timing belongs to
// the camera and weather, not the held character poses used on Film stage.
export function preset(key){
  const profile=stageProfile(key);
  if(!profile)throw new Error('Choose a landscape look.');
  return {...profile,step:1};
}

export function landDirection(file,imported=false){
  if(file.style===undefined)return {};
  const style=readStyle(file.style,{allowPalette:true});
  const source=style.source;
  if(style.step!==1||source==='project'&&imported||
     source!=='project'&&source!=='palette'&&!sameGrade(style,preset(source)))
    throw new Error('Choose a landscape look or import a palette from an exported recipe.');
  return {style};
}

// Only the five colors, grade controls and surface treatment travel with
// the file. A reopened portable grade never claims a project look identity.
export function portableDirection(value){
  if(value===undefined)return {};
  const {style}=landDirection({style:value});
  const source=style.source==='project'?'palette':style.source;
  return {style:{...publicStyle(style),source}};
}
