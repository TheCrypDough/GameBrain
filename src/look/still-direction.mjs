import {frameColors} from './frame-colors.mjs';
import {readLook,startingLook} from './profiles.mjs';
import {paintTrial,shotLook} from '../bloodshot/shot-color.mjs';

// The palette describes the treated frame. Its influence stays at zero
// so the look reproduces the light trial once on the untouched picture.
export function stillDirection(raw,{number,light,warmth}){
  const look=shotLook(light,warmth);
  if(!Number.isSafeInteger(number)||number<1)throw new Error('Check the shot and trial.');
  const data=new Uint8ClampedArray(raw.length);
  paintTrial(raw,data,look);
  const palette=frameColors({data})?.scene;
  if(!palette)throw new Error('Open a visible frame.');
  const draft=startingLook('custom');
  Object.assign(draft.grade,look.grade);
  return readLook({...draft,name:'Shot '+number+(light||warmth?' · Light study':' · Palette study'),palette});
}
